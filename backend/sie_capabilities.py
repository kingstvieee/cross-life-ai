"""SIE 2.0 H07 — capability registry (L4/L5): scoped adapter contracts, correlation IDs, tenant separation.

A capability is only invocable by a caller whose granted scopes include the capability's scope. Tenant data access goes
through `tenant_view`, which always filters on the caller's tenant; a record from another tenant is never returned.
"""
from __future__ import annotations
import uuid
from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Optional


@dataclass(frozen=True)
class Capability:
    name: str
    scope: str            # e.g. "content.read"
    layer: str            # SIE layer label
    contract: Dict[str, str]   # param -> type name; unknown params are rejected
    handler: Callable[[Dict[str, Any], Dict[str, Any]], Any]   # (ctx, params)


REGISTRY: Dict[str, Capability] = {}
LOG: List[Dict[str, Any]] = []


def register(cap: Capability) -> None:
    if cap.name in REGISTRY: raise ValueError("duplicate_capability:" + cap.name)
    REGISTRY[cap.name] = cap


class Refused(Exception):
    def __init__(self, reason: str): super().__init__(reason); self.reason = reason


_TYPES = {"str": str, "int": int, "bool": bool}


def invoke(name: str, params: Dict[str, Any], *, tenant: str, scopes: List[str], correlation_id: Optional[str] = None):
    cid = correlation_id or uuid.uuid4().hex
    def log(ok: bool, reason: str = ""): LOG.append({"cid": cid, "capability": name, "tenant": tenant, "ok": ok, "reason": reason})
    cap = REGISTRY.get(name)
    if cap is None: log(False, "unknown_capability"); raise Refused("unknown_capability")
    if not tenant: log(False, "no_tenant"); raise Refused("no_tenant")
    if cap.scope not in scopes: log(False, "scope_missing"); raise Refused("scope_missing")
    extra = set(params) - set(cap.contract)
    if extra: log(False, "unknown_param"); raise Refused("unknown_param:" + ",".join(sorted(extra)))
    for k, t in cap.contract.items():
        if k not in params or not isinstance(params[k], _TYPES[t]) or (t == "int" and isinstance(params[k], bool)):
            log(False, "bad_param"); raise Refused("bad_param:" + k)
    out = cap.handler({"tenant": tenant, "cid": cid}, params)
    log(True)
    return {"cid": cid, "result": out}


def tenant_view(records: List[Dict[str, Any]], tenant: str) -> List[Dict[str, Any]]:
    return [r for r in records if tenant and r.get("tenant") == tenant]
