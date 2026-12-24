"""Business join/enrollment keys — strong key+password, expiring, join-only scope.

Controls aligned to a SaaS access-control baseline (unique secret, hashed at rest,
time-bound, purpose-limited to device join/inventory upload). Not a compliance claim.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets
import sqlite3
import string
import threading
import time
from datetime import datetime, timedelta, timezone
from typing import Any

_password_ok_until: dict[tuple[str, str], float] = {}
_password_ok_lock = threading.Lock()

ENROLLMENT_SCHEMA = """
CREATE TABLE IF NOT EXISTS enrollment_keys (
  id TEXT PRIMARY KEY,
  partner_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  label TEXT NOT NULL,
  key_code TEXT NOT NULL UNIQUE,
  secret_hash TEXT NOT NULL,
  secret_salt TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'device-join',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_used_at TEXT,
  use_count INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_enroll_partner ON enrollment_keys(partner_id);
CREATE INDEX IF NOT EXISTS idx_enroll_business ON enrollment_keys(business_id);
CREATE INDEX IF NOT EXISTS idx_enroll_code ON enrollment_keys(key_code);
"""

# Join keys hard-cap: 30 days (tight window for device onboarding).
MAX_TTL_HOURS = 24 * 30
DEFAULT_TTL_HOURS = 24
MAX_DEVICE_LIMIT = 100_000
PBKDF2_ITERATIONS = 180_000


def ensure_enrollment_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(ENROLLMENT_SCHEMA)
    # Local SQLite databases created before max_uses shipped: add the column.
    # Postgres schema is managed by supabase/migrations.
    if not hasattr(conn, "execute_native"):
        try:
            conn.execute(
                "ALTER TABLE enrollment_keys ADD COLUMN max_uses INTEGER NOT NULL DEFAULT 0"
            )
        except Exception:
            pass
    conn.commit()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime | None = None) -> str:
    return (dt or _now()).isoformat()


def _parse_iso(value: str | datetime) -> datetime:
    if isinstance(value, datetime):
        dt = value
    else:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _hash_secret(secret: str, salt: bytes | None = None) -> tuple[str, str]:
    salt_b = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", secret.encode("utf-8"), salt_b, PBKDF2_ITERATIONS)
    return digest.hex(), salt_b.hex()


def _verify_secret(secret: str, secret_hash: str, secret_salt: str) -> bool:
    salt_b = bytes.fromhex(secret_salt)
    digest, _ = _hash_secret(secret, salt_b)
    return hmac.compare_digest(digest, secret_hash)


def _password_matches(row: Any, password: str) -> bool:
    """The slow hash runs once per key. Later check-ins reuse that result for 15 minutes."""
    key = (str(row["id"]), hashlib.sha256(password.encode("utf-8")).hexdigest())
    now = time.monotonic()
    with _password_ok_lock:
        if _password_ok_until.get(key, 0) > now:
            return True
    if not _verify_secret(password, row["secret_hash"], row["secret_salt"]):
        return False
    with _password_ok_lock:
        _password_ok_until[key] = time.monotonic() + 900
        if len(_password_ok_until) > 4000:
            _password_ok_until.clear()
    return True


def _strong_password(length: int = 28) -> str:
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*-_=+"
    # Guarantee complexity classes
    parts = [
        secrets.choice(string.ascii_uppercase),
        secrets.choice(string.ascii_lowercase),
        secrets.choice(string.digits),
        secrets.choice("!@#$%^&*-_=+"),
    ]
    parts += [secrets.choice(alphabet) for _ in range(length - 4)]
    # shuffle
    for i in range(len(parts) - 1, 0, -1):
        j = secrets.randbelow(i + 1)
        parts[i], parts[j] = parts[j], parts[i]
    return "".join(parts)


def _key_code() -> str:
    # Secret-style join key: sk_ prefix + 36 mixed-case alphanumerics.
    alphabet = string.ascii_letters + string.digits
    return "sk_" + "".join(secrets.choice(alphabet) for _ in range(36))


def supports_max_uses(conn: sqlite3.Connection) -> bool:
    """True when enrollment_keys has migration 19's max_uses column.

    Production Postgres schema is managed out-of-band; minting must keep working
    if the app ships ahead of the migration instead of raising and dropping the
    response (which surfaces as a proxy 502).
    """
    try:
        conn.execute("SELECT max_uses FROM enrollment_keys LIMIT 1").fetchall()
        return True
    except Exception:
        return False


def mint_enrollment_key(
    conn: sqlite3.Connection,
    *,
    partner_id: str,
    business_id: str,
    label: str = "Device join",
    ttl_hours: int = DEFAULT_TTL_HOURS,
    max_uses: int = 0,
) -> dict[str, Any]:
    ensure_enrollment_schema(conn)
    ttl = max(1, min(int(ttl_hours), MAX_TTL_HOURS))
    limit = max(0, min(int(max_uses or 0), MAX_DEVICE_LIMIT))
    has_limit_column = supports_max_uses(conn)
    key_id = "enroll_" + secrets.token_hex(8)
    code = _key_code()
    # collision retry
    for _ in range(5):
        exists = conn.execute("SELECT 1 FROM enrollment_keys WHERE key_code = ?", (code,)).fetchone()
        if not exists:
            break
        code = _key_code()
    password = _strong_password(28)
    secret_hash, secret_salt = _hash_secret(password)
    expires = _now() + timedelta(hours=ttl)
    if has_limit_column:
        conn.execute(
            """
            INSERT INTO enrollment_keys (
              id, partner_id, business_id, label, key_code, secret_hash, secret_salt,
              key_prefix, scope, created_at, expires_at, max_uses
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                key_id,
                partner_id,
                business_id,
                (label or "Device join").strip(),
                code,
                secret_hash,
                secret_salt,
                code[:12],
                "device-join",
                _iso(),
                _iso(expires),
                limit,
            ),
        )
    else:
        conn.execute(
            """
            INSERT INTO enrollment_keys (
              id, partner_id, business_id, label, key_code, secret_hash, secret_salt,
              key_prefix, scope, created_at, expires_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                key_id,
                partner_id,
                business_id,
                (label or "Device join").strip(),
                code,
                secret_hash,
                secret_salt,
                code[:12],
                "device-join",
                _iso(),
                _iso(expires),
            ),
        )
    conn.commit()
    effective_limit = limit if has_limit_column else 0
    dashboard_url = (os.environ.get("GLOWOPS_PUBLIC_URL") or "https://getglowop.com").rstrip("/")
    return {
        "id": key_id,
        "businessId": business_id,
        "label": label,
        "joinKey": code,
        "joinPassword": password,
        "dashboardUrl": dashboard_url,
        "scope": "device-join",
        "expiresAt": _iso(expires),
        "ttlHours": ttl,
        "maxUses": effective_limit,
        "oneTime": effective_limit == 1,
        "usesRemaining": None if effective_limit == 0 else effective_limit,
        "note": "Copy now — GLOW Ops stores only a hash. After expiry this key cannot join devices or take their reports.",
    }


def mask_key_code(code: str) -> str:
    """Show the start and end of a join key, hiding the middle."""
    code = str(code or "").strip()
    if not code:
        return ""
    if len(code) <= 8:
        return code[:2] + "…"
    return f"{code[:7]}…{code[-4:]}"


def list_enrollment_keys(conn: sqlite3.Connection, partner_id: str) -> list[dict[str, Any]]:
    ensure_enrollment_schema(conn)
    # Tolerate a Postgres database where migration 19 (max_uses) has not run yet.
    try:
        rows = conn.execute(
            """
            SELECT id, business_id, label, key_code, key_prefix, scope, created_at, expires_at,
                   revoked_at, last_used_at, use_count, max_uses
            FROM enrollment_keys
            WHERE partner_id = ?
            ORDER BY created_at DESC
            """,
            (partner_id,),
        ).fetchall()
    except Exception:
        rows = conn.execute(
            """
            SELECT id, business_id, label, key_code, key_prefix, scope, created_at, expires_at,
                   revoked_at, last_used_at, use_count
            FROM enrollment_keys
            WHERE partner_id = ?
            ORDER BY created_at DESC
            """,
            (partner_id,),
        ).fetchall()
    out = []
    now = _now()
    for r in rows:
        d = dict(r)
        d.setdefault("max_uses", 0)
        # Never return the full join key from the ledger. It is shown once at mint
        # time; afterwards only the masked middle-hidden form is listed.
        raw_code = str(d.pop("key_code", "") or "")
        d["key_masked"] = mask_key_code(raw_code)
        d["key_code"] = d["key_masked"]
        try:
            exp = _parse_iso(d["expires_at"])
            d["expired"] = exp <= now
        except ValueError:
            d["expired"] = True
        max_uses = int(d.get("max_uses") or 0)
        used = int(d.get("use_count") or 0)
        d["max_uses"] = max_uses
        d["uses_remaining"] = None if max_uses <= 0 else max(0, max_uses - used)
        d["one_time"] = max_uses == 1
        if d.get("revoked_at"):
            d["status"] = "revoked"
        elif d["expired"]:
            d["status"] = "expired"
        elif max_uses > 0 and used >= max_uses:
            d["status"] = "exhausted"
        else:
            d["status"] = "active"
        out.append(d)
    return out


def revoke_enrollment_key(conn: sqlite3.Connection, partner_id: str, key_id: str) -> bool:
    cur = conn.execute(
        """
        UPDATE enrollment_keys SET revoked_at = ?
        WHERE id = ? AND partner_id = ? AND revoked_at IS NULL
        """,
        (_iso(), key_id, partner_id),
    )
    conn.commit()
    return cur.rowcount > 0


def delete_enrollment_key(conn: sqlite3.Connection, partner_id: str, key_id: str) -> bool:
    """Permanently remove a revoked key. Active/expired keys must be revoked first."""
    ensure_enrollment_schema(conn)
    cur = conn.execute(
        """
        DELETE FROM enrollment_keys
        WHERE id = ? AND partner_id = ? AND revoked_at IS NOT NULL
        """,
        (key_id, partner_id),
    )
    conn.commit()
    return cur.rowcount > 0


def bulk_enrollment_action(
    conn: sqlite3.Connection, partner_id: str, key_ids: list[str], action: str
) -> int:
    """Revoke or remove several keys owned by one partner. Returns affected count.

    ``action="revoke"`` stops joins for active/expired keys. ``action="delete"``
    revokes anything still open, then deletes the selected rows permanently.
    """
    ids = [str(x).strip() for x in (key_ids or []) if str(x or "").strip()]
    if not ids:
        return 0
    ids = ids[:500]
    ensure_enrollment_schema(conn)
    now = _iso()
    marks = ",".join("?" for _ in ids)
    cur = conn.execute(
        f"UPDATE enrollment_keys SET revoked_at = ? "
        f"WHERE partner_id = ? AND revoked_at IS NULL AND id IN ({marks})",
        [now, partner_id, *ids],
    )
    revoked = cur.rowcount
    if action == "delete":
        cur = conn.execute(
            f"DELETE FROM enrollment_keys WHERE partner_id = ? AND id IN ({marks})",
            [partner_id, *ids],
        )
        conn.commit()
        return cur.rowcount
    conn.commit()
    return revoked


def verify_enrollment(
    conn: sqlite3.Connection,
    *,
    join_key: str | None,
    join_password: str | None = "",
    business_id: str | None = None,
    allow_expired_refresh: bool = False,
    record_use: bool = True,
) -> dict[str, Any] | None:
    """Validate a join key. Returns business binding or None.

    The join key is the credential. When an older client also sends a join
    password, it must match; a blank password is accepted so key-only joins work.
    Expired and revoked keys fail closed. An expired key cannot join a device
    or accept another report from one that already joined.
    ``allow_expired_refresh`` is ignored.
    """
    ensure_enrollment_schema(conn)
    if not join_key:
        return None
    code = join_key.strip().replace(" ", "")
    row = conn.execute(
        "SELECT * FROM enrollment_keys WHERE key_code = ? COLLATE NOCASE",
        (code,),
    ).fetchone()
    if not row:
        return None
    if row["revoked_at"]:
        return None
    expired = False
    try:
        expired = _parse_iso(row["expires_at"]) <= _now()
    except ValueError:
        return None
    _ = allow_expired_refresh
    if expired:
        return None
    if join_password and not _password_matches(row, join_password):
        return None
    if business_id and business_id != row["business_id"]:
        # Client-claimed business must match key binding
        return None
    max_uses = int(row["max_uses"] or 0) if "max_uses" in row.keys() else 0
    used = int(row["use_count"] or 0)
    if record_use and max_uses > 0 and used >= max_uses:
        return None
    if record_use:
        conn.execute(
            """
            UPDATE enrollment_keys
            SET last_used_at = ?, use_count = use_count + 1
            WHERE id = ?
            """,
            (_iso(), row["id"]),
        )
        conn.commit()
    return {
        "enrollmentId": row["id"],
        "partnerId": row["partner_id"],
        "businessId": row["business_id"],
        "scope": row["scope"],
        "expiresAt": row["expires_at"],
        "label": row["label"],
        "expired": expired,
        "refreshOnly": expired,
    }


def key_open(expires_at: Any) -> bool:
    try:
        return _parse_iso(expires_at) > _now()
    except (TypeError, ValueError):
        return False


def align_reporting(
    conn: sqlite3.Connection,
    partner_id: str,
    until: datetime | None,
    *,
    cap: bool = False,
) -> None:
    """Move this partner's join keys to the reporting window.

    A trial caps every key at the trial end. A paid or free account extends
    keys that would die sooner. Anything else expires them now.
    """
    ensure_enrollment_schema(conn)
    now = _now()
    if until and until > now and cap:
        conn.execute(
            """
            UPDATE enrollment_keys
            SET expires_at = ?
            WHERE partner_id = ? AND revoked_at IS NULL
            """,
            (_iso(until), partner_id),
        )
    elif until and until > now:
        conn.execute(
            """
            UPDATE enrollment_keys
            SET expires_at = ?
            WHERE partner_id = ? AND revoked_at IS NULL AND expires_at < ?
            """,
            (_iso(until), partner_id, _iso(until)),
        )
    else:
        stamp = _iso(now)
        conn.execute(
            """
            UPDATE enrollment_keys
            SET expires_at = ?
            WHERE partner_id = ? AND revoked_at IS NULL AND expires_at > ?
            """,
            (stamp, partner_id, stamp),
        )
    conn.commit()


_renew_until: dict[str, tuple[float, bool]] = {}


def renew_reporting(conn: sqlite3.Connection, partner_id: str) -> bool:
    """Refresh key expiry from billing. True when devices may keep reporting."""
    now = time.monotonic()
    hit = _renew_until.get(partner_id)
    if hit and hit[0] > now:
        return hit[1]
    ok = False
    try:
        ok = _sync_reporting(conn, partner_id)
    except Exception as exc:
        print(f"reporting renewal failed: {exc}", flush=True)
        ok = False
    _renew_until[partner_id] = (now + 900, ok)
    if len(_renew_until) > 4000:
        _renew_until.clear()
    return ok


def _sync_reporting(conn: sqlite3.Connection, partner_id: str) -> bool:
    from billing import (
        Billing,
        StripeClient,
        apply_license,
        partner_license,
        reporting_deadline,
        stripe_key,
    )

    if not stripe_key():
        return False
    row = conn.execute("SELECT email FROM partners WHERE id = ?", (partner_id,)).fetchone()
    if not row or not row["email"]:
        return False
    mode = partner_license(conn, partner_id)
    if mode == "free":
        until = reporting_deadline({"license": "free", "status": "active"})
        align_reporting(conn, partner_id, until, cap=False)
        return True
    summary = Billing(StripeClient(stripe_key())).summary(str(row["email"]), 0, 0)
    summary = apply_license(summary, mode)
    until = reporting_deadline(summary)
    cap = str(summary.get("status") or "") == "trialing"
    align_reporting(conn, partner_id, until, cap=cap)
    return bool(until and until > _now())


def _expired_partner_id(
    conn: sqlite3.Connection,
    join_key: str | None,
    join_password: str | None,
    business_id: str | None,
) -> str | None:
    """Partner id when the key (and optional password) matches and is already expired."""
    ensure_enrollment_schema(conn)
    if not join_key:
        return None
    code = join_key.strip().replace(" ", "")
    row = conn.execute(
        "SELECT * FROM enrollment_keys WHERE key_code = ? COLLATE NOCASE",
        (code,),
    ).fetchone()
    if not row or row["revoked_at"]:
        return None
    if business_id and business_id != row["business_id"]:
        return None
    if join_password and not _password_matches(row, join_password):
        return None
    if key_open(row["expires_at"]):
        return None
    return str(row["partner_id"])


def verify_for_report(
    conn: sqlite3.Connection,
    *,
    join_key: str | None,
    join_password: str | None = "",
    business_id: str | None = None,
    allow_expired_refresh: bool = False,
    record_use: bool = True,
) -> dict[str, Any] | None:
    """Same as verify_enrollment. If the key is expired, billing can extend it once."""
    found = verify_enrollment(
        conn,
        join_key=join_key,
        join_password=join_password,
        business_id=business_id,
        allow_expired_refresh=allow_expired_refresh,
        record_use=record_use,
    )
    if found:
        return found
    partner_id = _expired_partner_id(conn, join_key, join_password, business_id)
    if not partner_id or not renew_reporting(conn, partner_id):
        return None
    return verify_enrollment(
        conn,
        join_key=join_key,
        join_password=join_password,
        business_id=business_id,
        record_use=record_use,
    )
