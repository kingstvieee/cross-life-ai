"""Owner-scoped, hash-chained Guardian audit evidence."""
import argparse
import asyncio
import csv
from datetime import date, datetime, timezone
import hashlib
import io
import json
from pathlib import Path
import re
import stat

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from pymongo.errors import DuplicateKeyError
from pymongo.read_preferences import ReadPreference
from pymongo.write_concern import WriteConcern

GENESIS = "0" * 64
MAX_EVENTS = 8192
MAX_FILE_BYTES = 12 * 1024 * 1024
ACTIONS = frozenset({"chat.reserved", "chat.settled", "chat.cancelled"})
TOKEN = re.compile(r"[a-zA-Z0-9:_-]{1,128}")
FIELDS = ("seq", "event_id", "action", "target", "observed_at", "prev_hash", "hash")


class TrustLogError(ValueError):
    """The audit log or checkpoint could not be accepted."""


def _canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()


def _hash(value):
    return hashlib.sha256(_canonical(value)).hexdigest()


def _owner(owner):
    if (type(owner) is not str or not owner.strip() or len(owner.encode()) > 256
            or any(ord(c) < 32 for c in owner)):
        raise TrustLogError("Invalid owner identity")
    return owner


def _validate_event(event_id, action, target):
    if (not isinstance(event_id, str) or not TOKEN.fullmatch(event_id)
            or not isinstance(target, str) or not TOKEN.fullmatch(target)
            or action not in ACTIONS):
        raise TrustLogError("Invalid audit event")


def verify_snapshot(snapshot):
    if not isinstance(snapshot, dict) or set(snapshot) != {"owner_id", "day", "events"}:
        raise TrustLogError("Invalid audit snapshot")
    owner, day = _owner(snapshot["owner_id"]), snapshot["day"]
    if not isinstance(day, str) or date.fromisoformat(day).isoformat() != day:
        raise TrustLogError("Invalid audit day")
    events = snapshot["events"]
    if not isinstance(events, list) or len(events) > MAX_EVENTS:
        raise TrustLogError("Invalid event count")
    head, seen = GENESIS, set()
    for seq, event in enumerate(events, 1):
        if not isinstance(event, dict) or set(event) != set(FIELDS):
            raise TrustLogError("Invalid event shape")
        values = {key: event[key] for key in FIELDS if key != "hash"}
        _validate_event(event["event_id"], event["action"], event["target"])
        observed = datetime.fromisoformat(event["observed_at"])
        if (observed.utcoffset() is None or type(event["seq"]) is not int or event["seq"] != seq
                or event["prev_hash"] != head or event["event_id"] in seen
                or event["hash"] != _hash([owner, day, values])):
            raise TrustLogError("Audit chain integrity check failed")
        seen.add(event["event_id"])
        head = event["hash"]
    return {"schema": "staar-trust-checkpoint-v1", "owner_id": owner, "day": day,
            "event_count": len(events), "head": head}


def sign_checkpoint(snapshot, private_key):
    statement = verify_snapshot(snapshot)
    if not statement["event_count"] or not isinstance(private_key, Ed25519PrivateKey):
        raise TrustLogError("A nonempty audit log and Ed25519 key are required")
    return {"statement": statement, "signature": private_key.sign(_canonical(statement)).hex()}


def verify_checkpoint(snapshot, checkpoint, public_key):
    full = verify_snapshot(snapshot)
    try:
        statement = checkpoint["statement"]
        public_key.verify(bytes.fromhex(checkpoint["signature"]), _canonical(statement))
        count = statement["event_count"]
        if type(count) is not int or not 0 < count <= full["event_count"]:
            raise TrustLogError("Audit log truncated before signed checkpoint")
        head = snapshot["events"][count - 1]["hash"]
        if statement != {**full, "event_count": count, "head": head}:
            raise TrustLogError("Checkpoint does not match this audit log")
    except (InvalidSignature, KeyError, TypeError, AttributeError) as exc:
        raise TrustLogError("Invalid signed checkpoint") from exc
    return full


