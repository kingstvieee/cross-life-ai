"""Owner-scoped CAD reservations for server-authorized Guardian work."""
from dataclasses import asdict, dataclass
from datetime import date, datetime, timezone
from hashlib import sha256
import json

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from pymongo.read_preferences import ReadPreference
from pymongo.write_concern import WriteConcern

MICROS_PER_CAD = 1_000_000
TOKENS_PER_RATE = 1_000_000
MAX_MICROCAD = 1_000_000 * MICROS_PER_CAD
MAX_TOKENS = 1_000_000_000
# Keep one atomic owner/day document well below MongoDB's document size limit.
MAX_RESERVATIONS_PER_DAY = 2048


class LedgerDenied(PermissionError):
    """The budget or price could not authorize a reservation."""


class LedgerConflict(ValueError):
    """An existing ledger entry conflicts with the requested change."""


def integer(value, maximum):
    if type(value) is not int or not 0 <= value <= maximum:
        raise ValueError("Invalid integer ledger quantity")
    return value


def identifier(value):
    if (type(value) is not str or not value.strip() or len(value.encode("utf-8")) > 256
            or any(ord(character) < 32 for character in value)):
        raise ValueError("Invalid ledger identifier")
    return value


def digest(value):
    return sha256(json.dumps(value, separators=(",", ":")).encode()).hexdigest()


