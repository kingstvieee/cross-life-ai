"""Opt-in, stateless MCP read-only tools using the authenticated Guardian account."""
import json

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from guardian_portal_intent import PortalIntent, available_portals, resolve_portal_intent

CURRENT = "2025-11-25"
SUPPORTED = frozenset({CURRENT, "2025-06-18", "2025-03-26"})
MAX_REQUEST = 8192


class MissionStatus(BaseModel):
    model_config = ConfigDict(extra="forbid")
    missionId: str = Field(min_length=1, max_length=128)


TOOLS = {
    "portal.list": ("Read the account's permitted portal context domains.", None),
    "portal.resolve": ("Suggest navigation destinations for a message.", PortalIntent),
    "mission.status": ("Read the status of one owned Guardian mission.", MissionStatus),
}


def _tool_list():
    return [{
        "name": key, "description": description,
        "inputSchema": model.model_json_schema() if model else {"type": "object", "additionalProperties": False},
        "annotations": {"readOnlyHint": True, "destructiveHint": False, "openWorldHint": False},
    } for key, (description, model) in TOOLS.items()]


def _reply(request_id, *, data=None, error=None, status=200):
    body = {"jsonrpc": "2.0", "id": request_id}
    body.update({"result": data} if error is None else {"error": {"code": error[0], "message": error[1]}})
    return JSONResponse(body, status_code=status, headers={"Cache-Control": "private, no-store"})


async def _request_json(request):
    data = bytearray()
    async for part in request.stream():
        data.extend(part)
        if len(data) > MAX_REQUEST:
            raise HTTPException(413, "guardian_mcp_request_too_large")
    return json.loads(data)


def build_guardian_mcp_router(*, require_account_user, portals, missions, limiter, enabled, origin):
    router = APIRouter(prefix="/guardian/mcp", tags=["guardian-mcp"])

    async def run_tool(name, args, user):
        _, model = TOOLS[name]
        if name == "portal.list":
            if args:
                raise ValueError("This tool does not take arguments")
            return {"portals": available_portals(portals, user)}
        parsed = model.model_validate(args)
        if name == "portal.resolve":
            return resolve_portal_intent(parsed.message, user)
        record = await missions.find_one(
            {"owner_id": user["user_id"], "mission_id": parsed.missionId},
            {"_id": 0, "mission_id": 1, "status": 1},
        )
        if record is None:
            return None
        return {"missionId": record["mission_id"], "state": record["status"]}

    @router.post("")
    async def rpc(request: Request, user=Depends(require_account_user)):
        if not enabled:
            raise HTTPException(404, "guardian_mcp_unavailable")
        incoming_origin = request.headers.get("origin")
        if incoming_origin is not None and incoming_origin != origin:
            raise HTTPException(403, "guardian_mcp_origin_denied")
        limiter(f"guardian-mcp:{user['user_id']}", 30, 60)
        version = request.headers.get("MCP-Protocol-Version")
        if version is not None and version not in SUPPORTED:
            raise HTTPException(400, "guardian_mcp_protocol_version_unsupported")
        if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
            raise HTTPException(415, "guardian_mcp_json_required")
        if not {"application/json", "text/event-stream"} <= {
                entry.split(";", 1)[0].strip().lower() for entry in request.headers.get("accept", "").split(",")}:
            raise HTTPException(406, "guardian_mcp_accept_required")
        try:
            message = await _request_json(request)
        except (ValueError, UnicodeError):
            return _reply(None, error=(-32700, "Parse error"), status=400)
        if not isinstance(message, dict) or message.get("jsonrpc") != "2.0" or not isinstance(message.get("method"), str):
            return _reply(None, error=(-32600, "Invalid Request"), status=400)
        method, request_id = message["method"], message.get("id")
        if "id" not in message:
            return Response(status_code=202 if method == "notifications/initialized" else 400)
        if type(request_id) not in (str, int):
            return _reply(None, error=(-32600, "Invalid Request"), status=400)
        params = message.get("params", {})
        if not isinstance(params, dict):
            return _reply(request_id, error=(-32602, "Invalid params"), status=400)
        if method == "initialize":
            requested = params.get("protocolVersion")
            if not isinstance(requested, str):
                return _reply(request_id, error=(-32602, "Invalid params"))
            return _reply(request_id, data={"protocolVersion": requested if requested in SUPPORTED else CURRENT,
                                            "capabilities": {"tools": {}},
                                            "serverInfo": {"name": "STAARWAARDD Guardian", "version": "1.0.0"}})
        if method == "ping":
            return _reply(request_id, data={})
        if method == "tools/list":
            return _reply(request_id, data={"tools": _tool_list()})
        if method != "tools/call":
            return _reply(request_id, error=(-32601, "Method not found"))
        name, args = params.get("name"), params.get("arguments", {})
        if not isinstance(name, str) or name not in TOOLS or not isinstance(args, dict):
            return _reply(request_id, error=(-32602, "Invalid tool or arguments"))
        try:
            result = await run_tool(name, args, user)
        except (ValidationError, ValueError):
            return _reply(request_id, error=(-32602, "Invalid tool arguments"))
        if result is None:
            return _reply(request_id, data={"isError": True,
                                           "content": [{"type": "text", "text": "Mission unavailable"}]})
        return _reply(request_id, data={"structuredContent": result, "isError": False,
                                       "content": [{"type": "text", "text": json.dumps(result)}]})

    return router
