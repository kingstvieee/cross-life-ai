"""B265 room capabilities: tools for the controls actually painted in the locked room masters
(frontend/assets/images/staarwardd/locked/*.png; registry: docs/release/b265-locked-control-registry.json).

Every tool validates its input, computes a concrete outcome and may read the owner's earlier runs through ctx["history"].
Nothing here calls an outside service, sends a message, books anything or gives clinical advice. Health tools are
organisational: they hold what the owner types and never interpret it. Estimates are labelled as estimates.
"""
import math
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List

from room_specialists import bad, need, num, seeded, when


def lst(d, k, lo=1, hi=60):
    v = d.get(k)
    if not isinstance(v, list) or not lo <= len(v) <= hi: bad(f"{k} must be a list of {lo} to {hi} entries.")
    return v
def row(x, label="each entry"):
    if not isinstance(x, dict): bad(f"{label} must have named values.")
    return x
def pick(d, k, options, default=None):
    v = d.get(k, default)
    if v not in options: bad(f"{k} must be one of {', '.join(map(str, options))}.")
    return v
def day(s, k="date"):
    try: return date.fromisoformat(str(s)[:10])
    except ValueError: bad(f"{k} must be YYYY-MM-DD.")
def today_of(d): return day(d["today"], "today") if d.get("today") else date.today()
def runs(ctx, tool): return [r for r in ctx["history"] if r["tool"] == tool]

# ================= wellbeing (Staar Health) — non-clinical =================
HELP = {
    "emergency": {"name": "911 Emergency", "number": "911", "tel": "tel:911", "when": "Immediate danger, a serious injury or illness, someone who is unresponsive, or a crime in progress.", "hours": "24/7"},
    "health_advice": {"name": "Health811 (Ontario)", "number": "811", "tel": "tel:811", "when": "A health question or symptoms, or where to get care when it is not an emergency. You reach a registered nurse.", "hours": "24/7"},
    "social_support": {"name": "211 Ontario", "number": "211", "tel": "tel:211", "when": "Food, housing, income, mental-health and other community and social services.", "hours": "Call to confirm hours"},
    "crisis": {"name": "988 Suicide Crisis Helpline", "number": "988", "tel": "tel:988", "sms": "sms:988", "when": "Thoughts of suicide, worry about someone else, or any emotional crisis. Call or text.", "hours": "24/7"},
    "mental_health_info": {"name": "ConnexOntario", "number": "1-866-531-2600", "tel": "tel:18665312600", "when": "Information and referral for mental health, addictions and problem gambling in Ontario.", "hours": "Call to confirm hours"},
    "youth": {"name": "Kids Help Phone", "number": "1-800-668-6868", "tel": "tel:18006686868", "sms": "Text CONNECT to 686868", "when": "Free, confidential support for children and young people.", "hours": "24/7"},
}
def get_help_now(d, ctx):
    need_ = d.get("need", "all")
    if need_ == "all": chosen = ["emergency", "crisis", "health_advice", "social_support"]
    elif need_ == "talk": chosen = ["health_advice", "crisis", "mental_health_info", "youth"]
    elif need_ in HELP: chosen = [need_]
    else: bad("need must be all, talk, " + ", ".join(HELP) + ".")
    return {"services": [HELP[k] for k in chosen], "first": "If you or someone near you is in immediate danger, call 911 now.",
            "note": "These are public services. This room never contacts them for you and keeps no detail of why you looked."}

def appointment(d, ctx):
    start = when(need(d, "start"), "start"); mins = int(num(d, "minutes", 5, 480, 30)); kind = pick(d, "kind", ("family_doctor", "specialist", "dental", "physio", "therapy", "lab", "other"), "other")
    end = start + timedelta(minutes=mins); clashes = []
    for r in runs(ctx, "appointment"):
        o = r["outcome"]; s2, e2 = when(o["starts"]), when(o["ends"])
        if start < e2 and s2 < end: clashes.append(o["title"])
    bring = ["Health card (OHIP) and a second ID", "Your questions, written down", "Current medication list"]
    if kind == "lab": bring.append("The requisition form")
    if kind == "specialist": bring.append("Referral letter or number")
    if kind == "dental": bring.append("Insurance details")
    return {"title": need(d, "title"), "with": need(d, "with"), "kind": kind, "starts": start.isoformat(), "ends": end.isoformat(), "clashes": clashes, "ok": not clashes,
            "remind_at": [(start - timedelta(hours=24)).isoformat(), (start - timedelta(hours=2)).isoformat()], "bring": bring}

