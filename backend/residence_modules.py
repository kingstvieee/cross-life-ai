"""STAAR Hub / Residence modules (B262): the controls painted on the locked residence artwork as working tools.

My Residence / Explore Rooms (the home's rooms), Smart Controls / Control Devices (the devices in each room and their
settings), Security / Security Center (the home's security mode and its log), Automations / Daily Scenes (named sets of
device settings, run on request), the "Your Residence" status panel and the residence Settings.

Everything here is the signed-in account's own residence record on this server. B263: a device can be linked to a
platform (residence_devices.py); its `settings` are the desired state and `reported` is only what that platform reported.
Commands carry receipts, security-sensitive actions need the account's typed approval every time, and recurring scenes run
from residence_scheduler.py. Until a platform is linked and connected, connection is "not_connected" and
applied_to_device is False. Nothing here contacts an alarm company or emergency service.
"""
import os
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from pydantic import BaseModel, Field

from residence_devices import AdapterError, Executor, RequestConflict, build_adapters, claim_approval, live_binding_authorized, matches
from residence_scheduler import classify_results, zone

KINDS = {
    "light": {"on": bool, "brightness": (1, 100)},
    "climate": {"on": bool, "target_c": (10, 32), "mode": ("heat", "cool", "auto", "off")},
    "lock": {"locked": bool},
    "camera": {"recording": bool},
    "sensor": {},
    "speaker": {"on": bool, "volume": (0, 100)},
    "tv": {"on": bool},
    "plug": {"on": bool},
    "blinds": {"open_percent": (0, 100)},
}
DEFAULTS = {"light": {"on": False, "brightness": 80}, "climate": {"on": True, "target_c": 22, "mode": "auto"}, "lock": {"locked": True},
            "camera": {"recording": False}, "sensor": {}, "speaker": {"on": False, "volume": 30}, "tv": {"on": False}, "plug": {"on": False},
            "blinds": {"open_percent": 0}}
ROOM_TYPES = ("living", "kitchen", "bedroom", "bathroom", "office", "dining", "entrance", "garage", "outdoor", "other")
MODES = ("disarmed", "home", "away")
MAX = {"rooms": 60, "devices": 300, "scenes": 60, "events": 500, "actions": 40}
NAME = re.compile(r"^[^\x00-\x1f<>]{1,60}$")
CLOCK = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")


def clean_name(value: Any, error: str) -> str:
    text = " ".join(str(value or "").split())
    if not NAME.match(text):
        raise HTTPException(422, error)
    return text


def check_settings(kind: str, raw: Any) -> Dict[str, Any]:
    """Only the settings a device of this kind has, each inside its range."""
    if not isinstance(raw, dict):
        raise HTTPException(422, "Device settings must be a set of named values.")
    allowed, out = KINDS[kind], {}
    for key, value in raw.items():
        rule = allowed.get(key)
        if rule is None:
            raise HTTPException(422, f"A {kind} has no setting called {key}.")
        if rule is bool:
            if not isinstance(value, bool):
                raise HTTPException(422, f"{key} must be on or off.")
        elif isinstance(rule, tuple) and isinstance(rule[0], str):
            if value not in rule:
                raise HTTPException(422, f"{key} must be one of: {', '.join(rule)}.")
        else:
            if not isinstance(value, int) or isinstance(value, bool) or not rule[0] <= value <= rule[1]:
                raise HTTPException(422, f"{key} must be a whole number from {rule[0]} to {rule[1]}.")
        out[key] = value
    if not out:
        raise HTTPException(422, "Provide at least one supported device setting.")
    return out


