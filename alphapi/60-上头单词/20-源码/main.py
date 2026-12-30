# -*- coding: utf-8 -*-
"""上头单词 · AlphaPi One S 版入口。
按键：A 上 / B 下 / C 确定 / D 返回；长按 D 进系统；开包页摇一摇触发。
"""
import framebuf
import math
import sys
import time

for _p in ("/", "/lib", "/apps"):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import _board as B

# ---- 开机封面：屏幕一就绪就先上屏，盖住后面约 5s 的模块 import + 读档黑屏 ----
# /wp_splash.bin = 160x128 RGB565 大端（build_splash.py 生成）；Display 是单例，run() 复用同一对象。
# 文件缺失/损坏就退回纯天蓝屏，任何异常都不阻止启动。
_BOOT_DISP = None
try:
    _BOOT_DISP = B.Display()
    _bdata = None
    try:
        with open("/wp_splash.bin", "rb") as _bf:
            _bdata = _bf.read()
    except Exception:
        _bdata = None
    if _bdata is not None and len(_bdata) == 160 * 128 * 2:
        _BOOT_DISP.fb.blit(framebuf.FrameBuffer(bytearray(_bdata), 160, 128,
                                               framebuf.RGB565), 0, 0)
    else:
        _BOOT_DISP.fb.fill(B.rgb(90, 196, 244))
    _bdata = None
    _BOOT_DISP.show()
except Exception:
    _BOOT_DISP = None

import wp_data as D
import wp_game as G
import wp_save as W
import wp_ui as U
import wp_text as X

V_HOME, V_PACKS, V_OPEN, V_STUDY, V_CODEX, V_BATTLE, V_SYS = range(7)

VIEW = V_HOME
MENU_IDX = 0
PACK_IDX = 0
OPEN_CARDS = None
OPEN_POS = 0
OPEN_FLIPPED = []   # 每张卡是否已翻开
OPEN_SHAKE = False
OPEN_ANIM = 0       # 0 静止 1 卡包爆开 2 翻卡中
OPEN_T0 = 0
OPEN_FLIP_MS = 460  # 当前这次翻卡时长（全翻时缩短）
OPEN_QUEUE = []     # 全翻连翻队列
OPEN_DEAL_T0 = 0    # 发牌入场动画起点
OPEN_ANNO = None    # 稀有度播报文本（bytes）
OPEN_ANNO_R = 0
OPEN_ANNO_UNTIL = 0
OPEN_CONF_T0 = 0    # 传说彩带起点
PACK_MS = 1400      # 开包动画时长（原 640ms 太快看不清；三段阈值按比例换算）
FLIP_MS = 460       # 单张翻卡时长
CASC_MS = 230       # 全翻连翻每张时长
DEAL_MS = 280       # 发牌入场时长
ANNO_MS = 1500      # 播报停留
CONF_MS = 2600      # 彩带时长
CODEX_KEYS = []
CODEX_POS = 0
QUIZ_Q = None
QUIZ_SEL = 0
QUIZ_FB = ""
QUIZ_UNTIL = 0
STAGE_IDX = 0
BATTLE_MODE = 0     # 0 选关 1 答题 2 结算
BATTLE_RES = None
SYS_IDX = 0
TOAST = ""
TOAST_UNTIL = 0
QUIP = ""
QUIP_UNTIL = 0
SFX_Q = None        # 延迟音效队列：(name, due_ticks)；在 draw+show 之后再播，避免卡画面
AUDIO_READY = False # 音频模块首次 import 约 2s，开机首帧显示后预热一次
QUIZ_WRONG_LT = B.rgb(255, 128, 104)   # 底栏深底上的「答错」亮红（比 BRICK 更醒目）

LAST_SHAKE = 0
ACC_BASE = None
# 摇一摇：必须是「用力 + 来回往复」的晃动才开包，随手一碰/拿放/单次甩动都不算。
# 静止噪声 3~95；拿放 800~1000；用力往复晃峰值 1500~4300。
# 规则：单次采样差值和 > SHAKE_TH 记 1 次；SHAKE_WIN 内累计满 SHAKE_NEED 次才算一次有效摇动。
SHAKE_TH = 1300
SHAKE_NEED = 4
SHAKE_WIN = 1000
SHAKE_COOL = 2000
SHAKE_CNT = 0
SHAKE_FIRST = 0
_SHAKE_LASTLOG = 0

# 摇一摇诊断日志：仅用于排查，稳定后可把 SHAKE_DEBUG 改 False
SHAKE_DEBUG = True
SHAKE_LOG_PATH = "/wp_shake.log"
_SHAKE_BUF = []
_SHAKE_LOG_LINES = 0
_BOOT_MS = time.ticks_ms()
WDT_MS = 30000      # 硬件看门狗：音频模块 import 挂死时 30s 后自动复位（下次开机熔断跳过音频）
_WDT = None
_HOME_FB = None     # 首页静态层整帧缓存（天空占位 + 顶栏 + 面板 + 底栏），动态带每帧重画
_HOME_SIG = None


def _wdt_feed():
    if _WDT is not None:
        try:
            _WDT.feed()
        except Exception:
            pass


def _file_exists(path):
    try:
        import os
        os.stat(path)
        return True
    except Exception:
        return False


def _file_remove(path):
    try:
        import os
        os.remove(path)
    except Exception:
        pass


def _shake_flush():
    global _SHAKE_BUF
    if not _SHAKE_BUF:
        return
    try:
        with open(SHAKE_LOG_PATH, "a") as f:
            f.write("\n".join(_SHAKE_BUF) + "\n")
    except Exception:
        pass
    _SHAKE_BUF = []


def _shake_push(line):
    global _SHAKE_BUF, _SHAKE_LOG_LINES
    if not SHAKE_DEBUG or _SHAKE_LOG_LINES >= 4000:
        return
    _SHAKE_LOG_LINES += 1
    _SHAKE_BUF.append(line)
    # 每条即时落盘，避免串口连接打断主循环时丢缓冲
    _shake_flush()


def _shake_log_start():
    global _SHAKE_LOG_LINES
    _SHAKE_LOG_LINES = 0
    if not SHAKE_DEBUG:
        return
    try:
        with open(SHAKE_LOG_PATH, "w") as f:
            f.write("START name=%s t=%d\n" % (__name__, time.ticks_ms()))
    except Exception:
        pass


def toast(s, ms=1600):
    """s 可以是文本表键（str）或已编码的 GB2312 bytes（bytes 里可混 ASCII 数字）。"""
    global TOAST, TOAST_UNTIL
    if not isinstance(s, bytes):
        s = X.T.get(s, s)
    TOAST = s
    TOAST_UNTIL = time.ticks_add(time.ticks_ms(), ms)


def sfx_play(name, delay=0):
    """把音效排到「下一帧画完并刷屏之后」再播：板端 playSound 同步阻塞≈音频时长，
    在刷屏前播会卡住画面/动画；排队后只有下一拍变慢一点，不会有停格感。"""
    global SFX_Q
    SFX_Q = (name, time.ticks_add(time.ticks_ms(), delay))


AUDIO_TRY = "/wp_audio.try"


def _audio_handshake():
    """与协处理器握手：protocol.uart_write(0x0f, [1]) 返回 1 表示已就绪。
    协处理器/显示初始化没走完时直接 import forTeach231128 会无限阻塞（硬件档案 9.4），
    所以必须先握手成功才允许导入。"""
    try:
        import protocol
    except Exception as e:
        _shake_push("AUDIO hs impfail %s" % str(e)[:30])
        return False
    for i in range(100):
        try:
            r = protocol.uart_write(0x0F, bytearray([1]))
        except Exception:
            r = 0
        if r == 1:
            _shake_push("AUDIO hs ok i=%d" % i)
            return True
        _wdt_feed()
        time.sleep_ms(20)
    return False


def audio_warm():
    """预热音频模块 forTeach231128（首次 import 实测 1.5~4.1s）：
    1) 先握手，握手不成功直接跳过（本次开机静音，界面照常可用）；
    2) import 前落 /wp_audio.try 标记，成功后删除：若标记已存在说明上次开机卡死在
       import 里（被看门狗复位），本次跳过音频并删标记（再下一次开机重试）；
    3) 导入完成后由 run() 重绘首页：FT 导入会重新初始化自己的 TFT/SPI，可能把屏清黑。"""
    global AUDIO_READY
    if AUDIO_READY:
        return
    AUDIO_READY = True
    _wdt_feed()
    if _file_exists(AUDIO_TRY):
        _file_remove(AUDIO_TRY)
        U.SFX_ON = False
        _shake_push("AUDIO skip died-last-boot t=%d" % time.ticks_ms())
        return
    if not _audio_handshake():
        U.SFX_ON = False
        _shake_push("AUDIO skip handshake t=%d" % time.ticks_ms())
        return
    try:
        with open(AUDIO_TRY, "w") as f:
            f.write("1")
    except Exception:
        pass
    _shake_push("AUDIO import t=%d" % time.ticks_ms())
    _wdt_feed()
    ok = False
    try:
        import forTeach231128  # noqa: F401
        ok = True
    except Exception as e:
        _shake_push("AUDIO err %s" % str(e)[:36])
    _wdt_feed()
    _file_remove(AUDIO_TRY)
    U.SFX_ON = ok
    _shake_push("AUDIO %s t=%d" % ("ok" if ok else "fail", time.ticks_ms()))


