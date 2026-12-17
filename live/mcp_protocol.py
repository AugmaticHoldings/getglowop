"""GLOW Ops MCP JSON-RPC surface (HTTP). Auth = partner MCP API key; data scoped to partner businesses."""
from __future__ import annotations

import json
import sqlite3
from typing import Any, Callable

import device_groups
import executive
from db import list_devices, reporting_trend
from partners import list_partner_businesses, partner_may_access
from score import decide_device

TOOLS: list[dict[str, Any]] = [
    {
        "name": "glowops_list_businesses",
        "description": "List customer businesses this partner MCP key can access. Never returns other partners' tenants.",
        "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
    },
    {
        "name": "glowops_fleet_summary",
        "description": "Processed fleet totals for one business. Pass groupId to process that group. Omit it, or pass \"all\", for every device. Returns counts, calls, average GLOW Score, and up to 25 devices that need attention.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "businessId": {"type": "string", "description": "Customer business / tenant id"},
                "groupId": {"type": "string", "description": "A device group id, or all. Omit for every device."},
            },
            "required": ["businessId"],
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_list_groups",
        "description": "List logical device groups in one business. Each group has a name and the device ids in it. A device may be in more than one group.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "businessId": {"type": "string"},
            },
            "required": ["businessId"],
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_list_devices",
        "description": "List scored devices for one business. Optional filter by lifecycle call and by one device group. Omit groupId for every device.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "businessId": {"type": "string"},
                "groupId": {"type": "string", "description": "A device group id. Omit for every device."},
                "call": {
                    "type": "string",
                    "enum": ["keep", "repair", "redeploy", "refresh", "recycle", "ghost"],
                },
                "limit": {"type": "integer", "minimum": 1, "maximum": 500},
            },
            "required": ["businessId"],
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_get_device",
        "description": "Get one device row by id or serial within an allowed business.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "businessId": {"type": "string"},
                "deviceId": {"type": "string"},
                "serialNumber": {"type": "string"},
            },
            "required": ["businessId"],
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_score_device",
            "description": "Score a hypothetical or pasted device object with GLOW Ops lifecycle rules (no persist).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "device": {"type": "object", "description": "Fleet device fields (Graph/Intune-shaped OK)"},
            },
            "required": ["device"],
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_executive_brief",
        "description": "Read-only CTO/executive brief across the businesses this key can access (or one business). Includes KPI cards, cost plan, refresh queue, risk exposure, coverage gaps, and deep-link suggested actions.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "businessId": {"type": "string", "description": "Optional business id; omit for the full portfolio."},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_trends",
        "description": "Read-only reporting trend (devices reported and agent check-ins per day) for one business or every allowed business.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "businessId": {"type": "string", "description": "Optional business id; omit for all allowed businesses."},
                "days": {"type": "integer", "minimum": 1, "maximum": 90, "description": "Lookback window in days (default 30)."},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_search_devices",
        "description": "Read-only search across allowed businesses by device name, model, serial, user, business name, call, or rationale. Optionally filter by lifecycle call or businessId.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Free-text search terms."},
                "businessId": {"type": "string", "description": "Optional business id to narrow the search."},
                "call": {
                    "type": "string",
                    "enum": ["keep", "repair", "redeploy", "refresh", "recycle", "ghost"],
                },
                "limit": {"type": "integer", "minimum": 1, "maximum": 100},
            },
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_alert_history",
        "description": "Read-only list of configured alert rules and recent alert delivery history for allowed businesses.",
        "inputSchema": {
            "type": "object",
            "properties": {},
            "additionalProperties": False,
        },
    },
    {
        "name": "glowops_ask",
        "description": "Read-only grounded Q&A over allowed fleet data. Answers refresh, exposure, savings, audit readiness, trends, alert history, device search, and KPI explanations with cited numbers. Every call is audited.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "question": {"type": "string", "description": "Natural-language portfolio question."},
                "businessId": {"type": "string", "description": "Optional business id to narrow the answer."},
                "kpi": {"type": "string", "description": "Optional KPI id for Explain-this style answers."},
            },
            "required": ["question"],
            "additionalProperties": False,
        },
    },
]


def _tool_result(payload: Any, is_error: bool = False) -> dict[str, Any]:
    text = payload if isinstance(payload, str) else json.dumps(payload, default=str, indent=2)
    return {"content": [{"type": "text", "text": text}], "isError": is_error}


def _deny() -> dict[str, Any]:
    return _tool_result({"error": "forbidden", "message": "Business not assigned to this partner."}, True)


# Tools that only read data. A "read" key may call these; a "full" key may call
# all tools, including any write tool added later.
READ_TOOLS = {
    "glowops_list_businesses",
    "glowops_fleet_summary",
    "glowops_list_groups",
    "glowops_list_devices",
    "glowops_get_device",
    "glowops_score_device",
    "glowops_executive_brief",
    "glowops_trends",
    "glowops_search_devices",
    "glowops_alert_history",
    "glowops_ask",
}