def residence_status(devices: List[Dict[str, Any]], security: Dict[str, Any]) -> Dict[str, Any]:
    """The "Your Residence" panel, computed from the account's own records."""
    lights = [d for d in devices if d["kind"] == "light"]
    climates = [d for d in devices if d["kind"] == "climate" and d["settings"].get("on")]
    locks = [d for d in devices if d["kind"] == "lock"]
    media = [d for d in devices if d["kind"] in ("tv", "speaker")]
    mode = security.get("mode", "disarmed")
    alerts = []
    unlocked = [d["name"] for d in locks if not d["settings"].get("locked")]
    if mode != "disarmed" and unlocked:
        alerts.append("Security is " + ("armed (away)" if mode == "away" else "armed (home)") + " but unlocked: " + ", ".join(unlocked))
    if mode == "away" and any(d["settings"].get("on") for d in lights):
        alerts.append("Lights are on while the home is set to away")
    return {
        "lighting": {"on": sum(1 for d in lights if d["settings"].get("on")), "total": len(lights)},
        "climate": {"target_c": sorted({d["settings"]["target_c"] for d in climates}), "zones_on": len(climates)},
        "security": {"mode": mode, "armed": mode != "disarmed", "locks_locked": sum(1 for d in locks if d["settings"].get("locked")), "locks": len(locks)},
        "entertainment": {"on": sum(1 for d in media if d["settings"].get("on")), "total": len(media)},
        "alerts": alerts, "all_optimal": not alerts and bool(devices),
        "state_basis": "desired_records", "physical_security_verified": False,
        "devices": len(devices), "connection": "not_connected",
    }


class RoomIn(BaseModel):
    name: str = Field(max_length=60)
    type: str = "other"
    floor: int = 1


class DeviceIn(BaseModel):
    name: str = Field(max_length=60)
    kind: str
    room_id: str = Field(max_length=64)


class SettingsIn(BaseModel):
    settings: Dict[str, Any]


class ModeIn(BaseModel):
    mode: str
    note: str = Field("", max_length=140)


class ActionIn(BaseModel):
    device_id: str = Field(max_length=64)
    settings: Dict[str, Any]


class SceneIn(BaseModel):
    name: str = Field(max_length=60)
    actions: List[ActionIn] = Field(default_factory=list)
    time: Optional[str] = None
    days: List[str] = Field(default_factory=list)
    security_mode: Optional[str] = None
    allow_in_quiet_hours: bool = False


class LinkIn(BaseModel):
    platform: str = Field(max_length=32)
    external_id: str = Field("", max_length=80)


class ApproveIn(BaseModel):
    phrase: str = Field(max_length=120)


class SimIn(BaseModel):
    online: Optional[bool] = None
    fail_next: Optional[int] = Field(None, ge=0, le=10)
    hang: Optional[bool] = None
    stuck: Optional[bool] = None


class ResidenceSettingsIn(BaseModel):
    time_zone: Optional[str] = Field(None, max_length=64)
    home_name: Optional[str] = Field(None, max_length=60)
    quiet_start: Optional[str] = None
    quiet_end: Optional[str] = None


