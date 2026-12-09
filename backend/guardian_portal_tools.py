"""B265: Guardian-executable tools for STAAR Work and DIGGITSTAAR (computations over what the owner supplies; CAD).

They register in the same TOOLS table, so they run through the one execute_tool path: Guardian authorization
(scope room.work / room.diggitstaar), run record, audit event and the independent re-read. They do not duplicate the
Work and Studio CRUD routes; they plan and check, and send nothing to anyone."""
from datetime import date, timedelta

from fastapi import HTTPException

from room_capabilities import day, lst, pick, row, today_of
from room_specialists import TOOLS, bad, need, num, when
from studio_modules import ASPECTS, DURATIONS, PLATFORMS, build_script
from work_modules import clean_shift, overlaps

HST = 13.0  # Ontario HST, percent

# ---------------- STAAR Work ----------------
def shift_check(d, ctx):
    shifts = []
    for i, s in enumerate(lst(d, "shifts", 1, 60)):
        sh = clean_shift(row(s)); sh["id"] = str(i + 1); shifts.append(sh)
    clash = overlaps(shifts); long_ = [s["id"] for s in shifts if s["minutes"] > 12 * 60]
    return {"shifts": len(shifts), "total_minutes": sum(s["minutes"] for s in shifts), "overlapping_pairs": clash, "over_12_hours": long_, "ok": not clash and not long_}

def pay_estimate(d, ctx):
    rate = num(d, "hourly_cad", 1, 2000); weeks = []
    for w in lst(d, "weeks", 1, 26):
        h = float(w) if isinstance(w, (int, float)) and not isinstance(w, bool) else bad("weeks must be a list of hours worked per week.")
        if not 0 <= h <= 168: bad("hours in a week must be between 0 and 168.")
        weeks.append(h)
    thr = num(d, "overtime_after_hours", 20, 80, 44); mult = num(d, "overtime_multiplier", 1, 3, 1.5); out = []
    for h in weeks:
        reg, ot = min(h, thr), max(0.0, h - thr); out.append({"hours": h, "regular_cad": round(reg * rate, 2), "overtime_hours": ot, "overtime_cad": round(ot * rate * mult, 2)})
    gross = round(sum(x["regular_cad"] + x["overtime_cad"] for x in out), 2)
    return {"weeks": out, "gross_cad": gross, "note": "Before deductions. 44 hours and 1.5x are Ontario's usual overtime rule; your contract or employer may differ."}

def task_triage(d, ctx):
    t = today_of(d); rows = []
    for x in lst(d, "tasks", 1, 80):
        x = row(x); due = day(x["due"], "due") if x.get("due") else None; imp = int(num(x, "importance", 1, 5, 3))
        days = (due - t).days if due else None; urgent = days is not None and days <= 2
        rows.append({"task": need(x, "name"), "due": due.isoformat() if due else None, "days_left": days, "quadrant": "do_now" if urgent and imp >= 3 else "schedule" if imp >= 3 else "quick_or_delegate" if urgent else "drop_or_later", "importance": imp})
    order = {"do_now": 0, "schedule": 1, "quick_or_delegate": 2, "drop_or_later": 3}
    return {"ordered": sorted(rows, key=lambda r: (order[r["quadrant"]], r["days_left"] if r["days_left"] is not None else 9999, -r["importance"]))}

def hst_set_aside(d, ctx):
    amt = num(d, "amount_cad", 0, 1e8); rate = num(d, "hst_percent", 0, 30, HST); incl = bool(d.get("includes_hst"))
    net = amt / (1 + rate / 100) if incl else amt; tax = net * rate / 100
    return {"net_cad": round(net, 2), "hst_cad": round(tax, 2), "total_cad": round(net + tax, 2), "hst_percent": rate, "note": "A calculation only, not tax advice. Whether you must collect HST depends on your situation; confirm with the CRA or an accountant."}