def _scope_allows(partner: dict[str, Any], tool: str) -> bool:
    scope = str(partner.get("scopes") or "read").strip().lower()
    if scope == "full":
        return True
    return tool in READ_TOOLS


def _selected_businesses(partner: dict[str, Any]) -> set[str] | None:
    """None means every business on the partner account is allowed."""
    mode = str(partner.get("accountScope") or "all").strip().lower()
    if mode != "selected":
        return None
    ids = partner.get("businessIds") or []
    if isinstance(ids, str):
        ids = [x.strip() for x in ids.split(",") if x.strip()]
    return {str(x) for x in ids if str(x).strip()}


def _allowed_businesses(conn: sqlite3.Connection, partner: dict[str, Any]) -> list[dict[str, Any]]:
    rows = list_partner_businesses(conn, partner["id"])
    selected = _selected_businesses(partner)
    if selected is None:
        return rows
    return [row for row in rows if str(row.get("business_id")) in selected]


def _may_access(conn: sqlite3.Connection, partner: dict[str, Any], business_id: str) -> bool:
    if not partner_may_access(conn, partner["id"], business_id):
        return False
    selected = _selected_businesses(partner)
    return selected is None or business_id in selected


def _scope_deny(tool: str) -> dict[str, Any]:
    return _tool_result(
        {
            "error": "forbidden",
            "message": f"This MCP key is read-only and cannot call {tool}. Create a full-access key in Settings → Connect to MCP.",
        },
        True,
    )


