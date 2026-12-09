"""B265: Guardian reaches every registered tool in every room (including Work and DIGGITSTAAR) by identity, behind the same
grant + approval gate, with an audited receipt and per-account isolation. Counts alone prove nothing; these check identities."""
import pytest
from guardian_orchestrator import INTENTS, FIELDS, resolve, PORTAL
from room_intents import I
from room_specialists import TOOLS
from test_guardian_orchestrator import make, U, A, B
from test_room_capabilities import CASES, CLOSET

REFS = sorted(f"{w}/{t}" for w, v in TOOLS.items() for t in v)
EXPECTED_ROOMS = {"wellbeing", "style", "events", "relationships", "singles", "creativity", "staarverse", "staarsonic", "work", "diggitstaar"}
WORK = {"shift_check": {"shifts": [{"date": "2026-12-07", "start": "09:00", "end": "17:00"}, {"date": "2026-12-07", "start": "16:00", "end": "20:00"}]},
        "pay_estimate": {"hourly_cad": 22.5, "weeks": [40, 48]}, "task_triage": {"tasks": [{"name": "Invoice", "due": "2026-12-04", "importance": 5}], "today": "2026-12-03"},
        "hst_set_aside": {"amount_cad": 1130, "includes_hst": True}, "meeting_prep": {"title": "Kickoff", "minutes": 30, "topics": ["scope", "budget"]}}
STUDIO = {"script_draft": {"title": "T", "platform": "tiktok", "duration": 30, "hook": "Stop scrolling", "cta": "Book now"},
          "video_quote": {"videos": 4, "price_each_cad": 300, "hours_each": 3, "hourly_cost_cad": 40}, "content_calendar": {"videos_per_week": 3, "weeks": 2, "start": "2026-12-07", "platforms": ["tiktok", "reels"]},
          "lead_followup": {"leads": [{"name": "Acme", "stage": "proposal", "last_contact": "2026-11-28"}], "today": "2026-12-03"}, "delivery_spec": {"platform": "shorts", "aspect": "9:16", "duration": 30}}
BODY = {**{k: v for k, v in CASES.items()}, **{("work", k): v for k, v in WORK.items()}, **{("diggitstaar", k): v for k, v in STUDIO.items()}}

def test_every_room_is_present_and_every_tool_has_intent_fields_and_portal():
    assert set(TOOLS) == EXPECTED_ROOMS and len(REFS) == 87
    for ref in REFS:
        assert ref in INTENTS and ref in FIELDS, ref
        assert ref.split("/")[0] in PORTAL, ref

@pytest.mark.parametrize("ref", sorted(I))
def test_phrase_resolves_to_that_exact_tool(ref):
    world = ref.split("/")[0]; res = resolve(I[ref][0][0], world)
    assert res["kind"] == "tool" and res["tool_ref"] == ref and res["needs"] == FIELDS[ref]

def test_work_and_diggitstaar_tools_run_through_the_gate_and_are_isolated():
    c, db = make()
    for w, tools in (("work", WORK), ("diggitstaar", STUDIO)):
        for t, body in tools.items():
            b = {"tool_ref": f"{w}/{t}", "inputs": body, "approved": True}
            assert c.post(U + "/execute", json=b, headers=A).status_code == 403, (w, t)      # no grant
        c.post(U + "/grants", json={"world": w, "granted": True}, headers=A)
        for t, body in tools.items():
            assert c.post(U + "/execute", json={"tool_ref": f"{w}/{t}", "inputs": body}, headers=A).status_code == 403      # granted, not approved
            r = c.post(U + "/execute", json={"tool_ref": f"{w}/{t}", "inputs": body, "approved": True}, headers=A); assert r.status_code == 200, (w, t, r.text)
            assert r.json()["state"] == "independently_confirmed" and r.json()["outcome"]
        assert c.post(U + "/execute", json={"tool_ref": f"{w}/{next(iter(tools))}", "inputs": next(iter(tools.values())), "approved": True}, headers=B).status_code == 403   # bob has no grant
    assert len(db.room_tool_runs.docs) == 10 and {d["world"] for d in db.room_tool_runs.docs} == {"work", "diggitstaar"}
    assert all(d["user_id"] == "alice" for d in db.room_tool_runs.docs)

def test_every_tool_runs_through_guardian_with_a_receipt():
    c, db = make()
    for w in TOOLS: c.post(U + "/grants", json={"world": w, "granted": True}, headers=A)
    shared = {"relationships/date_ideas": {"budget_cad": 40, "energy": 3}, "relationships/thoughtful_draft": {"kind": "thanks", "to": "Sam", "detail": "the lift"},
              "singles/date_ideas": {"budget_cad": 40, "energy": 3}, "singles/thoughtful_draft": {"kind": "thanks", "to": "Sam", "detail": "the lift"}}
    ran = set()
    for ref in REFS:
        w, t = ref.split("/")
        body = shared.get(ref) or BODY.get((w, t))
        if body is None: continue                       # B264 tools are exercised in test_room_specialists / test_guardian_orchestrator
        if w == "style" and t in ("look_builder", "shopping_list"):
            for r in CLOSET: c.post(U + "/execute", json={"tool_ref": "style/closet_add", "inputs": {**r["outcome"]["item"], "warmth": 2}, "approved": True}, headers=A)
        r = c.post(U + "/execute", json={"tool_ref": ref, "inputs": body, "approved": True}, headers=A)
        assert r.status_code == 200, (ref, r.text); assert r.json()["state"] == "independently_confirmed"; ran.add(ref)
    assert len(ran) >= 66
    assert len(c.get(U + "/receipts", headers=A).json()["receipts"]) == 50          # the endpoint returns the latest 50
    done = [d for d in db.guardian_orchestration.docs if d["state"] == "independently_confirmed"]; assert {d["tool_ref"] for d in done} >= ran
    assert c.get(U + "/receipts", headers=B).json()["receipts"] == []

def test_frontend_toolkit_ids_match_backend_tools_exactly():
    import re, pathlib
    ts = (pathlib.Path(__file__).resolve().parents[1] / "frontend/lib/staarwardd/room-tools-b265.ts").read_text()
    world, front = None, set()
    for line in ts.splitlines():
        m = re.match(r"^  (\w+): \[$", line)
        if m: world = m.group(1)
        t = re.match(r'^    t\("(\w+)"', line)
        if t: front.add(f"{world}/{t.group(1)}")
    from room_capabilities import NEW as A
    from guardian_portal_tools import NEW as B
    back = {f"{w}/{t}" for d in (A, B) for w, v in d.items() for t in v}
    assert front == back and len(back) == 66

def test_rejected_inputs_close_the_receipt_as_failed():
    c, db = make(); c.post(U + "/grants", json={"world": "wellbeing", "granted": True}, headers=A)
    r = c.post(U + "/execute", json={"tool_ref": "wellbeing/breathe", "inputs": {"pattern": "calm", "minutes": 0}, "approved": True}, headers=A)
    assert r.status_code == 422
    rows = [d for d in db.guardian_orchestration.docs if d.get("tool_ref") == "wellbeing/breathe"]
    assert len(rows) == 1 and rows[0]["state"] == "failed" and "minutes" in rows[0]["reason"]
    assert not any(d["state"] == "requested" for d in db.guardian_orchestration.docs)
