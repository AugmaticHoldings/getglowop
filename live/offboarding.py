"""Onboarding visibility + offboarding for one business.

Onboarding view: every device enrolled in a business, who uses it, and how it
was onboarded (channel + join key, derived from device.source, OS, and the
device token's enrollment key label). Offboarding removes device records and
their tokens, optionally revokes the join keys those devices used, and builds
uninstall scripts/kits that remove the endpoint agent itself.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from db import list_devices

STALE_DAYS = 14
MAX_OFFBOARD = 500

CHANNEL_LABELS = {
    "intune-sync": "Intune sync",
    "intune-push": "Intune push",
    "intune-package": "Intune manual package",
    "rmm": "RMM script",
    "windows-msi": "Windows Installer",
    "windows-agent": "Windows agent",
    "macos-agent": "macOS agent",
    "linux-agent": "Linux agent",
    "manual": "Manual / API",
}


def _parse_dt(value: Any) -> datetime | None:
    if value is None or value == "":
        return None
    if isinstance(value, datetime):
        dt = value
    else:
        try:
            dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _channel_from_key_label(label: str) -> tuple[str, str] | None:
    low = (label or "").strip().lower()
    if low.startswith("intune push"):
        return "intune-push", CHANNEL_LABELS["intune-push"]
    if low.startswith("intune package"):
        return "intune-package", CHANNEL_LABELS["intune-package"]
    if low.startswith("rmm package"):
        return "rmm", CHANNEL_LABELS["rmm"]
    if low.startswith("device package"):
        return "windows-msi", CHANNEL_LABELS["windows-msi"]
    return None


def channel_for_device(device: dict[str, Any], key_label: str = "") -> tuple[str, str]:
    """Return (channel id, channel label) for one device row."""
    source = str(device.get("source") or "").strip().lower()
    os_text = " ".join(
        str(device.get(k) or "") for k in ("operating_system", "os_version")
    ).lower()

    if source in ("intune", "graph") or source.startswith("intune"):
        return "intune-sync", CHANNEL_LABELS["intune-sync"]

    key_channel = _channel_from_key_label(key_label)
    if key_channel:
        return key_channel

    if source.startswith("agent") or source in ("collector", "lab-collector"):
        if "mac" in os_text or "darwin" in os_text:
            return "macos-agent", CHANNEL_LABELS["macos-agent"]
        if "win" in os_text:
            return "windows-agent", CHANNEL_LABELS["windows-agent"]
        if "linux" in os_text or "ubuntu" in os_text or "debian" in os_text or "fedora" in os_text or "red hat" in os_text:
            return "linux-agent", CHANNEL_LABELS["linux-agent"]
        return "windows-agent", CHANNEL_LABELS["windows-agent"]

    return "manual", CHANNEL_LABELS["manual"]


def _status_for(device: dict[str, Any]) -> tuple[str, str]:
    days = device.get("check_in_days")
    call = str(device.get("call_label") or "").lower()
    if days is None or days == "":
        return "never", "Never checked in"
    try:
        value = float(days)
    except (TypeError, ValueError):
        return "never", "Never checked in"
    if call == "ghost":
        return "ghost", "Ghost"
    if value >= STALE_DAYS:
        return "stale", f"Stale {int(value)}d"
    return "active", "Active"


def _key_state(row: dict[str, Any]) -> str:
    if row.get("revoked_at"):
        return "revoked"
    expires = _parse_dt(row.get("expires_at"))
    if expires and expires <= datetime.now(timezone.utc):
        return "expired"
    try:
        max_uses = int(row.get("max_uses") or 0)
        used = int(row.get("use_count") or 0)
    except (TypeError, ValueError):
        max_uses, used = 0, 0
    if max_uses > 0 and used >= max_uses:
        return "exhausted"
    return "active"


def _device_token_rows(conn, business_id: str) -> dict[str, dict[str, Any]]:
    """device_id -> token row joined to its enrollment key (Postgres only)."""
    out: dict[str, dict[str, Any]] = {}
    native = getattr(conn, "execute_native", None)
    if not callable(native):
        return out
    sql = """
        select t.device_id, t.created_at as joined_at, t.enrollment_id,
               e.label, e.key_prefix, e.expires_at, e.revoked_at,
               e.use_count, e.max_uses
        from public.device_tokens t
        left join public.enrollment_keys e on e.id = t.enrollment_id
        where t.business_id = %s
    """
    try:
        rows = native(sql, (business_id,)).fetchall()
    except Exception:
        # Tolerate a database where migration 19 (max_uses) has not been applied.
        try:
            rows = native(sql.replace(", e.max_uses", ""), (business_id,)).fetchall()
        except Exception:
            return out
    for raw in rows:
        row = dict(raw)
        out[str(row.get("device_id") or "")] = row
    return out


def _iso(value: Any) -> str | None:
    dt = _parse_dt(value)
    return dt.isoformat() if dt else (str(value) if value else None)


def onboarding_view(conn, business_id: str) -> dict[str, Any]:
    """Devices in this business with their onboarding channel and join key."""
    devices = list_devices(conn, business_id)
    tokens = _device_token_rows(conn, business_id)

    items: list[dict[str, Any]] = []
    channel_counts: dict[str, int] = {}
    key_usage: dict[str, dict[str, Any]] = {}
    active = stale = ghost = never = 0

    for row in devices:
        device = dict(row)
        device_id = str(device.get("id") or "")
        token = tokens.get(device_id) or {}
        key_label = str(token.get("label") or "")
        channel, channel_label = channel_for_device(device, key_label)
        channel_counts[channel] = channel_counts.get(channel, 0) + 1
        status, status_label = _status_for(device)
        if status == "active":
            active += 1
        elif status == "stale":
            stale += 1
        elif status == "ghost":
            ghost += 1
        else:
            never += 1

        joined_via = None
        enrollment_id = str(token.get("enrollment_id") or "")
        if enrollment_id:
            key_state = _key_state(token)
            joined_via = {
                "keyId": enrollment_id,
                "label": key_label or "Device join",
                "keyPrefix": str(token.get("key_prefix") or ""),
                "status": key_state,
                "expiresAt": _iso(token.get("expires_at")),
            }
            slot = key_usage.setdefault(
                enrollment_id,
                {
                    "keyId": enrollment_id,
                    "label": key_label or "Device join",
                    "keyPrefix": str(token.get("key_prefix") or ""),
                    "status": key_state,
                    "expiresAt": _iso(token.get("expires_at")),
                    "joinedDevices": 0,
                },
            )
            slot["joinedDevices"] += 1

        items.append(
            {
                "id": device_id,
                "name": device.get("device_name") or device.get("serial_number") or device_id,
                "manufacturer": device.get("manufacturer") or "",
                "model": device.get("model") or "",
                "serial": device.get("serial_number") or "",
                "os": device.get("operating_system") or "",
                "osVersion": device.get("os_version") or "",
                "user": device.get("user_upn") or "",
                "source": device.get("source") or "",
                "channel": channel,
                "channelLabel": channel_label,
                "joinedVia": joined_via,
                "joinedAt": _iso(token.get("joined_at") or device.get("enrolled_at") or device.get("updated_at")),
                "lastSeenAt": _iso(device.get("last_seen_at") or device.get("last_sync_at") or device.get("updated_at")),
                "checkInDays": device.get("check_in_days"),
                "status": status,
                "statusLabel": status_label,
                "glowScore": device.get("glow_score"),
                "callLabel": device.get("call_label"),
            }
        )

    items.sort(key=lambda d: (str(d.get("name") or "").lower(), str(d.get("id") or "")))
    channels = [
        {"id": cid, "label": CHANNEL_LABELS.get(cid, cid), "count": count}
        for cid, count in sorted(channel_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]
    keys = sorted(key_usage.values(), key=lambda k: (-int(k.get("joinedDevices") or 0), str(k.get("label") or "")))
    return {
        "businessId": business_id,
        "total": len(items),
        "active": active,
        "stale": stale,
        "ghost": ghost,
        "never": never,
        "channels": channels,
        "keys": keys,
        "devices": items,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
    }


def _tokens_for_devices(conn, device_ids: list[str]) -> list[dict[str, Any]]:
    native = getattr(conn, "execute_native", None)
    if not callable(native) or not device_ids:
        return []
    marks = ",".join("%s" for _ in device_ids)
    sql = f"select device_id, enrollment_id from public.device_tokens where device_id in ({marks})"
    try:
        return [dict(r) for r in native(sql, tuple(device_ids)).fetchall()]
    except Exception:
        return []


def offboard_devices(
    conn,
    business_id: str,
    device_ids: Any,
    *,
    revoke_keys: bool = False,
) -> dict[str, Any]:
    """Retire devices from GLOW Ops for one business.

    Removes the device rows (snapshots and group memberships cascade, device
    tokens are removed too so the endpoint can no longer check in). When
    ``revoke_keys`` is true, enrollment keys used by those devices are revoked;
    note that revoking a key also stops other devices that joined with it.
    """
    seen: set[str] = set()
    ids: list[str] = []
    if isinstance(device_ids, (list, tuple, set)):
        for raw in device_ids:
            value = str(raw or "").strip()
            if value and value not in seen:
                seen.add(value)
                ids.append(value)
    ids = ids[:MAX_OFFBOARD]
    result: dict[str, Any] = {
        "removed": 0,
        "removedIds": [],
        "missingIds": ids[:],
        "revokedKeys": [],
    }
    if not ids:
        return result

    marks = ",".join("?" for _ in ids)
    rows = conn.execute(
        f"SELECT id FROM devices WHERE tenant_id = ? AND id IN ({marks})",
        [business_id, *ids],
    ).fetchall()
    found_ids = [str(dict(r).get("id")) for r in rows if dict(r).get("id") is not None]
    result["missingIds"] = [i for i in ids if i not in set(found_ids)]
    if not found_ids:
        return result

    tokens = _tokens_for_devices(conn, found_ids)
    enrollment_ids = sorted({str(t.get("enrollment_id") or "") for t in tokens if t.get("enrollment_id")})

    # device_tokens has ON DELETE CASCADE in Postgres; delete explicitly too so
    # older schemas and SQLite-style stores never leave a live token behind.
    native = getattr(conn, "execute_native", None)
    if callable(native):
        dmarks = ",".join("%s" for _ in found_ids)
        try:
            native(
                f"delete from public.device_tokens where device_id in ({dmarks})",
                tuple(found_ids),
            )
        except Exception:
            pass

    fmarks = ",".join("?" for _ in found_ids)
    cur = conn.execute(
        f"DELETE FROM devices WHERE tenant_id = ? AND id IN ({fmarks})",
        [business_id, *found_ids],
    )
    conn.commit()
    result["removed"] = int(getattr(cur, "rowcount", 0) or 0) or len(found_ids)
    result["removedIds"] = found_ids

    if revoke_keys and enrollment_ids:
        emarks = ",".join("?" for _ in enrollment_ids)
        now_iso = datetime.now(timezone.utc).isoformat()
        try:
            key_rows = conn.execute(
                f"SELECT id, label, key_prefix FROM enrollment_keys "
                f"WHERE business_id = ? AND revoked_at IS NULL AND id IN ({emarks})",
                [business_id, *enrollment_ids],
            ).fetchall()
        except Exception:
            key_rows = []
        if key_rows:
            conn.execute(
                f"UPDATE enrollment_keys SET revoked_at = ? "
                f"WHERE business_id = ? AND revoked_at IS NULL AND id IN ({emarks})",
                [now_iso, business_id, *enrollment_ids],
            )
            conn.commit()
            result["revokedKeys"] = [
                {
                    "id": str(dict(r).get("id") or ""),
                    "label": str(dict(r).get("label") or ""),
                    "keyPrefix": str(dict(r).get("key_prefix") or ""),
                }
                for r in key_rows
            ]
    return result