def prescription_refill(d, ctx):
    qty = num(d, "quantity", 1, 1000); per_day = num(d, "per_day", 0.25, 20); started = day(need(d, "started"), "started"); buffer = int(num(d, "buffer_days", 0, 30, 5))
    days = int(qty // per_day); runs_out = started + timedelta(days=days); t = today_of(d)
    return {"medication": need(d, "name"), "days_supply": days, "runs_out": runs_out.isoformat(), "refill_by": (runs_out - timedelta(days=buffer)).isoformat(), "days_left": (runs_out - t).days,
            "status": "overdue" if runs_out < t else "refill_soon" if (runs_out - t).days <= buffer else "ok",
            "note": "This counts the numbers you entered. Take medication only as your prescriber and pharmacist directed."}

def lab_record(d, ctx):
    value = num(d, "value", -1e9, 1e9); lo = num(d, "ref_low", -1e9, 1e9); hi = num(d, "ref_high", -1e9, 1e9)
    if lo > hi: bad("ref_low cannot be above ref_high.")
    test = need(d, "test"); prior = [r["outcome"] for r in runs(ctx, "lab_record") if r["outcome"]["test"].lower() == test.lower()]
    change = None if not prior or prior[-1]["value"] == 0 else round((value - prior[-1]["value"]) / abs(prior[-1]["value"]) * 100, 1)
    return {"test": test, "value": value, "unit": need(d, "unit"), "date": day(need(d, "date")).isoformat(), "ref_low": lo, "ref_high": hi,
            "against_your_range": "below" if value < lo else "above" if value > hi else "within", "change_since_last_percent": change, "previous_count": len(prior),
            "note": "This compares your number with the range you typed from your lab report. It is not an interpretation: your clinician explains what a result means."}

TERMS = {
    "hypertension": "Blood pressure that stays higher than the target range. It often has no symptoms, so it is found by measuring.",
    "hypotension": "Blood pressure that is lower than usual. It matters when it causes dizziness or fainting.",
    "cholesterol": "A fatty substance your body makes and also gets from food. Blood tests measure it in several parts, such as LDL and HDL.",
    "ldl": "Low-density lipoprotein, often called 'bad' cholesterol because high levels are linked to build-up in artery walls.",
    "hdl": "High-density lipoprotein, often called 'good' cholesterol because it helps carry cholesterol back to the liver.",
    "triglycerides": "A type of fat in the blood that stores unused calories.",
    "hba1c": "A blood test that shows your average blood sugar over about the last three months.",
    "glucose": "Blood sugar, the body's main fuel.",
    "anemia": "Fewer healthy red blood cells or less haemoglobin than normal, so blood carries less oxygen.",
    "inflammation": "The body's response to injury or infection: redness, warmth, swelling or pain in the affected area.",
    "antibiotic": "A medicine that treats infections caused by bacteria. It does not work on viruses such as colds and flu.",
    "antiviral": "A medicine that treats certain infections caused by viruses.",
    "vaccine": "A preparation that trains the immune system to recognise a germ before it meets it.",
    "chronic": "A condition that lasts a long time, usually three months or more.",
    "acute": "Starting suddenly and usually short-lived.",
    "benign": "Not cancer; it does not spread to other parts of the body.",
    "malignant": "Cancerous; able to grow into nearby tissue or spread.",
    "biopsy": "Removing a small sample of tissue so it can be examined in a lab.",
    "mri": "Magnetic resonance imaging: detailed pictures of soft tissue made with magnets and radio waves, without radiation.",
    "ct scan": "Computed tomography: cross-section X-ray pictures built up by a scanner.",
    "ultrasound": "Pictures made with sound waves, used for example to look at organs or a pregnancy.",
    "x-ray": "A quick picture made with a small dose of radiation, best for bones and the chest.",
    "ecg": "Electrocardiogram: a recording of the heart's electrical activity.",
    "dermatitis": "Inflamed, irritated skin. Eczema is one common type.",
    "migraine": "A headache disorder that can bring throbbing pain, nausea and sensitivity to light or sound.",
    "insomnia": "Ongoing trouble falling or staying asleep that affects the day.",
    "deficiency": "Not having enough of a nutrient, such as iron or vitamin D.",
    "metabolism": "The chemical processes that turn food into energy and building material for the body.",
    "referral": "A request from your family doctor or nurse practitioner to see a specialist or service.",
    "triage": "Sorting patients by how urgently they need care.",
}
def health_dictionary(d, ctx):
    t = need(d, "term").lower()
    if t in TERMS: return {"term": t, "meaning": TERMS[t], "note": "A plain-language definition, not advice about your own health."}
    near = sorted(k for k in TERMS if k.startswith(t[:2]))[:5]
    return {"term": t, "meaning": None, "did_you_mean": near, "note": "Not in this dictionary. Your pharmacist, or Health811 (811), can explain a term for free."}

AID = {
    "severe_bleeding": {"call_911": True, "steps": ["Call 911 (or have someone call).", "Press firmly on the wound with a clean cloth or your hand, and keep pressing.", "Do not remove soaked cloths; add more on top.", "Raise the injured limb if you can.", "Keep the person lying down and warm until help arrives."]},
    "minor_burn": {"call_911": False, "call_911_if": "The burn is large, deep, on the face, hands, genitals or over a joint, or caused by chemicals or electricity.", "steps": ["Cool under cool running water for at least 20 minutes.", "Remove rings and tight items near the burn before it swells.", "Cover loosely with a clean non-stick dressing or cling film.", "Do not use ice, butter or break blisters."]},
    "nosebleed": {"call_911": False, "call_911_if": "It does not stop after 20 minutes of pressure, or follows a head injury.", "steps": ["Sit up and lean forward slightly.", "Pinch the soft part of the nose firmly for 10 minutes without letting go to check.", "Breathe through the mouth.", "Do not tilt the head back."]},
    "choking_adult": {"call_911": True, "steps": ["If they cannot cough, speak or breathe, call 911.", "Give up to 5 firm back blows between the shoulder blades.", "Then up to 5 abdominal thrusts.", "Alternate until the object clears or the person becomes unresponsive, then start CPR.", "A first aid course teaches this hands-on; this is only a reminder."]},
    "sprain": {"call_911": False, "call_911_if": "The limb looks deformed, you cannot bear weight at all, or there is numbness.", "steps": ["Rest the injured joint.", "Apply a cold pack wrapped in cloth for 15 to 20 minutes at a time.", "Use a compression bandage that is snug, not tight.", "Raise the joint above heart level when resting.", "See a clinician if pain or swelling is not improving in a few days."]},
    "fainting": {"call_911": False, "call_911_if": "They do not wake within a minute, were injured, have chest pain, or are pregnant or have a heart condition.", "steps": ["Lay the person flat and raise their legs.", "Loosen tight clothing and make sure they are breathing.", "Keep them lying down for several minutes after they wake.", "Give no food or drink until fully alert."]},
    "allergic_reaction": {"call_911": True, "steps": ["Swelling of the face or throat, trouble breathing or a spreading rash can be anaphylaxis: call 911.", "Use the person's prescribed epinephrine auto-injector right away if they have one.", "Lay them down with legs raised (sit up if breathing is hard).", "A second dose may be needed if prescribed; follow the device instructions.", "They must be seen in hospital even if they feel better."]},
    "heat_exhaustion": {"call_911": False, "call_911_if": "They are confused, stop sweating, or their temperature keeps rising (possible heat stroke).", "steps": ["Move to a cool, shaded place.", "Loosen clothing and cool the skin with water or wet cloths.", "Give small sips of cool water if they are alert.", "Rest until recovered."]},
}
def first_aid(d, ctx):
    k = pick(d, "situation", tuple(AID)); a = AID[k]
    return {"situation": k, **a, "first": "Call 911 first if the situation is life-threatening.", "note": "A reminder, not a substitute for a first-aid course (for example from St. John Ambulance or the Canadian Red Cross)."}

def specialist_prep(d, ctx):
    spec = need(d, "specialty"); reason = need(d, "reason"); referral = bool(d.get("has_referral")); urgent = bool(d.get("urgent"))
    out = {"specialty": spec, "reason": reason, "checklist": ["Referral letter or confirmation", "Health card and ID", "Medication list and past results related to this", "Short timeline of the problem: when it started, what changes it", "Three questions you want answered"], "questions": [f"What do you think is causing {reason}?", "What are my options, and what does each involve?", "What should I watch for, and when should I call you?", "What happens next and when will I hear?"]}
    out["referral_note"] = "You have a referral: confirm the clinic has received it." if referral else "Most specialists in Ontario need a referral from a family doctor or nurse practitioner; ask yours to refer you."
    if urgent: out["urgent"] = "For something urgent, do not wait for a specialist: call Health811 (811), visit urgent care, or call 911 in an emergency."
    return out

def prevention_checklist(d, ctx):
    t = today_of(d); out = []
    for i in lst(d, "items", 1, 40):
        i = row(i); last = day(need(i, "last"), "last"); months = int(num(i, "every_months", 1, 120)); y, m = divmod(last.month - 1 + months, 12)
        due = date(last.year + y, m + 1, min(last.day, 28)); out.append({"name": need(i, "name"), "last": last.isoformat(), "due": due.isoformat(), "days_until": (due - t).days, "overdue": due < t})
    return {"items": sorted(out, key=lambda x: x["days_until"]), "overdue": [x["name"] for x in out if x["overdue"]],
            "note": "Intervals are the ones you typed. Ask your clinician how often you personally need each check."}

MOVES = {"neck": ["Slow chin tucks", "Gentle side tilts", "Shoulder rolls"], "shoulder": ["Pendulum arm swings", "Wall slides", "Doorway chest stretch"], "back": ["Cat-cow", "Knee-to-chest, one side at a time", "Pelvic tilts"],
         "hip": ["Hip circles", "Glute bridge", "Figure-four stretch"], "knee": ["Quad sets", "Heel slides", "Straight-leg raise"], "ankle": ["Ankle alphabet", "Calf stretch at a wall", "Toe raises"]}
def physio_routine(d, ctx):
    area = pick(d, "area", tuple(MOVES)); mins = int(num(d, "minutes", 5, 60, 10)); pain = int(num(d, "pain", 0, 10, 0))
    if pain >= 7: return {"area": area, "routine": [], "stop": "Pain this strong needs a clinician: book a visit, or call Health811 (811). Do not push through it.", "pain": pain}
    mv = MOVES[area]; each = mins * 60 // len(mv)
    return {"area": area, "pain": pain, "routine": [{"move": m, "seconds": each, "reps": "10 slow, or hold 20-30 s"} for m in mv], "warm_up_seconds": 60,
            "stop": "Stop if pain sharpens, or you feel numbness, dizziness or chest pain. This is general mobility, not rehabilitation for a diagnosed injury."}

MEALS = [("Veggie omelette and toast", {"vegetarian", "dairy"}, 4), ("Overnight oats with fruit", {"vegetarian", "dairy", "gluten"}, 3), ("Lentil soup and bread", {"vegan", "vegetarian", "gluten"}, 4), ("Chickpea salad bowl", {"vegan", "vegetarian"}, 5),
         ("Chicken and rice bowl", {"meat"}, 7), ("Salmon, potatoes and greens", {"fish"}, 10), ("Tofu stir-fry with rice", {"vegan", "vegetarian", "soy"}, 6), ("Bean chili", {"vegan", "vegetarian"}, 5),
         ("Yogurt, berries and nuts", {"vegetarian", "dairy", "nuts"}, 4), ("Turkey and veggie wrap", {"meat", "gluten"}, 6), ("Pasta with tomato sauce and vegetables", {"vegan", "vegetarian", "gluten"}, 4), ("Egg fried rice", {"vegetarian", "egg"}, 4),
         ("Sweet potato and black bean tacos", {"vegan", "vegetarian", "gluten"}, 5), ("Baked cod with quinoa", {"fish"}, 9)]
EXCLUDE = {"meat": {"meat"}, "fish": {"fish"}, "dairy": {"dairy"}, "gluten": {"gluten"}, "nuts": {"nuts"}, "egg": {"egg"}, "soy": {"soy"}, "animal_products": {"meat", "fish", "dairy", "egg"}}
def meal_plan(d, ctx):
    days = int(num(d, "days", 1, 7, 3)); budget = num(d, "budget_cad_per_day", 5, 200, 25); avoid = [a for a in d.get("avoid", []) if isinstance(a, str)]
    for a in avoid:
        if a not in EXCLUDE: bad("avoid items must be from " + ", ".join(EXCLUDE) + ".")
    banned = set().union(*[EXCLUDE[a] for a in avoid]) if avoid else set()
    ok = [m for m in MEALS if not (m[1] & banned)]
    if len(ok) < 3: bad("Too many exclusions to build a plan from this menu.")
    plan = []
    for n in range(days):
        r = seeded(n, d.get("round", 0)); three = [ok[(r + k * 5) % len(ok)] for k in range(3)]
        plan.append({"day": n + 1, "meals": [m[0] for m in three], "est_cad": sum(m[2] for m in three)})
    return {"plan": plan, "within_budget": all(p["est_cad"] <= budget for p in plan), "budget_cad_per_day": budget,
            "note": "Costs are rough estimates. Allergies and medical diets need a dietitian: list of allergens is checked only against this menu's own tags, so always read labels."}

SKIN = {"dry": ["Gentle cream cleanser", "Hydrating serum", "Rich moisturizer"], "oily": ["Gel cleanser", "Lightweight moisturizer", "Non-comedogenic formulas"], "combination": ["Gentle gel cleanser", "Light moisturizer", "Targeted care on dry areas"],
        "sensitive": ["Fragrance-free cleanser", "Fragrance-free moisturizer", "Introduce one new product at a time"], "normal": ["Gentle cleanser", "Moisturizer"]}
def skin_routine(d, ctx):
    t = pick(d, "skin_type", tuple(SKIN)); s = SKIN[t]
    return {"skin_type": t, "morning": [s[0], s[-1] if len(s) > 2 else s[-1], "Broad-spectrum sunscreen SPF 30 or higher"], "evening": [s[0], s[1] if len(s) > 1 else s[0], s[-1]],
            "patch_test": "Test any new product on a small patch of inner arm for 24 hours first.", "see_a_clinician": "Changing moles, sores that do not heal, or painful rashes should be looked at by a doctor or dermatologist.", "note": "General skin care, not dermatology."}

def session_prep(d, ctx):
    topics = [need({"t": t}, "t") for t in lst(d, "topics", 1, 10)]
    out = {"kind": d.get("kind", "therapy"), "topics": topics, "opening_line": f"Today I would like to talk about {topics[0]}.", "bring": ["A few notes on how the week went", "What you want to be different afterwards", "Questions about the process or cost"],
           "after": ["Write down one thing you will try before next time"]}
    if d.get("unsafe"): out["help_now"] = get_help_now({"need": "crisis"}, ctx)
    return out

def health_dashboard(d, ctx):
    t = today_of(d); up = []; due = []; refills = []; seen = set()
    for r in runs(ctx, "appointment"):
        o = r["outcome"]
        if when(o["starts"]).date() >= t: up.append({"title": o["title"], "starts": o["starts"]})
    for r in reversed(runs(ctx, "prescription_refill")):
        o = r["outcome"]
        if o["medication"] not in seen: seen.add(o["medication"]); refills.append({"medication": o["medication"], "status": "overdue" if date.fromisoformat(o["runs_out"]) < t else "refill_soon" if (date.fromisoformat(o["runs_out"]) - t).days <= 5 else "ok", "refill_by": o["refill_by"]})
    pc = runs(ctx, "prevention_checklist")
    if pc: due = [x["name"] for x in pc[-1]["outcome"]["items"] if date.fromisoformat(x["due"]) < t]
    labs = {}
    for r in runs(ctx, "lab_record"): labs[r["outcome"]["test"]] = r["outcome"]["against_your_range"]
    return {"upcoming_appointments": sorted(up, key=lambda x: x["starts"])[:5], "refills": refills, "checks_overdue": due, "latest_labs_vs_your_range": labs,
            "note": "A summary of what you entered in this room. It holds no records from clinics and offers no interpretation."}

# ================= style (Staar Style) =================
NEUTRAL = {"black", "white", "grey", "gray", "beige", "navy", "cream", "denim", "tan", "silver"}
def look_builder(d, ctx):
    formality = int(num(d, "formality", 1, 5)); bold = d.get("palette") == "bold"
    items = [r["outcome"]["item"] for r in runs(ctx, "closet_add")]; tops = [i for i in items if i["category"] in ("top", "dress")]; bots = [i for i in items if i["category"] == "bottom"]
    if not tops: bad("Add at least one top or dress to your closet first.")
    def clash(a, b):
        ca, cb = (a.get("colour") or "").lower(), (b.get("colour") or "").lower()
        return bool(ca and cb and ca not in NEUTRAL and cb not in NEUTRAL and ca != cb and not bold)
    combos = []
    for t in tops:
        for b in ([None] if t["category"] == "dress" else bots):
            score = abs(t["formality"] - formality) + (abs(b["formality"] - formality) if b else 0) + (5 if b and clash(t, b) else 0)
            combos.append((score, t["name"], b["name"] if b else None))
    if not combos: bad("Add a bottom to go with your tops.")
    best = sorted(combos)[:3]
    return {"looks": [{"pieces": [p for p in (t, b) if p], "score": s, "colour_clash": s >= 5} for s, t, b in best], "target_formality": formality}

CHEST = [("XS", 76, 88), ("S", 88, 96), ("M", 96, 104), ("L", 104, 112), ("XL", 112, 120), ("XXL", 120, 128)]
def fit_lab(d, ctx):
    g = pick(d, "garment", ("shirt", "jacket", "trousers")); fit = pick(d, "fit", ("slim", "regular", "relaxed"), "regular")
    if g == "trousers":
        waist = num(d, "waist_cm", 50, 160); inseam = num(d, "inseam_cm", 50, 100, 80); inch = int(round(waist / 2.54 / 2) * 2) + (2 if fit == "relaxed" else 0)
        hem = round(inseam - 81, 1)
        return {"garment": g, "size_waist_in": inch, "hem_adjust_cm": hem, "tailoring": [] if abs(hem) < 1 else [f"{'Shorten' if hem > 0 else 'Lengthen'} the hem by about {abs(hem)} cm (for a stock 81 cm inseam)"], "note": "Brand charts differ; try on or check the brand's own chart."}
    chest = num(d, "chest_cm", 60, 160); idx = next((n for n, (_, lo, hi) in enumerate(CHEST) if lo <= chest < hi), None)
    if idx is None: bad("That chest measurement is outside the standard chart; ask a tailor.")
    idx = min(len(CHEST) - 1, idx + (1 if fit == "relaxed" or (g == "jacket" and chest % 8 >= 6) else 0)); size = CHEST[idx][0]
    return {"garment": g, "size": size, "between_sizes": chest % 8 >= 6, "tailoring": ["Sleeve length and shoulder fit are the first things a tailor checks"], "note": "Brand charts differ; try on or check the brand's own chart."}

def price_compare(d, ctx):
    tax = num(d, "tax_percent", 0, 30, 13); offers = []
    for o in lst(d, "offers", 2, 20):
        o = row(o); price, ship = num(o, "price", 0, 1e6), num(o, "shipping", 0, 1e4, 0); offers.append({"store": need(o, "store"), "landed": round((price + ship) * (1 + tax / 100), 2), "price": price, "shipping": ship})
    offers.sort(key=lambda x: x["landed"]); mid = sorted(o["landed"] for o in offers)[len(offers) // 2]
    return {"item": need(d, "item"), "ranked": offers, "best": offers[0]["store"], "saves_vs_highest": round(offers[-1]["landed"] - offers[0]["landed"], 2), "tax_percent": tax,
            "good_deal": offers[0]["landed"] <= mid * 0.85, "note": "Landed cost is price plus shipping plus the tax rate you set (Ontario HST is 13%). Prices are what you typed, not live."}

def wishlist_add(d, ctx):
    coll, item = need(d, "collection"), need(d, "item"); target = d.get("target_price"); seen = d.get("seen_price")
    items = [r["outcome"] for r in runs(ctx, "wishlist_add") if r["outcome"]["collection"] == coll] + [{"item": item, "target_price": target, "seen_price": seen}]
    return {"collection": coll, "item": item, "target_price": target, "seen_price": seen, "at_or_below_target": bool(target is not None and seen is not None and seen <= target),
            "collection_size": len(items), "watching": sum(1 for i in items if i.get("target_price") is not None)}

def order_track(d, ctx):
    placed = day(need(d, "ordered"), "ordered"); promised = int(num(d, "promised_days", 1, 90)); status = pick(d, "status", ("ordered", "shipped", "delivered", "returned"), "ordered"); t = today_of(d); window = int(num(d, "return_window_days", 0, 120, 30))
    due = placed + timedelta(days=promised); late = status in ("ordered", "shipped") and t > due
    return {"order_id": need(d, "order_id"), "store": need(d, "store"), "status": status, "due": due.isoformat(), "late": late, "days_late": (t - due).days if late else 0,
            "return_by": (placed + timedelta(days=promised + window)).isoformat() if status == "delivered" else None,
            "note": "Status is what you set; this does not query the carrier."}

WEIGHTS = {"top": 0.3, "bottom": 0.25, "shoes": 0.25, "outer": 0.2}
def shopping_list(d, ctx):
    budget = num(d, "budget_cad", 10, 100000); items = [r["outcome"]["item"] for r in runs(ctx, "closet_add")]; want = {"top": 5, "bottom": 3, "shoes": 2, "outer": 1}
    gaps = {c: n - sum(1 for i in items if i["category"] == c) for c, n in want.items() if sum(1 for i in items if i["category"] == c) < n}
    if not gaps: return {"buy": [], "note": "Your closet already covers the basics."}
    tw = sum(WEIGHTS[c] for c in gaps)
    return {"buy": [{"category": c, "how_many": n, "spend_cad": round(budget * WEIGHTS[c] / tw, 2), "max_each_cad": round(budget * WEIGHTS[c] / tw / n, 2)} for c, n in gaps.items()], "budget_cad": budget}

def grooming_plan(d, ctx):
    t = today_of(d); out = []
    for s in lst(d, "services", 1, 20):
        s = row(s); last = day(need(s, "last"), "last"); weeks = int(num(s, "every_weeks", 1, 52)); due = last + timedelta(weeks=weeks)
        out.append({"service": need(s, "name"), "due": due.isoformat(), "days_until": (due - t).days, "overdue": due < t})
    return {"services": sorted(out, key=lambda x: x["days_until"]), "overdue": [x["service"] for x in out if x["overdue"]]}

# ================= events (Staar Community) =================
PLACES = {"toronto_downtown": ("Toronto (Downtown)", 43.6532, -79.3832), "brampton": ("Brampton", 43.7315, -79.7624), "mississauga": ("Mississauga", 43.5890, -79.6441),
          "scarborough": ("Scarborough", 43.7731, -79.2578), "yorkdale": ("Yorkdale Shopping Centre", 43.7253, -79.4522), "scotiabank_arena": ("Scotiabank Arena", 43.6435, -79.3791)}
def km(a, b):
    r = 6371.0; p1, p2 = math.radians(a[1]), math.radians(b[1]); dp, dl = p2 - p1, math.radians(b[2] - a[2])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))
