"""Guardian Vault for owner-scoped, quarantined plain-text documents."""
from datetime import datetime, timezone
from hashlib import sha256
import re
import unicodedata
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from pymongo.read_preferences import ReadPreference
from pymongo.write_concern import WriteConcern

MAX_BYTES = 65_536
MAX_ACTIVE = 24
MAX_RECORDS = 512
CHUNK_CHARS = 1_024
INDEX_VERSION = "lexical-v1"
WORD = re.compile(r"[^\W_]+", re.UNICODE)
KEY = r"^[a-zA-Z0-9_-]{8,128}$"


def _hash(text):
    return sha256(text.encode()).hexdigest()


def _now():
    return datetime.now(timezone.utc).isoformat()


def _words(value):
    return set(WORD.findall(unicodedata.normalize("NFKC", value).casefold()))


def _clean_text(text):
    if any(unicodedata.category(character) == "Cc" and character not in "\r\n\t" for character in text):
        raise HTTPException(422, "vault_unsupported_text")
    if not text.strip():
        raise HTTPException(422, "vault_empty_document")
    return text.replace("\r\n", "\n").replace("\r", "\n")


class VaultUpload(BaseModel):
    request_id: str = Field(pattern=KEY)
    title: str = Field(min_length=1, max_length=120)
    text: str = Field(min_length=1, max_length=MAX_BYTES)


class VaultSearch(BaseModel):
    query: str = Field(min_length=1, max_length=256)


