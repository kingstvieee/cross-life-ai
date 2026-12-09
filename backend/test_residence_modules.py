"""B262 STAAR Hub / Residence tools: rooms, devices, security, scenes, status and settings, per signed-in account."""
from types import SimpleNamespace

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from residence_modules import build_residence_router, check_settings, residence_status
from residence_test_store import Collection

NAMES = ("residence_rooms", "residence_devices", "residence_scenes", "residence_security", "residence_events", "residence_settings",
         "residence_commands", "residence_approvals", "residence_sim", "residence_scene_runs", "residence_scheduler_state")
A, B = {"Authorization": "Bearer alice"}, {"Authorization": "Bearer bob"}


def make():
    db = SimpleNamespace(**{n: Collection() for n in NAMES})
    async def account(auth):
        if auth not in ("Bearer alice", "Bearer bob"): raise HTTPException(401, "missing_bearer")
        return {"user_id": auth.split()[1]}
    app = FastAPI(); app.include_router(build_residence_router(db=db, require_account_user=account, limiter=lambda *a: None), prefix="/api")
    return TestClient(app), db


def room(client, name="Living room", kind="living", headers=A):
    r = client.post("/api/residence/rooms", json={"name": name, "type": kind, "floor": 1}, headers=headers); assert r.status_code == 200, r.text
    return r.json()


def device(client, room_id, name, kind, headers=A):
    r = client.post("/api/residence/devices", json={"name": name, "kind": kind, "room_id": room_id}, headers=headers); assert r.status_code == 200, r.text
    return r.json()


def test_signed_out_is_refused_everywhere_and_responses_are_private():
    client, _ = make()
    for path in ("rooms", "devices", "security", "scenes", "status", "settings"):
        assert client.get("/api/residence/" + path).status_code == 401, path
    r = client.get("/api/residence/status", headers=A)
    assert r.headers["cache-control"] == "no-store" and r.headers["referrer-policy"] == "no-referrer"


def test_rooms_and_devices_are_the_accounts_own_and_say_they_are_not_connected():
    client, db = make()
    living = room(client)
    lamp = device(client, living["id"], "Floor lamp", "light")
    assert lamp["settings"] == {"on": False, "brightness": 80} and lamp["connection"] == "not_connected" and lamp["applied_to_device"] is False
    assert client.get("/api/residence/rooms", headers=A).json()["rooms"][0]["devices"] == 1
    # another account sees nothing and cannot touch alice's records
    assert client.get("/api/residence/rooms", headers=B).json()["rooms"] == []
    assert client.get("/api/residence/devices", headers=B).json()["devices"] == []
    assert client.patch(f"/api/residence/devices/{lamp['id']}", json={"settings": {"on": True}}, headers=B).status_code == 404
    assert client.post("/api/residence/devices", json={"name": "Spy", "kind": "camera", "room_id": living["id"]}, headers=B).status_code == 404
    assert client.delete(f"/api/residence/rooms/{living['id']}", headers=B).status_code == 404
    # a room with devices is kept until its devices are moved or removed
    assert client.delete(f"/api/residence/rooms/{living['id']}", headers=A).status_code == 409
    assert all(d["user_id"] == "alice" for d in db.residence_devices.docs)


def test_device_settings_are_checked_by_kind_and_range():
    client, _ = make()
    r = room(client); heat = device(client, r["id"], "Hall thermostat", "climate")
    ok = client.patch(f"/api/residence/devices/{heat['id']}", json={"settings": {"target_c": 21, "mode": "heat"}}, headers=A)
    assert ok.status_code == 200 and ok.json()["settings"] == {"on": True, "target_c": 21, "mode": "heat"}
    for bad in ({"target_c": 40}, {"target_c": "warm"}, {"mode": "turbo"}, {"brightness": 50}, {"on": "yes"}):
        assert client.patch(f"/api/residence/devices/{heat['id']}", json={"settings": bad}, headers=A).status_code == 422, bad
    assert client.post("/api/residence/devices", json={"name": "Thing", "kind": "toaster", "room_id": r["id"]}, headers=A).status_code == 422
    assert client.post("/api/residence/rooms", json={"name": "<script>", "type": "living", "floor": 1}, headers=A).status_code == 422
    assert check_settings("light", {"on": True, "brightness": 1}) == {"on": True, "brightness": 1}


