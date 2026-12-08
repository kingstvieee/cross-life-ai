"""Exercise Trust Log ordering, scope, tamper evidence and independent checkpoints."""
import asyncio
from copy import deepcopy
from datetime import date
import os
from uuid import uuid4

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from motor.motor_asyncio import AsyncIOMotorClient
import pytest

from guardian_trust_log import GuardianTrustLog, TrustLogError, export_csv, sign_checkpoint, verify_checkpoint, verify_snapshot

DAY = date(2026, 12, 7)


@pytest.mark.asyncio
async def test_concurrent_append_is_ordered_and_checkpoints_detect_tampering():
    mongo = os.environ.get("GUARDIAN_TEST_MONGO_URL")
    if not mongo:
        pytest.skip("Guardian integration MongoDB is unavailable")
    first, second = (AsyncIOMotorClient(mongo, serverSelectionTimeoutMS=5000) for _ in range(2))
    name = "trust_log_fixture_" + uuid4().hex
    logs = [GuardianTrustLog(client[name].trust) for client in (first, second)]
    alice = {"owner_id": "alice", "day": DAY}

    async def append(i):
        return await logs[i % 2].append(**alice, event_id=f"event:{i}", action="chat.reserved", target="-target")

    try:
        seen = await asyncio.gather(*(append(i) for i in range(48)))
        assert sorted(seen) == list(range(1, 49))
        assert await append(0) == seen[0]
        with pytest.raises(TrustLogError, match="key conflict"):
            await logs[0].append(**alice, event_id="event:0", action="chat.settled", target="-target")
        old = await logs[0].snapshot(**alice)
        signer = Ed25519PrivateKey.generate()
        public = signer.public_key()
        checkpoint = sign_checkpoint(old, signer)
        await append(48)
        latest = await logs[1].snapshot(**alice)
        assert verify_checkpoint(latest, checkpoint, public)["event_count"] == 49
        with pytest.raises(TrustLogError, match="signed checkpoint"):
            verify_checkpoint({**old, "events": old["events"][:-1]}, checkpoint, public)
        altered = deepcopy(latest)
        altered["events"][0]["target"] = "rewritten"
        with pytest.raises(TrustLogError, match="integrity"):
            verify_snapshot(altered)
        with pytest.raises(TrustLogError, match="Invalid signed"):
            verify_checkpoint(latest, checkpoint, Ed25519PrivateKey.generate().public_key())
        bob = await logs[1].snapshot(owner_id="bob", day=DAY)
        assert bob["events"] == []
        assert "'-target" in export_csv(latest)
    finally:
        second.close()
        try:
            await first.drop_database(name)
        finally:
            first.close()
