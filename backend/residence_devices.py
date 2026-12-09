"""Residence smart-home core (B263): device platforms, commands with receipts, desired versus reported state,
reconciliation, availability and recovery, explicit approval for security-sensitive actions, and the audit history.

Desired state is what the account asked for (the device's `settings`). Reported state is only what a platform said the
device is (`reported`, with `reported_at`). A command's receipt moves through:
  awaiting_approval -> requested -> acknowledged -> confirmed      (the platform reported the asked-for state)
                                              \\-> unconfirmed    (acknowledged, but the reported state differs)
  requested -> timed_out | failed | not_sent (no platform connection) ; recorded (no platform linked: desired only)
Only `confirmed` means a platform reported the outcome. Nothing in this module claims a device did something it did not
report.

Platforms: TTLock (locks, fingerprints, NFC cards), Tuya (lights, plugs and compatible devices), SmartThings (Samsung
smart TVs and SmartThings devices), Google Home (control needs Google's native Home APIs in the app: no server adapter),
Home Assistant (the app's existing on-device client, frontend/src/home-assistant.ts) and Simulated hardware.
Real platforms are reached only when their credentials are configured AND RESIDENCE_LIVE_DEVICES=1. Simulated hardware
exists only when RESIDENCE_SIMULATION=1 (development and tests) and every receipt from it says simulated: true.
Engineering tests never operate a real device: they use simulated hardware and a mock HTTP transport.
"""
import asyncio
import hashlib
import hmac
import json
import os
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx

APPROVAL_SECONDS = 120
COMMAND_TIMEOUT = float(os.environ.get("RESIDENCE_COMMAND_TIMEOUT", "8"))
RETRIES = 1  # one retry for a transient failure (connection recovery), then the device is marked unreachable


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class AdapterError(Exception):
    def __init__(self, message: str, transient: bool = True):
        super().__init__(message)
        self.transient = transient


def sensitive_reason(kind: str, desired: Dict[str, Any], change: Dict[str, Any]) -> Optional[str]:
    """Actions that need the account's explicit approval every time."""
    if kind == "lock" and change.get("locked") is False:
        return "unlock"
    if kind == "camera" and change.get("recording") is False:
        return "stop recording"
    return None


def matches(change: Dict[str, Any], reported: Dict[str, Any]) -> bool:
    return bool(change) and all(k in reported and type(reported[k]) is type(v) and reported[k] == v for k, v in change.items())


class RequestConflict(ValueError):
    """An idempotency key cannot authorize a different operation."""


def duplicate_key(error: Exception) -> bool:
    return getattr(error, "code", None) == 11000


def binding(device: Dict[str, Any]) -> Dict[str, Any]:
    return {"platform": device.get("platform") or "none", "external_id": device.get("external_id"), "kind": device.get("kind"), "binding_version": device.get("binding_version")}


def live_binding_authorized(device: Dict[str, Any]) -> bool:
    """Temporary operator-managed grant boundary for shared vendor credentials.

    No user-created record can grant access to a live device. Grants must be
    configured out of band, with exact account/platform/device/kind matching.
    Replace with per-account OAuth bindings when that integration is ready.
    """
    if device.get("platform") == "simulated":
        return bool(device.get("user_id")) and os.environ.get("RESIDENCE_SIMULATION") == "1"
    if not device.get("user_id") or not device.get("external_id"):
        return False
    # A grant is scoped to an opaque platform identifier, never a URL or path.
    import re
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,80}", str(device["external_id"])):
        return False
    try:
        grants = json.loads(os.environ.get("RESIDENCE_LIVE_DEVICE_BINDINGS", "[]"))
    except (TypeError, ValueError):
        return False
    if not isinstance(grants, list):
        return False
    expected = {"user_id": device["user_id"], **{k: v for k, v in binding(device).items() if k != "binding_version"}}
    return any(isinstance(grant, dict) and all(grant.get(k) == v for k, v in expected.items()) for grant in grants)


def require_live_binding(device: Dict[str, Any]) -> None:
    if not live_binding_authorized(device):
        raise AdapterError("No operator-authorized device binding for this account.", transient=False)


