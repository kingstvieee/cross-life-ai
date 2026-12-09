"""DIGGITSTAAR AI Content Studio modules (B258): every control on the locked DIGGITSTAAR studio artwork as a working tool.

Project Workflow and Projects, Leads & Opportunities, Write Scripts (with captions), Voice & Narration timing,
Generate Video / Generate Images production specs, Design & Brand, Campaign Builder, Team and Workload, Calendar,
Assets, Analytics, the Dashboard and Tools & Integrations.

Everything here is the signed-in account's own studio data on this server. Nothing in this module calls an AI,
render, social or mail provider: scripts, captions, timings, schedules and briefings are computed from what the person
entered (ai_generated is always False), generation jobs are saved production specs until a render provider is
connected, and Gmail counts come only from the separate read-only Gmail label connection. Money is integer cents in
Canadian dollars only.
"""
import hashlib
import json
import math
import os
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import quote, urlsplit

from fastapi import APIRouter, Depends, File, Header, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from provider_connections import configuration
from work_modules import clean, parse_day, zone

CURRENCY = "CAD"
STAGES = ("brief", "creation", "edit", "review", "deliver")
STAGE_NAMES = {"brief": "Brief & Prep", "creation": "Content Creation", "edit": "Edit & Animate", "review": "Client Review", "deliver": "Deliver & Archive"}
LEAD_STAGES = ("new", "active", "proposal", "negotiation", "won", "lost")
LEAD_NAMES = {"new": "New Leads", "active": "Active Opportunities", "proposal": "Proposals Sent", "negotiation": "In Negotiation", "won": "Won", "lost": "Lost"}
OPEN_LEADS = ("new", "active", "proposal", "negotiation")
LEAD_SOURCES = ("gmail", "referral", "website", "social", "event", "other")
PLATFORMS = {"tiktok": "TikTok", "reels": "Instagram Reels", "shorts": "YouTube Shorts", "linkedin": "LinkedIn", "youtube": "YouTube"}
OBJECTIVES = ("awareness", "leads", "sales", "launch")
DURATIONS = (15, 30, 45, 60)
ASPECTS = {"9:16": (1080, 1920), "1:1": (1080, 1080), "4:5": (1080, 1350), "16:9": (1920, 1080)}
# Short-form beat plan: share of the running time for each beat, in order.
BEATS = (("hook", "Hook", .12), ("problem", "Problem", .18), ("offer", "Offer", .35), ("proof", "Proof", .20), ("cta", "Call to action", .15))
WORDS_PER_SECOND = 2.5  # 150 words a minute, a steady voice-over pace
MAX = {"projects": 500, "leads": 1000, "scripts": 300, "jobs": 500, "campaigns": 100, "team": 50, "assets": 200}
MAX_ASSET_BYTES, MAX_ASSET_TOTAL_BYTES = 12 * 1024 * 1024, 120 * 1024 * 1024
ASSET_TYPES = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp", "gif": "image/gif",
               "mp4": "video/mp4", "mov": "video/quicktime", "mp3": "audio/mpeg", "wav": "audio/wav", "m4a": "audio/mp4",
               "pdf": "application/pdf", "txt": "text/plain", "srt": "application/x-subrip"}
HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")


def asset_matches(kind: str, data: bytes) -> bool:
    """The file's first bytes must match its extension (no renamed executables or HTML)."""
    head = data[:16]
    if kind == "png": return head.startswith(b"\x89PNG\r\n\x1a\n")
    if kind in ("jpg", "jpeg"): return head.startswith(b"\xff\xd8\xff")
    if kind == "gif": return head[:6] in (b"GIF87a", b"GIF89a")
    if kind == "webp": return head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    if kind == "wav": return head[:4] == b"RIFF" and head[8:12] == b"WAVE"
    if kind in ("mp4", "mov", "m4a"): return head[4:8] in (b"ftyp", b"moov", b"wide", b"mdat")
    if kind == "mp3": return head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0)
    if kind == "pdf": return head.startswith(b"%PDF-")
    if kind in ("txt", "srt"):
        if b"\x00" in data: return False
        try: data.decode("utf-8-sig")
        except UnicodeDecodeError: return False
        return not re.search(rb"<\s*(script|html|iframe)", data[:4096], re.I)
    return False


def money(cents: int) -> str:
    return ("-" if cents < 0 else "") + f"${abs(cents) // 100:,}.{abs(cents) % 100:02d} {CURRENCY}"


def https_site(value: Any) -> str:
    text = clean(value, 300)
    if not text:
        return ""
    p = urlsplit(text)
    if p.scheme != "https" or not p.hostname or "." not in p.hostname or p.username or p.password:
        raise HTTPException(422, "website_must_be_https_link")
    return text


def email_or_blank(value: Any) -> str:
    text = clean(value, 160)
    if text and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", text):
        raise HTTPException(422, "invalid_email")
    return text


# ---------------------------------------------------------------- scripts, captions and narration
def half(value: float) -> float:
    return round(value * 2) / 2


