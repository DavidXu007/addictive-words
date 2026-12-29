# -*- coding: utf-8 -*-
"""160x128 单卡式 UI：全局 A上 / B下 / C确定 / D返回。"""
import framebuf
import math
import time

import _board as B
import _font6x12
import _ui as U
import _zh

import wp_data as D
import wp_game as G
import wp_save as W
import wp_text as X

round_rect = U.round_rect
circle = U.circle
ring = U.ring
polygon = U.polygon

WIDTH, HEIGHT = 160, 128
# 16px 点阵汉字需要 16px 行高：顶栏 18、底栏 16，正文 94px
TOP_H, FOOT_H = 18, 16
BODY_Y, BODY_H = TOP_H, HEIGHT - TOP_H - FOOT_H
CARD_X, CARD_W = 10, 140
IN_X, IN_W = 16, 128

INK = B.rgb(51, 33, 15)
SKY = B.rgb(90, 196, 244)
GOLD = B.rgb(255, 210, 63)
GOLD_D = B.rgb(226, 158, 28)
BRICK = B.rgb(232, 68, 47)
GREEN = B.rgb(92, 194, 74)
GREEN_D = B.rgb(48, 138, 52)
CREAM = B.rgb(255, 248, 228)
CARD = B.rgb(255, 238, 198)
BLUE = B.rgb(58, 152, 232)
DIM = B.rgb(112, 92, 68)
GRAY = B.rgb(190, 178, 156)
SHADOW = B.rgb(168, 132, 78)

RAR_COL = (B.rgb(138, 148, 166), B.rgb(74, 158, 255),
           B.rgb(181, 90, 216), B.rgb(242, 201, 107))
# 卡面底色：随稀有度变化（对齐网页版卡面渐变：白/蓝/紫/金）
RAR_BG = (B.rgb(255, 248, 228), B.rgb(230, 243, 255),
          B.rgb(244, 233, 255), B.rgb(255, 243, 200))

MENU = ("packs", "study", "codex", "battle", "system")


def _draw_mix(fb, data, x, y, fg=INK, bg=None, scale=1):
    """GB2312 字节串混合绘制：夹带的 ASCII（如 A/B/C/D、n.）走 6x12 字体，不丢字母。"""
    if scale != 1 or not any(c < 0xA1 for c in data):
        _zh.draw(fb, data, x, y, fg, bg, scale)
        return
    cx = x
    i = 0
    n = len(data)
    while i < n:
        if data[i] < 0xA1:
            if bg is not None:
                fb.fill_rect(cx, y, 8, 16, bg)
            B.text(fb, chr(data[i]), cx, y + 2, fg)
            cx += 8
            i += 1
        else:
            step = 2 if i + 1 < n else 1
            if bg is not None:
                fb.fill_rect(cx, y, 16, 16, bg)
            if step == 2:
                img = _zh._img(data[i], data[i + 1], fg)
                if img is not None:
                    fb.blit(img, cx, y, _zh._KEY)
            cx += 16
            i += step


def zh(fb, key, x, y, fg=INK, bg=None, scale=1):
    _draw_mix(fb, X.T[key], x, y, fg, bg, scale)


def zh_w(key, scale=1):
    return _zh.width(X.T[key], scale)


