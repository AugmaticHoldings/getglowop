#!/usr/bin/env python3
"""GLOW Ops agent protocol: join once, then check in with a device token."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import socket
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

VERSION = "0.4.1"
DEFAULT_URL = os.environ.get("GLOWOPS_URL", "https://getglowop.com").rstrip("/")
TOKEN_PATH = Path(os.environ.get("GLOWOPS_TOKEN_FILE") or Path(__file__).with_name("agent.token.json"))


def _post(url: str, payload: dict) -> dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json", "User-Agent": f"GlowOpsAgent/{VERSION}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _load() -> dict:
    if not TOKEN_PATH.is_file():
        return {}
    return json.loads(TOKEN_PATH.read_text(encoding="utf-8"))


def _save(doc: dict) -> None:
    TOKEN_PATH.write_text(json.dumps(doc, indent=2), encoding="utf-8")


def _sidecar() -> dict | None:
    """Read glowops.join.json next to the program (or the working directory)."""
    if getattr(sys, "frozen", False):
        base = Path(sys.executable).resolve().parent
    else:
        base = Path(__file__).resolve().parent
    for cand in (base / "glowops.join.json", Path.cwd() / "glowops.join.json"):
        if cand.is_file():
            try:
                doc = json.loads(cand.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                return None
            if isinstance(doc, dict):
                return doc
    return None


def _device(hostname: str) -> dict:
    return {
        "id": hostname,
        "deviceName": hostname,
        "manufacturer": "Unknown",
        "model": "Unknown",
        "serialNumber": hostname,
        "operatingSystem": sys.platform,
        "lastSyncDateTime": None,
    }


def cmd_join(args: argparse.Namespace) -> int:
    payload = {
        "joinKey": args.join_key,
        "joinPassword": args.password,
        "hostname": socket.gethostname(),
        "version": VERSION,
        "device": _device(socket.gethostname()),
    }
    try:
        result = _post(f"{args.url.rstrip('/')}/api/agent/join", payload)
    except urllib.error.URLError as exc:
        print(f"ERROR: could not reach {args.url}: {exc}", file=sys.stderr)
        return 1
    token = result.get("deviceToken") or ""
    if not token:
        print("ERROR: join did not return a device token", file=sys.stderr)
        return 1
    _save(
        {
            "url": args.url.rstrip("/"),
            "deviceToken": token,
            "deviceId": result.get("deviceId") or "",
            "businessId": result.get("businessId") or "",
        }
    )
    print(json.dumps({"businessId": result.get("businessId"), "deviceId": result.get("deviceId"), "call": result.get("call"), "glowScore": result.get("glowScore")}, indent=2))
    return 0


def _session(args: argparse.Namespace) -> dict:
    saved = _load()
    url = (args.url or saved.get("url") or DEFAULT_URL).rstrip("/")
    token = saved.get("deviceToken") or ""
    if not token:
        print("ERROR: no device token. Run join once.", file=sys.stderr)
        raise SystemExit(2)
    return {"url": url, "deviceToken": token, "hostname": socket.gethostname(), "version": VERSION}


def _apply_update(update: dict) -> bool:
    """Download the published EXE, verify SHA256, and swap it in on exit."""
    url = str(update.get("url") or "")
    sha = str(update.get("sha256") or "").strip().lower()
    if not url or len(sha) != 64:
        return False
    if not getattr(sys, "frozen", False):
        print(f"update {update.get('version')} available but not applied (dev mode)", file=sys.stderr)
        return False
    exe_path = Path(sys.executable).resolve()
    new_path = exe_path.with_name("GlowOpsAgent.new.exe")
    try:
        req = urllib.request.Request(url, headers={"User-Agent": f"GlowOpsAgent/{VERSION}"})
        with urllib.request.urlopen(req, timeout=600) as resp:
            data = resp.read()
    except Exception as exc:  # noqa: BLE001 — report and skip; next heartbeat retries
        print(f"update download failed: {exc}", file=sys.stderr)
        return False
    if hashlib.sha256(data).hexdigest() != sha:
        print("update SHA256 mismatch; refusing to apply", file=sys.stderr)
        return False
    new_path.write_bytes(data)
    cmd = (
        "@echo off\r\n"
        "timeout /t 3 /nobreak >nul\r\n"
        f'copy /Y "{new_path}" "{exe_path}" >nul\r\n'
        f'del "{new_path}" >nul\r\n'
    )
    cmd_path = exe_path.with_name("apply-update.cmd")
    cmd_path.write_text(cmd, encoding="ascii")
    flags = subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0
    subprocess.Popen(["cmd.exe", "/c", str(cmd_path)], creationflags=flags, close_fds=True)
    print(f"applying update to {update.get('version')}", file=sys.stderr)
    return True


def cmd_heartbeat(args: argparse.Namespace) -> int:
    session = _session(args)
    try:
        result = _post(f"{session['url']}/api/agent/heartbeat", session)
    except urllib.error.URLError as exc:
        print(f"ERROR: could not reach {session['url']}: {exc}", file=sys.stderr)
        return 1
    update = (result.get("policy") or {}).get("update")
    if isinstance(update, dict) and update.get("url"):
        _apply_update(update)
    print(json.dumps({"ok": result.get("ok"), "nextHeartbeatSeconds": result.get("nextHeartbeatSeconds")}, indent=2))
    return 0


def cmd_inventory(args: argparse.Namespace) -> int:
    session = _session(args)
    device = _device(session["hostname"])
    if args.file:
        raw = json.loads(Path(args.file).read_text(encoding="utf-8"))
        if isinstance(raw, list):
            device = raw[0] if raw else device
        elif isinstance(raw, dict):
            device = (raw.get("devices") or raw.get("value") or [raw])[0]
    payload = {**session, "device": device}
    try:
        result = _post(f"{session['url']}/api/agent/inventory", payload)
    except urllib.error.URLError as exc:
        print(f"ERROR: could not reach {session['url']}: {exc}", file=sys.stderr)
        return 1
    print(json.dumps({"ingested": result.get("ingested"), "call": result.get("call"), "glowScore": result.get("glowScore")}, indent=2))
    return 0


def main() -> int:
    # Double-click (no arguments): auto-join from a bundled glowops.join.json sidecar.
    if len(sys.argv) == 1:
        side = _sidecar()
        if side and side.get("joinKey") and side.get("joinPassword"):
            ns = argparse.Namespace(
                url=(side.get("url") or DEFAULT_URL).rstrip("/"),
                join_key=str(side.get("joinKey")),
                password=str(side.get("joinPassword")),
            )
            return cmd_join(ns)
        print(
            "GLOW Ops Agent: place glowops.join.json next to this program and double-click again, "
            "or run `join --url <dashboard> --join-key sk_… --password <pw>`.",
            file=sys.stderr,
        )
        return 2

    p = argparse.ArgumentParser(description="GLOW Ops agent")
    p.add_argument("--url", default="", help="Dashboard base URL")
    sub = p.add_subparsers(dest="cmd", required=True)

    join = sub.add_parser("join", help="Join once with a key and password")
    join.add_argument("--url", default=DEFAULT_URL)
    join.add_argument("--join-key", required=True)
    join.add_argument("--password", required=True)
    join.set_defaults(func=cmd_join)

    hb = sub.add_parser("heartbeat", help="Token check-in")
    hb.add_argument("--url", default="")
    hb.set_defaults(func=cmd_heartbeat)

    inv = sub.add_parser("inventory", help="Send this machine's facts")
    inv.add_argument("--url", default="")
    inv.add_argument("--file", help="Optional device JSON")
    inv.set_defaults(func=cmd_inventory)

    args = p.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
