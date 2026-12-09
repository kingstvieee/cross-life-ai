"""B264 Guardian orchestration: intent -> tool -> permission -> execution -> verification -> receipt, across rooms.

Reconciliation with what already exists (nothing duplicated):
- guardian_cognition.transition is the pure attention reducer (portal, speech, interrupts). It has no tool authority; the
  orchestrator only asks it for PORTAL_CHANGE effects and never executes through it.
- guardian_mission_engine.authorize_action is the fail-closed scope/budget policy; every execution here goes through it.
- Execution uses room_specialists.execute_tool (the same path as the room screens) and residence approvals for sensitive acts.
Receipts distinguish: proposed -> requested -> completed -> independently_confirmed (re-read from storage, not the tool's own answer); requested -> failed when the tool rejects its inputs; refused when not approved or not granted.
Guardian never picks inputs for the user: a plan lists the fields still needed. Unlock/disarm/access are never executed here.
"""
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, Header, HTTPException, Response

from guardian_cognition import initial_state, transition
from guardian_mission_engine import authorize_action
from room_specialists import TOOLS, execute_tool

INTENTS: Dict[str, List[str]] = {
    "wellbeing/breathe": ["breathe", "breathing", "calm down", "panic"], "wellbeing/check_in": ["check in", "how am i", "mood"],
    "wellbeing/low_energy": ["tired", "low energy", "exhausted", "too much to do"],
    "style/todays_look": ["wear", "outfit", "today's look", "todays look"], "style/wardrobe_gaps": ["missing", "gaps", "what do i need to buy"],
    "style/packing": ["pack", "packing", "suitcase"], "style/closet_add": ["add to my closet", "new jacket", "new shirt"],
    "events/plan_around": ["plan around", "schedule conflict", "clash", "block time"], "events/remind_me": ["remind me", "reminder"],
    "events/invite_draft": ["invite", "invitation"],
    "relationships/quality_time": ["haven't talked", "overdue", "quality time", "keep in touch"], "relationships/date_ideas": ["date idea", "date night"],
    "relationships/thoughtful_draft": ["draft a message", "thank you note", "boundary message"],
    "singles/safety_check": ["safety check", "date safety", "check in by"],
    "creativity/idea_forge": ["idea", "brainstorm", "inspire me", "spark"],
    "staarverse/episode_plan": ["episode", "beats"], "staarverse/character_sheet": ["character"],
    "staarsonic/song_structure": ["song structure", "bpm", "arrange a song"], "staarsonic/release_plan": ["release plan", "release date", "drop the song"],
}
SENSITIVE = {"unlock": "residence.unlock", "disarm": "residence.disarm", "change access": "residence.access"}
FIELDS = {"wellbeing/breathe": ["pattern", "minutes"], "wellbeing/check_in": ["mood", "energy"], "wellbeing/low_energy": ["spoons", "tasks"], "style/todays_look": ["formality", "temp_c"],
          "style/wardrobe_gaps": [], "style/packing": ["days", "temp_c"], "style/closet_add": ["name", "category", "formality", "warmth"], "events/plan_around": ["title", "start", "minutes"],
          "events/remind_me": ["text", "at"], "events/invite_draft": ["to", "title", "start", "place"], "relationships/quality_time": ["people"], "relationships/date_ideas": ["budget_cad", "energy"],
          "relationships/thoughtful_draft": ["kind", "to", "detail"], "singles/safety_check": ["contact_name", "place", "check_in_by"], "creativity/idea_forge": ["fragment"],
          "staarverse/episode_plan": ["title", "minutes"], "staarverse/character_sheet": ["name", "role", "want"], "staarsonic/song_structure": ["title", "bpm"], "staarsonic/release_plan": ["title", "release_date"]}
from room_intents import I as _I, PORTAL_ADD
for _ref, (_w, _f) in _I.items(): INTENTS[_ref] = _w; FIELDS[_ref] = _f
PORTAL = {**PORTAL_ADD, "wellbeing": "Wellbeing", "style": "Style", "events": "Community", "relationships": "Relationships", "singles": "Relationships", "creativity": "Creativity", "staarverse": "Starverse", "staarsonic": "Staarsonic"}


def resolve(text: str, world: str = None) -> Dict[str, Any]:
    low = text.lower()
    for phrase, scope in SENSITIVE.items():
        if phrase in low:
            return {"kind": "needs_owner_approval", "scope": scope, "how": "Use the Residence approval (typed phrase). Guardian does not unlock, disarm or change access."}
    scored = []
    for ref, words in INTENTS.items():
        if world and not ref.startswith(world + "/"): continue
        hits = sum(1 for w in words if w in low)
        if hits: scored.append((hits, len(max([w for w in words if w in low], key=len)), ref))
    if not scored: return {"kind": "no_tool", "message": "No tool in this room matches that. Say more, or pick a tool."}
    scored.sort(reverse=True); ref = scored[0][2]
    return {"kind": "tool", "tool_ref": ref, "needs": FIELDS[ref], "alternatives": [r for _, _, r in scored[1:3]]}


