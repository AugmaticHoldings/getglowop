"""Executive overview and grounded Ask-AI data for the partner console.

Everything in this module is **read-only** and tenant-scoped. Callers pass the
partner principal (the same dict used by ``/api/partner/*``) and we resolve the
businesses the partner may read through ``list_partner_businesses`` +
``partner_can(..., "devices.read")``. ``allowed_ids`` lets the partner MCP key
surface further narrow that list to its selected accounts.

Answers are deterministic and cite numbers computed from the live database
(``db.list_devices`` / ``score.fleet_impact`` / ``cost_model`` / ``alerts`` /
``db.reporting_trend``). No external model is called, so no fleet data leaves
the service. Every Ask AI query is audited to ``audit_events``.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any

import cost_model
from db import business_activity, list_devices, reporting_trend
from partners import list_partner_businesses, partner_may_access
from rbac import partner_can
from score import fleet_impact

AT_RISK_CALLS = ("recycle", "refresh", "ghost", "repair", "redeploy")
CALL_ORDER = ("keep", "repair", "redeploy", "refresh", "recycle", "ghost")
CALL_LABELS = {
    "keep": "Keep",
    "repair": "Repair",
    "redeploy": "Redeploy",
    "refresh": "Refresh",
    "recycle": "Recycle",
    "ghost": "Ghost",
}
CALL_RANK = {name: i for i, name in enumerate(AT_RISK_CALLS)}

QUICK_PROMPTS = [
    {
        "id": "refresh",
        "label": "What should I refresh this quarter?",
        "question": "What should I refresh this quarter?",
    },
    {
        "id": "exposure",
        "label": "Where are we overexposed?",
        "question": "Where are we overexposed?",
    },
    {
        "id": "savings",
        "label": "What's our projected savings?",
        "question": "What's our projected savings?",
    },
    {
        "id": "audit",
        "label": "Which devices need attention before audit?",
        "question": "Which devices need attention before audit?",
    },
]


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_dt(value: Any) -> datetime | None:
    if not value:
        return None
    if isinstance(value, datetime):
        dt = value
    else:
        raw = str(value).strip()
        if not raw:
            return None
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _money(value: Any) -> float:
    try:
        return round(float(value or 0), 2)
    except (TypeError, ValueError):
        return 0.0


def _fmt_money(value: Any) -> str:
    amount = _money(value)
    if abs(amount - round(amount)) < 0.005:
        return f"${int(round(amount)):,}"
    return f"${amount:,.2f}"


def _fmt_int(value: Any) -> str:
    try:
        return f"{int(round(float(value or 0))):,}"
    except (TypeError, ValueError):
        return "0"


def _esc(value: Any) -> str:
    return (
        str(value if value is not None else "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _partner_link(view: str, **extra: Any) -> str:
    params = [f"view={view}"]
    for key, value in extra.items():
        if value not in (None, ""):
            params.append(f"{key}={value}")
    return "/partner/?" + "&".join(params)


def _biz_link(business_id: str) -> str:
    return f"/app/?from=partner&view=fleet&tenant={business_id}"


def _status_for(first: Any, last: Any, device_count: int) -> tuple[str, str]:
    last_dt = _parse_dt(last)
    first_dt = _parse_dt(first)
    now = datetime.now(timezone.utc)
    if device_count <= 0 and not last_dt:
        return "none", "Not deployed"
    if last_dt and (now - last_dt) > timedelta(days=7):
        days = max(1, (now - last_dt).days)
        return "stale", f"Stale · quiet {days} days"
    base = first_dt or last_dt or now
    day = max(1, (now - base).days + 1)
    if day < 30:
        return "collecting", f"Collecting · day {day} of 30"
    return "ready", "Report ready"


def accessible_businesses(
    conn,
    partner: dict[str, Any],
    *,
    business_id: str | None = None,
    allowed_ids: set[str] | None = None,
) -> list[dict[str, Any]]:
    """Businesses this principal may read. Never returns another partner's rows."""
    partner_id = str(partner.get("id") or "")
    if not partner_id:
        return []
    rows = list_partner_businesses(conn, partner_id)
    wanted = str(business_id or "").strip()
    out: list[dict[str, Any]] = []
    for row in rows:
        bid = str(row.get("business_id") or "")
        if not bid:
            continue
        if wanted and bid != wanted:
            continue
        if allowed_ids is not None and bid not in allowed_ids:
            continue
        if not partner_may_access(conn, partner_id, bid):
            continue
        if not partner_can(conn, partner_id, bid, "devices.read"):
            continue
        out.append(row)
    return out


def _device_sort_key(row: dict[str, Any]) -> tuple:
    call = str(row.get("call_label") or row.get("call") or "keep").lower()
    score = row.get("glow_score")
    return (
        CALL_RANK.get(call, 9),
        score if score is not None else 101,
        -float(row.get("age_years") or 0),
        str(row.get("businessName") or ""),
        str(row.get("device_name") or row.get("deviceName") or ""),
    )


def _slim_device(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row.get("id") or "",
        "businessId": row.get("businessId") or row.get("tenant_id") or "",
        "businessName": row.get("businessName") or "",
        "deviceName": row.get("device_name") or row.get("deviceName") or row.get("serial_number") or row.get("id") or "Device",
        "model": row.get("model") or "",
        "manufacturer": row.get("manufacturer") or "",
        "serial": row.get("serial_number") or "",
        "operatingSystem": row.get("operating_system") or "",
        "user": row.get("user_upn") or "",
        "call": row.get("call_label") or row.get("call") or "keep",
        "glowScore": row.get("glow_score"),
        "ageYears": row.get("age_years"),
        "checkInDays": row.get("check_in_days"),
        "batteryHealth": row.get("battery_health"),
        "warrantyEnd": _iso(row.get("warranty_end")),
        "complianceState": row.get("compliance_state") or "",
        "rationale": row.get("rationale") or "",
    }