def gta_trip(d, ctx):
    a, b = pick(d, "from", tuple(PLACES)), pick(d, "to", tuple(PLACES)); depart = when(need(d, "depart"), "depart"); mode = pick(d, "mode", ("drive", "transit"), "drive")
    if a == b: bad("Choose two different places.")
    straight = km(PLACES[a], PLACES[b]); road = straight * 1.3; peak = (7 <= depart.hour < 10) or (15 <= depart.hour < 19)
    speed = (30 if peak else 55) if mode == "drive" else (22 if peak else 26)
    mins = int(round(road / speed * 60 + (10 if mode == "transit" else 5)))
    return {"from": PLACES[a][0], "to": PLACES[b][0], "mode": mode, "straight_km": round(straight, 1), "road_km_estimate": round(road, 1), "minutes_estimate": mins, "peak_hours": peak,
            "arrive_estimate": (depart + timedelta(minutes=mins)).isoformat(), "leave_by_for_arrival": None,
            "note": "An estimate from straight-line distance and typical speeds, not live traffic or a transit schedule. Add a buffer for events."}

def ticket_budget(d, ctx):
    n = int(num(d, "tickets", 1, 50)); face = num(d, "face_price", 0, 100000); fee = num(d, "fee_percent", 0, 60, 15); tax = num(d, "tax_percent", 0, 30, 13); budget = d.get("budget")
    unit = face * (1 + fee / 100) * (1 + tax / 100); total = round(unit * n, 2)
    split = {}
    for p in d.get("people", []) if isinstance(d.get("people"), list) else []: split[str(p)] = round(total / max(1, len(d["people"])), 2)
    return {"event": need(d, "event"), "tickets": n, "per_ticket_all_in": round(unit, 2), "total": total, "split": split, "within_budget": None if budget is None else total <= budget,
            "note": "Fees and tax use the percentages you entered; check the seller's final total."}

