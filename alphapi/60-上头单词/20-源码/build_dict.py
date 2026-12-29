# -*- coding: utf-8 -*-
"""把网页版 packs.js 打包成 AlphaPi 板载定长词库文件。

格式 /wp/<id>.bin：
  头部 5 字节 = b'WP1' + uint16 LE 词数
  之后每条 96 字节定长记录：
    [0:20]   word ASCII，NUL 补齐
    [20:92]  meaning GB2312 字节串，NUL 补齐（板端直接喂 _zh.draw，无需解码）
    [92]     rarity 0..3
    [93:96]  保留
  => 随机读：seek(5 + idx * 96); read(96)，零偏移表、零整包加载、不 OOM。

同时生成 manifest.json：包元信息，中文一律 GB2312 hex，避开 MicroPython 无 GB2312 编解码的限制。
"""
import json
import os
import struct

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.normpath(os.path.join(BASE, "..", "..", "..", "web", "data", "packs.js"))
OUT = os.path.join(BASE, "30-素材", "wp")
REC = 96

DIFF = {"zk": 1.00, "gk": 1.15, "cet": 1.30, "ky": 1.50,
        "ielts": 1.65, "gre": 1.80, "theme": 1.10}


def gbhex(s):
    # '·'(U+00B7) 不在 GB2312/HZK16 内，替换为 ASCII 短横，避免点阵缺字
    return s.replace("\u00b7", "-").encode("gb2312").hex()


def main():
    raw = open(SRC, encoding="utf-8").read()
    packs = json.loads(raw[len("window.WORD_PACKS="):].rstrip(";"))
    os.makedirs(OUT, exist_ok=True)
    manifest = []
    total = 0
    for p in packs:
        path = os.path.join(OUT, "p_%s.bin" % p["id"])
        buf = bytearray(b"WP1" + struct.pack("<H", len(p["words"])))
        for w in p["words"]:
            word = w[0].encode("ascii")[:19]
            mean = (w[2] or "").encode("gb2312")[:70]
            rec = bytearray(REC)
            rec[0:len(word)] = word
            rec[20:20 + len(mean)] = mean
            rec[92] = w[3] & 0xFF
            buf += rec
        with open(path, "wb") as fh:
            fh.write(buf)
        total += len(buf)
        manifest.append({
            "id": p["id"],
            "name": gbhex(p["name"]),
            "icon": gbhex(p["icon"]),
            "color": p["color"],
            "kind": p["kind"],
            "diff": DIFF.get(p["id"], DIFF["theme"] if p["kind"] == "theme" else 1.0),
            "count": len(p["words"]),
            "level": 0 if p["id"] in ("zk", "gk", "cet") else (1 if p["kind"] == "theme" else 2),
        })
        print("%-8s %5d 词  %7d B" % (p["id"], len(p["words"]), len(buf)))
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, separators=(",", ":"))
    print("合计 %d 词, %d B (%.2f MB)" % (sum(m["count"] for m in manifest), total, total / 1048576))


if __name__ == "__main__":
    main()
