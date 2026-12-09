from copy import deepcopy
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from cryptography.fernet import Fernet
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from studio_modules import build_script, build_studio_router, campaign_plan, captions, contrast, narration


class Cursor:
    def __init__(self, docs): self.docs = docs
    async def to_list(self, limit): return self.docs[:limit]


class Collection:
    def __init__(self): self.docs = []
    def _match(self, d, q): return all(d.get(k) == v for k, v in q.items())
    def _view(self, d, projection):
        if projection and any(v == 1 for v in projection.values()):
            return {k: deepcopy(v) for k, v in d.items() if projection.get(k) == 1}
        return {k: deepcopy(v) for k, v in d.items() if not (projection and projection.get(k) == 0)}
    def find(self, query, projection=None): return Cursor([self._view(d, projection) for d in self.docs if self._match(d, query)])
    async def find_one(self, query, projection=None): return next((self._view(d, projection) for d in self.docs if self._match(d, query)), None)
    async def insert_one(self, doc): self.docs.append(deepcopy(doc))
    async def delete_one(self, query):
        for i, d in enumerate(self.docs):
            if self._match(d, query): self.docs.pop(i); return
    async def update_one(self, query, update, upsert=False):
        for d in self.docs:
            if self._match(d, query): d.update(deepcopy(update["$set"])); return
        if upsert: self.docs.append({**query, **deepcopy(update["$set"])})
    async def update_many(self, query, update):
        for d in self.docs:
            if self._match(d, query): d.update(deepcopy(update["$set"]))


NAMES = ("studio_team", "studio_projects", "studio_leads", "studio_scripts", "studio_jobs", "studio_brand", "studio_campaigns", "studio_assets", "provider_connections")


def make():
    db = SimpleNamespace(**{n: Collection() for n in NAMES})
    async def account(auth):
        if auth not in ("Bearer alice", "Bearer bob"): raise HTTPException(401, "missing_bearer")
        return {"user_id": auth.split()[1]}
    app = FastAPI(); app.include_router(build_studio_router(db=db, require_account_user=account, limiter=lambda *a: None), prefix="/api")
    return TestClient(app), db


A, B = {"Authorization": "Bearer alice"}, {"Authorization": "Bearer bob"}
TZ = "America/Toronto"
TODAY = datetime.now(ZoneInfo(TZ)).date()
SCRIPT = {"title": "Studio launch", "platform": "reels", "duration": 30,
          "hook": "Your brand has three seconds.", "problem": "Most short-form ads are skipped before the logo even shows up on screen.",
          "offer": "DIGGITSTAAR turns one brief into a month of on-brand vertical videos, scripted, cut and captioned for every platform you post on.",
          "proof": "Toronto clients doubled their watch time in six weeks.", "cta": "Book a free content pilot today."}


def test_signed_out_is_refused_everywhere():
    client, _ = make()
    for path in ("projects", "workflow", "leads", "scripts", "jobs", "brand", "campaigns", "team", "workload", "calendar", "assets", "analytics", "dashboard", "integrations"):
        assert client.get("/api/studio/" + path).status_code == 401, path


