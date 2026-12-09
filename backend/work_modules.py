"""STAAR Work functional modules: Employer / HR profile, Schedule & Shifts, Financial Command (CAD),
Documents & Files, Import Work Info and the AI Workforce briefings.

Everything here is the signed-in account's own data, stored on this server. Nothing in this module talks to an
employer, HR, payroll, bank or AI provider: an HR portal is a clearly external https link, imports are files the
person chose, and workforce briefings are computed from the account's own Work data (never model output).
Money is integer cents in Canadian dollars only.
"""
import csv
import hashlib
import io
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import quote, urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, File, Header, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

CURRENCY = "CAD"
MAX_SHIFTS, MAX_FINANCE, MAX_DOCUMENTS = 500, 2000, 100
MAX_DOCUMENT_BYTES, MAX_DOCUMENT_TOTAL_BYTES, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS = 5 * 1024 * 1024, 50 * 1024 * 1024, 1024 * 1024, 200
DOCUMENT_TYPES = {"pdf": "application/pdf", "png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "txt": "text/plain",
                  "csv": "text/csv", "ics": "text/calendar",
                  "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                  "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
MAGIC = {"pdf": b"%PDF-", "png": b"\x89PNG\r\n\x1a\n", "jpg": b"\xff\xd8\xff", "jpeg": b"\xff\xd8\xff", "docx": b"PK\x03\x04", "xlsx": b"PK\x03\x04"}
EMPLOYMENT_TYPES = ("employee", "contractor", "self-employed", "other")
PAY_PERIODS = ("weekly", "biweekly", "semimonthly", "monthly", "other")
TIME = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


def clean(value: Any, limit: int) -> str:
    return re.sub(r"[\x00-\x1f\x7f]+", " ", value).strip()[:limit] if isinstance(value, str) else ""


def parse_day(value: Any) -> str:
    try:
        return date.fromisoformat(value).isoformat() if isinstance(value, str) and len(value) == 10 else ""
    except ValueError:
        return ""


def zone(name: Optional[str]) -> ZoneInfo:
    try:
        return ZoneInfo(name or "America/Toronto")
    except (ZoneInfoNotFoundError, ValueError, OSError):
        raise HTTPException(422, "unknown_time_zone")


def shift_minutes(start: str, end: str) -> int:
    """Worked minutes; an end at or before the start is an overnight shift ending the next day."""
    a, b = (int(v[:2]) * 60 + int(v[3:]) for v in (start, end))
    return b - a if b > a else b + 1440 - a


def clean_shift(raw: Dict[str, Any]) -> Dict[str, Any]:
    day, start, end = parse_day(raw.get("date")), raw.get("start"), raw.get("end")
    if not day or not isinstance(start, str) or not isinstance(end, str) or not TIME.match(start) or not TIME.match(end):
        raise HTTPException(422, "invalid_shift_time")
    return {"date": day, "start": start, "end": end, "minutes": shift_minutes(start, end),
            "title": clean(raw.get("title"), 80) or "Shift", "location": clean(raw.get("location"), 120), "notes": clean(raw.get("notes"), 500)}


def https_link(value: Any) -> str:
    """An HR portal is only ever an external https link: no credentials, no other scheme."""
    text = clean(value, 300)
    if not text:
        return ""
    p = urlsplit(text)
    if p.scheme != "https" or not p.hostname or "." not in p.hostname or p.username or p.password:
        raise HTTPException(422, "hr_portal_must_be_https_link")
    return text


def overlaps(shifts: List[Dict[str, Any]]) -> List[List[str]]:
    """Pairs of shifts on the same day whose times overlap (overnight ends are compared on the start day)."""
    found = []
    ordered = sorted(shifts, key=lambda s: (s["date"], s["start"]))
    for i, a in enumerate(ordered):
        a0 = int(a["start"][:2]) * 60 + int(a["start"][3:])
        for b in ordered[i + 1:]:
            if b["date"] != a["date"]:
                break
            b0 = int(b["start"][:2]) * 60 + int(b["start"][3:])
            if b0 < a0 + a["minutes"]:
                found.append([a["id"], b["id"]])
    return found


# ---------------------------------------------------------------- imports (.ics / .csv)
def _unfold(text: str) -> List[str]:
    lines: List[str] = []
    for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if line[:1] in (" ", "\t") and lines:
            lines[-1] += line[1:]
        else:
            lines.append(line)
    return lines


def _ics_text(value: str) -> str:
    return clean(value.replace("\\n", " ").replace("\\N", " ").replace("\\,", ",").replace("\\;", ";").replace("\\\\", "\\"), 120)


def _ics_moment(params: Dict[str, str], value: str, tz: ZoneInfo):
    """Return (local datetime in tz, all_day). Floating times are wall-clock times in the person's zone."""
    if params.get("VALUE") == "DATE" or re.fullmatch(r"\d{8}", value):
        return datetime.strptime(value[:8], "%Y%m%d"), True
    m = re.fullmatch(r"(\d{8}T\d{6})(Z?)", value)
    if not m:
        raise ValueError("time")
    moment = datetime.strptime(m.group(1), "%Y%m%dT%H%M%S")
    if m.group(2):
        return moment.replace(tzinfo=timezone.utc).astimezone(tz).replace(tzinfo=None), False
    if params.get("TZID"):
        try:
            return moment.replace(tzinfo=ZoneInfo(params["TZID"])).astimezone(tz).replace(tzinfo=None), False
        except (ZoneInfoNotFoundError, ValueError, OSError):
            raise ValueError("zone")
    return moment, False


def parse_ics(text: str, tz: ZoneInfo) -> Dict[str, Any]:
    shifts, skipped, recurring, event = [], {"all_day": 0, "no_end": 0, "unreadable": 0}, 0, None
    for line in _unfold(text):
        if line == "BEGIN:VEVENT":
            event = {}
        elif line == "END:VEVENT" and event is not None:
            try:
                if "DTSTART" not in event:
                    raise ValueError("start")
                start, all_day = _ics_moment(*event["DTSTART"], tz)
                if all_day:
                    skipped["all_day"] += 1
                elif "DTEND" not in event:
                    skipped["no_end"] += 1
                else:
                    end, _ = _ics_moment(*event["DTEND"], tz)
                    if end <= start or end - start > timedelta(hours=24):
                        raise ValueError("span")
                    if "RRULE" in event:
                        recurring += 1
                    shifts.append({"date": start.date().isoformat(), "start": start.strftime("%H:%M"), "end": end.strftime("%H:%M"),
                                   "title": _ics_text(event.get("SUMMARY", ({}, ""))[1])[:80] or "Shift",
                                   "location": _ics_text(event.get("LOCATION", ({}, ""))[1]), "notes": ""})
            except (ValueError, KeyError):
                skipped["unreadable"] += 1
            event = None
        elif event is not None and ":" in line:
            head, value = line.split(":", 1)
            name, *rest = head.split(";")
            event[name.upper()] = ({k.upper(): v.strip('"') for k, v in (p.split("=", 1) for p in rest if "=" in p)}, value)
    return {"shifts": shifts, "skipped": skipped, "recurring_first_occurrence_only": recurring}


def _clock(value: str) -> str:
    text = value.strip().upper().replace(".", "")
    m = re.fullmatch(r"(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?", text)
    if not m:
        raise ValueError("time")
    hour, minute, half = int(m.group(1)), int(m.group(2)), m.group(3)
    if half:
        if not 1 <= hour <= 12:
            raise ValueError("time")
        hour = hour % 12 + (12 if half == "PM" else 0)
    if hour > 23 or minute > 59:
        raise ValueError("time")
    return f"{hour:02d}:{minute:02d}"


def parse_csv(text: str) -> Dict[str, Any]:
    reader = csv.DictReader(io.StringIO(text))
    names = {(n or "").strip().lower(): n for n in (reader.fieldnames or [])}
    column = lambda *options: next((names[o] for o in options if o in names), None)
    day, start, end = column("date", "day"), column("start", "start time"), column("end", "end time")
    if not day or not start or not end:
        raise HTTPException(422, "csv_needs_date_start_end_columns")
    title, place, notes = column("title", "role", "shift"), column("location", "site"), column("notes", "note")
    shifts, unreadable = [], 0
    for row in reader:
        try:
            when = parse_day((row.get(day) or "").strip())
            if not when:
                raise ValueError("date")
            shifts.append({"date": when, "start": _clock(row.get(start) or ""), "end": _clock(row.get(end) or ""),
                           "title": clean(row.get(title) if title else "", 80) or "Shift",
                           "location": clean(row.get(place) if place else "", 120), "notes": clean(row.get(notes) if notes else "", 500)})
        except ValueError:
            unreadable += 1
    return {"shifts": shifts, "skipped": {"all_day": 0, "no_end": 0, "unreadable": unreadable}, "recurring_first_occurrence_only": 0}


# ---------------------------------------------------------------- request bodies
class ShiftIn(BaseModel):
    date: str
    start: str
    end: str
    title: str = ""
    location: str = ""
    notes: str = ""


class ShiftBatch(BaseModel):
    shifts: List[ShiftIn] = Field(max_length=MAX_IMPORT_ROWS)


class FinanceIn(BaseModel):
    date: str
    kind: str
    category: str = ""
    amount_cents: int
    note: str = ""


class EmploymentIn(BaseModel):
    employer: str = ""
    title: str = ""
    employment_type: str = "employee"
    start_date: str = ""
    pay_period: str = "biweekly"
    hr_contact_name: str = ""
    hr_contact_email: str = ""
    hr_portal_url: str = ""


def build_work_router(*, db, require_account_user, limiter):
    def private_response(response: Response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
    router = APIRouter(prefix="/work", dependencies=[Depends(private_response)])

    async def account(authorization) -> str:
        user = await require_account_user(authorization)
        if ((user.get("portal_privacy") or {}).get("work") or {}).get("access") is False:
            raise HTTPException(403, "portal_access_denied")
        return user["user_id"]

    async def rows(collection, user_id: str, limit: int, projection=None) -> List[Dict[str, Any]]:
        return await collection.find({"user_id": user_id}, projection or {"_id": 0}).to_list(limit)

    def public(doc: Dict[str, Any]) -> Dict[str, Any]:
        return {k: v for k, v in doc.items() if k not in ("_id", "user_id", "content")}

    # ---- Employer / HR profile (Set Up Manually)
    @router.get("/employment")
    async def employment(authorization: str = Header(None)):
        user_id = await account(authorization)
        doc = await db.work_employment.find_one({"user_id": user_id}, {"_id": 0})
        return {"configured": bool(doc and doc.get("employer")), "profile": public(doc) if doc else None,
                "hr_system_connected": False,
                "note": "A direct HR or payroll connection needs that employer's own authorization. The HR portal link opens their website; its data is not linked to STAAR Hub."}

    @router.put("/employment")
    async def save_employment(body: EmploymentIn, authorization: str = Header(None)):
        user_id = await account(authorization); limiter("work_write:" + user_id, 120, 3600)
        if body.employment_type not in EMPLOYMENT_TYPES or body.pay_period not in PAY_PERIODS:
            raise HTTPException(422, "invalid_employment_option")
        email = clean(body.hr_contact_email, 160)
        if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            raise HTTPException(422, "invalid_hr_contact_email")
        if body.start_date and not parse_day(body.start_date):
            raise HTTPException(422, "invalid_start_date")
        profile = {"employer": clean(body.employer, 120), "title": clean(body.title, 120), "employment_type": body.employment_type,
                   "start_date": parse_day(body.start_date), "pay_period": body.pay_period, "hr_contact_name": clean(body.hr_contact_name, 120),
                   "hr_contact_email": email, "hr_portal_url": https_link(body.hr_portal_url), "updated_at": datetime.now(timezone.utc).isoformat()}
        if not profile["employer"]:
            raise HTTPException(422, "employer_required")
        await db.work_employment.update_one({"user_id": user_id}, {"$set": profile}, upsert=True)
        return {"configured": True, "profile": profile}

    # ---- Schedule & Shifts
    async def shift_list(user_id: str) -> List[Dict[str, Any]]:
        return sorted((public(d) for d in await rows(db.work_shifts, user_id, MAX_SHIFTS)), key=lambda s: (s["date"], s["start"]))

    @router.get("/shifts")
    async def shifts(start: Optional[str] = None, days: int = 7, tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await account(authorization)
        if not 1 <= days <= 62:
            raise HTTPException(422, "invalid_range")
        first = parse_day(start) or datetime.now(zone(tz)).date().isoformat()
        last = (date.fromisoformat(first) + timedelta(days=days - 1)).isoformat()
        every = await shift_list(user_id)
        window = [s for s in every if first <= s["date"] <= last]
        return {"from": first, "to": last, "shifts": window, "total_minutes": sum(s["minutes"] for s in window),
                "overlaps": overlaps(window), "all_count": len(every)}

    async def add_shifts(user_id: str, incoming: List[Dict[str, Any]]) -> Dict[str, int]:
        existing = await shift_list(user_id)
        seen = {(s["date"], s["start"], s["end"], s["title"]) for s in existing}
        added = duplicates = 0
        for shift in incoming:
            key = (shift["date"], shift["start"], shift["end"], shift["title"])
            if key in seen:
                duplicates += 1; continue
            if len(existing) + added >= MAX_SHIFTS:
                raise HTTPException(409, "shift_limit_reached")
            seen.add(key); added += 1
            await db.work_shifts.insert_one({**shift, "id": uuid.uuid4().hex, "user_id": user_id})
        return {"added": added, "duplicates": duplicates}

    @router.post("/shifts")
    async def create_shift(body: ShiftIn, authorization: str = Header(None)):
        user_id = await account(authorization); limiter("work_write:" + user_id, 120, 3600)
        result = await add_shifts(user_id, [clean_shift(body.model_dump())])
        if not result["added"]:
            raise HTTPException(409, "shift_already_exists")
        return result

    @router.delete("/shifts/{shift_id}")
    async def delete_shift(shift_id: str, authorization: str = Header(None)):
        user_id = await account(authorization)
        if not await db.work_shifts.find_one({"user_id": user_id, "id": shift_id}):
            raise HTTPException(404, "shift_not_found")
        await db.work_shifts.delete_one({"user_id": user_id, "id": shift_id})
        return {"deleted": True}

    # ---- Financial Command (CAD)
    def clean_entry(body: FinanceIn) -> Dict[str, Any]:
        day = parse_day(body.date)
        if not day or body.kind not in ("income", "expense") or not 1 <= body.amount_cents <= 10_000_000_00:
            raise HTTPException(422, "invalid_finance_entry")
        return {"date": day, "kind": body.kind, "category": clean(body.category, 40) or "General", "amount_cents": int(body.amount_cents),
                "currency": CURRENCY, "note": clean(body.note, 200)}

    def summarize(entries: List[Dict[str, Any]], month: str) -> Dict[str, Any]:
        chosen = [e for e in entries if e["date"].startswith(month)]
        total = lambda kind: sum(e["amount_cents"] for e in chosen if e["kind"] == kind)
        by: Dict[str, int] = {}
        for e in chosen:
            if e["kind"] == "expense":
                by[e["category"]] = by.get(e["category"], 0) + e["amount_cents"]
        return {"month": month, "currency": CURRENCY, "income_cents": total("income"), "expense_cents": total("expense"),
                "net_cents": total("income") - total("expense"), "entries": len(chosen),
                "expenses_by_category": [{"category": k, "amount_cents": v} for k, v in sorted(by.items(), key=lambda kv: (-kv[1], kv[0]))]}

    async def finance_list(user_id: str) -> List[Dict[str, Any]]:
        return sorted((public(d) for d in await rows(db.work_finance, user_id, MAX_FINANCE)), key=lambda e: (e["date"], e["id"]), reverse=True)

    @router.get("/finance")
    async def finance(month: Optional[str] = None, tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await account(authorization)
        month = month or datetime.now(zone(tz)).strftime("%Y-%m")
        if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
            raise HTTPException(422, "invalid_month")
        entries = await finance_list(user_id)
        return {"summary": summarize(entries, month), "entries": [e for e in entries if e["date"].startswith(month)]}

    @router.post("/finance")
    async def add_entry(body: FinanceIn, authorization: str = Header(None)):
        user_id = await account(authorization); limiter("work_write:" + user_id, 120, 3600)
        if len(await rows(db.work_finance, user_id, MAX_FINANCE)) >= MAX_FINANCE:
            raise HTTPException(409, "finance_limit_reached")
        entry = {**clean_entry(body), "id": uuid.uuid4().hex}
        await db.work_finance.insert_one({**entry, "user_id": user_id})
        return entry

    @router.delete("/finance/{entry_id}")
    async def delete_entry(entry_id: str, authorization: str = Header(None)):
        user_id = await account(authorization)
        if not await db.work_finance.find_one({"user_id": user_id, "id": entry_id}):
            raise HTTPException(404, "entry_not_found")
        await db.work_finance.delete_one({"user_id": user_id, "id": entry_id})
        return {"deleted": True}

    # ---- Documents & Files
    async def document_list(user_id: str) -> List[Dict[str, Any]]:
        docs = await rows(db.work_documents, user_id, MAX_DOCUMENTS, {"_id": 0, "content": 0})
        return sorted((public(d) for d in docs), key=lambda d: d["uploaded_at"], reverse=True)

    async def read_upload(file: UploadFile, limit: int, too_large: str) -> bytes:
        data = await file.read(limit + 1)
        if len(data) > limit:
            raise HTTPException(413, too_large)
        if not data:
            raise HTTPException(422, "empty_file")
        return data

    def file_name(file: UploadFile) -> str:
        name = clean((file.filename or "").replace("\\", "/").rsplit("/", 1)[-1], 120)
        if not name or name.startswith(".") or "." not in name:
            raise HTTPException(422, "file_name_required")
        return name

    @router.get("/documents")
    async def documents(authorization: str = Header(None)):
        user_id = await account(authorization); found = await document_list(user_id)
        return {"documents": found, "total_bytes": sum(d["size"] for d in found),
                "limits": {"files": MAX_DOCUMENTS, "file_bytes": MAX_DOCUMENT_BYTES, "total_bytes": MAX_DOCUMENT_TOTAL_BYTES, "types": sorted(DOCUMENT_TYPES)}}

    @router.post("/documents")
    async def upload_document(file: UploadFile = File(...), authorization: str = Header(None)):
        user_id = await account(authorization); limiter("work_upload:" + user_id, 40, 3600)
        name = file_name(file); kind = name.rsplit(".", 1)[-1].lower()
        if kind not in DOCUMENT_TYPES:
            raise HTTPException(415, "unsupported_document_type")
        data = await read_upload(file, MAX_DOCUMENT_BYTES, "document_too_large")
        if kind in MAGIC and not data.startswith(MAGIC[kind]):
            raise HTTPException(415, "document_content_does_not_match_type")
        if kind in ("txt", "csv", "ics") and b"\x00" in data:
            raise HTTPException(415, "document_content_does_not_match_type")
        existing = await document_list(user_id)
        if len(existing) >= MAX_DOCUMENTS or sum(d["size"] for d in existing) + len(data) > MAX_DOCUMENT_TOTAL_BYTES:
            raise HTTPException(409, "document_storage_full")
        doc = {"id": uuid.uuid4().hex, "name": name, "type": kind, "size": len(data), "sha256": hashlib.sha256(data).hexdigest(),
               "uploaded_at": datetime.now(timezone.utc).isoformat()}
        await db.work_documents.insert_one({**doc, "user_id": user_id, "content": data})
        return doc

    @router.get("/documents/{document_id}/download")
    async def download_document(document_id: str, authorization: str = Header(None)):
        user_id = await account(authorization)
        doc = await db.work_documents.find_one({"user_id": user_id, "id": document_id})
        if not doc:
            raise HTTPException(404, "document_not_found")
        # Always a download, never rendered by this origin.
        return Response(content=bytes(doc["content"]), media_type=DOCUMENT_TYPES[doc["type"]], headers={
            "Content-Disposition": "attachment; filename*=UTF-8''" + quote(doc["name"]), "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "no-store"})

    @router.delete("/documents/{document_id}")
    async def delete_document(document_id: str, authorization: str = Header(None)):
        user_id = await account(authorization)
        if not await db.work_documents.find_one({"user_id": user_id, "id": document_id}, {"_id": 0, "content": 0}):
            raise HTTPException(404, "document_not_found")
        await db.work_documents.delete_one({"user_id": user_id, "id": document_id})
        return {"deleted": True}

    # ---- Import Work Info: preview a chosen file, then add only what the person confirms
    @router.post("/import/preview")
    async def import_preview(file: UploadFile = File(...), tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await account(authorization); limiter("work_upload:" + user_id, 40, 3600)
        name = file_name(file); kind = name.rsplit(".", 1)[-1].lower()
        if kind not in ("ics", "csv"):
            raise HTTPException(415, "import_needs_ics_or_csv")
        data = await read_upload(file, MAX_IMPORT_BYTES, "import_too_large")
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise HTTPException(415, "import_must_be_utf8_text")
        parsed = parse_ics(text, zone(tz)) if kind == "ics" else parse_csv(text)
        shifts = sorted((clean_shift(s) for s in parsed["shifts"]), key=lambda s: (s["date"], s["start"]))
        existing = {(s["date"], s["start"], s["end"], s["title"]) for s in await shift_list(user_id)}
        for s in shifts:
            s["already_in_schedule"] = (s["date"], s["start"], s["end"], s["title"]) in existing
        return {"file": name, "format": kind, "found": len(shifts), "truncated": len(shifts) > MAX_IMPORT_ROWS, "shifts": shifts[:MAX_IMPORT_ROWS],
                "skipped": parsed["skipped"], "recurring_first_occurrence_only": parsed["recurring_first_occurrence_only"], "saved": False}

    @router.post("/import/commit")
    async def import_commit(body: ShiftBatch, authorization: str = Header(None)):
        user_id = await account(authorization); limiter("work_write:" + user_id, 120, 3600)
        return await add_shifts(user_id, [clean_shift(s.model_dump()) for s in body.shifts])

    # ---- AI Workforce: briefings computed from the account's own Work data
    @router.get("/workforce")
    async def workforce(tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await account(authorization); here = zone(tz); today = datetime.now(here).date()
        money = lambda cents: ("-" if cents < 0 else "") + f"${abs(cents) // 100:,}.{abs(cents) % 100:02d} {CURRENCY}"
        state = await db.portal_state.find_one({"user_id": user_id, "portal": "work"}, {"_id": 0})
        tasks = [t for t in ((state or {}).get("data") or {}).get("tasks") or [] if isinstance(t, dict) and isinstance(t.get("title"), str)]
        open_tasks = [t for t in tasks if not t.get("done")]
        urgent = [t for t in open_tasks if t.get("priority") == "urgent"]
        week = [s for s in await shift_list(user_id) if today.isoformat() <= s["date"] <= (today + timedelta(days=6)).isoformat()]
        clash = overlaps(week); minutes = sum(s["minutes"] for s in week)
        summary = summarize(await finance_list(user_id), today.strftime("%Y-%m"))
        docs = await document_list(user_id)
        job = await db.work_employment.find_one({"user_id": user_id}, {"_id": 0})
        briefs = [
            {"id": "priorities", "agent": "Priority Officer", "headline": f"{len(open_tasks)} open task{'s' if len(open_tasks) != 1 else ''}, {len(urgent)} urgent",
             "lines": [clean(t["title"], 120) + (" (needs you)" if t.get("needs_you") else "") for t in (urgent or open_tasks)[:5]] or ["No open tasks in Projects & Tasks."]},
            {"id": "schedule", "agent": "Shift Planner", "headline": f"{len(week)} shift{'s' if len(week) != 1 else ''} in the next 7 days, {minutes // 60} h {minutes % 60:02d} min",
             "lines": [f"{s['date']} {s['start']}–{s['end']} {s['title']}" for s in week[:5]] + ([f"{len(clash)} overlapping pair{'s' if len(clash) != 1 else ''} to resolve"] if clash else []) or ["No shifts in the next 7 days."]},
            {"id": "finance", "agent": "Finance Analyst", "headline": f"{summary['month']}: net {money(summary['net_cents'])}",
             "lines": [f"Income {money(summary['income_cents'])}", f"Expenses {money(summary['expense_cents'])}"] + [f"{c['category']}: {money(c['amount_cents'])}" for c in summary["expenses_by_category"][:3]]},
            {"id": "documents", "agent": "Records Clerk", "headline": f"{len(docs)} document{'s' if len(docs) != 1 else ''} on file",
             "lines": [d["name"] for d in docs[:3]] or ["No documents uploaded yet."]},
            {"id": "employment", "agent": "HR Liaison", "headline": (f"{clean(job.get('title'), 60) or 'Role'} at {clean(job.get('employer'), 60)}" if job and job.get("employer") else "Employer not set up"),
             "lines": ([f"Pay period: {job['pay_period']}"] + (["HR portal link saved (external site)"] if job.get("hr_portal_url") else [])) if job and job.get("employer") else ["Add your job in Set Up Manually."]},
        ]
        for brief in briefs:
            brief["prompt"] = f"STAAR Work, {brief['agent']} briefing. {brief['headline']}. " + "; ".join(brief["lines"]) + ". Help me decide the next step. Treat these as my own notes, not verified records."
        return {"generated_on": today.isoformat(), "time_zone": str(here), "computed_from_your_work_data": True, "ai_generated": False, "briefings": briefs}

    return router