async def claim_approval(db, user_id: str, approval: Dict[str, Any], *, deny: bool = False) -> None:
    """Mongo conditional update: only one approval/denial can consume a grant."""
    update = {"used": True, "denied_at" if deny else "approved_at": now_iso()}
    result = await db.residence_approvals.update_one(
        {"user_id": user_id, "id": approval["id"], "used": False, "expires_at": {"$gt": time.time()}},
        {"$set": update},
    )
    if result.modified_count != 1:
        raise PermissionError("That approval was already used or expired.")


class Adapter:
    name, label, kinds, simulated = "", "", (), False
    note = ""

    def configured(self) -> bool:
        return False

    def available(self) -> bool:
        return self.configured() and os.environ.get("RESIDENCE_LIVE_DEVICES") == "1"

    async def send(self, device: Dict[str, Any], change: Dict[str, Any]) -> Dict[str, Any]:
        raise AdapterError(self.label + " is not connected.", transient=False)

    async def read(self, device: Dict[str, Any]) -> Dict[str, Any]:
        raise AdapterError(self.label + " is not connected.", transient=False)

    def describe(self) -> Dict[str, Any]:
        return {"platform": self.name, "label": self.label, "kinds": list(self.kinds), "simulated": self.simulated,
                "configured": self.configured(), "available": self.available(), "note": self.note}


class SimulatedAdapter(Adapter):
    """Development hardware held in the database (residence_sim). Behaviour switches: online, fail_next (transient
    failures), hang (never acknowledges, so the command times out), stuck (acknowledges but the state does not change)."""
    name, label, simulated = "simulated", "Simulated hardware", True
    kinds = ("light", "climate", "lock", "camera", "sensor", "speaker", "tv", "plug", "blinds")
    note = "Development only. No real device is involved."

    def __init__(self, db):
        self.db = db

    def configured(self) -> bool:
        return os.environ.get("RESIDENCE_SIMULATION") == "1"

    def available(self) -> bool:
        return self.configured()

    async def state(self, device):
        doc = await self.db.residence_sim.find_one({"user_id": device["user_id"], "device_id": device["id"]}, {"_id": 0})
        if not doc:
            doc = {"user_id": device["user_id"], "device_id": device["id"], "reported": dict(device["settings"]), "online": True, "fail_next": 0, "hang": False, "stuck": False}
            key = "residence-sim:" + hashlib.sha256(json.dumps([device["user_id"], device["id"]]).encode()).hexdigest()
            try:
                await self.db.residence_sim.insert_one({**doc, "_id": key})
            except Exception as error:
                if not duplicate_key(error):
                    raise
                doc = await self.db.residence_sim.find_one({"user_id": device["user_id"], "device_id": device["id"]}, {"_id": 0})
                if doc is None:
                    raise
        return doc

    async def send(self, device, change):
        if not self.available():
            raise AdapterError("Simulated hardware is off outside development.", transient=False)
        s = await self.state(device)
        if not s["online"]:
            raise AdapterError("The simulated device is offline.")
        if s["fail_next"] > 0:
            await self.db.residence_sim.update_one({"user_id": device["user_id"], "device_id": device["id"]}, {"$set": {"fail_next": s["fail_next"] - 1}})
            raise AdapterError("The simulated platform dropped the connection.")
        if s["hang"]:
            await asyncio.sleep(3600)
        if not s["stuck"]:
            await self.db.residence_sim.update_one({"user_id": device["user_id"], "device_id": device["id"]}, {"$set": {"reported": {**s["reported"], **change}}})
        return {"vendor_ref": "sim-" + uuid.uuid4().hex[:10]}

    async def read(self, device):
        s = await self.state(device)
        if not s["online"]:
            raise AdapterError("The simulated device is offline.")
        return dict(s["reported"])