def handle_tool(
    conn: sqlite3.Connection,
    partner: dict[str, Any],
    name: str,
    arguments: dict[str, Any] | None,
) -> dict[str, Any]:
    args = arguments or {}
    partner_id = partner["id"]

    if not _scope_allows(partner, name):
        return _scope_deny(name)

    if name == "glowops_list_businesses":
        return _tool_result({"partnerId": partner_id, "businesses": _allowed_businesses(conn, partner)})

    if name == "glowops_fleet_summary":
        biz = str(args.get("businessId") or "")
        if not _may_access(conn, partner, biz):
            return _deny()
        group_id = str(args.get("groupId") or "").strip() or None
        try:
            return _tool_result(device_groups.process_scope(conn, biz, group_id))
        except device_groups.StoreNotReady:
            return _tool_result(
                {"error": "not_ready", "message": "Device groups are not live yet. Apply migration 05."},
                True,
            )
        except device_groups.GroupError as exc:
            return _tool_result({"error": "not_found", "message": str(exc)}, True)

    if name == "glowops_list_groups":
        biz = str(args.get("businessId") or "")
        if not _may_access(conn, partner, biz):
            return _deny()
        ready = device_groups.store_ready(conn)
        groups = device_groups.all_groups(conn, biz)
        return _tool_result(
            {
                "businessId": biz,
                "storageReady": ready,
                "groups": [
                    {
                        "id": g["id"],
                        "name": g["name"],
                        "deviceCount": len(g["deviceIds"]),
                        "deviceIds": g["deviceIds"],
                        "builtin": bool(g.get("builtin")),
                        "readonly": bool(g.get("readonly")),
                    }
                    for g in groups
                ],
            }
        )

    if name == "glowops_list_devices":
        biz = str(args.get("businessId") or "")
        if not _may_access(conn, partner, biz):
            return _deny()
        group_id = str(args.get("groupId") or "").strip()
        group_name = None
        try:
            rows, group = device_groups.members_or_all(conn, biz, group_id or None)
        except device_groups.StoreNotReady:
            return _tool_result(
                {"error": "not_ready", "message": "Device groups are not live yet. Apply migration 05."},
                True,
            )
        except device_groups.GroupError as exc:
            return _tool_result({"error": "not_found", "message": str(exc)}, True)
        if group:
            group_name = group["name"]
            group_id = group["id"]
        else:
            group_id = None
        call = args.get("call")
        if call:
            rows = [r for r in rows if (r.get("call_label") or "") == call]
        limit = int(args.get("limit") or 100)
        limit = max(1, min(500, limit))
        slim = [
            {
                "id": r.get("id"),
                "deviceName": r.get("device_name"),
                "model": r.get("model"),
                "serialNumber": r.get("serial_number"),
                "call": r.get("call_label"),
                "glowScore": r.get("glow_score"),
                "ageYears": r.get("age_years"),
                "checkInDays": r.get("check_in_days"),
                "complianceState": r.get("compliance_state"),
                "rationale": r.get("rationale"),
            }
            for r in rows[:limit]
        ]
        return _tool_result(
            {
                "businessId": biz,
                "scope": "group" if group_id else "all",
                "groupId": group_id,
                "groupName": group_name,
                "count": len(slim),
                "devices": slim,
            }
        )

    if name == "glowops_get_device":
        biz = str(args.get("businessId") or "")
        if not _may_access(conn, partner, biz):
            return _deny()
        device_id = args.get("deviceId")
        serial = args.get("serialNumber")
        rows = list_devices(conn, biz)
        match = None
        for r in rows:
            if device_id and r.get("id") == device_id:
                match = r
                break
            if serial and (r.get("serial_number") or "") == serial:
                match = r
                break
        if not match:
            return _tool_result({"error": "not_found"}, True)
        return _tool_result(dict(match))

    if name == "glowops_score_device":
        device = args.get("device") or {}
        if not isinstance(device, dict):
            return _tool_result({"error": "device object required"}, True)
        return _tool_result({"decision": decide_device(device)})

    if name == "glowops_executive_brief":
        biz = str(args.get("businessId") or "").strip() or None
        if biz and not _may_access(conn, partner, biz):
            return _deny()
        allowed = {str(b.get("business_id")) for b in _allowed_businesses(conn, partner) if b.get("business_id")}
        brief = executive.mcp_executive_brief(
            conn, partner, business_id=biz, allowed_ids=allowed
        )
        if brief is None:
            return _deny()
        return _tool_result(brief)

    if name == "glowops_trends":
        biz = str(args.get("businessId") or "").strip()
        if biz and not _may_access(conn, partner, biz):
            return _deny()
        allowed = {str(b.get("business_id")) for b in _allowed_businesses(conn, partner) if b.get("business_id")}
        ids = [biz] if biz else sorted(allowed)
        try:
            days = int(args.get("days") or 30)
        except (TypeError, ValueError):
            days = 30
        days = max(1, min(90, days))
        rows = reporting_trend(conn, ids, days=days)
        return _tool_result(
            {
                "businessId": biz or None,
                "days": days,
                "totals": {
                    "reported": sum(int(r.get("reported") or 0) for r in rows),
                    "checkins": sum(int(r.get("checkins") or 0) for r in rows),
                },
                "trend": rows,
            }
        )

    if name == "glowops_search_devices":
        query = str(args.get("query") or "").strip()
        biz = str(args.get("businessId") or "").strip() or None
        if biz and not _may_access(conn, partner, biz):
            return _deny()
        call = str(args.get("call") or "").strip().lower() or None
        if call and call not in ("keep", "repair", "redeploy", "refresh", "recycle", "ghost"):
            return _tool_result({"error": "invalid call filter"}, True)
        try:
            limit = int(args.get("limit") or 25)
        except (TypeError, ValueError):
            limit = 25
        allowed = {str(b.get("business_id")) for b in _allowed_businesses(conn, partner) if b.get("business_id")}
        matches = executive.search_devices(
            conn,
            partner,
            query,
            business_id=biz,
            call=call,
            limit=limit,
            allowed_ids=allowed,
        )
        if matches is None:
            return _deny()
        return _tool_result({"query": query, "count": len(matches), "devices": matches})

    if name == "glowops_alert_history":
        allowed = {str(b.get("business_id")) for b in _allowed_businesses(conn, partner) if b.get("business_id")}
        return _tool_result(executive.alert_history(conn, partner, allowed_ids=allowed))

    if name == "glowops_ask":
        question = str(args.get("question") or "").strip()
        if not question:
            return _tool_result({"error": "question required"}, True)
        biz = str(args.get("businessId") or "").strip() or None
        if biz and not _may_access(conn, partner, biz):
            return _deny()
        allowed = {str(b.get("business_id")) for b in _allowed_businesses(conn, partner) if b.get("business_id")}
        answer = executive.answer_question(
            conn,
            partner,
            question,
            business_id=biz,
            allowed_ids=allowed,
            kpi=str(args.get("kpi") or ""),
        )
        if answer is None:
            return _deny()
        return _tool_result(answer)

    return _tool_result({"error": f"unknown tool: {name}"}, True)


def handle_mcp_rpc(conn: sqlite3.Connection, partner: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
    """Minimal MCP-compatible JSON-RPC (initialize, tools/list, tools/call, ping)."""
    req_id = body.get("id")
    method = body.get("method") or ""
    params = body.get("params") or {}

    def ok(result: Any) -> dict[str, Any]:
        return {"jsonrpc": "2.0", "id": req_id, "result": result}

    def err(code: int, message: str) -> dict[str, Any]:
        return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}

    if method in ("initialize", "notifications/initialized"):
        if method == "notifications/initialized":
            return {"jsonrpc": "2.0", "id": req_id, "result": {}}
        return ok(
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {
                    "name": "glowops-partner-mcp",
                    "version": "0.1.0",
                    "partnerId": partner["id"],
                },
            }
        )

    if method in ("ping", "notifications/ping"):
        return ok({})

    if method == "tools/list":
        return ok({"tools": TOOLS})

    if method == "tools/call":
        name = params.get("name") or ""
        arguments = params.get("arguments") or {}
        if not isinstance(arguments, dict):
            arguments = {}
        result = handle_tool(conn, partner, name, arguments)
        return ok(result)

    if method == "resources/list":
        return ok({"resources": []})

    return err(-32601, f"Method not found: {method}")


# For typing consumers
ToolHandler = Callable[[sqlite3.Connection, dict[str, Any], str, dict[str, Any] | None], dict[str, Any]]