def test_security_mode_is_logged_and_never_calls_anyone():
    client, _ = make()
    r = client.post("/api/residence/security/mode", json={"mode": "away", "note": "weekend trip"}, headers=A)
    assert r.status_code == 200 and r.json()["mode"] == "away"
    s = client.get("/api/residence/security", headers=A).json()
    assert s["mode"] == "away" and s["emergency_services_contacted"] is False and s["events"][0]["text"] == "Security set to away — weekend trip"
    assert client.post("/api/residence/security/mode", json={"mode": "panic"}, headers=A).status_code == 422
    assert client.get("/api/residence/security", headers=B).json()["mode"] == "disarmed"


def test_scene_runs_every_setting_and_the_security_mode_and_reports_honestly():
    client, _ = make()
    r = room(client, "Bedroom", "bedroom"); lamp = device(client, r["id"], "Bedside lamp", "light"); door = device(client, r["id"], "Front door", "lock")
    created = client.post("/api/residence/scenes", json={"name": "Good night", "time": "22:30", "days": ["sun", "mon"],
                          "actions": [{"device_id": lamp["id"], "settings": {"on": False}}, {"device_id": door["id"], "settings": {"locked": True}}], "security_mode": "home"}, headers=A)
    assert created.status_code == 200 and created.json()["days"] == ["mon", "sun"]
    run = client.post(f"/api/residence/scenes/{created.json()['id']}/run", headers=A).json()
    # no platform linked: each action is recorded as the desired state, never claimed as applied
    assert [x["ok"] for x in run["results"]] == [True, True, True] and [x["status"] for x in run["results"][:2]] == ["recorded", "recorded"] and run["applied_to_devices"] is False
    assert client.get("/api/residence/security", headers=A).json()["mode"] == "home"
    # a scene cannot reach another account's devices, and bad times are refused
    assert client.post("/api/residence/scenes", json={"name": "Theirs", "actions": [{"device_id": lamp["id"], "settings": {"on": True}}]}, headers=B).status_code == 404
    assert client.post("/api/residence/scenes", json={"name": "Late", "time": "25:00", "security_mode": "away"}, headers=A).status_code == 422
    assert client.post("/api/residence/scenes", json={"name": "Empty"}, headers=A).status_code == 422
    assert client.post(f"/api/residence/scenes/{created.json()['id']}/run", headers=B).status_code == 404
    # a device removed after the scene was saved is reported, not silently skipped
    client.delete(f"/api/residence/devices/{lamp['id']}", headers=A)
    again = client.post(f"/api/residence/scenes/{created.json()['id']}/run", headers=A).json()
    assert [x["ok"] for x in again["results"]] == [False, True, True]


def test_status_panel_is_computed_from_the_records():
    devices = [{"name": "Lamp", "kind": "light", "settings": {"on": True}}, {"name": "Door", "kind": "lock", "settings": {"locked": False}},
               {"name": "Heat", "kind": "climate", "settings": {"on": True, "target_c": 22}}, {"name": "TV", "kind": "tv", "settings": {"on": False}}]
    s = residence_status(devices, {"mode": "away"})
    assert s["lighting"] == {"on": 1, "total": 1} and s["climate"]["target_c"] == [22] and s["security"]["armed"] is True
    assert s["all_optimal"] is False and len(s["alerts"]) == 2 and s["entertainment"] == {"on": 0, "total": 1}
    calm = residence_status([{"name": "Door", "kind": "lock", "settings": {"locked": True}}], {"mode": "home"})
    assert calm["all_optimal"] is True and calm["alerts"] == []
    assert residence_status([], {"mode": "disarmed"})["all_optimal"] is False  # nothing recorded is not "optimal"
    client, _ = make()
    assert client.get("/api/residence/status", headers=A).json()["home_name"] == "My Residence"
    assert client.patch("/api/residence/settings", json={"home_name": "Lakeshore Penthouse", "quiet_start": "22:00"}, headers=A).json()["home_name"] == "Lakeshore Penthouse"
    assert client.patch("/api/residence/settings", json={"quiet_end": "7am"}, headers=A).status_code == 422
    assert client.get("/api/residence/settings", headers=B).json()["home_name"] == "My Residence"