def build_orchestrator_router(*, db, require_account_user, limiter):
    def private(r: Response): r.headers["Cache-Control"] = "no-store"
    router = APIRouter(prefix="/guardian/orchestrate", dependencies=[Depends(private)])
    async def uid_of(a, write=False):
        u = (await require_account_user(a))["user_id"]
        if write: limiter("guardian_orch:" + u, 600, 3600)
        return u
    now = lambda: datetime.now(timezone.utc).isoformat()
    async def grants_of(u):
        doc = await db.guardian_grants.find_one({"user_id": u}, {"_id": 0}); return list((doc or {}).get("scopes", []))

    @router.post("/plan")
    async def plan(body: Dict[str, Any], authorization: str = Header(None)):
        u = await uid_of(authorization, True); text = body.get("text")
        if not isinstance(text, str) or not text.strip() or len(text) > 500: raise HTTPException(422, "Tell Guardian what you want (up to 500 characters).")
        r = resolve(text, body.get("world") if body.get("world") in PORTAL else None)
        rec = {"user_id": u, "id": uuid.uuid4().hex, "state": "proposed", "text": text.strip(), "plan": r, "at": now()}
        await db.guardian_orchestration.insert_one(rec)
        return {k: v for k, v in rec.items() if k not in ("user_id", "_id")}

    @router.post("/grants")
    async def grant(body: Dict[str, Any], authorization: str = Header(None)):
        u = await uid_of(authorization, True); world, on = body.get("world"), body.get("granted")
        if world not in PORTAL or not isinstance(on, bool): raise HTTPException(422, "Give a room and granted true or false.")
        scopes = set(await grants_of(u)); (scopes.add if on else scopes.discard)("room." + world)
        await db.guardian_grants.update_one({"user_id": u}, {"$set": {"scopes": sorted(scopes)}}, upsert=True)
        return {"scopes": sorted(scopes)}

    @router.get("/grants")
    async def grants(authorization: str = Header(None)):
        return {"scopes": await grants_of(await uid_of(authorization))}

    @router.post("/execute")
    async def execute(body: Dict[str, Any], authorization: str = Header(None)):
        u = await uid_of(authorization, True); ref, inputs = body.get("tool_ref"), body.get("inputs")
        if not isinstance(ref, str) or "/" not in ref or not isinstance(inputs, dict): raise HTTPException(422, "tool_ref (room/tool) and inputs are required.")
        world, tool = ref.split("/", 1)
        if tool not in TOOLS.get(world, {}): raise HTTPException(404, "That tool does not exist.")
        scope = "room." + world
        if not authorize_action(approved=body.get("approved"), action_scope=scope, granted_scopes=await grants_of(u), cost_cad=0, budget_cad=0):
            await db.guardian_orchestration.insert_one({"user_id": u, "id": uuid.uuid4().hex, "state": "refused", "tool_ref": ref, "reason": "needs approved=true and a granted room scope", "at": now()})
            raise HTTPException(403, "Guardian needs your approval for this action and permission for this room first.")
        rid = uuid.uuid4().hex
        await db.guardian_orchestration.insert_one({"user_id": u, "id": rid, "state": "requested", "tool_ref": ref, "at": now()})
        try:
            run = await execute_tool(db, u, world, tool, inputs)
        except HTTPException as e:  # B265: a tool that rejects its inputs closes the receipt; it never stays "requested"
            await db.guardian_orchestration.update_one({"user_id": u, "id": rid}, {"$set": {"state": "failed", "reason": str(e.detail)[:200], "completed_at": now()}})
            raise
        again = await db.room_tool_runs.find_one({"user_id": u, "id": run["id"]}, {"_id": 0})
        confirmed = bool(again and again["outcome"] == run["outcome"])
        state = "independently_confirmed" if confirmed else "completed"
        await db.guardian_orchestration.update_one({"user_id": u, "id": rid}, {"$set": {"state": state, "run_id": run["id"], "completed_at": now()}})
        ctx = transition(initial_state(), {"type": "PORTAL_CHANGE", "portal": PORTAL[world]})
        return {"receipt_id": rid, "state": state, "tool_ref": ref, "outcome": run["outcome"], "portal": ctx["portal"] if isinstance(ctx, dict) else ctx[0]["portal"],
                "message": f"Done: {tool.replace('_', ' ')} ran and I re-read the saved result to confirm it." if confirmed else "Ran, but I could not re-read the saved result."}

    @router.get("/receipts")
    async def receipts(authorization: str = Header(None)):
        u = await uid_of(authorization); rows = await db.guardian_orchestration.find({"user_id": u}, {"_id": 0}).to_list(200)
        return {"receipts": [{k: v for k, v in r.items() if k != "user_id"} for r in sorted(rows, key=lambda r: r["at"], reverse=True)[:50]]}

    @router.post("/memory")
    async def remember(body: Dict[str, Any], authorization: str = Header(None)):
        u = await uid_of(authorization, True); world, key, val = body.get("world"), body.get("key"), body.get("value")
        if world not in PORTAL or not all(isinstance(x, str) and x.strip() for x in (key, val)) or len(key) > 60 or len(val) > 300: raise HTTPException(422, "Give a room, a short key and a value.")
        if body.get("confirm") is not True: raise HTTPException(403, "Guardian saves a memory only when you confirm it.")
        doc = {"user_id": u, "id": uuid.uuid4().hex, "world": world, "key": key.strip(), "value": val.strip(), "shared": body.get("shared") is True, "at": now()}
        await db.guardian_memory.insert_one(doc); return {k: v for k, v in doc.items() if k not in ("user_id", "_id")}

    @router.get("/memory")
    async def recall(world: str = None, authorization: str = Header(None)):
        """Cross-room context: a room sees its own memories plus those the owner marked shared."""
        u = await uid_of(authorization); rows = await db.guardian_memory.find({"user_id": u}, {"_id": 0}).to_list(500)
        return {"memory": [{k: v for k, v in r.items() if k != "user_id"} for r in rows if world is None or r["world"] == world or r["shared"]]}

    @router.delete("/memory/{memory_id}")
    async def forget(memory_id: str, authorization: str = Header(None)):
        u = await uid_of(authorization, True)
        if not await db.guardian_memory.find_one({"user_id": u, "id": memory_id}, {"_id": 0}): raise HTTPException(404, "No such memory.")
        await db.guardian_memory.delete_one({"user_id": u, "id": memory_id}); return {"forgotten": memory_id}
    return router
