import pytest
import sie_capabilities as c

DATA = [{"tenant": "a", "id": 1, "v": "alpha"}, {"tenant": "b", "id": 2, "v": "beta"}, {"id": 3, "v": "orphan"}]


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    monkeypatch.setattr(c, "REGISTRY", {}); monkeypatch.setattr(c, "LOG", [])
    c.register(c.Capability("content.list", "content.read", "L5", {"limit": "int"},
                            lambda ctx, p: [r["id"] for r in c.tenant_view(DATA, ctx["tenant"])][: p["limit"]]))


def refused(**kw):
    with pytest.raises(c.Refused) as e: c.invoke(**kw)
    return e.value.reason


def test_scoped_call_succeeds_with_correlation_id():
    r = c.invoke("content.list", {"limit": 5}, tenant="a", scopes=["content.read"], correlation_id="cid-1")
    assert r == {"cid": "cid-1", "result": [1]} and c.LOG[-1]["ok"] and c.LOG[-1]["cid"] == "cid-1"


def test_generated_correlation_id_when_absent():
    assert len(c.invoke("content.list", {"limit": 1}, tenant="a", scopes=["content.read"])["cid"]) == 32


def test_tenant_separation_both_directions_and_orphans_hidden():
    assert c.invoke("content.list", {"limit": 9}, tenant="a", scopes=["content.read"])["result"] == [1]
    assert c.invoke("content.list", {"limit": 9}, tenant="b", scopes=["content.read"])["result"] == [2]
    assert c.invoke("content.list", {"limit": 9}, tenant="zzz", scopes=["content.read"])["result"] == []


def test_refusals_are_logged_with_reason():
    assert refused(name="nope", params={}, tenant="a", scopes=[]) == "unknown_capability"
    assert refused(name="content.list", params={"limit": 1}, tenant="a", scopes=["other"]) == "scope_missing"
    assert refused(name="content.list", params={"limit": 1}, tenant="", scopes=["content.read"]) == "no_tenant"
    assert refused(name="content.list", params={"limit": 1, "x": 1}, tenant="a", scopes=["content.read"]).startswith("unknown_param")
    assert refused(name="content.list", params={"limit": "1"}, tenant="a", scopes=["content.read"]) == "bad_param:limit"
    assert refused(name="content.list", params={"limit": True}, tenant="a", scopes=["content.read"]) == "bad_param:limit"
    assert [e["ok"] for e in c.LOG] == [False] * 6


def test_duplicate_registration_rejected():
    with pytest.raises(ValueError): c.register(c.REGISTRY["content.list"])
