"""Resolve read-only navigation intent without granting portal or tool authority."""
from dataclasses import dataclass
import re
import unicodedata

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field


@dataclass(frozen=True)
class World:
    name: str
    domain: str | None
    phrases: tuple[str, ...]


WORLDS = {
    "hub": World("STAARWAARDD Hub", None, ("staarwaardd hub", "portal hub")),
    "home": World("STAAR Hub", "home", ("staar hub", "connected home", "household routine")),
    "work": World("STAAR Work", "work", ("staar work", "client proposal", "work session")),
    "creativity": World("STAAR Dreams", "creativity", ("staar dreams", "creative brief", "creative project")),
    "wellbeing": World("STAAR Health", "wellbeing", ("staar health", "sleep routine", "wellbeing")),
    "relationships": World("STAAR Love", "relationships", ("staar love", "relationships", "difficult conversation")),
    "events": World("STAAR Village", "community", ("staar village", "community event", "plan a gathering")),
    "style": World("STAAR Closet", "style", ("staar closet", "wardrobe", "rising staarform")),
    "staarverse": World("STARVERSE", None, ("starverse", "staarverse")),
    "staarsonic": World("STAARSONIC", None, ("staarsonic", "staar sonic")),
    "diggitstaar": World("DIGGITSTAAR", None, ("diggitstaar", "diggit staar", "short form campaign")),
}
WORD = re.compile(r"[^\W_]+", re.UNICODE)


def _terms(value):
    return " ".join(WORD.findall(unicodedata.normalize("NFKC", value).casefold()))


def _matches(text):
    matches = []
    for key, world in WORLDS.items():
        for phrase in world.phrases:
            matches.extend((match.start(), match.end(), key)
                           for match in re.finditer(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)", text))
    # Keep the most specific phrase when one match is inside another.
    return list(dict.fromkeys(
        key for start, end, key in sorted(matches)
        if not any(a <= start and b >= end and b - a > end - start for a, b, _ in matches)
    ))


def available_portals(portals, user):
    enabled = set(user.get("portals_enabled") or [])
    privacy = user.get("portal_privacy") or {}
    return [dict(portal) for portal in portals
            if not user.get("cross_life_paused") and portal["id"] in enabled
            and (privacy.get(portal["id"]) or {}).get("access") is True]


def resolve_portal_intent(text, user):
    suggested = _matches(_terms(text))
    enabled = set(user.get("portals_enabled") or [])
    privacy = user.get("portal_privacy") or {}
    candidates = []
    for key in suggested:
        world = WORLDS[key]
        access = (world.domain is not None and not user.get("cross_life_paused")
                  and world.domain in enabled and (privacy.get(world.domain) or {}).get("access") is True)
        candidates.append({"world": key, "name": world.name, "portalContextAvailable": access})
    state = "unknown" if not candidates else "single" if len(candidates) == 1 else "multiple"
    return {"state": state, "candidates": candidates, "actionAuthorized": False}


class PortalIntent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=2000)


def build_portal_intent_router(require_account_user, limiter):
    router = APIRouter(prefix="/guardian", tags=["guardian"])

    @router.post("/portal-intent")
    async def portal_intent(body: PortalIntent, user=Depends(require_account_user)):
        limiter(f"portal-intent:{user['user_id']}", 30, 60)
        return resolve_portal_intent(body.message, user)

    return router
