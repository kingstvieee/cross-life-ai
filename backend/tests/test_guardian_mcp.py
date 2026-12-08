"""Check opt-in MCP discovery and tenant-scoped read-only calls."""
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient

from guardian_mcp import CURRENT, build_guardian_mcp_router


class Missions:
    async def find_one(self, query, projection):
        if query == {"owner_id": "alice", "mission_id": "fixture"}:
            return {"mission_id": "fixture", "status": "completed"}
        return None


def test_scoped_read_only_mcp_tools():
    app = FastAPI()
    active = {"alice", "bob"}

    async def account(authorization: str | None = Header(None)):
        actor = (authorization or "").removeprefix("Bearer ")
        if actor not in active:
            raise HTTPException(401)
        return {"user_id": actor, "portals_enabled": ["work"],
                "portal_privacy": {"work": {"access": actor == "alice"}}}

    app.include_router(build_guardian_mcp_router(
        require_account_user=account, portals=[{"id": "work"}], missions=Missions(),
        limiter=lambda *_: None, enabled=True, origin="https://app.fixture.test",
    ))
    path = "/guardian/mcp"
    with TestClient(app) as http:
        def rpc(method, params=None, token="alice", extra=None):
            headers = {"Accept": "application/json, text/event-stream",
                       "Authorization": f"Bearer {token}", "MCP-Protocol-Version": CURRENT}
            return http.post(path, headers={**headers, **(extra or {})},
                             json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}})

        assert rpc("initialize", {"protocolVersion": CURRENT}).json()["result"]["protocolVersion"] == CURRENT
        assert rpc("tools/list", token="unknown").status_code == 401
        assert rpc("tools/list", extra={"Origin": "https://outside.fixture.test"}).status_code == 403
        tools = rpc("tools/list").json()["result"]["tools"]
        assert {tool["name"] for tool in tools} == {"portal.list", "portal.resolve", "mission.status"}
        assert all(tool["annotations"]["readOnlyHint"] for tool in tools)
        listed = rpc("tools/call", {"name": "portal.list"}).json()["result"]["structuredContent"]
        assert listed["portals"] == [{"id": "work"}]
        located = rpc("tools/call", {"name": "portal.resolve", "arguments": {"message": "STAAR Work"}}).json()["result"]
        assert located["structuredContent"]["candidates"][0]["world"] == "work"
        assert located["structuredContent"]["actionAuthorized"] is False
        spec = {"name": "mission.status", "arguments": {"missionId": "fixture"}}
        assert rpc("tools/call", spec).json()["result"]["structuredContent"]["state"] == "completed"
        assert rpc("tools/call", spec, token="bob").json()["result"]["isError"] is True
        assert rpc("tools/call", {**spec, "arguments": {"missionId": "fixture", "owner_id": "alice"}},
                   token="bob").json()["error"]["code"] == -32602
        active.remove("alice")
        assert rpc("tools/call", spec).status_code == 401
