from types import SimpleNamespace
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from guardian_orchestrator import INTENTS, FIELDS, build_orchestrator_router, resolve
from room_specialists import TOOLS
from test_studio_modules import Collection as _Plain


class Collection(_Plain):
    """Like MongoDB, insert_one puts an ObjectId-style _id on the caller's dict; responses must never leak it."""
    async def insert_one(self, doc):
        doc['_id'] = object(); await super().insert_one(doc)


A, B = {"Authorization": "Bearer alice"}, {"Authorization": "Bearer bob"}
def make():
    db = SimpleNamespace(**{n: Collection() for n in ("room_tool_runs", "residence_events", "guardian_orchestration", "guardian_grants", "guardian_memory")})
    async def account(auth):
        if auth not in ("Bearer alice", "Bearer bob"): raise HTTPException(401, "missing_bearer")
        return {"user_id": auth.split()[1]}
    app = FastAPI(); app.include_router(build_orchestrator_router(db=db, require_account_user=account, limiter=lambda *a: None), prefix="/api")
    return TestClient(app), db
U = "/api/guardian/orchestrate"

def test_intents_cover_every_tool_except_those_needing_context_and_resolve_correctly():
    for ref in INTENTS: w, t = ref.split("/"); assert t in TOOLS[w] and ref in FIELDS
    assert resolve("I'm exhausted")["tool_ref"] == "wellbeing/low_energy"
    assert resolve("what should I wear")["tool_ref"] == "style/todays_look"
    assert resolve("remind me to call")["tool_ref"] == "events/remind_me"
    assert resolve("asdf qwer")["kind"] == "no_tool"
    assert resolve("please unlock the front door")["kind"] == "needs_owner_approval"

def test_permission_gate_execution_verification_and_receipts():
    c, db = make()
    assert c.post(U + "/plan", json={"text": "x"}).status_code == 401
    p = c.post(U + "/plan", json={"text": "help me breathe"}, headers=A).json(); assert p["state"] == "proposed" and p["plan"]["tool_ref"] == "wellbeing/breathe"
    body = {"tool_ref": "wellbeing/breathe", "inputs": {"pattern": "box", "minutes": 2}}
    assert c.post(U + "/execute", json=body, headers=A).status_code == 403            # no grant, no approval
    c.post(U + "/grants", json={"world": "wellbeing", "granted": True}, headers=A)
    assert c.post(U + "/execute", json=body, headers=A).status_code == 403            # granted but not approved
    r = c.post(U + "/execute", json={**body, "approved": True}, headers=A); assert r.status_code == 200, r.text
    j = r.json(); assert j["state"] == "independently_confirmed" and j["outcome"]["cycles"] == 7 and j["portal"] == "Wellbeing"
    assert len(db.room_tool_runs.docs) == 1
    assert c.post(U + "/execute", json={"tool_ref": "style/packing", "inputs": {}, "approved": True}, headers=A).status_code == 403   # other room not granted
    states = [x["state"] for x in c.get(U + "/receipts", headers=A).json()["receipts"]]
    assert "refused" in states and "independently_confirmed" in states
    assert c.get(U + "/receipts", headers=B).json()["receipts"] == []
    c.post(U + "/grants", json={"world": "wellbeing", "granted": False}, headers=A)
    assert c.post(U + "/execute", json={**body, "approved": True}, headers=A).status_code == 403

def test_persistent_authorized_memory_and_cross_room_sharing():
    c, _ = make()
    m = {"world": "style", "key": "colours", "value": "black and chrome"}
    assert c.post(U + "/memory", json=m, headers=A).status_code == 403              # needs confirmation
    mid = c.post(U + "/memory", json={**m, "confirm": True}, headers=A).json()["id"]
    c.post(U + "/memory", json={"world": "wellbeing", "key": "morning", "value": "quiet", "confirm": True, "shared": True}, headers=A)
    own = [x["key"] for x in c.get(U + "/memory?world=style", headers=A).json()["memory"]]; assert own == ["colours", "morning"]
    assert [x["key"] for x in c.get(U + "/memory?world=events", headers=A).json()["memory"]] == ["morning"]   # only shared crosses rooms
    assert c.get(U + "/memory", headers=B).json()["memory"] == []
    assert c.delete(U + "/memory/" + mid, headers=B).status_code == 404 and c.delete(U + "/memory/" + mid, headers=A).status_code == 200