def volunteer_log(d, ctx):
    org, hrs = need(d, "org"), num(d, "hours", 0.25, 24); logged = [r["outcome"] for r in runs(ctx, "volunteer_log")]
    mine = sum(o["hours"] for o in logged if o["org"].lower() == org.lower()) + hrs; total = sum(o["hours"] for o in logged) + hrs
    return {"org": org, "date": day(need(d, "date")).isoformat(), "hours": hrs, "cause": d.get("cause", ""), "hours_with_org": round(mine, 2), "total_hours": round(total, 2), "entries": len(logged) + 1}

def mentorship_plan(d, ctx):
    weeks = int(num(d, "cadence_weeks", 1, 12, 4)); start = day(need(d, "start"), "start"); goal = need(d, "goal")
    meets = [{"n": n + 1, "date": (start + timedelta(weeks=weeks * n)).isoformat(), "focus": f} for n, f in enumerate(["Share the goal and what success looks like", "Review progress and one obstacle", "Practice or review a real piece of work", "Plan the next 90 days"])]
    return {"goal": goal, "mentor_role": need(d, "mentor_role"), "meetings": meets, "agenda": ["Wins since last time", "One challenge", "One ask", "Agreed next step"], "note": "Plan only; no one is invited or contacted."}

def group_plan(d, ctx):
    members = [m for m in lst(d, "members", 2, 30) if isinstance(m, str)]; every = int(num(d, "every_weeks", 1, 12, 2)); start = day(need(d, "start"), "start"); n = int(num(d, "meetups", 1, 12, 6)); acts = [a for a in d.get("activities", []) if isinstance(a, str)] or ["Meet and chat"]
    return {"group": need(d, "name"), "schedule": [{"date": (start + timedelta(weeks=every * i)).isoformat(), "host": members[i % len(members)], "activity": acts[i % len(acts)]} for i in range(n)]}

