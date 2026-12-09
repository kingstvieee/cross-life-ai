"""B265: every capability tool runs on real input, rejects bad input, and says what it computed."""
import pytest
from fastapi import HTTPException
import room_capabilities as C
from room_specialists import TOOLS

CLOSET = [{"tool": "closet_add", "outcome": {"item": {"name": n, "category": c, "formality": f, "colour": col}}} for n, c, f, col in
          [("White tee", "top", 2, "white"), ("Oxford shirt", "top", 4, "blue"), ("Chinos", "bottom", 3, "beige"), ("Red jeans", "bottom", 2, "red")]]
D = "2026-12-03T18:00"
CASES = {
 ("wellbeing", "get_help_now"): {}, ("wellbeing", "appointment"): {"title": "Check-up", "with": "Dr A", "start": D},
 ("wellbeing", "prescription_refill"): {"name": "X", "quantity": 30, "per_day": 1, "started": "2026-11-20", "today": "2026-12-03"},
 ("wellbeing", "lab_record"): {"test": "LDL", "value": 3.1, "unit": "mmol/L", "date": "2026-12-01", "ref_low": 0, "ref_high": 3.4},
 ("wellbeing", "health_dictionary"): {"term": "LDL"}, ("wellbeing", "first_aid"): {"situation": "nosebleed"},
 ("wellbeing", "specialist_prep"): {"specialty": "Cardiology", "reason": "palpitations"},
 ("wellbeing", "prevention_checklist"): {"items": [{"name": "Eye exam", "last": "2024-01-10", "every_months": 24}], "today": "2026-12-03"},
 ("wellbeing", "physio_routine"): {"area": "neck", "minutes": 10}, ("wellbeing", "meal_plan"): {"days": 3, "avoid": ["nuts"]},
 ("wellbeing", "skin_routine"): {"skin_type": "dry"}, ("wellbeing", "session_prep"): {"topics": ["sleep"]}, ("wellbeing", "health_dashboard"): {"today": "2026-12-03"},
 ("style", "look_builder"): {"formality": 3}, ("style", "fit_lab"): {"garment": "shirt", "chest_cm": 100},
 ("style", "price_compare"): {"item": "Boots", "offers": [{"store": "A", "price": 100, "shipping": 10}, {"store": "B", "price": 95, "shipping": 25}]},
 ("style", "wishlist_add"): {"collection": "Fall", "item": "Coat", "target_price": 200, "seen_price": 180},
 ("style", "order_track"): {"order_id": "1", "store": "A", "ordered": "2026-11-20", "promised_days": 7, "today": "2026-12-03"},
 ("style", "shopping_list"): {"budget_cad": 500}, ("style", "grooming_plan"): {"services": [{"name": "Haircut", "last": "2026-11-01", "every_weeks": 4}], "today": "2026-12-03"},
 ("events", "ticket_budget"): {"event": "Show", "tickets": 2, "face_price": 80}, ("events", "gta_trip"): {"from": "brampton", "to": "toronto_downtown", "depart": D},
 ("events", "volunteer_log"): {"org": "Food Bank", "date": "2026-12-01", "hours": 3}, ("events", "mentorship_plan"): {"goal": "Lead a team", "mentor_role": "Director", "start": "2026-12-10"},
 ("events", "group_plan"): {"name": "Run club", "members": ["A", "B"], "start": "2026-12-10"},
 ("relationships", "conversation_deck"): {"depth": "medium"}, ("relationships", "date_night_plan"): {"budget_cad": 100, "start": D},
 ("relationships", "relationship_reflect"): {"topic": "trust", "situation": "plans change late"},
 ("singles", "night_plan"): {"venue": "Club", "start": "2026-12-05T21:00", "end": "2026-12-06T01:00", "budget_cad": 80, "ride_home": "taxi"},
 ("singles", "relationship_reflect"): {"topic": "dating", "situation": "mixed signals"}, ("singles", "conversation_deck"): {"depth": "light"},
 ("singles", "trivia"): {"count": 4}, ("singles", "solo_plan"): {"hours": 3, "budget_cad": 40, "energy": 3},
 ("creativity", "shot_list"): {"title": "T", "shots": [{"description": "Wide", "seconds": 4}]},
 ("creativity", "palette_forge"): {"base": "#C9A24D", "scheme": "triad"},
 ("creativity", "model_budget"): {"target": "mobile", "triangles": 60000, "texture_px": 2048, "textures": 3},
 ("creativity", "prompt_builder"): {"subject": "chrome tower at dusk", "style": "cinematic"},
 ("creativity", "script_format"): {"heading": "Lobby", "time": "Day", "dialogue": [{"character": "Milo", "line": "Hello"}]},
 ("creativity", "chapter_plan"): {"target_words": 60000, "chapters": 12, "start": "2026-12-01", "deadline": "2027-03-01"},
 ("creativity", "world_bible"): {"name": "Starverse", "sections": {"geography": "Floating city"}},
 ("creativity", "story_arcs"): {"title": "T", "structure": "five_act", "pages": 100},
 ("creativity", "project_version"): {"project": "Film", "version": "v1"},
 ("creativity", "asset_register"): {"name": "hero.glb", "kind": "3d", "license": "unknown"},
 ("creativity", "edit_timecode"): {"fps": 24, "clips": [{"name": "A", "in": "00:00:01:00", "out": "00:00:03:12"}]},
 ("creativity", "vfx_breakdown"): {"shots": [{"name": "s1", "elements": 3, "complexity": 2}]},
 ("staarverse", "quest_outline"): {"title": "Q", "missions": 5}, ("staarverse", "match_setup"): {"players": [{"name": "a", "rating": 5}, {"name": "b", "rating": 3}, {"name": "c", "rating": 4}, {"name": "d", "rating": 1}]},
 ("staarverse", "race_setup"): {"speed": 6, "handling": 5, "acceleration": 5, "grip": 4}, ("staarverse", "level_plan"): {"title": "L", "length_min": 20, "curve": [{"label": "a", "difficulty": 2}, {"label": "b", "difficulty": 8}]},
 ("staarverse", "game_backlog"): {"games": [{"title": "G", "hours": 20, "priority": 3}]},
 ("staarsonic", "vocal_session"): {"minutes": 20}, ("staarsonic", "beat_grid"): {"bpm": 120, "swing_percent": 60, "steps": 16, "pattern": {"kick": [1, 0, 0, 0] * 4}},
 ("staarsonic", "playlist_builder"): {"tracks": [{"title": "a", "bpm": 100, "energy": 3}, {"title": "b", "bpm": 110, "energy": 6}]},
 ("staarsonic", "mix_check"): {"lufs": -18, "true_peak_db": -3, "platform": "spotify"}, ("staarsonic", "shot_list"): {"title": "T", "shots": [{"description": "Stage", "seconds": 2}]},
 ("staarsonic", "live_setlist"): {"slot_minutes": 30, "songs": [{"title": "a", "minutes": 4, "energy": 8}, {"title": "b", "minutes": 4, "energy": 5}, {"title": "c", "minutes": 4, "energy": 6}]},
}
NEW = [(w, t) for w, v in C.NEW.items() for t in v]

