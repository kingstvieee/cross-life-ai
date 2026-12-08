"""Exercise Vault authorization, quarantine, indexing and deletion on MongoDB."""
import asyncio
import os
from uuid import UUID, uuid4

from fastapi import FastAPI, Header, HTTPException
import httpx
from motor.motor_asyncio import AsyncIOMotorClient
import pytest

from guardian_vault import INDEX_VERSION, build_vault_router


@pytest.mark.asyncio
async def test_vault_quarantine_and_deletion_remain_owner_scoped():
    url = os.environ.get("GUARDIAN_TEST_MONGO_URL")
    if not url:
        pytest.skip("Guardian integration MongoDB is unavailable")
    client = AsyncIOMotorClient(url, serverSelectionTimeoutMS=5000)
    db = client["guardian_vault_fixture_" + uuid4().hex]

    async def account(authorization: str | None = Header(None)):
        if authorization not in ("alice", "bob"):
            raise HTTPException(401)
        return {"user_id": authorization}

    app = FastAPI()
    app.include_router(build_vault_router(db.vault, account, lambda *_: None, enabled=True))
    base, alice, bob = "/guardian/vault", {"Authorization": "alice"}, {"Authorization": "bob"}
    payload = {"request_id": "document-01", "title": "Strategy", "text": "Private orchard planning"}
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as http:
            assert (await http.post(f"{base}/documents", json=payload)).status_code == 401
            fresh = await http.post(f"{base}/documents", headers=alice, json=payload)
            assert fresh.status_code == 201 and fresh.json()["state"] == "quarantined"
            assert fresh.headers["cache-control"] == "private, no-store"
            identifier = fresh.json()["documentId"]
            doc = f"{base}/documents/{identifier}"
            assert (await http.post(f"{base}/documents", headers=alice, json=payload)).json() == fresh.json()
            assert (await http.post(f"{base}/documents", headers=alice,
                                    json={**payload, "title": "Different"})).status_code == 409
            assert (await http.get(doc, headers=alice)).status_code == 404
            assert (await http.post(f"{doc}/index", headers=bob)).status_code == 404
            assert (await http.delete(doc, headers=bob)).status_code == 404
            query = {"query": "ORCHARD"}
            assert (await http.post(f"{base}/search", headers=alice, json=query)).json() == {"documents": []}
            indexing = await asyncio.gather(*(http.post(f"{doc}/index", headers=alice) for _ in range(3)))
            assert all(result.json() == {"documentId": identifier, "state": "ready",
                                         "indexVersion": INDEX_VERSION, "chunks": 1} for result in indexing)
            assert (await http.post(f"{base}/search", headers=alice, json=query)).json() == {
                "documents": [{"documentId": identifier, "title": "Strategy"}]
            }
            assert (await http.get(doc, headers=alice)).json()["text"] == payload["text"]
            assert (await http.get(doc, headers=bob)).status_code == 404
            assert (await http.post(f"{base}/search", headers=bob, json=query)).json() == {"documents": []}
            deleted = await asyncio.gather(*(http.delete(doc, headers=alice) for _ in range(2)))
            assert deleted[0].json() == deleted[1].json()
            assert deleted[0].json()["state"] == "deleted"
            assert (await http.post(f"{doc}/index", headers=alice)).status_code == 404
            assert (await http.post(f"{base}/search", headers=alice, json=query)).json() == {"documents": []}
            persisted = await db.vault.find_one({"owner_id": "alice"})
            assert set(persisted["documents"][UUID(identifier).hex]) == {"state", "receipt_id", "deleted_at"}
            invalid = await http.post(f"{base}/documents", headers=alice,
                                      json={**payload, "request_id": "invalid-01", "text": "x\u0000y"})
            invalid_path = f"{base}/documents/{invalid.json()['documentId']}"
            assert (await http.post(f"{invalid_path}/index", headers=alice)).status_code == 422
            assert (await http.get(invalid_path, headers=alice)).status_code == 404
    finally:
        try:
            await client.drop_database(db.name)
        finally:
            client.close()
