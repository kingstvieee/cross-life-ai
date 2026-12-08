"""Verify CAD accounting against a disposable MongoDB without provider calls."""
import asyncio
from datetime import date, timedelta
import os
from unittest.mock import Mock
from uuid import uuid4

from motor.motor_asyncio import AsyncIOMotorClient
import pytest

from guardian_cad_ledger import CadLedger, CadRate, LedgerConflict, LedgerDenied

DAY = date(2026, 12, 7)
RATES = {("chat", "fixture"): CadRate("fixture-v1", 1_000_000, 2_000_000)}
QUOTE = {"capability": "chat", "model": "fixture", "max_input_tokens": 6, "max_output_tokens": 2}


@pytest.fixture
def database():
    url = os.environ.get("GUARDIAN_TEST_MONGO_URL")
    if not url:
        pytest.skip("Guardian integration MongoDB is unavailable")
    return url, "guardian_cad_test_" + uuid4().hex


def test_quote_requires_explicit_rate_and_integer_counts():
    ledger = CadLedger(Mock(), RATES)
    assert ledger.quote(**QUOTE)["reserved_microcad"] == 10
    assert CadRate("rounding", 1, 1).price(1, 1) == 1
    with pytest.raises(LedgerDenied):
        ledger.quote(**{**QUOTE, "model": "unpriced"})
    with pytest.raises(ValueError):
        ledger.quote(**{**QUOTE, "max_input_tokens": True})


@pytest.mark.asyncio
async def test_100_racing_reservations_preserve_budget_and_tenant_isolation(database):
    url, name = database
    first = AsyncIOMotorClient(url, serverSelectionTimeoutMS=5000)
    second = AsyncIOMotorClient(url, serverSelectionTimeoutMS=5000)
    try:
        ledgers = [CadLedger(client[name].usage, RATES) for client in (first, second)]
        await asyncio.gather(*(ledger.establish_budget(owner_id="alice", day=DAY, limit_microcad=250)
                               for ledger in ledgers))

        async def reserve(index):
            try:
                return await ledgers[index % 2].reserve(
                    owner_id="alice", day=DAY, request_id=f"request-{index}", **QUOTE)
            except LedgerDenied:
                return None

        results = await asyncio.gather(*(reserve(index) for index in range(100)))
        accepted = [result for result in results if result is not None]
        assert len(accepted) == 25 and all(result["claimed"] for result in accepted)
        assert await ledgers[1].totals(owner_id="alice", day=DAY) == {
            "limit_microcad": 250, "available_microcad": 0, "held_microcad": 250, "spent_microcad": 0,
        }
        assert await ledgers[1].totals(owner_id="bob", day=DAY) is None
        assert await ledgers[1].totals(owner_id="alice", day=DAY + timedelta(days=1)) is None
        with pytest.raises(LedgerDenied):
            await ledgers[1].settle(owner_id="bob", day=DAY, request_id=accepted[0]["request_id"],
                                    input_tokens=0, output_tokens=0, receipt_ref="foreign")
        with pytest.raises(LedgerDenied):
            await ledgers[1].reserve(owner_id="bob", day=DAY, request_id=accepted[0]["request_id"], **QUOTE)
    finally:
        second.close()
        try:
            await first.drop_database(name)
        finally:
            first.close()


@pytest.mark.asyncio
async def test_duplicate_claim_and_settlement_use_the_persisted_quote_and_return_unused_budget(database):
    url, name = database
    client = AsyncIOMotorClient(url, serverSelectionTimeoutMS=5000)
    try:
        usage = client[name].usage
        ledger = CadLedger(usage, RATES)
        owner_day = {"owner_id": "alice", "day": DAY}
        request = {**owner_day, "request_id": "durable.request"}
        await ledger.establish_budget(**owner_day, limit_microcad=10)
        with pytest.raises(LedgerConflict):
            await ledger.establish_budget(**owner_day, limit_microcad=11)
        reservations = await asyncio.gather(*(ledger.reserve(**request, **QUOTE) for _ in range(10)))
        assert sum(item["claimed"] for item in reservations) == 1
        with pytest.raises(LedgerConflict):
            await ledger.reserve(**request, **{**QUOTE, "max_output_tokens": 0})
        with pytest.raises(LedgerConflict, match="requires reconciliation"):
            await ledger.settle(**request, input_tokens=7, output_tokens=0, receipt_ref="overrun")
        assert (await ledger.totals(**owner_day))["held_microcad"] == 10
        reconfigured = CadLedger(usage, {("chat", "fixture"): CadRate("fixture-v2", 9_000_000, 9_000_000)})
        settlement = {"input_tokens": 1, "output_tokens": 1, "receipt_ref": "verified-provider-fixture"}
        receipts = await asyncio.gather(*(reconfigured.settle(**request, **settlement) for _ in range(10)))
        assert all(receipt == receipts[0] for receipt in receipts)
        assert receipts[0]["charged_microcad"] == 3
        with pytest.raises(LedgerConflict):
            await ledger.settle(**request, **{**settlement, "receipt_ref": "conflicting-receipt"})
        assert await ledger.totals(**owner_day) == {
            "limit_microcad": 10, "available_microcad": 7, "held_microcad": 0, "spent_microcad": 3,
        }
        replay = await reconfigured.reserve(**request, **QUOTE)
        assert replay["claimed"] is False and replay["settlement"] == receipts[0]
        next_claim = await ledger.reserve(**{**request, "request_id": "next"}, **{**QUOTE, "max_output_tokens": 0})
        assert next_claim["claimed"] is True
    finally:
        try:
            await client.drop_database(name)
        finally:
            client.close()
