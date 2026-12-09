import asyncio
from datetime import datetime, timedelta, timezone
import pytest
import sie_policy, sie_runtime as rt
from test_sie_policy import make_db, NOW


def run(c): return asyncio.run(c)
def setup(monkeypatch, on=True):
    if on: monkeypatch.setenv("SIE_RUNTIME_ENABLE", "1")
    else: monkeypatch.delenv("SIE_RUNTIME_ENABLE", raising=False)
    rt.RECEIPTS.clear(); monkeypatch.setattr(rt, 'READ_ACTIONS', {}); monkeypatch.setattr(sie_policy, 'POLICY', {})
    calls = []
    async def whoami(db, user, params): calls.append(params); return {"user_id": user["user_id"]}
    rt.register_read("account.whoami", whoami)
    sie_policy.POLICY["account.whoami"] = {"account": True, "scope": "self"}
    return calls


def go(plan, header="Bearer live"):
    return run(rt.run(make_db(), plan, header, now=lambda: NOW))
def refused(plan, header="Bearer live"):
    with pytest.raises(rt.RuntimeRefused) as e: go(plan, header)
    return e.value


def test_disabled_by_default(monkeypatch):
    calls = setup(monkeypatch, on=False)
    assert refused(rt.Plan("k", [rt.Step("account.whoami")])).reason == "runtime_disabled" and calls == []


def test_read_only_workflow_verified(monkeypatch):
    setup(monkeypatch)
    r = go(rt.Plan("k1", [rt.Step("account.whoami")]))
    assert r["verified"] and r["replayed"] is False and r["results"][0]["result"] == {"user_id": "u1"}


def test_denied_unregistered_effect_never_executes(monkeypatch):
    calls = setup(monkeypatch)
    e = refused(rt.Plan("k2", [rt.Step("account.whoami"), rt.Step("provider.disconnect")]))
    assert e.status == 403 and e.reason.startswith("step_not_read_only") and calls == []


def test_policy_denial_stops_before_first_step(monkeypatch):
    calls = setup(monkeypatch)
    assert refused(rt.Plan("k3", [rt.Step("account.whoami")]), header=None).reason == "missing_bearer"
    assert refused(rt.Plan("k3", [rt.Step("account.whoami")]), header="Bearer demo").reason == "demo_guest_read_only"
    assert calls == []


def test_retry_does_not_duplicate_effects(monkeypatch):
    calls = setup(monkeypatch)
    p = rt.Plan("k4", [rt.Step("account.whoami", {"n": 1})])
    a = go(p); b = go(p)
    assert len(calls) == 1 and b["replayed"] is True and a["plan_digest"] == b["plan_digest"]


def test_key_reuse_with_different_plan_refused(monkeypatch):
    setup(monkeypatch)
    go(rt.Plan("k5", [rt.Step("account.whoami", {"n": 1})]))
    assert refused(rt.Plan("k5", [rt.Step("account.whoami", {"n": 2})])).status == 409


def test_empty_plan_refused(monkeypatch):
    setup(monkeypatch)
    assert refused(rt.Plan("k6", [])).reason == "empty_plan"
