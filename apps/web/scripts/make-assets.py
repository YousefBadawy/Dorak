"""
Generate every app icon and splash screen from the dorak mark (ink tile, mint pulse line).

    python apps/web/scripts/make-assets.py

Writes into the Android and iOS shells and apps/web/store/ (Play Store icon and feature graphic).
Needs Pillow (pip install pillow). Re-run after changing the colours or the mark.
To use a designer's artwork instead, replace the files this script writes (same names and sizes).
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
RES = ROOT / 'android/app/src/main/res'
IOS = ROOT / 'ios/App/App/Assets.xcassets'
STORE = ROOT / 'store'

INK = (6, 26, 46)
MINT = (25, 227, 166)
WHITE = (255, 255, 255)

# The pulse from the in-app logo (viewBox 30x24): M4 13 h5 l2-5 3 9 2-4 h10
PULSE = [(4, 13), (9, 13), (11, 8), (14, 17), (16, 13), (26, 13)]
SS = 4  # supersampling for smooth edges


def pulse(draw: ImageDraw.ImageDraw, box, color):
    """Draw the pulse line scaled into box = (x, y, w, h), keeping the 30x24 aspect."""
    x, y, w, h = box
    s = min(w / 30, h / 24)
    ox, oy = x + (w - 30 * s) / 2, y + (h - 24 * s) / 2
    pts = [(ox + px * s, oy + py * s) for px, py in PULSE]
    width = max(2, int(s * 3.2))  # a little bolder than the in-app logo (2.4) so it reads at icon size
    draw.line(pts, fill=color, width=width, joint='curve')
    r = width / 2
    for px, py in (pts[0], pts[-1]):
        draw.ellipse((px - r, py - r, px + r, py + r), fill=color)


def tile(size: int, rounded=True, round_mask=False, alpha=True) -> Image.Image:
    """The full icon: ink tile with the mint pulse."""
    big = size * SS
    img = Image.new('RGBA' if alpha else 'RGB', (big, big), (0, 0, 0, 0) if alpha else INK)
    d = ImageDraw.Draw(img)
    if round_mask:
        d.ellipse((0, 0, big - 1, big - 1), fill=INK)
    elif rounded:
        d.rounded_rectangle((0, 0, big - 1, big - 1), radius=int(big * 0.22), fill=INK)
    else:
        d.rectangle((0, 0, big, big), fill=INK)
    pad = big * 0.12
    pulse(d, (pad, pad, big - 2 * pad, big - 2 * pad), MINT)
    return img.resize((size, size), Image.LANCZOS)


def mint_tile(size: int) -> Image.Image:
    """The inverted mark (mint tile, ink pulse) for use on ink backgrounds."""
    big = size * SS
    img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, big - 1, big - 1), radius=int(big * 0.22), fill=MINT)
    pad = big * 0.12
    pulse(d, (pad, pad, big - 2 * pad, big - 2 * pad), INK)
    return img.resize((size, size), Image.LANCZOS)


def foreground(size: int) -> Image.Image:
    """Adaptive-icon foreground: transparent, mark inside the 66% safe zone."""
    big = size * SS
    img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pad = big * 0.26
    pulse(d, (pad, pad, big - 2 * pad, big - 2 * pad), MINT)
    return img.resize((size, size), Image.LANCZOS)


def font(px: int):
    for name in ('arialbd.ttf', 'Arial Bold.ttf', 'DejaVuSans-Bold.ttf', 'segoeuib.ttf'):
        try:
            return ImageFont.truetype(name, px)
        except OSError:
            continue
    return ImageFont.load_default()


def splash(w: int, h: int, wordmark=True) -> Image.Image:
    """Ink background, the mark centred, 'dorak' underneath."""
    img = Image.new('RGB', (w, h), INK)
    d = ImageDraw.Draw(img)
    m = int(min(w, h) * 0.22)
    mark = mint_tile(m)
    y = (h - m) // 2 - (int(m * 0.35) if wordmark else 0)
    img.paste(mark, ((w - m) // 2, y), mark)
    if wordmark:
        f = font(int(m * 0.42))
        text = 'dorak'
        tw = d.textlength(text, font=f)
        d.text(((w - tw) / 2, y + m + m * 0.18), text, font=f, fill=WHITE)
    return img


def save(img: Image.Image, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)
    print('wrote', path.relative_to(ROOT))


# ---------------------------------------------------------------- Android
DENSITIES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for name, k in DENSITIES.items():
    save(tile(int(48 * k)), RES / f'mipmap-{name}/ic_launcher.png')
    save(tile(int(48 * k), round_mask=True), RES / f'mipmap-{name}/ic_launcher_round.png')
    save(foreground(int(108 * k)), RES / f'mipmap-{name}/ic_launcher_foreground.png')
    save(splash(int(320 * k), int(480 * k)), RES / f'drawable-port-{name}/splash.png')
    save(splash(int(480 * k), int(320 * k)), RES / f'drawable-land-{name}/splash.png')
save(splash(480, 480), RES / 'drawable/splash.png')
(RES / 'values/ic_launcher_background.xml').write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#061A2E</color>\n</resources>\n',
    encoding='utf-8',
)

# ---------------------------------------------------------------- iOS (the App Store icon must have no transparency)
save(tile(1024, rounded=False, alpha=False), IOS / 'AppIcon.appiconset/AppIcon-512@2x.png')
for n in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
    save(splash(2732, 2732), IOS / f'Splash.imageset/{n}')

# ---------------------------------------------------------------- store listing graphics
save(tile(512, rounded=False, alpha=False), STORE / 'play-icon-512.png')
fg = Image.new('RGB', (1024, 500), INK)
d = ImageDraw.Draw(fg)
mark = mint_tile(180)
fg.paste(mark, (90, 160), mark)
d.text((300, 170), 'dorak', font=font(110), fill=WHITE)
d.text((304, 300), 'Your turn, on time.', font=font(40), fill=MINT)
save(fg, STORE / 'play-feature-graphic-1024x500.png')
