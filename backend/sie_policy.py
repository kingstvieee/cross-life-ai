"""SIE 2.0 H04 — default-deny policy gate (SOVEREIGN / StarCenttinel trust layer, L1).

Off unless SIE_POLICY_ENFORCE=1 (staging only). When on, an action is allowed only if it is listed in POLICY and the
caller's session is present, unexpired, not revoked and belongs to a real (non-demo) account. Anything unlisted is
denied. Every decision is written to an audit list (in-memory receipt; persistence is a later window).
"""
from __future__ import annotations
import os
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

POLICY: Dict[str, Dict[str, Any]] = {
    # action -> conditions. Only listed actions can ever be allowed.
    "provider.disconnect": {"account": True, "scope": "self"},
}
AUDIT: List[Dict[str, Any]] = []


class PolicyDenied(Exception):
    def __init__(self, status: int, reason: str):
        super().__init__(reason); self.status = status; self.reason = reason


def enforcing(environ: Optional[Dict[str, str]] = None) -> bool:
    return (environ if environ is not None else os.environ).get("SIE_POLICY_ENFORCE") == "1"


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def authorize(db: Any, action: str, authorization: Optional[str], *, now: Callable[[], datetime] = _now) -> Dict[str, Any]:
    """Return the user when `action` is allowed; raise PolicyDenied otherwise. Default deny."""
    def deny(status: int, reason: str):
        AUDIT.append({"action": action, "allowed": False, "reason": reason, "at": now().isoformat()})
        raise PolicyDenied(status, reason)
    rule = POLICY.get(action)
    if rule is None: deny(403, "action_not_in_policy")
    if not authorization or not authorization.startswith("Bearer "): deny(401, "missing_bearer")
    session = await db.user_sessions.find_one({"session_token": authorization[7:]}, {"_id": 0})
    if not session: deny(401, "revoked_or_unknown_session")  # logout deletes the session: a revoked token finds nothing
    exp = session["expires_at"]
    if exp.tzinfo is None: exp = exp.replace(tzinfo=timezone.utc)
    if exp < now(): deny(401, "expired_session")
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    if not user: deny(401, "user_not_found")
    if rule.get("account") and (user.get("is_demo") or str(user.get("user_id", "")).startswith("demo_")): deny(403, "demo_guest_read_only")
    AUDIT.append({"action": action, "allowed": True, "user_id": user["user_id"], "at": now().isoformat()})
    return user
