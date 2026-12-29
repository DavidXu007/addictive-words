# -*- coding: utf-8 -*-
"""存档与 STUDY1. 进度码，字段与网页版 wordpack_save_v4 完全对齐。"""
import machine
import time
import ubinascii
import ujson

SAVE_PATH = "/wp_save.json"
BASE_EPOCH = 1767225600   # 2026-01-01 UTC
MAX_EPOCH = 2398377600    # 2046-01-01 UTC
TZ_OFFSET = 8 * 3600
MASTER_REVIEW_MS = 7 * 86400000

SAVE_FIELDS = (
    "coins", "tickets", "exp", "level", "col", "draws", "pity", "stage", "cycle",
    "recent", "signDays", "lastSign", "freeDate", "ach", "quizCorrect", "quizTotal",
    "fragBank", "firstDraw", "quizDate", "quizToday", "lastFreeAt", "study",
    "starPokes", "lastSeen",
)

S = {}


def now_ms():
    return int(time.time()) * 1000


def time_ok():
    t = time.time()
    return BASE_EPOCH <= t <= MAX_EPOCH


def today_str(offset=0):
    if not time_ok():
        return ""
    t = time.localtime(time.time() + TZ_OFFSET + offset)
    return "%04d-%02d-%02d" % (t[0], t[1], t[2])


def yesterday_str():
    return today_str(-86400)


