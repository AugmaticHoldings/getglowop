"""Fleet cost-structure estimates for CTO / admin reporting.

These are transparent planning estimates, not invoices. Every number derives
from device-reported lifecycle calls (keep / repair / redeploy / refresh /
recycle / ghost) plus the published assumptions below. No vendor pricing is
scraped or stored per device.
"""
from __future__ import annotations

from typing import Any

import score

CALLS = ("keep", "repair", "redeploy", "refresh", "recycle", "ghost")
CALL_LABELS = {
    "keep": "Keep",
    "repair": "Repair",
    "redeploy": "Redeploy",
    "refresh": "Refresh",
    "recycle": "Recycle",
    "ghost": "Ghost",
}

DEFAULT_ASSUMPTIONS: dict[str, Any] = {
    "currency": "USD",
    "replacement": {
        "laptop": 1200.0,
        "desktop": 950.0,
        "tablet": 650.0,
        "default": 1100.0,
    },
    "repairParts": {
        "battery": 120.0,
        "storage": 160.0,
        "screen": 220.0,
        "motherboard": 480.0,
        "cpu": 260.0,
        "ram": 90.0,
        "keyboard": 70.0,
        "trackpad": 60.0,
        "case": 120.0,
        "charger": 65.0,
        "other": 180.0,
    },
    "redeployPart": "storage",
    "note": (
        "Planning estimates for the next lifecycle cycle. Replacement and repair "
        "amounts are editable assumptions, not vendor quotes. Avoided spend compares "
        "keeping or repairing a device with buying a replacement now."
    ),
}


