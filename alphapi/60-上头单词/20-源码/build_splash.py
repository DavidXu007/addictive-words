# -*- coding: utf-8 -*-
"""生成「上头单词」160x128 开机封面（RGB565 大端，与 framebuf 一致）→ 30-素材/splash/wp_splash.bin
设计蓝本 = 网页分享封面 wordpack/publish/cover.png（蓝天渐变 + 放射光 + 大星星 + 标题 +
「抽卡·背词·闯关」胶囊 + 底 slogan），按 160x128 精排；字体用板上同一份 HZK16 点阵，和游戏像素风一致。
运行：python build_splash.py
"""
import math
import os

from PIL import Image, ImageDraw

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALPHA = os.path.dirname(BASE)
# 字体：本地工程在 AlphaPi/20-源码/assets/fonts/HZK16，公开仓库里在 alphapi/assets/fonts/HZK16
_HZK_CANDS = (os.path.join(ALPHA, "20-源码", "assets", "fonts", "HZK16"),
              os.path.join(ALPHA, "assets", "fonts", "HZK16"))
HZK = next((p for p in _HZK_CANDS if os.path.isfile(p)), _HZK_CANDS[0])
OUT_DIR = os.path.join(BASE, "30-素材", "splash")
PREV_DIR = os.path.join(BASE, "30-素材", "预览")

W, H = 160, 128

INK = (51, 33, 15)
SKY_TOP = (142, 214, 255)
SKY_MID = (79, 166, 238)
SKY_BOT = (205, 238, 255)
GOLD = (255, 210, 63)
SHADOW = (168, 132, 78)
CREAM = (255, 248, 228)
WHITE = (255, 253, 245)
RAY = (255, 240, 150)

HZK_DATA = open(HZK, "rb").read()


def glyph(ch):
    gb = ch.encode("gb2312")
    idx = (gb[0] - 0xA1) * 94 + (gb[1] - 0xA1)
    g = HZK_DATA[idx * 32:(idx + 1) * 32]
    rows = []
    for y in range(16):
        bits = (g[y * 2] << 8) | g[y * 2 + 1]
        rows.append([(bits >> (15 - x)) & 1 for x in range(16)])
    return rows


def mask_of_text(s, scale=1, gap=0):
    """返回 (w, h, mask[y][x]) 的二值点阵；gap 为字间距。"""
    n = len(s)
    cw = 16 * scale
    w = n * cw + (n - 1) * gap
    h = 16 * scale
    m = [[0] * w for _ in range(h)]
    for i, ch in enumerate(s):
        g = glyph(ch)
        for y in range(16):
            for x in range(16):
                if g[y][x]:
                    ox = i * (cw + gap) + x * scale
                    oy = y * scale
                    for dy in range(scale):
                        row = m[oy + dy]
                        for dx in range(scale):
                            row[ox + dx] = 1
    return w, h, m


