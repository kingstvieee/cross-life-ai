from copy import deepcopy
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from work_modules import build_work_router, parse_csv, parse_ics, shift_minutes


class Cursor:
    def __init__(self, docs): self.docs = docs
    async def to_list(self, limit): return self.docs[:limit]


class Collection:
    def __init__(self): self.docs = []
    def _match(self, d, q): return all(d.get(k) == v for k, v in q.items())
    def _view(self, d, projection): return {k: deepcopy(v) for k, v in d.items() if not (projection and projection.get(k) == 0)}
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


def make(privacy=None):
    db = SimpleNamespace(work_employment=Collection(), work_shifts=Collection(), work_finance=Collection(), work_documents=Collection(), portal_state=Collection())
    async def account(auth):
        if auth not in ("Bearer alice", "Bearer bob"): raise HTTPException(401, "missing_bearer")
        return {"user_id": auth.split()[1], "portal_privacy": privacy or {}}
    limits = []
    app = FastAPI(); app.include_router(build_work_router(db=db, require_account_user=account, limiter=lambda *a: limits.append(a)), prefix="/api")
    return TestClient(app), db

A, B = {"Authorization": "Bearer alice"}, {"Authorization": "Bearer bob"}
PDF = b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"


def test_signed_out_and_work_access_switched_off_are_refused():
    client, _ = make()
    for method, path in (("get", "/api/work/shifts"), ("get", "/api/work/finance"), ("get", "/api/work/documents"), ("get", "/api/work/workforce"), ("get", "/api/work/employment")):
        assert getattr(client, method)(path).status_code == 401
    off, _ = make({"work": {"access": False}})
    assert off.get("/api/work/shifts", headers=A).status_code == 403


def test_shifts_hours_overnight_overlap_duplicates_and_isolation():
    client, _ = make()
    assert shift_minutes("09:00", "17:30") == 510 and shift_minutes("22:00", "06:00") == 480
    for body in ({"date": "2026-12-07", "start": "09:00", "end": "17:00", "title": "Front desk", "location": "King St W"},
                 {"date": "2026-12-07", "start": "16:00", "end": "20:00", "title": "Inventory"},
                 {"date": "2026-12-08", "start": "22:00", "end": "06:00", "title": "Night audit"}):
        assert client.post("/api/work/shifts", json=body, headers=A).json() == {"added": 1, "duplicates": 0}
    assert client.post("/api/work/shifts", json={"date": "2026-12-07", "start": "09:00", "end": "17:00", "title": "Front desk"}, headers=A).status_code == 409
    for bad in ({"date": "2026-13-01", "start": "09:00", "end": "10:00"}, {"date": "2026-12-07", "start": "9am", "end": "10:00"}, {"date": "2026-12-07", "start": "09:00", "end": "25:00"}):
        assert client.post("/api/work/shifts", json=bad, headers=A).status_code == 422
    week = client.get("/api/work/shifts?start=2026-12-07&days=7", headers=A).json()
    assert [s["title"] for s in week["shifts"]] == ["Front desk", "Inventory", "Night audit"]
    assert week["total_minutes"] == 480 + 240 + 480 and len(week["overlaps"]) == 1 and week["to"] == "2026-12-13"
    assert client.get("/api/work/shifts?start=2026-12-07", headers=B).json()["shifts"] == []
    target = week["shifts"][0]["id"]
    assert client.delete("/api/work/shifts/" + target, headers=B).status_code == 404
    assert client.delete("/api/work/shifts/" + target, headers=A).json() == {"deleted": True}
    assert len(client.get("/api/work/shifts?start=2026-12-07", headers=A).json()["shifts"]) == 2


def test_finance_is_integer_cents_in_cad_with_month_summary():
    client, _ = make()
    for body in ({"date": "2026-12-01", "kind": "income", "category": "Salary", "amount_cents": 325000},
                 {"date": "2026-12-03", "kind": "expense", "category": "Software", "amount_cents": 4999, "note": "Design tools"},
                 {"date": "2026-12-04", "kind": "expense", "category": "Travel", "amount_cents": 12050},
                 {"date": "2026-12-05", "kind": "expense", "category": "Software", "amount_cents": 1},
                 {"date": "2026-11-28", "kind": "expense", "category": "Travel", "amount_cents": 99999}):
        saved = client.post("/api/work/finance", json=body, headers=A).json()
        assert saved["currency"] == "CAD" and isinstance(saved["amount_cents"], int)
    for bad in ({"date": "2026-12-01", "kind": "gift", "amount_cents": 5}, {"date": "2026-12-01", "kind": "income", "amount_cents": 0},
                {"date": "2026-12-01", "kind": "income", "amount_cents": 10.5}, {"date": "x", "kind": "income", "amount_cents": 5}):
        assert client.post("/api/work/finance", json=bad, headers=A).status_code == 422
    month = client.get("/api/work/finance?month=2026-12", headers=A).json()
    s = month["summary"]
    assert (s["income_cents"], s["expense_cents"], s["net_cents"], s["currency"], s["entries"]) == (325000, 17050, 307950, "CAD", 4)
    assert s["expenses_by_category"] == [{"category": "Travel", "amount_cents": 12050}, {"category": "Software", "amount_cents": 5000}]
    assert client.get("/api/work/finance?month=2026-12", headers=B).json()["summary"]["entries"] == 0
    assert client.get("/api/work/finance?month=2026-1", headers=A).status_code == 422
    entry = month["entries"][0]["id"]
    assert client.delete("/api/work/finance/" + entry, headers=B).status_code == 404 and client.delete("/api/work/finance/" + entry, headers=A).status_code == 200