def show_quip():
    global QUIP, QUIP_UNTIL
    W.S["starPokes"] = W.S.get("starPokes", 0) + 1
    QUIP = X.QUIPS[W.S["starPokes"] % len(X.QUIPS)]
    QUIP_UNTIL = time.ticks_add(time.ticks_ms(), 2200)
    W.save()


def all_packs():
    ps = D.packs()
    return [p for p in ps if p["level"] in (0, 1)] + [p for p in ps if p["level"] == 2]


def _quiz_foot(fb, feedback):
    """答题页底栏（16px，y=111..127）：A/B 选、C 确定、D 返回；反馈期间 C 栏显示 答对/答错。"""
    U.foot(fb, "up", "down", "ok", "back")
    if feedback:
        key = "right" if feedback == U.X.T["right"] else "wrong"
        fb.fill_rect(80, 112, 40, 16, U.INK)
        U.en(fb, "C", 81, 115, U.GOLD)
        U.zh(fb, key, 87, 112, U.GOLD if key == "right" else QUIZ_WRONG_LT)


def draw_quiz(fb, q, sel, feedback, hp=False):
    """公共答题画面：18px 顶栏 + 题干 + 四选项 + 16px 底栏（111..127）。
    所有块都按「底栏上沿 111」自下而上贴边排，绝不压底栏、不越界。"""
    n = G.BATTLE["answers"] if (VIEW == V_BATTLE and G.BATTLE) else (W.S["study"]["done"] % 10 + 1)
    extra = q["hint"][:12] if q.get("hint") else "%d/10" % n
    U.top(fb, extra=None if feedback else extra)
    if hp:
        b = G.BATTLE
        U.en(fb, "E", 4, 18, U.BRICK)
        U.bar(fb, 12, 20, 64, 6, b["eh"] / float(b["emax"]), U.BRICK)
        U.en(fb, "P", 82, 18, U.GREEN_D)
        U.bar(fb, 90, 20, 64, 6, b["mh"] / float(b["mmax"]), U.GREEN)
    # 题干垫奶白底板，避免红字压白云影响辨识
    if q["type"] == "en2cn":
        w = q["word"]
        if hp:
            fb.fill_rect(4, 29, 152, 14, U.CARD)
            U.en(fb, w, 8, 30, U.BRICK)
            U.rule(fb, 4, 43, 152)
            U.opt_list(fb, q["opts"], sel, 44, 16, True)      # 44..110
        else:
            sc = 2 if len(w) * 12 <= 128 else 1
            fb.fill_rect(4, 18, 152, 24 if sc == 2 else 16, U.CARD)
            U.en(fb, w, 8, 18 if sc == 2 else 20, U.BRICK, sc)
            U.rule(fb, 4, 42 if sc == 2 else 34, 152)
            U.opt_list(fb, q["opts"], sel, 44, 16, True)      # 固定 44..110
    elif hp:
        fb.fill_rect(4, 32, 152, 16, U.CARD)
        U.zh_bytes(fb, U.zh_clip(q["mean"], 148), 6, 32, U.BRICK, None, 1, 148, 1)
        U.opt_list(fb, q["opts"], sel, 50, 14, False)         # 50..110
    else:
        fb.fill_rect(4, 18, 152, 35, U.CARD)
        U.zh_bytes(fb, q["mean"], 6, 19, U.BRICK, None, 1, 148, 2, 17)
        U.rule(fb, 4, 53, 152)
        U.opt_list(fb, q["opts"], sel, 54, 13, False)         # 54..110
    _quiz_foot(fb, feedback)


# ---- 开包卡片绘制（对齐网页版：红砖卡背 / 稀有度徽章条 / 聚光舞台 / 释义块） ----
OX, OY, OW, OH = 8, 18, 144, 92
RAR_FG = (U.CREAM, U.CREAM, U.CREAM, U.INK)
WORD_GOLD = B.rgb(122, 78, 0)
BACK_C = U.BRICK                  # 砖红 #e8442f
BACK_C2 = B.rgb(170, 42, 26)      # 斜纹深红 #aa2a1a
BACK_DASH = B.rgb(228, 156, 146)  # 虚线内框（白 50% 压砖红）
EMBLEM_LT = B.rgb(255, 244, 180)
BRAND_C = B.rgb(255, 243, 207)
SPOT_C = B.rgb(255, 252, 240)
MEAN_BG = B.rgb(255, 246, 214)
PURPLE = B.rgb(181, 90, 216)
MASTER_BG = (B.rgb(154, 160, 172), B.rgb(231, 154, 60), U.GREEN, B.rgb(177, 90, 216))


def _fill_ellipse(fb, cx, cy, rx, ry, col):
    for dy in range(-ry, ry + 1):
        span = int(rx * math.sqrt(max(0.0, 1.0 - (dy * dy) / float(ry * ry))))
        fb.fill_rect(cx - span, cy + dy, span * 2 + 1, 1, col)


def _sparkle(fb, x, y, col):
    fb.fill_rect(x - 4, y, 9, 1, col)
    fb.fill_rect(x, y - 4, 1, 9, col)


def _dashed_rect(fb, x, y, w, h, col):
    i = 0
    while i < w:
        seg = 5 if i + 5 <= w else w - i
        fb.fill_rect(x + i, y, seg, 1, col)
        fb.fill_rect(x + i, y + h - 1, seg, 1, col)
        i += 9
    i = 0
    while i < h:
        seg = 5 if i + 5 <= h else h - i
        fb.fill_rect(x, y + i, 1, seg, col)
        fb.fill_rect(x + w - 1, y + i, 1, seg, col)
        i += 9


def _crown(fb, x, y):
    """传说王冠：墨线描边 + 金填充，三尖 + 底托，约 13x10。"""
    U.polygon(fb, ((x, y + 10), (x - 1, y + 2), (x + 3, y + 6), (x + 6, y),
                   (x + 9, y + 6), (x + 13, y + 2), (x + 12, y + 10)), U.INK)
    U.polygon(fb, ((x + 1, y + 9), (x + 1, y + 4), (x + 4, y + 7), (x + 6, y + 2),
                   (x + 8, y + 7), (x + 11, y + 4), (x + 11, y + 9)), U.GOLD)


def _gem(fb, r, gx, gy, fg):
    """稀有度宝石符号：● 普通 / ◆ 稀有 / ✦ 史诗 / ★ 传说。"""
    if r == 0:
        U.circle(fb, gx, gy, 4, fg)
    elif r == 1:
        U.polygon(fb, ((gx, gy - 5), (gx + 5, gy), (gx, gy + 5), (gx - 5, gy)), fg)
    elif r == 2:
        U.polygon(fb, ((gx, gy - 6), (gx + 2, gy - 2), (gx + 6, gy), (gx + 2, gy + 2),
                       (gx, gy + 6), (gx - 2, gy + 2), (gx - 6, gy), (gx - 2, gy - 2)), fg)
    else:
        U.star(fb, gx, gy, 6, U.GOLD, U.INK, False)


