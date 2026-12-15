"""Generate the branded WiX UI bitmaps for the GLOW Ops Agent MSI.

WiX overlays its own dialog title text onto the left side of the banner bitmap,
so the banner must NOT contain text there. We keep the left ~330px clean and put
the GLOW mark on the right. The dialog bitmap (493x312) stays subtle: a thin lime
accent and a faint GLOW watermark in the bottom-right corner.

Run: python scripts/make-wix-bitmaps.py
Outputs: packaging/wix-banner.bmp (493x58), packaging/wix-dialog.bmp (493x312)
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MARK = ROOT / "glowops-mark.png"
OUT = ROOT / "packaging"

BG = (237, 241, 232)        # --bg
DIALOG_BG = (245, 248, 242)  # slightly lighter than bg
LIME = (191, 247, 71)        # --accent
INK = (13, 19, 11)
LINE = (201, 210, 192)


def banner() -> Image.Image:
    w, h = 493, 58
    img = Image.new("RGB", (w, h), BG)
    # Thin bottom rule + lime corner accent on the right, kept away from the
    # title text WiX renders at the left of the banner.
    for x in range(w):
        img.putpixel((x, h - 3), LIME)
        img.putpixel((x, h - 2), LIME)
        img.putpixel((x, h - 1), LINE)
    for y in range(h):
        img.putpixel((w - 1, y), LINE)
    mark = Image.open(MARK).convert("RGBA").resize((42, 42), Image.LANCZOS)
    # Right side so WiX's "Installing GLOW Ops Agent" title has clean space.
    img.paste(mark, (w - 42 - 18, (h - 42) // 2 - 1), mark)
    return img


def dialog() -> Image.Image:
    w, h = 493, 312
    img = Image.new("RGB", (w, h), DIALOG_BG)
    # Subtle top accent strip.
    for x in range(w):
        for y in range(4):
            img.putpixel((x, y), LIME)
    # Left edge hairline for a little depth.
    for y in range(h):
        img.putpixel((0, y), LINE)
    # Faint GLOW mark watermark in the bottom-right corner (behind no controls).
    mark = Image.open(MARK).convert("RGBA").resize((150, 150), Image.LANCZOS)
    faded = mark.copy()
    alpha = faded.split()[3].point(lambda a: int(a * 0.10))
    faded.putalpha(alpha)
    img.paste(faded, (w - 150 - 22, h - 150 - 14), faded)
    return img


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    b = banner()
    b.save(OUT / "wix-banner.bmp", "BMP")
    d = dialog()
    d.save(OUT / "wix-dialog.bmp", "BMP")
    print(f"wrote {OUT / 'wix-banner.bmp'} {b.size} and {OUT / 'wix-dialog.bmp'} {d.size}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