# ================= relationships (Staar Love) =================
DEEP = {"light": ["What made you smile this week?", "What is a small thing you are looking forward to?", "What song fits your mood today?", "What is a meal you could eat every week?", "Where would you go for a free weekend?"],
        "medium": ["What do you need more of from me this month?", "What did you learn about yourself recently?", "What is a tradition we could start?", "When do you feel most appreciated?", "What is a worry you have not said out loud?"],
        "deep": ["What does a good life look like to you in five years?", "What is something you are still healing from?", "What do you want us to protect no matter what?", "What did you need as a child that you want to give now?", "What would make you feel fully chosen?"]}
def conversation_deck(d, ctx):
    depth = pick(d, "depth", tuple(DEEP), "light"); n = int(num(d, "count", 1, 5, 3)); r = seeded(depth, d.get("round", 0)); pool = DEEP[depth]
    return {"depth": depth, "questions": [pool[(r + k) % len(pool)] for k in range(n)], "rules": ["Either person can skip any question", "Listen first, then answer", "No fixing unless asked"]}

def date_night_plan(d, ctx):
    budget = num(d, "budget_cad", 0, 2000); start = when(need(d, "start"), "start"); mood = pick(d, "mood", ("cosy", "adventurous", "fancy", "low_key"), "cosy")
    menu = {"cosy": [("Cook together", 40, 90), ("Movie and dessert at home", 15, 120), ("Board game and tea", 5, 60)], "adventurous": [("Skating or trail walk", 20, 90), ("Try a new neighbourhood", 30, 60), ("Live music", 70, 120)],
            "fancy": [("Cocktail hour", 45, 60), ("Tasting-menu dinner", 180, 120), ("Evening stroll", 0, 45)], "low_key": [("Coffee walk", 12, 60), ("Takeout in the park", 30, 60), ("Stargazing", 0, 45)]}[mood]
    stops, t, spent = [], start, 0
    for name, cost, mins in menu:
        if spent + cost <= budget: stops.append({"stop": name, "at": t.isoformat(), "minutes": mins, "est_cad": cost}); t += timedelta(minutes=mins + 15); spent += cost
    return {"mood": mood, "stops": stops, "total_est_cad": spent, "budget_cad": budget, "note": "Estimates in CAD; book anything that needs a reservation yourself."}

TOPICS = {"communication": "How do we each like to be heard when something is hard?", "time": "What does enough time together look like for each of us?", "trust": "What helps you feel safe to be honest with me?", "conflict": "What is our pattern when we disagree, and what would we change?",
          "intimacy": "What makes closeness easier or harder right now?", "money": "What matters most to each of us about how we spend and save?", "dating": "What do I want from dating right now, and what is a dealbreaker?", "boundaries": "What do I need to feel respected, and how will I say it?"}
def relationship_reflect(d, ctx):
    topic = pick(d, "topic", tuple(TOPICS)); sit = need(d, "situation"); feeling = d.get("feeling", "unsettled")
    out = {"topic": topic, "reflect": [TOPICS[topic], "What part of this is about the present, and what is older?", "What is one thing within my control?"],
           "i_statement": f"I feel {feeling} when {sit}. I need ___. Would you be willing to ___?", "next_step": "Pick one question and answer it in writing before you talk.", "note": "Prompts for your own reflection, not counselling or advice about what to do."}
    if d.get("unsafe"): out["if_unsafe"] = {"emergency": HELP["emergency"], "support": HELP["social_support"], "message": "If you are afraid of someone, you do not have to work this out alone. Call 911 if you are in danger, or 211 to find local supports."}
    return out

# ================= singles realm =================
def night_plan(d, ctx):
    start = when(need(d, "start"), "start"); end = when(need(d, "end"), "end"); budget = num(d, "budget_cad", 0, 5000); drinks = int(num(d, "drink_limit", 0, 10, 2)); ride = pick(d, "ride_home", ("taxi", "rideshare", "transit", "friend", "walk"))
    if end <= start: bad("end must be after start.")
    checks = []; t = start + timedelta(minutes=90)
    while t < end: checks.append(t.isoformat()); t += timedelta(minutes=90)
    return {"venue": need(d, "venue"), "start": start.isoformat(), "end": end.isoformat(), "spend_cap_cad": budget, "drink_limit": drinks, "ride_home": ride, "check_in_times": checks, "carry": ["Charged phone", "ID and a card", "Ride-home fare"],
            "rules": ["Tell a friend where you are", "Watch your own drink", "Leave with the people you came with, or text first"], "note": "This records your plan. It notifies no one by itself."}

