"""Exercise the real chat handlers with MongoDB and an in-process provider."""
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import importlib
import json
import os
from uuid import uuid4

from fastapi import FastAPI, HTTPException
import httpx
from motor.motor_asyncio import AsyncIOMotorClient
import pytest

from companion_chat import DirectChat, MAX_OUTPUT_TOKENS
from guardian_cad_ledger import CadLedger

NOW = datetime(2026, 12, 7, 17, tzinfo=timezone.utc)
MODEL = "fixture-model-1"
MAX_INPUT = 1800
COST = MAX_INPUT + MAX_OUTPUT_TOKENS
LIMIT = 4 * COST


def key():
    return NOW.date().isoformat() + ":" + uuid4().hex


def event(kind, **data):
    return ("data: " + json.dumps({"type": kind, **data}) + "\n\n").encode()


def terminal(status, *, usage=True):
    response = {"id": "resp_fixture", "model": MODEL, "status": status}
    if usage:
        response["usage"] = {"input_tokens": 20, "output_tokens": 5}
    return event("response." + status, response=response)


@asynccontextmanager
async def harness(monkeypatch):
    mongo = os.environ.get("GUARDIAN_TEST_MONGO_URL")
    if not mongo:
        pytest.skip("Guardian integration MongoDB is unavailable")
    monkeypatch.setenv("MONGO_URL", "mongodb://127.0.0.1:1")
    monkeypatch.setenv("DB_NAME", "unused_chat_fixture")
    monkeypatch.setenv("OPENAI_API_KEY", "mock-only")
    monkeypatch.setenv("OPENAI_CHAT_MODEL", MODEL)
    monkeypatch.setenv("GUARDIAN_CHAT_CAD_RATE", json.dumps({
        "model": MODEL, "version": "fixture-v1", "input_microcad_per_million": 1_000_000,
        "output_microcad_per_million": 1_000_000, "max_input_tokens": MAX_INPUT,
    }))
    server = importlib.import_module("server")
    client = AsyncIOMotorClient(mongo, serverSelectionTimeoutMS=5000)
    db = client["guardian_chat_cad_" + uuid4().hex]
    monkeypatch.setattr(server, "db", db)
    monkeypatch.setattr(server, "utcnow", lambda: NOW)
    monkeypatch.setattr(server, "rate_limit", lambda *_: None)
    accounts = {"Bearer alice": "alice", "Bearer bob": "bob"}
    auth = {"checks": 0, "revoke_on": None}

    async def authenticate(authorization):
        auth["checks"] += 1
        if authorization not in accounts or auth["checks"] == auth["revoke_on"]:
            raise HTTPException(401, "invalid_session")
        return {"user_id": accounts[authorization], "_guardian_private": True}

    class EmptyMemory:
        def __init__(self, _):
            pass

        async def context(self, *_):
            return []

    class MockEvents(httpx.AsyncByteStream):
        async def __aiter__(self):
            for chunk in provider["events"]:
                yield chunk

        async def aclose(self):
            provider["closed"] += 1

    provider = {"events": [], "requests": [], "closed": 0}

    def reply(request):
        provider["requests"].append(json.loads(request.content))
        return httpx.Response(200, stream=MockEvents())

    monkeypatch.setattr(server, "require_chat_user", authenticate)
    monkeypatch.setattr(server, "require_account_user", authenticate)
    monkeypatch.setattr(server, "LifeMapStore", EmptyMemory)
    monkeypatch.setattr(server, "make_chat", lambda text, *_, **__: DirectChat(
        text, lambda: httpx.AsyncClient(transport=httpx.MockTransport(reply)), model=MODEL))
    ledger = CadLedger(db.guardian_cad_budgets, {})
    app = FastAPI()
    app.post("/once")(server.guardian_chat_once)
    app.post("/stream")(server.guardian_chat)
    app.get("/audit")(server.guardian_trust_export)
    try:
        await ledger.establish_budget(owner_id="alice", day=NOW.date(), limit_microcad=LIMIT)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as http:
            yield server, http, ledger, db, provider, auth
    finally:
        try:
            await client.drop_database(db.name)
        finally:
            client.close()


