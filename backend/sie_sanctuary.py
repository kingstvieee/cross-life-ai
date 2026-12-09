"""SIE 2.0 H06 — SANCTUARY offline-capability adapter (L3). Disabled: no local runtime or model is installed or licensed.

Prerequisites are probed from evidence (env-configured model path + a licence record + a runtime binary). Anything
missing => status "unavailable" with the missing items listed. generate() never fabricates output: with a missing
prerequisite or a simulated outage it returns {"ok": False, "reason": ...}; it can never return a fake offline success.
"""
from __future__ import annotations
import os, shutil
from typing import Any, Dict, List, Optional


def probe(environ: Optional[Dict[str, str]] = None, which=shutil.which, exists=os.path.exists) -> Dict[str, Any]:
    env = environ if environ is not None else os.environ
    missing: List[str] = []
    model = env.get("SANCTUARY_MODEL_PATH", "")
    if not model or not exists(model): missing.append("model_weights")
    if not env.get("SANCTUARY_MODEL_LICENSE"): missing.append("model_license_record")
    if not which(env.get("SANCTUARY_RUNTIME_BIN", "llama-cli")): missing.append("local_runtime")
    if env.get("SANCTUARY_ENABLE") != "1": missing.append("flag_SANCTUARY_ENABLE")
    return {"status": "ready" if not missing else "unavailable", "missing": missing}


def generate(prompt: str, *, environ: Optional[Dict[str, str]] = None, outage: bool = False, **probe_kw) -> Dict[str, Any]:
    p = probe(environ, **probe_kw)
    if p["status"] != "ready": return {"ok": False, "reason": "sanctuary_unavailable", "missing": p["missing"]}
    if outage: return {"ok": False, "reason": "local_runtime_outage", "missing": []}
    # Ready path is intentionally not implemented: no runtime has been installed/licensed/tested, so we refuse rather than pretend.
    return {"ok": False, "reason": "execution_not_implemented", "missing": []}
