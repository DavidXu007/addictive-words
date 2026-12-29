# -*- coding: utf-8 -*-
"""板载词库读取：定长 96B 记录，随机 seek，零整包对象加载。"""
import ubinascii
import ujson

import _board as B

WP_DIR = ""   # 平铺在根目录，如 /manifest.json、/p_zk.bin
REC = 96
HEAD = 5

_PACKS = None
_BY_ID = None
_BUCKETS = {}      # pack_id -> [[idx...], [idx...], [idx...], [idx...]]（一次扫描建 4 个桶）
_CACHE = {}        # word_key -> (pack_id, idx)
_FH = None
_FH_PATH = None


def _file(path):
    global _FH, _FH_PATH
    if _FH is not None and _FH_PATH == path:
        return _FH
    if _FH is not None:
        try:
            _FH.close()
        except Exception:
            pass
    _FH = open(path, "rb")
    _FH_PATH = path
    return _FH


def packs():
    global _PACKS, _BY_ID
    if _PACKS is None:
        with open(WP_DIR + "/manifest.json", "r") as fh:
            _PACKS = ujson.load(fh)
        _BY_ID = {}
        for p in _PACKS:
            p["name_b"] = ubinascii.unhexlify(p["name"])
            p["icon_b"] = ubinascii.unhexlify(p["icon"])
            p["rgb"] = hexrgb(p["color"])
            _BY_ID[p["id"]] = p
    return _PACKS


def by_id(pid):
    packs()
    return _BY_ID.get(pid)


def hexrgb(s):
    r = int(s[1:3], 16)
    g = int(s[3:5], 16)
    b = int(s[5:7], 16)
    return B.rgb(r, g, b)


def path_of(pid):
    return WP_DIR + "/p_" + pid + ".bin"


def word_ok(wb):
    """词字段合法性：非空、全可打印 ASCII、首尾无空格。词包被截短/错位时这里会拦住空词与乱码。"""
    n = len(wb)
    if n == 0 or n > 20:
        return False
    if wb[0] == 32 or wb[n - 1] == 32:
        return False
    for c in wb:
        if c < 32 or c > 126:
            return False
    return True


def clean_mean(mb):
    """释义字段（GB2312）清洗：丢弃控制字符、裁掉尾部孤立高字节（半截汉字）。
    若含非法控制字节（<32 且非 \t\n\r）则判为损坏返回空串。"""
    n = len(mb)
    if n == 0:
        return b""
    out = bytearray()
    i = 0
    while i < n:
        c = mb[i]
        if c < 0xA1:
            if c >= 32:
                out.append(c)
            elif c in (9, 10, 13):
                pass
            else:
                return b""
            i += 1
        else:
            if i + 1 < n and mb[i + 1] >= 0xA1:
                out += mb[i:i + 2]
                i += 2
            else:
                break
    return bytes(out)


def _parse(rec):
    """解析并校验一条 96B 记录，损坏/错位记录返回 None。"""
    wb = rec[0:20].split(b"\0")[0]
    if not word_ok(wb):
        return None
    w = wb.decode()
    m = clean_mean(rec[20:92].split(b"\0")[0])
    if not m:
        return None
    r = rec[92]
    if r > 3:
        r = 0
    return (w, m, r)


def get(pid, idx):
    """返回 (word:str, mean:bytes GB2312, rarity:int)，idx 越界或记录损坏返回 None。"""
    p = by_id(pid)
    if p is None or idx < 0 or idx >= p["count"]:
        return None
    fh = _file(path_of(pid))
    fh.seek(HEAD + idx * REC)
    rec = fh.read(REC)
    if len(rec) < REC:
        return None
    return _parse(rec)


def buckets(pid):
    """一次顺序扫描建出该包 4 个稀有度桶并缓存；之后 O(1) 取用。"""
    got = _BUCKETS.get(pid)
    if got is not None:
        return got
    p = by_id(pid)
    if p is None:
        return ([], [], [], [])
    got = ([], [], [], [])
    path = path_of(pid)
    n = p["count"]
    chunk = REC * 192              # 一次读 192 条记录（18KB），减少 SPI flash 读次数（整包扫描 ~0.9s → 几十 ms）
    with open(path, "rb") as fh:
        fh.seek(HEAD)
        i = 0
        while i < n:
            buf = fh.read(chunk)
            m = len(buf) // REC
            if m <= 0:
                break
            for j in range(m):
                r = buf[j * REC + 92]
                if 0 <= r <= 3:
                    got[r].append(i + j)
                else:
                    got[0].append(i + j)
            i += m
            if len(buf) < chunk:
                break
    _BUCKETS[pid] = got
    return got


def bucket(pid, rarity):
    """按稀有度取该包的词序号表（首次扫一次文件，之后缓存）。"""
    if rarity < 0 or rarity > 3:
        rarity = 0
    return buckets(pid)[rarity]


def warm(pid):
    """预热词包桶（返回是否刚做过扫描），供界面切入卡包页后调用，避免开包瞬间卡顿。"""
    if pid in _BUCKETS:
        return False
    buckets(pid)
    return True


def find(key):
    """全库查词：顺序扫描各包并缓存命中位置，返回 (pack, idx, rec) 或 None。
    损坏记录直接跳过；命中但校验不过的返回 None。"""
    key = key.lower()
    hit = _CACHE.get(key)
    if hit is not None:
        pid, idx = hit
        r = get(pid, idx)
        if r is None:
            _CACHE.pop(key, None)
            return None
        return (by_id(pid), idx, r)
    kb = key.encode()
    for p in packs():
        path = path_of(p["id"])
        with open(path, "rb") as fh:
            fh.seek(HEAD)
            for i in range(p["count"]):
                rec = fh.read(REC)
                if len(rec) < REC:
                    break
                wb = rec[0:20].split(b"\0")[0]
                if wb.lower() != kb:
                    continue
                r = _parse(rec)
                if r is None:
                    return None
                if len(_CACHE) > 400:
                    _CACHE.clear()
                _CACHE[key] = (p["id"], i)
                return (p, i, r)
    return None


def level_packs():
    """主界面默认展示的初级包：中考 / 高考 / 四六级 + 轻松主题包。"""
    return [p for p in packs() if p["level"] in (0, 1)]