def _card_back_raw(fb, x, y, w, h):
    """网页版红砖卡背：墨框 + 45° 斜纹 + 虚线内框 + 金环「?」徽章 + WORD · PACK。
    逐行画斜纹 + 4 个圆，单次约 42ms；标准尺寸走 draw_card_back 的位图缓存，这里只给
    翻卡压扁/等待页小卡等非常规尺寸即时绘制。"""
    U.round_rect(fb, x, y + 2, w, h, 7, U.INK)
    U.round_rect(fb, x, y, w, h, 7, U.INK)
    if w < 16 or h < 24:
        return
    ix, iy, iw, ih = x + 3, y + 3, w - 6, h - 6
    fb.fill_rect(ix, iy, iw, ih, BACK_C)
    for yy in range(iy, iy + ih):
        sx = ix + ((-(ix + yy)) % 16)
        while sx < ix + iw:
            sw = 8
            if sx + sw > ix + iw:
                sw = ix + iw - sx
            if sw > 0:
                fb.fill_rect(sx, yy, sw, 1, BACK_C2)
            sx += 16
    if w < 60 or h < 50:
        return
    _dashed_rect(fb, x + 7, y + 7, w - 14, h - 14, BACK_DASH)
    cx = x + w // 2
    r = int(h * 0.24)
    if r * 2 > w - 24:
        r = (w - 24) // 2
    cy = y + int(h * 0.40)
    if r < 5:
        return
    U.circle(fb, cx, cy + 3, r + 3, U.INK)
    U.circle(fb, cx, cy, r + 3, U.INK)
    U.circle(fb, cx, cy, r, U.GOLD)
    if r >= 10:
        U.circle(fb, cx - r // 4, cy - r // 4, r // 2, EMBLEM_LT)
    sc = 3 if r >= 16 else (2 if r >= 9 else 1)
    qw = 6 * sc
    qh = 12 * sc
    B.text(fb, "?", cx - qw // 2 + 1, cy - qh // 2 + 2, EMBLEM_LT, None, sc)
    B.text(fb, "?", cx - qw // 2, cy - qh // 2, U.INK, None, sc)
    if w >= 88 and h >= 56:
        br = y + h - 22
        tw = 24
        bx = cx - (tw * 2 + 8) // 2
        for dx, dy, col in ((1, 1, U.INK), (0, 0, BRAND_C)):
            U.en(fb, "WORD", bx + dx, br + dy, col)
            fb.fill_rect(bx + tw + 3 + dx, br + 5 + dy, 2, 2, col)
            U.en(fb, "PACK", bx + tw + 8 + dx, br + dy, col)


_CARD_BACK = None        # 标准尺寸卡背预渲染位图（OW × OH+2，含底部投影）
_CARD_BACK_KEY = 0x0001  # RGB565 透明色（与星星缓存同一约定）


def draw_card_back(fb, x, y, w, h, t=0):
    """标准尺寸（OW×OH）用预渲染位图 keyed blit（~8ms）：开包动画每帧都要画卡背，
    逐行斜纹现画 42ms 会把帧率压到 5fps。其它尺寸即时绘制（翻卡压扁用）。"""
    global _CARD_BACK
    if w == OW and h == OH:
        if _CARD_BACK is None:
            cf = framebuf.FrameBuffer(bytearray(OW * (OH + 2) * 2), OW, OH + 2, framebuf.RGB565)
            cf.fill(_CARD_BACK_KEY)
            _card_back_raw(cf, 0, 0, OW, OH)
            _CARD_BACK = cf
        fb.blit(_CARD_BACK, x, y, _CARD_BACK_KEY)
        return
    _card_back_raw(fb, x, y, w, h)


def draw_card_face(fb, c, now=0):
    """网页版卡面三区：徽章条（宝石/稀有度/王冠/掌握度/NEW）+ 聚光舞台（单词/星级）+ 释义块（释）。
    传说加金框脉冲与旋转光束；稀有及以上轮流闪微光。"""
    r = c["r"]
    rc = U.RAR_COL[r]
    fg = RAR_FG[r]
    rec = W.S["col"].get(c["key"], {})
    m = rec.get("m", 0)
    if m > 3:
        m = 3
    sn = rec.get("star", 1)
    if sn > 5:
        sn = 5
    if sn < 1:
        sn = 1
    U.panel(fb, OX, OY, OW, OH, U.RAR_BG[r], U.INK, 2, 7)
    if r == 3:
        gcol = (U.GOLD, B.rgb(255, 236, 150), U.GOLD_D)[(now // 260) % 3]
        U.round_rect(fb, OX + 2, OY + 2, OW - 4, OH - 4, 5, U.RAR_BG[r], gcol, 1)
        ang0 = (now // 45) * 0.12
        for i in range(12):
            a = ang0 + i * 0.5236
            fb.line(80 + int(math.cos(a) * 13), 54 + int(math.sin(a) * 13),
                    80 + int(math.cos(a) * 31), 54 + int(math.sin(a) * 31),
                    U.GOLD if i & 1 else B.rgb(255, 225, 130))
    # 徽章条：满宽，底色即稀有度
    by, bh = OY + 2, 20
    U.round_rect(fb, OX + 2, by, OW - 4, bh, 6, rc)
    fb.fill_rect(OX + 3, by + bh - 7, OW - 6, 7, rc)
    if r == 3:
        fb.fill_rect(OX + 2, by + 10, OW - 4, 10, U.GOLD_D)
        fb.fill_rect(OX + 5, by + 16, OW - 10, 4, U.GOLD_D)
    fb.fill_rect(OX + 2, by + bh - 2, OW - 4, 2, U.INK)
    _gem(fb, r, OX + 12, by + 9, fg)
    U.zh(fb, "rar" + str(r), OX + 21, by + 1, fg)
    rx = OX + OW - 4
    if r == 3:
        _crown(fb, rx - 13, by + 3)
        rx -= 15
    mx = rx - 36
    fb.fill_rect(mx, by + 1, 36, 18, U.INK)
    fb.fill_rect(mx + 1, by + 2, 34, 16, MASTER_BG[m])
    U.zh(fb, "master" + str(m), mx + 2, by + 2, U.CREAM)
    rx = mx - 2
    nx = rx - 26
    fb.fill_rect(nx, by + 3, 26, 14, U.INK)
    fb.fill_rect(nx + 1, by + 4, 24, 12, U.BRICK if c["is_new"] else U.DIM)
    U.en(fb, "NEW" if c["is_new"] else "DUP", nx + 4, by + 4, U.CREAM)
    # 聚光舞台：单词是主角
    _fill_ellipse(fb, 80, 53, 50, 13, SPOT_C)
    w = c["word"]
    sc = 2 if len(w) <= 9 else 1
    tx = (U.WIDTH - B.text_width(w, sc)) // 2
    ty = 41 if sc == 2 else 47
    wcol = U.INK if r < 3 else WORD_GOLD
    B.text(fb, w, tx, ty + 2, SPOT_C, None, sc)
    B.text(fb, w, tx, ty, wcol, None, sc)
    sx = 80 - (sn - 1) * 6
    for i in range(sn):
        U.star(fb, sx + i * 12, 66, 3, U.GOLD, U.INK, False)
    # 释义块：释 徽章（稀有度色）+ 中文折行
    fb.fill_rect(OX + 2, 72, OW - 4, 2, U.INK)
    fb.fill_rect(OX + 2, 74, OW - 4, 34, MEAN_BG)
    fb.fill_rect(11, 75, 18, 18, U.INK)
    fb.fill_rect(12, 76, 16, 16, rc)
    U.zh(fb, "shi", 12, 76, fg)
    U.zh_bytes(fb, c["mean"], 32, 75, U.INK, None, 1, 114, 2, 16)
    if r >= 1:
        ph = (now // 260) % 4
        for i, px in enumerate((OX + 22, OX + 122)):
            if (i + ph) % 3 == 0:
                _sparkle(fb, px, 66, U.CREAM if r < 3 else U.GOLD)


def draw_flip(fb, c, frac, now):
    """翻卡：前半程红砖卡背横向压扁到中线 → 后半程卡面从中间向两侧「开门」露出。"""
    if frac < 0.5:
        s = 1.0 - frac / 0.5
        w = int(OW * s)
        if w < 6:
            w = 6
        draw_card_back(fb, 80 - w // 2, OY, w, OH, now)
        if frac > 0.36:
            fb.fill_rect(78, OY + 2, 4, OH - 4, U.GOLD)
        return
    k = (frac - 0.5) / 0.5
    k = 1.0 - (1.0 - k) * (1.0 - k)
    draw_card_face(fb, c, now)
    dw = int((OW // 2) * (1.0 - k))
    if dw <= 0:
        return
    fb.fill_rect(OX + 1, OY + 1, dw, OH - 2, BACK_C)
    fb.fill_rect(OX + OW - 1 - dw, OY + 1, dw, OH - 2, BACK_C)
    fb.fill_rect(OX + dw - 1, OY + 1, 2, OH - 2, U.GOLD)
    fb.fill_rect(OX + OW - 1 - dw, OY + 1, 2, OH - 2, U.GOLD)


_BURST = None


def _burst_init():
    """爆开时飞出的碎屑表（固定伪随机，避免每帧算随机）：(角度, 速度px, 尺寸, 颜色)。"""
    cols = (U.BRICK, BACK_C2, U.GOLD, U.CREAM, U.GOLD_D)
    rnd = 20261229
    out = []
    for i in range(20):
        rnd = (rnd * 1103515245 + 12345) & 0x7FFFFFFF
        ang = i * 0.3142 + ((rnd >> 9) % 30) * 0.004
        rnd = (rnd * 1103515245 + 12345) & 0x7FFFFFFF
        sp = 56 + ((rnd >> 9) % 52)
        rnd = (rnd * 1103515245 + 12345) & 0x7FFFFFFF
        sz = 2 + ((rnd >> 9) % 3)
        out.append((ang, sp, sz, cols[i % 5]))
    return out


def _fast_ring(fb, cx, cy, r, col, th=1):
    """按行扫描画圆环（th 像素厚），半径夹在 2..62 保证不出屏。
    旧版 U.ring 沿圆周描 8r 段线（r=50 要 400 次 line ≈ 70ms），爆开帧 5 个环就耗 350ms+；
    改成每行两条 fill_rect，单环 <2ms，爆开帧从 ~450ms 降到 ~50ms。"""
    r = int(r)
    if r < 2 or r > 62:
        return
    ri = r - th
    if ri < 1:
        ri = 1
    rr = r * r
    rr2 = ri * ri
    for dy in range(-r, r + 1):
        yo = int(math.sqrt(rr - dy * dy) + 0.5)
        if dy * dy <= rr2:
            yi = int(math.sqrt(rr2 - dy * dy) + 0.5)
        else:
            yi = -1
        w = yo - yi
        if w <= 0:
            continue
        y = cy + dy
        fb.fill_rect(cx - yo, y, w, 1, col)
        fb.fill_rect(cx + yi + 1, y, w, 1, col)


def draw_pack_anim(fb, t):
    """开包爆开动画（0~PACK_MS=1400ms，约 50ms 一帧，约 18~20 帧看得清）：
    0~23% 蓄力：卡背轻抖，金环从卡心向外推；
    23%~62.5% 白热化：抖动加剧，白热核心从卡心涨大，裂纹沿卡面放射，旋转光箭穿出卡面；
    62.5%~100% 爆开：金白冲击波双环 + 16 道光箭 + 白热核涨缩 + 砖红碎屑 + 八颗星火外扩。
    三段阈值按 640ms 旧时间轴等比换算（150/640、400/640），观感节奏不变只是整体放慢。
    全程任何一帧都不会铺满整屏：收尾定格为环 + 箭 + 碎屑，绝不白屏。"""
    global _BURST
    cx, cy = 80, 64
    if t < 0:
        t = 0
    elif t >= PACK_MS:
        t = PACK_MS - 1
    p1 = PACK_MS * 150 // 640
    p2 = PACK_MS * 400 // 640
    if t < p1:
        k = t / float(p1)
        r = 6 + k * 39
        _fast_ring(fb, cx, cy, r, U.CREAM if r < 30 else U.GOLD)
        _fast_ring(fb, cx, cy, r - 5, U.GOLD_D)
        amp = 1 + int(k * 3)
        dx = ((t // 60) % 3 - 1) * amp
        dy = ((t // 84) % 3 - 1) * amp
        draw_card_back(fb, OX + dx, OY + dy, OW, OH, t)
        return
    if t < p2:
        k = (t - p1) / float(p2 - p1)
        dx = ((t // 46) % 3 - 1) * (2 + int(k * 3))
        dy = ((t // 62) % 3 - 1) * (2 + int(k * 2))
        draw_card_back(fb, OX + dx, OY + dy, OW, OH, t)
        # 卡面裂纹：从卡心向外的折线，随白热化越裂越多
        ncr = 2 + int(k * 5)
        for i in range(ncr):
            ang = i * 0.8976 + 0.37
            px = cx
            py = cy
            rr = 0
            for j in range(3):
                rr += 9 + (i * 3 + j) % 5
                a2 = ang + (((i + j) % 3) - 1) * 0.10
                nx = int(cx + math.cos(a2) * rr)
                ny = int(cy + math.sin(a2) * rr * 0.74)
                fb.line(px, py, nx, ny, U.CREAM)
                px, py = nx, ny
        # 旋转光箭（从卡心射出，越到后面越长）
        ang0 = (t - p1) * 0.007
        r_out = 18 + k * 36
        for i in range(12):
            a = ang0 + i * 0.5236
            fb.line(int(cx + math.cos(a) * 6), int(cy + math.sin(a) * 6),
                    int(cx + math.cos(a) * r_out), int(cy + math.sin(a) * r_out),
                    U.CREAM if i & 1 else U.GOLD)
        # 中心白热核：金边 + 白心，半径 3 → 30
        rc = int(3 + k * 27)
        U.circle(fb, cx, cy, rc, U.GOLD)
        U.circle(fb, cx, cy, int(rc * 0.7), U.CREAM)
        return
    # ---- 爆开 p2~PACK_MS ----
    if _BURST is None:
        _BURST = _burst_init()
    k = (t - p2) / float(PACK_MS - p2)
    if k > 1.0:
        k = 1.0
    # 1) 16 道光箭：从卡心射出，边转边长（最长 62px 夹在屏内）
    ln = 20 + 42 * k
    ang0 = k * 1.1
    for i in range(16):
        a = ang0 + i * 0.3927
        ca = math.cos(a)
        sa = math.sin(a)
        fb.line(int(cx + ca * 3), int(cy + sa * 3),
                int(cx + ca * ln), int(cy + sa * ln),
                U.CREAM if i % 4 == 0 else (U.GOLD if i & 1 else U.GOLD_D))
    # 2) 冲击波双环：白热前环（外 1px 奶油白 + 里 2px 金）+ 滞后暗金后环（2px）
    rf = 12 + 50 * k
    _fast_ring(fb, cx, cy, rf, U.GOLD, 3)
    _fast_ring(fb, cx, cy, rf, U.CREAM, 1)
    kb = (k - 0.2) / 0.8
    if kb > 0:
        rb = 8 + 52 * kb
        _fast_ring(fb, cx, cy, rb, U.GOLD_D, 2)
    # 3) 白热核：12 → 33 急涨，随后收缩成余烬（绝不到整屏）
    if k < 0.45:
        rc = int(12 + 48 * k)
        U.circle(fb, cx, cy, rc, U.GOLD)
        U.circle(fb, cx, cy, int(rc * 0.66), U.CREAM)
        if k > 0.12:
            U.circle(fb, cx, cy, int(rc * 0.22), U.GOLD)
    else:
        rc = int(33 - (k - 0.45) * 52)
        if rc > 0:
            U.circle(fb, cx, cy, rc, U.CREAM)
    # 4) 砖红碎屑：随爆炸外飞、边飞边缩，出屏即跳过
    for a, sp, sz, col in _BURST:
        d = 8 + sp * k
        x = int(cx + math.cos(a) * d)
        y = int(cy + math.sin(a) * d * 0.8)
        s = sz - int(k * 1.2)
        if s < 2:
            s = 2
        if x < 1 or y < 1 or x + s + 2 > 159 or y + s > 126:
            continue
        fb.fill_rect(x, y, s + 2, s, col)
    # 5) 八颗星火绕圈外扩
    for i in range(8):
        a = k * 1.5 + i * 0.7854
        sx = int(cx + math.cos(a) * (26 + 34 * k))
        sy = int(cy + math.sin(a) * (26 + 34 * k))
        if 5 <= sx <= 154 and 5 <= sy <= 122:
            _sparkle(fb, sx, sy, U.CREAM if i & 1 else U.GOLD)


def draw_wait_page(fb, now):
    """摇一摇等待页：红砖卡背 + 下方「摇一摇开包」提示条。画面保持静止，
    主循环不持续重绘，摇一摇才能按 ~40ms 节拍高频采样。"""
    draw_card_back(fb, 20, 19, 120, 72, now)
    U.panel(fb, 26, 93, 108, 18, U.CARD, U.INK, 1, 6)
    U.zh_c(fb, "shake", 94, U.BRICK)


def draw_anno(fb, now):
    """稀有度播报：传说「夯爆了！」金底，史诗「史诗到手」紫底，弹入停留后上滑收起。"""
    rem = time.ticks_diff(OPEN_ANNO_UNTIL, now)
    if rem <= 0 or not OPEN_ANNO:
        return
    txt = OPEN_ANNO
    tw = U._zh.width(txt)
    w = tw + 36
    x = (160 - w) // 2
    y = 48
    if rem > ANNO_MS - 120:
        y = 48 + (ANNO_MS - rem) // 20
    elif rem < 150:
        y = 48 - (150 - rem) // 15
    bg = U.GOLD if OPEN_ANNO_R == 3 else PURPLE
    fg = U.INK if OPEN_ANNO_R == 3 else U.CREAM
    fb.fill_rect(x + 2, y + 2, w, 24, U.INK)
    fb.fill_rect(x, y, w, 24, U.INK)
    fb.fill_rect(x + 2, y + 2, w - 4, 20, bg)
    _sparkle(fb, x + 11, y + 12, fg)
    _sparkle(fb, x + w - 12, y + 12, fg)
    U.zh_bytes(fb, txt, x + (w - tw) // 2, y + 4, fg, None, 1, tw, 1)


_CONF = None


def _confetti_init():
    cols = (U.GOLD, U.CREAM, U.SKY, U.GREEN, B.rgb(255, 120, 180), U.BRICK)
    rnd = 20261229
    out = []
    for i in range(26):
        rnd = (rnd * 1103515245 + 12345) & 0x7FFFFFFF
        x0 = (rnd >> 9) % 152 + 3
        rnd = (rnd * 1103515245 + 12345) & 0x7FFFFFFF
        sp = 70 + ((rnd >> 9) % 90)
        rnd = (rnd * 1103515245 + 12345) & 0x7FFFFFFF
        ph = (rnd >> 9) % 170
        out.append((x0, sp, ph, cols[i % 6]))
    return out


def draw_confetti(fb, now):
    """传说彩带：26 片带墨边的小纸片从顶部落下（网页版 confetti 的移植）。"""
    global _CONF
    if _CONF is None:
        _CONF = _confetti_init()
    t = time.ticks_diff(now, OPEN_CONF_T0)
    for x0, sp, ph, col in _CONF:
        y = (ph + t * sp // 100) % 150 - 14
        x = x0 + ((y // 12 + ph) % 3 - 1) * 2
        if y <= -6 or y >= 128 or x < 0 or x > 155:
            continue                       # 屏外纸片直接跳过，不依赖底层裁剪
        fb.fill_rect(x, y, 5, 6, U.INK)
        fb.fill_rect(x + 1, y + 1, 3, 4, col)


def _home_sig():
    """首页静态层签名：菜单项/金币/券/等级/校时/已掌握数/签到状态任一变化就重建缓存。"""
    S = W.S
    mi = MENU_IDX % len(U.MENU)
    col = S["col"]
    mastered = sum(1 for c in col.values() if c.get("m", 0) >= 2)
    can_sign = bool(W.today_str() and S.get("lastSign") != W.today_str())
    tail = G.sign_gain_preview() if can_sign else (60 - S.get("pity", 0))
    return (mi, S.get("coins", 0), S.get("tickets", 0), S.get("level", 1),
            W.time_ok(), mastered, len(col), can_sign, tail)


_MENU_LABELS = ("packs", "study", "codex", "battle", "system")


def _home_row(sig):
    """只重画首页菜单行（> 后面的选中项文字）：上下切菜单不必整页重建缓存（~44ms → 几 ms）。"""
    cf = _HOME_FB
    cf.fill_rect(26, 74, 76, 16, U.CARD)
    U.zh(cf, _MENU_LABELS[sig[0]], 26, 74, U.BRICK)


def _home_cache_build(sig):
    """把首页静态层（天空占位 + 顶栏 + 菜单面板 + 签到/pity + 底栏）画进整帧缓存。"""
    global _HOME_FB, _HOME_SIG
    WIDTH, HEIGHT = U.WIDTH, U.HEIGHT
    if _HOME_FB is None:
        _HOME_FB = framebuf.FrameBuffer(bytearray(WIDTH * HEIGHT * 2),
                                        WIDTH, HEIGHT, framebuf.RGB565)
    cf = _HOME_FB
    U.bg_scene(cf)
    U.top(cf)
    U.panel(cf, U.CARD_X, 72, U.CARD_W, 38, U.CARD, U.INK, 2, 6)
    U.en(cf, ">", 14, 76, U.BRICK)
    U.zh(cf, _MENU_LABELS[sig[0]], 26, 74, U.BRICK)
    U.en_right(cf, "C:%d/%d" % (sig[5], sig[6]), 144, 77, U.INK)
    U.rule(cf, 14, 91, 132)
    if sig[7]:
        U.zh(cf, "sign", 16, 92, U.GREEN_D)
        U.en_right(cf, "+%d" % sig[8], 144, 95, U.GREEN_D)
    else:
        U.zh(cf, "pity", 16, 92, U.DIM)
        U.en_right(cf, "%d" % sig[8], 144, 95, U.DIM)
    U.foot(cf, "up", "down", "ok", "sign" if sig[7] else "poke")
    _HOME_SIG = sig


def _draw_home(fb):
    """首页动画快路径：整帧缓存 blit（~7ms）+ 只重画 y18..71 动态带（太阳/飘云/三行字/晃动星星）。
    比每帧整页重画（~74ms）快一半，且星星与白云每帧都在动。"""
    global _HOME_FB, _HOME_SIG
    sig = _home_sig()
    if _HOME_FB is None or _HOME_SIG is None:
        _home_cache_build(sig)
    elif sig != _HOME_SIG:
        if sig[0] != _HOME_SIG[0] and sig[1:] == _HOME_SIG[1:]:
            # 只有上下切菜单变了：局部重画菜单行，不重建整帧缓存（避免切换卡半拍）
            _HOME_SIG = sig
            _home_row(sig)
        else:
            _home_cache_build(sig)
    fb.blit(_HOME_FB, 0, 0)
    t = time.ticks_ms()
    fb.fill_rect(0, 18, U.WIDTH, 54, U.SKY)
    U.sky_items(fb, t)
    U.zh(fb, "title", 60, 20, U.INK)
    U.zh(fb, "poke_tip", 60, 38, U.BRICK)
    U.zh(fb, "shake_home", 60, 54, U.GREEN_D)
    s1 = math.sin(t * 0.0070)      # 横向摇摆
    s2 = math.sin(t * 0.0135)      # 纵向轻跳（快一倍，形成"晃"的节奏）
    U.star(fb, 30 + int(2.5 * s1), 37 + int(2.2 * s2),
           16 if s2 > 0.72 else 15, U.GOLD, U.INK, True)


def draw(fb):
    if VIEW != V_HOME:
        U.bg_scene(fb)
    if VIEW == V_HOME:
        _draw_home(fb)

    elif VIEW == V_PACKS:
        U.top(fb, "packs")
        ps = all_packs()
        p = ps[PACK_IDX % len(ps)]
        U.panel(fb, U.CARD_X, 22, U.CARD_W, 86, U.CARD, U.INK, 2, 8)
        U.round_rect(fb, 16, 30, 36, 36, 6, U.INK)
        U.round_rect(fb, 18, 32, 32, 32, 5, p["rgb"])
        U._zh.draw(fb, p["icon_b"], 26, 40, U.CREAM, None, 1)
        U.zh_bytes(fb, p["name_b"], 62, 30, U.INK, None, 1, 84, 2)
        U.rule(fb, 16, 70, 128)
        U.en(fb, "%d w  x%.2f" % (p["count"], p["diff"]), 16, 74, U.BRICK)
        U.rule(fb, 16, 88, 128)
        U.zh(fb, "draw", 16, 91, U.INK)
        U.en(fb, str(G.ECON["draw"]), 52, 94, U.GOLD)
        U.en_right(fb, "%d/%d" % (PACK_IDX % len(ps) + 1, len(ps)), 144, 94, U.DIM)
        U.foot(fb, "up", "down", "draw", "back")

    elif VIEW == V_OPEN:
        if OPEN_SHAKE:
            U.top(fb, "packs")
            draw_wait_page(fb, time.ticks_ms())
            U.foot(fb, "-", "-", "draw", "back")
        elif OPEN_ANIM == 1:
            U.top(fb, "packs")
            draw_pack_anim(fb, time.ticks_diff(time.ticks_ms(), OPEN_T0))
            U.foot(fb, "-", "-", "-", "-")
        elif OPEN_CARDS:
            now = time.ticks_ms()
            U.top(fb, "packs", extra="%d/%d" % (OPEN_POS + 1, len(OPEN_CARDS)))
            c = OPEN_CARDS[OPEN_POS]
            if OPEN_ANIM == 2:
                frac = time.ticks_diff(now, OPEN_T0) / float(OPEN_FLIP_MS)
                if frac > 1.0:
                    frac = 1.0
                draw_flip(fb, c, frac, now)
            elif OPEN_FLIPPED[OPEN_POS]:
                draw_card_face(fb, c, now)
            else:
                dy = 0
                if OPEN_POS == 0 and OPEN_DEAL_T0:
                    e = time.ticks_diff(now, OPEN_DEAL_T0)
                    if 0 <= e < DEAL_MS:
                        k = 1.0 - e / float(DEAL_MS)
                        dy = int(16 * k * k)
                draw_card_back(fb, OX, OY + dy, OW, OH, now)
            if c["r"] == 3 and OPEN_CONF_T0 and OPEN_FLIPPED[OPEN_POS]:
                if time.ticks_diff(now, OPEN_CONF_T0) < CONF_MS:
                    draw_confetti(fb, now)
            if OPEN_ANNO and time.ticks_diff(OPEN_ANNO_UNTIL, now) > 0:
                draw_anno(fb, now)
            if OPEN_ANIM:
                U.foot(fb, "-", "-", "-", "-")
            else:
                if all(OPEN_FLIPPED):
                    cl = "open_again"
                elif OPEN_FLIPPED[OPEN_POS]:
                    cl = "flip_all"
                else:
                    cl = "flip"
                U.foot(fb, "up", "down", cl, "take")
        else:
            U.top(fb, "packs")
            U.panel(fb, 12, 30, 136, 66, U.CARD, U.INK, 2, 8)
            U.zh_c(fb, "error", 52, U.BRICK)
            U.foot(fb, "-", "-", "-", "back")

    elif VIEW == V_STUDY:
        if QUIZ_Q is None:
            U.top(fb, "study")
            U.panel(fb, U.CARD_X, 30, U.CARD_W, 66, U.CARD, U.INK, 2, 8)
            U.zh_c(fb, "study_done", 42, U.BRICK)
            U.zh_c(fb, "deck_short", 68, U.DIM)
            U.foot(fb, "-", "-", "-", "back")
        else:
            draw_quiz(fb, QUIZ_Q, QUIZ_SEL, QUIZ_FB)

    elif VIEW == V_CODEX:
        U.top(fb, "codex")
        if not CODEX_KEYS:
            U.panel(fb, U.CARD_X, 30, U.CARD_W, 66, U.CARD, U.INK, 2, 8)
            U.zh_c(fb, "codex", 42, U.BRICK)
            U.zh_c(fb, "deck_short", 68, U.DIM)
            U.foot(fb, "-", "-", "-", "back")
        else:
            key = CODEX_KEYS[CODEX_POS % len(CODEX_KEYS)]
            got = D.find(key)
            c = W.S["col"].get(key, {})
            U.panel(fb, U.CARD_X, 22, U.CARD_W, 86, U.CARD, U.INK, 2, 8)
            U.en(fb, key, 16, 26, U.BRICK)
            if got:
                U.zh_right(fb, "master" + str(c.get("m", 0)), 144, 24,
                           U.GREEN_D if c.get("m", 0) >= 2 else U.DIM)
                U.rule(fb, 16, 44, 128)
                U.zh_bytes(fb, got[2][1], 16, 48, U.INK, None, 1, 128, 2)
            U.rule(fb, 16, 84, 128)
            U.en(fb, "star %d  frag %d" % (c.get("star", 1), c.get("frag", 0)), 16, 90, U.DIM)
            U.en_right(fb, "%d/%d" % (CODEX_POS % len(CODEX_KEYS) + 1, len(CODEX_KEYS)), 144, 90, U.DIM)
            U.foot(fb, "up", "down", "upgrade", "back")

    elif VIEW == V_BATTLE:
        if BATTLE_MODE == 0:
            U.top(fb, "battle")
            s = G.STAGES[STAGE_IDX]
            U.panel(fb, U.CARD_X, 22, U.CARD_W, 86, U.CARD, U.INK, 2, 8)
            U.en(fb, "STAGE", 16, 28, U.DIM)
            U.en(fb, "%d/10" % (STAGE_IDX + 1), 68, 24, U.BRICK, 2)
            U.rule(fb, 16, 52, 128)
            U.en(fb, "HP %d" % s[0], 16, 58, U.INK)
            U.en(fb, "ATK %d" % s[1], 88, 58, U.INK)
            U.en(fb, "RWD %d" % s[2], 16, 74, U.GREEN_D)
            U.en(fb, "%dT" % s[3], 88, 74, U.GREEN_D)
            U.rule(fb, 16, 88, 128)
            U.bar(fb, 16, 92, 92, 6, (STAGE_IDX + 1) / 10.0, U.GOLD)
            if STAGE_IDX > W.S.get("stage", 0):
                U.en(fb, "LOCK", 118, 92, U.BRICK)
            U.foot(fb, "up", "down", "ok", "back")
        elif BATTLE_MODE == 1 and G.BATTLE:
            if QUIZ_Q:
                draw_quiz(fb, QUIZ_Q, QUIZ_SEL, QUIZ_FB, True)
        else:
            U.top(fb, "battle")
            U.panel(fb, U.CARD_X, 30, U.CARD_W, 66, U.CARD, U.INK, 2, 8)
            won = bool(BATTLE_RES and BATTLE_RES.get("coin") is not None)
            U.zh_c(fb, "win" if won else "lose", 42, U.GREEN_D if won else U.BRICK)
            if BATTLE_RES:
                s = "+%s coins" % U.fmt_num(BATTLE_RES.get("coin", 0))
                U.en(fb, s, max(4, (U.WIDTH - U.B.text_width(s)) // 2), 66, U.INK)
                if BATTLE_RES.get("ticket"):
                    t = "+%d T" % BATTLE_RES["ticket"]
                    U.en(fb, t, (U.WIDTH - U.B.text_width(t)) // 2, 80, U.GREEN_D)
            U.foot(fb, "-", "-", "again", "back")

    elif VIEW == V_SYS:
        U.top(fb, "system")
        labels = ("timeok", "ap", "sound", "help")
        U.panel(fb, U.CARD_X, 22, U.CARD_W, 86, U.CARD, U.INK, 2, 8)
        for i, lab in enumerate(labels):
            y = 27 + i * 20
            on = (i == SYS_IDX)
            if on:
                fb.fill_rect(14, y - 1, 132, 18, U.GOLD)
                fb.fill_rect(14, y - 1, 3, 18, U.BRICK)
            U.zh(fb, lab, 24, y, U.INK if on else U.DIM)
        U.foot(fb, "up", "down", "ok", "back")

    # 浮层：彩蛋卡片 / 提示条（占用底栏，不拦腰切内容区）
    if QUIP and time.ticks_diff(QUIP_UNTIL, time.ticks_ms()) > 0:
        U.panel(fb, 6, 72, 148, 38, U.CARD, U.INK, 2, 6)
        U.zh_bytes(fb, QUIP, 12, 76, U.BRICK, None, 1, 136, 2)
    if TOAST and time.ticks_diff(TOAST_UNTIL, time.ticks_ms()) > 0:
        y = U.HEIGHT - U.FOOT_H - 2
        fb.fill_rect(0, y, U.WIDTH, U.FOOT_H + 2, U.INK)
        fb.fill_rect(0, y, U.WIDTH, 1, U.GOLD_D)
        if isinstance(TOAST, bytes):
            U.zh_bytes(fb, U.zh_clip(TOAST, 152), 4, y + 1, U.GOLD, None, 1, 152, 1)
        else:
            U.en(fb, str(TOAST), 4, y + 4, U.GOLD)


def start_study():
    global QUIZ_Q, QUIZ_SEL, QUIZ_FB
    ps = all_packs()
    pid = ps[PACK_IDX % len(ps)]["id"]
    keys = G.pick_study(pid)
    QUIZ_Q = None
    QUIZ_SEL = 0
    QUIZ_FB = ""
    # 候选词逐个试：个别坏记录可能让 make_question 返回 None，不能停在没题目的空页
    for k in keys:
        q = G.make_question(k, pos=W.S["study"]["done"])
        if q:
            QUIZ_Q = q
            break


def submit_answer():
    global QUIZ_Q, QUIZ_SEL, QUIZ_FB, QUIZ_UNTIL, BATTLE_MODE, BATTLE_RES
    if QUIZ_Q is None:
        return
    if VIEW == V_STUDY:
        ok = QUIZ_Q["opts"][QUIZ_SEL] == QUIZ_Q["correct"]
        G.answer_study(QUIZ_Q, ok)
        QUIZ_FB = X.T["right"] if ok else X.T["wrong"]
        QUIZ_UNTIL = time.ticks_add(time.ticks_ms(), 900)
        sfx_play("right" if ok else "wrong")
    elif VIEW == V_BATTLE:
        ok = QUIZ_Q["opts"][QUIZ_SEL] == QUIZ_Q["correct"]
        res = G.answer_battle(ok)
        QUIZ_FB = X.T["right"] if ok else X.T["wrong"]
        QUIZ_UNTIL = time.ticks_add(time.ticks_ms(), 700)
        if res and res["over"]:
            BATTLE_RES = res
            BATTLE_MODE = 2
            QUIZ_Q = None
            QUIZ_FB = ""
            sfx_play("win" if res.get("coin") is not None else "lose")
        else:
            sfx_play("right" if ok else "wrong")


def on_key(k):
    global VIEW, MENU_IDX, PACK_IDX, OPEN_CARDS, OPEN_POS, OPEN_SHAKE
    global OPEN_ANIM, OPEN_T0, OPEN_FLIPPED, OPEN_QUEUE, OPEN_FLIP_MS, OPEN_ANNO
    global OPEN_DEAL_T0, OPEN_ANNO_R, OPEN_ANNO_UNTIL, OPEN_CONF_T0
    global CODEX_KEYS, CODEX_POS, QUIZ_Q, QUIZ_SEL, QUIZ_FB, STAGE_IDX
    global BATTLE_MODE, SYS_IDX, ACC_BASE, LAST_SHAKE, TOAST, QUIP
    global SHAKE_CNT, SHAKE_FIRST
    if TOAST and k in ("A", "B", "C", "D"):
        TOAST = ""
    if QUIP and k in ("A", "B", "C", "D"):
        QUIP = ""

    # 答题反馈期间忽略 A/B/C
    if QUIZ_FB and QUIZ_Q is not None and k in ("A", "B", "C"):
        if time.ticks_diff(QUIZ_UNTIL, time.ticks_ms()) > 0:
            return
        QUIZ_FB = ""
        if VIEW == V_STUDY:
            start_study()
        elif VIEW == V_BATTLE and BATTLE_MODE == 1 and G.BATTLE:
            q = G.next_battle_q()
            if q:
                QUIZ_Q = q
                QUIZ_SEL = 0
            else:
                BATTLE_MODE = 0
                QUIZ_Q = None
                toast("deck_short")
        return

    if VIEW == V_HOME:
        if k == "A":
            MENU_IDX = (MENU_IDX - 1) % len(U.MENU)
        elif k == "B":
            MENU_IDX = (MENU_IDX + 1) % len(U.MENU)
        elif k == "C":
            m = U.MENU[MENU_IDX % len(U.MENU)]
            if m == "packs":
                VIEW = V_PACKS
            elif m == "study":
                VIEW = V_STUDY
                start_study()
            elif m == "codex":
                VIEW = V_CODEX
                CODEX_KEYS = list(W.S["col"].keys())
                CODEX_POS = 0
            elif m == "battle":
                VIEW = V_BATTLE
                BATTLE_MODE = 0
            elif m == "system":
                VIEW = V_SYS
        elif k == "D":
            today = W.today_str()
            if today and W.S.get("lastSign") != today:
                gain = G.sign_daily()
                if gain:
                    toast(X.T["sign_gain"] + (" +%d" % gain).encode(), 1800)
                else:
                    toast("sign_done")
            else:
                show_quip()
        return

    if VIEW == V_PACKS:
        ps = all_packs()
        if k == "A":
            PACK_IDX = (PACK_IDX - 1) % len(ps)
        elif k == "B":
            PACK_IDX = (PACK_IDX + 1) % len(ps)
        elif k == "C":
            OPEN_SHAKE = True
            OPEN_CARDS = None
            OPEN_FLIPPED = []
            OPEN_QUEUE = []
            OPEN_ANIM = 0
            OPEN_DEAL_T0 = 0
            OPEN_ANNO = None
            OPEN_CONF_T0 = 0
            ACC_BASE = None
            LAST_SHAKE = 0
            SHAKE_CNT = 0
            SHAKE_FIRST = 0
            VIEW = V_OPEN
        elif k == "D":
            VIEW = V_HOME
        return

    if VIEW == V_OPEN:
        if OPEN_ANIM:
            return              # 开包/翻卡动画期间锁键，避免误触
        if OPEN_SHAKE:
            if k == "C":
                start_open()
            elif k == "D":
                VIEW = V_PACKS
        elif OPEN_CARDS:
            n = len(OPEN_CARDS)
            if k == "A":
                OPEN_POS = (OPEN_POS - 1) % n
            elif k == "B":
                OPEN_POS = (OPEN_POS + 1) % n
            elif k == "C":
                if not OPEN_FLIPPED[OPEN_POS]:
                    begin_flip(OPEN_POS, FLIP_MS)           # 翻卡
                elif not all(OPEN_FLIPPED):
                    OPEN_QUEUE = [i for i in range(n) if not OPEN_FLIPPED[i]]   # 全部翻开
                    first = OPEN_QUEUE.pop(0)
                    begin_flip(first, CASC_MS)
                else:
                    start_open()                            # 再开一包
            elif k == "D":
                OPEN_CARDS = None                           # 收下
                VIEW = V_PACKS
        else:
            if k == "C":
                start_open()
            elif k == "D":
                VIEW = V_PACKS
        return

    if VIEW == V_STUDY:
        if QUIZ_Q is None:
            if k == "D":
                VIEW = V_HOME
            return
        if k == "A":
            QUIZ_SEL = (QUIZ_SEL - 1) % min(4, len(QUIZ_Q["opts"]))
        elif k == "B":
            QUIZ_SEL = (QUIZ_SEL + 1) % min(4, len(QUIZ_Q["opts"]))
        elif k == "C":
            submit_answer()
        elif k == "D":
            QUIZ_Q = None
            VIEW = V_HOME
        return

    if VIEW == V_CODEX:
        if CODEX_KEYS:
            if k == "A":
                CODEX_POS = (CODEX_POS - 1) % len(CODEX_KEYS)
            elif k == "B":
                CODEX_POS = (CODEX_POS + 1) % len(CODEX_KEYS)
            elif k == "C":
                key = CODEX_KEYS[CODEX_POS % len(CODEX_KEYS)]
                if G.upgrade(key):
                    toast("toast_up")
                else:
                    toast("toast_frag")
            elif k == "D":
                VIEW = V_HOME
        else:
            VIEW = V_HOME
        return

    if VIEW == V_BATTLE:
        if BATTLE_MODE == 0:
            if k == "A":
                STAGE_IDX = (STAGE_IDX - 1) % len(G.STAGES)
            elif k == "B":
                STAGE_IDX = (STAGE_IDX + 1) % len(G.STAGES)
            elif k == "C":
                if STAGE_IDX > W.S.get("stage", 0):
                    toast("stage_lock")
                elif G.start_battle(STAGE_IDX):
                    q = G.next_battle_q()
                    if q:
                        BATTLE_MODE = 1
                        QUIZ_Q = q
                        QUIZ_SEL = 0
                        QUIZ_FB = ""
                    else:
                        BATTLE_MODE = 0
                        QUIZ_Q = None
                        toast("deck_short")
                else:
                    toast("deck_short")
            elif k == "D":
                VIEW = V_HOME
        elif BATTLE_MODE == 1:
            if k == "A":
                QUIZ_SEL = (QUIZ_SEL - 1) % 4
            elif k == "B":
                QUIZ_SEL = (QUIZ_SEL + 1) % 4
            elif k == "C":
                submit_answer()
            elif k == "D":
                BATTLE_MODE = 0
                QUIZ_Q = None
        else:
            if k == "C":
                if G.start_battle(STAGE_IDX):
                    q = G.next_battle_q()
                    if q:
                        BATTLE_MODE = 1
                        QUIZ_Q = q
                        QUIZ_SEL = 0
                        QUIZ_FB = ""
                    else:
                        BATTLE_MODE = 0
                        QUIZ_Q = None
                        toast("deck_short")
            elif k == "D":
                BATTLE_MODE = 0
        return

    if VIEW == V_SYS:
        if k == "A":
            SYS_IDX = (SYS_IDX - 1) % 4
        elif k == "B":
            SYS_IDX = (SYS_IDX + 1) % 4
        elif k == "C":
            if SYS_IDX == 0:
                try:
                    _wdt_feed()
                    wlan = B.wifi_connect(10)
                    _wdt_feed()
                    ok = wlan and B.ntp_sync()
                    toast("timeok" if ok else "notime")
                except Exception:
                    toast("notime")
            elif SYS_IDX == 1:
                toast("not_open")
            elif SYS_IDX == 2:
                toast("not_open")
            elif SYS_IDX == 3:
                toast("tips")
        elif k == "D":
            VIEW = V_HOME
        return


def start_open():
    """开始开包：先确认金币/券够，再进红卡爆开动画；开包结果在动画结束时才结算。"""
    global OPEN_ANIM, OPEN_T0, OPEN_SHAKE, OPEN_CARDS, OPEN_FLIPPED, OPEN_QUEUE
    global OPEN_DEAL_T0, OPEN_ANNO, OPEN_CONF_T0
    if W.S.get("coins", 0) < G.ECON["draw"] and W.S.get("tickets", 0) <= 0:
        toast("toast_coin")
        sfx_play("wrong")
        return
    OPEN_SHAKE = False
    OPEN_CARDS = None
    OPEN_FLIPPED = []
    OPEN_QUEUE = []
    OPEN_DEAL_T0 = 0
    OPEN_ANNO = None
    OPEN_CONF_T0 = 0
    _shake_push("OPEN t=%d" % (time.ticks_ms() - _BOOT_MS))
    U.sfx("open")               # 同步播完（≈0.26s）再起动画计时：动画期间不再有任何阻塞音效
    OPEN_ANIM = 1
    OPEN_T0 = time.ticks_ms()


def begin_flip(idx, ms):
    """开始翻第 idx 张卡：先压扁红砖卡背，再从中间开门露出卡面。单翻带翻卡声，连翻不重复响。"""
    global OPEN_POS, OPEN_ANIM, OPEN_T0, OPEN_FLIP_MS, OPEN_ANNO
    OPEN_POS = idx
    OPEN_ANIM = 2
    OPEN_T0 = time.ticks_ms()
    OPEN_FLIP_MS = ms
    OPEN_ANNO = None


def open_anim_step(now):
    """开包/翻卡动画状态机。返回是否发生状态变化（需重绘）。"""
    global OPEN_CARDS, OPEN_POS, OPEN_ANIM, OPEN_T0, OPEN_SHAKE, OPEN_FLIPPED
    global OPEN_QUEUE, OPEN_DEAL_T0, OPEN_ANNO, OPEN_ANNO_R, OPEN_ANNO_UNTIL
    global OPEN_CONF_T0, OPEN_FLIP_MS
    if VIEW != V_OPEN or not OPEN_ANIM:
        return False
    el = time.ticks_diff(now, OPEN_T0)
    if OPEN_ANIM == 1:
        if el < PACK_MS:
            return False
        ps = all_packs()
        _shake_push("OPENCL t=%d" % (time.ticks_ms() - _BOOT_MS))
        cards = G.open_pack(ps[PACK_IDX % len(ps)]["id"], 1)
        _shake_push("OPENED t=%d" % (time.ticks_ms() - _BOOT_MS))
        if cards:
            OPEN_CARDS = cards
            OPEN_POS = 0
            OPEN_FLIPPED = [False] * len(cards)
            OPEN_ANIM = 0
            OPEN_DEAL_T0 = now
            OPEN_QUEUE = []
            OPEN_ANNO = None
            OPEN_CONF_T0 = 0
        else:
            OPEN_ANIM = 0
            OPEN_SHAKE = True
            OPEN_CARDS = None
            toast("toast_coin")
            sfx_play("wrong")
        return True
    # OPEN_ANIM == 2：翻卡中
    if el < OPEN_FLIP_MS:
        return False
    OPEN_FLIPPED[OPEN_POS] = True
    c = OPEN_CARDS[OPEN_POS]
    if c["r"] == 3:
        OPEN_ANNO = X.T["heng"]
        OPEN_ANNO_R = 3
        OPEN_ANNO_UNTIL = time.ticks_add(now, ANNO_MS)
        OPEN_CONF_T0 = now
        sfx_play("legend")
    elif c["r"] == 2:
        OPEN_ANNO = X.T["epic_hit"]
        OPEN_ANNO_R = 2
        OPEN_ANNO_UNTIL = time.ticks_add(now, ANNO_MS)
        sfx_play("epic")
    else:
        OPEN_ANNO = None
    if OPEN_QUEUE:
        OPEN_POS = OPEN_QUEUE.pop(0)
        OPEN_ANIM = 2
        OPEN_T0 = now
        OPEN_FLIP_MS = CASC_MS
    else:
        OPEN_ANIM = 0
    return True


def shake_sample(view, shake_mode):
    """摇一摇检测（必须用力 + 来回往复才算一次有效摇动）：
    单次采样三轴差值和 > SHAKE_TH 记 1 次；SHAKE_WIN 内累计满 SHAKE_NEED 次才算有效；
    命中后冷却 SHAKE_COOL。随手一碰/拿放/单次甩动最多 1~2 次，不会触发。"""
    global ACC_BASE, LAST_SHAKE, SHAKE_CNT, SHAKE_FIRST, _SHAKE_LASTLOG
    try:
        a = B.accel()
    except Exception as e:
        _shake_push("ERR v=%d s=%d %s" % (view, shake_mode, str(e)[:32]))
        return False
    if not a or len(a) < 3 or (a[0] == 0 and a[1] == 0 and a[2] == 0):
        _shake_push("ZERO v=%d s=%d a=%s" % (view, shake_mode, str(a)))
        return False
    now = time.ticks_ms()
    if ACC_BASE is None:
        ACC_BASE = a
        LAST_SHAKE = now - SHAKE_COOL   # 允许进入页面后立即摇
        SHAKE_CNT = 0
        _shake_push("INIT t=%d v=%d s=%d a=%s" % (now - _BOOT_MS, view, shake_mode, str(a)))
        return False
    base = ACC_BASE
    delta = abs(a[0] - base[0]) + abs(a[1] - base[1]) + abs(a[2] - base[2])
    hit = False
    if delta > SHAKE_TH:
        if SHAKE_CNT and time.ticks_diff(now, SHAKE_FIRST) > SHAKE_WIN:
            SHAKE_CNT = 0
        if SHAKE_CNT == 0:
            SHAKE_FIRST = now
        SHAKE_CNT += 1
        ACC_BASE = a
        if SHAKE_CNT >= SHAKE_NEED and time.ticks_diff(now, LAST_SHAKE) > SHAKE_COOL:
            hit = True
            LAST_SHAKE = now
            SHAKE_CNT = 0
    elif delta < 220 and time.ticks_diff(now, LAST_SHAKE) > 200:
        ACC_BASE = a
    # 日志节流：静止噪声只每秒留一条心跳；有动作（差值>150 / 正在计数 / 命中）全记
    if hit or delta > 150 or SHAKE_CNT > 0 or \
            time.ticks_diff(now, _SHAKE_LASTLOG) >= 1000:
        _SHAKE_LASTLOG = now
        _shake_push("%6d v=%d s=%d a=%s b=%s d=%d c=%d%s" % (
            now - _BOOT_MS, view, shake_mode, str(a), str(base), delta,
            SHAKE_CNT, " HIT" if hit else ""))
    return hit


def needs_anim(now):
    """当前画面是否有动画在跑（需要持续重绘）。"""
    if VIEW == V_HOME:
        return True     # 首页：星星晃动 + 白云飘动，持续重绘
    if VIEW != V_OPEN:
        return False
    if OPEN_ANIM:
        return True     # 等待页静止不重绘，保证摇一摇采样频率
    if OPEN_CARDS:
        if OPEN_POS == 0 and not OPEN_FLIPPED[0] and OPEN_DEAL_T0 and \
                time.ticks_diff(now, OPEN_DEAL_T0) < DEAL_MS:
            return True
        if OPEN_ANNO and time.ticks_diff(OPEN_ANNO_UNTIL, now) > 0:
            return True
        if OPEN_FLIPPED[OPEN_POS]:
            if OPEN_CARDS[OPEN_POS]["r"] >= 1:
                return True     # 微光闪烁 / 金框脉冲 / 光束旋转 / 彩带
    return False


def run():
    global TOAST, QUIP, VIEW, OPEN_SHAKE, OPEN_ANIM, SFX_Q, _WDT, QUIZ_FB, QUIZ_Q
    _shake_push("RUN t=%d" % time.ticks_ms())
    # 看门狗：主循环每拍喂；任何一步挂死（如音频模块 import）30s 后自动复位，
    # 复位后再开机由 audio_warm 的 /wp_audio.try 标记熔断跳过音频，保证能进界面
    try:
        import machine
        _WDT = machine.WDT(timeout=WDT_MS)
    except Exception:
        _WDT = None
    disp = B.Display()
    fb = disp.fb
    keys = B.Keys()
    _wdt_feed()
    _shake_push("DISP t=%d" % time.ticks_ms())
    W.load()
    D.packs()
    _wdt_feed()
    _shake_push("LOAD t=%d" % time.ticks_ms())
    # 先预热音频、再画第一帧首页：audio_warm 会阻塞 4~6s（import protocol 1~2s + FT 导入 3~4s，
    # FT 还会重新初始化自己的 TFT/SPI 把屏清黑）。这段时间屏上仍是开机封面（被清黑也无妨），
    # audio_warm 返回后才画首页 —— 于是「首页一出现就能按键」，不会再出现
    # 「首页已经出来了，但按 B 没反应、还闪一下黑屏」的窗口。
    audio_warm()
    _wdt_feed()
    draw(fb)
    disp.show()
    _shake_push("HOME t=%d" % time.ticks_ms())
    _shake_push("LOOP t=%d" % time.ticks_ms())
    last_draw = time.ticks_ms()
    last_shake = 0
    prev_overlay = False
    d_down = 0
    d_pending = False
    while True:
        try:
            _wdt_feed()
            now = time.ticks_ms()
            dirty = False
            # 高频按键轮询，10ms 一次；D 键区分为短按与长按
            for k in keys.poll():
                if k == "D":
                    d_down = now
                    d_pending = True
                    continue
                if (TOAST and time.ticks_diff(TOAST_UNTIL, now) > 0) or (
                        QUIP and time.ticks_diff(QUIP_UNTIL, now) > 0):
                    # 提示条/语录只是底部浮层，不能吞掉这一下按键：
                    # 关掉浮层后本键照常生效（否则「按上下没反应，再按一下才动」）
                    TOAST = ""
                    QUIP = ""
                on_key(k)
                dirty = True
            if keys.held("D"):
                if d_down and time.ticks_diff(now, d_down) >= 2000:
                    d_pending = False
                    d_down = 0
                    TOAST = ""
                    QUIP = ""
                    VIEW = V_SYS
                    keys.poll()
                    dirty = True
                elif d_pending and time.ticks_diff(now, d_down) >= 220:
                    d_pending = False
                    TOAST = ""
                    QUIP = ""
                    on_key("D")
                    dirty = True
            else:
                if d_pending:
                    d_pending = False
                    TOAST = ""
                    QUIP = ""
                    on_key("D")
                    dirty = True
                d_down = 0
            # 答题反馈到点自动推进下一题，不需再按键
            if QUIZ_FB and QUIZ_Q is not None and time.ticks_diff(QUIZ_UNTIL, now) <= 0:
                on_key("C")
                dirty = True
            # 开包/翻卡动画推进
            if open_anim_step(now):
                dirty = True
            # 摇一摇：只有「卡包 → C 进入的开包等待页」才响应；其它页面只记日志不动作
            if (SHAKE_DEBUG or (VIEW == V_OPEN and OPEN_SHAKE)) and time.ticks_diff(now, last_shake) >= 40:
                last_shake = now
                on_wait = (VIEW == V_OPEN and OPEN_SHAKE and not OPEN_ANIM)
                if shake_sample(VIEW, 1 if on_wait else 0):
                    if on_wait:
                        on_key("C")
                        dirty = True
                    else:
                        _shake_push("HIT-IGNORED v=%d" % VIEW)
            overlay = ((TOAST and time.ticks_diff(TOAST_UNTIL, now) > 0)
                       or (QUIP and time.ticks_diff(QUIP_UNTIL, now) > 0)
                       or (QUIZ_FB and QUIZ_Q is not None and time.ticks_diff(QUIZ_UNTIL, now) > 0))
            cont = overlay or needs_anim(now)
            if dirty or (prev_overlay != bool(overlay)) or \
                    (cont and time.ticks_diff(now, last_draw) >= 45):
                draw(fb)
                disp.show()
                last_draw = now
            # 延迟存档只在「不是开包动画/翻卡/看卡页」时落盘：写 flash 一次 0.3~0.45s，
            # 动画期间必须避开；等待页静止时写正好
            if VIEW != V_OPEN or OPEN_SHAKE:
                W.flush()
                _wdt_feed()
            if SFX_Q and time.ticks_diff(time.ticks_ms(), SFX_Q[1]) >= 0:
                nm = SFX_Q[0]
                SFX_Q = None
                U.sfx(nm)               # 音效放在刷屏之后播（playSound 同步阻塞≈音频时长）
                _wdt_feed()
            # 空闲预热当前卡包的稀有度桶：只在开包等待页（静止画面）做，卡包页切换词包不卡手
            if VIEW == V_OPEN and OPEN_SHAKE and not OPEN_ANIM:
                ps = all_packs()
                if ps:
                    D.warm(ps[PACK_IDX % len(ps)]["id"])
            prev_overlay = bool(overlay)
            time.sleep_ms(6)
        except Exception as e:
            # 兜底：任何未预期异常都不让程序退到 REPL 黑屏；记日志、回首页继续跑
            _shake_push("EXC %s %s" % (type(e).__name__, str(e)[:56]))
            TOAST = ""
            QUIP = ""
            QUIZ_FB = ""
            QUIZ_Q = None
            OPEN_ANIM = 0
            OPEN_SHAKE = False
            VIEW = V_HOME
            d_pending = False
            d_down = 0
            try:
                draw(fb)
                disp.show()
            except Exception:
                pass
            time.sleep_ms(200)


_shake_log_start()

if __name__ == "__main__":
    run()