def zh_c(fb, key, y, fg=INK, bg=None, scale=1):
    zh(fb, key, (WIDTH - zh_w(key, scale)) // 2, y, fg, bg, scale)


def _cuts(data, max_w, max_lines):
    """把 GB2312 字节串按宽度切分；两行时做视觉平衡，避免末行孤字。"""
    n = len(data)
    if n == 0:
        return []
    # 先做贪心切分，确定最少行数
    bounds = [0]
    i = 0
    while i < n and len(bounds) < max_lines:
        used = 0
        start = i
        while i < n:
            step = 1 if data[i] < 0xA1 else 2
            cw = (8 if step == 1 else 16)
            if used + cw > max_w and i > start:
                break
            used += cw
            i += step
        bounds.append(i)
    if bounds[-1] < n:
        # 文本超出 max_lines：末行用省略号收尾，绝不溢出
        last_start = bounds[-2] if len(bounds) >= 2 else 0
        cut = bounds[-1]
        while cut > last_start and _zh.width(data[last_start:cut]) + 16 > max_w:
            step = 1 if data[cut - 1] < 0xA1 else 2
            cut -= step
        bounds[-1] = cut
        return [(bounds[k], bounds[k + 1]) for k in range(len(bounds) - 1)] + [(cut, n, True)]

    if len(bounds) == 3:  # 恰好两行：找最接近等宽的切点
        best = bounds[1]
        best_diff = 1 << 20
        p = 0
        while p < n:
            step = 1 if data[p] < 0xA1 else 2
            p += step
            w1 = _zh.width(data[:p])
            if w1 > max_w:
                break
            w2 = _zh.width(data[p:])
            if w2 > max_w:
                continue
            d = abs(w1 - w2)
            if d < best_diff:
                best_diff = d
                best = p
        bounds[1] = best
    return [(bounds[k], bounds[k + 1]) for k in range(len(bounds) - 1)]


def zh_bytes(fb, data, x, y, fg=INK, bg=None, scale=1, max_w=128, max_lines=2, step=16):
    """按像素宽度平衡折行绘制 GB2312 字节串，返回行数。"""
    if not data:
        return 0
    segs = _cuts(data, max_w, max_lines)
    for idx, seg in enumerate(segs):
        a, b = seg[0], seg[1]
        part = data[a:b]
        if len(seg) > 2 and seg[2]:
            part = zh_clip(part, max_w - 16) + b".."
        _draw_mix(fb, part, x, y + idx * step * scale, fg, bg, scale)
    return len(segs)


def zh_right(fb, key, right, y, fg=INK, bg=None, scale=1):
    zh(fb, key, right - zh_w(key, scale), y, fg, bg, scale)


def en_right(fb, s, right, y, fg=INK, scale=1):
    en(fb, s, right - B.text_width(str(s), scale), y, fg, scale)


def rule(fb, x, y, w, col=GRAY):
    fb.fill_rect(x, y, w, 1, col)


def opt_list(fb, opts, sel, y0, rh, zh_opts=False):
    """四选项竖列表。中文 16px 点阵恰好占满 16px 行，故用无框色带避免压线；
    英文 12px 字配 14px 行，用带框卡片延续整体视觉。"""
    if zh_opts:
        # 16px 汉字 + 1px 留白，不画贴字分隔线；选中整条高斯亮
        fb.fill_rect(4, y0, 152, 67, CARD)
        for i, opt in enumerate(opts[:4]):
            y = y0 + 17 * i
            on = (i == sel)
            if on:
                fb.fill_rect(4, y, 152, 16, GOLD)
            _draw_mix(fb, zh_clip(opt, 122), 10, y, INK)
            en(fb, "ABCD"[i], 144, y + 2, BRICK if on else DIM)
        return
    h = rh * 4 + 5
    fb.fill_rect(4, y0, 152, h, INK)
    fb.fill_rect(5, y0 + 1, 150, h - 2, CARD)
    y = y0 + 1
    for i, opt in enumerate(opts[:4]):
        on = (i == sel)
        if on:
            fb.fill_rect(5, y, 150, rh, GOLD)
        en(fb, str(opt)[:20], 10, y + (rh - 12) // 2, INK)
        en(fb, "ABCD"[i], 144, y + (rh - 12) // 2, BRICK if on else DIM)
        y += rh
        if i < 3:
            fb.fill_rect(5, y, 150, 1, SHADOW)
            y += 1


def zh_clip(data, max_w=124):
    """按像素宽度截断 GB2312 字节串，绝不切半个汉字。"""
    if not data:
        return b""
    out = bytearray()
    w = 0
    i = 0
    n = len(data)
    while i < n:
        step = 1 if data[i] < 0xA1 else 2
        cw = 8 if step == 1 else 16
        if w + cw > max_w:
            break
        out += data[i:i + step]
        w += cw
        i += step
    return bytes(out)


def en(fb, s, x, y, fg=INK, scale=1):
    B.text(fb, s, x, y, fg, None, scale)


def panel(fb, x, y, w, h, fill=CARD, border=INK, bw=2, r=6):
    U.round_rect(fb, x, y + 2, w, h, r, SHADOW)
    U.round_rect(fb, x, y, w, h, r, border)
    if bw:
        U.round_rect(fb, x + bw, y + bw, w - 2 * bw, h - 2 * bw,
                     max(0, r - bw), fill)


def bar(fb, x, y, w, h, ratio, fill=GREEN, bg=B.rgb(226, 210, 178)):
    fb.fill_rect(x, y, w, h, INK)
    fb.fill_rect(x + 1, y + 1, w - 2, h - 2, bg)
    q = int((w - 2) * max(0.0, min(1.0, ratio)))
    if q > 0:
        fb.fill_rect(x + 1, y + 1, q, h - 2, fill)


_STARS = {}
_STAR_KEY = 0x0001   # RGB565 中未使用的透明色


def star(fb, cx, cy, ro, fill=GOLD, outline=INK, eyes=True):
    """马里奥无敌星星：粗描边 + 两只黑眼睛 + 硬投影；按参数缓存位图，blit 秒出。"""
    key = (ro, fill, outline, eyes)
    cache = _STARS.get(key)
    if cache is None:
        pad = ro + 4
        size = pad * 2 + 1
        buf = bytearray(size * size * 2)
        img = framebuf.FrameBuffer(buf, size, size, framebuf.RGB565)
        img.fill(_STAR_KEY)

        def pts(r_out, r_in, ox=0, oy=0):
            p = []
            for k in range(10):
                a = -math.pi / 2 + k * math.pi / 5
                r = r_out if k % 2 == 0 else r_in
                p.append((pad + ox + r * math.cos(a), pad + oy + r * math.sin(a)))
            return p

        def fill_poly(poly, col):
            ymin = int(min(q[1] for q in poly))
            ymax = int(max(q[1] for q in poly))
            for yy in range(ymin, ymax + 1):
                xs = []
                for i in range(10):
                    x1, y1 = poly[i]
                    x2, y2 = poly[(i + 1) % 10]
                    if (y1 <= yy < y2) or (y2 <= yy < y1):
                        xs.append(x1 + (yy - y1) * (x2 - x1) / (y2 - y1))
                xs.sort()
                for i in range(0, len(xs) - 1, 2):
                    img.fill_rect(int(xs[i]), yy, max(1, int(xs[i + 1]) - int(xs[i]) + 1), 1, col)

        ri = ro * 0.46
        fill_poly(pts(ro + 2, ri + 2, 2, 2), SHADOW)
        fill_poly(pts(ro + 2, ri + 2), outline)
        fill_poly(pts(ro - 1, ri - 1), fill)
        if eyes:
            er = max(2, ro // 9)
            img.fill_rect(pad - ro // 3 - er, pad - er // 2, er * 2, er * 3, INK)
            img.fill_rect(pad + ro // 3 - er, pad - er // 2, er * 2, er * 3, INK)
            img.fill_rect(pad - ro // 3 - er + 1, pad - er // 2, 1, 1, CREAM)
            img.fill_rect(pad + ro // 3 - er + 1, pad - er // 2, 1, 1, CREAM)
        cache = (img, pad)
        _STARS[key] = cache
    img, pad = cache
    fb.blit(img, cx - pad, cy - pad, _STAR_KEY)


def fmt_num(n):
    """顶栏数字缩写：9999 以内原样显示，往上 1.2K / 34K / 1.5M / 999M / 1.0B。
    保证再大的金币/券也只占 2~6 个字符，不会把顶栏挤爆或盖住等级。"""
    if isinstance(n, bool):
        n = 0
    if not isinstance(n, int):
        try:
            n = int(n)
        except Exception:
            n = 0
    if n < 0:
        n = 0
    if n > 999999999999:
        n = 999999999999
    if n < 10000:
        return str(n)
    if n < 1000000:
        k = n // 100
        if k % 10 == 0:
            return "%dK" % (k // 10)
        return "%d.%dK" % (k // 10, k % 10)
    if n < 1000000000:
        m = n // 100000
        if m % 10 == 0:
            return "%dM" % (m // 10)
        return "%d.%dM" % (m // 10, m % 10)
    b = n // 100000000
    if b % 10 == 0:
        return "%dB" % (b // 10)
    return "%d.%dB" % (b // 10, b % 10)


_TOP_PAD = 4


def _top_layout(title_key, extra):
    """顶栏排版：返回各元素文本、x、宽，保证「标题 | 金币 | T券 | extra …… L等级 [未校时]」
    互不重叠、不越界；金币位数再多也只会被压缩显示，不会盖住后面的元素。"""
    notime = not W.time_ok()
    lv = "L" + fmt_num(W.S.get("level", 1))
    lw = B.text_width(lv)
    lx = WIDTH - _TOP_PAD - lw
    right = lx - 5                     # 中间信息的右边界
    if notime:
        right -= 12                    # 未校时图标 8px + 4px 间隔（贴在等级左侧）
    x = (5 + zh_w(title_key) + 5) if title_key else 19
    cs = fmt_num(W.S.get("coins", 0))
    tk = "T" + fmt_num(W.S.get("tickets", 0))
    tw = B.text_width(tk)
    avail = right - x
    if avail < 0:
        avail = 0
    if B.text_width(cs) + 5 + tw > avail:
        # 极端大数：按剩余宽度裁金币显示，券与等级优先保住
        keep = max(1, (avail - 5 - tw) // 6) if avail > 5 + tw + 6 else 1
        cs = cs[:keep]
    items = []
    cx = x
    cw = B.text_width(cs)
    items.append(("coins", cs, cx))
    tx = cx + cw + 5
    if tx + tw <= right:
        items.append(("ticket", tk, tx))
        tx += tw + 5
    if extra:
        room = max(0, right - tx)
        ex = str(extra)[:room // 6]
        if ex:
            items.append(("extra", ex, tx))
    return {"notime": notime, "lv": (lv, lx), "items": items, "title": title_key}


def top(fb, title_key=None, extra=None):
    """统一顶栏：18px 高，标题/金币/券/附加信息/等级，不压边不重叠。"""
    fb.fill_rect(0, 0, WIDTH, TOP_H, INK)
    lay = _top_layout(title_key, extra)
    if title_key:
        zh(fb, title_key, 3, 1, GOLD)
    else:
        star(fb, 10, 9, 5, eyes=False)
    cols = {"coins": GOLD, "ticket": SKY, "extra": CREAM}
    for kind, s, x in lay["items"]:
        en(fb, s, x, 4, cols[kind])
    lv, lx = lay["lv"]
    en(fb, lv, lx, 4, CREAM)
    if lay["notime"]:
        ix = lx - 12
        fb.fill_rect(ix, 4, 8, 10, BRICK)
        en(fb, "!", ix + 1, 4, CREAM)


def foot(fb, a, b, c, d):
    """统一底栏：16px 高，正好容纳 16px 点阵汉字，四等分 40px/栏。"""
    y = HEIGHT - FOOT_H
    fb.fill_rect(0, y - 1, WIDTH, FOOT_H + 1, INK)
    fb.fill_rect(0, y - 1, WIDTH, 1, GOLD_D)
    for i, (k, label) in enumerate((("A", a), ("B", b), ("C", c), ("D", d))):
        x = i * 40
        en(fb, k, x + 1, y + 3, GOLD)
        if label in X.T:
            zh(fb, label, x + 7, y, CREAM)
        elif label != "-":
            en(fb, label, x + 7, y + 2, CREAM)


GROUND_Y = 88


def _cloud(fb, x, y, w, ox):
    round_rect(fb, x, y, w, 6, 3, CREAM)
    round_rect(fb, x + ox, y - 4, 12, 6, 3, CREAM)


def sky_items(fb, t=None):
    """太阳 + 两朵白云（首页动态带 & bg_scene 共用）。
    传入 t（ms）时两朵云绕原位缓慢左右飘动（8px 摆幅，周期 ~5.7s / 8.2s，互不同步）；
    不传保持静止构图。摆幅限在屏内，不会出界。"""
    U.circle(fb, 146, 28, 8, GOLD)
    if t is None:
        _cloud(fb, 116, 38, 24, 6)
        _cloud(fb, 4, 26, 22, 5)
    else:
        _cloud(fb, 116 + int(8 * math.sin(t / 900.0)), 38, 24, 6)
        _cloud(fb, 12 + int(8 * math.sin(t / 1300.0 + 1.7)), 26, 22, 5)


def bg_scene(fb, t=None):
    """马里奥风蓝天绿坡：绿地抬到 88px，底栏之上始终能看到一片草坡。"""
    fb.fill(SKY)
    sky_items(fb, t)
    # 起伏草坡
    for x in range(0, WIDTH, 16):
        h = 2 if (x // 16) % 2 == 0 else 0
        fb.fill_rect(x, GROUND_Y - h, 16, h + 2, GREEN)
        fb.fill_rect(x, GROUND_Y - h, 16, 1, GREEN_D)
    fb.fill_rect(0, GROUND_Y + 2, WIDTH, HEIGHT - GROUND_Y - 2, GREEN)
    # 草坡点缀（小花/草簇，落在卡片两侧可见区）
    for x in (4, 154):
        fb.fill_rect(x, GROUND_Y - 4, 1, 4, GREEN_D)
        fb.fill_rect(x - 1, GROUND_Y - 2, 3, 1, GREEN_D)


SFX_DIR = "/snd/"
# 12 个精简到 7 个：去掉 flip/coin/up/poke/sign（连翻时音效串太密、且 poke/up/sign 单次阻塞 0.25~0.38s）
SFX_NAMES = ("open", "epic", "legend", "right", "wrong", "win", "lose")
_SFX_ALIAS = {"alert": "wrong", "ten": "open"}
SFX_ON = True      # 开机握手失败/上次导入卡死熔断时由 main.audio_warm 置 False：整场静音但不 import FT


def sfx(name):
    """播放 /snd/<name>/tech.dat（build_sfx.py 合成的方波音效）。
    板子 forTeach231128.playSound 只认 right/wrong/tech 三个固定文件名、按当前工作目录找文件，
    所以每个音效放独立目录且都叫 tech.dat，切目录过去播 tech，播完立刻切回根目录。
    注意：playSound 是同步阻塞的（阻塞时长≈音频时长），调用方应在画面刷新之后再播。"""
    global SFX_ON
    if not SFX_ON:
        return
    nm = _SFX_ALIAS.get(name, name)
    if nm not in SFX_NAMES:
        return                      # 未知/已移除的音效静默跳过，不要错播成 right
    try:
        import os
        import forTeach231128 as FT
    except Exception:
        SFX_ON = False              # import 失败：本次开机不再反复尝试（每次都会阻塞数秒）
        return
    try:
        os.chdir(SFX_DIR + nm)
        FT.playSound("tech")
    except Exception:
        pass
    try:
        os.chdir("/")
    except Exception:
        pass