def dilate(m, w, h, r=1):
    out = [[0] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if m[y][x]:
                for dy in range(-r, r + 1):
                    for dx in range(-r, r + 1):
                        yy = y + dy
                        xx = x + dx
                        if 0 <= yy < h and 0 <= xx < w:
                            out[yy][xx] = 1
    return out


def put_mask(d, ox, oy, w, h, m, color):
    for y in range(h):
        for x in range(w):
            if m[y][x]:
                px = ox + x
                py = oy + y
                if 0 <= px < W and 0 <= py < H:
                    d.point((px, py), fill=color)


img = Image.new("RGB", (W, H))
d = ImageDraw.Draw(img)

# 1) 天空竖向渐变（对齐 cover.png：浅蓝 → 深蓝(62%) → 近白底）
for y in range(H):
    t = y / (H - 1)
    if t < 0.62:
        k = t / 0.62
        c = tuple(int(SKY_TOP[i] + (SKY_MID[i] - SKY_TOP[i]) * k) for i in range(3))
    else:
        k = (t - 0.62) / 0.38
        c = tuple(int(SKY_MID[i] + (SKY_BOT[i] - SKY_MID[i]) * k) for i in range(3))
    d.line([(0, y), (W, y)], fill=c)

# 2) 放射光（中心在星星，12 束淡黄楔形，低对比不抢字）
overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
od = ImageDraw.Draw(overlay)
cx, cy = 80, 58
for k in range(12):
    a0 = math.radians(k * 30 - 90)
    a1 = a0 + math.radians(15)
    R = 210
    od.polygon([(cx, cy), (cx + R * math.cos(a0), cy + R * math.sin(a0)),
                (cx + R * math.cos(a1), cy + R * math.sin(a1))], fill=RAY + (30,))
img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
d = ImageDraw.Draw(img)


# 3) 白云（与 bg_scene 同款双圆角块）
def cloud(x, y, w, ox):
    hh = 6
    d.rounded_rectangle([x, y, x + w, y + hh], radius=3, fill=(255, 250, 236))
    d.rounded_rectangle([x + ox, y - 4, x + ox + 12, y + 2], radius=3, fill=(255, 250, 236))


cloud(6, 50, 22, 5)
cloud(130, 44, 20, 5)


# 4) 标题「上头单词」2x HZK16（32px）+ 墨描边 + 墨投影（对齐 cover 白字深棕描边）
text = "上头单词"
tw, th, tm = mask_of_text(text, scale=2)
tx = (W - tw) // 2
ty = 3
outline = dilate(tm, tw, th, 2)
put_mask(d, tx + 3, ty + 3, tw, th, outline, INK)      # 投影
put_mask(d, tx, ty, tw, th, outline, INK)              # 描边
put_mask(d, tx, ty, tw, th, tm, WHITE)                 # 白字


# 5) 大星星（与首页 wp_ui.star 同几何：10 点，ri=0.46ro；投影/描边/金填充/两只眼+高光）
def star_poly(r_out, r_in, ox=0.0, oy=0.0):
    pts = []
    for k in range(10):
        a = -math.pi / 2 + k * math.pi / 5
        r = r_out if k % 2 == 0 else r_in
        pts.append((cx + ox + r * math.cos(a), cy + oy + r * math.sin(a)))
    return pts


ro = 15.0
ri = ro * 0.46
d.polygon(star_poly(ro + 2, ri + 2, 2, 2), fill=SHADOW)
d.polygon(star_poly(ro + 2, ri + 2), fill=INK)
d.polygon(star_poly(ro - 1, ri - 1), fill=GOLD)
er = max(2, int(ro // 9))
ex = int(ro // 3)
ey = int(er // 2)
for sx in (-ex, ex):
    d.rectangle([cx + sx - er, cy - ey, cx + sx + er - 1, cy - ey + 3 * er - 1], fill=INK)
    d.point((cx + sx - er + 1, cy - ey), fill=CREAM)

# 6) 「抽卡 · 背词 · 闯关」奶黄胶囊（cover 的副标题胶囊）：三个两字词，词间 12px 放圆点
dot = 4
word_gap = 12
cap_h = 22
cap_w = 3 * 32 + 2 * word_gap + 2 * 10       # 140
cap_x = (W - cap_w) // 2
cap_y = 77
d.rectangle([cap_x + 2, cap_y + 2, cap_x + cap_w + 2, cap_y + cap_h + 2], fill=INK)   # 投影
d.rectangle([cap_x, cap_y, cap_x + cap_w, cap_y + cap_h], fill=INK)                   # 描边
d.rectangle([cap_x + 2, cap_y + 2, cap_x + cap_w - 2, cap_y + cap_h - 2], fill=(255, 246, 191))
sub_x = cap_x + (cap_w - (3 * 32 + 2 * word_gap)) // 2
sub_y = cap_y + 3
for wi, wd in enumerate(("抽卡", "背词", "闯关")):
    ww, wh, wm = mask_of_text(wd, scale=1)
    put_mask(d, sub_x + wi * (32 + word_gap), sub_y, ww, wh, wm, INK)
for gi in (0, 1):
    dx = sub_x + (gi + 1) * 32 + gi * word_gap + word_gap // 2 - dot // 2
    dy = sub_y + 8 - dot // 2
    d.rectangle([dx, dy, dx + dot - 1, dy + dot - 1], fill=INK)

# 7) 底部 slogan「背熟了才算你的」16px：白字 + 1px 墨描边 + 1px 投影（cover 同款贴纸字）
slog = "背熟了才算你的"
lw_, lh_, lm = mask_of_text(slog, scale=1)
lx = (W - lw_) // 2
ly = 105
lo = dilate(lm, lw_, lh_, 1)
put_mask(d, lx + 1, ly + 1, lw_, lh_, lo, INK)        # 投影
put_mask(d, lx, ly, lw_, lh_, lo, INK)                # 描边
put_mask(d, lx, ly, lw_, lh_, lm, WHITE)              # 白字

# 输出预览 3x：固定写 30-素材/splash/wp_splash_preview.png；本地若有 30-素材/预览/ 再写一份流水图
os.makedirs(OUT_DIR, exist_ok=True)
prev3 = img.resize((W * 3, H * 3), Image.NEAREST)
prev = os.path.join(OUT_DIR, "wp_splash_preview.png")
prev3.save(prev)
if os.path.isdir(PREV_DIR):
    prev3.save(os.path.join(PREV_DIR, "20_splash.png"))

# 输出 RGB565 大端（framebuf 直用）
out = bytearray()
px = img.load()
for y in range(H):
    for x in range(W):
        r, g, b = px[x, y]
        v = ((r & 0xF8) << 8) | ((g & 0xFC) << 3) | (b >> 3)
        out.append(v >> 8)
        out.append(v & 0xFF)
bin_path = os.path.join(OUT_DIR, "wp_splash.bin")
with open(bin_path, "wb") as fh:
    fh.write(out)
print("splash", bin_path, len(out), "B  preview", prev)