class GuardianTrustLog:
    def __init__(self, collection):
        self.collection = collection.with_options(
            read_preference=ReadPreference.PRIMARY, write_concern=WriteConcern(w="majority"),
        )

    @staticmethod
    def _scope(owner_id, day):
        if type(day) is not date:
            raise TrustLogError("Audit day must be a calendar date")
        return {"_id": _hash([_owner(owner_id), day.isoformat()]), "owner_id": owner_id,
                "day": day.isoformat()}

    async def append(self, *, owner_id, day, event_id, action, target, now=None):
        scope = self._scope(owner_id, day)
        _validate_event(event_id, action, target)
        observed = now or datetime.now(timezone.utc)
        if observed.utcoffset() is None:
            raise TrustLogError("An aware observation time is required")
        path = "keys." + _hash(event_id)
        intent = _hash([event_id, action, target])
        try:
            await self.collection.update_one(scope, {"$setOnInsert": {
                "seq": 0, "head": GENESIS, "events": [], "keys": {},
            }}, upsert=True)
        except DuplicateKeyError:
            pass
        for attempt in range(32):
            row = await self.collection.find_one(scope, {"_id": 0, "seq": 1, "head": 1, path: 1})
            if row is None:
                raise TrustLogError("Audit log unavailable")
            prior = row.get("keys", {}).get(path.split(".", 1)[1])
            if prior is not None:
                if prior["intent"] != intent:
                    raise TrustLogError("Audit event key conflict")
                return prior["seq"]
            if row["seq"] >= MAX_EVENTS:
                raise TrustLogError("Audit log capacity reached")
            seq = row["seq"] + 1
            event = {"seq": seq, "event_id": event_id, "action": action, "target": target,
                     "observed_at": observed.astimezone(timezone.utc).isoformat(), "prev_hash": row["head"]}
            event["hash"] = _hash([owner_id, day.isoformat(), event])
            result = await self.collection.update_one(
                {**scope, "seq": row["seq"], "head": row["head"], path: {"$exists": False}},
                {"$set": {"seq": seq, "head": event["hash"], path: {"seq": seq, "intent": intent}},
                 "$push": {"events": event}},
            )
            if result.modified_count:
                return seq
            await asyncio.sleep(min(.001 * (attempt + 1), .02))
        raise TrustLogError("Audit log is busy")

    async def snapshot(self, *, owner_id, day):
        scope = self._scope(owner_id, day)
        row = await self.collection.find_one(scope, {"_id": 0, "owner_id": 1, "day": 1, "events": 1})
        snapshot = row if row is not None else {"owner_id": owner_id, "day": day.isoformat(), "events": []}
        verify_snapshot(snapshot)
        return snapshot


def export_csv(snapshot):
    verify_snapshot(snapshot)
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(stream, fieldnames=FIELDS)
    writer.writeheader()
    # Identifiers can begin with "-", which spreadsheet software may interpret.
    for event in snapshot["events"]:
        writer.writerow({key: "'" + value if isinstance(value, str) and value.startswith(("=", "+", "-", "@"))
                         else value for key, value in event.items()})
    return stream.getvalue()


def _read(path, maximum=MAX_FILE_BYTES):
    if not path.is_file():
        raise TrustLogError("Expected a regular audit file")
    with path.open("rb") as source:
        data = source.read(maximum + 1)
    if len(data) > maximum:
        raise TrustLogError("Audit file exceeds size limit")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    sign = commands.add_parser("sign")
    sign.add_argument("snapshot", type=Path)
    sign.add_argument("key", type=Path)
    verify = commands.add_parser("verify")
    verify.add_argument("snapshot", type=Path)
    verify.add_argument("checkpoint", type=Path)
    verify.add_argument("key", type=Path)
    args = parser.parse_args()
    try:
        snapshot = json.loads(_read(args.snapshot))
        if args.command == "sign":
            if stat.S_IMODE(args.key.stat().st_mode) & 0o077:
                raise TrustLogError("Private key permissions are too broad")
            key = serialization.load_pem_private_key(_read(args.key, 8192), password=None)
            result = sign_checkpoint(snapshot, key)
        else:
            key = serialization.load_pem_public_key(_read(args.key, 8192))
            if not isinstance(key, Ed25519PublicKey):
                raise TrustLogError("Expected an independently trusted Ed25519 public key")
            result = verify_checkpoint(snapshot, json.loads(_read(args.checkpoint, 8192)), key)
        print(json.dumps(result, sort_keys=True))
    except (OSError, ValueError, TypeError, OverflowError) as exc:
        parser.exit(2, f"Trust log rejected the supplied files ({type(exc).__name__}).\n")


if __name__ == "__main__":
    main()
