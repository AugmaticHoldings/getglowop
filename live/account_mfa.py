"""Email MFA for account password changes and Clerk password update.

A signed-in partner requests a 6-digit code; the code is emailed to the
account's address and stored hashed for 10 minutes. The password update
endpoint refuses to proceed without a valid code, verifies the current
password with Clerk, then updates the password through Clerk's Backend API.
"""
from __future__ import annotations

import hashlib
import json
import secrets
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

CODE_TTL_SECONDS = 600
RESEND_COOLDOWN_SECONDS = 30
MAX_ATTEMPTS = 5
MAX_CODES_PER_HOUR = 8
PURPOSE = "password"


class ClerkApiError(RuntimeError):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def ensure_account_mfa_schema(conn) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS account_mfa_codes (
          id text PRIMARY KEY,
          partner_id text NOT NULL,
          email text NOT NULL,
          purpose text NOT NULL DEFAULT 'password',
          code_hash text NOT NULL,
          expires_at bigint NOT NULL,
          consumed_at bigint,
          attempts integer NOT NULL DEFAULT 0,
          created_at bigint NOT NULL
        )
        """
    )


def _hash_code(partner_id: str, code: str) -> str:
    import os

    pepper = (os.environ.get("GLOWOPS_MFA_PEPPER") or "glowops-account-mfa-v1").strip()
    raw = f"{partner_id}:{PURPOSE}:{code}:{pepper}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _mask_email(email: str) -> str:
    local, _, domain = (email or "").partition("@")
    if not local or not domain:
        return email or ""
    if len(local) <= 1:
        shown = local[0] + "•••"
    elif len(local) == 2:
        shown = local[0] + "•••" + local[1]
    else:
        shown = local[0] + "•••" + local[-1]
    return f"{shown}@{domain}"


def _partner_identity(partner: dict[str, Any]) -> tuple[str, str]:
    """Return (email, clerkUserId) for the signed-in partner."""
    from clerk_auth import (
        clerk_user_id_from_partner,
        clerk_user_primary_email,
        is_synthetic_partner_email,
    )

    uid = clerk_user_id_from_partner(partner)
    email = str(partner.get("email") or "").strip().lower()
    if (not email or is_synthetic_partner_email(email)) and uid:
        email = (clerk_user_primary_email(uid) or "").strip().lower()
    return email, uid


def _cleanup(conn, now: int) -> None:
    try:
        conn.execute(
            "DELETE FROM account_mfa_codes WHERE created_at < ?",
            (now - 86400,),
        )
    except Exception:
        pass


def send_password_code(conn, partner: dict[str, Any]) -> dict[str, Any]:
    from alerts import _send_email
    from support_inbox import smtp_ready

    email, uid = _partner_identity(partner or {})
    if not uid:
        raise ValueError("Sign in with Clerk to change your password.")
    if not email or "@" not in email:
        raise ValueError("Your account has no email address on file.")
    if not smtp_ready():
        raise RuntimeError(
            "Email verification is not configured on this host yet. Email support@getglowop.com for help."
        )

    partner_id = str(partner.get("id") or "")
    now = int(time.time())
    _cleanup(conn, now)
    latest = conn.execute(
        "SELECT created_at FROM account_mfa_codes WHERE partner_id = ? AND purpose = ? ORDER BY created_at DESC LIMIT 1",
        (partner_id, PURPOSE),
    ).fetchone()
    if latest:
        elapsed = now - int(latest["created_at"] or 0)
        if elapsed < RESEND_COOLDOWN_SECONDS:
            wait = max(1, RESEND_COOLDOWN_SECONDS - elapsed)
            raise ValueError(f"Please wait {wait}s before requesting another code.")
    hourly = conn.execute(
        "SELECT COUNT(*) AS c FROM account_mfa_codes WHERE partner_id = ? AND purpose = ? AND created_at > ?",
        (partner_id, PURPOSE, now - 3600),
    ).fetchone()
    if int((hourly or {}).get("c") or 0) >= MAX_CODES_PER_HOUR:
        raise ValueError("Too many verification codes requested. Try again later.")

    code = f"{secrets.randbelow(1_000_000):06d}"
    row_id = "mfa_" + secrets.token_hex(10)
    conn.execute(
        "UPDATE account_mfa_codes SET consumed_at = ? WHERE partner_id = ? AND purpose = ? AND consumed_at IS NULL",
        (now, partner_id, PURPOSE),
    )
    conn.execute(
        """
        INSERT INTO account_mfa_codes (
          id, partner_id, email, purpose, code_hash, expires_at, consumed_at, attempts, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?)
        """,
        (row_id, partner_id, email, PURPOSE, _hash_code(partner_id, code), now + CODE_TTL_SECONDS, now),
    )

    name = str(partner.get("name") or "").strip() or "there"
    subject = "Your GLOW Ops verification code"
    body = "\n".join(
        [
            f"Hello {name},",
            "",
            "Your GLOW Ops verification code is:",
            "",
            f"    {code}",
            "",
            "Enter this code to change your password. It expires in 10 minutes.",
            "",
            "If you did not request this, ignore this email and your password will not change.",
            "",
            "— GLOW Ops Security",
        ]
    )
    try:
        _send_email([email], subject, body)
    except Exception as exc:
        try:
            conn.execute("DELETE FROM account_mfa_codes WHERE id = ?", (row_id,))
        except Exception:
            pass
        raise RuntimeError("Could not send the verification email. Try again shortly.") from exc

    return {
        "ok": True,
        "sent": True,
        "email": _mask_email(email),
        "expiresInSeconds": CODE_TTL_SECONDS,
        "resendAfterSeconds": RESEND_COOLDOWN_SECONDS,
    }


def _check_code(conn, partner_id: str, code: str) -> dict[str, Any]:
    entered = str(code or "").strip()
    if not entered:
        raise ValueError("Enter the verification code we emailed you.")
    row = conn.execute(
        """
        SELECT * FROM account_mfa_codes
        WHERE partner_id = ? AND purpose = ? AND consumed_at IS NULL
        ORDER BY created_at DESC LIMIT 1
        """,
        (partner_id, PURPOSE),
    ).fetchone()
    if not row:
        raise ValueError("No active verification code. Send a new code to your email.")
    now = int(time.time())
    if int(row.get("expires_at") or 0) < now:
        raise ValueError("That verification code expired. Send a new code.")
    if int(row.get("attempts") or 0) >= MAX_ATTEMPTS:
        raise ValueError("Too many incorrect attempts. Send a new code.")
    if not secrets.compare_digest(str(row.get("code_hash") or ""), _hash_code(partner_id, entered)):
        conn.execute(
            "UPDATE account_mfa_codes SET attempts = attempts + 1 WHERE id = ?",
            (row["id"],),
        )
        raise ValueError("That verification code is not correct.")
    return row


def _clerk_api(method: str, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    from clerk_auth import _secret_key

    secret = _secret_key()
    if not secret:
        raise RuntimeError("Clerk is not configured on this server.")
    url = "https://api.clerk.com/v1" + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "Authorization": f"Bearer {secret}",
            "Content-Type": "application/json",
        },
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8", "replace")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        detail: Any = {}
        try:
            detail = json.loads(raw) if raw else {}
        except Exception:
            detail = {}
        message = ""
        if isinstance(detail, dict):
            errs = detail.get("errors")
            if isinstance(errs, list) and errs and isinstance(errs[0], dict):
                first = errs[0]
                message = str(first.get("long_message") or first.get("message") or first.get("code") or "")
            if not message:
                message = str(detail.get("message") or detail.get("error") or "")
        if not message:
            message = raw[:200].strip()
        raise ClerkApiError(exc.code, message or f"Clerk request failed ({exc.code})") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError("Could not reach Clerk. Try again shortly.") from exc


def _friendly_password_error(message: str) -> str:
    low = (message or "").lower()
    if "pwned" in low or "breach" in low:
        return "That password has appeared in a data breach. Choose a different password."
    if "length" in low or "too short" in low or "at least 8" in low:
        return "New password must be at least 8 characters."
    if "common" in low or "weak" in low:
        return "That password is too easy to guess. Choose a stronger password."
    return message[:240] or "Could not update your password."


def change_password(
    conn,
    partner: dict[str, Any],
    *,
    current_password: str,
    new_password: str,
    confirm_password: str | None = None,
    code: str = "",
    sign_out_other: bool = False,
) -> dict[str, Any]:
    email, uid = _partner_identity(partner or {})
    if not uid:
        raise ValueError("Sign in with Clerk to change your password.")
    partner_id = str(partner.get("id") or "")
    current_pw = str(current_password or "")
    next_pw = str(new_password or "")
    if len(next_pw) < 8:
        raise ValueError("New password must be at least 8 characters.")
    if confirm_password is not None and next_pw != str(confirm_password):
        raise ValueError("New password and confirmation do not match.")
    if current_pw and next_pw == current_pw:
        raise ValueError("New password must be different from your current password.")

    # Email MFA is mandatory: refuse to continue without a valid emailed code.
    row = _check_code(conn, partner_id, code)

    user_path = f"/users/{urllib.parse.quote(uid, safe='')}"
    try:
        user = _clerk_api("GET", user_path)
    except ClerkApiError as exc:
        raise RuntimeError("Could not load your Clerk account. Try again shortly.") from exc
    password_enabled = bool((user or {}).get("password_enabled", True))

    if password_enabled:
        if not current_pw:
            raise ValueError("Enter your current password.")
        try:
            verified = _clerk_api("POST", f"{user_path}/verify_password", {"password": current_pw})
        except ClerkApiError as exc:
            if exc.status == 400:
                raise ValueError("Your account does not have a password set yet.") from exc
            if exc.status == 403:
                raise ValueError("Your account is temporarily locked after too many attempts. Try again later.") from exc
            raise ValueError("Current password is incorrect.") from exc
        if not (isinstance(verified, dict) and verified.get("verified")):
            raise ValueError("Current password is incorrect.")

    update: dict[str, Any] = {"password": next_pw}
    if sign_out_other:
        update["sign_out_of_other_sessions"] = True
    try:
        _clerk_api("PATCH", user_path, update)
    except ClerkApiError as exc:
        raise ValueError(_friendly_password_error(exc.message)) from exc

    now = int(time.time())
    try:
        conn.execute("UPDATE account_mfa_codes SET consumed_at = ? WHERE id = ?", (now, row["id"]))
    except Exception:
        pass

    return {"ok": True, "signedOutOthers": bool(sign_out_other), "email": _mask_email(email)}
