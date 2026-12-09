"""Residence automation scheduler (B263): recurring scenes in each account's own time zone, quiet hours, and never the
same occurrence twice.

A scene with a time (HH:MM) and days (none = every day) is due at that local time on those days in the account's time
zone (residence_settings.time_zone, default America/Toronto). Each occurrence has a run key (scene id + local date and
time); the run record is written before anything runs and a unique index on run_key makes a second worker, a restart or
a repeated tick a no-op. An occurrence inside the account's quiet hours is skipped unless the scene allows quiet hours.
Security-sensitive actions in a scheduled scene (unlocking, stopping a camera) are never performed by the scheduler:
their receipts wait for the account's approval. The loop runs only when RESIDENCE_SCHEDULER=1.
"""
import asyncio
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo
from residence_devices import duplicate_key

DAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
DEFAULT_ZONE = "America/Toronto"
TICK_SECONDS = 30
MAX_CATCH_UP = timedelta(minutes=10)  # after downtime, occurrences older than this are recorded as missed, not run late


def zone(name: Optional[str]) -> ZoneInfo:
    try:
        return ZoneInfo(name or DEFAULT_ZONE)
    except Exception:
        return ZoneInfo(DEFAULT_ZONE)


def minutes(clock: str) -> int:
    h, m = clock.split(":")
    return int(h) * 60 + int(m)


def in_quiet_hours(local: datetime, start: Optional[str], end: Optional[str]) -> bool:
    if not start or not end:
        return False
    t, a, b = local.hour * 60 + local.minute, minutes(start), minutes(end)
    return a <= t < b if a < b else (t >= a or t < b)  # an overnight window such as 22:00-07:00


def classify_results(results: List[Dict[str, Any]]) -> str:
    """Keep actual outcomes visible; do not equate a run attempt with success."""
    if not results or any(r.get("ok") is False or r.get("status") in ("failed", "timed_out", "not_sent", "unconfirmed", "denied") for r in results):
        return "incomplete"
    if any(r.get("status") == "awaiting_approval" for r in results):
        return "needs_approval"
    if all(r.get("status") == "confirmed" for r in results):
        return "ran_simulated" if any(r.get("simulated") for r in results) else "ran"
    if all(r.get("status") in ("confirmed", "recorded") for r in results):
        return "recorded_only" if all(r.get("status") == "recorded" for r in results) else "partially_confirmed"
    return "incomplete"


def occurrences(scene: Dict[str, Any], tz: ZoneInfo, since: datetime, until: datetime) -> List[datetime]:
    """Local occurrences of the scene in (since, until], as aware datetimes. Days with a DST gap or overlap resolve the
    wall time the way zoneinfo does (fold 0), so each local date has exactly one occurrence."""
    if not scene.get("time"):
        return []
    days = scene.get("days") or list(DAYS)
    h, m = (int(x) for x in scene["time"].split(":"))
    out, day = [], since.astimezone(tz).date() - timedelta(days=1)
    while day <= until.astimezone(tz).date():
        local = datetime(day.year, day.month, day.day, h, m, tzinfo=tz)
        instant = local.astimezone(timezone.utc)
        if DAYS[local.weekday()] in days and since.astimezone(timezone.utc) < instant <= until.astimezone(timezone.utc):
            out.append(local)
        day += timedelta(days=1)
    return out


async def run_due(db, run_scene, now: Optional[datetime] = None) -> List[Dict[str, Any]]:
    """Run every scene occurrence due since the last tick. `run_scene(user_id, scene, actor)` performs the actions and
    returns the per-action receipts. Returns the run records written this tick."""
    now = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    state = await db.residence_scheduler_state.find_one({"id": "residence"}, {"_id": 0}) or {}
    since = datetime.fromisoformat(state["last_tick"]) if state.get("last_tick") else now - timedelta(seconds=TICK_SECONDS)
    written = []
    for scene in await db.residence_scenes.find({}, {"_id": 0}).to_list(None):
        if not scene.get("time"):
            continue
        settings = await db.residence_settings.find_one({"user_id": scene["user_id"]}, {"_id": 0}) or {}
        tz = zone(settings.get("time_zone"))
        for local in occurrences(scene, tz, since, now):
            # Scene IDs are generated UUIDs; include the account in the new claim
            # while recognizing pre-B264 occurrence records during migration.
            legacy_key = f"{scene['id']}@{local.strftime('%Y-%m-%dT%H:%M')}"
            key = f"{scene['user_id']}:{legacy_key}"
            if (await db.residence_scene_runs.find_one({"run_key": key}, {"_id": 0}) or
                    await db.residence_scene_runs.find_one({"run_key": legacy_key, "user_id": scene["user_id"]}, {"_id": 0})):
                continue  # this occurrence already ran (or was skipped): never twice
            record = {"run_key": key, "user_id": scene["user_id"], "scene_id": scene["id"], "scene": scene["name"], "local_time": local.isoformat(),
                      "time_zone": str(tz.key), "started_at": now.isoformat(), "status": "running", "results": []}
            try:
                await db.residence_scene_runs.insert_one({**record, "_id": "residence-run:" + key})  # atomic claim across workers
            except Exception as error:
                if duplicate_key(error):
                    continue
                raise  # never silently advance the watermark after a storage failure
            if now - local.astimezone(timezone.utc) > MAX_CATCH_UP:
                record["status"] = "missed"
            elif in_quiet_hours(local.astimezone(timezone.utc).astimezone(tz), settings.get("quiet_start"), settings.get("quiet_end")) and not scene.get("allow_in_quiet_hours"):
                record["status"] = "skipped_quiet_hours"
            else:
                try:
                    results = await run_scene(scene["user_id"], scene, "scheduler")
                    record["results"] = [{"device_id": r.get("device_id"), "status": r.get("status"), "receipt_id": r.get("id"), "simulated": bool(r.get("simulated"))} for r in results]
                    record["status"] = classify_results(results)
                except Exception:
                    # Outcome may be ambiguous after dispatch. Do not replay the occurrence.
                    record["status"] = "incomplete"
                    record["results"] = [{"status": "unconfirmed", "reason": "scene execution interrupted; inspect device receipts before retrying"}]
            await db.residence_scene_runs.update_one({"run_key": key}, {"$set": {"status": record["status"], "results": record["results"], "finished_at": datetime.now(timezone.utc).isoformat()}})
            fields = {"last_attempt": now.isoformat(), "last_run_status": record["status"]}
            if record["status"] in ("ran", "ran_simulated", "recorded_only", "partially_confirmed"):
                fields["last_run"] = now.isoformat()
            await db.residence_scenes.update_one({"user_id": scene["user_id"], "id": scene["id"]}, {"$set": fields})
            written.append(record)
    await db.residence_scheduler_state.update_one({"id": "residence"}, {"$set": {"id": "residence"}, "$max": {"last_tick": now.isoformat()}}, upsert=True)
    return written


async def scheduler_loop(db, run_scene, stop: asyncio.Event):
    while not stop.is_set():
        try:
            await run_due(db, run_scene)
        except Exception as error:  # one bad tick never stops the scheduler
            print("residence scheduler tick failed:", type(error).__name__)
        try:
            await asyncio.wait_for(stop.wait(), TICK_SECONDS)
        except asyncio.TimeoutError:
            pass


def enabled() -> bool:
    return os.environ.get("RESIDENCE_SCHEDULER") == "1"