def _assumptions(overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    import copy

    base = copy.deepcopy(DEFAULT_ASSUMPTIONS)
    if not isinstance(overrides, dict):
        return base
    for key in ("replacement", "repairParts"):
        if isinstance(overrides.get(key), dict):
            for k, v in overrides[key].items():
                try:
                    amount = float(v)
                except (TypeError, ValueError):
                    continue
                if amount >= 0:
                    base[key][str(k)] = amount
    if isinstance(overrides.get("redeployPart"), str):
        part = overrides["redeployPart"].strip().lower()
        if part in base["repairParts"]:
            base["redeployPart"] = part
    if isinstance(overrides.get("note"), str) and overrides["note"].strip():
        base["note"] = overrides["note"].strip()[:500]
    return base


def _device_class(device: dict[str, Any]) -> str:
    raw = str(
        device.get("deviceClass")
        or device.get("device_class")
        or ""
    ).strip().lower()
    if raw in ("laptop", "desktop", "tablet"):
        return raw
    inferred = score._infer_class(
        str(device.get("model") or device.get("deviceName") or ""),
        str(device.get("manufacturer") or ""),
        raw or None,
    )
    return inferred if inferred in ("laptop", "desktop", "tablet") else "laptop"


def _money(value: float) -> float:
    return round(float(value or 0), 2)


def _repair_part(device: dict[str, Any], call: str, device_class: str) -> str:
    part = score._part_for(
        call,
        str(device.get("rationale") or ""),
        device_class,
    )
    if part:
        return part
    return "storage" if call == "redeploy" else "other"


def device_cost(device: dict[str, Any], assumptions: dict[str, Any]) -> dict[str, Any]:
    """Cost row for one device under the supplied assumptions."""
    call = str(device.get("call_label") or device.get("call") or "keep").strip().lower()
    if call not in CALLS:
        call = "keep"
    device_class = _device_class(device)
    replacement_map = assumptions.get("replacement") or {}
    replacement = float(replacement_map.get(device_class, replacement_map.get("default", 1100.0)))
    repair_cost = 0.0
    repair_part = ""
    if call in ("repair", "redeploy"):
        repair_part = _repair_part(device, call, device_class)
        parts = assumptions.get("repairParts") or {}
        if call == "redeploy" and repair_part == "other":
            repair_part = str(assumptions.get("redeployPart") or "storage")
        repair_cost = float(parts.get(repair_part, parts.get("other", 180.0)))
    if call == "refresh":
        planned = replacement
        avoided = 0.0
    elif call in ("repair", "redeploy"):
        planned = repair_cost
        avoided = max(0.0, replacement - repair_cost)
    elif call == "keep":
        planned = 0.0
        avoided = replacement
    else:  # recycle, ghost
        planned = 0.0
        avoided = 0.0
    return {
        "call": call,
        "deviceClass": device_class,
        "replacement": _money(replacement),
        "repairPart": repair_part,
        "repairCost": _money(repair_cost),
        "planned": _money(planned),
        "avoided": _money(avoided),
        "replaceAll": _money(replacement),
    }


def compute(devices: list[dict[str, Any]], *, assumptions: dict[str, Any] | None = None) -> dict[str, Any]:
    """Aggregate cost structure for a list of device rows."""
    a = _assumptions(assumptions)
    rows = [d for d in (devices or []) if isinstance(d, dict)]
    by_call: dict[str, dict[str, Any]] = {
        c: {"call": c, "label": CALL_LABELS[c], "count": 0, "planned": 0.0, "avoided": 0.0, "replaceAll": 0.0}
        for c in CALLS
    }
    by_class: dict[str, dict[str, Any]] = {}
    totals = {"planned": 0.0, "avoided": 0.0, "replaceAll": 0.0}
    top_refresh: list[dict[str, Any]] = []
    for d in rows:
        row = device_cost(d, a)
        call = row["call"]
        slot = by_call[call]
        slot["count"] += 1
        slot["planned"] += row["planned"]
        slot["avoided"] += row["avoided"]
        slot["replaceAll"] += row["replaceAll"]
        cls = row["deviceClass"]
        cslot = by_class.setdefault(
            cls,
            {
                "deviceClass": cls,
                "count": 0,
                "replacementUnit": row["replacement"],
                "planned": 0.0,
                "avoided": 0.0,
                "replaceAll": 0.0,
            },
        )
        cslot["count"] += 1
        cslot["replacementUnit"] = row["replacement"]
        cslot["planned"] += row["planned"]
        cslot["avoided"] += row["avoided"]
        cslot["replaceAll"] += row["replaceAll"]
        totals["planned"] += row["planned"]
        totals["avoided"] += row["avoided"]
        totals["replaceAll"] += row["replaceAll"]
        if call == "refresh":
            top_refresh.append(
                {
                    "id": d.get("id") or "",
                    "deviceName": d.get("device_name") or d.get("deviceName") or d.get("serial_number") or "Device",
                    "model": d.get("model") or "",
                    "serial": d.get("serial_number") or d.get("serialNumber") or "",
                    "deviceClass": cls,
                    "ageYears": d.get("age_years") if d.get("age_years") is not None else d.get("ageYears"),
                    "glowScore": d.get("glow_score") if d.get("glow_score") is not None else d.get("glowScore"),
                    "replacementCost": row["replacement"],
                }
            )

    count = len(rows)
    planned = _money(totals["planned"])
    avoided = _money(totals["avoided"])
    baseline = _money(totals["replaceAll"])
    savings = _money(max(0.0, baseline - planned))

    def _finalize_call(slot: dict[str, Any]) -> dict[str, Any]:
        planned_share = (slot["planned"] / planned) if planned > 0 else 0.0
        count_share = (slot["count"] / count) if count else 0.0
        return {
            **slot,
            "planned": _money(slot["planned"]),
            "avoided": _money(slot["avoided"]),
            "replaceAll": _money(slot["replaceAll"]),
            "plannedShare": round(planned_share, 4),
            "countShare": round(count_share, 4),
        }

    call_rows = [_finalize_call(by_call[c]) for c in CALLS]
    class_rows = [
        {
            **row,
            "planned": _money(row["planned"]),
            "avoided": _money(row["avoided"]),
            "replaceAll": _money(row["replaceAll"]),
            "replacementUnit": _money(row["replacementUnit"]),
        }
        for row in sorted(by_class.values(), key=lambda r: (-r["planned"], -r["count"], r["deviceClass"]))
    ]
    top_refresh.sort(key=lambda r: (-float(r.get("replacementCost") or 0), str(r.get("deviceName") or "")))
    return {
        "deviceCount": count,
        "currency": a.get("currency", "USD"),
        "assumptions": a,
        "plannedSpend": planned,
        "avoidedSpend": avoided,
        "replaceAllBaseline": baseline,
        "savingsVsReplaceAll": savings,
        "costPerDevice": _money(planned / count) if count else 0.0,
        "repairSpend": _money(by_call["repair"]["planned"] + by_call["redeploy"]["planned"]),
        "refreshSpend": _money(by_call["refresh"]["planned"]),
        "byCall": call_rows,
        "byClass": class_rows,
        "topRefresh": top_refresh[:25],
        "note": a.get("note", ""),
    }


def aggregate(per_business: list[dict[str, Any]]) -> dict[str, Any]:
    """Combine per-business compute() results into one portfolio result."""
    businesses = []
    totals: dict[str, Any] = {
        "deviceCount": 0,
        "plannedSpend": 0.0,
        "avoidedSpend": 0.0,
        "replaceAllBaseline": 0.0,
        "repairSpend": 0.0,
        "refreshSpend": 0.0,
    }
    call_map: dict[str, dict[str, Any]] = {
        c: {"call": c, "label": CALL_LABELS[c], "count": 0, "planned": 0.0, "avoided": 0.0, "replaceAll": 0.0}
        for c in CALLS
    }
    class_map: dict[str, dict[str, Any]] = {}
    assumptions: dict[str, Any] | None = None
    for item in per_business or []:
        cost = item.get("cost") or {}
        if not assumptions and cost.get("assumptions"):
            assumptions = cost["assumptions"]
        totals["deviceCount"] += int(cost.get("deviceCount") or 0)
        for key in ("plannedSpend", "avoidedSpend", "replaceAllBaseline", "repairSpend", "refreshSpend"):
            totals[key] += float(cost.get(key) or 0.0)
        for row in cost.get("byCall") or []:
            slot = call_map.get(row.get("call"))
            if not slot:
                continue
            slot["count"] += int(row.get("count") or 0)
            slot["planned"] += float(row.get("planned") or 0.0)
            slot["avoided"] += float(row.get("avoided") or 0.0)
            slot["replaceAll"] += float(row.get("replaceAll") or 0.0)
        for row in cost.get("byClass") or []:
            cls = str(row.get("deviceClass") or "laptop")
            slot = class_map.setdefault(
                cls,
                {
                    "deviceClass": cls,
                    "count": 0,
                    "replacementUnit": float(row.get("replacementUnit") or 0.0),
                    "planned": 0.0,
                    "avoided": 0.0,
                    "replaceAll": 0.0,
                },
            )
            slot["count"] += int(row.get("count") or 0)
            slot["planned"] += float(row.get("planned") or 0.0)
            slot["avoided"] += float(row.get("avoided") or 0.0)
            slot["replaceAll"] += float(row.get("replaceAll") or 0.0)
        businesses.append(
            {
                "businessId": item.get("businessId") or "",
                "businessName": item.get("businessName") or "Business",
                "deviceCount": int(cost.get("deviceCount") or 0),
                "plannedSpend": _money(cost.get("plannedSpend") or 0),
                "avoidedSpend": _money(cost.get("avoidedSpend") or 0),
                "replaceAllBaseline": _money(cost.get("replaceAllBaseline") or 0),
                "savingsVsReplaceAll": _money(cost.get("savingsVsReplaceAll") or 0),
                "costPerDevice": _money(cost.get("costPerDevice") or 0),
                "byCall": {
                    str(r.get("call") or ""): int(r.get("count") or 0)
                    for r in (cost.get("byCall") or [])
                    if r.get("call")
                },
            }
        )
    a = assumptions or DEFAULT_ASSUMPTIONS
    planned = _money(totals["plannedSpend"])
    avoided = _money(totals["avoidedSpend"])
    baseline = _money(totals["replaceAllBaseline"])
    count = int(totals["deviceCount"])
    businesses.sort(key=lambda r: (-r["plannedSpend"], -r["deviceCount"], r["businessName"]))
    call_rows = []
    for c in CALLS:
        slot = call_map[c]
        call_rows.append(
            {
                **slot,
                "planned": _money(slot["planned"]),
                "avoided": _money(slot["avoided"]),
                "replaceAll": _money(slot["replaceAll"]),
                "plannedShare": round((slot["planned"] / planned) if planned > 0 else 0.0, 4),
                "countShare": round((slot["count"] / count) if count else 0.0, 4),
            }
        )
    class_rows = [
        {
            **row,
            "planned": _money(row["planned"]),
            "avoided": _money(row["avoided"]),
            "replaceAll": _money(row["replaceAll"]),
            "replacementUnit": _money(row["replacementUnit"]),
        }
        for row in sorted(class_map.values(), key=lambda r: (-r["planned"], -r["count"], r["deviceClass"]))
    ]
    return {
        "deviceCount": count,
        "businessCount": len(businesses),
        "currency": "USD",
        "assumptions": a,
        "plannedSpend": planned,
        "avoidedSpend": avoided,
        "replaceAllBaseline": baseline,
        "savingsVsReplaceAll": _money(max(0.0, baseline - planned)),
        "costPerDevice": _money(planned / count) if count else 0.0,
        "repairSpend": _money(totals["repairSpend"]),
        "refreshSpend": _money(totals["refreshSpend"]),
        "byCall": call_rows,
        "byClass": class_rows,
        "businesses": businesses,
        "note": a.get("note", ""),
    }
