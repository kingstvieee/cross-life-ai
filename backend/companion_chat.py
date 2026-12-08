"""Server-owned chat transport. No client keys, provider failover or tool execution.

Direct OpenAI uses the Responses API with storage disabled. The legacy relay is
selected only before dispatch, never after a failed/partial paid request.
"""
import asyncio
import json
import os
from dataclasses import dataclass

import httpx
from fastapi import HTTPException


@dataclass
class UserMessage:
    text: str


@dataclass
class TextDelta:
    content: str


@dataclass
class StreamDone:
    pass


@dataclass(frozen=True)
class ResponseUsage:
    receipt_ref: str
    input_tokens: int
    output_tokens: int


def _terminal_usage(response, model):
    usage = response.get("usage")
    receipt = response.get("id")
    if (response.get("model") != model or not isinstance(usage, dict)
            or not isinstance(receipt, str) or not receipt.startswith("resp_") or len(receipt) > 200):
        return None
    counts = (usage.get("input_tokens"), usage.get("output_tokens"))
    if any(type(count) is not int or count < 0 for count in counts):
        return None
    return ResponseUsage("openai:" + receipt, *counts)


MAX_OUTPUT_TOKENS = 2048


def chat_provider():
    selected = os.environ.get('GUARDIAN_CHAT_PROVIDER', '').strip().lower()
    if selected and selected not in ('openai', 'emergent'):
        raise HTTPException(503, 'invalid_chat_provider')
    return selected or ('openai' if os.environ.get('OPENAI_API_KEY', '').strip() else 'emergent')


class DirectChat:
    def __init__(self, system_message, client_factory=None, *, model='gpt-5.2', deadline_seconds=60):
        self.system_message = system_message
        self.model = model
        self.request_model = os.environ.get('OPENAI_CHAT_MODEL', model).strip() or model
        self.report_usage = False
        self.deadline_seconds = deadline_seconds
        self.client_factory = client_factory or (lambda: httpx.AsyncClient(
            timeout=httpx.Timeout(60, connect=10), follow_redirects=False))

    async def stream_message(self, message):
        # httpx read timeouts reset for every chunk. Enforce an independent
        # whole-request deadline even when the provider keeps sending heartbeats.
        events = self._stream_message(message)
        deadline = asyncio.get_running_loop().time() + self.deadline_seconds
        try:
            while True:
                remaining = deadline - asyncio.get_running_loop().time()
                if remaining <= 0:
                    raise HTTPException(504, 'companion_chat_timed_out')
                try:
                    event = await asyncio.wait_for(anext(events), timeout=remaining)
                except StopAsyncIteration:
                    return
                except TimeoutError:
                    raise HTTPException(504, 'companion_chat_timed_out') from None
                yield event
        finally:
            await events.aclose()

    async def _stream_message(self, message):
        key = os.environ.get('OPENAI_API_KEY', '').strip()
        if not key:
            raise HTTPException(503, 'companion_chat_not_configured')
        payload = {
            'model': self.request_model,
            'instructions': self.system_message, 'input': message.text,
            'store': False, 'stream': True, 'max_output_tokens': MAX_OUTPUT_TOKENS,
        }
        try:
            async with self.client_factory() as client:
                async with client.stream('POST', 'https://api.openai.com/v1/responses',
                    headers={'Authorization': 'Bearer ' + key, 'Accept': 'text/event-stream'},
                    json=payload) as response:
                    if response.status_code != 200:
                        raise HTTPException(502, 'companion_chat_unavailable')
                    data = []
                    async for line in response.aiter_lines():
                        if line.startswith('data:'):
                            data.append(line[5:].lstrip())
                            if sum(map(len, data)) > 262144:
                                raise HTTPException(502, 'invalid_chat_stream')
                        elif not line and data:
                            event = json.loads('\n'.join(data)); data = []
                            kind = event.get('type')
                            if kind == 'response.output_text.delta':
                                delta = event.get('delta')
                                if not isinstance(delta, str):
                                    raise HTTPException(502, 'invalid_chat_stream')
                                yield TextDelta(delta)
                            elif kind in ('response.completed', 'response.failed', 'response.incomplete'):
                                result = event.get('response', {})
                                status = kind.split('.', 1)[1]
                                if result.get('status') == status:
                                    if self.report_usage:
                                        usage = _terminal_usage(result, self.request_model)
                                        if usage is not None:
                                            yield usage
                                    if status == 'completed':
                                        yield StreamDone()
                                        return
                                detail = 'incomplete_chat_stream' if status == 'completed' else 'companion_chat_unavailable'
                                raise HTTPException(502, detail)
                            elif kind == 'error':
                                raise HTTPException(502, 'companion_chat_unavailable')
            # A severed stream must never be saved as a completed reply.
            raise HTTPException(502, 'incomplete_chat_stream')
        except (httpx.HTTPError, ValueError, TypeError, AttributeError):
            raise HTTPException(502, 'companion_chat_unavailable') from None


class RelayChat:
    def __init__(self, system_message, session_id, model):
        self.system_message, self.session_id, self.model = system_message, session_id, model

    async def stream_message(self, message):
        key = os.environ.get('EMERGENT_LLM_KEY', '').strip()
        if not key:
            raise HTTPException(503, 'companion_chat_not_configured')
        from emergentintegrations.llm.chat import LlmChat, UserMessage as RelayMessage, TextDelta as RelayDelta, StreamDone as RelayDone
        relay = LlmChat(api_key=key, session_id=self.session_id,
            system_message=self.system_message).with_model('openai', self.model)
        async for event in relay.stream_message(RelayMessage(text=message.text)):
            if isinstance(event, RelayDelta):
                yield TextDelta(event.content)
            elif isinstance(event, RelayDone):
                yield StreamDone()
                return
        raise HTTPException(502, 'incomplete_chat_stream')


def make_chat(system_message, session_id, relay_model='gpt-5.2'):
    if chat_provider() == 'openai':
        return DirectChat(system_message, model=relay_model)
    return RelayChat(system_message, session_id, relay_model)
