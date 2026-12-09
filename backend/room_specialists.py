"""B264 specialised room tools. Each tool takes validated inputs, computes a concrete outcome and records the run (with audit).

Replaces the B263 generic lists as the room tool surface. Original approved control lists for these rooms are NOT in the repo
(control registry has no painted controls for them), so tools follow each room's documented signatureAreas
(frontend/lib/staarwardd/experience.ts); singles and staarsonic/staarverse tools are working definitions, uncertified.
Non-clinical: wellbeing tools never diagnose or read health data. No outside service is called.
"""
import hashlib
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Dict, List

from fastapi import APIRouter, Depends, Header, HTTPException, Response


def bad(msg): raise HTTPException(422, msg)
def need(d, k, kind=str, label=None):
    v = d.get(k)
    if not isinstance(v, kind) or (kind is str and not v.strip()): bad(f"{label or k} is required.")
    return v.strip() if kind is str else v
def num(d, k, lo, hi, default=None):
    v = d.get(k, default)
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi: bad(f"{k} must be a number from {lo} to {hi}.")
    return v
def when(s, k="time"):
    try: return datetime.fromisoformat(str(s).replace("Z", "+00:00"))
    except ValueError: bad(f"{k} must be an ISO date-time.")
def seeded(*parts):
    return int(hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest(), 16)

