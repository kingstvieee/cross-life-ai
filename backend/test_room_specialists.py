"""B264: every specialised room tool is exercised for a concrete outcome, with owner isolation."""
from types import SimpleNamespace

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from room_specialists import TOOLS, build_specialist_router
from test_studio_modules import Collection as _Plain


class Collection(_Plain):
    """Like MongoDB, insert_one puts an ObjectId-style _id on the caller's dict; responses must never leak it."""
    async def insert_one(self, doc):
        doc['_id'] = object(); await super().insert_one(doc)


A, B = {"Authorization": "Bearer alice"}, {"Authorization": "Bearer bob"}


def make():
    db = SimpleNamespace(room_tool_runs=Collection(), residence_events=Collection())
    async def account(auth):
        if auth not in ("Bearer alice", "Bearer bob"): raise HTTPException(401, "missing_bearer")
        return {"user_id": auth.split()[1]}
    app = FastAPI(); app.include_router(build_specialist_router(db=db, require_account_user=account, limiter=lambda *a: None), prefix="/api")
    return TestClient(app), db


def run(c, world, tool, body, h=A):
    r = c.post(f"/api/room-specialists/{world}/{tool}", json=body, headers=h); assert r.status_code == 200, (tool, r.text); return r.json()["outcome"]


def test_signed_out_refused_and_catalog():
    c, _ = make(); assert c.post("/api/room-specialists/wellbeing/breathe", json={}).status_code == 401
    assert sorted(TOOLS) == sorted(["wellbeing","style","events","relationships","singles","creativity","staarverse","staarsonic","work","diggitstaar"]) and sum(len(t) for t in TOOLS.values()) == 87 and c.get("/api/room-specialists", headers=A).json()["rooms"]["wellbeing"]


def test_wellbeing():
    c, _ = make()
    b = run(c, "wellbeing", "breathe", {"pattern": "box", "minutes": 2}); assert b["cycle_seconds"] == 16 and b["cycles"] == 7 and b["total_seconds"] == 112
    assert run(c, "wellbeing", "check_in", {"mood": 4, "energy": 2})["suggested_tool"] == "low_energy_mode"
    assert run(c, "wellbeing", "check_in", {"mood": 2, "energy": 4})["recent_mood_average"] == 4
    o = run(c, "wellbeing", "low_energy", {"spoons": 4, "tasks": [{"name": "rent", "effort": 3, "must": True}, {"name": "gym", "effort": 4}, {"name": "dishes", "effort": 1}]})
    assert o["do_today"] == ["rent", "dishes"] and o["defer"] == ["gym"]
    assert c.post("/api/room-specialists/wellbeing/breathe", json={"pattern": "x"}, headers=A).status_code == 422


def test_style_uses_own_closet():
    c, _ = make()
    assert c.post("/api/room-specialists/style/todays_look", json={"formality": 3, "temp_c": 10}, headers=A).status_code == 422
    for n, cat, f, w in [("tee", "top", 1, 1), ("wool sweater", "top", 3, 4), ("jeans", "bottom", 2, 3), ("boots", "shoes", 3, 4), ("parka", "outer", 2, 5)]:
        run(c, "style", "closet_add", {"name": n, "category": cat, "formality": f, "warmth": w})
    look = run(c, "style", "todays_look", {"formality": 3, "temp_c": 5}); assert "wool sweater" in look["look"] and "parka" in look["look"] and "boots" in look["look"]
    gaps = run(c, "style", "wardrobe_gaps", {}); assert gaps["gaps"]["top"] == 3 and gaps["gaps"]["bottom"] == 2
    p = run(c, "style", "packing", {"days": 4, "temp_c": 5}); assert p["needed"]["top"] == 4 and p["short"]["top"] == 2


def test_events():
    c, _ = make()
    a = run(c, "events", "plan_around", {"title": "Concert", "start": "2026-12-10T20:00:00+00:00", "minutes": 120, "travel_minutes": 30}); assert a["ok"] and a["block_from"].startswith("2026-12-10T19:30")
    b = run(c, "events", "plan_around", {"title": "Dinner", "start": "2026-12-10T21:00:00+00:00", "minutes": 60}); assert b["clashes"] == ["Concert"]
    assert run(c, "events", "remind_me", {"text": "x", "at": "2026-12-10T10:00:00+00:00", "now": "2026-12-10T09:00:00+00:00"})["in_minutes"] == 60
    assert c.post("/api/room-specialists/events/remind_me", json={"text": "x", "at": "2020-01-01T00:00:00+00:00"}, headers=A).status_code == 422
    d = run(c, "events", "invite_draft", {"title": "Brunch", "start": "2026-12-12T11:00:00", "place": "Cafe", "to": "Sam"}); assert d["sent"] is False and "Sam" in d["body"]


def test_relationships_and_singles():
    c, _ = make()
    q = run(c, "relationships", "quality_time", {"today": "2026-12-03", "people": [{"name": "Mum", "last_contact": "2026-11-01", "every_days": 14}, {"name": "Jo", "last_contact": "2026-12-01", "every_days": 14}]})
    assert q["due"] == ["Mum"] and q["priority"][0]["overdue_by"] == 18
    assert run(c, "relationships", "date_ideas", {"budget_cad": 20, "energy": 1})["ideas"][0]["idea"] == "Walk and coffee"
    t = run(c, "relationships", "thoughtful_draft", {"kind": "boundary", "to": "Alex", "detail": "quiet evenings"}); assert t["sent"] is False
    s = run(c, "singles", "safety_check", {"contact_name": "Ria", "place": "Cafe", "check_in_by": "2026-12-05T22:00:00+00:00", "now": "2026-12-05T18:00:00+00:00"}); assert s["status"] == "pending"


def test_creative_and_media():
    c, _ = make()
    assert run(c, "creativity", "idea_forge", {"fragment": "glass river"}) == run(c, "creativity", "idea_forge", {"fragment": "glass river"})
    e = run(c, "staarverse", "episode_plan", {"title": "Golden Key", "minutes": 10}); assert sum(b["seconds"] for b in e["beats"]) == 600
    assert run(c, "staarverse", "character_sheet", {"name": "Milo", "role": "hero", "want": "finds the key"})["name"] == "Milo"
    s = run(c, "staarsonic", "song_structure", {"title": "Still Here", "bpm": 120}); assert s["total_seconds"] == 128.0
    r = run(c, "staarsonic", "release_plan", {"title": "Still Here", "release_date": "2026-12-31"}); assert r["steps"][0]["date"] == "2026-12-10"


def test_isolation_and_audit():
    c, db = make(); run(c, "style", "closet_add", {"name": "tee", "category": "top", "formality": 1, "warmth": 1})
    assert c.get("/api/room-specialists/style/runs", headers=B).json()["runs"] == [] and len(c.get("/api/room-specialists/style/runs", headers=A).json()["runs"]) == 1
    assert db.residence_events.docs[0]["kind"] == "room_tool" and c.post("/api/room-specialists/style/nope", json={}, headers=A).status_code == 404
