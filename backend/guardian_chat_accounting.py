"""Opt-in CAD accounting for authenticated direct Guardian chat."""
from contextlib import aclosing
from datetime import timezone
import json
import os
import re

from fastapi import HTTPException
from pymongo.errors import PyMongoError

from companion_chat import DirectChat, MAX_OUTPUT_TOKENS, ResponseUsage, StreamDone
from guardian_cad_ledger import CadLedger, CadRate, LedgerConflict, LedgerDenied, MAX_TOKENS, digest, integer
from guardian_trust_log import GuardianTrustLog, TrustLogError

# Leave room for the provider's message framing when screening raw text.
INPUT_FRAMING_ALLOWANCE = 256
REQUEST_KEY = re.compile(r"\d{4}-\d{2}-\d{2}:[a-f0-9]{32}", re.ASCII)


class ChatAccountingError(HTTPException):
    """A sanitized accounting error that can be sent over SSE."""


class AccountedChat:
    def __init__(self, transport, ledger, trust_log, *, scope, binding, max_input_tokens, recheck):
        self.transport = transport
        self.ledger = ledger
        self.trust_log = trust_log
        self.scope = scope
        self.binding = binding
        self.max_input_tokens = max_input_tokens
        self.recheck = recheck

    async def _record(self, action):
        target = digest([self.scope["owner_id"], self.scope["request_id"]])
        try:
            await self.trust_log.append(owner_id=self.scope["owner_id"], day=self.scope["day"],
                                        event_id=f"{action.replace('.', ':')}:{target}",
                                        action=action, target=target)
        except (TrustLogError, PyMongoError):
            raise ChatAccountingError(503, "chat_audit_unavailable") from None

    async def stream_message(self, message):
        size = len(self.transport.system_message.encode()) + len(message.text.encode())
        if size + INPUT_FRAMING_ALLOWANCE > self.max_input_tokens:
            raise ChatAccountingError(413, "metered_chat_input_too_large")
        try:
            reservation = await self.ledger.reserve(
                **self.scope, capability="guardian_chat", model=self.transport.request_model,
                max_input_tokens=self.max_input_tokens, max_output_tokens=MAX_OUTPUT_TOKENS,
                binding=self.binding,
            )
        except LedgerDenied:
            raise ChatAccountingError(402, "chat_budget_unavailable") from None
        except LedgerConflict:
            raise ChatAccountingError(409, "chat_request_key_conflict") from None
        if not reservation["claimed"]:
            raise ChatAccountingError(409, "chat_request_already_claimed")
        try:
            await self._record("chat.reserved")
        except ChatAccountingError:
            await self.ledger.settle(**self.scope, input_tokens=0, output_tokens=0,
                                     receipt_ref="local:audit-unavailable-before-dispatch")
            raise
        try:
            await self.recheck()
        except HTTPException:
            # This branch precedes dispatch, so zero usage is known locally.
            await self.ledger.settle(**self.scope, input_tokens=0, output_tokens=0,
                                     receipt_ref="local:authorization-denied-before-dispatch")
            await self._record("chat.cancelled")
            raise
        settled = False
        self.transport.report_usage = True
        async with aclosing(self.transport.stream_message(message)) as events:
            async for event in events:
                if isinstance(event, ResponseUsage):
                    try:
                        await self.ledger.settle(
                            **self.scope, input_tokens=event.input_tokens, output_tokens=event.output_tokens,
                            receipt_ref=event.receipt_ref,
                        )
                    except (LedgerConflict, LedgerDenied, ValueError):
                        raise HTTPException(502, "chat_usage_requires_reconciliation") from None
                    await self._record("chat.settled")
                    settled = True
                elif isinstance(event, StreamDone):
                    if not settled:
                        raise HTTPException(502, "chat_usage_requires_reconciliation")
                    yield event
                    return
                else:
                    yield event
        raise HTTPException(502, "incomplete_chat_stream")


def meter_chat(transport, *, collection, audit_collection, owner_id, request_key, request_fields, now, recheck):
    config = os.environ.get("GUARDIAN_CHAT_CAD_RATE")
    if config is None:
        return transport
    if not isinstance(transport, DirectChat):
        raise HTTPException(503, "chat_accounting_provider_unavailable")
    try:
        rate_config = json.loads(config)
        if not isinstance(rate_config, dict) or rate_config.pop("model", None) != transport.request_model:
            raise ValueError("Rate must match the exact provider model")
        max_input = integer(rate_config.pop("max_input_tokens", None), MAX_TOKENS)
        if max_input <= INPUT_FRAMING_ALLOWANCE:
            raise ValueError("Invalid input ceiling")
        rate = CadRate(**rate_config)
        rate.price(max_input, MAX_OUTPUT_TOKENS)
    except (ValueError, TypeError):
        raise HTTPException(503, "chat_accounting_unavailable") from None
    day = now.astimezone(timezone.utc).date()
    if (not isinstance(request_key, str) or not REQUEST_KEY.fullmatch(request_key)
            or not request_key.startswith(day.isoformat() + ":")):
        raise HTTPException(400, "valid_chat_request_key_required")
    return AccountedChat(
        transport, CadLedger(collection, {("guardian_chat", transport.request_model): rate}),
        GuardianTrustLog(audit_collection),
        scope={"owner_id": owner_id, "day": day, "request_id": request_key},
        binding=digest(request_fields), max_input_tokens=max_input, recheck=recheck,
    )
