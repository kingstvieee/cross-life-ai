"""Version-bound Portal Builder. Publication requires owner consent and independent review."""
from datetime import datetime, timezone
from typing import Annotated, Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Path, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from pymongo.read_preferences import ReadPreference
from pymongo.write_concern import WriteConcern

from guardian_verifier import canonical_digest

Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{2,62}$")]
Digest = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Text(StrictModel):
    type: Literal["heading", "paragraph"]
    text: str = Field(min_length=1, max_length=2000)


class Link(StrictModel):
    type: Literal["link"]
    label: str = Field(min_length=1, max_length=120)
    url: str = Field(min_length=1, max_length=1000)


class Image(StrictModel):
    type: Literal["image"]
    alt: str = Field(min_length=1, max_length=120)
    url: str = Field(min_length=1, max_length=1000)


Block = Annotated[Text | Link | Image, Field(discriminator="type")]


class Draft(StrictModel):
    title: str = Field(min_length=1, max_length=120)
    blocks: list[Block] = Field(min_length=1, max_length=16)
    expected_revision: int = Field(ge=0, le=1_000_000, strict=True)


class Approval(StrictModel):
    digest: Digest


def _approved_url(url, origins):
    if any(character.isspace() or ord(character) < 32 for character in url) or "\\" in url:
        return False
    try:
        parsed = urlsplit(url)
        return (parsed.scheme == "https" and bool(parsed.hostname)
                and parsed.username is None and parsed.password is None
                and parsed.port in (None, 443) and not parsed.fragment and not parsed.query
                and ("https://" + parsed.hostname) in origins)
    except ValueError:
        return False


def _date():
    return datetime.now(timezone.utc).isoformat()


def build_portal_builder_router(collection, require_account_user, limiter, *, enabled, reviewers, origins):
    router = APIRouter(prefix="/guardian/pages", tags=["portal-builder"])
    pages = collection.with_options(
        read_preference=ReadPreference.PRIMARY, write_concern=WriteConcern(w="majority"),
    )

    def check_enabled():
        if not enabled:
            raise HTTPException(404, "portal_builder_unavailable")

    async def actor(response: Response, user=Depends(require_account_user)):
        check_enabled()
        limiter(f"portal-builder:{user['user_id']}", 25, 60)
        response.headers["Cache-Control"] = "private, no-store"
        return user["user_id"]

    def validate_content(content):
        for block in content["blocks"]:
            if "url" in block and not _approved_url(block["url"], origins):
                raise HTTPException(422, "page_url_not_approved")
            if any(not field.strip() for field in (block.get("text"), block.get("label"), block.get("alt"))
                   if field is not None):
                raise HTTPException(422, "page_block_empty")
        if not content["title"].strip():
            raise HTTPException(422, "page_title_empty")

    @router.put("/draft/{slug}")
    async def write_draft(slug: Slug, body: Draft, user=Depends(actor)):
        content = body.model_dump(exclude={"expected_revision"})
        validate_content(content)
        revision = body.expected_revision + 1
        draft = {"revision": revision, "digest": canonical_digest([slug, revision, content]), **content}
        if body.expected_revision == 0:
            try:
                await pages.insert_one({"_id": slug, "owner_id": user, "draft": draft})
            except DuplicateKeyError:
                raise HTTPException(409, "page_revision_conflict") from None
        else:
            result = await pages.update_one(
                {"_id": slug, "owner_id": user, "draft.revision": body.expected_revision},
                {"$set": {"draft": draft}, "$unset": {"review": "", "review_requested": ""}},
            )
            if not result.modified_count:
                raise HTTPException(409, "page_revision_conflict")
        return draft

    @router.get("/draft/{slug}")
    async def preview(slug: Slug, user=Depends(actor)):
        scope = {"_id": slug, "owner_id": user}
        if user in reviewers:
            scope = {"_id": slug, "$or": [{"owner_id": user}, {"review_requested": {"$exists": True}}]}
        row = await pages.find_one(scope, {"_id": 0, "draft": 1})
        if row is None:
            raise HTTPException(404, "page_draft_not_found")
        return row["draft"]

    @router.post("/submit-review/{slug}")
    async def submit_review(slug: Slug, body: Approval, user=Depends(actor)):
        result = await pages.update_one(
            {"_id": slug, "owner_id": user, "draft.digest": body.digest},
            {"$set": {"review_requested": body.digest}},
        )
        if not result.matched_count:
            raise HTTPException(409, "page_review_revision_unavailable")
        return {"digest": body.digest, "state": "submitted_for_review"}

    @router.post("/review/{slug}")
    async def approve(slug: Slug, body: Approval, user=Depends(actor)):
        if user not in reviewers:
            raise HTTPException(403, "page_reviewer_required")
        scope = {"_id": slug, "owner_id": {"$ne": user}, "draft.digest": body.digest,
                 "review_requested": body.digest}
        row = await pages.find_one(scope, {"_id": 0, "draft": 1})
        if row is None:
            raise HTTPException(409, "page_review_revision_unavailable")
        validate_content(row["draft"])
        updated = await pages.update_one(scope, {"$set": {
            "review": {"digest": body.digest, "reviewer": user, "approved_at": _date()},
        }})
        if not updated.matched_count:
            raise HTTPException(409, "page_review_revision_unavailable")
        return {"digest": body.digest, "state": "reviewed"}

    @router.post("/publish/{slug}")
    async def publish(slug: Slug, body: Approval, user=Depends(actor)):
        scope = {"_id": slug, "owner_id": user, "draft.digest": body.digest, "review.digest": body.digest,
                 "review.reviewer": {"$in": list(reviewers - {user})}}
        row = await pages.find_one(scope, {"_id": 0, "draft": 1})
        if row is None:
            raise HTTPException(409, "page_publication_requires_review")
        validate_content(row["draft"])
        result = await pages.find_one_and_update(
            scope, [{"$set": {"published": {"$cond": [
                {"$eq": ["$published.digest", body.digest]}, "$published",
                {"$mergeObjects": ["$draft", {"published_at": _date()}]},
            ]}}}], projection={"_id": 0, "published": 1}, return_document=ReturnDocument.AFTER,
        )
        if result is None:
            raise HTTPException(409, "page_publication_requires_review")
        return result["published"]

    @router.get("/public/{slug}")
    async def public_page(slug: Annotated[Slug, Path()], response: Response):
        check_enabled()
        row = await pages.find_one({"_id": slug, "published": {"$exists": True}}, {"_id": 0, "published": 1})
        if row is None:
            raise HTTPException(404, "page_not_published")
        response.headers["Cache-Control"] = "no-cache"
        return row["published"]

    return router
