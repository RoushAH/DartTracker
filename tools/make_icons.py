"""Generate the PWA icons (a green-phosphor dartboard). Run: python tools/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import math

OUT = Path(__file__).resolve().parent.parent / "icons"
BG = (2, 11, 4, 255)
FG = (57, 255, 122, 255)
DIM = (20, 110, 50, 255)


def board(size, scale):
    """Draw a dartboard filling `scale` of the canvas."""
    s = size * 4  # supersample
    img = Image.new("RGBA", (s, s), BG)
    d = ImageDraw.Draw(img)
    c = s / 2
    r = s / 2 * scale
    w = max(2, int(s * 0.018))
    for frac in (1.0, 0.92, 0.62, 0.55):
        d.ellipse([c - r * frac, c - r * frac, c + r * frac, c + r * frac], outline=FG, width=w)
    for i in range(20):
        a = math.radians(i * 18 + 9)
        d.line([c + math.cos(a) * r * 0.12, c + math.sin(a) * r * 0.12,
                c + math.cos(a) * r * 0.92, c + math.sin(a) * r * 0.92], fill=DIM, width=max(1, w // 2))
    for frac, fill in ((0.12, None), (0.05, FG)):
        d.ellipse([c - r * frac, c - r * frac, c + r * frac, c + r * frac], outline=FG, width=w, fill=fill)
    glow = img.filter(ImageFilter.GaussianBlur(s * 0.012))
    img = Image.alpha_composite(glow, img)
    return img.resize((size, size), Image.LANCZOS)


OUT.mkdir(exist_ok=True)
board(192, 0.86).save(OUT / "icon-192.png")
board(512, 0.86).save(OUT / "icon-512.png")
board(512, 0.62).save(OUT / "icon-maskable-512.png")  # inside the maskable safe zone
board(180, 0.84).convert("RGB").save(OUT / "apple-touch-icon.png")
print("icons written to", OUT)