class TuyaAdapter(Adapter):
    """Tuya Cloud (OpenAPI v1.0, HMAC-SHA256 request signing). Lights, plugs and compatible devices."""
    name, label, kinds = "tuya", "Tuya", ("light", "plug", "blinds")
    note = "Needs TUYA_CLIENT_ID, TUYA_CLIENT_SECRET and TUYA_ENDPOINT on the server."

    def __init__(self, transport=None):
        self.transport, self.token, self.token_until = transport, None, 0.0

    def configured(self):
        return bool(os.environ.get("TUYA_CLIENT_ID") and os.environ.get("TUYA_CLIENT_SECRET") and os.environ.get("TUYA_ENDPOINT", "").startswith("https://"))

    @staticmethod
    def sign(client_id: str, secret: str, method: str, path: str, body: str, t: str, nonce: str, access_token: str = "") -> str:
        string_to_sign = "\n".join([method.upper(), hashlib.sha256(body.encode()).hexdigest(), "", path])
        message = client_id + access_token + t + nonce + string_to_sign
        return hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest().upper()

    async def call(self, method: str, path: str, body: Optional[dict] = None, token: bool = True):
        cid, secret, base = os.environ["TUYA_CLIENT_ID"], os.environ["TUYA_CLIENT_SECRET"], os.environ["TUYA_ENDPOINT"].rstrip("/")
        payload = json.dumps(body, separators=(",", ":")) if body is not None else ""
        if token and (not self.token or time.time() > self.token_until):
            got = await self.call("GET", "/v1.0/token?grant_type=1", token=False)
            self.token, self.token_until = got["access_token"], time.time() + int(got.get("expire_time", 3600)) - 60
        t, nonce = str(int(time.time() * 1000)), uuid.uuid4().hex
        access = self.token if token else ""
        headers = {"client_id": cid, "t": t, "nonce": nonce, "sign_method": "HMAC-SHA256", "sign": self.sign(cid, secret, method, path, payload, t, nonce, access)}
        if access:
            headers["access_token"] = access
        async with httpx.AsyncClient(transport=self.transport, timeout=COMMAND_TIMEOUT) as client:
            r = await client.request(method, base + path, content=payload or None, headers={**headers, "Content-Type": "application/json"})
        data = r.json()
        if not 200 <= r.status_code < 300 or data.get("success") is not True:
            raise AdapterError("Tuya refused the request.", transient=r.status_code >= 500)
        return data.get("result")

    @staticmethod
    def commands(kind: str, change: Dict[str, Any]) -> List[Dict[str, Any]]:
        out = []
        if "on" in change:
            out.append({"code": "switch_led" if kind == "light" else "switch_1", "value": change["on"]})
        if "brightness" in change:
            out.append({"code": "bright_value_v2", "value": 10 + round((change["brightness"] - 1) * 990 / 99)})
        if "open_percent" in change:
            out.append({"code": "percent_control", "value": change["open_percent"]})
        return out

    async def send(self, device, change):
        if not self.available():
            raise AdapterError("Tuya is not connected.", transient=False)
        require_live_binding(device)
        await self.call("POST", f"/v1.0/devices/{device['external_id']}/commands", {"commands": self.commands(device["kind"], change)})
        return {"vendor_ref": "tuya"}

    async def read(self, device):
        if not self.available():
            raise AdapterError("Tuya is not connected.", transient=False)
        require_live_binding(device)
        status = {s["code"]: s["value"] for s in await self.call("GET", f"/v1.0/devices/{device['external_id']}/status")}
        out = {}
        if "switch_led" in status or "switch_1" in status:
            value = status.get("switch_led", status.get("switch_1"))
            if type(value) is bool:
                out["on"] = value
        if "bright_value_v2" in status:
            out["brightness"] = 1 + round((status["bright_value_v2"] - 10) * 99 / 990)
        if "percent_control" in status:
            out["open_percent"] = status["percent_control"]
        return out


