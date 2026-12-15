"""Per-business deploy packages: Intune (.intunewin), RMM script, one-click installer.

Every package carries a join key minted for that one business at download time.
All install paths use the agent's own `install` command, so no hidden VBS or
PowerShell-bypass launcher is needed.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
import os
import re
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from cryptography.hazmat.primitives import padding
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes

CHANNELS = ("intune", "rmm", "device")
DEFAULT_TTL_HOURS = {"intune": 24 * 30, "rmm": 24 * 30, "device": 24 * 7}
AGENT_DIR = Path(__file__).resolve().parent / "agent"

INSTALL_COMMAND = "GlowOpsAgent.exe install --no-elevate"
UNINSTALL_COMMAND = "GlowOpsAgent.exe uninstall --no-elevate"

DETECT_PS1 = r"""#Requires -Version 5.1
$ErrorActionPreference = "SilentlyContinue"
$cfg = "C:\ProgramData\GlowOps\config.json"
$exe = "C:\ProgramData\GlowOps\GlowOpsAgent.exe"
$task = Get-ScheduledTask -TaskName "GlowOpsInventory" -ErrorAction SilentlyContinue
if (-not (Test-Path $cfg) -or -not (Test-Path $exe) -or -not $task) { exit 1 }
Write-Output "GLOW Ops Agent present"
exit 0
"""

RMM_PS1 = r"""#Requires -Version 5.1
<#
  GLOW Ops Agent for __BUSINESS__.
  Run as SYSTEM from ConnectWise, NinjaOne, Datto, N-able, or any RMM that
  supports PowerShell scripts. Downloads the agent, installs it to ProgramData,
  registers the check-in tasks, and joins this device.
  Join key expires __EXPIRES__.
