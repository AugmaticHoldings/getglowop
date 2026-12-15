"""Pull GlowOpsAgent.exe and the click-through MSI into live/agent/ from the
matching GitHub Release.

Used at Docker build so Railway serves /download/GlowOpsAgent.exe and
/download/GlowOpsAgent.msi without committing the binaries. Version comes from
live/agent/VERSION.
"""
from __future__ import annotations

import hashlib
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
AGENT_DIR = ROOT / "agent"
VERSION_PATH = AGENT_DIR / "VERSION"
SHA_PATH = AGENT_DIR / "SHA256"
DEST = AGENT_DIR / "GlowOpsAgent.exe"
DEST_MSI = AGENT_DIR / "GlowOpsAgent.msi"
REPO = "cresculus/getglowop"


def _download(url: str, label: str) -> bytes | None:
    print(f"Fetching {url}")
    try:
        with urllib.request.urlopen(url, timeout=300) as resp:
            data = resp.read()
    except urllib.error.HTTPError as err:
        if err.code == 404 and label == "msi":
            print(f"download skipped: {url} (HTTP 404)", file=sys.stderr)
            return None
        print(f"download failed: HTTP {err.code} {err.reason}", file=sys.stderr)
        return None
    except Exception as err:  # noqa: BLE001 — surface any network/build failure
        print(f"download failed: {err}", file=sys.stderr)
        return None
    if len(data) < 1_000_000:
        print(f"download too small ({len(data)} bytes)", file=sys.stderr)
        return None
    return data


def main() -> int:
    version = VERSION_PATH.read_text(encoding="utf-8").strip()
    if not version:
        print("live/agent/VERSION is empty", file=sys.stderr)
        return 1
    expected = SHA_PATH.read_text(encoding="utf-8").strip().lower() if SHA_PATH.is_file() else ""
    exe_url = f"https://github.com/{REPO}/releases/download/v{version}/GlowOpsAgent-{version}.exe"
    data = _download(exe_url, "exe")
    if data is None:
        return 1
    digest = hashlib.sha256(data).hexdigest()
    if expected and digest != expected:
        print(f"SHA256 mismatch: got {digest}, expected {expected}", file=sys.stderr)
        return 1
    DEST.write_bytes(data)
    print(f"Wrote {DEST} ({len(data)} bytes, sha256={digest})")

    msi_url = f"https://github.com/{REPO}/releases/download/v{version}/GlowOpsAgent-{version}.msi"
    msi_data = _download(msi_url, "msi")
    if msi_data is not None:
        DEST_MSI.write_bytes(msi_data)
        print(f"Wrote {DEST_MSI} ({len(msi_data)} bytes, sha256={hashlib.sha256(msi_data).hexdigest()})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