def test_documents_upload_download_delete_and_refusals():
    client, db = make()
    up = client.post("/api/work/documents", files={"file": ("../../Offer letter.pdf", PDF, "application/pdf")}, headers=A)
    doc = up.json()
    assert up.status_code == 200 and doc["name"] == "Offer letter.pdf" and doc["size"] == len(PDF) and "content" not in doc
    listing = client.get("/api/work/documents", headers=A).json()
    assert [d["name"] for d in listing["documents"]] == ["Offer letter.pdf"] and listing["total_bytes"] == len(PDF) and "content" not in listing["documents"][0]
    got = client.get(f"/api/work/documents/{doc['id']}/download", headers=A)
    assert got.content == PDF and got.headers["content-disposition"].startswith("attachment;") and got.headers["x-content-type-options"] == "nosniff"
    assert client.get(f"/api/work/documents/{doc['id']}/download", headers=B).status_code == 404
    assert client.get(f"/api/work/documents/{doc['id']}/download").status_code == 401
    assert client.get("/api/work/documents", headers=B).json()["documents"] == []
    # refused: a type outside the list, content that is not what the name says, empty, too large, hidden names
    assert client.post("/api/work/documents", files={"file": ("run.html", b"<script>", "text/html")}, headers=A).status_code == 415
    assert client.post("/api/work/documents", files={"file": ("fake.pdf", b"<html>", "application/pdf")}, headers=A).status_code == 415
    assert client.post("/api/work/documents", files={"file": ("notes.txt", b"a\x00b", "text/plain")}, headers=A).status_code == 415
    assert client.post("/api/work/documents", files={"file": ("empty.txt", b"", "text/plain")}, headers=A).status_code == 422
    assert client.post("/api/work/documents", files={"file": ("big.txt", b"a" * (5 * 1024 * 1024 + 1), "text/plain")}, headers=A).status_code == 413
    assert client.post("/api/work/documents", files={"file": (".env", b"x", "text/plain")}, headers=A).status_code == 422
    assert client.delete("/api/work/documents/" + doc["id"], headers=B).status_code == 404
    assert client.delete("/api/work/documents/" + doc["id"], headers=A).json() == {"deleted": True} and db.work_documents.docs == []


ICS = "\r\n".join(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "DTSTART:20261207T140000Z", "DTEND:20261207T220000Z", "SUMMARY:Front desk\\, lobby", "LOCATION:King St W", "END:VEVENT",
                   "BEGIN:VEVENT", "DTSTART;TZID=America/Los_Angeles:20261208T060000", "DTEND;TZID=America/Los_Angeles:20261208T140000", "SUMMARY:Remote", " support", "RRULE:FREQ=WEEKLY", "END:VEVENT",
                   "BEGIN:VEVENT", "DTSTART;VALUE=DATE:20261209", "DTEND;VALUE=DATE:20261210", "SUMMARY:Holiday", "END:VEVENT",
                   "BEGIN:VEVENT", "DTSTART:20261210T090000", "SUMMARY:No end", "END:VEVENT",
                   "BEGIN:VEVENT", "DTSTART:garbage", "DTEND:20261210T100000", "END:VEVENT", "END:VCALENDAR"])


def test_ics_and_csv_parsers_convert_zones_and_count_what_they_skip():
    parsed = parse_ics(ICS, ZoneInfo("America/Toronto"))
    assert parsed["shifts"] == [
        {"date": "2026-12-07", "start": "09:00", "end": "17:00", "title": "Front desk, lobby", "location": "King St W", "notes": ""},
        {"date": "2026-12-08", "start": "09:00", "end": "17:00", "title": "Remotesupport", "location": "", "notes": ""}]
    assert parsed["skipped"] == {"all_day": 1, "no_end": 1, "unreadable": 1} and parsed["recurring_first_occurrence_only"] == 1
    rows = parse_csv("Date,Start,End,Role,Location\n2026-12-11,9:00 AM,5:30 PM,Cashier,Queen St\n2026-12-12,13:00,21:00,,\n12/13/2026,9:00,17:00,Bad date,\n2026-12-14,noon,17:00,Bad time,\n")
    assert [(s["date"], s["start"], s["end"], s["title"]) for s in rows["shifts"]] == [("2026-12-11", "09:00", "17:30", "Cashier"), ("2026-12-12", "13:00", "21:00", "Shift")]
    assert rows["skipped"]["unreadable"] == 2
    with pytest.raises(HTTPException):
        parse_csv("when,from,to\n")


