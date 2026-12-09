"""SIE 2.0 H05 — typed plan -> authorize -> execute -> verify runner (L2). Off unless SIE_RUNTIME_ENABLE=1 (staging).

Read-only by default: a step runs only if its action is registered in READ_ACTIONS; effectful actions are refused here.
Idempotency: the same (user, key) never executes twice; a retry returns the stored receipt with replayed=True.
"""
from __future__ import annotations
import hashlib, json, os
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional

import sie_policy


def enabled(environ: Optional[Dict[str, str]] = None) -> bool:
    return (environ if environ is not None else os.environ).get("SIE_RUNTIME_ENABLE") == "1"


@dataclass(frozen=True)
class Step:
    action: str
    params: Dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Plan:
    key: str                      # caller-chosen idempotency key
    steps: List[Step]

    def digest(self) -> str:
        return hashlib.sha256(json.dumps([[s.action, s.params] for s in self.steps], sort_keys=True).encode()).hexdigest()


Handler = Callable[[Any, Dict[str, Any], Dict[str, Any]], Awaitable[Any]]
READ_ACTIONS: Dict[str, Handler] = {}      # action -> async handler(db, user, params); read-only only
RECEIPTS: Dict[str, Dict[str, Any]] = {}   # (user_id|key) -> receipt


def register_read(action: str, handler: Handler) -> None:
    READ_ACTIONS[action] = handler


class RuntimeRefused(Exception):
    def __init__(self, status: int, reason: str):
        super().__init__(reason); self.status = status; self.reason = reason


async def run(db: Any, plan: Plan, authorization: Optional[str], *, now=sie_policy._now) -> Dict[str, Any]:
    if not enabled(): raise RuntimeRefused(404, "runtime_disabled")
    if not plan.steps: raise RuntimeRefused(422, "empty_plan")
    # plan: every step must be a registered read action before anything runs
    for s in plan.steps:
        if s.action not in READ_ACTIONS: raise RuntimeRefused(403, "step_not_read_only:" + s.action)
    # authorize: every step is checked by the policy gate before the first one executes
    user = None
    for s in plan.steps:
        try: user = await sie_policy.authorize(db, s.action, authorization, now=now)
        except sie_policy.PolicyDenied as d: raise RuntimeRefused(d.status, d.reason)
    cache_key = user["user_id"] + "|" + plan.key
    prior = RECEIPTS.get(cache_key)
    if prior:
        if prior["plan_digest"] != plan.digest(): raise RuntimeRefused(409, "idempotency_key_reused_with_different_plan")
        return {**prior, "replayed": True}
    # execute + verify
    results = []
    for s in plan.steps:
        out = await READ_ACTIONS[s.action](db, user, s.params)
        results.append({"action": s.action, "ok": out is not None, "result": out})
    receipt = {"key": plan.key, "plan_digest": plan.digest(), "user_id": user["user_id"],
               "verified": all(r["ok"] for r in results), "results": results, "replayed": False}
    RECEIPTS[cache_key] = receipt
    return receipt
