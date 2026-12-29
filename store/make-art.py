"""Draws the icon, Store tiles and box art. Run once; the PNGs are committed."""
import random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

NIGHT, SEA, BRASS, ICE, HULL, RED = (8, 16, 34), (10, 48, 62), (224, 179, 92), (196, 226, 240), (14, 14, 18), (150, 44, 36)

def scene(size=1024):
    random.seed(4)
    s = size / 1024
    im = Image.new('RGB', (size, size))
    d = ImageDraw.Draw(im)
    for y in range(size):
        t = y / size
        d.line([(0, y), (size, y)], fill=tuple(int(NIGHT[i] * (1 - t) + SEA[i] * t) for i in range(3)))
    for _ in range(150):
        x, y, r = random.random() * size, random.random() * size * .5, random.random() * 2.4 * s
        d.ellipse([x, y, x + r, y + r], fill=(214, 228, 255))
    p = lambda pts: [(x * s, y * s) for x, y in pts]
    # lightning, and the dark freighter that rammed her
    d.line(p([(150, 0), (205, 130), (160, 150), (235, 300), (190, 315), (262, 455)]), fill=ICE, width=max(1, int(9 * s)), joint='curve')
    d.polygon(p([(-20, 575), (175, 560), (300, 600), (255, 720), (-20, 720)]), fill=(34, 30, 30))
    d.polygon(p([(-20, 672), (268, 672), (255, 720), (-20, 720)]), fill=(92, 48, 36))
    d.rectangle(p([(25, 490), (130, 563)]), fill=(96, 92, 84))
    d.rectangle(p([(55, 435), (100, 490)]), fill=(92, 48, 36))
    for x in (38, 68, 98):
        d.rectangle(p([(x, 508), (x + 18, 526)]), fill=(255, 208, 120))
    d.ellipse(p([(225, 596), (245, 616)]), fill=(255, 60, 40))
    ship = Image.new('RGBA', (size, size))
    k = ImageDraw.Draw(ship)
    for x in (400, 510, 620, 730):
        k.polygon(p([(x, 520), (x + 22, 390), (x + 82, 390), (x + 60, 520)]), fill=(214, 148, 72))
        k.polygon(p([(x + 22, 390), (x + 29, 350), (x + 89, 350), (x + 82, 390)]), fill=HULL)
    k.rectangle(p([(330, 520), (850, 575)]), fill=(232, 230, 220))
    k.polygon(p([(180, 565), (940, 565), (880, 720), (260, 720)]), fill=HULL)
    k.polygon(p([(240, 685), (895, 685), (880, 720), (260, 720)]), fill=RED)
    for row in (602, 640):
        for x in range(290, 860, 34):
            k.ellipse(p([(x, row), (x + 11, row + 11)]), fill=(255, 208, 120))
    ship = ship.rotate(-7, center=(560 * s, 650 * s), resample=Image.BICUBIC)
    im.paste(ship, (0, 0), ship)
    d = ImageDraw.Draw(im)
    for i, y in enumerate(range(690, 1024, 42)):
        shade = tuple(max(0, c - i * 4) for c in SEA)
        pts = [(x, y + (12 if (x // 80 + i) % 2 else -6)) for x in range(-80, 1120, 80)]
        d.polygon(p(pts + [(1100, 1024), (-80, 1024)]), fill=shade)
    rain = Image.new('RGBA', (size, size))
    r = ImageDraw.Draw(rain)
    for _ in range(520):
        x, y = random.random() * size, random.random() * size
        r.line([(x, y), (x - 9 * s, y + 34 * s)], fill=(196, 222, 240, 70), width=max(1, int(2 * s)))
    im.paste(rain, (0, 0), rain)
    return im

def font(px):
    for name in ('/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf', 'georgiab.ttf'):
        try: return ImageFont.truetype(name, px)
        except OSError: pass
    return ImageFont.load_default(px)

def art(w, h, title=False):
    base = scene(max(w, h))
    left, top = (base.width - w) // 2, (base.height - h) // 2
    im = base.crop((left, top, left + w, top + h))
    if title:
        d = ImageDraw.Draw(im)
        px = int(min(w * .072, h * .085))
        for i, line in enumerate(('TITANIC', 'ESCAPE SURVIVAL')):
            f = font(px * 2 if i == 0 else px)
            d.text((w / 2, h * .08 + i * px * 1.9), line, font=f, fill=BRASS, anchor='ma', stroke_width=max(1, px // 18), stroke_fill=HULL)
    return im

icon = scene().convert("RGBA")
icon.save('src-tauri/icons/icon.png')
icon.convert('RGBA').save('src-tauri/icons/icon.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
for name, (w, h) in {'StoreLogo': (50, 50), 'Square44x44Logo': (44, 44), 'Square71x71Logo': (71, 71), 'Square150x150Logo': (150, 150), 'Square310x310Logo': (310, 310), 'Wide310x150Logo': (310, 150), 'SplashScreen': (620, 300)}.items():
    art(w, h).save(f'store/assets/{name}.png')
# unplated taskbar icons
for px in (16, 24, 32, 48, 256):
    art(px, px).save(f'store/assets/Square44x44Logo.targetsize-{px}_altform-unplated.png')
art(1080, 1080, True).save('store/listing/box-art-1080x1080.png')
# the poster is taller than it is wide: keep the whole ship and give it more sky
poster = Image.new('RGB', (1440, 2160), NIGHT)
whole = scene(1550).crop((100, 0, 1540, 1550))
fade = Image.new('L', whole.size, 255)
for y in range(240):
    ImageDraw.Draw(fade).line([(0, y), (1440, y)], fill=int(255 * y / 240))
poster.paste(whole, (0, 610), fade)
pen = ImageDraw.Draw(poster)
for i, (line, px) in enumerate((('TITANIC', 210), ('ESCAPE SURVIVAL', 105))):
    pen.text((720, 170 + i * 250), line, font=font(px), fill=BRASS, anchor='ma', stroke_width=6, stroke_fill=HULL)
poster.save('store/listing/poster-1440x2160.png')
# Microsoft asks for no lettering on the wide art
art(1920, 1080).save('store/listing/hero-1920x1080.png')
art(300, 300).save('store/listing/app-tile-icon-300x300.png')
