"""SIE 2.0 H04 — policy gate tests: permitted, unlisted, missing bearer, expired, revoked, demo, bypass, flag-off."""
import asyncio
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

import sie_policy
from provider_connections import build_provider_router


class Coll:
    def __init__(self, docs=None): self.docs = list(docs or []); self.deleted = []
    async def find_one(self, query, projection=None):
        return next((deepcopy(d) for d in self.docs if all(d.get(k) == v for k, v in query.items())), None)
    async def delete_many(self, query):
        self.deleted.append(query); return SimpleNamespace(deleted_count=1)


NOW = datetime.now(timezone.utc)
def make_db(**over):
    live = {"session_token": "live", "user_id": "u1", "expires_at": NOW + timedelta(hours=1)}
    stale = {"session_token": "old", "user_id": "u1", "expires_at": NOW - timedelta(hours=1)}
    demo = {"session_token": "demo", "user_id": "demo_1", "expires_at": NOW + timedelta(hours=1)}
    orphan = {"session_token": "orphan", "user_id": "ghost", "expires_at": NOW + timedelta(hours=1)}
    users = [{"user_id": "u1"}, {"user_id": "demo_1", "is_demo": True}]
    return SimpleNamespace(user_sessions=Coll([live, stale, demo, orphan]), users=Coll(users),
                           provider_connections=Coll(), provider_flows=Coll(), **over)


def run(coro): return asyncio.run(coro)
def auth(db, action, header): return run(sie_policy.authorize(db, action, header, now=lambda: NOW))
def denied(db, action, header):
    with pytest.raises(sie_policy.PolicyDenied) as e: auth(db, action, header)
    return e.value


def test_permitted_action_returns_user_and_audits():
    sie_policy.AUDIT.clear()
    assert auth(make_db(), "provider.disconnect", "Bearer live")["user_id"] == "u1"
    assert sie_policy.AUDIT[-1]["allowed"] is True


@pytest.mark.parametrize("action,header,status,reason", [
    ("provider.delete_everything", "Bearer live", 403, "action_not_in_policy"),
    ("provider.disconnect", None, 401, "missing_bearer"),
    ("provider.disconnect", "Basic x", 401, "missing_bearer"),
    ("provider.disconnect", "Bearer old", 401, "expired_session"),
    ("provider.disconnect", "Bearer revoked", 401, "revoked_or_unknown_session"),
    ("provider.disconnect", "Bearer orphan", 401, "user_not_found"),
    ("provider.disconnect", "Bearer demo", 403, "demo_guest_read_only"),
])
def test_denials(action, header, status, reason):
    sie_policy.AUDIT.clear()
    d = denied(make_db(), action, header)
    assert (d.status, d.reason) == (status, reason)
    assert sie_policy.AUDIT[-1]["allowed"] is False


def test_unlisted_action_denied_even_with_valid_session():
    assert denied(make_db(), "anything.else", "Bearer live").reason == "action_not_in_policy"


def test_enforcing_flag_default_off():
    assert sie_policy.enforcing({}) is False
    assert sie_policy.enforcing({"SIE_POLICY_ENFORCE": "0"}) is False
    assert sie_policy.enforcing({"SIE_POLICY_ENFORCE": "1"}) is True


def client(db, monkeypatch, enforce):
    if enforce: monkeypatch.setenv("SIE_POLICY_ENFORCE", "1")
    else: monkeypatch.delenv("SIE_POLICY_ENFORCE", raising=False)
    legacy_calls = []
    async def legacy(authorization):
        legacy_calls.append(authorization)
        if authorization != "Bearer live": raise HTTPException(401, "legacy_denied")
        return {"user_id": "u1"}
    app = FastAPI()
    app.include_router(build_provider_router(db=db, require_account_user=legacy, limiter=lambda *a: None,
                                             http_client=lambda: httpx.AsyncClient()), prefix="/api")
    return TestClient(app), legacy_calls


def test_route_enforced_permits_valid_session(monkeypatch):
    db = make_db(); c, legacy = client(db, monkeypatch, True)
    r = c.delete("/api/connections/google", headers={"Authorization": "Bearer live"})
    assert r.status_code != 401 and r.status_code != 403 and legacy == [] and db.provider_connections.deleted


@pytest.mark.parametrize("header,status", [(None, 401), ("Bearer old", 401), ("Bearer revoked", 401), ("Bearer demo", 403)])
def test_route_enforced_denies_and_bypass_fails(monkeypatch, header, status):
    db = make_db(); c, legacy = client(db, monkeypatch, True)
    r = c.delete("/api/connections/google", headers={"Authorization": header} if header else {})
    assert r.status_code == status
    assert db.provider_connections.deleted == []   # nothing deleted when denied
    assert legacy == []                            # the legacy path cannot be used to bypass the gate


def test_route_flag_off_uses_legacy_path_unchanged(monkeypatch):
    db = make_db(); c, legacy = client(db, monkeypatch, False)
    assert c.delete("/api/connections/google", headers={"Authorization": "Bearer nope"}).status_code == 401
    assert legacy == ["Bearer nope"]
    c.delete("/api/connections/google", headers={"Authorization": "Bearer live"})
    assert legacy[-1] == "Bearer live"