def build_script(raw: Dict[str, Any]) -> Dict[str, Any]:
    """A short-form script laid out on the beat plan: start/end seconds, a word budget and the words written."""
    duration = raw.get("duration")
    if duration not in DURATIONS:
        raise HTTPException(422, "invalid_script_duration")
    platform = raw.get("platform")
    if platform not in PLATFORMS:
        raise HTTPException(422, "invalid_platform")
    beats, start, share = [], 0.0, 0.0
    for i, (key, name, part) in enumerate(BEATS):
        share += part
        end = float(duration) if i == len(BEATS) - 1 else half(duration * share)
        text = clean(raw.get(key), 600)
        words = len(text.split())
        budget = int((end - start) * WORDS_PER_SECOND)
        beats.append({"key": key, "name": name, "start": start, "end": end, "seconds": end - start, "text": text,
                      "words": words, "word_budget": budget, "over_budget": words > budget})
        start = end
    words = sum(b["words"] for b in beats)
    return {"title": clean(raw.get("title"), 120), "platform": platform, "platform_name": PLATFORMS[platform], "duration": duration,
            "beats": beats, "words": words, "spoken_seconds": round(words / WORDS_PER_SECOND, 1),
            "fits": words / WORDS_PER_SECOND <= duration and not any(b["over_budget"] for b in beats),
            "missing": [b["name"] for b in beats if not b["text"]], "ai_generated": False}