def build_residence_router(*, db, require_account_user, limiter, transport=None, command_timeout=None):
    adapters = build_adapters(db, transport)
    executor = Executor(db, adapters, command_timeout or float(os.environ.get("RESIDENCE_COMMAND_TIMEOUT", "8")))
    def private_response(response: Response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
    router = APIRouter(prefix="/residence", dependencies=[Depends(private_response)])

    async def account(authorization) -> str:
        return (await require_account_user(authorization))["user_id"]

    async def write(authorization) -> str:
        user_id = await account(authorization); limiter("residence_write:" + user_id, 300, 3600)
        return user_id

    def public(doc: Dict[str, Any]) -> Dict[str, Any]:
        return {k: v for k, v in doc.items() if k not in ("_id", "user_id")}

    def now_iso() -> str:
        return datetime.now(timezone.utc).isoformat()

    async def rooms_of(user_id): return [public(d) for d in await db.residence_rooms.find({"user_id": user_id}, {"_id": 0}).to_list(MAX["rooms"])]
    async def devices_of(user_id): return [public(d) for d in await db.residence_devices.find({"user_id": user_id}, {"_id": 0}).to_list(MAX["devices"])]
    async def scenes_of(user_id): return [public(d) for d in await db.residence_scenes.find({"user_id": user_id}, {"_id": 0}).to_list(MAX["scenes"])]

    async def security_of(user_id) -> Dict[str, Any]:
        doc = await db.residence_security.find_one({"user_id": user_id}, {"_id": 0})
        return public(doc) if doc else {"mode": "disarmed", "changed_at": None}

    async def log(user_id: str, kind: str, text: str):
        await db.residence_events.insert_one({"user_id": user_id, "id": uuid.uuid4().hex, "kind": kind, "text": text[:200], "at": now_iso()})

    async def owned_device(user_id: str, device_id: str) -> Dict[str, Any]:
        doc = await db.residence_devices.find_one({"user_id": user_id, "id": device_id}, {"_id": 0})
        if not doc:
            raise HTTPException(404, "That device is not in your residence.")
        return public(doc)

    def device_view(d: Dict[str, Any], user_id: str) -> Dict[str, Any]:
        adapter = adapters.get(d.get("platform") or "none")
        connected = bool(adapter and adapter.available() and live_binding_authorized({**d, "user_id": user_id}))
        simulated = bool(adapter and adapter.simulated)
        reported = d.get("reported") if connected else None
        # A historical provider reading is not evidence of current physical state.
        fresh = False
        if connected and d.get("availability") == "online" and d.get("reported_at"):
            try:
                age = (datetime.now(timezone.utc) - datetime.fromisoformat(d["reported_at"])).total_seconds()
                fresh = 0 <= age <= 60
            except (TypeError, ValueError):
                pass
        in_sync = bool(fresh and reported and matches(d["settings"], reported))
        return {**d, "platform": d.get("platform") or "none", "desired": d["settings"], "reported": reported,
                "availability": d.get("availability", "unknown") if connected else "not_connected" if d.get("platform") else "not_linked",
                "simulated": simulated, "connection": "connected" if connected else "not_connected",
                "reported_fresh": fresh, "simulated_state_confirmed": bool(simulated and in_sync),
                "applied_to_device": bool(not simulated and in_sync)}

    # ---- Rooms (My Residence, Explore Rooms)
    @router.get("/rooms")
    async def rooms(authorization: str = Header(None)):
        user_id = await account(authorization); devices = await devices_of(user_id)
        return {"rooms": sorted([{**r, "devices": sum(1 for d in devices if d["room_id"] == r["id"])} for r in await rooms_of(user_id)], key=lambda r: (r["floor"], r["name"].casefold()))}

    @router.post("/rooms")
    async def add_room(body: RoomIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        if len(await rooms_of(user_id)) >= MAX["rooms"]:
            raise HTTPException(409, "Your residence already has the most rooms this tool keeps.")
        if body.type not in ROOM_TYPES:
            raise HTTPException(422, "Choose a room type from the list.")
        if not -2 <= body.floor <= 120:
            raise HTTPException(422, "The floor must be between -2 and 120.")
        room = {"user_id": user_id, "id": uuid.uuid4().hex, "name": clean_name(body.name, "Give the room a name (up to 60 characters)."), "type": body.type, "floor": body.floor, "created_at": now_iso()}
        await db.residence_rooms.insert_one(room); await log(user_id, "room", "Added room " + room["name"])
        return public(room)

    @router.delete("/rooms/{room_id}")
    async def remove_room(room_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        if not await db.residence_rooms.find_one({"user_id": user_id, "id": room_id}, {"_id": 0}):
            raise HTTPException(404, "That room is not in your residence.")
        if any(d["room_id"] == room_id for d in await devices_of(user_id)):
            raise HTTPException(409, "Move or remove this room's devices first.")
        await db.residence_rooms.delete_one({"user_id": user_id, "id": room_id})
        return {"removed": room_id}

    # ---- Devices (Smart Controls, Control Devices)
    @router.get("/devices")
    async def devices(authorization: str = Header(None)):
        user_id = await account(authorization)
        return {"devices": [device_view(d, user_id) for d in sorted(await devices_of(user_id), key=lambda d: d["name"].casefold())], "kinds": {k: list(v) for k, v in KINDS.items()}}

    @router.post("/devices")
    async def add_device(body: DeviceIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        if body.kind not in KINDS:
            raise HTTPException(422, "Choose a device type from the list.")
        if not await db.residence_rooms.find_one({"user_id": user_id, "id": body.room_id}, {"_id": 0}):
            raise HTTPException(404, "Add the room first, then its devices.")
        if len(await devices_of(user_id)) >= MAX["devices"]:
            raise HTTPException(409, "Your residence already has the most devices this tool keeps.")
        device = {"user_id": user_id, "id": uuid.uuid4().hex, "name": clean_name(body.name, "Give the device a name (up to 60 characters)."), "kind": body.kind,
                  "room_id": body.room_id, "settings": dict(DEFAULTS[body.kind]), "updated_at": now_iso()}
        await db.residence_devices.insert_one(device); await log(user_id, "device", "Added " + device["name"])
        return device_view(public(device), user_id)

    async def apply(user_id: str, device_id: str, raw: Dict[str, Any], why: str, actor: str = "account", request_id: str = "") -> Dict[str, Any]:
        device = await owned_device(user_id, device_id)
        changes = check_settings(device["kind"], raw)
        try:
            receipt = await executor.execute(user_id, {**device, "user_id": user_id}, changes, actor=actor, request_id=request_id)
        except RequestConflict as error:
            raise HTTPException(409, str(error)) from error
        except PermissionError as error:
            raise HTTPException(403, str(error)) from error
        await log(user_id, "device", f"{why}: {device['name']} " + ", ".join(f"{k} {v}" for k, v in changes.items()) + f" ({receipt['status']})")
        return {**device_view(await owned_device(user_id, device_id), user_id), "receipt": public(receipt)}

    @router.patch("/devices/{device_id}")
    async def set_device(device_id: str, body: SettingsIn, authorization: str = Header(None), idempotency_key: str = Header("", max_length=80)):
        user_id = await write(authorization)
        return await apply(user_id, device_id, body.settings, "Set", request_id=idempotency_key)

    # ---- Platforms, linking, receipts, approvals, reconciliation (B263)
    @router.get("/platforms")
    async def platforms(authorization: str = Header(None)):
        await account(authorization)
        return {"platforms": [a.describe() for a in adapters.values() if a.name != "simulated" or a.available()]}

    @router.patch("/devices/{device_id}/link")
    async def link_device(device_id: str, body: LinkIn, authorization: str = Header(None)):
        user_id = await write(authorization); device = await owned_device(user_id, device_id)
        if body.platform == "none":
            await db.residence_devices.update_one({"user_id": user_id, "id": device_id}, {"$set": {"platform": None, "external_id": None, "binding_version": uuid.uuid4().hex, "reported": None, "reported_at": None, "availability": "not_linked"}})
            return device_view(await owned_device(user_id, device_id), user_id)
        adapter = adapters.get(body.platform)
        if not adapter or (adapter.simulated and not adapter.available()):
            raise HTTPException(422, "Choose a platform from the list.")
        if type(adapter).__name__ == "DeclaredAdapter":
            raise HTTPException(409, adapter.note)
        if device["kind"] not in adapter.kinds:
            raise HTTPException(422, f"{adapter.label} does not control a {device['kind']}.")
        external = body.external_id.strip() or ("sim-" + device_id[:8] if adapter.simulated else "")
        if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,80}", external):
            raise HTTPException(422, "Enter the device's id from the platform.")
        candidate = {**device, "user_id": user_id, "platform": adapter.name, "external_id": external}
        if adapter.available() and not live_binding_authorized(candidate):
            raise HTTPException(403, "This account has no operator-authorized binding to that device.")
        await db.residence_devices.update_one({"user_id": user_id, "id": device_id}, {"$set": {"platform": adapter.name, "external_id": external, "binding_version": uuid.uuid4().hex, "availability": "unknown", "reported": None, "reported_at": None}})
        await log(user_id, "device", f"Linked {device['name']} to {adapter.label}")
        return device_view(await owned_device(user_id, device_id), user_id)

    @router.get("/commands")
    async def commands(authorization: str = Header(None)):
        user_id = await account(authorization)
        rows = [public(c) for c in await db.residence_commands.find({"user_id": user_id}, {"_id": 0}).to_list(MAX["events"])]
        return {"commands": sorted(rows, key=lambda c: c["created_at"], reverse=True)[:100]}

    @router.get("/approvals")
    async def approvals(authorization: str = Header(None)):
        user_id = await account(authorization)
        rows = [public(a) for a in await db.residence_approvals.find({"user_id": user_id, "used": False}, {"_id": 0}).to_list(100)]
        return {"approvals": [a for a in rows if a["expires_at"] > time.time()]}

    @router.post("/approvals/{approval_id}/approve")
    async def approve(approval_id: str, body: ApproveIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        held = await db.residence_approvals.find_one({"user_id": user_id, "id": approval_id}, {"_id": 0})
        try:
            if held and held["action"] == "disarm security":
                pending = await db.residence_commands.find_one({"user_id": user_id, "id": held["receipt_id"]}, {"_id": 0})
                if held["used"] or time.time() > held["expires_at"] or " ".join(body.phrase.split()).casefold() != held["phrase"].casefold():
                    raise PermissionError(f"Type exactly: {held['phrase']}" if not held["used"] and time.time() <= held["expires_at"] else "That approval is no longer valid.")
                if not pending or pending["status"] != "awaiting_approval":
                    raise PermissionError("That command is no longer awaiting approval.")
                await claim_approval(db, user_id, held)
                await set_mode(user_id, "disarmed", "approved")
                await executor.mark(pending, "recorded", "security preference recorded after approval; no physical alarm connected")
                return {**public(pending)}
            return public(await executor.approve(user_id, approval_id, body.phrase))
        except LookupError as error:
            raise HTTPException(404, str(error))
        except PermissionError as error:
            raise HTTPException(403, str(error))

    @router.post("/approvals/{approval_id}/deny")
    async def deny(approval_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        held = await db.residence_approvals.find_one({"user_id": user_id, "id": approval_id}, {"_id": 0})
        if not held:
            raise HTTPException(404, "That approval is not yours or does not exist.")
        try:
            await claim_approval(db, user_id, held, deny=True)
        except PermissionError as error:
            raise HTTPException(403, str(error)) from error
        pending = await db.residence_commands.find_one({"user_id": user_id, "id": held["receipt_id"]}, {"_id": 0})
        if pending and pending["status"] == "awaiting_approval":
            await executor.mark(pending, "denied", "denied by the account")
        return {"denied": approval_id}

    @router.post("/reconcile")
    async def reconcile(authorization: str = Header(None)):
        user_id = await write(authorization)
        return {"devices": await executor.reconcile(user_id, [{**d, "user_id": user_id} for d in await devices_of(user_id)])}

    @router.post("/simulator/{device_id}")
    async def simulator(device_id: str, body: SimIn, authorization: str = Header(None)):
        if not adapters["simulated"].available():
            raise HTTPException(404, "Not found")
        user_id = await write(authorization); device = await owned_device(user_id, device_id)
        if device.get("platform") != "simulated":
            raise HTTPException(409, "This device is not linked to simulated hardware.")
        await adapters["simulated"].state({**device, "user_id": user_id})
        await db.residence_sim.update_one({"user_id": user_id, "device_id": device_id}, {"$set": {k: v for k, v in body.model_dump().items() if v is not None}})
        return {"simulated": True, "device_id": device_id}

    # ---- Access permissions (TTLock fingerprints and NFC cards): listing, and removal with approval
    @router.get("/devices/{device_id}/access")
    async def access(device_id: str, authorization: str = Header(None)):
        user_id = await account(authorization); device = await owned_device(user_id, device_id)
        adapter = adapters.get(device.get("platform") or "none")
        if device["kind"] != "lock" or not adapter or not hasattr(adapter, "credentials") or not adapter.available():
            raise HTTPException(409, "Fingerprints and NFC cards are read from a lock linked to a connected TTLock account.")
        if not live_binding_authorized({**device, "user_id": user_id}):
            raise HTTPException(403, "This account has no operator-authorized binding to that device.")
        try:
            return {"credentials": await adapter.credentials({**device, "user_id": user_id}),
                    "enrolment": "Fingerprints and cards are enrolled or removed at the lock with the TTLock app; this tool lists them only."}
        except AdapterError as error:
            raise HTTPException(502, str(error))

    @router.delete("/devices/{device_id}")
    async def remove_device(device_id: str, authorization: str = Header(None)):
        user_id = await write(authorization); device = await owned_device(user_id, device_id)
        await db.residence_devices.delete_one({"user_id": user_id, "id": device_id}); await log(user_id, "device", "Removed " + device["name"])
        return {"removed": device_id}

    # ---- Security (Security Center)
    @router.get("/security")
    async def security(authorization: str = Header(None)):
        user_id = await account(authorization)
        events = sorted([public(e) for e in await db.residence_events.find({"user_id": user_id}, {"_id": 0}).to_list(MAX["events"])], key=lambda e: e["at"], reverse=True)
        locks = [device_view(d, user_id) for d in await devices_of(user_id) if d["kind"] in ("lock", "camera", "sensor")]
        return {**await security_of(user_id), "modes": list(MODES), "devices": locks, "events": events[:50], "emergency_services_contacted": False}

    async def request_disarm(user_id: str, actor: str) -> Dict[str, Any]:
        """Turning armed security off needs the account's typed approval, like an unlock."""
        receipt = {"user_id": user_id, "id": uuid.uuid4().hex, "request_id": None, "device_id": "security", "device_name": "Security", "platform": "none", "simulated": False,
                   "change": {"mode": "disarmed"}, "actor": actor, "attempts": 0, "sensitive": "disarm security", "status": "proposed", "events": [], "created_at": now_iso()}
        await db.residence_commands.insert_one(dict(receipt))
        await db.residence_approvals.insert_one({"user_id": user_id, "id": uuid.uuid4().hex[:24], "receipt_id": receipt["id"], "action": "disarm security", "phrase": "Disarm security",
                                                 "expires_at": time.time() + 120, "used": False, "created_at": now_iso()})
        await executor.mark(receipt, "awaiting_approval", 'type "Disarm security" to approve')
        return receipt

    async def set_mode(user_id: str, mode: str, note: str = ""):
        if mode not in MODES:
            raise HTTPException(422, "Choose disarmed, home or away.")
        await db.residence_security.update_one({"user_id": user_id}, {"$set": {"user_id": user_id, "mode": mode, "changed_at": now_iso()}}, upsert=True)
        await log(user_id, "security", "Security set to " + mode + (" — " + note.strip() if note.strip() else ""))

    @router.post("/security/mode")
    async def change_mode(body: ModeIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        if body.mode not in MODES:
            raise HTTPException(422, "Choose disarmed, home or away.")
        if body.mode == "disarmed" and (await security_of(user_id))["mode"] != "disarmed":
            return {**await security_of(user_id), "receipt": public(await request_disarm(user_id, "account"))}
        await set_mode(user_id, body.mode, body.note)
        return await security_of(user_id)

    # ---- Scenes (Automations, Daily Scenes)
    async def scene_fields(user_id: str, body: SceneIn) -> Dict[str, Any]:
        if len(body.actions) > MAX["actions"]:
            raise HTTPException(422, f"A scene can hold up to {MAX['actions']} device settings.")
        owned = {d["id"]: d for d in await devices_of(user_id)}
        actions = []
        for a in body.actions:
            if a.device_id not in owned:
                raise HTTPException(404, "A scene can only use devices in your residence.")
            actions.append({"device_id": a.device_id, "settings": check_settings(owned[a.device_id]["kind"], a.settings)})
        if body.time is not None and not CLOCK.match(body.time):
            raise HTTPException(422, "Use a time like 07:30.")
        if any(d not in DAYS for d in body.days):
            raise HTTPException(422, "Days are mon to sun.")
        if body.security_mode is not None and body.security_mode not in MODES:
            raise HTTPException(422, "Choose disarmed, home or away.")
        if not actions and body.security_mode is None:
            raise HTTPException(422, "Add at least one device setting or a security mode.")
        return {"name": clean_name(body.name, "Give the scene a name (up to 60 characters)."), "actions": actions, "time": body.time,
                "days": [d for d in DAYS if d in body.days], "security_mode": body.security_mode, "allow_in_quiet_hours": bool(body.allow_in_quiet_hours)}

    @router.get("/scenes")
    async def scenes(authorization: str = Header(None)):
        user_id = await account(authorization)
        runs = [public(r) for r in await db.residence_scene_runs.find({"user_id": user_id}, {"_id": 0}).to_list(500)]
        return {"scenes": sorted(await scenes_of(user_id), key=lambda s: (s.get("time") or "99:99", s["name"].casefold())),
                "runs": sorted(runs, key=lambda r: r["local_time"], reverse=True)[:30],
                "scheduled_runs": "A scene with a time runs on its days in your time zone when the server's scheduler is on; quiet hours skip it unless you allow them. Unlocking or disarming is never done by the schedule: it waits for your approval."}

    @router.post("/scenes")
    async def add_scene(body: SceneIn, authorization: str = Header(None)):
        user_id = await write(authorization)
        if len(await scenes_of(user_id)) >= MAX["scenes"]:
            raise HTTPException(409, "Your residence already has the most scenes this tool keeps.")
        scene = {"user_id": user_id, "id": uuid.uuid4().hex, **await scene_fields(user_id, body), "created_at": now_iso(), "last_run": None}
        await db.residence_scenes.insert_one(scene)
        return public(scene)

    @router.post("/scenes/{scene_id}/run")
    async def run_scene(scene_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        scene = await db.residence_scenes.find_one({"user_id": user_id, "id": scene_id}, {"_id": 0})
        if not scene:
            raise HTTPException(404, "That scene is not in your residence.")
        results = await run_scene_actions(user_id, scene, "account")
        ran = now_iso()
        status = classify_results(results)
        fields = {"last_attempt": ran, "last_run_status": status}
        if status in ("ran", "ran_simulated", "recorded_only", "partially_confirmed"):
            fields["last_run"] = ran
        await db.residence_scenes.update_one({"user_id": user_id, "id": scene_id}, {"$set": fields})
        return {"scene": scene["name"], "ran_at": ran, "results": results, "status": status,
                "applied_to_devices": bool(results) and all(r.get("ok") and r.get("status") == "confirmed" and not r.get("simulated") for r in results),
                "connection": "per device: see each receipt"}

    async def run_scene_actions(user_id: str, scene: Dict[str, Any], actor: str) -> List[Dict[str, Any]]:
        results = []
        for a in scene["actions"]:
            try:
                out = await apply(user_id, a["device_id"], a["settings"], "Scene " + scene["name"], actor=actor)
                results.append({"device_id": a["device_id"], "ok": True, "device": out, "status": out["receipt"]["status"], "id": out["receipt"]["id"], "simulated": out["receipt"]["simulated"]})
            except HTTPException as error:  # a device removed since the scene was saved
                results.append({"device_id": a["device_id"], "ok": False, "error": error.detail, "status": "failed"})
        if scene.get("security_mode"):
            if scene["security_mode"] == "disarmed" and (await security_of(user_id))["mode"] != "disarmed":
                held = await request_disarm(user_id, actor)
                results.append({"device_id": "security", "ok": True, "status": held["status"], "id": held["id"]})
            else:
                await set_mode(user_id, scene["security_mode"], "scene " + scene["name"])
                results.append({"device_id": "security", "ok": True, "status": "recorded", "simulated": False})
        return results
    router.run_scene = run_scene_actions

    @router.delete("/scenes/{scene_id}")
    async def remove_scene(scene_id: str, authorization: str = Header(None)):
        user_id = await write(authorization)
        if not await db.residence_scenes.find_one({"user_id": user_id, "id": scene_id}, {"_id": 0}):
            raise HTTPException(404, "That scene is not in your residence.")
        await db.residence_scenes.delete_one({"user_id": user_id, "id": scene_id})
        return {"removed": scene_id}

    # ---- Status panel and settings
    @router.get("/status")
    async def status(authorization: str = Header(None)):
        user_id = await account(authorization)
        settings = await db.residence_settings.find_one({"user_id": user_id}, {"_id": 0}) or {}
        return {**residence_status(await devices_of(user_id), await security_of(user_id)), "home_name": settings.get("home_name") or "My Residence", "rooms": len(await rooms_of(user_id))}

    @router.get("/settings")
    async def get_settings(authorization: str = Header(None)):
        user_id = await account(authorization)
        doc = await db.residence_settings.find_one({"user_id": user_id}, {"_id": 0}) or {}
        return {"home_name": doc.get("home_name") or "My Residence", "quiet_start": doc.get("quiet_start"), "quiet_end": doc.get("quiet_end"), "temperature_unit": "C",
                "time_zone": doc.get("time_zone") or "America/Toronto", "connection": "per device"}

    @router.patch("/settings")
    async def set_settings(body: ResidenceSettingsIn, authorization: str = Header(None)):
        user_id = await write(authorization); changes = {}
        if body.home_name is not None: changes["home_name"] = clean_name(body.home_name, "Give the home a name (up to 60 characters).")
        if body.time_zone is not None:
            if zone(body.time_zone).key != body.time_zone: raise HTTPException(422, "Use a time zone like America/Toronto.")
            changes["time_zone"] = body.time_zone
        for key in ("quiet_start", "quiet_end"):
            value = getattr(body, key)
            if value is not None:
                if value and not CLOCK.match(value): raise HTTPException(422, "Use a time like 22:00.")
                changes[key] = value or None
        await db.residence_settings.update_one({"user_id": user_id}, {"$set": {"user_id": user_id, **changes}}, upsert=True)
        return await get_settings(authorization)

    return router
