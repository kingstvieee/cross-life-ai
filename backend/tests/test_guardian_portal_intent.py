"""Check the protected room contract and preserve the private portal boundary."""
import re
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

from guardian_portal_intent import WORLDS, build_portal_intent_router, resolve_portal_intent

FRONTEND = Path(__file__).parents[2] / "frontend"


def test_registry_covers_the_hub_and_all_protected_destinations():
    portal_data = (FRONTEND / "lib/staarwardd/portal-data.ts").read_text()
    ordered = re.search(r"const approvedOrder = \[(.*?)\]", portal_data).group(1)
    assert list(WORLDS) == ["hub", *re.findall(r'"([^"]+)"', ordered)]
    directory = (FRONTEND / "lib/staarwardd/world-directory.ts").read_text()
    policy = directory.split("WORLD_TO_BACKEND_PORTAL = Object.freeze({", 1)[1].split("} as const", 1)[0]
    assert {key: domain or None for key, domain, _ in
            re.findall(r"(\w+): (?:'([^']+)'|(undefined))", policy)} == {world: spec.domain for world, spec in WORLDS.items() if world != "hub"}


def test_literal_navigation_has_no_work_fallback_and_separates_private_context():
    account = {"portals_enabled": ["home", "community"], "portal_privacy": {"community": {"access": True}}}
    assert resolve_portal_intent("surprise me", account) == {
        "state": "unknown", "candidates": [], "actionAuthorized": False,
    }
    result = resolve_portal_intent("STAARWAARDD HUB, STAAR Hub, a community event and DIGGITSTAAR", account)
    assert result["state"] == "multiple"
    assert [(row["world"], row["portalContextAvailable"]) for row in result["candidates"]] == [
        ("hub", False), ("home", False), ("events", True), ("diggitstaar", False),
    ]
    assert result["actionAuthorized"] is False
    paused = resolve_portal_intent("Staar Village", {**account, "cross_life_paused": True})
    assert paused["candidates"][0]["portalContextAvailable"] is False


def test_http_classification_requires_account_and_reveals_own_context_only():
    app = FastAPI()

    async def account(authorization: str | None = Header(None)):
        if authorization not in ("Bearer a", "Bearer b"):
            raise HTTPException(401)
        return {"user_id": authorization, "portals_enabled": ["work"],
                "portal_privacy": {"work": {"access": authorization == "Bearer a"}}}

    app.include_router(build_portal_intent_router(account, lambda *_: None))
    with TestClient(app) as client:
        path = "/guardian/portal-intent"
        payload = {"message": "Help prepare a client proposal"}
        assert client.post(path, json=payload).status_code == 401
        for token, allowed in (("Bearer a", True), ("Bearer b", False)):
            result = client.post(path, json=payload, headers={"Authorization": token}).json()
            assert result["state"] == "single" and result["actionAuthorized"] is False
            assert result["candidates"][0]["portalContextAvailable"] is allowed