def _age_buckets(devices: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets = [
        ("0-2 years", 0, 2),
        ("3-4 years", 3, 4),
        ("5-6 years", 5, 6),
        ("7+ years", 7, 99),
    ]
    out = [{"label": label, "count": 0} for label, _, _ in buckets]
    unknown = 0
    for d in devices:
        age = d.get("ageYears")
        if age in (None, ""):
            unknown += 1
            continue
        try:
            age_f = float(age)
        except (TypeError, ValueError):
            unknown += 1
            continue
        placed = False
        for i, (_, lo, hi) in enumerate(buckets):
            if lo <= age_f <= hi:
                out[i]["count"] += 1
                placed = True
                break
        if not placed:
            out[-1]["count"] += 1
    return out + [{"label": "Unknown", "count": unknown}] if unknown else out


def _refresh_items(
    devices: list[dict[str, Any]], assumptions: dict[str, Any]
) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    for d in devices:
        if str(d.get("call") or "").lower() != "refresh":
            continue
        row = dict(d)
        row["call_label"] = "refresh"
        cost = cost_model.device_cost(row, assumptions)
        items.append(
            {
                **d,
                "replacementCost": _money(cost.get("replacement")),
                "plannedCost": _money(cost.get("planned")),
            }
        )
    items.sort(
        key=lambda r: (
            -float(r.get("plannedCost") or 0),
            -float(r.get("ageYears") or 0),
            str(r.get("businessName") or ""),
            str(r.get("deviceName") or ""),
        )
    )
    return items


def _attention_reasons(d: dict[str, Any]) -> list[str]:
    reasons: list[str] = []
    call = str(d.get("call") or "").lower()
    if call in AT_RISK_CALLS:
        reasons.append(f"{CALL_LABELS.get(call, call)} call")
    try:
        check_days = int(d.get("checkInDays")) if d.get("checkInDays") not in (None, "") else None
    except (TypeError, ValueError):
        check_days = None
    if check_days is not None and check_days >= 7:
        reasons.append(f"quiet {check_days} days")
    battery = d.get("batteryHealth")
    try:
        battery_f = float(battery) if battery not in (None, "") else None
    except (TypeError, ValueError):
        battery_f = None
    if battery_f is not None and battery_f < 70:
        reasons.append(f"battery {round(battery_f)}%")
    compliance = str(d.get("complianceState") or "").strip().lower()
    if compliance and compliance not in ("compliant",):
        reasons.append(f"compliance {compliance}")
    return reasons


def _alert_summary(conn, partner_id: str) -> dict[str, Any]:
    try:
        from alerts import list_state

        state = list_state(conn, partner_id)
    except Exception:
        return {"rules": [], "deliveries": [], "ruleCount": 0, "enabledRuleCount": 0}
    rules = [
        {
            "id": r.get("id"),
            "name": r.get("name"),
            "businessId": r.get("businessId") or "",
            "metric": r.get("metric"),
            "operator": r.get("operator"),
            "threshold": r.get("threshold"),
            "enabled": bool(r.get("enabled")),
            "channelIds": r.get("channelIds") or [],
        }
        for r in (state.get("rules") or [])
    ]
    deliveries = [
        {
            "id": d.get("id"),
            "ruleId": d.get("ruleId"),
            "businessId": d.get("businessId") or "",
            "kind": d.get("kind"),
            "target": d.get("target"),
            "status": d.get("status"),
            "detail": (d.get("detail") or "")[:240],
            "createdAt": d.get("createdAt"),
        }
        for d in (state.get("deliveries") or [])[:25]
    ]
    return {
        "rules": rules,
        "deliveries": deliveries,
        "ruleCount": len(rules),
        "enabledRuleCount": len([r for r in rules if r.get("enabled")]),
    }


def build_overview(
    conn,
    partner: dict[str, Any],
    *,
    business_id: str | None = None,
    allowed_ids: set[str] | None = None,
) -> dict[str, Any]:
    """Computer the full executive overview for the scoped portfolio."""
    businesses = accessible_businesses(
        conn, partner, business_id=business_id, allowed_ids=allowed_ids
    )
    all_devices: list[dict[str, Any]] = []
    business_rows: list[dict[str, Any]] = []
    cost_inputs: list[dict[str, Any]] = []
    totals = {
        "deviceCount": 0,
        "byCall": {call: 0 for call in CALL_ORDER},
        "glow_sum": 0,
        "glow_n": 0,
        "manufacturingKgOnBooks": 0.0,
        "glowOpKg": 0.0,
        "glowOpGallons": 0.0,
        "ghostCount": 0,
        "repairCount": 0,
        "avoidablePurchasesIfExtended": 0,
        "age_min": None,
        "age_max": None,
    }

    for b in businesses:
        bid = str(b.get("business_id") or "")
        bname = str(b.get("business_name") or bid)
        rows = list_devices(conn, bid)
        impact = fleet_impact(rows)
        cost = cost_model.compute(rows)
        try:
            activity = business_activity(conn, bid)
        except Exception:
            activity = {"firstCheckIn": None, "lastCheckIn": None}
        status, status_label = _status_for(
            activity.get("firstCheckIn"), activity.get("lastCheckIn"), len(rows)
        )

        for r in rows:
            item = dict(r)
            item["businessId"] = bid
            item["businessName"] = bname
            all_devices.append(item)

        by_call = impact.get("byCall") or {}
        for call in CALL_ORDER:
            totals["byCall"][call] += int(by_call.get(call) or 0)
        device_count = int(impact.get("deviceCount") or 0)
        totals["deviceCount"] += device_count
        totals["manufacturingKgOnBooks"] += float(impact.get("manufacturingKgOnBooks") or 0)
        totals["glowOpKg"] += float(impact.get("glowOpKg") or impact.get("glowNextKg") or 0)
        totals["glowOpGallons"] += float(impact.get("glowOpGallons") or 0)
        totals["ghostCount"] += int(impact.get("ghostCount") or 0)
        totals["repairCount"] += int(impact.get("repairBeforeReplaceCount") or 0)
        totals["avoidablePurchasesIfExtended"] += int(impact.get("avoidablePurchasesIfExtended") or 0)
        avg_glow = impact.get("avgGlowScore")
        if avg_glow is not None and device_count:
            totals["glow_sum"] += float(avg_glow) * device_count
            totals["glow_n"] += device_count
        for r in rows:
            age = r.get("age_years")
            if age is None or age == "":
                continue
            try:
                age_f = float(age)
            except (TypeError, ValueError):
                continue
            totals["age_min"] = age_f if totals["age_min"] is None else min(totals["age_min"], age_f)
            totals["age_max"] = age_f if totals["age_max"] is None else max(totals["age_max"], age_f)

        at_risk_count = sum(int(by_call.get(c) or 0) for c in AT_RISK_CALLS)
        business_rows.append(
            {
                "businessId": bid,
                "businessName": bname,
                "deviceCount": device_count,
                "avgGlowScore": avg_glow,
                "ghostCount": int(impact.get("ghostCount") or 0),
                "repairCount": int(impact.get("repairBeforeReplaceCount") or 0),
                "atRiskCount": at_risk_count,
                "refreshCount": int(by_call.get("refresh") or 0),
                "recycleCount": int(by_call.get("recycle") or 0),
                "byCall": {call: int(by_call.get(call) or 0) for call in CALL_ORDER},
                "glowOpKg": int(impact.get("glowOpKg") or impact.get("glowNextKg") or 0),
                "glowOpGallons": int(impact.get("glowOpGallons") or 0),
                "firstCheckIn": _iso(activity.get("firstCheckIn")),
                "lastCheckIn": _iso(activity.get("lastCheckIn")),
                "status": status,
                "statusLabel": status_label,
                "plannedSpend": _money(cost.get("plannedSpend")),
                "avoidedSpend": _money(cost.get("avoidedSpend")),
                "replaceAllBaseline": _money(cost.get("replaceAllBaseline")),
                "savingsVsReplaceAll": _money(cost.get("savingsVsReplaceAll")),
                "refreshSpend": _money(cost.get("refreshSpend")),
                "repairSpend": _money(cost.get("repairSpend")),
                "costPerDevice": _money(cost.get("costPerDevice")),
            }
        )
        cost_inputs.append({"businessId": bid, "businessName": bname, "cost": cost})

    cost_portfolio = cost_model.aggregate(cost_inputs)
    assumptions = cost_portfolio.get("assumptions") or cost_model.DEFAULT_ASSUMPTIONS

    devices = [_slim_device(d) for d in all_devices]
    audit_by_biz: dict[str, dict[str, int]] = {}
    for d in devices:
        bid = str(d.get("businessId") or "")
        bucket = audit_by_biz.setdefault(bid, {"noncompliant": 0, "lowBattery": 0, "quiet": 0})
        compliance = str(d.get("complianceState") or "").strip().lower()
        if compliance and compliance != "compliant":
            bucket["noncompliant"] += 1
        try:
            battery = float(d.get("batteryHealth")) if d.get("batteryHealth") not in (None, "") else None
        except (TypeError, ValueError):
            battery = None
        if battery is not None and battery < 70:
            bucket["lowBattery"] += 1
        try:
            quiet_days = int(d.get("checkInDays")) if d.get("checkInDays") not in (None, "") else None
        except (TypeError, ValueError):
            quiet_days = None
        if quiet_days is not None and quiet_days >= 7:
            bucket["quiet"] += 1
    at_risk = sorted(
        [d for d in devices if str(d.get("call") or "").lower() in AT_RISK_CALLS],
        key=lambda d: (
            CALL_RANK.get(str(d.get("call") or "").lower(), 9),
            d.get("glowScore") if d.get("glowScore") is not None else 101,
            str(d.get("businessName") or ""),
            str(d.get("deviceName") or ""),
        ),
    )
    refresh = _refresh_items(devices, assumptions)
    attention = []
    for d in devices:
        reasons = _attention_reasons(d)
        if reasons:
            attention.append({**d, "reasons": reasons})
    attention.sort(
        key=lambda d: (
            -len(d.get("reasons") or []),
            CALL_RANK.get(str(d.get("call") or "").lower(), 9),
            d.get("glowScore") if d.get("glowScore") is not None else 101,
            str(d.get("deviceName") or ""),
        )
    )

    device_count = totals["deviceCount"]
    at_risk_count = sum(totals["byCall"].get(c, 0) for c in AT_RISK_CALLS)
    avg_glow = round(totals["glow_sum"] / totals["glow_n"]) if totals["glow_n"] else None
    healthy = int(totals["byCall"].get("keep") or 0)
    # A business with zero devices is "Not deployed". Do not also count it as
    # stale just because no device has checked in yet.
    undeployed_businesses = [b for b in business_rows if b["status"] == "none" or int(b["deviceCount"]) == 0]
    undeployed_ids = {b["businessId"] for b in undeployed_businesses}
    stale_businesses = [
        b for b in business_rows if b["status"] == "stale" and b["businessId"] not in undeployed_ids
    ]
    compliance_noncompliant = [
        d for d in devices if str(d.get("complianceState") or "").lower() not in ("", "compliant")
    ]
    low_battery = []
    for d in devices:
        battery = d.get("batteryHealth")
        try:
            if battery not in (None, "") and float(battery) < 70:
                low_battery.append(d)
        except (TypeError, ValueError):
            pass
    quiet_devices = []
    for d in devices:
        try:
            if d.get("checkInDays") not in (None, "") and int(d.get("checkInDays")) >= 7:
                quiet_devices.append(d)
        except (TypeError, ValueError):
            pass
    warranty_soon = []
    now = datetime.now(timezone.utc)
    horizon = now + timedelta(days=90)
    for d in devices:
        end = _parse_dt(d.get("warrantyEnd"))
        if end and now <= end <= horizon:
            warranty_soon.append(d)

    # Reporting trend across the scoped businesses (30 days, plus 7-day rollups).
    ids = [str(b.get("business_id") or "") for b in businesses if b.get("business_id")]
    try:
        trend_days = reporting_trend(conn, ids, days=30)
    except Exception:
        trend_days = []
    recent = trend_days[-7:] if trend_days else []
    prior = trend_days[-14:-7] if len(trend_days) >= 14 else []
    trend = {
        "days": trend_days,
        "reportedLast7": sum(int(d.get("reported") or 0) for d in recent),
        "reportedPrior7": sum(int(d.get("reported") or 0) for d in prior),
        "checkinsLast7": sum(int(d.get("checkins") or 0) for d in recent),
        "checkinsPrior7": sum(int(d.get("checkins") or 0) for d in prior),
    }

    alerts = _alert_summary(conn, str(partner.get("id") or ""))
    by_class = cost_portfolio.get("byClass") or []
    top_businesses_by_risk = sorted(
        business_rows,
        key=lambda b: (-int(b["atRiskCount"]), -int(b["deviceCount"]), b["businessName"]),
    )
    top_businesses_by_spend = sorted(
        business_rows,
        key=lambda b: (-float(b["refreshSpend"]), -float(b["plannedSpend"]), b["businessName"]),
    )
    # Portfolio business rows are useful in both orders; default to risk first.
    business_rows_sorted = top_businesses_by_risk

    # Granular decision queue. One or more action cards per business so a
    # 1,000-business portfolio produces hundreds/thousands of individual
    # decisions instead of a handful of portfolio aggregates.
    decisions: list[dict[str, Any]] = []
    for b in business_rows_sorted:
        bid = str(b.get("businessId") or "")
        name = str(b.get("businessName") or bid)
        by_call = b.get("byCall") or {}
        avg_glow_b = b.get("avgGlowScore")
        device_count_b = int(b.get("deviceCount") or 0)
        at_risk_b = int(b.get("atRiskCount") or 0)

        if at_risk_b > 0:
            parts = []
            for call in ("repair", "refresh", "redeploy", "recycle", "ghost"):
                n = int(by_call.get(call) or 0)
                if n:
                    parts.append(f"{_fmt_int(n)} {CALL_LABELS.get(call, call).lower()}")
            breakdown = " · ".join(parts) or "Non-Keep lifecycle calls"
            decisions.append(
                {
                    "id": f"biz:{bid}:lifecycle",
                    "businessId": bid,
                    "businessName": name,
                    "category": "lifecycle",
                    "title": f"{name}: {_fmt_int(at_risk_b)} device{'s' if at_risk_b != 1 else ''} "
                    f"{'need' if at_risk_b != 1 else 'needs'} a lifecycle call",
                    "detail": (
                        f"{breakdown}. Average GLOW {avg_glow_b if avg_glow_b is not None else '—'} "
                        f"across {_fmt_int(device_count_b)} device{'s' if device_count_b != 1 else ''}."
                    ),
                    "impact": f"{_fmt_int(at_risk_b)} at risk",
                    "priority": "high",
                    "href": _biz_link(bid),
                    "actionLabel": "Open fleet",
                    "_weight": at_risk_b,
                }
            )

        refresh_b = int(b.get("refreshCount") or 0)
        if refresh_b > 0:
            spend_b = _money(b.get("refreshSpend"))
            decisions.append(
                {
                    "id": f"biz:{bid}:refresh",
                    "businessId": bid,
                    "businessName": name,
                    "category": "refresh",
                    "title": f"{name}: {_fmt_int(refresh_b)} refresh candidate{'s' if refresh_b != 1 else ''}",
                    "detail": (
                        f"{_fmt_money(spend_b)} planned replacement spend. "
                        f"Review before the next budget cycle."
                    ),
                    "impact": _fmt_money(spend_b),
                    "priority": "high",
                    "href": _partner_link("costs"),
                    "actionLabel": "Open cost structure",
                    "_weight": spend_b,
                }
            )

        if b.get("status") == "none" or device_count_b == 0:
            decisions.append(
                {
                    "id": f"biz:{bid}:coverage",
                    "businessId": bid,
                    "businessName": name,
                    "category": "coverage",
                    "title": f"{name}: not deployed",
                    "detail": "No devices enrolled yet. Deploy the agent or connect Intune to start scoring this account.",
                    "impact": "Coverage gap",
                    "priority": "medium",
                    "href": _biz_link(bid),
                    "actionLabel": "Open account",
                    "_weight": 0,
                }
            )
        elif b.get("status") == "stale":
            decisions.append(
                {
                    "id": f"biz:{bid}:stale",
                    "businessId": bid,
                    "businessName": name,
                    "category": "coverage",
                    "title": f"{name}: stale inventory",
                    "detail": (
                        f"{b.get('statusLabel') or 'Stale'}. Sync Intune or confirm agents are checking in "
                        f"before trusting the next report."
                    ),
                    "impact": "Coverage gap",
                    "priority": "medium",
                    "href": _biz_link(bid),
                    "actionLabel": "Open fleet",
                    "_weight": 0,
                }
            )

        audit_b = audit_by_biz.get(bid) or {}
        audit_total = (
            int(audit_b.get("noncompliant") or 0)
            + int(audit_b.get("lowBattery") or 0)
            + int(audit_b.get("quiet") or 0)
        )
        if audit_total > 0:
            audit_parts = []
            if audit_b.get("noncompliant"):
                audit_parts.append(f"{_fmt_int(audit_b['noncompliant'])} non-compliant")
            if audit_b.get("lowBattery"):
                audit_parts.append(f"{_fmt_int(audit_b['lowBattery'])} low battery (<70%)")
            if audit_b.get("quiet"):
                audit_parts.append(f"{_fmt_int(audit_b['quiet'])} quiet 7d+")
            decisions.append(
                {
                    "id": f"biz:{bid}:audit",
                    "businessId": bid,
                    "businessName": name,
                    "category": "audit",
                    "title": f"{name}: {_fmt_int(audit_total)} audit flag{'s' if audit_total != 1 else ''}",
                    "detail": " · ".join(audit_parts),
                    "impact": f"{_fmt_int(audit_total)} flagged",
                    "priority": "medium",
                    "href": _biz_link(bid),
                    "actionLabel": "Open fleet",
                    "_weight": audit_total,
                }
            )

    if cost_portfolio.get("savingsVsReplaceAll"):
        savings = _money(cost_portfolio.get("savingsVsReplaceAll"))
        decisions.append(
            {
                "id": "portfolio:savings",
                "businessId": "",
                "businessName": "Portfolio",
                "category": "savings",
                "title": "Repair-first savings",
                "detail": (
                    f"Planned spend of {_fmt_money(cost_portfolio.get('plannedSpend'))} vs "
                    f"{_fmt_money(cost_portfolio.get('replaceAllBaseline'))} to replace every device — "
                    f"{_fmt_money(savings)} avoided."
                ),
                "impact": _fmt_money(savings),
                "priority": "medium",
                "href": _partner_link("costs"),
                "actionLabel": "View assumptions",
                "_weight": savings,
            }
        )

    priority_rank = {"high": 0, "medium": 1, "low": 2}
    decisions.sort(
        key=lambda d: (
            priority_rank.get(str(d.get("priority") or ""), 9),
            -float(d.get("_weight") or 0),
            str(d.get("businessName") or ""),
            str(d.get("title") or ""),
        )
    )
    for d in decisions:
        d.pop("_weight", None)
    decision_counts = {
        p: sum(1 for d in decisions if d.get("priority") == p) for p in ("high", "medium", "low")
    }

    headline = (
        f"{_fmt_int(device_count)} devices across {len(businesses)} business"
        f"{'es' if len(businesses) != 1 else ''}. Average GLOW {avg_glow if avg_glow is not None else '—'}; "
        f"{_fmt_int(at_risk_count)} at risk ({round((at_risk_count / device_count) * 100) if device_count else 0}%). "
        f"Planned spend {_fmt_money(cost_portfolio.get('plannedSpend'))} with "
        f"{_fmt_money(cost_portfolio.get('savingsVsReplaceAll'))} saved vs replace-all."
    )

    kpis = [
        {
            "id": "accounts",
            "label": "Accounts",
            "value": len(businesses),
            "display": _fmt_int(len(businesses)),
            "sub": f"{len(undeployed_businesses)} not deployed",
            "explainPrompt": "Explain the accounts KPI.",
            "href": _partner_link("accounts"),
        },
        {
            "id": "devices",
            "label": "Devices",
            "value": device_count,
            "display": _fmt_int(device_count),
            "sub": f"{len(attention)} flagged for attention",
            "explainPrompt": "Explain the devices KPI.",
            "href": _partner_link("accounts"),
        },
        {
            "id": "avg_glow",
            "label": "Average GLOW",
            "value": avg_glow,
            "display": str(avg_glow) if avg_glow is not None else "—",
            "sub": f"{_fmt_int(healthy)} keep · {_fmt_int(at_risk_count)} at risk",
            "explainPrompt": "Explain the average GLOW Score KPI.",
            "href": _partner_link("analyze"),
        },
        {
            "id": "at_risk",
            "label": "At risk",
            "value": at_risk_count,
            "display": _fmt_int(at_risk_count),
            "sub": f"{round((at_risk_count / device_count) * 100) if device_count else 0}% of fleet",
            "explainPrompt": "Explain the at-risk KPI.",
            "href": _partner_link("analyze"),
        },
        {
            "id": "planned_spend",
            "label": "Planned spend",
            "value": _money(cost_portfolio.get("plannedSpend")),
            "display": _fmt_money(cost_portfolio.get("plannedSpend")),
            "sub": f"Refresh {_fmt_money(cost_portfolio.get('refreshSpend'))} · Repair {_fmt_money(cost_portfolio.get('repairSpend'))}",
            "explainPrompt": "Explain the planned spend KPI.",
            "href": _partner_link("costs"),
        },
        {
            "id": "avoided_spend",
            "label": "Avoided spend",
            "value": _money(cost_portfolio.get("savingsVsReplaceAll")),
            "display": _fmt_money(cost_portfolio.get("savingsVsReplaceAll")),
            "sub": f"vs {_fmt_money(cost_portfolio.get('replaceAllBaseline'))} replace-all",
            "explainPrompt": "Explain the avoided spend KPI.",
            "href": _partner_link("costs"),
        },
        {
            "id": "glow_op",
            "label": "GLOW OP",
            "value": int(round(totals["glowOpKg"])),
            "display": f"{_fmt_int(totals['glowOpKg'])} kg",
            "sub": f"{_fmt_int(totals['glowOpGallons'])} gal water avoided",
            "explainPrompt": "Explain the GLOW OP KPI.",
            "href": _partner_link("reports"),
        },
        {
            "id": "ghosts",
            "label": "Ghosts",
            "value": int(totals["ghostCount"]),
            "display": _fmt_int(totals["ghostCount"]),
            "sub": f"{_fmt_int(totals['repairCount'])} repair calls",
            "explainPrompt": "Explain the ghosts KPI.",
            "href": _partner_link("analyze"),
        },
    ]

    suggested_actions = [
        {
            "id": "refresh",
            "label": f"Review {len(refresh)} refresh item{'s' if len(refresh) != 1 else ''}",
            "href": _partner_link("costs"),
            "kind": "navigate",
            "requiresConfirm": False,
        },
        {
            "id": "exposure",
            "label": "See risk by business",
            "href": _partner_link("analyze"),
            "kind": "navigate",
            "requiresConfirm": False,
        },
        {
            "id": "alerts",
            "label": "Create an alert condition",
            "href": _partner_link("alerts"),
            "kind": "confirm",
            "requiresConfirm": True,
            "note": "Opening a write workflow; the AI endpoint never changes data without your confirmation.",
        },
        {
            "id": "report",
            "label": "Open portfolio report",
            "href": _partner_link("reports"),
            "kind": "navigate",
            "requiresConfirm": False,
        },
    ]

    scope_businesses = [
        {"businessId": b["businessId"], "businessName": b["businessName"]} for b in business_rows_sorted
    ]

    return {
        "generatedAt": _now_iso(),
        "readOnly": True,
        "scope": {"businessIds": ids, "businesses": scope_businesses},
        "headline": headline,
        "kpis": kpis,
        "byCall": {call: int(totals["byCall"].get(call) or 0) for call in CALL_ORDER},
        "callLabels": CALL_LABELS,
        "healthyCount": healthy,
        "atRiskCount": at_risk_count,
        "deviceCount": device_count,
        "businessCount": len(businesses),
        "avgGlowScore": avg_glow,
        "ghosts": int(totals["ghostCount"]),
        "repairs": int(totals["repairCount"]),
        "glowOpKg": int(round(totals["glowOpKg"])),
        "glowOpGallons": int(round(totals["glowOpGallons"])),
        "manufacturingKgOnBooks": int(round(totals["manufacturingKgOnBooks"])),
        "avoidablePurchasesIfExtended": int(totals["avoidablePurchasesIfExtended"]),
        "ageRange": {
            "min": totals["age_min"],
            "max": totals["age_max"],
        },
        "ageBuckets": _age_buckets(devices),
        "cost": {
            "currency": cost_portfolio.get("currency", "USD"),
            "plannedSpend": _money(cost_portfolio.get("plannedSpend")),
            "avoidedSpend": _money(cost_portfolio.get("avoidedSpend")),
            "replaceAllBaseline": _money(cost_portfolio.get("replaceAllBaseline")),
            "savingsVsReplaceAll": _money(cost_portfolio.get("savingsVsReplaceAll")),
            "repairSpend": _money(cost_portfolio.get("repairSpend")),
            "refreshSpend": _money(cost_portfolio.get("refreshSpend")),
            "costPerDevice": _money(cost_portfolio.get("costPerDevice")),
            "byClass": by_class,
            "assumptions": assumptions,
            "note": cost_portfolio.get("note") or "",
        },
        "refresh": {
            "count": len(refresh),
            "spend": _money(cost_portfolio.get("refreshSpend")),
            "items": refresh[:25],
            "warrantyEndingSoon": len(warranty_soon),
        },
        "risk": {
            "atRiskCount": at_risk_count,
            "topDevices": at_risk[:25],
            "topBusinesses": [
                {
                    "businessId": b["businessId"],
                    "businessName": b["businessName"],
                    "atRiskCount": b["atRiskCount"],
                    "deviceCount": b["deviceCount"],
                    "avgGlowScore": b["avgGlowScore"],
                }
                for b in top_businesses_by_risk[:10]
            ],
            "plannedSpendLeaders": [
                {
                    "businessId": b["businessId"],
                    "businessName": b["businessName"],
                    "refreshSpend": b["refreshSpend"],
                    "plannedSpend": b["plannedSpend"],
                }
                for b in top_businesses_by_spend[:10]
            ],
        },
        "coverage": {
            "staleBusinesses": [
                {"businessId": b["businessId"], "businessName": b["businessName"], "statusLabel": b["statusLabel"]}
                for b in stale_businesses
            ],
            "undeployedBusinesses": [
                {"businessId": b["businessId"], "businessName": b["businessName"], "statusLabel": b["statusLabel"]}
                for b in undeployed_businesses
            ],
            "complianceNoncompliant": len(compliance_noncompliant),
            "lowBattery": len(low_battery),
            "quietDevices": len(quiet_devices),
        },
        "attention": attention[:40],
        "businesses": business_rows_sorted,
        "trend": trend,
        "alerts": alerts,
        "quickPrompts": QUICK_PROMPTS,
        "brief": {
            "headline": headline,
            "decisions": decisions,
            "decisionCount": len(decisions),
            "decisionCounts": decision_counts,
        },
        "suggestedActions": suggested_actions,
    }


# ---------------------------------------------------------------------------
# Audit trail
# ---------------------------------------------------------------------------


def audit_ai_query(
    conn,
    partner_id: str,
    business_id: str,
    action: str,
    meta: dict[str, Any],
) -> dict[str, Any]:
    """Record an AI query in audit_events. Never raises; returns audit status."""
    now = _now_iso()
    is_pg = hasattr(conn, "execute_native")
    meta_sql = "CAST(? AS jsonb)" if is_pg else "?"
    payload = (partner_id, business_id or "", action, json.dumps(meta, default=str), now)
    try:
        row = conn.execute(
            "INSERT INTO audit_events (partner_id, business_id, action, meta, created_at) "
            f"VALUES (?,?,?,{meta_sql},?) RETURNING id",
            payload,
        ).fetchone()
        conn.commit()
        audit_id = None
        if row is not None:
            try:
                audit_id = row[0] if not isinstance(row, dict) else row.get("id")
            except Exception:
                audit_id = None
        return {"action": action, "id": audit_id, "at": now, "recorded": True}
    except Exception:
        try:
            conn.execute(
                "INSERT INTO audit_events (partner_id, business_id, action, meta, created_at) "
                f"VALUES (?,?,?,{meta_sql},?)",
                payload,
            )
            conn.commit()
            return {"action": action, "id": None, "at": now, "recorded": True}
        except Exception:
            return {"action": action, "id": None, "at": now, "recorded": False}


# ---------------------------------------------------------------------------
# Grounded Ask AI
# ---------------------------------------------------------------------------


def _scope_summary(overview: dict[str, Any]) -> str:
    scope = overview.get("scope") or {}
    businesses = scope.get("businesses") or []
    if len(businesses) == 1:
        return businesses[0].get("businessName") or "the selected business"
    return f"{len(businesses)} businesses"


def _highlight(label: str, value: Any, detail: str = "") -> dict[str, str]:
    return {"label": label, "value": str(value), "detail": detail}


def _source_line(overview: dict[str, Any]) -> str:
    return (
        f"Grounded in {_fmt_int(overview.get('deviceCount'))} enrolled device"
        f"{'s' if overview.get('deviceCount') != 1 else ''} across "
        f"{_scope_summary(overview)} (live database, {overview.get('generatedAt', '')[:19].replace('T', ' ')} UTC)."
    )


def _answer_refresh(ov: dict[str, Any]) -> dict[str, Any]:
    refresh = ov.get("refresh") or {}
    items = refresh.get("items") or []
    cost = ov.get("cost") or {}
    by_call = ov.get("byCall") or {}
    lines = []
    bullets = []
    if not items:
        text = (
            "No devices currently carry a Refresh call in this scope. "
            f"{_fmt_int(by_call.get('keep', 0))} devices are Keep and "
            f"{_fmt_int(by_call.get('repair', 0))} are Repair; the next refresh cycle has "
            f"{_fmt_money(cost.get('refreshSpend'))} planned."
        )
    else:
        lead = items[0]
        text = (
            f"{len(items)} device{'s' if len(items) != 1 else ''} in {_scope_summary(ov)} "
            f"currently score Refresh, representing {_fmt_money(refresh.get('spend'))} of planned "
            f"replacement spend. Start with {lead.get('deviceName')} ({lead.get('businessName')}) — "
            f"GLOW {lead.get('glowScore') if lead.get('glowScore') is not None else '—'}, "
            f"age {lead.get('ageYears') if lead.get('ageYears') is not None else '—'}y, "
            f"estimated {_fmt_money(lead.get('replacementCost'))}. "
            "GLOW Ops scores Refresh from device age, battery health, check-in recency, warranty, and compliance; "
            "there is no purchase-quarter calendar on the device record, so this is the current Refresh queue."
        )
        for item in items[:8]:
            bullets.append(
                f"{item.get('deviceName')} · {item.get('businessName')} · "
                f"GLOW {item.get('glowScore') if item.get('glowScore') is not None else '—'} · "
                f"{item.get('ageYears') if item.get('ageYears') is not None else '—'}y · "
                f"{_fmt_money(item.get('replacementCost'))}"
            )
    highlights = [
        _highlight("Refresh devices", len(items), "Current Refresh calls in scope"),
        _highlight("Refresh spend", _fmt_money(refresh.get("spend")), "Planned replacement spend"),
        _highlight("Replace-all baseline", _fmt_money(cost.get("replaceAllBaseline")), "If every device were replaced now"),
        _highlight("Savings vs replace-all", _fmt_money(cost.get("savingsVsReplaceAll")), "Repair-first plan avoids spend"),
    ]
    links = [
        {"label": "Open cost structure", "href": _partner_link("costs")},
        {"label": "Open analytics", "href": _partner_link("analyze")},
    ]
    if items:
        links.append({"label": f"Open {items[0].get('businessName')} fleet", "href": _biz_link(str(items[0].get("businessId") or ""))})
    return {
        "intent": "refresh",
        "title": "Refresh plan",
        "answer": text,
        "highlights": highlights,
        "bullets": bullets,
        "links": links,
        "suggestedActions": [
            {"id": "costs", "label": "Review refresh costs", "href": _partner_link("costs"), "kind": "navigate", "requiresConfirm": False},
            {"id": "ask_exposure", "label": "Ask about overexposure", "question": "Where are we overexposed?", "kind": "ask", "requiresConfirm": False},
            {"id": "alert", "label": "Create a refresh alert", "href": _partner_link("alerts"), "kind": "confirm", "requiresConfirm": True,
             "note": "Write actions require your confirmation in the Alerts screen."},
        ],
    }


def _answer_exposure(ov: dict[str, Any]) -> dict[str, Any]:
    risk = ov.get("risk") or {}
    coverage = ov.get("coverage") or {}
    by_call = ov.get("byCall") or {}
    device_count = int(ov.get("deviceCount") or 0)
    at_risk = int(ov.get("atRiskCount") or 0)
    top_businesses = risk.get("topBusinesses") or []
    top_devices = risk.get("topDevices") or []
    bullets = []
    for b in top_businesses[:5]:
        if int(b.get("atRiskCount") or 0) <= 0:
            continue
        share = round((int(b.get("atRiskCount") or 0) / max(1, int(b.get("deviceCount") or 0))) * 100)
        bullets.append(
            f"{b.get('businessName')} — {b.get('atRiskCount')} of {b.get('deviceCount')} at risk ({share}%)"
        )
    for d in top_devices[:5]:
        bullets.append(
            f"{d.get('deviceName')} · {d.get('businessName')} · {CALL_LABELS.get(str(d.get('call') or '').lower(), d.get('call'))} · "
            f"GLOW {d.get('glowScore') if d.get('glowScore') is not None else '—'}"
        )
    call_bits = ", ".join(
        f"{_fmt_int(by_call.get(c, 0))} {CALL_LABELS.get(c, c).lower()}" for c in AT_RISK_CALLS if by_call.get(c)
    ) or "no at-risk calls"
    concentration = ""
    if top_businesses and int(top_businesses[0].get("atRiskCount") or 0):
        first = top_businesses[0]
        share = round((int(first.get("atRiskCount") or 0) / max(1, at_risk)) * 100) if at_risk else 0
        concentration = (
            f" The largest concentration is {first.get('businessName')} — {first.get('atRiskCount')} devices "
            f"({share}% of all at-risk devices)."
        )
    text = (
        f"{_fmt_int(at_risk)} of {_fmt_int(device_count)} devices are at risk "
        f"({round((at_risk / device_count) * 100) if device_count else 0}% of the fleet): {call_bits}.{concentration} "
        f"Coverage gaps: {len(coverage.get('staleBusinesses') or [])} stale business"
        f"{'es' if len(coverage.get('staleBusinesses') or []) != 1 else ''}, "
        f"{len(coverage.get('undeployedBusinesses') or [])} not deployed, and "
        f"{_fmt_int(coverage.get('complianceNoncompliant', 0))} devices with non-compliant compliance state."
    )
    highlights = [
        _highlight("At risk", _fmt_int(at_risk), f"{round((at_risk / device_count) * 100) if device_count else 0}% of fleet"),
        _highlight("Refresh + recycle", _fmt_int(int(by_call.get("refresh", 0)) + int(by_call.get("recycle", 0))), "Replacement candidates"),
        _highlight("Ghosts", _fmt_int(by_call.get("ghost", 0)), "Missing or unreported devices"),
        _highlight("Stale businesses", len(coverage.get("staleBusinesses") or []), "No check-in for 7+ days"),
    ]
    return {
        "intent": "exposure",
        "title": "Exposure and concentration",
        "answer": text,
        "highlights": highlights,
        "bullets": bullets,
        "links": [
            {"label": "Open analytics", "href": _partner_link("analyze")},
            {"label": "Open alerts", "href": _partner_link("alerts")},
        ],
        "suggestedActions": [
            {"id": "analyze", "label": "Compare businesses", "href": _partner_link("analyze"), "kind": "navigate", "requiresConfirm": False},
            {"id": "alert", "label": "Create risk alert", "href": _partner_link("alerts"), "kind": "confirm", "requiresConfirm": True,
             "note": "Write actions require your confirmation in the Alerts screen."},
        ],
    }


def _answer_savings(ov: dict[str, Any]) -> dict[str, Any]:
    cost = ov.get("cost") or {}
    assumptions = cost.get("assumptions") or {}
    repl = assumptions.get("replacement") or {}
    text = (
        f"Planned lifecycle spend is {_fmt_money(cost.get('plannedSpend'))} "
        f"(refresh {_fmt_money(cost.get('refreshSpend'))}, repair/redeploy {_fmt_money(cost.get('repairSpend'))}). "
        f"Compared with replacing every device ({_fmt_money(cost.get('replaceAllBaseline'))}), the repair-first plan "
        f"avoids {_fmt_money(cost.get('savingsVsReplaceAll'))} (savings vs replace-all); cumulative avoided spend including Keep is "
        f"{_fmt_money(cost.get('avoidedSpend'))}. "
        f"GLOW OP impact is {_fmt_int(ov.get('glowOpKg'))} kg CO2e and {_fmt_int(ov.get('glowOpGallons'))} gallons of water avoided, "
        f"with {_fmt_int(ov.get('manufacturingKgOnBooks'))} kg manufacturing CO2e on the books. "
        "These are transparent planning estimates from device-reported lifecycle calls, not vendor quotes"
        f" (replacement assumptions: laptop {_fmt_money(repl.get('laptop', 1200))}, desktop {_fmt_money(repl.get('desktop', 950))}, "
        f"tablet {_fmt_money(repl.get('tablet', 650))})."
    )
    highlights = [
        _highlight("Planned spend", _fmt_money(cost.get("plannedSpend")), "Next lifecycle cycle"),
        _highlight("Savings vs replace-all", _fmt_money(cost.get("savingsVsReplaceAll")), "Repair-first savings"),
        _highlight("Avoided spend", _fmt_money(cost.get("avoidedSpend")), "Includes Keep programs"),
        _highlight("GLOW OP", f"{_fmt_int(ov.get('glowOpKg'))} kg", f"{_fmt_int(ov.get('glowOpGallons'))} gal water"),
    ]
    return {
        "intent": "savings",
        "title": "Projected savings",
        "answer": text,
        "highlights": highlights,
        "bullets": [
            f"Cost per enrolled device: {_fmt_money(cost.get('costPerDevice'))}",
            f"Avoidable purchases if life is extended: {_fmt_int(ov.get('avoidablePurchasesIfExtended'))}",
            f"Repair calls: {_fmt_int(ov.get('repairs'))} · Ghost devices: {_fmt_int(ov.get('ghosts'))}",
        ],
        "links": [
            {"label": "Open cost structure", "href": _partner_link("costs")},
            {"label": "Open portfolio report", "href": _partner_link("reports")},
        ],
        "suggestedActions": [
            {"id": "costs", "label": "Open cost assumptions", "href": _partner_link("costs"), "kind": "navigate", "requiresConfirm": False},
            {"id": "ask_refresh", "label": "Ask what to refresh", "question": "What should I refresh this quarter?", "kind": "ask", "requiresConfirm": False},
        ],
    }


def _answer_audit(ov: dict[str, Any]) -> dict[str, Any]:
    coverage = ov.get("coverage") or {}
    attention = ov.get("attention") or []
    bullets = []
    for d in attention[:10]:
        reasons = ", ".join(d.get("reasons") or [])
        bullets.append(
            f"{d.get('deviceName')} · {d.get('businessName')} · GLOW "
            f"{d.get('glowScore') if d.get('glowScore') is not None else '—'} · {reasons}"
        )
    text = (
        f"{len(attention)} device{'s' if len(attention) != 1 else ''} have at least one attention flag: "
        f"{_fmt_int(coverage.get('complianceNoncompliant', 0))} non-compliant, "
        f"{_fmt_int(coverage.get('lowBattery', 0))} low battery (<70%), "
        f"{_fmt_int(coverage.get('quietDevices', 0))} quiet for 7+ days, and "
        f"{_fmt_int(ov.get('atRiskCount', 0))} with a non-Keep lifecycle call. "
        "Compliance reflects the last Intune-reported complianceState; blank means the source did not report it."
    )
    highlights = [
        _highlight("Flagged devices", len(attention), "Any audit-readiness reason"),
        _highlight("Non-compliant", _fmt_int(coverage.get("complianceNoncompliant", 0)), "complianceState not compliant"),
        _highlight("Low battery", _fmt_int(coverage.get("lowBattery", 0)), "Battery health under 70%"),
        _highlight("Quiet 7+ days", _fmt_int(coverage.get("quietDevices", 0)), "No recent check-in"),
    ]
    return {
        "intent": "audit",
        "title": "Audit readiness",
        "answer": text,
        "highlights": highlights,
        "bullets": bullets,
        "links": [
            {"label": "Open analytics", "href": _partner_link("analyze")},
            {"label": "Open alerts", "href": _partner_link("alerts")},
        ],
        "suggestedActions": [
            {"id": "alert", "label": "Create compliance alert", "href": _partner_link("alerts"), "kind": "confirm", "requiresConfirm": True,
             "note": "Write actions require your confirmation in the Alerts screen."},
            {"id": "ask_exposure", "label": "Ask about exposure", "question": "Where are we overexposed?", "kind": "ask", "requiresConfirm": False},
        ],
    }


def _answer_explain_kpi(ov: dict[str, Any], question: str, kpi: str = "") -> dict[str, Any] | None:
    q = question.lower()
    target = (kpi or "").strip().lower().replace("-", "_").replace(" ", "_")
    if not target:
        if "average glow" in q or "avg glow" in q or "glow score" in q or re.search(r"\bglow\b", q):
            target = "avg_glow"
        elif "at risk" in q or "at-risk" in q or "at_risk" in q:
            target = "at_risk"
        elif "planned spend" in q or "planned_spend" in q or "planned" in q and "spend" in q:
            target = "planned_spend"
        elif "avoided" in q:
            target = "avoided_spend"
        elif "glow op" in q or "glow_op" in q or "carbon" in q:
            target = "glow_op"
        elif "ghost" in q:
            target = "ghosts"
        elif "accounts" in q:
            target = "accounts"
        elif "device" in q:
            target = "devices"
        elif "healthy" in q:
            target = "healthy"
    explain_rx = re.search(r"\b(explain|why|what drives|drivers?|breakdown)\b", q)
    if not target or not explain_rx:
        return None

    cost = ov.get("cost") or {}
    by_call = ov.get("byCall") or {}
    businesses = ov.get("businesses") or []
    buckets = ov.get("ageBuckets") or []
    top_devices = (ov.get("risk") or {}).get("topDevices") or []
    if target == "avg_glow":
        low = sorted(
            [d for d in top_devices if d.get("glowScore") is not None],
            key=lambda d: d.get("glowScore"),
        )[:5]
        text = (
            f"Average GLOW is {ov.get('avgGlowScore') if ov.get('avgGlowScore') is not None else '—'} across "
            f"{_fmt_int(ov.get('deviceCount'))} devices. The score is a 0–100 blend of device age, battery health, "
            "check-in recency, warranty, and compliance; missing facts are left out rather than counted against the device. "
            f"Call mix: {_fmt_int(by_call.get('keep', 0))} Keep, {_fmt_int(by_call.get('repair', 0))} Repair, "
            f"{_fmt_int(by_call.get('refresh', 0))} Refresh, {_fmt_int(by_call.get('recycle', 0))} Recycle, "
            f"{_fmt_int(by_call.get('ghost', 0))} Ghost."
        )
        bullets = [
            f"{d.get('deviceName')} ({d.get('businessName')}) — GLOW {d.get('glowScore')}, {CALL_LABELS.get(str(d.get('call') or '').lower(), d.get('call'))}"
            for d in low
        ]
        return {
            "intent": "explain_kpi",
            "title": "Why average GLOW is where it is",
            "answer": text,
            "highlights": [
                _highlight("Average GLOW", ov.get("avgGlowScore") if ov.get("avgGlowScore") is not None else "—", "Across enrolled devices"),
                _highlight("Keep", _fmt_int(by_call.get("keep", 0)), "Healthy devices"),
                _highlight("At risk", _fmt_int(ov.get("atRiskCount", 0)), "Non-Keep calls"),
            ],
            "bullets": bullets,
            "links": [{"label": "Open analytics", "href": _partner_link("analyze")}],
            "suggestedActions": [
                {"id": "exposure", "label": "Ask about exposure", "question": "Where are we overexposed?", "kind": "ask", "requiresConfirm": False}
            ],
        }
    if target == "at_risk":
        text = (
            f"{_fmt_int(ov.get('atRiskCount', 0))} devices are at risk because they carry Repair, Redeploy, Refresh, "
            f"Recycle, or Ghost calls. Drivers: {_fmt_int(by_call.get('repair', 0))} Repair, "
            f"{_fmt_int(by_call.get('refresh', 0))} Refresh, {_fmt_int(by_call.get('recycle', 0))} Recycle, "
            f"{_fmt_int(by_call.get('ghost', 0))} Ghost, {_fmt_int(by_call.get('redeploy', 0))} Redeploy."
        )
        bullets = [
            f"{d.get('deviceName')} ({d.get('businessName')}) — {CALL_LABELS.get(str(d.get('call') or '').lower(), d.get('call'))}, GLOW {d.get('glowScore') if d.get('glowScore') is not None else '—'}"
            for d in top_devices[:6]
        ]
        return {
            "intent": "explain_kpi",
            "title": "What drives the at-risk count",
            "answer": text,
            "highlights": [
                _highlight("At risk", _fmt_int(ov.get("atRiskCount", 0)), "Non-Keep calls"),
                _highlight("Repair", _fmt_int(by_call.get("repair", 0)), "Worn part, rest sound"),
                _highlight("Refresh", _fmt_int(by_call.get("refresh", 0)), "Replacement candidate"),
                _highlight("Ghost", _fmt_int(by_call.get("ghost", 0)), "Missing / unreported"),
            ],
            "bullets": bullets,
            "links": [{"label": "Open analytics", "href": _partner_link("analyze")}],
            "suggestedActions": [
                {"id": "audit", "label": "Ask about audit items", "question": "Which devices need attention before audit?", "kind": "ask", "requiresConfirm": False}
            ],
        }
    if target in ("planned_spend", "avoided_spend"):
        by_class = cost.get("byClass") or []
        class_bits = ", ".join(
            f"{_fmt_money(r.get('planned'))} {r.get('deviceClass')} ({r.get('count')} devices)" for r in by_class[:4]
        ) or "no class breakdown yet"
        if target == "planned_spend":
            text = (
                f"Planned spend is {_fmt_money(cost.get('plannedSpend'))}: "
                f"{_fmt_money(cost.get('refreshSpend'))} refresh and {_fmt_money(cost.get('repairSpend'))} repair/redeploy. "
                f"By class: {class_bits}. This is {_fmt_money(cost.get('costPerDevice'))} per enrolled device."
            )
            title = "What drives planned spend"
        else:
            text = (
                f"Avoided spend is {_fmt_money(cost.get('avoidedSpend'))} from Keep, Repair, and Redeploy calls; "
                f"relative to a replace-everything baseline of {_fmt_money(cost.get('replaceAllBaseline'))}, "
                f"the repair-first plan saves {_fmt_money(cost.get('savingsVsReplaceAll'))}."
            )
            title = "What drives avoided spend"
        bullets = [
            f"{r.get('deviceClass')} — {r.get('count')} devices, replacement {_fmt_money(r.get('replacementUnit'))}, planned {_fmt_money(r.get('planned'))}"
            for r in by_class[:6]
        ]
        return {
            "intent": "explain_kpi",
            "title": title,
            "answer": text,
            "highlights": [
                _highlight("Planned", _fmt_money(cost.get("plannedSpend")), "Next cycle"),
                _highlight("Avoided", _fmt_money(cost.get("avoidedSpend")), "Keep + repair first"),
                _highlight("Savings vs replace-all", _fmt_money(cost.get("savingsVsReplaceAll")), "Baseline difference"),
            ],
            "bullets": bullets,
            "links": [{"label": "Open cost structure", "href": _partner_link("costs")}],
            "suggestedActions": [
                {"id": "refresh", "label": "Ask what to refresh", "question": "What should I refresh this quarter?", "kind": "ask", "requiresConfirm": False}
            ],
        }
    if target == "glow_op":
        text = (
            f"GLOW OP is {_fmt_int(ov.get('glowOpKg'))} kg CO2e and {_fmt_int(ov.get('glowOpGallons'))} gallons of water avoided. "
            f"Manufacturing CO2e on the books is {_fmt_int(ov.get('manufacturingKgOnBooks'))} kg. "
            "Avoided carbon and water count the new machine not bought; a repair still prices the part it replaces "
            "(for example a laptop battery is 8 kg and 500 gallons)."
        )
        return {
            "intent": "explain_kpi",
            "title": "What drives GLOW OP",
            "answer": text,
            "highlights": [
                _highlight("CO2e avoided", f"{_fmt_int(ov.get('glowOpKg'))} kg", "GLOW OP"),
                _highlight("Water avoided", f"{_fmt_int(ov.get('glowOpGallons'))} gal", "GLOW OP"),
                _highlight("Manufacturing on books", f"{_fmt_int(ov.get('manufacturingKgOnBooks'))} kg", "Already-built footprint"),
            ],
            "bullets": [],
            "links": [{"label": "Open portfolio report", "href": _partner_link("reports")}],
            "suggestedActions": [],
        }
    if target == "ghosts":
        ghosts = [d for d in (ov.get("risk") or {}).get("topDevices") or [] if str(d.get("call") or "").lower() == "ghost"]
        text = (
            f"{_fmt_int(ov.get('ghosts', 0))} devices are Ghost calls — enrolled records with no recent inventory "
            "or sync, so their condition is unknown. Recover them via Intune sync or confirm they are retired."
        )
        return {
            "intent": "explain_kpi",
            "title": "What drives Ghost devices",
            "answer": text,
            "highlights": [_highlight("Ghosts", _fmt_int(ov.get("ghosts", 0)), "Unknown condition or unreported")],
            "bullets": [f"{d.get('deviceName')} · {d.get('businessName')}" for d in ghosts[:6]],
            "links": [{"label": "Open analytics", "href": _partner_link("analyze")}],
            "suggestedActions": [],
        }
    if target == "devices":
        top = sorted(businesses, key=lambda b: (-int(b.get("deviceCount") or 0), b.get("businessName") or ""))[:6]
        text = (
            f"{_fmt_int(ov.get('deviceCount'))} devices are enrolled across {len(businesses)} businesses. "
            f"{_fmt_int(ov.get('atRiskCount'))} are at risk and {len(ov.get('coverage', {}).get('undeployedBusinesses') or [])} "
            "businesses have no devices deployed."
        )
        return {
            "intent": "explain_kpi",
            "title": "Device count breakdown",
            "answer": text,
            "highlights": [
                _highlight("Devices", _fmt_int(ov.get("deviceCount")), "Enrolled"),
                _highlight("At risk", _fmt_int(ov.get("atRiskCount")), "Non-Keep"),
                _highlight("Accounts", len(businesses), "Client businesses"),
            ],
            "bullets": [f"{b.get('businessName')} — {_fmt_int(b.get('deviceCount'))} devices, GLOW {b.get('avgGlowScore') if b.get('avgGlowScore') is not None else '—'}" for b in top],
            "links": [{"label": "Open accounts", "href": _partner_link("accounts")}],
            "suggestedActions": [],
        }
    if target == "accounts":
        text = (
            f"{len(businesses)} client businesses are in scope; {len([b for b in businesses if b.get('deviceCount')])} have devices "
            f"and {len(ov.get('coverage', {}).get('undeployedBusinesses') or [])} are not deployed. "
            "Businesses with no recent check-in are flagged stale in the coverage panel."
        )
        return {
            "intent": "explain_kpi",
            "title": "Accounts breakdown",
            "answer": text,
            "highlights": [
                _highlight("Accounts", len(businesses), "Client businesses"),
                _highlight("Deployed", len([b for b in businesses if b.get("deviceCount")]), "Have enrolled devices"),
                _highlight("Stale", len(ov.get("coverage", {}).get("staleBusinesses") or []), "Quiet 7+ days"),
            ],
            "bullets": [f"{b.get('businessName')} — {b.get('statusLabel')}" for b in businesses[:8]],
            "links": [{"label": "Open accounts", "href": _partner_link("accounts")}],
            "suggestedActions": [],
        }
    if target == "healthy":
        total = int(ov.get("deviceCount") or 0)
        healthy = int(ov.get("healthyCount") or 0)
        text = (
            f"{_fmt_int(healthy)} devices are Keep — {round((healthy / total) * 100) if total else 0}% of the fleet — "
            "because their GLOW Score and lifecycle facts support staying in service."
        )
        return {
            "intent": "explain_kpi",
            "title": "Healthy fleet breakdown",
            "answer": text,
            "highlights": [_highlight("Keep", _fmt_int(healthy), "Healthy devices")],
            "bullets": [],
            "links": [{"label": "Open analytics", "href": _partner_link("analyze")}],
            "suggestedActions": [],
        }
    return None


def _answer_search(ov: dict[str, Any], question: str, devices: list[dict[str, Any]]) -> dict[str, Any] | None:
    q = question.lower()
    if not re.search(r"\b(find|search|lookup|look up|which device|where is|show me|list devices|device named|serial)\b", q):
        return None
    stop = {
        "find", "search", "lookup", "look", "up", "which", "device", "devices", "where", "is", "show", "me",
        "list", "named", "serial", "the", "a", "an", "in", "for", "of", "with", "and", "or", "please",
        "my", "our", "all", "any", "that", "this", "do", "we", "have", "what", "about", "on",
    }
    tokens = [t for t in re.findall(r"[a-z0-9._-]{2,}", q) if t not in stop]
    if not tokens:
        return None
    hits = []
    for d in devices:
        hay = " ".join(
            str(d.get(k) or "")
            for k in ("deviceName", "businessName", "model", "manufacturer", "serial", "user", "operatingSystem", "call")
        ).lower()
        score = sum(1 for t in tokens if t in hay)
        if score:
            hits.append((score, d))
    hits.sort(
        key=lambda pair: (
            -pair[0],
            CALL_RANK.get(str(pair[1].get("call") or "").lower(), 9),
            pair[1].get("glowScore") if pair[1].get("glowScore") is not None else 101,
        )
    )
    matches = [d for _, d in hits[:12]]
    text = (
        f"Found {len(matches)} device{'s' if len(matches) != 1 else ''} matching “{_escape_text(question.strip())}” "
        f"in {_scope_summary(ov)}."
        if matches
        else f"No devices in {_scope_summary(ov)} matched “{_escape_text(question.strip())}”. "
        "Try a hostname, serial number, model, user, or business name."
    )
    bullets = [
        f"{d.get('deviceName')} · {d.get('businessName')} · {CALL_LABELS.get(str(d.get('call') or '').lower(), d.get('call'))} · "
        f"GLOW {d.get('glowScore') if d.get('glowScore') is not None else '—'}"
        for d in matches
    ]
    links = []
    if matches:
        links.append({"label": f"Open {matches[0].get('businessName')} fleet", "href": _biz_link(str(matches[0].get("businessId") or ""))})
    return {
        "intent": "search",
        "title": "Device search",
        "answer": text,
        "highlights": [_highlight("Matches", len(matches), "Devices in scope")],
        "bullets": bullets,
        "links": links,
        "suggestedActions": [
            {"id": "exposure", "label": "Ask about exposure", "question": "Where are we overexposed?", "kind": "ask", "requiresConfirm": False}
        ],
    }


def _escape_text(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()[:120]


def _answer_alerts(ov: dict[str, Any]) -> dict[str, Any] | None:
    alerts = ov.get("alerts") or {}
    rules = alerts.get("rules") or []
    deliveries = alerts.get("deliveries") or []
    text = (
        f"{len(rules)} alert condition{'s' if len(rules) != 1 else ''} configured "
        f"({_fmt_int(alerts.get('enabledRuleCount', 0))} enabled); "
        f"{len(deliveries)} recent deliveries recorded."
    )
    bullets = []
    for r in rules[:5]:
        bullets.append(f"{r.get('name')} — {r.get('metric')} {r.get('operator')} {r.get('threshold')} ({'enabled' if r.get('enabled') else 'off'})")
    for d in deliveries[:5]:
        bullets.append(f"Delivery · {d.get('kind')} · {d.get('status')} · {str(d.get('createdAt') or '')[:19]}")
    return {
        "intent": "alerts",
        "title": "Alert history",
        "answer": text,
        "highlights": [
            _highlight("Alert rules", len(rules), f"{_fmt_int(alerts.get('enabledRuleCount', 0))} enabled"),
            _highlight("Recent deliveries", len(deliveries), "Newest first"),
        ],
        "bullets": bullets,
        "links": [{"label": "Open alerts", "href": _partner_link("alerts")}],
        "suggestedActions": [],
    }


def _answer_trends(ov: dict[str, Any]) -> dict[str, Any] | None:
    trend = ov.get("trend") or {}
    last = int(trend.get("reportedLast7") or 0)
    prior = int(trend.get("reportedPrior7") or 0)
    delta = last - prior
    direction = "up" if delta > 0 else "down" if delta < 0 else "flat"
    text = (
        f"Reporting activity is {direction}: {_fmt_int(last)} device reports in the last 7 days "
        f"vs {_fmt_int(prior)} in the prior 7 days. Agent check-ins: {_fmt_int(trend.get('checkinsLast7', 0))} "
        f"last week vs {_fmt_int(trend.get('checkinsPrior7', 0))} the week before."
    )
    return {
        "intent": "trends",
        "title": "Reporting trend",
        "answer": text,
        "highlights": [
            _highlight("Reports · 7d", _fmt_int(last), f"{'▲' if delta > 0 else '▼' if delta < 0 else '•'} {_fmt_int(abs(delta))} vs prior"),
            _highlight("Check-ins · 7d", _fmt_int(trend.get("checkinsLast7", 0)), "Agent heartbeats"),
            _highlight("Days tracked", len(trend.get("days") or []), "Last 30 days"),
        ],
        "bullets": [],
        "links": [{"label": "Open analytics", "href": _partner_link("analyze")}],
        "suggestedActions": [],
    }


def _answer_overview(ov: dict[str, Any], title: str = "Portfolio summary") -> dict[str, Any]:
    cost = ov.get("cost") or {}
    by_call = ov.get("byCall") or {}
    text = (
        f"{_fmt_int(ov.get('deviceCount'))} devices across {ov.get('businessCount')} businesses; "
        f"average GLOW {ov.get('avgGlowScore') if ov.get('avgGlowScore') is not None else '—'}; "
        f"{_fmt_int(ov.get('atRiskCount'))} at risk and {_fmt_int(ov.get('healthyCount'))} healthy. "
        f"Planned spend {_fmt_money(cost.get('plannedSpend'))}; savings vs replace-all "
        f"{_fmt_money(cost.get('savingsVsReplaceAll'))}; GLOW OP {_fmt_int(ov.get('glowOpKg'))} kg CO2e."
    )
    bullets = [
        f"{CALL_LABELS[c]}: {_fmt_int(by_call.get(c, 0))}" for c in CALL_ORDER if by_call.get(c)
    ]
    return {
        "intent": "overview",
        "title": title,
        "answer": text,
        "highlights": [
            _highlight("Devices", _fmt_int(ov.get("deviceCount")), f"{ov.get('businessCount')} accounts"),
            _highlight("Average GLOW", ov.get("avgGlowScore") if ov.get("avgGlowScore") is not None else "—", "0–100"),
            _highlight("At risk", _fmt_int(ov.get("atRiskCount")), f"{_fmt_int(ov.get('healthyCount'))} healthy"),
            _highlight("Planned spend", _fmt_money(cost.get("plannedSpend")), f"Saves {_fmt_money(cost.get('savingsVsReplaceAll'))}"),
        ],
        "bullets": bullets,
        "links": [
            {"label": "Open cost structure", "href": _partner_link("costs")},
            {"label": "Open analytics", "href": _partner_link("analyze")},
        ],
        "suggestedActions": [
            {"id": "refresh", "label": "What should I refresh?", "question": "What should I refresh this quarter?", "kind": "ask", "requiresConfirm": False},
            {"id": "exposure", "label": "Where are we overexposed?", "question": "Where are we overexposed?", "kind": "ask", "requiresConfirm": False},
        ],
    }


def _route_question(ov: dict[str, Any], question: str, devices: list[dict[str, Any]], kpi: str = "") -> dict[str, Any]:
    q = question.lower().strip()
    if not q:
        return _answer_overview(ov)
    if re.search(r"\b(help|what can you|how do you|what do you know)\b", q) and not re.search(r"\b(device|refresh|risk|savings|audit)\b", q):
        return {
            "intent": "help",
            "title": "What Ask AI can answer",
            "answer": (
                "Ask AI is read-only and grounded in your live fleet data. Try a refresh question "
                "(“What should I refresh this quarter?”), exposure (“Where are we overexposed?”), "
                "savings (“What's our projected savings?”), audit readiness (“Which devices need attention before audit?”), "
                "trends, alert history, a device search, or click Explain on any KPI."
            ),
            "highlights": [],
            "bullets": [p["label"] for p in QUICK_PROMPTS],
            "links": [],
            "suggestedActions": [
                {"id": p["id"], "label": p["label"], "question": p["question"], "kind": "ask", "requiresConfirm": False}
                for p in QUICK_PROMPTS
            ],
        }
    if kpi or re.search(r"\b(explain|why|what drives|drivers?|breakdown)\b", q):
        explained = _answer_explain_kpi(ov, question, kpi)
        if explained:
            return explained
    if re.search(r"\b(refresh|replace|this quarter|next quarter|buy|purchase|refresh rate|swap)\b", q):
        return _answer_refresh(ov)
    if re.search(r"\b(overexpos\w*|exposure|at.?risk|risk|concentration|danger|weak spot|vulnerab\w*)\b", q):
        return _answer_exposure(ov)
    if re.search(r"\b(saving|savings|save|avoid|roi|budget|spend|cost|capex|opex|projected|forecast|dollar|money)\b", q):
        return _answer_savings(ov)
    if re.search(r"\b(audit|complian|compliance|attention|readiness|prepare|prep|flag)\b", q):
        return _answer_audit(ov)
    if re.search(r"\b(ghost|stale|coverage|missing|quiet|undeployed|not deployed|intune|sync gap|gap)\b", q):
        return _answer_exposure(ov)
    if re.search(r"\b(trend|month|quarter|over time|growing|declining|activity|check.?in|reporting)\b", q):
        trend_answer = _answer_trends(ov)
        if trend_answer:
            return trend_answer
    if re.search(r"\b(alert|alert history|notification|deliver|ticket|webhook)\b", q):
        alert_answer = _answer_alerts(ov)
        if alert_answer:
            return alert_answer
    if re.search(r"\b(carbon|water|glow op|sustainability|esg|co2|emission)\b", q):
        return _answer_savings(ov)
    search_answer = _answer_search(ov, question, devices)
    if search_answer:
        return search_answer
    if re.search(r"\b(business|account|compare|worst|best|lowest|highest)\b", q):
        businesses = ov.get("businesses") or []
        if businesses:
            worst = min(
                businesses,
                key=lambda b: (b.get("avgGlowScore") if b.get("avgGlowScore") is not None else 101),
            )
            highest_risk = max(businesses, key=lambda b: int(b.get("atRiskCount") or 0))
            text = (
                f"{len(businesses)} businesses in scope. Lowest average GLOW: {worst.get('businessName')} "
                f"({worst.get('avgGlowScore') if worst.get('avgGlowScore') is not None else '—'}). "
                f"Most at-risk devices: {highest_risk.get('businessName')} ({highest_risk.get('atRiskCount')} of {highest_risk.get('deviceCount')})."
            )
            bullets = [
                f"{b.get('businessName')} — {_fmt_int(b.get('deviceCount'))} devices, GLOW "
                f"{b.get('avgGlowScore') if b.get('avgGlowScore') is not None else '—'}, "
                f"{_fmt_int(b.get('atRiskCount'))} at risk, planned {_fmt_money(b.get('plannedSpend'))}"
                for b in businesses[:10]
            ]
            return {
                "intent": "accounts",
                "title": "Business comparison",
                "answer": text,
                "highlights": [
                    _highlight("Businesses", len(businesses), "In scope"),
                    _highlight("Lowest GLOW", worst.get("businessName"), str(worst.get("avgGlowScore"))),
                    _highlight("Most at risk", highest_risk.get("businessName"), f"{highest_risk.get('atRiskCount')} devices"),
                ],
                "bullets": bullets,
                "links": [{"label": "Open analytics", "href": _partner_link("analyze")}],
                "suggestedActions": [],
            }
    return _answer_overview(ov)


def answer_question(
    conn,
    partner: dict[str, Any],
    question: str,
    *,
    business_id: str | None = None,
    allowed_ids: set[str] | None = None,
    kpi: str = "",
) -> dict[str, Any] | None:
    """Answer a grounded question. Returns None when business_id is out of scope."""
    clean = re.sub(r"\s+", " ", str(question or "").strip())[:1000]
    overview = build_overview(
        conn, partner, business_id=business_id, allowed_ids=allowed_ids
    )
    if business_id and not overview.get("scope", {}).get("businessIds"):
        # Requested business is not in this principal's readable scope.
        return None
    devices = _collect_devices(conn, overview)
    result = _route_question(overview, clean, devices, kpi=kpi)
    audit = audit_ai_query(
        conn,
        str(partner.get("id") or ""),
        str(business_id or ""),
        "ai.ask",
        {
            "question": clean[:300],
            "intent": result.get("intent"),
            "readOnly": True,
            "businessId": business_id or "",
            "scopeCount": len(overview.get("scope", {}).get("businessIds") or []),
        },
    )
    result.update(
        {
            "question": clean,
            "readOnly": True,
            "scope": overview.get("scope"),
            "sources": [_source_line(overview)],
            "generatedAt": _now_iso(),
            "audit": audit,
        }
    )
    return result


def _collect_devices(conn, overview: dict[str, Any]) -> list[dict[str, Any]]:
    """Load slim devices for the scoped businesses (used by search)."""
    devices: list[dict[str, Any]] = []
    scope = overview.get("scope") or {}
    for bid in scope.get("businessIds") or []:
        rows = list_devices(conn, str(bid))
        for r in rows:
            item = dict(r)
            item["businessId"] = str(bid)
            # Prefer the display name from the overview business list when present.
            for b in scope.get("businesses") or []:
                if b.get("businessId") == bid:
                    item["businessName"] = b.get("businessName") or bid
                    break
            devices.append(_slim_device(item))
    return devices


def mcp_executive_brief(
    conn,
    partner: dict[str, Any],
    *,
    business_id: str | None = None,
    allowed_ids: set[str] | None = None,
) -> dict[str, Any] | None:
    """Compact executive brief payload for external MCP clients."""
    if business_id and allowed_ids is not None and business_id not in allowed_ids:
        return None
    overview = build_overview(conn, partner, business_id=business_id, allowed_ids=allowed_ids)
    if business_id and not overview.get("scope", {}).get("businessIds"):
        return None
    return {
        "generatedAt": overview.get("generatedAt"),
        "readOnly": True,
        "scope": overview.get("scope"),
        "headline": overview.get("headline"),
        "kpis": overview.get("kpis"),
        "byCall": overview.get("byCall"),
        "callLabels": overview.get("callLabels"),
        "cost": overview.get("cost"),
        "refresh": {
            "count": overview.get("refresh", {}).get("count", 0),
            "spend": overview.get("refresh", {}).get("spend", 0),
            "top": (overview.get("refresh", {}).get("items") or [])[:10],
        },
        "risk": overview.get("risk"),
        "coverage": overview.get("coverage"),
        "brief": overview.get("brief"),
        "suggestedActions": overview.get("suggestedActions"),
        "businesses": overview.get("businesses"),
    }


def search_devices(
    conn,
    partner: dict[str, Any],
    query: str,
    *,
    business_id: str | None = None,
    call: str | None = None,
    limit: int = 25,
    allowed_ids: set[str] | None = None,
) -> list[dict[str, Any]] | None:
    """Search readable devices by name/model/serial/user/business/call.

    Returns None when an explicit businessId is out of scope.
    """
    businesses = accessible_businesses(
        conn, partner, business_id=business_id, allowed_ids=allowed_ids
    )
    if business_id and not businesses:
        return None
    tokens = [t for t in re.findall(r"[a-z0-9._-]{2,}", str(query or "").lower())]
    wanted_call = str(call or "").strip().lower()
    hits: list[tuple[int, dict[str, Any]]] = []
    for b in businesses:
        bid = str(b.get("business_id") or "")
        bname = str(b.get("business_name") or bid)
        for row in list_devices(conn, bid):
            item = dict(row)
            item["businessId"] = bid
            item["businessName"] = bname
            slim = _slim_device(item)
            if wanted_call and str(slim.get("call") or "").lower() != wanted_call:
                continue
            if tokens:
                hay = " ".join(
                    str(slim.get(k) or "")
                    for k in ("deviceName", "businessName", "model", "manufacturer", "serial", "user", "operatingSystem", "call", "rationale")
                ).lower()
                score = sum(1 for t in tokens if t in hay)
                if not score:
                    continue
            else:
                score = 0
            hits.append((score, slim))
    hits.sort(
        key=lambda pair: (
            -pair[0],
            CALL_RANK.get(str(pair[1].get("call") or "").lower(), 9),
            pair[1].get("glowScore") if pair[1].get("glowScore") is not None else 101,
            str(pair[1].get("businessName") or ""),
            str(pair[1].get("deviceName") or ""),
        )
    )
    capped = max(1, min(100, int(limit or 25)))
    return [d for _, d in hits[:capped]]


def mcp_allowed_ids(conn, partner: dict[str, Any]) -> set[str]:
    """Business ids an MCP key may read, honoring its all/selected account scope."""
    rows = list_partner_businesses(conn, str(partner.get("id") or ""))
    mode = str(partner.get("accountScope") or "all").strip().lower()
    if mode == "selected":
        ids = partner.get("businessIds") or []
        if isinstance(ids, str):
            ids = [x.strip() for x in ids.split(",") if x.strip()]
        selected = {str(x) for x in ids if str(x).strip()}
        rows = [r for r in rows if str(r.get("business_id")) in selected]
    return {str(r.get("business_id")) for r in rows if r.get("business_id")}


def alert_history(
    conn,
    partner: dict[str, Any],
    *,
    allowed_ids: set[str] | None = None,
) -> dict[str, Any]:
    """Alert rules and delivery history, filtered to readable businesses."""
    partner_id = str(partner.get("id") or "")
    allowed = None
    if allowed_ids is not None:
        allowed = set(allowed_ids)
    elif partner_id:
        allowed = {
            str(b.get("business_id"))
            for b in accessible_businesses(conn, partner)
            if b.get("business_id")
        }
    state = _alert_summary(conn, partner_id)
    if allowed is not None:
        def _ok(item: dict[str, Any]) -> bool:
            bid = str(item.get("businessId") or "")
            return not bid or bid in allowed

        state["rules"] = [r for r in state.get("rules") or [] if _ok(r)]
        state["deliveries"] = [d for d in state.get("deliveries") or [] if _ok(d)]
        state["ruleCount"] = len(state["rules"])
        state["enabledRuleCount"] = len([r for r in state["rules"] if r.get("enabled")])
    return state
