#!/usr/bin/env python3
"""GLOW Ops agent: join once, check in with a device token, and self-install."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import socket
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

VERSION = "0.4.4"
DEFAULT_URL = os.environ.get("GLOWOPS_URL", "https://getglowop.com").rstrip("/")
TERMS_URL = "https://getglowop.com/terms"
PRIVACY_URL = "https://getglowop.com/privacy"
TASK_HEARTBEAT = "GlowOpsHeartbeat"
TASK_INVENTORY = "GlowOpsInventory"


def _base_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


def _token_path() -> Path:
    return _base_dir() / "agent.token.json"


def _install_dir(value: str = "") -> Path:
    if value:
        return Path(value)
    override = os.environ.get("GLOWOPS_INSTALL_DIR")
    if override:
        return Path(override)
    program_data = os.environ.get("ProgramData") or r"C:\ProgramData"
    return Path(program_data) / "GlowOps"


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


def _load(path: Path | None = None) -> dict:
    target = path or _token_path()
    if not target.is_file():
        return {}
    return json.loads(target.read_text(encoding="utf-8"))


def _save(doc: dict, path: Path | None = None) -> None:
    target = path or _token_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(doc, indent=2), encoding="utf-8")


def _sidecar_path(explicit: str = "") -> Path | None:
    if explicit:
        cand = Path(explicit)
        return cand if cand.is_file() else None
    for cand in (_base_dir() / "glowops.join.json", Path.cwd() / "glowops.join.json"):
        if cand.is_file():
            return cand
    return None


def _sidecar(explicit: str = "") -> dict | None:
    """Read glowops.join.json next to the program (or the working directory)."""
    cand = _sidecar_path(explicit)
    if not cand:
        return None
    try:
        doc = json.loads(cand.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None
    return doc if isinstance(doc, dict) else None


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


def _perform_join(url: str, join_key: str, password: str, token_path: Path) -> tuple[int, dict | None]:
    payload = {
        "joinKey": join_key,
        "joinPassword": password,
        "hostname": socket.gethostname(),
        "version": VERSION,
        "device": _device(socket.gethostname()),
    }
    try:
        result = _post(f"{url.rstrip('/')}/api/agent/join", payload)
    except urllib.error.URLError as exc:
        print(f"ERROR: could not reach {url}: {exc}", file=sys.stderr)
        return 1, None
    token = result.get("deviceToken") or ""
    if not token:
        print("ERROR: join did not return a device token", file=sys.stderr)
        return 1, None
    _save(
        {
            "url": url.rstrip("/"),
            "deviceToken": token,
            "deviceId": result.get("deviceId") or "",
            "businessId": result.get("businessId") or "",
        },
        token_path,
    )
    return 0, result


def cmd_join(args: argparse.Namespace) -> int:
    rc, result = _perform_join(args.url, args.join_key, args.password, _token_path())
    if rc != 0 or not result:
        return rc or 1
    print(
        json.dumps(
            {
                "businessId": result.get("businessId"),
                "deviceId": result.get("deviceId"),
                "call": result.get("call"),
                "glowScore": result.get("glowScore"),
            },
            indent=2,
        )
    )
    return 0


def _session(args: argparse.Namespace) -> dict:
    saved = _load()
    url = (args.url or saved.get("url") or DEFAULT_URL).rstrip("/")
    token = saved.get("deviceToken") or ""
    if not token:
        # Self-heal: if a join sidecar was installed but the first join did not
        # finish (offline, expired key later renewed), join now with the sidecar.
        side = _sidecar() or {}
        join_key = str(side.get("joinKey") or "")
        if join_key:
            side_url = str(side.get("url") or url).rstrip("/")
            rc, _result = _perform_join(
                side_url,
                join_key,
                str(side.get("joinPassword") or ""),
                _token_path(),
            )
            if rc == 0:
                saved = _load()
                token = saved.get("deviceToken") or ""
                url = (args.url or saved.get("url") or side_url).rstrip("/")
    if not token:
        print("ERROR: no device token. Run join once.", file=sys.stderr)
        raise SystemExit(2)
    return {"url": url, "deviceToken": token, "hostname": socket.gethostname(), "version": VERSION}


def _pe_signed(data: bytes) -> bool:
    """True when the PE image carries an Authenticode certificate table."""
    try:
        if len(data) < 0x40 or data[:2] != b"MZ":
            return False
        lfanew = int.from_bytes(data[0x3C:0x40], "little")
        if data[lfanew:lfanew + 4] != b"PE\x00\x00":
            return False
        coff = lfanew + 4
        opt_size = int.from_bytes(data[coff + 16:coff + 18], "little")
        opt = coff + 20
        magic = int.from_bytes(data[opt:opt + 2], "little")
        if magic == 0x20B:
            dd = opt + 112
        elif magic == 0x10B:
            dd = opt + 96
        else:
            return False
        sec_off = dd + 4 * 8  # IMAGE_DIRECTORY_ENTRY_SECURITY
        if sec_off + 8 > opt + opt_size:
            return False
        rva = int.from_bytes(data[sec_off:sec_off + 4], "little")
        size = int.from_bytes(data[sec_off + 4:sec_off + 8], "little")
        return rva != 0 and size != 0
    except Exception:
        return False


def _apply_update(update: dict) -> bool:
    """Download the published EXE, verify SHA256, and swap it in on exit.

    Self-update only runs for Authenticode-signed builds. An unsigned build keeps
    working but is updated by MSI/Intune/RMM instead, avoiding downloader heuristics.
    """
    url = str(update.get("url") or "")
    sha = str(update.get("sha256") or "").strip().lower()
    if not url or len(sha) != 64:
        return False
    if not getattr(sys, "frozen", False):
        print(f"update {update.get('version')} available but not applied (dev mode)", file=sys.stderr)
        return False
    exe_path = Path(sys.executable).resolve()
    try:
        current = exe_path.read_bytes()
    except OSError:
        return False
    if not _pe_signed(current):
        print("self-update skipped: this build is not code-signed", file=sys.stderr)
        return False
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
    if not _pe_signed(data):
        print("self-update refused: replacement is not code-signed", file=sys.stderr)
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


def _is_admin() -> bool:
    if os.name != "nt":
        return True
    try:
        import ctypes

        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def _elevate(args_list: list[str]) -> int:
    if os.name != "nt":
        print("ERROR: install needs Windows and an administrator.", file=sys.stderr)
        return 1
    import ctypes

    params = subprocess.list2cmdline(args_list)
    rc = ctypes.windll.shell32.ShellExecuteW(None, "runas", sys.executable, params, None, 1)
    if int(rc) <= 32:
        print("ERROR: administrator elevation was cancelled.", file=sys.stderr)
        return 1
    return 0


def _schtasks(args_list: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(["schtasks", *args_list], capture_output=True, text=True)


def register_tasks(install_dir: Path, heartbeat_minutes: int = 15, inventory_hours: int = 6) -> None:
    if os.name != "nt":
        return
    exe = Path(install_dir) / "GlowOpsAgent.exe"

    def create(name: str, cmd: str, schedule: str, every: int) -> None:
        res = _schtasks(
            [
                "/Create",
                "/TN", name,
                "/TR", f'"{exe}" {cmd}',
                "/SC", schedule,
                "/MO", str(every),
                "/RU", "SYSTEM",
                "/RL", "HIGHEST",
                "/F",
            ]
        )
        if res.returncode != 0:
            detail = (res.stderr or res.stdout or "").strip()
            raise RuntimeError(f"could not register {name}: {detail}")

    create(TASK_HEARTBEAT, "heartbeat --quiet", "MINUTE", max(1, int(heartbeat_minutes)))
    create(TASK_INVENTORY, "inventory --quiet", "HOURLY", max(1, int(inventory_hours)))


def unregister_tasks() -> None:
    if os.name != "nt":
        return
    for name in (TASK_HEARTBEAT, TASK_INVENTORY, "GlowOpsAgent"):
        _schtasks(["/Delete", "/TN", name, "/F"])


def _write_config(
    install_dir: Path,
    *,
    url: str,
    business_id: str = "",
    join_key: str = "",
    heartbeat_minutes: int = 15,
    inventory_hours: int = 6,
    source: str = "install",
) -> None:
    marker = {
        "url": url,
        "business": business_id,
        "joinKeyPrefix": join_key[:8],
        "installedAt": datetime.now(timezone.utc).isoformat(),
        "inventoryHours": int(inventory_hours),
        "heartbeatMinutes": int(heartbeat_minutes),
        "source": source,
    }
    (Path(install_dir) / "config.json").write_text(json.dumps(marker, indent=2), encoding="utf-8")


def cmd_install(args: argparse.Namespace) -> int:
    interactive = bool(getattr(args, "interactive", False))
    if not _is_admin():
        if getattr(args, "no_elevate", False):
            print("ERROR: install needs administrator or SYSTEM.", file=sys.stderr)
            if interactive:
                _show_result(
                    False,
                    "Installation needs administrator permission. Right-click GLOW Ops Agent and choose "
                    "Run as administrator, or ask your IT provider to push it through Intune or RMM.",
                )
            return 1
        child = ["install"]
        if getattr(args, "install_dir", ""):
            child += ["--install-dir", str(args.install_dir)]
        if getattr(args, "url", ""):
            child += ["--url", str(args.url)]
        if getattr(args, "join_key", ""):
            child += ["--join-key", str(args.join_key)]
        if getattr(args, "password", ""):
            child += ["--password", str(args.password)]
        if getattr(args, "sidecar", ""):
            child += ["--sidecar", str(args.sidecar)]
        # Password is optional; key alone is the credential.
        child += [
            "--heartbeat", str(args.heartbeat),
            "--inventory", str(args.inventory),
            "--no-elevate",
        ]
        if interactive:
            child.append("--interactive")
        rc = _elevate(child)
        if rc != 0 and interactive:
            _show_result(False, "Administrator approval was cancelled, so GLOW Ops Agent was not installed.")
        return rc

    install_dir = _install_dir(getattr(args, "install_dir", ""))
    install_dir.mkdir(parents=True, exist_ok=True)
    target = install_dir / "GlowOpsAgent.exe"
    if getattr(sys, "frozen", False):
        source_exe = Path(sys.executable).resolve()
        if source_exe != target.resolve():
            temp = target.with_name("GlowOpsAgent.installing.exe")
            shutil.copy2(source_exe, temp)
            os.replace(temp, target)

    side_path = _sidecar_path(str(getattr(args, "sidecar", "") or ""))
    side = _sidecar(str(getattr(args, "sidecar", "") or "")) or {}
    if side_path:
        dest_side = install_dir / "glowops.join.json"
        if side_path.resolve() != dest_side.resolve():
            try:
                shutil.copy2(side_path, dest_side)
            except OSError:
                pass

    url = (getattr(args, "url", "") or side.get("url") or DEFAULT_URL).rstrip("/")
    join_key = str(getattr(args, "join_key", "") or side.get("joinKey") or "")
    password = str(getattr(args, "password", "") or side.get("joinPassword") or "")
    business_id = str(side.get("businessId") or "")
    business_name = str(side.get("businessName") or business_id or "this business")
    source = str(side.get("source") or "install")
    interactive = bool(getattr(args, "interactive", False))

    register_tasks(install_dir, args.heartbeat, args.inventory)
    if join_key:
        rc, result = _perform_join(url, join_key, password, install_dir / "agent.token.json")
        if rc != 0:
            if interactive:
                _show_result(
                    False,
                    f"The agent files were copied to {install_dir}, but this PC could not join "
                    f"{business_name}.\n\nCheck that the join key is still active, then run "
                    "GlowOpsAgent.exe again from the unzipped folder.",
                )
            return rc
        if result:
            business_id = str(result.get("businessId") or business_id)

    _write_config(
        install_dir,
        url=url,
        business_id=business_id,
        join_key=join_key,
        heartbeat_minutes=args.heartbeat,
        inventory_hours=args.inventory,
        source=source,
    )
    print(json.dumps({"ok": True, "installed": str(target), "businessId": business_id, "url": url}, indent=2))
    if interactive:
        _show_result(
            True,
            f"This PC joined {business_name}.\n\n"
            f"Install folder: {install_dir}\n"
            f"Check-ins: heartbeat every {args.heartbeat} minutes; inventory every {args.inventory} hours.\n"
            f"The device appears in GLOW Ops at {url} after its first check-in (usually within 15 minutes).\n\n"
            "To remove it later, run GlowOpsAgent.exe uninstall as administrator.",
        )
    return 0


def cmd_install_tasks(args: argparse.Namespace) -> int:
    install_dir = _install_dir(getattr(args, "install_dir", ""))
    install_dir.mkdir(parents=True, exist_ok=True)
    register_tasks(install_dir, args.heartbeat, args.inventory)
    config = install_dir / "config.json"
    if not config.is_file():
        _write_config(
            install_dir,
            url=DEFAULT_URL,
            heartbeat_minutes=args.heartbeat,
            inventory_hours=args.inventory,
            source="msi",
        )
    return 0


def cmd_uninstall_tasks(args: argparse.Namespace) -> int:
    unregister_tasks()
    return 0


def cmd_uninstall(args: argparse.Namespace) -> int:
    if not _is_admin():
        if getattr(args, "no_elevate", False):
            print("ERROR: uninstall needs administrator or SYSTEM.", file=sys.stderr)
            return 1
        child = ["uninstall"]
        if getattr(args, "install_dir", ""):
            child += ["--install-dir", str(args.install_dir)]
        child.append("--no-elevate")
        return _elevate(child)
    unregister_tasks()
    install_dir = _install_dir(getattr(args, "install_dir", ""))
    running = Path(sys.executable).resolve().parent if getattr(sys, "frozen", False) else None
    if running and running.resolve() == install_dir.resolve() and os.name == "nt":
        cmd = f'timeout /t 2 /nobreak >nul & rmdir /s /q "{install_dir}"'
        flags = subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0
        subprocess.Popen(["cmd.exe", "/c", cmd], creationflags=flags, close_fds=True)
        return 0
    shutil.rmtree(install_dir, ignore_errors=True)
    return 0


def _hide_console() -> None:
    if os.name != "nt":
        return
    try:
        import ctypes

        hwnd = ctypes.windll.kernel32.GetConsoleWindow()
        if hwnd:
            ctypes.windll.user32.ShowWindow(hwnd, 0)
    except Exception:
        pass


def _message_box(title: str, text: str, *, yes_no: bool = False, error: bool = False) -> int:
    """Native Windows dialog. No Tk or extra runtime needed."""
    if os.name != "nt":
        return 0
    try:
        import ctypes

        # MB_TOPMOST | MB_SETFOREGROUND | MB_DEFBUTTON1 | icon
        flags = 0x40000 | 0x10000 | 0x100 | (0x10 if error else 0x40)
        flags |= 0x4 if yes_no else 0x0  # MB_YESNO else MB_OK
        return int(ctypes.windll.user32.MessageBoxW(None, text, title, flags))
    except Exception:
        return 0


def _confirm_install(business: str, url: str) -> bool:
    text = (
        f"Install GLOW Ops Agent for {business} on this PC?\n\n"
        "What happens when you click Yes:\n"
        "  - The agent copies itself to C:\\ProgramData\\GlowOps\n"
        "  - It registers scheduled check-ins (heartbeat every 15 minutes, inventory every 6 hours)\n"
        f"  - It reports hardware inventory and health to {url}\n\n"
        "Terms of Service summary\n"
        f"By clicking Yes you agree to the GLOW Ops Terms of Service ({TERMS_URL}) "
        f"and Privacy Policy ({PRIVACY_URL}). The agent reports hardware model, serial, "
        "OS version, disk, battery, memory, and check-in health to your organization's "
        "GLOW Ops workspace over HTTPS. It does not read documents, email, keystrokes, or "
        "screen contents, and does not run background scripts. Join keys expire and can be "
        "revoked by your IT provider.\n\n"
        "Click Yes to agree and install. Click No to cancel."
    )
    return _message_box("GLOW Ops Agent - Setup and Terms of Service", text, yes_no=True) == 6  # IDYES


def _show_result(ok: bool, message: str) -> None:
    heading = "GLOW Ops Agent is installed." if ok else "GLOW Ops Agent could not finish."
    _message_box("GLOW Ops Agent", f"{heading}\n\n{message}", error=not ok)


def _show_info(title: str, heading: str, text: str) -> None:
    """Native dialog for double-click runs. No Tk needed."""
    _message_box(title, f"{heading}\n\n{text}")


def main() -> int:
    # Double-click (no arguments): confirm + terms, then install from the bundled sidecar.
    if len(sys.argv) == 1:
        _hide_console()
        side = _sidecar()
        if side and side.get("joinKey"):
            business = str(side.get("businessName") or side.get("businessId") or "this business")
            url = str(side.get("url") or DEFAULT_URL).rstrip("/")
            if not _confirm_install(business, url):
                return 0
            ns = argparse.Namespace(
                install_dir="",
                url="",
                join_key="",
                password="",
                heartbeat=15,
                inventory=6,
                no_elevate=False,
                interactive=True,
            )
            return cmd_install(ns)
        note = (
            "This copy of GlowOpsAgent.exe has no business join key beside it.\n\n"
            "In the GLOW Ops console open Accounts > Deploy > Installer and download the "
            "keyed package for the business. Unzip it, then double-click GlowOpsAgent.exe.\n\n"
            "Manual: GlowOpsAgent.exe install --url https://getglowop.com --join-key sk_...\n\n"
            f"By using GLOW Ops you agree to the Terms of Service ({TERMS_URL}) "
            f"and Privacy Policy ({PRIVACY_URL})."
        )
        print("GLOW Ops Agent needs a join key. Download the keyed Installer pack from Accounts -> Deploy.", file=sys.stderr)
        _show_info("GLOW Ops Agent", "A join key is needed", note)
        return 2

    p = argparse.ArgumentParser(description="GLOW Ops agent")
    p.add_argument("--url", default="", help="Dashboard base URL")
    sub = p.add_subparsers(dest="cmd", required=True)

    join = sub.add_parser("join", help="Join once with a join key")
    join.add_argument("--url", default=DEFAULT_URL)
    join.add_argument("--join-key", required=True)
    join.add_argument("--password", default="", help="Optional legacy join password")
    join.set_defaults(func=cmd_join)

    hb = sub.add_parser("heartbeat", help="Token check-in")
    hb.add_argument("--url", default="")
    hb.set_defaults(func=cmd_heartbeat)

    inv = sub.add_parser("inventory", help="Send this machine's facts")
    inv.add_argument("--url", default="")
    inv.add_argument("--file", help="Optional device JSON")
    inv.set_defaults(func=cmd_inventory)

    for name, func, helptext in (
        ("install", cmd_install, "Install to ProgramData, register tasks, and join"),
        ("uninstall", cmd_uninstall, "Remove tasks and installed files"),
    ):
        cmd = sub.add_parser(name, help=helptext)
        cmd.add_argument("--install-dir", default="")
        cmd.add_argument("--no-elevate", action="store_true")
        if name == "install":
            cmd.add_argument("--url", default="")
            cmd.add_argument("--join-key", default="")
            cmd.add_argument("--password", default="")
            cmd.add_argument("--sidecar", default="", help="Path to glowops.join.json")
            cmd.add_argument("--heartbeat", type=int, default=15)
            cmd.add_argument("--inventory", type=int, default=6)
            cmd.add_argument("--interactive", action="store_true", help="Show dialogs (desktop install)")
        cmd.set_defaults(func=func)

    tasks = sub.add_parser("install-tasks", help="Register scheduled tasks only")
    tasks.add_argument("--install-dir", default="")
    tasks.add_argument("--heartbeat", type=int, default=15)
    tasks.add_argument("--inventory", type=int, default=6)
    tasks.set_defaults(func=cmd_install_tasks)

    untasks = sub.add_parser("uninstall-tasks", help="Remove scheduled tasks only")
    untasks.add_argument("--install-dir", default="")
    untasks.set_defaults(func=cmd_uninstall_tasks)

    args = p.parse_args()
    if getattr(args, "interactive", False):
        _hide_console()
        try:
            return args.func(args)
        except Exception as exc:  # noqa: BLE001 — surface to the desktop user
            print(f"ERROR: {exc}", file=sys.stderr)
            _show_result(
                False,
                f"Setup stopped before finishing.\n\n{exc}\n\n"
                "Run GlowOpsAgent.exe again as administrator, or download a fresh keyed installer "
                "from the GLOW Ops console.",
            )
            return 1
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
