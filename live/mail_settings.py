"""Partner-level outgoing email settings ("mailing agent").

A partner can connect the mailbox that GLOW Ops alerts are sent from. When a
per-partner SMTP host is saved, alerts use that mailbox to send. Otherwise the
platform SMTP gateway is used with the partner's From address (if set).
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_HOST_RE = re.compile(r"^[A-Za-z0-9]([A-Za-z0-9.\-]{0,251}[A-Za-z0-9])?$")

TABLE_PG = """
create table if not exists public.partner_mail_settings (
  partner_id text primary key,
  from_email text not null default '',
  from_name text not null default '',
  reply_to text not null default '',
  smtp_host text not null default '',
  smtp_port integer not null default 587,
  smtp_user text not null default '',
  smtp_password text not null default '',
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
)
"""

TABLE_SQLITE = """
create table if not exists partner_mail_settings (
  partner_id text primary key,
  from_email text not null default '',
  from_name text not null default '',
  reply_to text not null default '',
  smtp_host text not null default '',
  smtp_port integer not null default 587,
  smtp_user text not null default '',
  smtp_password text not null default '',
  enabled integer not null default 1,
  updated_at text not null default ''
)
"""

_ensured = False


def ensure_schema(conn) -> None:
    global _ensured
    if _ensured:
        return
    if hasattr(conn, "execute_native"):
        conn.execute_native(TABLE_PG)
    else:
        conn.execute(TABLE_SQLITE)
        if hasattr(conn, "commit"):
            conn.commit()
    _ensured = True


def _row(conn, partner_id: str) -> dict[str, Any] | None:
    ensure_schema(conn)
    if hasattr(conn, "execute_native"):
        row = conn.execute_native(
            "select * from public.partner_mail_settings where partner_id = %s",
            (partner_id,),
        ).fetchone()
    else:
        row = conn.execute(
            "select * from partner_mail_settings where partner_id = ?",
            (partner_id,),
        ).fetchone()
    return dict(row) if row else None


def _out(row: dict[str, Any] | None) -> dict[str, Any]:
    if not row:
        return {
            "email": "",
            "fromName": "",
            "replyTo": "",
            "smtpHost": "",
            "smtpPort": 587,
            "smtpUser": "",
            "passwordSet": False,
            "enabled": True,
        }
    return {
        "email": str(row.get("from_email") or ""),
        "fromName": str(row.get("from_name") or ""),
        "replyTo": str(row.get("reply_to") or ""),
        "smtpHost": str(row.get("smtp_host") or ""),
        "smtpPort": int(row.get("smtp_port") or 587),
        "smtpUser": str(row.get("smtp_user") or ""),
        "passwordSet": bool(row.get("smtp_password")),
        "enabled": bool(row.get("enabled", True)),
    }


def get_settings(conn, partner_id: str) -> dict[str, Any]:
    return _out(_row(conn, partner_id))


def _clean(value: Any, limit: int = 200) -> str:
    return str(value or "").strip()[:limit]


def save_settings(conn, partner_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    ensure_schema(conn)
    current = _row(conn, partner_id) or {}
    email = _clean(payload.get("email")).lower()
    from_name = _clean(payload.get("fromName"), 80)
    reply_to = _clean(payload.get("replyTo")).lower()
    smtp_host = _clean(payload.get("smtpHost"), 200)
    smtp_user = _clean(payload.get("smtpUser"), 200)
    password = str(payload.get("smtpPassword") or "")
    if payload.get("clearPassword"):
        password = ""
    elif not password:
        password = str(current.get("smtp_password") or "")
    try:
        smtp_port = int(payload.get("smtpPort") or current.get("smtp_port") or 587)
    except (TypeError, ValueError):
        raise ValueError("SMTP port must be a number.")
    if not (1 <= smtp_port <= 65535):
        raise ValueError("SMTP port must be between 1 and 65535.")
    enabled = payload.get("enabled")
    enabled = bool(enabled) if enabled is not None else bool(current.get("enabled", True))

    if email and not _EMAIL_RE.match(email):
        raise ValueError("Enter a valid From email address.")
    if reply_to and not _EMAIL_RE.match(reply_to):
        raise ValueError("Enter a valid Reply-To email address.")
    if smtp_host and not _HOST_RE.match(smtp_host):
        raise ValueError("Enter a valid SMTP host.")
    if smtp_host and not email:
        raise ValueError("Add the From email address that matches this SMTP mailbox.")

    now = datetime.now(timezone.utc).isoformat()
    if hasattr(conn, "execute_native"):
        conn.execute_native(
            """
            insert into public.partner_mail_settings (
              partner_id, from_email, from_name, reply_to, smtp_host, smtp_port,
              smtp_user, smtp_password, enabled, updated_at
            ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,now())
            on conflict (partner_id) do update set
              from_email = excluded.from_email,
              from_name = excluded.from_name,
              reply_to = excluded.reply_to,
              smtp_host = excluded.smtp_host,
              smtp_port = excluded.smtp_port,
              smtp_user = excluded.smtp_user,
              smtp_password = excluded.smtp_password,
              enabled = excluded.enabled,
              updated_at = now()
            """,
            (partner_id, email, from_name, reply_to, smtp_host, smtp_port, smtp_user, password, enabled),
        )
    else:
        conn.execute(
            """
            insert into partner_mail_settings (
              partner_id, from_email, from_name, reply_to, smtp_host, smtp_port,
              smtp_user, smtp_password, enabled, updated_at
            ) values (?,?,?,?,?,?,?,?,?,?)
            on conflict(partner_id) do update set
              from_email=excluded.from_email,
              from_name=excluded.from_name,
              reply_to=excluded.reply_to,
              smtp_host=excluded.smtp_host,
              smtp_port=excluded.smtp_port,
              smtp_user=excluded.smtp_user,
              smtp_password=excluded.smtp_password,
              enabled=excluded.enabled,
              updated_at=excluded.updated_at
            """,
            (partner_id, email, from_name, reply_to, smtp_host, smtp_port, smtp_user, password, 1 if enabled else 0, now),
        )
        if hasattr(conn, "commit"):
            conn.commit()
    return _out(_row(conn, partner_id))


def sender_config(conn, partner_id: str) -> dict[str, Any] | None:
    """Real SMTP config for alert delivery. None when the partner has not set one."""
    try:
        row = _row(conn, partner_id)
    except Exception:
        return None
    if not row:
        return None
    enabled = bool(row.get("enabled", True))
    email = str(row.get("from_email") or "").strip().lower()
    host = str(row.get("smtp_host") or "").strip()
    if not enabled or not email:
        return None
    out: dict[str, Any] = {
        "email": email,
        "name": str(row.get("from_name") or "").strip(),
        "replyTo": str(row.get("reply_to") or "").strip(),
    }
    if host:
        out["smtp"] = {
            "host": host,
            "port": int(row.get("smtp_port") or 587),
            "user": str(row.get("smtp_user") or "").strip(),
            "password": str(row.get("smtp_password") or ""),
        }
    return out