@dataclass(frozen=True)
class CadRate:
    version: str
    input_microcad_per_million: int
    output_microcad_per_million: int

    def __post_init__(self):
        identifier(self.version)
        integer(self.input_microcad_per_million, MAX_MICROCAD)
        integer(self.output_microcad_per_million, MAX_MICROCAD)

    def price(self, input_tokens, output_tokens):
        raw = (integer(input_tokens, MAX_TOKENS) * self.input_microcad_per_million
               + integer(output_tokens, MAX_TOKENS) * self.output_microcad_per_million)
        return integer((raw + TOKENS_PER_RATE - 1) // TOKENS_PER_RATE, MAX_MICROCAD)


class CadLedger:
    """Server-only accounting storage. Bind owner and day to the durable request."""

    def __init__(self, collection, rates):
        self.collection = collection.with_options(
            read_preference=ReadPreference.PRIMARY, write_concern=WriteConcern(w="majority"),
        )
        self.rates = dict(rates)

    @staticmethod
    def _bucket(owner_id, day):
        identifier(owner_id)
        if type(day) is not date:
            raise ValueError("Budget period must be a calendar date")
        day = day.isoformat()
        return {"_id": digest([owner_id, day]), "owner_id": owner_id, "day": day}

    async def establish_budget(self, *, owner_id, day, limit_microcad):
        """Provision the fixed limit for a period from the trusted budget policy."""
        limit_microcad = integer(limit_microcad, MAX_MICROCAD)
        bucket = self._bucket(owner_id, day)
        try:
            await self.collection.insert_one({
                **bucket, "limit_microcad": limit_microcad, "available_microcad": limit_microcad,
                "held_microcad": 0, "spent_microcad": 0, "reservation_count": 0,
                "reservations": {},
            })
        except DuplicateKeyError:
            if not await self.collection.find_one({**bucket, "limit_microcad": limit_microcad}, {"_id": 1}):
                raise LedgerConflict("Budget limit already established") from None

    def quote(self, *, capability, model, max_input_tokens, max_output_tokens):
        identifier(capability)
        identifier(model)
        rate = self.rates.get((capability, model))
        if not isinstance(rate, CadRate):
            raise LedgerDenied("No approved CAD rate for this capability and model")
        return {
            "capability": capability, "model": model,
            "rate": asdict(rate),
            "max_input_tokens": max_input_tokens, "max_output_tokens": max_output_tokens,
            "reserved_microcad": rate.price(max_input_tokens, max_output_tokens),
        }

    async def _entry(self, bucket, path, key):
        row = await self.collection.find_one(bucket, {path: 1, "_id": 0})
        return row.get("reservations", {}).get(key) if row else None

    @staticmethod
    def _replay(prior, request_id, envelope, binding):
        if prior["request_id"] != request_id or prior.get("binding") != binding or any(
                prior["quote"][key] != value for key, value in envelope.items()):
            raise LedgerConflict("Request already has a different reservation")
        return {"claimed": False, **prior}

    async def reserve(self, *, owner_id, day, request_id, capability, model,
                      max_input_tokens, max_output_tokens, binding=None):
        """Only the caller receiving claimed=True may dispatch the bound request."""
        bucket = self._bucket(owner_id, day)
        key = digest(identifier(request_id))
        path = f"reservations.{key}"
        envelope = {"capability": identifier(capability), "model": identifier(model),
                    "max_input_tokens": integer(max_input_tokens, MAX_TOKENS),
                    "max_output_tokens": integer(max_output_tokens, MAX_TOKENS)}
        if binding is not None:
            identifier(binding)
        prior = await self._entry(bucket, path, key)
        if prior is not None:
            return self._replay(prior, request_id, envelope, binding)
        quote = self.quote(**envelope)
        amount = quote["reserved_microcad"]
        entry = {"request_id": request_id, "quote": quote, "settlement": None, "binding": binding,
                 "reserved_at": datetime.now(timezone.utc)}
        result = await self.collection.find_one_and_update({
            **bucket, path: {"$exists": False}, "available_microcad": {"$gte": amount},
            "reservation_count": {"$lt": MAX_RESERVATIONS_PER_DAY},
        }, {"$set": {path: entry}, "$inc": {
            "available_microcad": -amount, "held_microcad": amount, "reservation_count": 1,
        }}, projection={path: 1, "_id": 0}, return_document=ReturnDocument.AFTER)
        if result is not None:
            return {"claimed": True, **result["reservations"][key]}
        prior = await self._entry(bucket, path, key)
        if prior is None:
            raise LedgerDenied("Budget is unavailable, exhausted, or at its reservation limit")
        return self._replay(prior, request_id, envelope, binding)

    async def settle(self, *, owner_id, day, request_id, input_tokens, output_tokens, receipt_ref):
        """Record independently verified usage. Unknown outcomes must retain their hold."""
        identifier(receipt_ref)
        bucket = self._bucket(owner_id, day)
        key = digest(identifier(request_id))
        path = f"reservations.{key}"
        prior = await self._entry(bucket, path, key)
        if prior is None or prior["request_id"] != request_id:
            raise LedgerDenied("No matching reservation")
        quote = prior["quote"]
        rate = CadRate(**quote["rate"])
        actual = rate.price(input_tokens, output_tokens)
        if input_tokens > quote["max_input_tokens"] or output_tokens > quote["max_output_tokens"]:
            raise LedgerConflict("Verified usage exceeds reserved bounds and requires reconciliation")
        settled = {"receipt_ref": receipt_ref, "input_tokens": input_tokens,
                   "output_tokens": output_tokens, "charged_microcad": actual}
        held = quote["reserved_microcad"]
        updated = await self.collection.find_one_and_update({
            **bucket, f"{path}.request_id": request_id, f"{path}.settlement": None,
        }, {"$set": {
            f"{path}.settlement": {**settled, "settled_at": datetime.now(timezone.utc)},
        }, "$inc": {
            "available_microcad": held - actual, "held_microcad": -held, "spent_microcad": actual,
        }}, projection={path: 1, "_id": 0}, return_document=ReturnDocument.AFTER)
        current = updated["reservations"][key] if updated else await self._entry(bucket, path, key)
        recorded = (current or {}).get("settlement") or {}
        if any(recorded.get(field) != value for field, value in settled.items()):
            raise LedgerConflict("Reservation has a different settlement")
        return recorded

    async def totals(self, *, owner_id, day):
        return await self.collection.find_one(self._bucket(owner_id, day), {
            "_id": 0, "limit_microcad": 1, "available_microcad": 1,
            "held_microcad": 1, "spent_microcad": 1,
        })