class TTLockAdapter(Adapter):
    """TTLock Open Platform (v3): lock and unlock through a gateway, open state, fingerprints and NFC (IC) cards."""
    name, label, kinds = "ttlock", "TTLock", ("lock",)
    note = "Needs TTLOCK_CLIENT_ID and TTLOCK_ACCESS_TOKEN on the server and a TTLock gateway beside the lock."

    def __init__(self, transport=None):
        self.transport = transport

    def configured(self):
        return bool(os.environ.get("TTLOCK_CLIENT_ID") and os.environ.get("TTLOCK_ACCESS_TOKEN") and os.environ.get("TTLOCK_ENDPOINT", "https://euapi.ttlock.com").startswith("https://"))

    async def call(self, path: str, fields: Dict[str, Any]):
        base = os.environ.get("TTLOCK_ENDPOINT", "https://euapi.ttlock.com").rstrip("/")
        form = {"clientId": os.environ["TTLOCK_CLIENT_ID"], "accessToken": os.environ["TTLOCK_ACCESS_TOKEN"], "date": str(int(time.time() * 1000)), **{k: str(v) for k, v in fields.items()}}
        async with httpx.AsyncClient(transport=self.transport, timeout=COMMAND_TIMEOUT) as client:
            r = await client.post(base + path, data=form)
        data = r.json()
        if not 200 <= r.status_code < 300 or type(data.get("errcode")) is not int or data["errcode"] != 0:
            raise AdapterError("TTLock refused the request.", transient=r.status_code >= 500)
        return data

    async def send(self, device, change):
        if not self.available():
            raise AdapterError("TTLock is not connected.", transient=False)
        require_live_binding(device)
        if set(change) != {"locked"} or type(change["locked"]) is not bool:
            raise AdapterError("A lock command must explicitly request a boolean locked state.", transient=False)
        await self.call("/v3/lock/lock" if change["locked"] else "/v3/lock/unlock", {"lockId": device["external_id"]})
        return {"vendor_ref": "ttlock"}

    async def read(self, device):
        if not self.available():
            raise AdapterError("TTLock is not connected.", transient=False)
        require_live_binding(device)
        state = (await self.call("/v3/lock/queryOpenState", {"lockId": device["external_id"]})).get("state")
        if type(state) is not int or state not in (0, 1):
            raise AdapterError("TTLock could not read the lock's state.")
        return {"locked": state == 0}

    async def credentials(self, device) -> List[Dict[str, Any]]:
        if not self.available():
            raise AdapterError("TTLock is not connected.", transient=False)
        require_live_binding(device)
        out = []
        for path, kind, key in (("/v3/fingerprint/list", "fingerprint", "fingerprintId"), ("/v3/identityCard/list", "nfc_card", "cardId")):
            for row in (await self.call(path, {"lockId": device["external_id"], "pageNo": 1, "pageSize": 100})).get("list", []):
                out.append({"credential_id": str(row.get(key)), "kind": kind, "name": row.get("fingerprintName") or row.get("cardName") or ""})
        return out

    async def revoke(self, device, credential: Dict[str, Any]):
        # There is no approved, receipt-bound revocation flow in B263.
        raise AdapterError("Access revocation requires a dedicated approval workflow.", transient=False)



class SmartThingsAdapter(Adapter):
    """SmartThings REST API: Samsung smart TVs and SmartThings devices (switch, volume)."""
    name, label, kinds = "smartthings", "SmartThings (Samsung TVs and devices)", ("tv", "plug", "light", "speaker")
    note = "Needs SMARTTHINGS_TOKEN on the server."

    def __init__(self, transport=None):
        self.transport = transport

    def configured(self):
        return bool(os.environ.get("SMARTTHINGS_TOKEN"))

    async def call(self, method, path, body=None):
        async with httpx.AsyncClient(transport=self.transport, timeout=COMMAND_TIMEOUT) as client:
            r = await client.request(method, "https://api.smartthings.com/v1" + path, json=body, headers={"Authorization": "Bearer " + os.environ["SMARTTHINGS_TOKEN"]})
        if r.status_code >= 400:
            raise AdapterError(f"SmartThings refused the request ({r.status_code}).", transient=r.status_code >= 500)
        return r.json()

    async def send(self, device, change):
        if not self.available():
            raise AdapterError("SmartThings is not connected.", transient=False)
        require_live_binding(device)
        cmds = []
        if "on" in change:
            cmds.append({"component": "main", "capability": "switch", "command": "on" if change["on"] else "off"})
        if "volume" in change:
            cmds.append({"component": "main", "capability": "audioVolume", "command": "setVolume", "arguments": [change["volume"]]})
        await self.call("POST", f"/devices/{device['external_id']}/commands", {"commands": cmds})
        return {"vendor_ref": "smartthings"}

    async def read(self, device):
        if not self.available():
            raise AdapterError("SmartThings is not connected.", transient=False)
        require_live_binding(device)
        main = (await self.call("GET", f"/devices/{device['external_id']}/status")).get("components", {}).get("main", {})
        out = {}
        if "switch" in main:
            value = main["switch"]["switch"]["value"]
            if value in ("on", "off"):
                out["on"] = value == "on"
        if "audioVolume" in main:
            out["volume"] = int(main["audioVolume"]["volume"]["value"])
        return out