def test_import_previews_without_saving_then_commits_only_new_shifts():
    client, db = make()
    client.post("/api/work/shifts", json={"date": "2026-12-07", "start": "09:00", "end": "17:00", "title": "Front desk, lobby"}, headers=A)
    preview = client.post("/api/work/import/preview?tz=America/Toronto", files={"file": ("schedule.ics", ICS.encode(), "text/calendar")}, headers=A).json()
    assert preview["saved"] is False and preview["found"] == 2 and [s["already_in_schedule"] for s in preview["shifts"]] == [True, False]
    assert len(db.work_shifts.docs) == 1
    commit = client.post("/api/work/import/commit", json={"shifts": [{k: s[k] for k in ("date", "start", "end", "title", "location", "notes")} for s in preview["shifts"]]}, headers=A).json()
    assert commit == {"added": 1, "duplicates": 1} and len(db.work_shifts.docs) == 2
    assert client.post("/api/work/import/preview", files={"file": ("schedule.xlsx", b"PK\x03\x04", "x")}, headers=A).status_code == 415
    assert client.post("/api/work/import/preview", files={"file": ("schedule.csv", b"\xff\xfe\x00", "text/csv")}, headers=A).status_code == 415
    assert client.post("/api/work/import/preview?tz=Mars/Olympus", files={"file": ("schedule.ics", ICS.encode(), "text/calendar")}, headers=A).status_code == 422


def test_employment_profile_and_hr_portal_is_an_https_link_only():
    client, _ = make()
    assert client.get("/api/work/employment", headers=A).json()["configured"] is False
    body = {"employer": "Maple Retail Inc.", "title": "Shift Lead", "employment_type": "employee", "start_date": "2025-03-03", "pay_period": "biweekly",
            "hr_contact_name": "People Team", "hr_contact_email": "people@maple.example", "hr_portal_url": "https://hr.maple.example/login"}
    assert client.put("/api/work/employment", json=body, headers=A).json()["configured"] is True
    got = client.get("/api/work/employment", headers=A).json()
    assert got["profile"]["employer"] == "Maple Retail Inc." and got["hr_system_connected"] is False and "user_id" not in got["profile"]
    for bad in ({"hr_portal_url": "http://hr.maple.example"}, {"hr_portal_url": "javascript:alert(1)"}, {"hr_portal_url": "https://user:pw@hr.maple.example"},
                {"hr_contact_email": "not-an-email"}, {"pay_period": "hourly"}, {"employer": " "}, {"start_date": "soon"}):
        assert client.put("/api/work/employment", json={**body, **bad}, headers=A).status_code == 422
    assert client.get("/api/work/employment", headers=B).json()["profile"] is None


def test_workforce_briefings_are_computed_from_the_accounts_own_data():
    client, db = make()
    from datetime import datetime
    today = datetime.now(ZoneInfo("America/Toronto")).date()
    db.portal_state.docs.append({"user_id": "alice", "portal": "work", "data": {"tasks": [
        {"id": "1", "title": "Finish Q4 client proposal", "priority": "urgent", "needs_you": True, "done": False},
        {"id": "2", "title": "Archive invoices", "priority": "low", "done": True}]}})
    client.post("/api/work/shifts", json={"date": today.isoformat(), "start": "09:00", "end": "17:00", "title": "Front desk"}, headers=A)
    client.post("/api/work/finance", json={"date": today.isoformat(), "kind": "income", "category": "Salary", "amount_cents": 250000}, headers=A)
    client.post("/api/work/finance", json={"date": today.isoformat(), "kind": "expense", "category": "Software", "amount_cents": 123456}, headers=A)
    client.post("/api/work/documents", files={"file": ("Contract.pdf", PDF, "application/pdf")}, headers=A)
    out = client.get("/api/work/workforce?tz=America/Toronto", headers=A).json()
    assert out["ai_generated"] is False and out["computed_from_your_work_data"] is True
    brief = {b["id"]: b for b in out["briefings"]}
    assert brief["priorities"]["headline"] == "1 open task, 1 urgent" and brief["priorities"]["lines"] == ["Finish Q4 client proposal (needs you)"]
    assert brief["schedule"]["headline"] == "1 shift in the next 7 days, 8 h 00 min"
    assert brief["finance"]["headline"].endswith("net $1,265.44 CAD") and "Software: $1,234.56 CAD" in brief["finance"]["lines"]
    assert brief["documents"]["lines"] == ["Contract.pdf"] and brief["employment"]["headline"] == "Employer not set up"
    assert all(b["prompt"].startswith("STAAR Work, ") for b in out["briefings"])
    empty = {b["id"]: b for b in client.get("/api/work/workforce", headers=B).json()["briefings"]}
    assert empty["priorities"]["lines"] == ["No open tasks in Projects & Tasks."] and empty["finance"]["headline"].endswith("net $0.00 CAD")
