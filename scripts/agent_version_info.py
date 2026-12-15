"""Generate the PyInstaller Windows version-info resource from live/agent/VERSION."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION_PATH = ROOT / "live" / "agent" / "VERSION"


def _tuple(version: str) -> tuple[int, int, int, int]:
    parts = []
    for piece in version.split("."):
        digits = "".join(ch for ch in piece if ch.isdigit())
        parts.append(int(digits or 0))
    parts += [0] * (4 - len(parts))
    return (parts[0], parts[1], parts[2], parts[3])


def main() -> int:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "build" / "version_info.txt"
    version = VERSION_PATH.read_text(encoding="utf-8").strip() or "0.0.0"
    v = _tuple(version)
    body = f"""# UTF-8
VSVersionInfo(
  ffi=FixedFileInfo(
    filevers={v},
    prodvers={v},
    mask=0x3f,
    flags=0x0,
    OS=0x40004,
    fileType=0x1,
    subtype=0x0,
    date=(0, 0)
  ),
  kids=[
    StringFileInfo([
      StringTable(
        '040904B0',
        [
          StringStruct('CompanyName', 'Augmatic Holdings LLC'),
          StringStruct('FileDescription', 'GLOW Ops Device Agent'),
          StringStruct('FileVersion', '{version}'),
          StringStruct('InternalName', 'GlowOpsAgent'),
          StringStruct('LegalCopyright', 'Copyright (c) 2026 Augmatic Holdings LLC'),
          StringStruct('OriginalFilename', 'GlowOpsAgent.exe'),
          StringStruct('ProductName', 'GLOW Ops Agent'),
          StringStruct('ProductVersion', '{version}')
        ]
      )
    ]),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])
  ]
)
"""
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(body, encoding="utf-8")
    print(f"Wrote {out} for version {version}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