class DeclaredAdapter(Adapter):
    def __init__(self, name, label, kinds, note):
        self.name, self.label, self.kinds, self.note = name, label, kinds, note


def build_adapters(db, transport=None) -> Dict[str, Adapter]:
    return {a.name: a for a in (
        SimulatedAdapter(db), TTLockAdapter(transport), TuyaAdapter(transport), SmartThingsAdapter(transport),
        DeclaredAdapter("google_home", "Google Home", ("light", "plug", "climate", "speaker", "tv"),
                        "Google Home devices are controlled through Google's native Home APIs inside the app; there is no server adapter."),
        DeclaredAdapter("home_assistant", "Home Assistant", ("light", "plug", "climate", "lock", "sensor"),
                        "Handled on the phone by the app's existing Home Assistant client (token stays on the device)."),
    )}


class Executor:
    def __init__(self, db, adapters: Dict[str, Adapter], timeout: float = COMMAND_TIMEOUT):
        self.db, self.adapters, self.timeout = db, adapters, timeout

    async def audit(self, user_id: str, kind: str, text: str, ref: str = ""):
        await self.db.residence_events.insert_one({"user_id": user_id, "id": uuid.uuid4().hex, "kind": kind, "text": text[:200], "ref": ref, "at": now_iso()})

    async def mark(self, receipt: Dict[str, Any], status: str, detail: str = ""):
        receipt["status"] = status
        receipt["events"].append({"status": status, "at": now_iso(), "detail": detail[:160]})
        await self.db.residence_commands.update_one({"user_id": receipt["user_id"], "id": receipt["id"]}, {"$set": {"status": status, "events": receipt["events"], "attempts": receipt["attempts"]}})
        await self.audit(receipt["user_id"], "command", f"{receipt['device_name']}: {status}" + (f" ({detail})" if detail else ""), receipt["id"])

    async def set_device(self, user_id, device_id, fields, expected=None):
        query = {"user_id": user_id, "id": device_id}
        if expected is not None:
            query.update({"platform": expected.get("platform"), "external_id": expected.get("external_id"),
                          "kind": expected.get("kind"), "binding_version": expected.get("binding_version")})
        result = await self.db.residence_devices.update_one(query, {"$set": fields})
        return result.matched_count == 1

    async def execute(self, user_id: str, device: Dict[str, Any], change: Dict[str, Any], *, actor: str, request_id: str = "", approved: bool = False) -> Dict[str, Any]:
        if device.get("user_id") != user_id:
            raise PermissionError("The device belongs to another account.")
        if not change:
            raise RequestConflict("Provide at least one device setting.")
        async def prior_request():
            prior = await self.db.residence_commands.find_one({"user_id": user_id, "request_id": request_id}, {"_id": 0})
            if prior and (prior["device_id"] != device["id"] or prior["change"] != change or prior.get("binding") != binding(device)):
                raise RequestConflict("This idempotency key is already bound to another command. Use a new key.")
            return {**prior, "duplicate": True} if prior else None
        if request_id:
            prior = await prior_request()
            if prior:
                return prior
        platform = device.get("platform") or "none"
        adapter = self.adapters.get(platform)
        receipt = {"user_id": user_id, "id": uuid.uuid4().hex, "request_id": request_id or None, "device_id": device["id"], "device_name": device["name"],
                   "platform": platform, "simulated": bool(adapter and adapter.simulated), "change": change, "actor": actor, "attempts": 0,
                   "sensitive": sensitive_reason(device["kind"], device["settings"], change), "binding": binding(device), "status": "proposed", "events": [], "created_at": now_iso()}
        # Mongo's intrinsic unique _id is an atomic claim across workers.
        # Legacy receipts are found by prior_request; new keyed receipts cannot race.
        doc = dict(receipt)
        if request_id:
            doc["_id"] = "residence-command:" + hashlib.sha256(json.dumps([user_id, request_id], separators=(",", ":")).encode()).hexdigest()
        try:
            await self.db.residence_commands.insert_one(doc)
        except Exception as error:
            if not request_id or not duplicate_key(error):
                raise
            prior = await prior_request()
            if prior is None:
                raise
            return prior
        # The only sensitive-action authorization is a claimed stored approval.
        # A caller cannot bypass it by setting approved=True on execute().
        if receipt["sensitive"]:
            phrase = f"{receipt['sensitive'].capitalize()} {device['name']}"
            await self.db.residence_approvals.insert_one({"user_id": user_id, "id": secrets.token_hex(12), "receipt_id": receipt["id"], "action": receipt["sensitive"],
                                                          "phrase": phrase, "expires_at": time.time() + APPROVAL_SECONDS, "used": False, "created_at": now_iso()})
            await self.mark(receipt, "awaiting_approval", f"type \"{phrase}\" to approve")
            return receipt
        return await self.dispatch(receipt, device, change, False)

    async def dispatch(self, receipt: Dict[str, Any], device: Dict[str, Any], change: Dict[str, Any], approved: bool) -> Dict[str, Any]:
        user_id, platform = receipt["user_id"], receipt["platform"]
        adapter = self.adapters.get(platform)
        current = await self.db.residence_devices.find_one({"user_id": user_id, "id": device["id"]}, {"_id": 0})
        if not current or binding(current) != receipt.get("binding"):
            await self.mark(receipt, "failed", "device binding changed; request a new command")
            return receipt
        if receipt.get("sensitive") and not approved:
            raise PermissionError("A claimed approval is required for this action.")
        device = current
        if adapter and adapter.simulated and adapter.available():
            await adapter.state(device)
        # Concurrent updates to independent fields must not overwrite each other.
        if not await self.set_device(user_id, device["id"], {**{f"settings.{k}": v for k, v in change.items()}, "updated_at": now_iso()}, expected=device):
            await self.mark(receipt, "failed", "device binding changed before dispatch")
            return receipt
        await self.mark(receipt, "requested", "approved by the account" if approved else "")
        if platform == "none":
            await self.mark(receipt, "recorded", "no platform linked: desired state only")
            return receipt
        if not adapter or not adapter.available():
            await self.mark(receipt, "not_sent", f"{adapter.label if adapter else platform} is not connected")
            return receipt
        if not live_binding_authorized(device):
            await self.mark(receipt, "not_sent", "device binding is not authorized for this account")
            return receipt
        # An ambiguous unlock or other sensitive command must never be retried automatically.
        attempts = 1 if receipt.get("sensitive") else RETRIES + 1
        for attempt in range(attempts):
            receipt["attempts"] = attempt + 1
            try:
                current = await self.db.residence_devices.find_one({"user_id": user_id, "id": device["id"]}, {"_id": 0})
                if not current or binding(current) != receipt["binding"]:
                    await self.mark(receipt, "not_sent", "device binding changed before provider call")
                    return receipt
                await asyncio.wait_for(adapter.send(device, change), self.timeout)
                break
            except (asyncio.TimeoutError, httpx.TimeoutException):
                await self.mark(receipt, "timed_out", f"no acknowledgement within {self.timeout:g}s (attempt {attempt + 1})")
            except AdapterError as error:
                await self.mark(receipt, "failed", f"{error} (attempt {attempt + 1})")
                if not error.transient:
                    return receipt
            except (httpx.HTTPError, ValueError, TypeError, KeyError) as error:
                await self.mark(receipt, "failed", f"provider transport or response failure ({type(error).__name__})")
                if receipt.get("sensitive"):
                    return receipt
        else:
            await self.set_device(user_id, device["id"], {"availability": "unreachable", "availability_at": now_iso()}, expected=device)
            return receipt
        await self.mark(receipt, "acknowledged")
        try:
            reported = await asyncio.wait_for(adapter.read(device), self.timeout)
        except (asyncio.TimeoutError, AdapterError, httpx.HTTPError, ValueError, TypeError, KeyError) as error:
            await self.set_device(user_id, device["id"], {"availability": "unreachable", "availability_at": now_iso()}, expected=device)
            await self.mark(receipt, "unconfirmed", "the platform did not report the state: " + type(error).__name__)
            return receipt
        if not isinstance(reported, dict) or not await self.set_device(user_id, device["id"], {"reported": reported, "reported_at": now_iso(), "availability": "online", "availability_at": now_iso()}, expected=device):
            await self.mark(receipt, "unconfirmed", "invalid provider report or device binding changed after dispatch")
            return receipt
        await self.mark(receipt, "confirmed" if matches(change, reported) else "unconfirmed",
                        "" if matches(change, reported) else "reported " + json.dumps({k: reported.get(k) for k in change}))
        return receipt

    async def approve(self, user_id: str, approval_id: str, phrase: str) -> Dict[str, Any]:
        a = await self.db.residence_approvals.find_one({"user_id": user_id, "id": approval_id}, {"_id": 0})
        if not a:
            raise LookupError("That approval is not yours or does not exist.")
        if a["used"]:
            raise PermissionError("That approval was already used.")
        if time.time() > a["expires_at"]:
            raise PermissionError("That approval expired. Ask again.")
        if " ".join(str(phrase or "").split()).casefold() != a["phrase"].casefold():
            raise PermissionError(f"Type exactly: {a['phrase']}")
        held = await self.db.residence_commands.find_one({"user_id": user_id, "id": a["receipt_id"]}, {"_id": 0})
        if not held or held["status"] != "awaiting_approval":
            raise PermissionError("That command is no longer awaiting approval.")
        device = await self.db.residence_devices.find_one({"user_id": user_id, "id": held["device_id"]}, {"_id": 0})
        if not device:
            raise LookupError("That device is no longer in your residence.")
        if binding(device) != held.get("binding"):
            raise PermissionError("The approved device binding changed; request a new command.")
        await claim_approval(self.db, user_id, a)
        await self.mark(held, "approved", "approved with the typed phrase")
        return await self.dispatch(held, device, held["change"], approved=True)

    async def reconcile(self, user_id: str, devices: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Read every linked device: the reported state, the drift from the desired state, and availability."""
        out = []
        for d in devices:
            adapter = self.adapters.get(d.get("platform") or "none")
            if d.get("user_id") != user_id:
                continue
            if not adapter or not adapter.available() or not live_binding_authorized(d):
                out.append({"device_id": d["id"], "name": d["name"], "platform": d.get("platform") or "none", "status": "not_linked" if not d.get("platform") else "not_connected"})
                continue
            try:
                reported = await asyncio.wait_for(adapter.read(d), self.timeout)
            except (asyncio.TimeoutError, AdapterError, httpx.HTTPError, ValueError, TypeError, KeyError) as error:
                await self.set_device(d["user_id"], d["id"], {"availability": "unreachable", "availability_at": now_iso()}, expected=d)
                out.append({"device_id": d["id"], "name": d["name"], "platform": d["platform"], "status": "unreachable", "detail": type(error).__name__})
                continue
            if not isinstance(reported, dict) or not await self.set_device(d["user_id"], d["id"], {"reported": reported, "reported_at": now_iso(), "availability": "online", "availability_at": now_iso()}, expected=d):
                out.append({"device_id": d["id"], "name": d["name"], "platform": d["platform"], "status": "unconfirmed"})
                continue
            drift = {k: {"desired": v, "reported": reported.get(k)} for k, v in d["settings"].items() if k in reported and not matches({k: v}, reported)}
            missing = sorted(set(d["settings"]) - set(reported))
            out.append({"device_id": d["id"], "name": d["name"], "platform": d["platform"], "status": "drift" if drift else "unconfirmed" if missing else "in_sync", "drift": drift, "unreported": missing, "simulated": adapter.simulated})
        return out