# ---------------- wellbeing (non-clinical)
def breathe(d, ctx):
    pat = {"box": (4, 4, 4, 4), "calm": (4, 0, 6, 0), "478": (4, 7, 8, 0)}.get(d.get("pattern", "calm")) or bad("pattern must be box, calm or 478.")
    minutes = num(d, "minutes", 1, 30, 3); cycle = sum(pat)
    cycles = max(1, int(minutes * 60 // cycle)); steps = []; t = 0
    for name, secs in zip(("inhale", "hold", "exhale", "rest"), pat):
        if secs: steps.append({"phase": name, "seconds": secs, "start": t}); t += secs
    return {"pattern": d.get("pattern", "calm"), "cycle_seconds": cycle, "cycles": cycles, "total_seconds": cycles * cycle, "steps": steps, "note": "Stop if you feel dizzy. This is relaxation practice, not treatment."}

def check_in(d, ctx):
    mood, energy = int(num(d, "mood", 1, 5)), int(num(d, "energy", 1, 5))
    past = [r for r in ctx["history"] if r["tool"] == "check_in"][-6:]
    avg = round(sum(r["outcome"]["mood"] for r in past) / len(past), 2) if past else None
    suggestion = "low_energy_mode" if energy <= 2 else "breathe" if mood <= 2 else "keep_going"
    return {"mood": mood, "energy": energy, "recent_mood_average": avg, "trend": None if avg is None else ("up" if mood > avg else "down" if mood < avg else "steady"), "suggested_tool": suggestion, "note": "A prompt for you, not an assessment. If things feel heavy, talking to someone you trust or a clinician can help."}

def low_energy(d, ctx):
    tasks = d.get("tasks"); budget = int(num(d, "spoons", 1, 12, 4))
    if not isinstance(tasks, list) or not 1 <= len(tasks) <= 40: bad("tasks must be a list of 1 to 40 items.")
    clean = []
    for t in tasks:
        if not isinstance(t, dict): bad("each task needs a name, effort (1-5) and must (true/false).")
        clean.append({"name": need(t, "name"), "effort": int(num(t, "effort", 1, 5)), "must": bool(t.get("must"))})
    chosen, left = [], budget
    for t in sorted(clean, key=lambda t: (not t["must"], t["effort"])):
        if t["effort"] <= left or (t["must"] and not chosen): chosen.append(t["name"]); left -= min(left, t["effort"])
    return {"do_today": chosen, "defer": [t["name"] for t in clean if t["name"] not in chosen], "effort_left": left}

# ---------------- style
CATS = ("top", "bottom", "dress", "outer", "shoes", "accessory")
def closet_add(d, ctx):
    item = {"name": need(d, "name"), "category": d.get("category") if d.get("category") in CATS else bad("category must be one of " + ", ".join(CATS)),
            "formality": int(num(d, "formality", 1, 5)), "warmth": int(num(d, "warmth", 1, 5))}
    return {"item": item, "closet_size": len([r for r in ctx["history"] if r["tool"] == "closet_add"]) + 1}

def closet(ctx): return [r["outcome"]["item"] for r in ctx["history"] if r["tool"] == "closet_add"]

def todays_look(d, ctx):
    items = closet(ctx); occasion = int(num(d, "formality", 1, 5)); temp = num(d, "temp_c", -40, 50)
    need_warmth = 5 if temp < 0 else 4 if temp < 10 else 3 if temp < 18 else 2 if temp < 25 else 1
    def best(cat, target):
        pool = [i for i in items if i["category"] == cat]
        return min(pool, key=lambda i: (abs(i["formality"] - occasion) + abs(i["warmth"] - target), i["name"])) if pool else None
    dress = best("dress", need_warmth) if need_warmth <= 3 else None
    look = [dress] if dress else [best("top", need_warmth), best("bottom", need_warmth)]
    look += [best("shoes", need_warmth)] + ([best("outer", need_warmth)] if need_warmth >= 3 else [])
    look = [i for i in look if i]
    if len(look) < 2: bad("Add more of your own clothes first (top and bottom, or a dress, plus shoes).")
    return {"look": [i["name"] for i in look], "target_warmth": need_warmth, "missing": [c for c in ("shoes", "outer") if need_warmth >= (3 if c == "outer" else 0) and not any(i["category"] == c for i in look)]}

def wardrobe_gaps(d, ctx):
    items = closet(ctx); have = {c: sum(1 for i in items if i["category"] == c) for c in CATS}
    want = {"top": 5, "bottom": 3, "shoes": 2, "outer": 1}
    gaps = {c: n - have[c] for c, n in want.items() if have[c] < n}
    return {"have": have, "gaps": gaps, "formality_levels_covered": sorted({i["formality"] for i in items})}

def packing(d, ctx):
    days = int(num(d, "days", 1, 30)); cold = num(d, "temp_c", -40, 50) < 12; items = closet(ctx)
    plan = {"top": min(days, 7), "bottom": max(1, days // 3), "shoes": 2 if days > 3 else 1, "outer": 1 if cold else 0}
    picked = {c: [i["name"] for i in sorted([x for x in items if x["category"] == c], key=lambda x: x["name"])[:n]] for c, n in plan.items() if n}
    return {"needed": plan, "pack": picked, "short": {c: plan[c] - len(picked.get(c, [])) for c in plan if plan[c] > len(picked.get(c, []))}}

# ---------------- events
def plan_around(d, ctx):
    start = when(need(d, "start")); mins = int(num(d, "minutes", 15, 1440)); travel = int(num(d, "travel_minutes", 0, 240, 0))
    end = start + timedelta(minutes=mins); block_from = start - timedelta(minutes=travel)
    clashes = []
    for r in ctx["history"]:
        if r["tool"] != "plan_around": continue
        o = r["outcome"]; s2, e2 = when(o["block_from"]), when(o["ends"])
        if block_from < e2 and s2 < end: clashes.append(o["title"])
    title = need(d, "title")
    return {"title": title, "block_from": block_from.isoformat(), "starts": start.isoformat(), "ends": end.isoformat(), "clashes": clashes, "ok": not clashes,
            "remind_at": (block_from - timedelta(minutes=30)).isoformat()}

def remind_me(d, ctx):
    at = when(need(d, "at"), "at"); now = when(d.get("now")) if d.get("now") else datetime.now(timezone.utc)
    if at <= now: bad("The reminder time must be in the future.")
    return {"text": need(d, "text"), "due": at.isoformat(), "in_minutes": int((at - now).total_seconds() // 60)}

def invite_draft(d, ctx):
    t, w, place = need(d, "title"), when(need(d, "start"), "start"), need(d, "place")
    return {"subject": f"Invitation: {t}", "body": f"Hi {need(d, 'to')}, would you like to join me for {t} on {w:%A %B %d} at {w:%H:%M}, at {place}? Let me know either way.", "sent": False,
            "note": "Draft only. Nothing is sent."}

# ---------------- relationships / singles
def quality_time(d, ctx):
    people = d.get("people")
    if not isinstance(people, list) or not 1 <= len(people) <= 30: bad("people must be a list of 1 to 30 entries.")
    today = date.fromisoformat(d["today"]) if d.get("today") else date.today(); out = []
    for p in people:
        gap = (today - date.fromisoformat(need(p, "last_contact"))).days; every = int(num(p, "every_days", 1, 365))
        out.append({"name": need(p, "name"), "days_since": gap, "overdue_by": max(0, gap - every)})
    return {"priority": sorted(out, key=lambda x: -x["overdue_by"]), "due": [x["name"] for x in out if x["overdue_by"] > 0]}

def date_ideas(d, ctx):
    budget, energy = num(d, "budget_cad", 0, 1000), int(num(d, "energy", 1, 5))
    menu = [("Walk and coffee", 10, 2), ("Cook together at home", 30, 3), ("Gallery or museum", 40, 2), ("Live music night", 90, 4), ("Dinner out", 120, 3), ("Day trip", 150, 5), ("Movie night in", 5, 1)]
    ok = [m for m in menu if m[1] <= budget and m[2] <= energy + 1]
    return {"ideas": [{"idea": n, "est_cad": c} for n, c, e in sorted(ok, key=lambda m: -m[1])][:5], "budget_cad": budget}

def thoughtful_draft(d, ctx):
    kind = d.get("kind"); name = need(d, "to"); detail = need(d, "detail")
    tpl = {"thanks": f"Hi {name}, thank you for {detail}. It meant a lot to me.", "check_in": f"Hi {name}, I was thinking about you. How are you doing with {detail}?", "boundary": f"Hi {name}, I care about us, and I need {detail}. Can we talk about how to make that work?"}
    if kind not in tpl: bad("kind must be thanks, check_in or boundary.")
    return {"message": tpl[kind], "sent": False, "note": "Draft only. Nothing is sent."}

def safety_check(d, ctx):
    expect = when(need(d, "check_in_by"), "check_in_by"); now = when(d.get("now")) if d.get("now") else datetime.now(timezone.utc)
    if expect <= now: bad("Check-in time must be in the future.")
    return {"person": need(d, "contact_name"), "place": need(d, "place"), "check_in_by": expect.isoformat(), "status": "pending",
            "note": "This records your plan. It does not notify anyone by itself; share the details with your contact."}

# ---------------- creativity, staarverse, staarsonic
def idea_forge(d, ctx):
    frag = need(d, "fragment"); r = seeded(frag, d.get("round", 0))
    forms = ["a short film", "a poster series", "a song", "a one-page story", "a product sketch"]; twists = ["told backwards", "with only three colours", "set in Toronto at night", "with no words", "from an object's point of view"]
    return {"fragment": frag, "make": forms[r % 5], "constraint": twists[(r // 5) % 5], "first_step": f"Spend 10 minutes sketching '{frag}' as {forms[r % 5]}."}

def episode_plan(d, ctx):
    title = need(d, "title"); mins = int(num(d, "minutes", 1, 60)); beats = ["Setup", "Inciting moment", "Rising trouble", "Midpoint", "Low point", "Climax", "Resolution"]
    weights = [10, 10, 25, 10, 15, 20, 10]; t, out = 0.0, []
    for b, w in zip(beats, weights):
        out.append({"beat": b, "start_sec": round(t), "seconds": round(mins * 60 * w / 100)}); t += mins * 60 * w / 100
    return {"title": title, "runtime_sec": mins * 60, "beats": out, "characters": [c for c in d.get("characters", []) if isinstance(c, str)][:10]}

def song_structure(d, ctx):
    bpm = int(num(d, "bpm", 40, 220)); bars = {"intro": 4, "verse": 16, "chorus": 8, "verse2": 16, "chorus2": 8, "bridge": 8, "outro": 4}; spb = 4 * 60 / bpm; t, out = 0.0, []
    for k, b in bars.items(): out.append({"section": k, "bars": b, "start": round(t, 1), "seconds": round(b * spb, 1)}); t += b * spb
    return {"title": need(d, "title"), "bpm": bpm, "total_seconds": round(t, 1), "sections": out}

def release_plan(d, ctx):
    rel = date.fromisoformat(need(d, "release_date")); steps = [("Master finished", 21), ("Cover art ready", 14), ("Distributor upload", 10), ("Teaser clip posted", 7), ("Pre-save link live", 5), ("Release day", 0)]
    return {"title": need(d, "title"), "steps": [{"step": n, "date": (rel - timedelta(days=k)).isoformat()} for n, k in steps]}

def character_sheet(d, ctx):
    return {"name": need(d, "name"), "role": need(d, "role"), "traits": [t for t in d.get("traits", []) if isinstance(t, str)][:6], "voice_line": f"{need(d, 'name')} speaks like someone who {need(d, 'want')}.", "wants": need(d, "want")}

TOOLS: Dict[str, Dict[str, Callable]] = {
    "wellbeing": {"breathe": breathe, "check_in": check_in, "low_energy": low_energy},
    "style": {"closet_add": closet_add, "todays_look": todays_look, "wardrobe_gaps": wardrobe_gaps, "packing": packing},
    "events": {"plan_around": plan_around, "remind_me": remind_me, "invite_draft": invite_draft},
    "relationships": {"quality_time": quality_time, "date_ideas": date_ideas, "thoughtful_draft": thoughtful_draft},
    "singles": {"safety_check": safety_check, "date_ideas": date_ideas, "thoughtful_draft": thoughtful_draft},
    "creativity": {"idea_forge": idea_forge},
    "staarverse": {"episode_plan": episode_plan, "character_sheet": character_sheet},
    "staarsonic": {"song_structure": song_structure, "release_plan": release_plan},
}
import room_capabilities  # noqa: E402,F401  (B265: registers the tools for the painted controls)
import guardian_portal_tools  # noqa: E402,F401  (B265: Work and DIGGITSTAAR tools for Guardian)


async def execute_tool(db, u: str, world: str, tool: str, body: Dict[str, Any]) -> Dict[str, Any]:
    """Shared by the routes and Guardian orchestration: one execution path, one record, one audit event."""
    fn = TOOLS.get(world, {}).get(tool)
    if not fn: raise HTTPException(404, "That tool is not in this room.")
    hist = sorted(await db.room_tool_runs.find({"user_id": u, "world": world}, {"_id": 0}).to_list(500), key=lambda r: r["at"])
    outcome = fn(body, {"history": hist})
    rec = {"user_id": u, "id": uuid.uuid4().hex, "world": world, "tool": tool, "input": body, "outcome": outcome, "at": datetime.now(timezone.utc).isoformat(), "verified": True}
    await db.room_tool_runs.insert_one(rec)
    await db.residence_events.insert_one({"user_id": u, "id": uuid.uuid4().hex, "kind": "room_tool", "text": f"{world}/{tool}", "at": rec["at"]})
    return {k: v for k, v in rec.items() if k not in ("user_id", "_id")}

def build_specialist_router(*, db, require_account_user, limiter):
    def private(r: Response): r.headers["Cache-Control"] = "no-store"
    router = APIRouter(prefix="/room-specialists", dependencies=[Depends(private)])
    async def uid_of(a, write=False):
        u = (await require_account_user(a))["user_id"]
        if write: limiter("room_specialists:" + u, 600, 3600)
        return u
    @router.get("")
    async def catalog(authorization: str = Header(None)):
        await uid_of(authorization); return {"rooms": {w: sorted(t) for w, t in TOOLS.items()}}
    async def history(u, world):
        return sorted(await db.room_tool_runs.find({"user_id": u, "world": world}, {"_id": 0}).to_list(500), key=lambda r: r["at"])
    @router.get("/{world}/runs")
    async def runs(world: str, authorization: str = Header(None)):
        u = await uid_of(authorization)
        if world not in TOOLS: raise HTTPException(404, "That room has no tools.")
        return {"runs": [{k: v for k, v in r.items() if k != "user_id"} for r in (await history(u, world))[-50:]]}
    @router.post("/{world}/{tool}")
    async def run(world: str, tool: str, body: Dict[str, Any], authorization: str = Header(None)):
        u = await uid_of(authorization, True)
        return await execute_tool(db, u, world, tool, body)
    return router
