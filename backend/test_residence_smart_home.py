"""B263 residence smart-home core. Every test here uses SIMULATED hardware or a mock HTTP transport: no real device,
lock, light or TV is contacted. Vendor request tests check the request each adapter would send, not a live account."""
import asyncio
import json
import os
import time
from datetime import datetime, timezone
from types import SimpleNamespace
from urllib.parse import parse_qs
from zoneinfo import ZoneInfo

import httpx
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from residence_devices import TuyaAdapter, sensitive_reason
from residence_modules import build_residence_router
from residence_scheduler import in_quiet_hours, occurrences, run_due
from test_residence_modules import NAMES
from residence_test_store import Collection

A, B = {"Authorization": "Bearer alice"}, {"Authorization": "Bearer bob"}


class Calls:
    def __init__(self, reply=None):
        self.requests, self.reply = [], reply or (lambda r: httpx.Response(200, json={"success": True, "result": True}))

    def __call__(self, request):
        self.requests.append(request)
        return self.reply(request)


def make(monkeypatch, simulation=True, reply=None, timeout=0.3):
    for k in ("RESIDENCE_LIVE_DEVICES", "TUYA_CLIENT_ID", "TUYA_CLIENT_SECRET", "TUYA_ENDPOINT", "TTLOCK_CLIENT_ID", "TTLOCK_ACCESS_TOKEN", "SMARTTHINGS_TOKEN", "RESIDENCE_LIVE_DEVICE_BINDINGS"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("RESIDENCE_SIMULATION", "1" if simulation else "0")
    db = SimpleNamespace(**{n: Collection() for n in NAMES})
    calls = Calls(reply)
    async def account(auth):
        if auth not in ("Bearer alice", "Bearer bob"): raise HTTPException(401, "missing_bearer")
        return {"user_id": auth.split()[1]}
    router = build_residence_router(db=db, require_account_user=account, limiter=lambda *a: None, transport=httpx.MockTransport(calls), command_timeout=timeout)
    app = FastAPI(); app.include_router(router, prefix="/api")
    return TestClient(app), db, calls, router


def device(client, kind, name, headers=A, link="simulated"):
    room = client.post("/api/residence/rooms", json={"name": "Hall " + name, "type": "living", "floor": 1}, headers=headers).json()
    d = client.post("/api/residence/devices", json={"name": name, "kind": kind, "room_id": room["id"]}, headers=headers).json()
    if link:
        r = client.patch(f"/api/residence/devices/{d['id']}/link", json={"platform": link, "external_id": "" if link == "simulated" else "dev-1"}, headers=headers); assert r.status_code == 200, r.text
    return d


def test_platforms_are_honest_and_simulated_hardware_exists_only_in_development(monkeypatch):
    client, *_ = make(monkeypatch, simulation=False)
    names = {p["platform"]: p for p in client.get("/api/residence/platforms", headers=A).json()["platforms"]}
    assert "simulated" not in names and {"ttlock", "tuya", "smartthings", "google_home", "home_assistant"} <= set(names)
    assert not any(p["available"] for p in names.values())
    assert "native Home APIs" in names["google_home"]["note"] and "on the phone" in names["home_assistant"]["note"]
    d = device(client, "light", "Lamp", link=None)
    assert client.patch(f"/api/residence/devices/{d['id']}/link", json={"platform": "simulated"}, headers=A).status_code == 422
    assert client.patch(f"/api/residence/devices/{d['id']}/link", json={"platform": "google_home"}, headers=A).status_code == 409
    assert client.patch(f"/api/residence/devices/{d['id']}/link", json={"platform": "ttlock", "external_id": "123"}, headers=A).status_code == 422  # TTLock has no lights


def test_desired_and_reported_state_are_separate_and_a_confirmed_receipt_needs_the_report(monkeypatch):
    client, db, calls, _ = make(monkeypatch)
    lamp = device(client, "light", "Lamp")
    r = client.patch(f"/api/residence/devices/{lamp['id']}", json={"settings": {"on": True, "brightness": 40}}, headers=A).json()
    assert r["desired"] == {"on": True, "brightness": 40} and r["reported"] == {"on": True, "brightness": 40} and r["simulated"] is True
    assert [e["status"] for e in r["receipt"]["events"]] == ["requested", "acknowledged", "confirmed"] and r["applied_to_device"] is False and r["simulated_state_confirmed"] is True
    # a device that acknowledges but does not change is never reported as done
    client.post(f"/api/residence/simulator/{lamp['id']}", json={"stuck": True}, headers=A)
    r = client.patch(f"/api/residence/devices/{lamp['id']}", json={"settings": {"brightness": 90}}, headers=A).json()
    assert r["receipt"]["status"] == "unconfirmed" and r["desired"]["brightness"] == 90 and r["reported"]["brightness"] == 40 and r["applied_to_device"] is False
    drift = client.post("/api/residence/reconcile", headers=A).json()["devices"][0]
    assert drift["status"] == "drift" and drift["drift"] == {"brightness": {"desired": 90, "reported": 40}}
    assert calls.requests == []  # simulated hardware never touches the network


def test_transient_failures_retry_timeouts_and_offline_devices_recover(monkeypatch):
    client, db, _, _ = make(monkeypatch)
    plug = device(client, "plug", "Kettle")
    client.post(f"/api/residence/simulator/{plug['id']}", json={"fail_next": 1}, headers=A)
    r = client.patch(f"/api/residence/devices/{plug['id']}", json={"settings": {"on": True}}, headers=A).json()["receipt"]
    assert r["status"] == "confirmed" and r["attempts"] == 2 and [e["status"] for e in r["events"]][:2] == ["requested", "failed"]
    client.post(f"/api/residence/simulator/{plug['id']}", json={"online": False}, headers=A)
    r = client.patch(f"/api/residence/devices/{plug['id']}", json={"settings": {"on": False}}, headers=A).json()
    assert r["receipt"]["status"] == "failed" and r["availability"] == "unreachable"
    client.post(f"/api/residence/simulator/{plug['id']}", json={"online": True}, headers=A)
    assert client.post("/api/residence/reconcile", headers=A).json()["devices"][0]["status"] == "drift"  # back online: desired off, still on
    assert client.get("/api/residence/devices", headers=A).json()["devices"][0]["availability"] == "online"
    client.post(f"/api/residence/simulator/{plug['id']}", json={"hang": True}, headers=A)
    started = time.time(); r = client.patch(f"/api/residence/devices/{plug['id']}", json={"settings": {"on": False}}, headers=A).json()["receipt"]
    assert r["status"] == "timed_out" and r["attempts"] == 2 and time.time() - started < 5


def test_unlocking_and_disarming_need_typed_approval_every_time(monkeypatch):
    client, db, _, _ = make(monkeypatch)
    door = device(client, "lock", "Front door")
    assert sensitive_reason("lock", {"locked": True}, {"locked": False}) == "unlock" and sensitive_reason("lock", {"locked": False}, {"locked": True}) is None
    r = client.patch(f"/api/residence/devices/{door['id']}", json={"settings": {"locked": False}}, headers=A).json()
    assert r["receipt"]["status"] == "awaiting_approval" and r["desired"]["locked"] is True  # nothing changed yet
    approval = client.get("/api/residence/approvals", headers=A).json()["approvals"][0]
    assert approval["phrase"] == "Unlock Front door" and client.get("/api/residence/approvals", headers=B).json()["approvals"] == []
    assert client.post(f"/api/residence/approvals/{approval['id']}/approve", json={"phrase": "yes"}, headers=A).status_code == 403
    assert client.post(f"/api/residence/approvals/{approval['id']}/approve", json={"phrase": "Unlock Front door"}, headers=B).status_code == 404
    done = client.post(f"/api/residence/approvals/{approval['id']}/approve", json={"phrase": "unlock front door"}, headers=A).json()
    assert done["status"] == "confirmed" and [e["status"] for e in done["events"]][:3] == ["awaiting_approval", "approved", "requested"]
    assert client.post(f"/api/residence/approvals/{approval['id']}/approve", json={"phrase": "Unlock Front door"}, headers=A).status_code == 403  # single use
    # an expired approval cannot be used
    client.patch(f"/api/residence/devices/{door['id']}", json={"settings": {"locked": True}}, headers=A)
    client.patch(f"/api/residence/devices/{door['id']}", json={"settings": {"locked": False}}, headers=A)
    late = client.get("/api/residence/approvals", headers=A).json()["approvals"][0]
    db.residence_approvals.docs[-1]["expires_at"] = time.time() - 1
    assert client.post(f"/api/residence/approvals/{late['id']}/approve", json={"phrase": "Unlock Front door"}, headers=A).status_code == 403
    # security: arming is immediate, disarming waits for approval
    assert client.post("/api/residence/security/mode", json={"mode": "away"}, headers=A).json()["mode"] == "away"
    held = client.post("/api/residence/security/mode", json={"mode": "disarmed"}, headers=A).json()
    assert held["mode"] == "away" and held["receipt"]["status"] == "awaiting_approval"
    pending = [a for a in client.get("/api/residence/approvals", headers=A).json()["approvals"] if a["action"] == "disarm security"][0]
    assert client.post(f"/api/residence/approvals/{pending['id']}/approve", json={"phrase": "Disarm security"}, headers=A).json()["status"] == "recorded"
    assert client.get("/api/residence/security", headers=A).json()["mode"] == "disarmed"


def test_a_repeated_request_is_executed_once(monkeypatch):
    client, db, _, _ = make(monkeypatch)
    lamp = device(client, "light", "Lamp")
    first = client.patch(f"/api/residence/devices/{lamp['id']}", json={"settings": {"on": True}}, headers={**A, "Idempotency-Key": "tap-1"}).json()["receipt"]
    again = client.patch(f"/api/residence/devices/{lamp['id']}", json={"settings": {"on": True}}, headers={**A, "Idempotency-Key": "tap-1"}).json()["receipt"]
    assert again["id"] == first["id"] and again["duplicate"] is True and len(db.residence_commands.docs) == 1


def test_real_platforms_are_never_called_unless_connected_and_live_devices_are_allowed(monkeypatch):
    client, db, calls, _ = make(monkeypatch, simulation=False)
    lamp = device(client, "light", "Lamp", link="tuya")
    monkeypatch.setenv("TUYA_CLIENT_ID", "id"); monkeypatch.setenv("TUYA_CLIENT_SECRET", "secret"); monkeypatch.setenv("TUYA_ENDPOINT", "https://openapi.tuyaus.com")
    r = client.patch(f"/api/residence/devices/{lamp['id']}", json={"settings": {"on": True}}, headers=A).json()  # configured but RESIDENCE_LIVE_DEVICES is not 1
    assert r["receipt"]["status"] == "not_sent" and calls.requests == [] and r["connection"] == "not_connected"


def test_tuya_request_format_and_signature(monkeypatch):
    def reply(request):
        if request.url.path == "/v1.0/token":
            return httpx.Response(200, json={"success": True, "result": {"access_token": "tok", "expire_time": 7200}})
        if request.url.path.endswith("/status"):
            return httpx.Response(200, json={"success": True, "result": [{"code": "switch_led", "value": True}, {"code": "bright_value_v2", "value": 1000}]})
        return httpx.Response(200, json={"success": True, "result": True})
    client, db, calls, _ = make(monkeypatch, simulation=False, reply=reply)
    lamp = device(client, "light", "Lamp", link=None)
    client.patch(f"/api/residence/devices/{lamp['id']}/link", json={"platform": "tuya", "external_id": "bf12ab"}, headers=A)
    for k, v in {"TUYA_CLIENT_ID": "cid", "TUYA_CLIENT_SECRET": "sec", "TUYA_ENDPOINT": "https://openapi.tuyaus.com", "RESIDENCE_LIVE_DEVICES": "1"}.items(): monkeypatch.setenv(k, v)
    monkeypatch.setenv("RESIDENCE_LIVE_DEVICE_BINDINGS", json.dumps([{"user_id":"alice", "platform":"tuya", "external_id":"bf12ab", "kind":"light"}]))
    r = client.patch(f"/api/residence/devices/{lamp['id']}", json={"settings": {"on": True, "brightness": 100}}, headers=A).json()
    assert r["receipt"]["status"] == "confirmed" and r["receipt"]["simulated"] is False
    token, command = calls.requests[0], calls.requests[1]
    assert token.url.path == "/v1.0/token" and "access_token" not in token.headers
    body = command.content.decode()
    assert command.url.path == "/v1.0/devices/bf12ab/commands" and json.loads(body) == {"commands": [{"code": "switch_led", "value": True}, {"code": "bright_value_v2", "value": 1000}]}
    h = command.headers
    assert h["sign"] == TuyaAdapter.sign("cid", "sec", "POST", "/v1.0/devices/bf12ab/commands", body, h["t"], h["nonce"], "tok") and h["access_token"] == "tok" and h["sign_method"] == "HMAC-SHA256"


def test_ttlock_unlock_is_sent_only_after_approval_and_smartthings_tv_format(monkeypatch):
    def reply(request):
        if "ttlock" in request.url.host:
            return httpx.Response(200, json={"errcode": 0, "state": 1} if request.url.path.endswith("queryOpenState") else {"errcode": 0})
        if request.method == "GET":
            return httpx.Response(200, json={"components": {"main": {"switch": {"switch": {"value": "on"}}}}})
        return httpx.Response(200, json=[{"status": "ACCEPTED"}])
    client, db, calls, _ = make(monkeypatch, simulation=False, reply=reply)
    door = device(client, "lock", "Front door", link=None); tv = device(client, "tv", "Living TV", link=None)
    client.patch(f"/api/residence/devices/{door['id']}/link", json={"platform": "ttlock", "external_id": "77001"}, headers=A)
    client.patch(f"/api/residence/devices/{tv['id']}/link", json={"platform": "smartthings", "external_id": "tv-uuid-1"}, headers=A)
    for k, v in {"TTLOCK_CLIENT_ID": "tc", "TTLOCK_ACCESS_TOKEN": "tt", "SMARTTHINGS_TOKEN": "st", "RESIDENCE_LIVE_DEVICES": "1"}.items(): monkeypatch.setenv(k, v)
    monkeypatch.setenv("RESIDENCE_LIVE_DEVICE_BINDINGS", json.dumps([{"user_id":"alice", "platform":"ttlock", "external_id":"77001", "kind":"lock"}, {"user_id":"alice", "platform":"smartthings", "external_id":"tv-uuid-1", "kind":"tv"}]))
    held = client.patch(f"/api/residence/devices/{door['id']}", json={"settings": {"locked": False}}, headers=A).json()["receipt"]
    assert held["status"] == "awaiting_approval" and calls.requests == []  # nothing sent before approval
    approval = client.get("/api/residence/approvals", headers=A).json()["approvals"][0]
    assert client.post(f"/api/residence/approvals/{approval['id']}/approve", json={"phrase": "Unlock Front door"}, headers=A).json()["status"] == "confirmed"
    unlock = calls.requests[0]; form = parse_qs(unlock.content.decode())
    assert unlock.url.path == "/v3/lock/unlock" and form["lockId"] == ["77001"] and form["clientId"] == ["tc"] and form["accessToken"] == ["tt"]
    n = len(calls.requests)
    assert client.patch(f"/api/residence/devices/{tv['id']}", json={"settings": {"on": True}}, headers=A).json()["receipt"]["status"] == "confirmed"
    cmd = calls.requests[n]
    assert cmd.url.path == "/v1/devices/tv-uuid-1/commands" and cmd.headers["authorization"] == "Bearer st"
    assert json.loads(cmd.content) == {"commands": [{"component": "main", "capability": "switch", "command": "on"}]}


def test_scheduler_time_zones_quiet_hours_and_no_double_runs(monkeypatch):
    toronto, tokyo = ZoneInfo("America/Toronto"), ZoneInfo("Asia/Tokyo")
    scene = {"time": "07:30", "days": ["mon"]}
    since, until = datetime(2026, 12, 6, 12, tzinfo=timezone.utc), datetime(2026, 12, 8, 0, tzinfo=timezone.utc)
    assert [o.isoformat() for o in occurrences(scene, toronto, since, until)] == ["2026-12-07T07:30:00-05:00"]
    assert [o.isoformat() for o in occurrences(scene, tokyo, since, until)] == ["2026-12-07T07:30:00+09:00"]
    # the spring-forward day: 02:30 does not exist in Toronto; it still occurs once
    dst = occurrences({"time": "02:30", "days": []}, toronto, datetime(2027, 3, 14, 0, tzinfo=timezone.utc), datetime(2027, 3, 15, 0, tzinfo=timezone.utc))
    assert len(dst) == 1
    assert in_quiet_hours(datetime(2026, 12, 7, 23, 0), "22:00", "07:00") and not in_quiet_hours(datetime(2026, 12, 7, 7, 0), "22:00", "07:00")

    client, db, _, router = make(monkeypatch)
    lamp = device(client, "light", "Lamp"); door = device(client, "lock", "Front door")
    client.patch("/api/residence/settings", json={"time_zone": "America/Toronto", "quiet_start": "22:00", "quiet_end": "07:00"}, headers=A)
    assert client.patch("/api/residence/settings", json={"time_zone": "Mars/Base"}, headers=A).status_code == 422
    morning = client.post("/api/residence/scenes", json={"name": "Morning", "time": "07:30", "actions": [{"device_id": lamp["id"], "settings": {"on": True}}]}, headers=A).json()
    late = client.post("/api/residence/scenes", json={"name": "Late lamp", "time": "23:00", "actions": [{"device_id": lamp["id"], "settings": {"on": False}}]}, headers=A).json()
    leave = client.post("/api/residence/scenes", json={"name": "Let the cleaner in", "time": "07:45", "actions": [{"device_id": door["id"], "settings": {"locked": False}}]}, headers=A).json()
    loop = asyncio.new_event_loop()
    tick = lambda when: loop.run_until_complete(run_due(db, router.run_scene, when))
    db.residence_scheduler_state.docs.append({"id": "residence", "last_tick": "2026-12-07T12:29:00+00:00"})
    first = tick(datetime(2026, 12, 7, 12, 31, tzinfo=timezone.utc))  # 07:31 in Toronto
    assert [(r["scene"], r["status"]) for r in first] == [("Morning", "ran_simulated")]
    db.residence_scheduler_state.docs[0]["last_tick"] = "2026-12-07T12:29:00+00:00"  # a restart replays the same window
    assert tick(datetime(2026, 12, 7, 12, 31, tzinfo=timezone.utc)) == []          # never twice
    assert [(r["scene"], r["status"]) for r in tick(datetime(2026, 12, 7, 12, 46, tzinfo=timezone.utc))] == [("Let the cleaner in", "needs_approval")]
    assert client.get("/api/residence/devices", headers=A).json()["devices"][0]["desired"]["locked"] is True  # the schedule never unlocks
    assert [(r["scene"], r["status"]) for r in tick(datetime(2026, 12, 8, 4, 1, tzinfo=timezone.utc))] == [("Late lamp", "skipped_quiet_hours")]
    client.delete(f"/api/residence/scenes/{late['id']}", headers=A)
    client.post("/api/residence/scenes", json={"name": "Late lamp", "time": "23:00", "allow_in_quiet_hours": True, "actions": [{"device_id": lamp["id"], "settings": {"on": False}}]}, headers=A)
    db.residence_scheduler_state.docs[0]["last_tick"] = "2026-12-09T03:59:00+00:00"
    assert [(r["scene"], r["status"]) for r in tick(datetime(2026, 12, 9, 4, 1, tzinfo=timezone.utc))] == [("Late lamp", "ran_simulated")]
    # after a long outage, an old occurrence is recorded as missed rather than run hours late
    db.residence_scheduler_state.docs[0]["last_tick"] = "2026-12-09T12:00:00+00:00"
    assert ("Morning", "missed") in [(r["scene"], r["status"]) for r in tick(datetime(2026, 12, 9, 16, 0, tzinfo=timezone.utc))]
    runs = client.get("/api/residence/scenes", headers=A).json()["runs"]
    assert {r["status"] for r in runs} >= {"ran_simulated", "needs_approval", "skipped_quiet_hours", "missed"} and client.get("/api/residence/scenes", headers=B).json()["runs"] == []
    loop.close()