class GuardianVault:
    def __init__(self, collection):
        self.collection = collection.with_options(
            read_preference=ReadPreference.PRIMARY, write_concern=WriteConcern(w="majority"),
        )

    @staticmethod
    def _scope(owner):
        return {"_id": _hash(owner), "owner_id": owner}

    async def _read(self, scope, key):
        row = await self.collection.find_one(scope, {f"documents.{key}": 1, "_id": 0})
        return row.get("documents", {}).get(key) if row else None

    async def deposit(self, owner, upload):
        try:
            data = upload.text.encode("utf-8")
            title_bytes = upload.title.encode("utf-8")
        except UnicodeEncodeError:
            raise HTTPException(422, "vault_unsupported_text") from None
        if len(data) > MAX_BYTES:
            raise HTTPException(413, "vault_document_too_large")
        title = upload.title.strip()
        if not title or any(unicodedata.category(c) in {"Cc", "Cf"} for c in title):
            raise HTTPException(422, "vault_invalid_title")
        key = _hash(upload.request_id)[:32]
        path = f"documents.{key}"
        fingerprint = sha256(title_bytes + b"\0" + data).hexdigest()
        scope = self._scope(owner)
        try:
            await self.collection.update_one(scope, {"$setOnInsert": {
                "active_count": 0, "record_count": 0, "documents": {},
            }}, upsert=True)
        except DuplicateKeyError:
            pass
        result = await self.collection.update_one({
            **scope, "active_count": {"$lt": MAX_ACTIVE}, "record_count": {"$lt": MAX_RECORDS},
            path: {"$exists": False},
        }, {"$set": {path: {"state": "quarantined", "fingerprint": fingerprint,
                            "title": title, "text": upload.text, "received_at": _now()}},
             "$inc": {"active_count": 1, "record_count": 1}})
        if result.modified_count:
            return {"documentId": str(UUID(hex=key)), "state": "quarantined"}
        previous = await self._read(scope, key)
        if previous is None:
            raise HTTPException(409, "vault_capacity_reached")
        if previous["state"] == "deleted" or previous["fingerprint"] != fingerprint:
            raise HTTPException(409, "vault_upload_key_conflict")
        return {"documentId": str(UUID(hex=key)), "state": previous["state"]}

    async def index(self, owner, document_id):
        key, scope = document_id.hex, self._scope(owner)
        path = f"documents.{key}"
        document = await self._read(scope, key)
        if document is None or document["state"] == "deleted":
            raise HTTPException(404, "vault_document_not_found")
        if document["state"] == "quarantined":
            text = _clean_text(document["text"])
            chunks = [text[offset:offset + CHUNK_CHARS] for offset in range(0, len(text), CHUNK_CHARS)]
            updated = await self.collection.find_one_and_update(
                {**scope, f"{path}.state": "quarantined", f"{path}.fingerprint": document["fingerprint"]},
                {"$set": {f"{path}.state": "ready", f"{path}.chunks": chunks,
                          f"{path}.index_version": INDEX_VERSION}},
                projection={path: 1, "_id": 0}, return_document=ReturnDocument.AFTER,
            )
            document = updated["documents"][key] if updated is not None else await self._read(scope, key)
        if not document or document["state"] != "ready":
            raise HTTPException(404, "vault_document_not_found")
        return {"documentId": str(document_id), "state": "ready",
                "indexVersion": document["index_version"], "chunks": len(document["chunks"])}

    async def retrieve(self, owner, document_id):
        document = await self._read(self._scope(owner), document_id.hex)
        if not document or document["state"] != "ready":
            raise HTTPException(404, "vault_document_not_found")
        return {"documentId": str(document_id), "title": document["title"], "text": document["text"]}

    async def search(self, owner, query):
        terms = _words(query)
        if not terms:
            return []
        row = await self.collection.find_one(self._scope(owner), {"_id": 0})
        matches = []
        for key, doc in (row or {}).get("documents", {}).items():
            if doc["state"] != "ready" or doc["index_version"] != INDEX_VERSION:
                continue
            score = max((len(terms & _words(chunk)) for chunk in doc["chunks"]), default=0)
            if score:
                matches.append((-score, key, doc["title"]))
        return [{"documentId": str(UUID(hex=key)), "title": title} for _, key, title in sorted(matches)[:20]]

    async def delete(self, owner, document_id):
        key, scope = document_id.hex, self._scope(owner)
        path = f"documents.{key}"
        receipt = {"state": "deleted", "deleted_at": _now(), "receipt_id": _hash(owner + ":" + key)}
        result = await self.collection.find_one_and_update(
            {**scope, f"{path}.state": {"$in": ["quarantined", "ready"]}},
            {"$set": {path: receipt}, "$inc": {"active_count": -1}},
            projection={path: 1, "_id": 0}, return_document=ReturnDocument.AFTER,
        )
        current = result["documents"][key] if result is not None else await self._read(scope, key)
        if not current or current["state"] != "deleted":
            raise HTTPException(404, "vault_document_not_found")
        return {"documentId": str(document_id), "state": "deleted", "receiptId": current["receipt_id"],
                "deletedAt": current["deleted_at"]}


def build_vault_router(collection, require_account_user, limiter, *, enabled):
    router = APIRouter(prefix="/guardian/vault", tags=["guardian-vault"])

    async def owner(response: Response, user=Depends(require_account_user)):
        if not enabled:
            raise HTTPException(503, "vault_unavailable")
        owner_id = user["user_id"]
        limiter(f"vault:{owner_id}", 25, 60)
        response.headers["Cache-Control"] = "private, no-store"
        return owner_id

    vault = GuardianVault(collection)

    @router.post("/documents", status_code=201)
    async def deposit(body: VaultUpload, actor=Depends(owner)):
        return await vault.deposit(actor, body)

    @router.post("/documents/{document_id}/index")
    async def index(document_id: UUID, actor=Depends(owner)):
        return await vault.index(actor, document_id)

    @router.get("/documents/{document_id}")
    async def retrieve(document_id: UUID, actor=Depends(owner)):
        return await vault.retrieve(actor, document_id)

    @router.post("/search")
    async def search(body: VaultSearch, actor=Depends(owner)):
        return {"documents": await vault.search(actor, body.query)}

    @router.delete("/documents/{document_id}")
    async def delete(document_id: UUID, actor=Depends(owner)):
        return await vault.delete(actor, document_id)

    return router