def test_script_beats_captions_and_narration():
    s = build_script(SCRIPT)
    assert [(b["start"], b["end"]) for b in s["beats"]] == [(0, 3.5), (3.5, 9.0), (9.0, 19.5), (19.5, 25.5), (25.5, 30.0)]
    assert [b["word_budget"] for b in s["beats"]] == [8, 13, 26, 15, 11]
    assert [b["over_budget"] for b in s["beats"]] == [False, False, False, False, False] and s["fits"] and s["ai_generated"] is False
    long = build_script({**SCRIPT, "hook": "one two three four five six seven eight nine"})
    assert long["beats"][0]["over_budget"] and not long["fits"]
    srt = captions(s)
    assert srt.startswith("1\n00:00:00,000 --> 00:00:03,500\nYour brand has three seconds.\n")
    assert "00:00:25,500 --> 00:00:30,000\nBook a free content pilot today." in srt
    assert srt.count(" --> ") == 1 + 2 + 3 + 2 + 1  # 5, 13, 21, 9 and 6 words in chunks of seven
    n = narration(s, 150)
    assert n["words"] == s["words"] and n["seconds"] == round(s["words"] * 60 / 150, 1) and n["fits"] is True and n["wpm_to_fit"] == -(-s["words"] * 60 // 30)
    assert build_script({**SCRIPT, "duration": 15})["beats"][-1]["end"] == 15


def test_scripts_api_draft_save_captions_and_isolation():
    client, db = make()
    draft = client.post("/api/studio/scripts/draft", json=SCRIPT, headers=A).json()
    assert draft["saved"] is False and not db.studio_scripts.docs
    assert client.post("/api/studio/scripts", json={**SCRIPT, "cta": ""}, headers=A).status_code == 422
    assert client.post("/api/studio/scripts", json={**SCRIPT, "duration": 20}, headers=A).status_code == 422
    saved = client.post("/api/studio/scripts", json=SCRIPT, headers=A).json()
    srt = client.get("/api/studio/scripts/" + saved["id"] + "/captions", headers=A)
    assert srt.status_code == 200 and srt.headers["content-disposition"] == "attachment; filename*=UTF-8''Studio-launch.srt"
    assert srt.headers["x-content-type-options"] == "nosniff" and srt.text == captions(build_script(SCRIPT))
    voice = client.get("/api/studio/scripts/" + saved["id"] + "/narration?wpm=170", headers=A).json()
    assert voice["wpm"] == 170 and voice["voice_provider_connected"] is False
    assert client.get("/api/studio/scripts/" + saved["id"] + "/narration?wpm=90", headers=A).status_code == 422
    assert client.get("/api/studio/scripts/" + saved["id"] + "/captions", headers=B).status_code == 404
    assert client.get("/api/studio/scripts", headers=B).json() == {"scripts": []}


def test_projects_workflow_team_and_workload():
    client, _ = make()
    maya = client.post("/api/studio/team", json={"name": "Maya", "role": "Editor", "capacity_hours": 20}, headers=A).json()
    assert client.post("/api/studio/team", json={"name": "Jon", "capacity_hours": 0}, headers=A).status_code == 422
    assert client.post("/api/studio/projects", json={"title": "x", "assignee_id": "nobody"}, headers=A).status_code == 422
    due = (TODAY + timedelta(days=3)).isoformat()
    p = client.post("/api/studio/projects", json={"title": "Holiday reels", "client": "Kensington Bakery", "deliverables": 6, "due_date": due,
                                                  "fee_cents": 275000, "hours_estimate": 12, "assignee_id": maya["id"]}, headers=A).json()
    assert p["stage"] == "brief" and p["stage_name"] == "Brief & Prep" and p["assignee"] == "Maya" and p["currency"] == "CAD"
    for _ in range(2):
        moved = client.post("/api/studio/projects/" + p["id"] + "/move", json={"direction": 1}, headers=A).json()
    assert moved["stage"] == "edit" and moved["stage_name"] == "Edit & Animate" and len(moved["history"]) == 3
    assert client.post("/api/studio/projects/" + p["id"] + "/move", json={"direction": 2}, headers=A).status_code == 422
    flow = client.get("/api/studio/workflow", headers=A).json()
    assert [s["count"] for s in flow["stages"]] == [0, 0, 1, 0, 0] and flow["current_stage"] == "edit"
    # 12 h spread evenly over today and the next 3 days: all 4 days fall in this week
    work = client.get("/api/studio/workload?tz=" + TZ, headers=A).json()
    assert work["members"][0]["load_hours"] == 12.0 and work["members"][0]["utilisation"] == 0.6 and not work["members"][0]["over_capacity"]
    later = client.get("/api/studio/workload?tz=" + TZ + "&start=" + (TODAY + timedelta(days=2)).isoformat(), headers=A).json()
    assert later["members"][0]["load_hours"] == 6.0
    for _ in range(2):
        done = client.post("/api/studio/projects/" + p["id"] + "/move?tz=" + TZ, json={"direction": 1}, headers=A).json()
    assert done["stage"] == "deliver" and done["delivered_on"] == TODAY.isoformat()
    assert client.post("/api/studio/projects/" + p["id"] + "/move", json={"direction": 1}, headers=A).status_code == 409
    assert client.patch("/api/studio/projects/" + p["id"], json={"fee_cents": -1}, headers=A).status_code == 422
    assert client.patch("/api/studio/projects/" + p["id"], json={"title": "Holiday reels v2"}, headers=A).json()["title"] == "Holiday reels v2"
    assert client.delete("/api/studio/team/" + maya["id"], headers=A).status_code == 200
    assert client.get("/api/studio/projects", headers=A).json()["projects"][0]["assignee_id"] == ""
    assert client.get("/api/studio/projects", headers=B).json()["projects"] == []
    assert client.patch("/api/studio/projects/" + p["id"], json={"title": "stolen"}, headers=B).status_code == 404


def test_leads_pipeline_convert_and_analytics():
    client, _ = make()
    rows = [("Aisha", "Queen West Optics", "proposal", 450000), ("Leo", "", "new", 120000), ("Sam", "Danforth Gym", "negotiation", 300000), ("Ria", "", "lost", 90000)]
    ids = [client.post("/api/studio/leads", json={"name": n, "company": c, "stage": s, "value_cents": v, "source": "gmail"}, headers=A).json()["id"] for n, c, s, v in rows]
    assert client.post("/api/studio/leads", json={"name": "X", "source": "fax"}, headers=A).status_code == 422
    summary = client.get("/api/studio/leads", headers=A).json()["summary"]
    assert [s["count"] for s in summary["stages"]] == [1, 0, 1, 1, 0, 1] and summary["pipeline_value_cents"] == 870000 and summary["win_rate"] == 0.0
    assert client.post("/api/studio/leads/" + ids[3] + "/convert", json={}, headers=A).status_code == 409
    converted = client.post("/api/studio/leads/" + ids[0] + "/convert", json={"due_date": (TODAY + timedelta(days=10)).isoformat(), "hours_estimate": 20}, headers=A).json()
    assert converted["project"]["title"] == "Queen West Optics content project" and converted["project"]["fee_cents"] == 450000 and converted["lead_stage"] == "won"
    assert client.post("/api/studio/leads/" + ids[0] + "/convert", json={}, headers=A).status_code == 409
    assert client.patch("/api/studio/leads/" + ids[1], json={"stage": "active"}, headers=A).json()["stage_name"] == "Active Opportunities"
    stats = client.get("/api/studio/analytics?tz=" + TZ, headers=A).json()
    assert stats["leads"]["win_rate"] == 0.5 and stats["leads"]["won_value_cents"] == 450000 and stats["leads"]["pipeline_value_cents"] == 420000
    assert stats["projects"]["total"] == 1 and stats["projects"]["booked_cents"] == 450000 and stats["projects"]["on_time_rate"] is None
    board = client.get("/api/studio/dashboard?tz=" + TZ, headers=A).json()
    assert board["open_projects"] == 1 and board["next_due"][0]["client"] == "Queen West Optics" and board["gmail_connected"] is False


def test_generation_specs_brand_and_contrast():
    client, _ = make()
    assert client.put("/api/studio/brand", json={"name": "DIGGITSTAAR", "colors": [{"hex": "gold"}]}, headers=A).status_code == 422
    assert client.put("/api/studio/brand", json={"name": "DIGGITSTAAR", "website": "http://diggitstaar.example"}, headers=A).status_code == 422
    brand = client.put("/api/studio/brand", json={"name": "DIGGITSTAAR", "tagline": "AI Content Studio", "heading_font": "Cinzel", "body_font": "Inter",
                                                  "website": "https://diggitstaar.example", "colors": [{"name": "Gold", "hex": "#d4af37"}, {"name": "Night", "hex": "#0B0F1A"}]}, headers=A).json()
    gold = brand["contrast"][0]
    assert gold["hex"] == "#D4AF37" and gold["best_text"] == "black" and gold["on_black"] == contrast("#D4AF37", "#000000") and gold["aa_text"] is True
    assert brand["contrast"][1]["best_text"] == "white" and contrast("#FFFFFF", "#000000") == 21.0
    script = client.post("/api/studio/scripts", json=SCRIPT, headers=A).json()
    video = client.post("/api/studio/jobs", json={"kind": "video", "title": "Launch reel", "aspect": "9:16", "resolution": "4K", "script_id": script["id"]}, headers=A).json()
    spec = video["spec"]
    assert (spec["width"], spec["height"], spec["fps"], spec["duration"]) == (2160, 3840, 30, 30) and len(spec["shots"]) == 5
    assert spec["brand"]["palette"] == ["#D4AF37", "#0B0F1A"] and video["status"] == "spec_ready" and video["render_provider_connected"] is False
    assert client.post("/api/studio/jobs", json={"kind": "video", "title": "No brief", "duration": 30}, headers=A).status_code == 422
    assert client.post("/api/studio/jobs", json={"kind": "image", "title": "Stills", "prompt": "Gold CN Tower at dusk", "aspect": "1:1", "count": 13}, headers=A).status_code == 422
    image = client.post("/api/studio/jobs", json={"kind": "image", "title": "Stills", "prompt": "Gold CN Tower at dusk", "aspect": "1:1", "count": 4, "apply_brand": False}, headers=A).json()
    assert (image["spec"]["width"], image["spec"]["height"], image["spec"]["count"]) == (1080, 1080, 4) and "brand" not in image["spec"]
    exported = client.get("/api/studio/jobs/" + video["id"] + "/spec", headers=A)
    assert exported.headers["content-disposition"].startswith("attachment;") and exported.json()["spec"]["width"] == 2160
    assert [j["kind"] for j in client.get("/api/studio/jobs?kind=image", headers=A).json()["jobs"]] == ["image"]
    assert client.get("/api/studio/jobs/" + video["id"] + "/spec", headers=B).status_code == 404


def test_campaign_schedule_calendar_assets_and_integrations(monkeypatch):
    client, db = make()
    assert campaign_plan("2026-12-07", 4, 2, ["tiktok"], 1000)["posts"][1]["date"] == "2026-12-10"
    bad = {"name": "Launch", "platforms": ["fax"], "videos": 12, "per_week": 3, "start_date": "2026-12-07"}
    assert client.post("/api/studio/campaigns", json=bad, headers=A).status_code == 422
    c = client.post("/api/studio/campaigns", json={"name": "Winter launch", "objective": "leads", "platforms": ["tiktok", "reels", "shorts"], "videos": 12,
                                                    "per_week": 3, "start_date": TODAY.isoformat(), "budget_cents": 600000}, headers=A).json()
    assert len(c["posts"]) == 12 and c["weeks"] == 4 and c["cost_per_video_cents"] == 50000 and c["remainder_cents"] == 0
    assert [p["date"] for p in c["posts"][:3]] == [(TODAY + timedelta(days=d)).isoformat() for d in (0, 2, 4)]
    assert [p["platform"] for p in c["posts"][:4]] == ["tiktok", "reels", "shorts", "tiktok"] and c["posting_connected"] is False
    client.post("/api/studio/projects", json={"title": "Pilot", "due_date": (TODAY + timedelta(days=1)).isoformat()}, headers=A)
    cal = client.get("/api/studio/calendar?days=7&tz=" + TZ, headers=A).json()
    assert [i["kind"] for i in cal["items"]].count("post") == 3 and [i["kind"] for i in cal["items"]].count("due") == 1
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    mp4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64
    up = client.post("/api/studio/assets", files={"file": ("frame.png", png, "image/png")}, headers=A).json()
    assert up["size"] == len(png)
    assert client.post("/api/studio/assets", files={"file": ("cut.mp4", mp4, "video/mp4")}, headers=A).status_code == 200
    assert client.post("/api/studio/assets", files={"file": ("page.html", b"<html></html>", "text/html")}, headers=A).status_code == 415
    assert client.post("/api/studio/assets", files={"file": ("fake.mp4", b"MZ\x90\x00" * 8, "video/mp4")}, headers=A).status_code == 415
    assert client.post("/api/studio/assets", files={"file": ("notes.txt", b"<script>alert(1)</script>", "text/plain")}, headers=A).status_code == 415
    got = client.get("/api/studio/assets/" + up["id"] + "/download", headers=A)
    assert got.content == png and got.headers["content-disposition"].startswith("attachment;") and got.headers["content-security-policy"] == "default-src 'none'; sandbox"
    assert client.get("/api/studio/assets/" + up["id"] + "/download", headers=B).status_code == 404
    listed = client.get("/api/studio/assets", headers=A).json()
    assert len(listed["assets"]) == 2 and "content" not in str(listed["assets"])
    # integrations: Gmail not configured until the Google app is registered; then connected once a token is held
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    status = {i["id"]: i["status"] for i in client.get("/api/studio/integrations", headers=A).json()["integrations"]}
    assert status == {"gmail": "not_configured", "canva": "not_configured", "openai": "key_not_set", "premiere": "file_export", "resolve": "file_export",
                      "after_effects": "not_connected", "photoshop": "not_connected", "drive": "not_connected"}
    monkeypatch.setenv("PROVIDER_TOKEN_ENCRYPTION_KEY", Fernet.generate_key().decode())
    monkeypatch.setenv("CONNECT_CALLBACK_ORIGIN", "https://hub.example.test")
    monkeypatch.setenv("CONNECT_GOOGLE_CLIENT_ID", "id"); monkeypatch.setenv("CONNECT_GOOGLE_CLIENT_SECRET", "secret")
    assert {i["id"]: i["status"] for i in client.get("/api/studio/integrations", headers=A).json()["integrations"]}["gmail"] == "ready_to_connect"
    db.provider_connections.docs.append({"user_id": "alice", "provider": "gmail", "tokens": "sealed", "reconnect_required": False})
    assert {i["id"]: i["status"] for i in client.get("/api/studio/integrations", headers=A).json()["integrations"]}["gmail"] == "connected"
    assert client.get("/api/studio/dashboard", headers=A).json()["gmail_connected"] is True
    assert client.get("/api/studio/dashboard", headers=B).json()["gmail_connected"] is False
