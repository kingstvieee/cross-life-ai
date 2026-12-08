"""Verify draft ownership and publication of only the exact reviewed revision."""
import os
from uuid import uuid4

from fastapi import FastAPI, Header, HTTPException
import httpx
from motor.motor_asyncio import AsyncIOMotorClient
import pytest

from guardian_portal_builder import build_portal_builder_router


@pytest.mark.asyncio
async def test_publication_requires_a_separately_reviewed_immutable_revision():
    url = os.environ.get("GUARDIAN_TEST_MONGO_URL")
    if not url:
        pytest.skip("Guardian integration MongoDB is unavailable")
    client = AsyncIOMotorClient(url, serverSelectionTimeoutMS=5000)
    db = client["guardian_pages_fixture_" + uuid4().hex]

    async def account(authorization: str | None = Header(None)):
        if authorization not in ("alice", "bob", "reviewer"):
            raise HTTPException(401)
        return {"user_id": authorization}

    app = FastAPI()
    app.include_router(build_portal_builder_router(db.pages, account, lambda *_: None, enabled=True,
                                                   reviewers={"reviewer", "alice"}, origins={"https://example.test"}))
    base, alice, reviewer, bob = "/guardian/pages", {"Authorization": "alice"}, {"Authorization": "reviewer"}, {"Authorization": "bob"}
    draft = {"title": "Founder preview", "expected_revision": 0, "blocks": [
        {"type": "heading", "text": "First preview"},
        {"type": "image", "url": "https://example.test/room.png", "alt": "Room preview"},
    ]}
    name = "preview-room"
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as http:
            write = f"{base}/draft/{name}"
            review = f"{base}/review/{name}"
            submit_review = f"{base}/submit-review/{name}"
            publish = f"{base}/publish/{name}"
            public = f"{base}/public/{name}"
            assert (await http.put(write, headers=alice, json={**draft, "status": "published"})).status_code == 422
            bad = {**draft, "blocks": [{"type": "image", "url": "http://evil.test/a", "alt": "Unsafe"}]}
            assert (await http.put(write, headers=alice, json=bad)).status_code == 422
            created = await http.put(write, headers=alice, json=draft)
            assert created.status_code == 200
            approval = {"digest": created.json()["digest"]}
            assert (await http.get(public)).status_code == 404
            assert (await http.get(write, headers=bob)).status_code == 404
            assert (await http.get(write, headers=reviewer)).status_code == 404
            assert (await http.post(review, headers=reviewer, json=approval)).status_code == 409
            assert (await http.post(submit_review, headers=alice, json=approval)).status_code == 200
            assert (await http.get(write, headers=reviewer)).json()["digest"] == approval["digest"]
            assert (await http.post(review, headers=alice, json=approval)).status_code == 409
            assert (await http.post(review, headers=bob, json=approval)).status_code == 403
            assert (await http.post(publish, headers=alice, json=approval)).status_code == 409
            assert (await http.post(review, headers=reviewer, json=approval)).status_code == 200
            assert (await http.post(publish, headers=bob, json=approval)).status_code == 409
            revision = await http.put(write, headers=alice, json={**draft, "title": "Revision two", "expected_revision": 1})
            assert revision.status_code == 200
            assert (await http.post(publish, headers=alice, json=approval)).status_code == 409
            new = {"digest": revision.json()["digest"]}
            assert (await http.post(submit_review, headers=alice, json=new)).status_code == 200
            assert (await http.post(review, headers=reviewer, json=new)).status_code == 200
            published = await http.post(publish, headers=alice, json=new)
            assert published.status_code == 200
            assert (await http.post(publish, headers=alice, json=new)).json() == published.json()
            assert (await http.put(write, headers=alice,
                                   json={**draft, "title": "Private revision", "expected_revision": 2})).status_code == 200
            assert (await http.get(public)).json() == published.json()
            assert published.json()["digest"] == new["digest"]
    finally:
        try:
            await client.drop_database(db.name)
        finally:
            client.close()