TRIVIA = [("Which tower dominates the Toronto skyline?", "CN Tower"), ("Which Toronto team plays at Scotiabank Arena in the NBA?", "Raptors"), ("What is Ontario's capital?", "Toronto"), ("Which lake is Toronto on?", "Lake Ontario"),
          ("Which highway is the DVP?", "Don Valley Parkway"), ("What is 8 x 7?", "56"), ("How many minutes in a day?", "1440"), ("Which planet is known as the Red Planet?", "Mars"), ("What is the chemical symbol for gold?", "Au"),
          ("Which ocean is the largest?", "Pacific"), ("How many players on a basketball team on court?", "5"), ("Which city hosts the Toronto International Film Festival?", "Toronto"), ("What is the largest planet?", "Jupiter"),
          ("Who wrote Romeo and Juliet?", "Shakespeare"), ("How many sides on a hexagon?", "6"), ("What is the capital of Canada?", "Ottawa")]
def trivia(d, ctx):
    n = int(num(d, "count", 1, 10, 5)); r = seeded(d.get("round", 0)); qs = [TRIVIA[(r + k * 3) % len(TRIVIA)] for k in range(n)]
    seen = []; [seen.append(q) for q in qs if q not in seen]
    return {"round": d.get("round", 0), "questions": [{"q": q, "answer": a} for q, a in seen]}

def solo_plan(d, ctx):
    hours = num(d, "hours", 0.5, 12); budget = num(d, "budget_cad", 0, 1000); energy = int(num(d, "energy", 1, 5))
    menu = [("Long walk and a podcast", 0.75, 0, 2), ("Gallery or museum visit", 2, 25, 2), ("Gym class or swim", 1.5, 20, 4), ("Cook a new recipe", 2, 20, 3), ("Bookstore and coffee", 1.5, 12, 1), ("Day hike", 5, 15, 5), ("Concert or show alone", 3, 60, 3)]
    ok = [m for m in menu if m[1] <= hours and m[2] <= budget and m[3] <= energy + 1]
    return {"options": [{"idea": n, "hours": h, "est_cad": c} for n, h, c, e in sorted(ok, key=lambda m: -m[1])][:4]}

# ================= creativity (Staar Dreams) =================
def shot_list(d, ctx):
    t = 0.0; out = []
    for s in lst(d, "shots", 1, 80):
        s = row(s); sec = num(s, "seconds", 0.5, 600); out.append({"shot": need(s, "description"), "type": s.get("type", "medium"), "start": round(t, 1), "seconds": sec}); t += sec
    return {"title": need(d, "title"), "shots": out, "runtime_seconds": round(t, 1), "script_pages_estimate": round(t / 60, 1)}

def hex_rgb(h):
    h = str(h).lstrip("#")
    if not re.fullmatch(r"[0-9a-fA-F]{6}", h): bad("base must be a hex colour such as #C9A24D.")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
def lum(rgb):
    def c(v): v /= 255; return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = map(c, rgb); return 0.2126 * r + 0.7152 * g + 0.0722 * b
def contrast(a, b):
    la, lb = lum(a), lum(b); hi, lo = max(la, lb), min(la, lb); return round((hi + 0.05) / (lo + 0.05), 2)
def palette_forge(d, ctx):
    import colorsys
    rgb = hex_rgb(d.get("base")); scheme = pick(d, "scheme", ("complementary", "analogous", "triad", "monochrome"), "analogous")
    h, l, s = colorsys.rgb_to_hls(*[v / 255 for v in rgb])
    shifts = {"complementary": [0, 0.5], "analogous": [0, -1 / 12, 1 / 12], "triad": [0, 1 / 3, 2 / 3], "monochrome": [0, 0, 0]}[scheme]; out = []
    for n, sh in enumerate(shifts):
        ll = l if scheme != "monochrome" else min(0.9, max(0.1, l + (n - 1) * 0.2)); r2, g2, b2 = colorsys.hls_to_rgb((h + sh) % 1, ll, s); c = tuple(round(v * 255) for v in (r2, g2, b2))
        out.append({"hex": "#%02X%02X%02X" % c, "contrast_on_white": contrast(c, (255, 255, 255)), "contrast_on_black": contrast(c, (0, 0, 0))})
    for x in out: x["readable_text_ok"] = x["contrast_on_white"] >= 4.5 or x["contrast_on_black"] >= 4.5
    return {"scheme": scheme, "colours": out, "note": "Contrast uses the WCAG 2.x formula; 4.5:1 is the AA level for body text."}

BUDGETS = {"mobile": (50000, 1024, 48), "web": (150000, 2048, 128), "film": (2000000, 4096, 2048)}
def model_budget(d, ctx):
    target = pick(d, "target", tuple(BUDGETS)); tri = int(num(d, "triangles", 1, 1e8)); tex = int(num(d, "texture_px", 64, 16384)); count = int(num(d, "textures", 0, 200, 1))
    mt, mx, mm = BUDGETS[target]; mem = round(count * tex * tex * 4 * 1.33 / 1048576, 1)
    return {"target": target, "triangles_ok": tri <= mt, "triangle_limit": mt, "texture_ok": tex <= mx, "texture_limit_px": mx, "texture_memory_mb_estimate": mem, "memory_ok": mem <= mm, "memory_limit_mb": mm,
            "fixes": [f for f, bad_ in (("Decimate the mesh", tri > mt), ("Downscale the textures", tex > mx), ("Share or atlas textures", mem > mm)) if bad_]}

def prompt_builder(d, ctx):
    parts = [need(d, "subject"), d.get("style"), d.get("lighting"), d.get("lens"), d.get("palette"), d.get("mood")]; aspect = pick(d, "aspect", ("1:1", "4:5", "9:16", "16:9", "21:9"), "16:9")
    prompt = ", ".join(p for p in parts if p)
    return {"prompt": prompt, "aspect": aspect, "negative": d.get("avoid") or "blurry, low detail, extra limbs, text artefacts", "words": len(prompt.split()), "sent": False, "note": "Builds the text only; no image is generated here."}

def script_format(d, ctx):
    scene = need(d, "heading").upper(); loc = pick(d, "setting", ("INT.", "EXT."), "INT."); tod = need(d, "time").upper(); lines = []
    for l in lst(d, "dialogue", 1, 80):
        l = row(l); lines.append({"character": need(l, "character").upper(), "line": need(l, "line")})
    words = sum(len(x["line"].split()) for x in lines) + 25
    return {"slugline": f"{loc} {scene} - {tod}", "dialogue": lines, "pages_estimate": round(words / 180, 2), "note": "Page estimate uses about 180 words per screenplay page."}