def set_rtc_from_ms(ms):
    """用进度码里的可信时间戳校准板子 RTC（UTC）。"""
    sec = int(ms // 1000) - TZ_OFFSET
    if sec < BASE_EPOCH or sec > MAX_EPOCH:
        return False
    t = time.localtime(sec)
    machine.RTC().datetime((t[0], t[1], t[2], t[6], t[3], t[4], t[5], 0))
    return True


def ntp_sync():
    import ntptime
    ntptime.host = "ntp.aliyun.com"
    ntptime.settime()
    return time_ok()


# 数值字段的合法范围：存档/进度码里的异常值（负数、超大数、字符串、浮点）
# 一律在这里钳制，避免顶栏溢出或计算异常。
INT_RANGE = (
    ("coins", 0, 999999999), ("tickets", 0, 9999), ("exp", 0, 999999999),
    ("level", 1, 9999), ("draws", 0, 999999999), ("pity", 0, 9999),
    ("stage", 0, 1000), ("cycle", 1, 9999), ("signDays", 0, 7),
    ("quizCorrect", 0, 999999999), ("quizTotal", 0, 999999999),
    ("fragBank", 0, 999999999), ("quizToday", 0, 999999999),
    ("lastFreeAt", 0, 9999999999999), ("starPokes", 0, 999999999),
    ("lastSeen", 0, 9999999999999),
)
STR_FIELDS = ("lastSign", "freeDate", "quizDate")


def _clampi(v, lo, hi, default):
    if isinstance(v, bool) or v is None or isinstance(v, (str, bytes)):
        return default
    try:
        v = int(v)
    except Exception:
        return default
    if v < lo:
        return lo
    if v > hi:
        return hi
    return v


def _cleancard(c, now):
    if not isinstance(c, dict):
        return {"star": 1, "frag": 0, "pack": "", "m": 0, "rev": now, "t": now}
    star = _clampi(c.get("star", 1), 1, 4, 1)
    frag = _clampi(c.get("frag", 0), 0, 99999, 0)
    m = _clampi(c.get("m", 0), 0, 3, 0)
    rev = _clampi(c.get("rev", now), 0, 9999999999999, now)
    t = _clampi(c.get("t", now), 0, 9999999999999, now)
    pack = c.get("pack", "")
    if not isinstance(pack, str):
        pack = ""
    return {"star": star, "frag": frag, "pack": pack, "m": m, "rev": rev, "t": t}


def _ok_key(k):
    """图鉴/错题词条的 key 合法性：非空、1~24 个可打印 ASCII、首尾无空格。
    损坏词包时代会混进 '' 或乱码 key，在这里清掉。"""
    if not isinstance(k, str):
        return False
    n = len(k)
    if n == 0 or n > 24:
        return False
    if k[0] == " " or k[n - 1] == " ":
        return False
    for ch in k:
        o = ord(ch)
        if o < 32 or o > 126:
            return False
    return True


def fresh():
    return {
        "coins": 600, "tickets": 2, "exp": 0, "level": 1,
        "col": {}, "draws": 0, "pity": 0, "stage": 0, "cycle": 1, "recent": [],
        "signDays": 0, "lastSign": "", "freeDate": "",
        "ach": {}, "quizCorrect": 0, "quizTotal": 0, "fragBank": 0,
        "firstDraw": False, "quizDate": "", "quizToday": 0, "lastFreeAt": 0,
        "study": {"done": 0, "correct": 0, "combo": 0, "wrong": []},
        "starPokes": 0, "lastSeen": now_ms(),
    }


def clean(src):
    base = fresh()
    out = dict(base)
    if not isinstance(src, dict):
        return out
    for k in SAVE_FIELDS:
        if k in src:
            out[k] = src[k]
    now = now_ms()
    for k, lo, hi in INT_RANGE:
        out[k] = _clampi(out.get(k), lo, hi, base[k])
    out["firstDraw"] = bool(out.get("firstDraw"))
    for k in STR_FIELDS:
        v = out.get(k)
        if not isinstance(v, str):
            out[k] = ""
        elif len(v) > 16:
            out[k] = v[:16]
    # 卡组：逐条清洗（坏条目丢弃，最多保留 6000 张）
    col = out.get("col")
    clean_col = {}
    if isinstance(col, dict):
        n = 0
        for k in col:
            if not _ok_key(k):
                continue
            raw = col[k]
            if isinstance(raw, dict) and "m" not in raw:
                # 老存档迁移：已有卡默认熟卡
                raw = dict(raw)
                raw["m"] = 2
                raw["rev"] = now
            clean_col[k[:40]] = _cleancard(raw, now)
            n += 1
            if n >= 6000:
                break
    out["col"] = clean_col
    ach = out.get("ach")
    out["ach"] = ach if isinstance(ach, dict) else {}
    recent = out.get("recent")
    if not isinstance(recent, list):
        recent = []
    out["recent"] = [x for x in recent if _ok_key(x)][:8]
    study = out.get("study")
    if not isinstance(study, dict):
        study = base["study"]
    wrong = study.get("wrong")
    if not isinstance(wrong, list):
        wrong = []
    out["study"] = {
        "done": _clampi(study.get("done", 0), 0, 999999999, 0),
        "correct": _clampi(study.get("correct", 0), 0, 999999999, 0),
        "combo": _clampi(study.get("combo", 0), 0, 999, 0),
        "wrong": [x for x in wrong if _ok_key(x)][:200],
    }
    return out


def load():
    global S
    d = None
    try:
        with open(SAVE_PATH, "r") as fh:
            d = ujson.load(fh)
    except Exception:
        pass
    S = clean(d)
    if time_ok():
        settle()
    return S


_PEND = False


def save(defer=True):
    """标脏存档。板端默认延迟到下一帧 draw+show 之后再真正写 flash，
    避免开包/答题结算时写文件卡住画面；import_code 等需要立即落盘时传 defer=False。"""
    global _PEND
    S["lastSeen"] = now_ms()
    if defer:
        _PEND = True
        return
    _write()


def _write():
    global _PEND
    _PEND = False
    try:
        with open(SAVE_PATH, "w") as fh:
            fh.write(ujson.dumps(S))
    except Exception:
        _PEND = True


def flush():
    """主循环在 draw+show 之后调用：把延迟的存档真正写入。"""
    if _PEND:
        _write()


def settle():
    """时间可信时结算遗忘退化（7天退一级）与离线收益（1/分，封顶240分）。"""
    now = now_ms()
    faded = 0
    for k, c in S["col"].items():
        if (c.get("m", 0) >= 2 and now - c.get("rev", now) >= MASTER_REVIEW_MS):
            c["m"] -= 1
            c["rev"] = now
            faded += 1
    mins = max(0, int((now - S.get("lastSeen", now)) // 60000))
    cap = min(mins, 240)
    if cap >= 5:
        _add_coins(cap)
    return faded, (cap if cap >= 5 else 0)


def _add_coins(n):
    v = S.get("coins", 0)
    if not isinstance(v, int) or isinstance(v, bool) or v < 0:
        v = 0
    v += int(n)
    if v > 999999999:
        v = 999999999
    S["coins"] = v
    return v


def export_code():
    backup = {}
    for k in SAVE_FIELDS:
        if k in S:
            backup[k] = S[k]
    raw = ujson.dumps(backup).encode("utf-8")
    b64 = ubinascii.b2a_base64(raw).decode().strip()
    return "STUDY1." + b64


def import_code(code):
    """导入成功返回 True，并顺带用 lastSeen 校时。"""
    global S
    code = code.strip()
    if not code.startswith("STUDY1."):
        return False
    try:
        raw = ubinascii.a2b_base64(code[7:])
        data = ujson.loads(raw.decode("utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("col"), dict):
            return False
        S = clean(data)
        if time_ok():
            settle()
        else:
            # 未校时：用进度码里的 lastSeen 把 RTC 立起来
            ls = data.get("lastSeen", 0)
            if isinstance(ls, (int, float)) and set_rtc_from_ms(ls):
                S = clean(data)
                settle()
        save(defer=False)
        return True
    except Exception:
        return False