def timecode(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def captions(script: Dict[str, Any], max_words: int = 7) -> str:
    """SubRip captions: each beat's words in chunks of up to seven, spread evenly over the beat's time."""
    cues, n = [], 0
    for beat in script["beats"]:
        words = beat["text"].split()
        if not words:
            continue
        chunks = [words[i:i + max_words] for i in range(0, len(words), max_words)]
        step = beat["seconds"] / len(chunks)
        for j, chunk in enumerate(chunks):
            n += 1
            a, b = beat["start"] + j * step, beat["start"] + (j + 1) * step
            cues.append(f"{n}\n{timecode(a)} --> {timecode(b)}\n{' '.join(chunk)}\n")
    return "\n".join(cues)


def narration(script: Dict[str, Any], wpm: int) -> Dict[str, Any]:
    text = " ".join(b["text"] for b in script["beats"] if b["text"])
    words = len(text.split())
    seconds = round(words * 60 / wpm, 1)
    return {"text": text, "words": words, "wpm": wpm, "seconds": seconds, "duration": script["duration"], "fits": seconds <= script["duration"],
            "wpm_to_fit": math.ceil(words * 60 / script["duration"]) if words else 0,
            "lines": [{"name": b["name"], "start": b["start"], "end": b["end"], "text": b["text"]} for b in script["beats"] if b["text"]]}


# ---------------------------------------------------------------- brand
def luminance(hex_color: str) -> float:
    def channel(c: int) -> float:
        v = c / 255
        return v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    return .2126 * channel(r) + .7152 * channel(g) + .0722 * channel(b)


def contrast(a: str, b: str) -> float:
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return round((la + .05) / (lb + .05), 2)


# ---------------------------------------------------------------- campaigns
def campaign_plan(start: str, videos: int, per_week: int, platforms: List[str], budget_cents: int) -> Dict[str, Any]:
    first = date.fromisoformat(start)
    offsets = [n * 7 // per_week for n in range(per_week)]
    posts = []
    for k in range(videos):
        day = first + timedelta(days=(k // per_week) * 7 + offsets[k % per_week])
        platform = platforms[k % len(platforms)]
        posts.append({"n": k + 1, "date": day.isoformat(), "platform": platform, "platform_name": PLATFORMS[platform]})
    return {"posts": posts, "weeks": math.ceil(videos / per_week), "end_date": posts[-1]["date"],
            "cost_per_video_cents": budget_cents // videos, "remainder_cents": budget_cents % videos}


# ---------------------------------------------------------------- request bodies
class ProjectIn(BaseModel):
    title: str = Field(max_length=200)
    client: str = Field(default="", max_length=200)
    deliverables: int = 1
    due_date: str = ""
    fee_cents: int = 0
    hours_estimate: int = 0
    assignee_id: str = Field(default="", max_length=64)
    notes: str = Field(default="", max_length=1000)


class ProjectPatch(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    client: Optional[str] = Field(default=None, max_length=200)
    deliverables: Optional[int] = None
    due_date: Optional[str] = None
    fee_cents: Optional[int] = None
    hours_estimate: Optional[int] = None
    assignee_id: Optional[str] = Field(default=None, max_length=64)
    notes: Optional[str] = Field(default=None, max_length=1000)


class MoveIn(BaseModel):
    direction: int


class LeadIn(BaseModel):
    name: str = Field(max_length=200)
    company: str = Field(default="", max_length=200)
    email: str = Field(default="", max_length=200)
    source: str = "other"
    value_cents: int = 0
    stage: str = "new"
    next_step: str = Field(default="", max_length=300)


class LeadPatch(BaseModel):
    stage: Optional[str] = None
    value_cents: Optional[int] = None
    next_step: Optional[str] = Field(default=None, max_length=300)


class ConvertIn(BaseModel):
    title: str = Field(default="", max_length=200)
    due_date: str = ""
    hours_estimate: int = 0


class ScriptIn(BaseModel):
    title: str = Field(default="", max_length=200)
    platform: str = "tiktok"
    duration: int = 30
    hook: str = Field(default="", max_length=800)
    problem: str = Field(default="", max_length=800)
    offer: str = Field(default="", max_length=800)
    proof: str = Field(default="", max_length=800)
    cta: str = Field(default="", max_length=800)


class JobIn(BaseModel):
    kind: str
    title: str = Field(max_length=200)
    prompt: str = Field(default="", max_length=2000)
    aspect: str = "9:16"
    resolution: str = "1080p"
    duration: int = 0
    count: int = 1
    script_id: str = Field(default="", max_length=64)
    project_id: str = Field(default="", max_length=64)
    apply_brand: bool = True


class ColorIn(BaseModel):
    name: str = Field(default="", max_length=60)
    hex: str = Field(max_length=7)


class BrandIn(BaseModel):
    name: str = Field(default="", max_length=120)
    tagline: str = Field(default="", max_length=200)
    colors: List[ColorIn] = Field(default_factory=list, max_length=8)
    heading_font: str = Field(default="", max_length=80)
    body_font: str = Field(default="", max_length=80)
    website: str = Field(default="", max_length=300)


class CampaignIn(BaseModel):
    name: str = Field(max_length=200)
    objective: str = "awareness"
    platforms: List[str] = Field(default_factory=list, max_length=5)
    videos: int = 12
    per_week: int = 3
    start_date: str = ""
    budget_cents: int = 0
    project_id: str = Field(default="", max_length=64)


class MemberIn(BaseModel):
    name: str = Field(max_length=120)
    role: str = Field(default="", max_length=120)
    capacity_hours: int = 35
    email: str = Field(default="", max_length=200)


def build_studio_router(*, db, require_account_user, limiter):
    def private_response(response: Response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
    router = APIRouter(prefix="/studio", dependencies=[Depends(private_response)])

    async def account(authorization) -> str:
        return (await require_account_user(authorization))["user_id"]

    async def write(authorization) -> str:
        user_id = await account(authorization); limiter("studio_write:" + user_id, 240, 3600)
        return user_id

    def public(doc: Dict[str, Any]) -> Dict[str, Any]:
        return {k: v for k, v in doc.items() if k not in ("_id", "user_id", "content")}

    async def listing(collection, user_id: str, limit: int, projection=None) -> List[Dict[str, Any]]:
        return [public(d) for d in await collection.find({"user_id": user_id}, projection or {"_id": 0}).to_list(limit)]

    async def owned(collection, user_id: str, item_id: str, missing: str, projection=None) -> Dict[str, Any]:
        doc = await collection.find_one({"user_id": user_id, "id": item_id}, projection or {"_id": 0})
        if not doc:
            raise HTTPException(404, missing)
        return public(doc)

    def now_iso() -> str:
        return datetime.now(timezone.utc).isoformat()

    def cents(value: Any, error: str) -> int:
        if not isinstance(value, int) or isinstance(value, bool) or not 0 <= value <= 100_000_000_00:
            raise HTTPException(422, error)
        return value

    def bounded(value: Any, low: int, high: int, error: str) -> int:
        if not isinstance(value, int) or isinstance(value, bool) or not low <= value <= high:
            raise HTTPException(422, error)
        return value

    # ---- Team
    async def team_list(user_id: str) -> List[Dict[str, Any]]:
        return sorted(await listing(db.studio_team, user_id, MAX["team"]), key=lambda m: m["name"].casefold())

    @router.get("/team")
    async def team(authorization: str = Header(None)):
        return {"members": await team_list(await account(authorization))}

    @router.post("/team")
    async def add_member(body: MemberIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        if len(await team_list(user_id)) >= MAX["team"]:
            raise HTTPException(409, "team_limit_reached")
        member = {"id": uuid.uuid4().hex, "name": clean(body.name, 120), "role": clean(body.role, 120),
                  "capacity_hours": bounded(body.capacity_hours, 1, 80, "invalid_capacity"), "email": email_or_blank(body.email)}
        if not member["name"]:
            raise HTTPException(422, "name_required")
        await db.studio_team.insert_one({**member, "user_id": user_id})
        return member

    @router.delete("/team/{member_id}")
    async def remove_member(member_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_team, user_id, member_id, "member_not_found")
        await db.studio_team.delete_one({"user_id": user_id, "id": member_id})
        await db.studio_projects.update_many({"user_id": user_id, "assignee_id": member_id}, {"$set": {"assignee_id": ""}})
        return {"deleted": True}

    async def check_assignee(user_id: str, assignee_id: str) -> str:
        if assignee_id and not await db.studio_team.find_one({"user_id": user_id, "id": assignee_id}, {"_id": 0}):
            raise HTTPException(422, "unknown_team_member")
        return assignee_id

    # ---- Projects and Project Workflow
    async def project_list(user_id: str) -> List[Dict[str, Any]]:
        return sorted(await listing(db.studio_projects, user_id, MAX["projects"]), key=lambda p: (p["due_date"] or "9999-12-31", p["created_at"]))

    def project_view(p: Dict[str, Any], members: Dict[str, str]) -> Dict[str, Any]:
        return {**p, "stage_name": STAGE_NAMES[p["stage"]], "assignee": members.get(p.get("assignee_id") or "", "")}

    async def project_fields(user_id: str, raw: Dict[str, Any]) -> Dict[str, Any]:
        out: Dict[str, Any] = {}
        if "title" in raw:
            out["title"] = clean(raw["title"], 200)
            if not out["title"]: raise HTTPException(422, "title_required")
        if "client" in raw: out["client"] = clean(raw["client"], 200)
        if "deliverables" in raw: out["deliverables"] = bounded(raw["deliverables"], 1, 500, "invalid_deliverables")
        if "due_date" in raw:
            out["due_date"] = parse_day(raw["due_date"])
            if raw["due_date"] and not out["due_date"]: raise HTTPException(422, "invalid_due_date")
        if "fee_cents" in raw: out["fee_cents"] = cents(raw["fee_cents"], "invalid_fee")
        if "hours_estimate" in raw: out["hours_estimate"] = bounded(raw["hours_estimate"], 0, 2000, "invalid_hours")
        if "assignee_id" in raw: out["assignee_id"] = await check_assignee(user_id, clean(raw["assignee_id"], 64))
        if "notes" in raw: out["notes"] = clean(raw["notes"], 1000)
        return out

    async def members_by_id(user_id: str) -> Dict[str, str]:
        return {m["id"]: m["name"] for m in await team_list(user_id)}

    async def create_project(user_id: str, fields: Dict[str, Any], lead_id: str = "") -> Dict[str, Any]:
        if len(await project_list(user_id)) >= MAX["projects"]:
            raise HTTPException(409, "project_limit_reached")
        stamp = now_iso()
        project = {"id": uuid.uuid4().hex, "title": "", "client": "", "deliverables": 1, "due_date": "", "fee_cents": 0, "hours_estimate": 0,
                   "assignee_id": "", "notes": "", **fields, "stage": "brief", "history": [{"stage": "brief", "at": stamp}], "delivered_on": "",
                   "lead_id": lead_id, "created_at": stamp, "currency": CURRENCY}
        await db.studio_projects.insert_one({**project, "user_id": user_id})
        return project

    @router.get("/projects")
    async def projects(authorization: str = Header(None)):
        user_id = await account(authorization); members = await members_by_id(user_id)
        return {"projects": [project_view(p, members) for p in await project_list(user_id)], "stages": [{"id": s, "name": STAGE_NAMES[s]} for s in STAGES]}

    @router.post("/projects")
    async def add_project(body: ProjectIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        project = await create_project(user_id, await project_fields(user_id, body.model_dump()))
        return project_view(project, await members_by_id(user_id))

    @router.patch("/projects/{project_id}")
    async def edit_project(project_id: str, body: ProjectPatch, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_projects, user_id, project_id, "project_not_found")
        changes = await project_fields(user_id, body.model_dump(exclude_none=True))
        if changes:
            await db.studio_projects.update_one({"user_id": user_id, "id": project_id}, {"$set": changes})
        return project_view(await owned(db.studio_projects, user_id, project_id, "project_not_found"), await members_by_id(user_id))

    @router.post("/projects/{project_id}/move")
    async def move_project(project_id: str, body: MoveIn, tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await write(authorization)
        project = await owned(db.studio_projects, user_id, project_id, "project_not_found")
        if body.direction not in (1, -1):
            raise HTTPException(422, "invalid_direction")
        index = STAGES.index(project["stage"]) + body.direction
        if not 0 <= index < len(STAGES):
            raise HTTPException(409, "no_stage_that_way")
        stage = STAGES[index]
        delivered_on = datetime.now(zone(tz)).date().isoformat() if stage == "deliver" else ""
        history = (project.get("history") or [])[-49:] + [{"stage": stage, "at": now_iso()}]
        await db.studio_projects.update_one({"user_id": user_id, "id": project_id}, {"$set": {"stage": stage, "history": history, "delivered_on": delivered_on}})
        return project_view(await owned(db.studio_projects, user_id, project_id, "project_not_found"), await members_by_id(user_id))

    @router.delete("/projects/{project_id}")
    async def delete_project(project_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_projects, user_id, project_id, "project_not_found")
        await db.studio_projects.delete_one({"user_id": user_id, "id": project_id})
        return {"deleted": True}

    @router.get("/workflow")
    async def workflow(authorization: str = Header(None)):
        user_id = await account(authorization); members = await members_by_id(user_id); every = await project_list(user_id)
        stages = [{"id": s, "name": STAGE_NAMES[s], "count": sum(p["stage"] == s for p in every),
                   "projects": [project_view(p, members) for p in every if p["stage"] == s]} for s in STAGES]
        open_projects = [p for p in every if p["stage"] != "deliver"]
        # The step to highlight is where the earliest-due open project sits (the artwork marks one step "current").
        current = open_projects[0]["stage"] if open_projects else None
        return {"stages": stages, "current_stage": current, "open": len(open_projects)}

    # ---- Leads & Opportunities
    async def lead_list(user_id: str) -> List[Dict[str, Any]]:
        return sorted(await listing(db.studio_leads, user_id, MAX["leads"]), key=lambda l: l["updated_at"], reverse=True)

    def lead_summary(leads: List[Dict[str, Any]]) -> Dict[str, Any]:
        won = sum(l["stage"] == "won" for l in leads); lost = sum(l["stage"] == "lost" for l in leads)
        return {"stages": [{"id": s, "name": LEAD_NAMES[s], "count": sum(l["stage"] == s for l in leads)} for s in LEAD_STAGES],
                "pipeline_value_cents": sum(l["value_cents"] for l in leads if l["stage"] in OPEN_LEADS),
                "won_value_cents": sum(l["value_cents"] for l in leads if l["stage"] == "won"),
                "win_rate": round(won / (won + lost), 3) if won + lost else None, "currency": CURRENCY}

    @router.get("/leads")
    async def leads(authorization: str = Header(None)):
        found = await lead_list(await account(authorization))
        return {"summary": lead_summary(found), "leads": [{**l, "stage_name": LEAD_NAMES[l["stage"]]} for l in found]}

    @router.post("/leads")
    async def add_lead(body: LeadIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        if body.source not in LEAD_SOURCES or body.stage not in LEAD_STAGES:
            raise HTTPException(422, "invalid_lead_option")
        if len(await lead_list(user_id)) >= MAX["leads"]:
            raise HTTPException(409, "lead_limit_reached")
        stamp = now_iso()
        lead = {"id": uuid.uuid4().hex, "name": clean(body.name, 200), "company": clean(body.company, 200), "email": email_or_blank(body.email),
                "source": body.source, "value_cents": cents(body.value_cents, "invalid_value"), "stage": body.stage,
                "next_step": clean(body.next_step, 300), "created_at": stamp, "updated_at": stamp, "currency": CURRENCY, "project_id": ""}
        if not lead["name"]:
            raise HTTPException(422, "name_required")
        await db.studio_leads.insert_one({**lead, "user_id": user_id})
        return {**lead, "stage_name": LEAD_NAMES[lead["stage"]]}

    @router.patch("/leads/{lead_id}")
    async def edit_lead(lead_id: str, body: LeadPatch, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_leads, user_id, lead_id, "lead_not_found")
        changes: Dict[str, Any] = {"updated_at": now_iso()}
        if body.stage is not None:
            if body.stage not in LEAD_STAGES: raise HTTPException(422, "invalid_lead_option")
            changes["stage"] = body.stage
        if body.value_cents is not None: changes["value_cents"] = cents(body.value_cents, "invalid_value")
        if body.next_step is not None: changes["next_step"] = clean(body.next_step, 300)
        await db.studio_leads.update_one({"user_id": user_id, "id": lead_id}, {"$set": changes})
        lead = await owned(db.studio_leads, user_id, lead_id, "lead_not_found")
        return {**lead, "stage_name": LEAD_NAMES[lead["stage"]]}

    @router.post("/leads/{lead_id}/convert")
    async def convert_lead(lead_id: str, body: ConvertIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        lead = await owned(db.studio_leads, user_id, lead_id, "lead_not_found")
        if lead["stage"] == "lost" or lead.get("project_id"):
            raise HTTPException(409, "lead_cannot_be_converted")
        fields = await project_fields(user_id, {"title": clean(body.title, 200) or (lead["company"] or lead["name"]) + " content project",
                                                "client": lead["company"] or lead["name"], "fee_cents": lead["value_cents"],
                                                "due_date": body.due_date, "hours_estimate": body.hours_estimate})
        project = await create_project(user_id, fields, lead_id=lead_id)
        await db.studio_leads.update_one({"user_id": user_id, "id": lead_id}, {"$set": {"stage": "won", "project_id": project["id"], "updated_at": now_iso()}})
        return {"project": project_view(project, await members_by_id(user_id)), "lead_stage": "won"}

    @router.delete("/leads/{lead_id}")
    async def delete_lead(lead_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_leads, user_id, lead_id, "lead_not_found")
        await db.studio_leads.delete_one({"user_id": user_id, "id": lead_id})
        return {"deleted": True}

    # ---- Write Scripts, captions and Voice & Narration
    async def script_list(user_id: str) -> List[Dict[str, Any]]:
        return sorted(await listing(db.studio_scripts, user_id, MAX["scripts"]), key=lambda s: s["created_at"], reverse=True)

    @router.post("/scripts/draft")
    async def draft_script(body: ScriptIn, authorization: str = Header(None)):
        await account(authorization)
        return {**build_script(body.model_dump()), "saved": False}

    @router.post("/scripts")
    async def save_script(body: ScriptIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        script = build_script(body.model_dump())
        if not script["title"] or not script["beats"][0]["text"] or not script["beats"][-1]["text"]:
            raise HTTPException(422, "script_needs_title_hook_and_cta")
        if len(await script_list(user_id)) >= MAX["scripts"]:
            raise HTTPException(409, "script_limit_reached")
        script = {**script, "id": uuid.uuid4().hex, "created_at": now_iso(), "saved": True}
        await db.studio_scripts.insert_one({**script, "user_id": user_id})
        return script

    @router.get("/scripts")
    async def scripts(authorization: str = Header(None)):
        return {"scripts": await script_list(await account(authorization))}

    @router.delete("/scripts/{script_id}")
    async def delete_script(script_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_scripts, user_id, script_id, "script_not_found")
        await db.studio_scripts.delete_one({"user_id": user_id, "id": script_id})
        return {"deleted": True}

    def download(content: bytes, name: str, media_type: str) -> Response:
        return Response(content=content, media_type=media_type, headers={
            "Content-Disposition": "attachment; filename*=UTF-8''" + quote(name), "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "no-store"})

    def safe_name(title: str, fallback: str) -> str:
        return (re.sub(r"[^A-Za-z0-9]+", "-", title).strip("-")[:60] or fallback)

    @router.get("/scripts/{script_id}/captions")
    async def script_captions(script_id: str, authorization: str = Header(None)):
        script = await owned(db.studio_scripts, await account(authorization), script_id, "script_not_found")
        return download(captions(script).encode(), safe_name(script["title"], "script") + ".srt", "application/x-subrip")

    @router.get("/scripts/{script_id}/narration")
    async def script_narration(script_id: str, wpm: int = 150, authorization: str = Header(None)):
        script = await owned(db.studio_scripts, await account(authorization), script_id, "script_not_found")
        if not 110 <= wpm <= 200:
            raise HTTPException(422, "invalid_pace")
        return {**narration(script, wpm), "script_id": script_id, "title": script["title"], "voice_provider_connected": False}

    # ---- Generate Video / Generate Images: saved production specs
    async def brand_doc(user_id: str) -> Optional[Dict[str, Any]]:
        doc = await db.studio_brand.find_one({"user_id": user_id}, {"_id": 0})
        return public(doc) if doc else None

    @router.post("/jobs")
    async def add_job(body: JobIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        if body.kind not in ("video", "image") or body.aspect not in ASPECTS or body.resolution not in ("1080p", "4K"):
            raise HTTPException(422, "invalid_job_option")
        title = clean(body.title, 200)
        if not title:
            raise HTTPException(422, "title_required")
        if len(await listing(db.studio_jobs, user_id, MAX["jobs"])) >= MAX["jobs"]:
            raise HTTPException(409, "job_limit_reached")
        w, h = ASPECTS[body.aspect]
        scale = 2 if body.resolution == "4K" else 1
        spec: Dict[str, Any] = {"width": w * scale, "height": h * scale, "aspect": body.aspect, "resolution": body.resolution}
        script = await owned(db.studio_scripts, user_id, body.script_id, "script_not_found") if body.script_id else None
        if body.project_id:
            await owned(db.studio_projects, user_id, body.project_id, "project_not_found")
        prompt = clean(body.prompt, 2000)
        if body.kind == "video":
            duration = script["duration"] if script and not body.duration else body.duration
            spec.update(fps=30, duration=bounded(duration, 5, 180, "invalid_video_duration"),
                        shots=[{"n": i + 1, "start": b["start"], "end": b["end"], "beat": b["name"], "line": b["text"]} for i, b in enumerate(script["beats"]) if b["text"]] if script else [])
            if not prompt and not script:
                raise HTTPException(422, "video_needs_prompt_or_script")
        else:
            spec.update(count=bounded(body.count, 1, 12, "invalid_image_count"))
            if not prompt:
                raise HTTPException(422, "image_needs_prompt")
        brand = await brand_doc(user_id) if body.apply_brand else None
        if brand:
            spec["brand"] = {"name": brand.get("name", ""), "palette": [c["hex"] for c in brand.get("colors", [])],
                             "heading_font": brand.get("heading_font", ""), "body_font": brand.get("body_font", "")}
        job = {"id": uuid.uuid4().hex, "kind": body.kind, "title": title, "prompt": prompt, "script_id": body.script_id, "project_id": body.project_id,
               "spec": spec, "status": "spec_ready", "render_provider_connected": False, "created_at": now_iso(),
               "note": "Saved as a production spec. No video or image generation provider is connected to this server yet, so nothing has been rendered."}
        await db.studio_jobs.insert_one({**job, "user_id": user_id})
        return job

    @router.get("/jobs")
    async def jobs(kind: Optional[str] = None, authorization: str = Header(None)):
        found = sorted(await listing(db.studio_jobs, await account(authorization), MAX["jobs"]), key=lambda j: j["created_at"], reverse=True)
        return {"jobs": [j for j in found if not kind or j["kind"] == kind], "render_provider_connected": False}

    @router.get("/jobs/{job_id}/spec")
    async def job_spec(job_id: str, authorization: str = Header(None)):
        job = await owned(db.studio_jobs, await account(authorization), job_id, "job_not_found")
        return download(json.dumps(job, indent=2).encode(), safe_name(job["title"], job["kind"]) + "-spec.json", "application/json")

    @router.delete("/jobs/{job_id}")
    async def delete_job(job_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_jobs, user_id, job_id, "job_not_found")
        await db.studio_jobs.delete_one({"user_id": user_id, "id": job_id})
        return {"deleted": True}

    # ---- Design & Brand
    def brand_view(brand: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        if not brand:
            return {"configured": False, "brand": None, "contrast": []}
        rows = []
        for c in brand.get("colors", []):
            white, black = contrast(c["hex"], "#FFFFFF"), contrast(c["hex"], "#000000")
            best = "white" if white >= black else "black"
            rows.append({"name": c["name"], "hex": c["hex"], "on_white": white, "on_black": black, "best_text": best, "aa_text": max(white, black) >= 4.5})
        return {"configured": True, "brand": brand, "contrast": rows}

    @router.get("/brand")
    async def brand(authorization: str = Header(None)):
        return brand_view(await brand_doc(await account(authorization)))

    @router.put("/brand")
    async def save_brand(body: BrandIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        colors = []
        for c in body.colors:
            if not HEX.match(c.hex):
                raise HTTPException(422, "invalid_colour")
            colors.append({"name": clean(c.name, 60) or c.hex.upper(), "hex": c.hex.upper()})
        doc = {"name": clean(body.name, 120), "tagline": clean(body.tagline, 200), "colors": colors, "heading_font": clean(body.heading_font, 80),
               "body_font": clean(body.body_font, 80), "website": https_site(body.website), "updated_at": now_iso()}
        if not doc["name"]:
            raise HTTPException(422, "brand_name_required")
        await db.studio_brand.update_one({"user_id": user_id}, {"$set": doc}, upsert=True)
        return brand_view(doc)

    # ---- Campaign Builder
    async def campaign_list(user_id: str) -> List[Dict[str, Any]]:
        return sorted(await listing(db.studio_campaigns, user_id, MAX["campaigns"]), key=lambda c: c["start_date"])

    @router.post("/campaigns")
    async def add_campaign(body: CampaignIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        platforms = list(dict.fromkeys(body.platforms))
        start = parse_day(body.start_date)
        if body.objective not in OBJECTIVES or not platforms or any(p not in PLATFORMS for p in platforms):
            raise HTTPException(422, "invalid_campaign_option")
        if not start:
            raise HTTPException(422, "invalid_start_date")
        videos, per_week = bounded(body.videos, 1, 200, "invalid_video_count"), bounded(body.per_week, 1, 14, "invalid_posting_rate")
        budget = cents(body.budget_cents, "invalid_budget")
        if body.project_id:
            await owned(db.studio_projects, user_id, body.project_id, "project_not_found")
        if len(await campaign_list(user_id)) >= MAX["campaigns"]:
            raise HTTPException(409, "campaign_limit_reached")
        name = clean(body.name, 200)
        if not name:
            raise HTTPException(422, "name_required")
        campaign = {"id": uuid.uuid4().hex, "name": name, "objective": body.objective, "platforms": platforms, "videos": videos, "per_week": per_week,
                    "start_date": start, "budget_cents": budget, "currency": CURRENCY, "project_id": body.project_id, "created_at": now_iso(),
                    **campaign_plan(start, videos, per_week, platforms, budget), "posting_connected": False}
        await db.studio_campaigns.insert_one({**campaign, "user_id": user_id})
        return campaign

    @router.get("/campaigns")
    async def campaigns(authorization: str = Header(None)):
        return {"campaigns": await campaign_list(await account(authorization))}

    @router.delete("/campaigns/{campaign_id}")
    async def delete_campaign(campaign_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_campaigns, user_id, campaign_id, "campaign_not_found")
        await db.studio_campaigns.delete_one({"user_id": user_id, "id": campaign_id})
        return {"deleted": True}

    # ---- Workload and Calendar
    def window(start: Optional[str], days: int, tz: Optional[str]):
        today = datetime.now(zone(tz)).date()
        first = date.fromisoformat(parse_day(start)) if parse_day(start) else today
        return today, first, first + timedelta(days=days - 1)

    @router.get("/workload")
    async def workload(start: Optional[str] = None, tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await account(authorization); today, first, last = window(start, 7, tz)
        members = await team_list(user_id); load: Dict[str, float] = {m["id"]: 0.0 for m in members}; load[""] = 0.0
        work: Dict[str, List[str]] = {m["id"]: [] for m in members}; work[""] = []
        for p in await project_list(user_id):
            if p["stage"] == "deliver" or not p["hours_estimate"] or not p["due_date"]:
                continue
            due = date.fromisoformat(p["due_date"]); begin = today
            span = max(1, (due - begin).days + 1)          # remaining hours spread evenly until the due date (overdue: today)
            daily = p["hours_estimate"] / span
            days = sum(1 for d in range(span) if first <= begin + timedelta(days=d) <= last)
            key = p["assignee_id"] if p["assignee_id"] in load else ""
            if days:
                load[key] += daily * days; work[key].append(p["title"])
        rows = [{"id": m["id"], "name": m["name"], "role": m["role"], "capacity_hours": m["capacity_hours"], "load_hours": round(load[m["id"]], 1),
                 "utilisation": round(load[m["id"]] / m["capacity_hours"], 3), "over_capacity": load[m["id"]] > m["capacity_hours"], "projects": work[m["id"]]}
                for m in members]
        return {"from": first.isoformat(), "to": last.isoformat(), "members": rows, "unassigned_hours": round(load[""], 1), "unassigned_projects": work[""]}

    @router.get("/calendar")
    async def calendar(start: Optional[str] = None, days: int = 30, tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await account(authorization)
        if not 1 <= days <= 90:
            raise HTTPException(422, "invalid_range")
        _, first, last = window(start, days, tz); a, b = first.isoformat(), last.isoformat()
        items = [{"date": p["due_date"], "kind": "due", "title": p["title"], "detail": (p["client"] + " · " if p["client"] else "") + STAGE_NAMES[p["stage"]]}
                 for p in await project_list(user_id) if p["due_date"] and a <= p["due_date"] <= b]
        for c in await campaign_list(user_id):
            items += [{"date": post["date"], "kind": "post", "title": c["name"] + " · video " + str(post["n"]), "detail": post["platform_name"]}
                      for post in c["posts"] if a <= post["date"] <= b]
        return {"from": a, "to": b, "items": sorted(items, key=lambda i: (i["date"], i["kind"], i["title"]))}

    # ---- Assets
    async def asset_list(user_id: str) -> List[Dict[str, Any]]:
        return sorted(await listing(db.studio_assets, user_id, MAX["assets"], {"_id": 0, "content": 0}), key=lambda d: d["uploaded_at"], reverse=True)

    @router.get("/assets")
    async def assets(authorization: str = Header(None)):
        found = await asset_list(await account(authorization))
        return {"assets": found, "total_bytes": sum(a["size"] for a in found),
                "limits": {"files": MAX["assets"], "file_bytes": MAX_ASSET_BYTES, "total_bytes": MAX_ASSET_TOTAL_BYTES, "types": sorted(ASSET_TYPES)}}

    @router.post("/assets")
    async def upload_asset(file: UploadFile = File(...), authorization: str = Header(None)):
        user_id = await account(authorization); limiter("studio_upload:" + user_id, 60, 3600)
        name = clean((file.filename or "").replace("\\", "/").rsplit("/", 1)[-1], 120)
        if not name or name.startswith(".") or "." not in name:
            raise HTTPException(422, "file_name_required")
        kind = name.rsplit(".", 1)[-1].lower()
        if kind not in ASSET_TYPES:
            raise HTTPException(415, "unsupported_asset_type")
        data = await file.read(MAX_ASSET_BYTES + 1)
        if len(data) > MAX_ASSET_BYTES:
            raise HTTPException(413, "asset_too_large")
        if not data:
            raise HTTPException(422, "empty_file")
        if not asset_matches(kind, data):
            raise HTTPException(415, "asset_content_does_not_match_type")
        existing = await asset_list(user_id)
        if len(existing) >= MAX["assets"] or sum(a["size"] for a in existing) + len(data) > MAX_ASSET_TOTAL_BYTES:
            raise HTTPException(409, "asset_storage_full")
        asset = {"id": uuid.uuid4().hex, "name": name, "type": kind, "size": len(data), "sha256": hashlib.sha256(data).hexdigest(), "uploaded_at": now_iso()}
        await db.studio_assets.insert_one({**asset, "user_id": user_id, "content": data})
        return asset

    @router.get("/assets/{asset_id}/download")
    async def download_asset(asset_id: str, authorization: str = Header(None)):
        doc = await db.studio_assets.find_one({"user_id": await account(authorization), "id": asset_id})
        if not doc:
            raise HTTPException(404, "asset_not_found")
        return download(bytes(doc["content"]), doc["name"], ASSET_TYPES[doc["type"]])

    @router.delete("/assets/{asset_id}")
    async def delete_asset(asset_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        await owned(db.studio_assets, user_id, asset_id, "asset_not_found", {"_id": 0, "content": 0})
        await db.studio_assets.delete_one({"user_id": user_id, "id": asset_id})
        return {"deleted": True}

    # ---- Analytics and Dashboard
    async def gmail_linked(user_id: str) -> bool:
        record = await db.provider_connections.find_one({"user_id": user_id, "provider": "gmail"}, {"_id": 0, "tokens": 1, "reconnect_required": 1})
        return bool(record and isinstance(record.get("tokens"), str) and record["tokens"] and not record.get("reconnect_required"))

    @router.get("/analytics")
    async def analytics(tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await account(authorization); today = datetime.now(zone(tz)).date()
        every = await project_list(user_id); delivered = [p for p in every if p["stage"] == "deliver"]
        on_time = [p for p in delivered if p["due_date"] and p["delivered_on"] and p["delivered_on"] <= p["due_date"]]
        timed = [p for p in delivered if p["due_date"] and p["delivered_on"]]
        found_jobs = await listing(db.studio_jobs, user_id, MAX["jobs"])
        upcoming = sum(1 for c in await campaign_list(user_id) for post in c["posts"] if today.isoformat() <= post["date"] <= (today + timedelta(days=29)).isoformat())
        return {"currency": CURRENCY, "computed_from_your_studio_data": True,
                "projects": {"total": len(every), "by_stage": [{"id": s, "name": STAGE_NAMES[s], "count": sum(p["stage"] == s for p in every)} for s in STAGES],
                             "delivered": len(delivered), "deliverables": sum(p["deliverables"] for p in every),
                             "booked_cents": sum(p["fee_cents"] for p in every), "delivered_revenue_cents": sum(p["fee_cents"] for p in delivered),
                             "average_fee_cents": sum(p["fee_cents"] for p in every) // len(every) if every else 0,
                             "on_time_rate": round(len(on_time) / len(timed), 3) if timed else None},
                "leads": lead_summary(await lead_list(user_id)),
                "content": {"scripts": len(await script_list(user_id)), "video_specs": sum(j["kind"] == "video" for j in found_jobs),
                            "image_specs": sum(j["kind"] == "image" for j in found_jobs), "campaigns": len(await campaign_list(user_id)), "posts_next_30_days": upcoming}}

    @router.get("/dashboard")
    async def dashboard(tz: Optional[str] = None, authorization: str = Header(None)):
        user_id = await account(authorization); today = datetime.now(zone(tz)).date(); members = await members_by_id(user_id)
        every = await project_list(user_id); open_projects = [p for p in every if p["stage"] != "deliver"]
        week_end = (today + timedelta(days=6)).isoformat()
        posts = [{"date": post["date"], "campaign": c["name"], "platform": post["platform_name"]} for c in await campaign_list(user_id) for post in c["posts"]
                 if today.isoformat() <= post["date"] <= week_end]
        return {"today": today.isoformat(), "open_projects": len(open_projects),
                "stages": [{"id": s, "name": STAGE_NAMES[s], "count": sum(p["stage"] == s for p in every)} for s in STAGES],
                "next_due": [project_view(p, members) for p in open_projects if p["due_date"]][:5],
                "overdue": sum(1 for p in open_projects if p["due_date"] and p["due_date"] < today.isoformat()),
                "leads": lead_summary(await lead_list(user_id)), "posts_this_week": sorted(posts, key=lambda p: p["date"]),
                "team": len(members), "gmail_connected": await gmail_linked(user_id)}

    @router.get("/integrations")
    async def integrations(authorization: str = Header(None)):
        user_id = await account(authorization)

        async def provider(provider_id: str) -> str:
            try:
                configuration(provider_id)
            except HTTPException:
                return "not_configured"
            record = await db.provider_connections.find_one({"user_id": user_id, "provider": provider_id}, {"_id": 0, "tokens": 1, "reconnect_required": 1})
            if record and record.get("reconnect_required"):
                return "reconnect"
            return "connected" if record and isinstance(record.get("tokens"), str) and record["tokens"] else "ready_to_connect"
        export = "Captions (.srt) from Write Scripts import here as subtitles."
        return {"integrations": [
            {"id": "gmail", "name": "Gmail", "status": await provider("gmail"), "detail": "Label counts only, read-only. Never message content."},
            {"id": "canva", "name": "Canva", "status": await provider("canva"), "detail": "Design titles, read-only."},
            {"id": "openai", "name": "ChatGPT (OpenAI)", "status": "available" if os.environ.get("OPENAI_API_KEY", "").strip() else "key_not_set",
             "detail": "Powers Guardian conversations. Studio tools never send your data to it on their own."},
            {"id": "premiere", "name": "Adobe Premiere Pro", "status": "file_export", "detail": export},
            {"id": "resolve", "name": "DaVinci Resolve", "status": "file_export", "detail": export},
            {"id": "after_effects", "name": "Adobe After Effects", "status": "not_connected", "detail": "No Adobe account link in this build."},
            {"id": "photoshop", "name": "Adobe Photoshop", "status": "not_connected", "detail": "No Adobe account link in this build."},
            {"id": "drive", "name": "Google Drive", "status": "not_connected", "detail": "Not connected in this build. Use Assets for studio files."},
        ]}

    return router