def meeting_prep(d, ctx):
    mins = int(num(d, "minutes", 5, 480)); topics = [str(t).strip() for t in lst(d, "topics", 1, 12) if str(t).strip()]
    if not topics: bad("topics must contain at least one entry.")
    open_, close = max(2, mins // 10), max(3, mins // 8); body = max(1, mins - open_ - close); each = body // len(topics)
    agenda = [{"item": "Open and goal", "minutes": open_}] + [{"item": t, "minutes": each} for t in topics] + [{"item": "Decisions and next steps", "minutes": mins - open_ - each * len(topics)}]
    return {"meeting": need(d, "title"), "agenda": agenda, "total_minutes": sum(a["minutes"] for a in agenda), "ask_before": ["What decision do we need?", "Who has to be in the room?"]}

# ---------------- DIGGITSTAAR ----------------
def script_draft(d, ctx):
    s = build_script(d)
    return {"script": s, "fits": s["fits"], "missing": s["missing"], "ai_generated": False}

def video_quote(d, ctx):
    n = int(num(d, "videos", 1, 500)); price = num(d, "price_each_cad", 0, 1e6); hrs = num(d, "hours_each", 0.1, 200); cost = num(d, "hourly_cost_cad", 0, 1000, 0)
    rush = bool(d.get("rush")); fee = 0.25 if rush else 0.0; sub = round(n * price * (1 + fee), 2); work = n * hrs; tax = round(sub * HST / 100, 2); margin = round(sub - work * cost, 2)
    return {"videos": n, "subtotal_cad": sub, "hst_cad": tax, "total_cad": round(sub + tax, 2), "hours": round(work, 1), "effective_rate_cad_per_hour": round(sub / work, 2),
            "margin_cad": margin, "margin_percent": round(margin / sub * 100, 1) if sub else 0.0, "rush_surcharge_percent": int(fee * 100), "note": "Estimates from your inputs; HST at Ontario's 13%."}

def content_calendar(d, ctx):
    per = int(num(d, "videos_per_week", 1, 21)); weeks = int(num(d, "weeks", 1, 12)); start = day(need(d, "start"), "start"); plats = [p for p in d.get("platforms", ["tiktok"]) if isinstance(p, str)]
    for p in plats:
        if p not in PLATFORMS: bad("platforms must be from " + ", ".join(PLATFORMS) + ".")
    gap = 7 / per; slots = []
    for w in range(weeks):
        for k in range(per):
            dt = start + timedelta(days=w * 7 + int(round(k * gap))); slots.append({"date": dt.isoformat(), "weekday": dt.strftime("%A"), "platform": plats[(w * per + k) % len(plats)]})
    return {"slots": slots, "total": len(slots)}

CADENCE = {"new": 2, "active": 5, "proposal": 3, "negotiation": 2}
def lead_followup(d, ctx):
    t = today_of(d); out = []
    for x in lst(d, "leads", 1, 100):
        x = row(x); stage = pick(x, "stage", tuple(CADENCE)); last = day(need(x, "last_contact"), "last_contact"); due = last + timedelta(days=CADENCE[stage])
        out.append({"lead": need(x, "name"), "stage": stage, "follow_up_by": due.isoformat(), "overdue_days": max(0, (t - due).days)})
    return {"leads": sorted(out, key=lambda r: -r["overdue_days"]), "note": "Dates only. Nothing is sent to any lead."}

def delivery_spec(d, ctx):
    plat = pick(d, "platform", tuple(PLATFORMS)); aspect = pick(d, "aspect", tuple(ASPECTS), "9:16"); dur = int(num(d, "duration", 5, 3600, 30)); w, h = ASPECTS[aspect]
    return {"platform": PLATFORMS[plat], "aspect": aspect, "pixels": [w, h], "safe_margin_px": [int(w * .06), int(h * .1)], "duration_seconds": dur, "standard_length": dur in DURATIONS,
            "note": "Check the platform's current limits before you publish."}

NEW = {"work": {"shift_check": shift_check, "pay_estimate": pay_estimate, "task_triage": task_triage, "hst_set_aside": hst_set_aside, "meeting_prep": meeting_prep},
       "diggitstaar": {"script_draft": script_draft, "video_quote": video_quote, "content_calendar": content_calendar, "lead_followup": lead_followup, "delivery_spec": delivery_spec}}
for _w, _t in NEW.items(): TOOLS.setdefault(_w, {}).update(_t)