@pytest.mark.asyncio
async def test_authenticated_turn_is_charged_once_and_replays_cannot_redispatch(monkeypatch):
    async with harness(monkeypatch) as (_, http, ledger, db, provider, _):
        provider["events"] = [event("response.output_text.delta", delta="Hello"), terminal("completed")]
        headers = {"Authorization": "Bearer alice", "Idempotency-Key": key()}
        body = {"message": "Hello Guardian"}
        assert (await http.post("/once", headers={"Idempotency-Key": key()}, json=body)).status_code == 401
        assert (await http.post("/once", headers={**headers, "Authorization": "Bearer bob"}, json=body)).status_code == 402
        assert (await http.post("/once", headers={"Authorization": "Bearer alice"}, json=body)).status_code == 400
        assert provider["requests"] == []
        result = await http.post("/once", headers=headers, json=body)
        assert result.status_code == 200 and result.json() == {"reply": "Hello"}
        replay = await http.post("/once", headers=headers, json=body)
        assert replay.json() == {"detail": "chat_request_already_claimed"}
        assert (await http.post("/once", headers=headers, json={"message": "Changed"})).json() == {
            "detail": "chat_request_key_conflict"}
        assert len(provider["requests"]) == 1
        assert provider["requests"][0]["model"] == MODEL and provider["requests"][0]["store"] is False
        assert await db.companion_history.count_documents({"user_id": "alice"}) == 1
        assert await db.companion_history.count_documents({"user_id": "bob"}) == 0
        totals = await ledger.totals(owner_id="alice", day=NOW.date())
        assert totals["spent_microcad"] == 25 and totals["held_microcad"] == 0
        export_path = "/audit?day=" + NOW.date().isoformat()
        audit = (await http.get(export_path, headers=headers)).json()
        assert [row["action"] for row in audit["events"]] == ["chat.reserved", "chat.settled"]
        assert "Hello" not in json.dumps(audit)
        assert (await http.get(export_path, headers={"Authorization": "Bearer bob"})).json()["events"] == []
        assert (await http.get(export_path)).status_code == 401


@pytest.mark.asyncio
@pytest.mark.parametrize("usage", [True, False])
async def test_incomplete_provider_stream_settles_only_when_it_proves_usage(monkeypatch, usage):
    async with harness(monkeypatch) as (_, http, ledger, db, provider, _):
        provider["events"] = [event("response.output_text.delta", delta="Partial"), terminal("incomplete", usage=usage)]
        headers = {"Authorization": "Bearer alice", "Idempotency-Key": key()}
        response = await http.post("/stream", headers=headers, json={"message": "Hello"})
        assert '"delta": "Partial"' in response.text and '"error"' in response.text
        assert '"done"' not in response.text
        assert await db.companion_history.count_documents({}) == 0
        totals = await ledger.totals(owner_id="alice", day=NOW.date())
        assert totals["spent_microcad"] == (25 if usage else 0)
        assert totals["held_microcad"] == (0 if usage else COST)


@pytest.mark.asyncio
async def test_client_disconnect_closes_transport_and_preserves_unknown_hold(monkeypatch):
    async with harness(monkeypatch) as (server, http, ledger, _, provider, _):
        provider["events"] = [event("response.output_text.delta", delta="Partial"), terminal("completed")]
        request_key = key()
        response = await server.guardian_chat(server.ChatIn(message="Hello"), "Bearer alice", request_key)
        assert "Partial" in await anext(response.body_iterator)
        await response.body_iterator.aclose()
        assert provider["closed"] == 1
        follow_up = await http.post("/stream", headers={"Authorization": "Bearer alice", "Idempotency-Key": request_key},
                                    json={"message": "Hello"})
        assert "chat_request_already_claimed" in follow_up.text
        assert len(provider["requests"]) == 1
        totals = await ledger.totals(owner_id="alice", day=NOW.date())
        assert totals["held_microcad"] == COST and totals["spent_microcad"] == 0


@pytest.mark.asyncio
async def test_revocation_after_reserving_refunds_without_provider_dispatch(monkeypatch):
    async with harness(monkeypatch) as (_, http, ledger, _, provider, auth):
        auth["revoke_on"] = 4
        response = await http.post("/once", headers={"Authorization": "Bearer alice", "Idempotency-Key": key()},
                                   json={"message": "Hello"})
        assert response.status_code == 401
        assert provider["requests"] == []
        totals = await ledger.totals(owner_id="alice", day=NOW.date())
        assert totals["held_microcad"] == 0 and totals["available_microcad"] == LIMIT