def test_every_new_tool_has_a_case():
    assert set(NEW) == {k for k in CASES if k[1] in C.NEW[k[0]]} and len(NEW) == 56

@pytest.mark.parametrize("w,t", NEW)
def test_tool_returns_outcome(w, t):
    out = TOOLS[w][t](CASES[(w, t)], {"history": CLOSET}); assert isinstance(out, dict) and out

@pytest.mark.parametrize("w,t", [x for x in NEW if x[1] not in ("get_help_now", "health_dashboard", "trivia", "vocal_session", "solo_plan", "conversation_deck", "shopping_list", "health_dictionary", "meal_plan")])
def test_tool_rejects_empty_input(w, t):
    with pytest.raises(HTTPException) as e: TOOLS[w][t]({}, {"history": []})
    assert e.value.status_code == 422

def test_help_numbers_are_the_verified_ones():
    s = {x["name"]: x for x in C.get_help_now({}, {"history": []})["services"]}
    assert s["988 Suicide Crisis Helpline"]["number"] == "988" and s["911 Emergency"]["number"] == "911"
    y = C.get_help_now({"need": "youth"}, {"history": []})["services"][0]; assert y["number"] == "1-800-668-6868" and "686868" in y["sms"]
    assert C.get_help_now({"need": "mental_health_info"}, {"history": []})["services"][0]["number"] == "1-866-531-2600"

def test_unsafe_flags_surface_help():
    assert "help_now" in C.session_prep({"topics": ["x"], "unsafe": True}, {"history": []})
    assert "if_unsafe" in C.relationship_reflect({"topic": "trust", "situation": "x", "unsafe": True}, {"history": []})

def test_values():
    assert C.prescription_refill(CASES[("wellbeing", "prescription_refill")], {})["days_supply"] == 30
    assert C.lab_record(CASES[("wellbeing", "lab_record")], {"history": []})["against_your_range"] == "within"
    assert C.edit_timecode(CASES[("creativity", "edit_timecode")], {})["total"] == "00:00:02:12"
    assert C.mix_check({"lufs": -18, "true_peak_db": -3, "platform": "spotify"}, {})["gain_db_needed"] == 4
    assert C.price_compare(CASES[("style", "price_compare")], {})["best"] == "A"
    assert C.physio_routine({"area": "neck", "pain": 8}, {})["routine"] == []
    assert C.vocal_session({"comfortable_low_midi": 48, "comfortable_high_midi": 72}, {})["range"] == "C3 to C5"
    assert C.model_budget({"target": "mobile", "triangles": 999999, "texture_px": 4096}, {})["fixes"]
    assert abs(C.match_setup(CASES[("staarverse", "match_setup")], {})["rating_gap"]) <= 2

def test_look_builder_avoids_clash():
    out = C.look_builder({"formality": 2}, {"history": CLOSET})
    assert out["looks"][0]["pieces"] == ["White tee", "Red jeans"] or not out["looks"][0]["colour_clash"]

def test_errors_are_rejected():
    for fn, body in ((C.hex_rgb, "zz"),):
        with pytest.raises(HTTPException): fn(body)
    with pytest.raises(HTTPException): C.edit_timecode({"fps": 24, "clips": [{"name": "a", "in": "00:00:05:00", "out": "00:00:01:00"}]}, {})
    with pytest.raises(HTTPException): C.race_setup({"speed": 10, "handling": 10, "acceleration": 10, "grip": 10}, {})