#>
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dashboardUrl = '__URL__'
$work = Join-Path $env:TEMP "GlowOpsAgent-setup"
New-Item -ItemType Directory -Path $work -Force | Out-Null
$exe = Join-Path $work "GlowOpsAgent.exe"
Write-Host "Downloading GLOW Ops Agent from $dashboardUrl"
Invoke-WebRequest -Uri ($dashboardUrl.TrimEnd('/') + "/download/GlowOpsAgent.exe") -OutFile $exe -UseBasicParsing
Unblock-File -LiteralPath $exe -ErrorAction SilentlyContinue
& $exe install --url $dashboardUrl --join-key '__JOIN_KEY__' --password '__JOIN_PASSWORD__' --no-elevate
if ($LASTEXITCODE -ne 0) { throw "GLOW Ops install failed with exit code $LASTEXITCODE." }
Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "GLOW Ops Agent installed and joined to __BUSINESS__"
"""


def slug(name: str) -> str:
    s = re.sub(r"[^A-Za-z0-9]+", "-", name or "").strip("-")
    return (s or "Business")[:40]


def _ps_literal(value: str) -> str:
    return (value or "").replace("'", "''")


def _crlf(text: str) -> bytes:
    return text.replace("\r\n", "\n").replace("\n", "\r\n").encode("utf-8")


def _join_json(minted: dict, source: str, business_name: str = "") -> bytes:
    return json.dumps(
        {
            "url": minted["dashboardUrl"],
            "joinKey": minted["joinKey"],
            "joinPassword": minted["joinPassword"],
            "businessId": minted["businessId"],
            "businessName": business_name,
            "expiresAt": minted["expiresAt"],
            "packagedAt": datetime.now(timezone.utc).isoformat(),
            "source": source,
        },
        indent=2,
    ).encode("utf-8")


def _agent_sidecar_bytes(name: str) -> bytes:
    path = AGENT_DIR / name
    if not path.is_file():
        raise FileNotFoundError(f"Missing agent package file: {name}")
    return path.read_bytes()


def payload_files(minted: dict, business_name: str, source: str) -> dict[str, bytes]:
    """Agent EXE + join sidecar for Intune Win32 packaging."""
    return {
        "GlowOpsAgent.exe": _agent_sidecar_bytes("GlowOpsAgent.exe"),
        "glowops.join.json": _join_json(minted, source, business_name),
    }


def rmm_script(minted: dict, business_name: str) -> bytes:
    """Single-file RMM script: downloads the agent and runs its install command."""
    safe_name = re.sub(r"[\r\n\"`$<>]", "", business_name or "this business")
    text = (
        RMM_PS1.replace("__BUSINESS__", safe_name)
        .replace("__URL__", _ps_literal(str(minted["dashboardUrl"]).rstrip("/")))
        .replace("__JOIN_KEY__", _ps_literal(str(minted["joinKey"])))
        .replace("__JOIN_PASSWORD__", _ps_literal(str(minted["joinPassword"])))
        .replace("__EXPIRES__", str(minted["expiresAt"])[:10])
    )
    return _crlf(text)


def device_exe_zip(minted: dict, business_name: str) -> bytes:
    """Manual Windows installer pack: click-through MSI + glowops.join.json.

    Unzip, double-click GlowOpsAgent.msi, and click through the Windows Installer
    wizard. Its custom action runs the agent install and joins this business from
    the sidecar beside the MSI. Falls back to the EXE + sidecar when the MSI has
    not been fetched on this host yet.
    """
    folder = f"GlowOps-{slug(business_name)}"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as zf:
        zf.writestr(f"{folder}/glowops.join.json", _join_json(minted, "device", business_name))
        msi_path = AGENT_DIR / "GlowOpsAgent.msi"
        if msi_path.is_file():
            zf.writestr(f"{folder}/GlowOpsAgent.msi", msi_path.read_bytes())
            readme = (
                f"GLOW Ops Agent for {business_name}\n\n"
                "1. Unzip this folder.\n"
                "2. Double-click GlowOpsAgent.msi and click through the Windows Installer wizard.\n"
                "3. The agent installs to C:\\ProgramData\\GlowOps and joins this business using glowops.join.json beside the MSI.\n\n"
                f"This package works until {minted['expiresAt'][:10]}. Download a fresh one after that.\n"
                "glowops.join.json holds the join key. Do not email or post this folder.\n"
            )
        else:
            zf.writestr(f"{folder}/GlowOpsAgent.exe", _agent_sidecar_bytes("GlowOpsAgent.exe"))
            readme = (
                f"GLOW Ops Agent for {business_name}\n\n"
                "1. Unzip this folder.\n"
                "2. Double-click GlowOpsAgent.exe and approve the setup prompt.\n"
                "3. The agent installs to C:\\ProgramData\\GlowOps and joins this business from the key file beside it.\n\n"
                f"This package works until {minted['expiresAt'][:10]}. Download a fresh one after that.\n"
                "glowops.join.json holds the join key. Do not email or post this folder.\n"
            )
        zf.writestr(f"{folder}/README.txt", _crlf(readme))
    return buf.getvalue()


@dataclass
class IntuneWin:
    package: bytes
    encrypted: bytes
    unencrypted_size: int
    encryption_info: dict
    setup_file: str


def build_intunewin(files: dict[str, bytes], setup_file: str = "GlowOpsAgent.exe") -> IntuneWin:
    """Same layout Microsoft's Win32 Content Prep Tool writes.

    Inner zip of the files, AES-256-CBC with a random key and IV, HMAC-SHA256 over
    IV + ciphertext stored in the first 32 bytes, keys in Metadata/Detection.xml.
    """
    inner = io.BytesIO()
    with zipfile.ZipFile(inner, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in files.items():
            zf.writestr(name, data)
    plain = inner.getvalue()

    enc_key, mac_key, iv = os.urandom(32), os.urandom(32), os.urandom(16)
    padder = padding.PKCS7(128).padder()
    padded = padder.update(plain) + padder.finalize()
    encryptor = Cipher(algorithms.AES(enc_key), modes.CBC(iv)).encryptor()
    body = iv + encryptor.update(padded) + encryptor.finalize()
    mac = hmac.new(mac_key, body, hashlib.sha256).digest()
    encrypted = mac + body

    b64 = lambda b: base64.b64encode(b).decode("ascii")  # noqa: E731
    info = {
        "encryptionKey": b64(enc_key),
        "macKey": b64(mac_key),
        "initializationVector": b64(iv),
        "mac": b64(mac),
        "profileIdentifier": "ProfileVersion1",
        "fileDigest": b64(hashlib.sha256(plain).digest()),
        "fileDigestAlgorithm": "SHA256",
    }
    detection = (
        '<ApplicationInfo xmlns:xsd="http://www.w3.org/2001/XMLSchema" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ToolVersion="1.8.6.0">\r\n'
        f"  <Name>{setup_file}</Name>\r\n"
        f"  <UnencryptedContentSize>{len(plain)}</UnencryptedContentSize>\r\n"
        "  <FileName>IntunePackage.intunewin</FileName>\r\n"
        f"  <SetupFile>{setup_file}</SetupFile>\r\n"
        "  <EncryptionInfo>\r\n"
        f"    <EncryptionKey>{info['encryptionKey']}</EncryptionKey>\r\n"
        f"    <MacKey>{info['macKey']}</MacKey>\r\n"
        f"    <InitializationVector>{info['initializationVector']}</InitializationVector>\r\n"
        f"    <Mac>{info['mac']}</Mac>\r\n"
        "    <ProfileIdentifier>ProfileVersion1</ProfileIdentifier>\r\n"
        f"    <FileDigest>{info['fileDigest']}</FileDigest>\r\n"
        "    <FileDigestAlgorithm>SHA256</FileDigestAlgorithm>\r\n"
        "  </EncryptionInfo>\r\n"
        "</ApplicationInfo>"
    ).encode("utf-8")

    outer = io.BytesIO()
    with zipfile.ZipFile(outer, "w", zipfile.ZIP_STORED) as zf:
        zf.writestr("IntuneWinPackage/Contents/IntunePackage.intunewin", encrypted)
        zf.writestr("IntuneWinPackage/Metadata/Detection.xml", detection)
    return IntuneWin(outer.getvalue(), encrypted, len(plain), info, setup_file)


def intune_bundle(minted: dict, business_name: str) -> tuple[bytes, IntuneWin]:
    files = payload_files(minted, business_name, "intune")
    win = build_intunewin(files)
    name = slug(business_name)
    settings = (
        f"GLOW Ops Agent for {business_name}, Intune Win32 app\n\n"
        "Apps > Windows > Add > Windows app (Win32), then upload GlowOpsAgent.intunewin.\n\n"
        f"Install command:    {INSTALL_COMMAND}\n"
        f"Uninstall command:  {UNINSTALL_COMMAND}\n"
        "Install behavior:   System\n"
        "Restart:            No specific action\n"
        "Requirements:       Windows 10 1607+, 64-bit and 32-bit\n"
        "Detection rules:    Use a custom detection script, upload Detect.ps1 from this folder\n"
        "Assignments:        Required, to the device group you want reporting\n\n"
        f"The join key inside expires {minted['expiresAt'][:10]}. When it expires, enrolled devices stop reporting to this business.\n"
        "For devices added after that, download a fresh package and replace the app content.\n"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(f"GlowOps-{name}-Intune/GlowOpsAgent.intunewin", win.package)
        zf.writestr(f"GlowOps-{name}-Intune/Detect.ps1", _crlf(DETECT_PS1))
        zf.writestr(f"GlowOps-{name}-Intune/INTUNE-SETTINGS.txt", _crlf(settings))
    return buf.getvalue(), win