def chapter_plan(d, ctx):
    words = int(num(d, "target_words", 1000, 1000000)); chapters = int(num(d, "chapters", 1, 100)); start = day(need(d, "start"), "start"); end = day(need(d, "deadline"), "deadline")
    if end <= start: bad("deadline must be after start.")
    days = (end - start).days
    return {"words_per_chapter": words // chapters, "words_per_day": math.ceil(words / days), "days": days, "milestones": [{"chapter": c, "due": (start + timedelta(days=round(days * c / chapters))).isoformat()} for c in range(1, chapters + 1)][:30]}

WORLD_AREAS = ["geography", "factions", "rules of magic or technology", "history", "culture", "economy", "conflict", "key places"]
def world_bible(d, ctx):
    filled = {a: str(d.get("sections", {}).get(a, "")).strip() for a in WORLD_AREAS} if isinstance(d.get("sections"), dict) else {}
    done = [a for a, v in filled.items() if v]
    return {"world": need(d, "name"), "complete": done, "missing": [a for a in WORLD_AREAS if a not in done], "completeness_percent": round(len(done) / len(WORLD_AREAS) * 100), "next_question": f"What is true about the {next((a for a in WORLD_AREAS if a not in done), 'whole world')} of {need(d, 'name')}?"}

ARCS = {"three_act": [("Setup", 25), ("Confrontation", 50), ("Resolution", 25)], "five_act": [("Exposition", 15), ("Rising action", 25), ("Climax", 20), ("Falling action", 25), ("Resolution", 15)],
        "heros_journey": [("Ordinary world", 8), ("Call to adventure", 8), ("Refusal", 6), ("Meeting the mentor", 8), ("Crossing the threshold", 8), ("Tests and allies", 12), ("Approach", 8), ("Ordeal", 10), ("Reward", 8), ("The road back", 8), ("Resurrection", 8), ("Return with the elixir", 8)]}
def story_arcs(d, ctx):
    k = pick(d, "structure", tuple(ARCS), "three_act"); total = int(num(d, "pages", 10, 1000, 100)); t = 0.0; out = []
    for name, pct in ARCS[k]: out.append({"beat": name, "from_page": round(t) + 1, "pages": round(total * pct / 100)}); t += total * pct / 100
    return {"title": need(d, "title"), "premise": d.get("premise", ""), "structure": k, "beats": out}

def project_version(d, ctx):
    proj = need(d, "project"); status = pick(d, "status", ("draft", "review", "final"), "draft"); hist = [r["outcome"] for r in runs(ctx, "project_version") if r["outcome"]["project"].lower() == proj.lower()]
    collab = sorted({c for o in hist for c in o["collaborators"]} | {c for c in d.get("collaborators", []) if isinstance(c, str)})
    return {"project": proj, "version": need(d, "version"), "note": d.get("note", ""), "status": status, "collaborators": collab, "versions_total": len(hist) + 1,
            "final_renders": sum(1 for o in hist if o["status"] == "final") + (1 if status == "final" else 0), "previous_version": hist[-1]["version"] if hist else None}

def asset_register(d, ctx):
    kind = pick(d, "kind", ("image", "video", "3d", "audio", "font", "other")); lic = pick(d, "license", ("owned", "licensed", "ai_generated", "unknown")); reg = [r["outcome"] for r in runs(ctx, "asset_register")]
    warn = []
    if lic == "unknown": warn.append("Unknown licence: do not use in a final render until you confirm it.")
    if lic == "ai_generated": warn.append("Record the tool and prompt used, and check the terms before commercial use.")
    return {"name": need(d, "name"), "kind": kind, "license": lic, "source": d.get("source", ""), "warnings": warn, "assets_total": len(reg) + 1,
            "unknown_license_count": sum(1 for o in reg if o["license"] == "unknown") + (1 if lic == "unknown" else 0)}

def tc_frames(tc, fps):
    m = re.fullmatch(r"(\d{1,2}):([0-5]\d):([0-5]\d):(\d{2})", str(tc))
    if not m: bad("timecodes must look like 00:01:30:12 (hours:minutes:seconds:frames).")
    h, mi, s, f = map(int, m.groups())
    if f >= fps: bad(f"frames must be below the frame rate ({fps}).")
    return ((h * 60 + mi) * 60 + s) * fps + f
def frames_tc(n, fps):
    f = n % fps; s = n // fps; return "%02d:%02d:%02d:%02d" % (s // 3600, s // 60 % 60, s % 60, f)
def edit_timecode(d, ctx):
    fps = int(pick(d, "fps", (24, 25, 30), 24)); pos = 0; out = []
    for c in lst(d, "clips", 1, 100):
        c = row(c); a, b = tc_frames(need(c, "in"), fps), tc_frames(need(c, "out"), fps)
        if b <= a: bad("each clip's out must be after its in.")
        out.append({"clip": need(c, "name"), "frames": b - a, "duration": frames_tc(b - a, fps), "record_in": frames_tc(pos, fps), "record_out": frames_tc(pos + b - a, fps)}); pos += b - a
    return {"fps": fps, "clips": out, "total_frames": pos, "total": frames_tc(pos, fps)}

def vfx_breakdown(d, ctx):
    rows = []; hours = 0.0
    for s in lst(d, "shots", 1, 100):
        s = row(s); h = round(num(s, "elements", 1, 50) * int(num(s, "complexity", 1, 5)) * 1.5, 1); hours += h; rows.append({"shot": need(s, "name"), "artist_hours_estimate": h})
    return {"shots": rows, "artist_hours_estimate": round(hours, 1), "with_25_percent_contingency": round(hours * 1.25, 1), "note": "An estimate: 1.5 hours per element per complexity point. Replace with your studio's own rates."}

# ================= staarverse =================
def quest_outline(d, ctx):
    n = int(num(d, "missions", 3, 20, 5)); start = int(num(d, "start_difficulty", 1, 10, 2)); end = int(num(d, "end_difficulty", 1, 10, 8)); out = []
    for i in range(n):
        diff = round(start + (end - start) * i / (n - 1)); out.append({"mission": i + 1, "role": "Opening" if i == 0 else "Finale" if i == n - 1 else "Boss" if i == n - 2 else "Challenge", "difficulty": diff, "reward": f"Tier {1 + diff // 3}"})
    return {"campaign": need(d, "title"), "missions": out}

def match_setup(d, ctx):
    ps = [row(p) for p in lst(d, "players", 2, 40)]; teams = int(num(d, "teams", 2, 8, 2))
    for p in ps: need(p, "name"); num(p, "rating", 0, 10000)
    ps.sort(key=lambda p: -p["rating"]); t = [[] for _ in range(teams)]; sums = [0] * teams
    for p in ps: i = sums.index(min(sums)); t[i].append(p["name"]); sums[i] += p["rating"]
    return {"teams": [{"team": i + 1, "players": t[i], "rating_total": sums[i]} for i in range(teams)], "rating_gap": max(sums) - min(sums), "method": "greedy: strongest player to the lowest-rated team"}

def race_setup(d, ctx):
    stats = {k: int(num(d, k, 1, 10)) for k in ("speed", "handling", "acceleration", "grip")}; pool = int(num(d, "points", 10, 40, 20)); used = sum(stats.values())
    if used > pool: bad(f"You spent {used} points; the car has {pool}.")
    lap = round(95 - stats["speed"] * 1.8 - stats["handling"] * 1.2 - stats["acceleration"] * 0.9 - stats["grip"] * 1.1, 2)
    return {"stats": stats, "points_used": used, "points_left": pool - used, "lap_seconds_estimate": lap, "note": "A game-design estimate from a simple formula, not a physics simulation."}

def level_plan(d, ctx):
    mins = int(num(d, "length_min", 3, 240)); curve = [row(c) for c in lst(d, "curve", 2, 12)]; out = []
    for i, c in enumerate(curve): out.append({"segment": i + 1, "label": need(c, "label"), "difficulty": int(num(c, "difficulty", 1, 10)), "minutes": round(mins / len(curve), 1)})
    spikes = [o["segment"] for a, o in zip(out, out[1:]) if o["difficulty"] - a["difficulty"] >= 4]
    return {"title": need(d, "title"), "segments": out, "difficulty_spikes_at": spikes, "advice": "Add a rest beat before a big jump." if spikes else "The difficulty rises steadily."}

def game_backlog(d, ctx):
    per_week = num(d, "hours_per_week", 1, 100, 6); games = [row(g) for g in lst(d, "games", 1, 60)]
    for g in games: need(g, "title"); num(g, "hours", 0.5, 2000); num(g, "priority", 1, 5)
    order = sorted(games, key=lambda g: (-g["priority"], g["hours"])); t = 0.0; out = []
    for g in order: t += g["hours"]; out.append({"title": g["title"], "hours": g["hours"], "finish_week": math.ceil(t / per_week)})
    return {"order": out, "total_hours": round(t, 1), "weeks_to_clear": math.ceil(t / per_week)}

# ================= staarsonic =================
NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
def vocal_session(d, ctx):
    mins = int(num(d, "minutes", 5, 90, 20)); goal = pick(d, "goal", ("warm_up", "range", "recording"), "warm_up"); lo = num(d, "comfortable_low_midi", 36, 72, 48); hi = num(d, "comfortable_high_midi", 48, 96, 72)
    if hi <= lo: bad("comfortable_high_midi must be above comfortable_low_midi.")
    nm = lambda m: NOTES[int(m) % 12] + str(int(m) // 12 - 1)
    plan = [("Breathing and posture", 0.15), ("Lip trills and hums", 0.2), ("Scales within your comfortable range", 0.35), ("Song phrases", 0.3)] if goal != "range" else [("Breathing and posture", 0.15), ("Hums from low to high", 0.25), ("Gentle slides", 0.3), ("Rest and water", 0.3)]
    return {"goal": goal, "range": f"{nm(lo)} to {nm(hi)}", "steps": [{"step": n, "minutes": round(mins * f, 1)} for n, f in plan], "care": "Stop if your voice hurts or cracks; sip water and rest. Do not push beyond the range you can sing comfortably."}

def beat_grid(d, ctx):
    bpm = num(d, "bpm", 40, 240); swing = num(d, "swing_percent", 50, 75, 50); steps = int(pick(d, "steps", (8, 16, 32), 16)); step_ms = 60000 / bpm / 4; out = []
    for i in range(steps):
        off = (swing - 50) / 50 * step_ms * (1 / 3 * 3) / 3 * (1 if i % 2 else 0) * 3 / 3
        out.append({"step": i + 1, "ms": round(i * step_ms + (swing / 50 - 1) * step_ms * (1 if i % 2 else 0), 1)})
    pattern = {k: [int(x) for x in v][:steps] for k, v in (d.get("pattern") or {}).items() if isinstance(v, list)} if isinstance(d.get("pattern"), dict) else {}
    return {"bpm": bpm, "swing_percent": swing, "sixteenth_ms": round(step_ms, 1), "bar_ms": round(step_ms * 16, 1), "steps": out, "hits": {k: [out[i]["ms"] for i, x in enumerate(v) if x] for k, v in pattern.items()}}

def playlist_builder(d, ctx):
    tr = [row(t) for t in lst(d, "tracks", 2, 100)]
    for t in tr: need(t, "title"); num(t, "bpm", 40, 240); num(t, "energy", 1, 10)
    order = sorted(tr, key=lambda t: (t["energy"], t["bpm"])); jumps = [abs(a["bpm"] - b["bpm"]) for a, b in zip(order, order[1:])]
    return {"order": [t["title"] for t in order], "biggest_bpm_jump": max(jumps), "smooth": max(jumps) <= 12, "method": "ascending energy, then tempo"}

TARGETS = {"spotify": -14, "apple_music": -16, "youtube": -14, "club": -9}
def mix_check(d, ctx):
    lufs = num(d, "lufs", -40, 0); tp = num(d, "true_peak_db", -30, 6); plat = pick(d, "platform", tuple(TARGETS)); gain = round(TARGETS[plat] - lufs, 1)
    peak_after = round(tp + gain, 1)
    return {"platform": plat, "target_lufs": TARGETS[plat], "gain_db_needed": gain, "true_peak_after_gain": peak_after, "peak_ok": peak_after <= -1.0, "advice": "Limit or lower the peaks before raising gain." if peak_after > -1.0 else "Apply the gain; peaks stay under -1 dBTP.",
            "note": "Typical streaming targets and a -1 dBTP ceiling; a platform may change its own targets."}

def live_setlist(d, ctx):
    slot = int(num(d, "slot_minutes", 5, 240)); change = int(num(d, "changeover_minutes", 0, 30, 1)); songs = [row(s) for s in lst(d, "songs", 1, 50)]
    for s in songs: need(s, "title"); num(s, "minutes", 0.5, 20); num(s, "energy", 1, 10)
    chosen, t = [], 0.0
    for s in sorted(songs, key=lambda s: -s["energy"]):
        add = s["minutes"] + (change if chosen else 0)
        if t + add <= slot: chosen.append(s); t += add
    arc = sorted(chosen, key=lambda s: s["energy"]); half = len(arc) // 2; ordered = arc[:half][::1] + arc[half:][::-1] if len(arc) > 2 else arc
    return {"setlist": [s["title"] for s in ordered], "runtime_minutes": round(t, 1), "spare_minutes": round(slot - t, 1), "left_out": [s["title"] for s in songs if s not in chosen]}

NEW: Dict[str, Dict[str, Any]] = {
    "wellbeing": {"get_help_now": get_help_now, "appointment": appointment, "prescription_refill": prescription_refill, "lab_record": lab_record, "health_dictionary": health_dictionary, "first_aid": first_aid,
                  "specialist_prep": specialist_prep, "prevention_checklist": prevention_checklist, "physio_routine": physio_routine, "meal_plan": meal_plan, "skin_routine": skin_routine, "session_prep": session_prep, "health_dashboard": health_dashboard},
    "style": {"look_builder": look_builder, "fit_lab": fit_lab, "price_compare": price_compare, "wishlist_add": wishlist_add, "order_track": order_track, "shopping_list": shopping_list, "grooming_plan": grooming_plan},
    "events": {"ticket_budget": ticket_budget, "gta_trip": gta_trip, "volunteer_log": volunteer_log, "mentorship_plan": mentorship_plan, "group_plan": group_plan},
    "relationships": {"conversation_deck": conversation_deck, "date_night_plan": date_night_plan, "relationship_reflect": relationship_reflect},
    "singles": {"night_plan": night_plan, "trivia": trivia, "solo_plan": solo_plan, "relationship_reflect": relationship_reflect, "conversation_deck": conversation_deck},
    "creativity": {"shot_list": shot_list, "palette_forge": palette_forge, "model_budget": model_budget, "prompt_builder": prompt_builder, "script_format": script_format, "chapter_plan": chapter_plan, "world_bible": world_bible,
                   "story_arcs": story_arcs, "project_version": project_version, "asset_register": asset_register, "edit_timecode": edit_timecode, "vfx_breakdown": vfx_breakdown},
    "staarverse": {"quest_outline": quest_outline, "match_setup": match_setup, "race_setup": race_setup, "level_plan": level_plan, "game_backlog": game_backlog},
    "staarsonic": {"vocal_session": vocal_session, "beat_grid": beat_grid, "playlist_builder": playlist_builder, "mix_check": mix_check, "shot_list": shot_list, "live_setlist": live_setlist},
}


from room_specialists import TOOLS as _TOOLS
for _w, _t in NEW.items(): _TOOLS.setdefault(_w, {}).update(_t)
