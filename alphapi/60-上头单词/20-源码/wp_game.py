# -*- coding: utf-8 -*-
"""上头单词核心玩法：与网页版 game.js 数值/机制对齐。
本模块只处理数据，不含中文显示字符串；中文渲染交给 wp_ui。
"""
import random
import time

import wp_data as D
import wp_save as W

BASE = [10, 26, 68, 180]
MASTER_MUL = [0, 0.6, 1.0, 1.5]
MASTER_FULL = 2
FRAG_NEED = [15, 40, 90, 180]
HIT_SCALE = 1.6
MAX_BATTLE_Q = 28
ECON = {"draw": 100, "ten": 900, "redeem": 60,
        "coinNew": 2, "coinDup": 2, "coinFirst": 50,
        "fragDraw": 2, "fragTen": 25,
        "signBase": 50, "signStep": 8, "signCap": 100}

# (hp, atk, coin, tickets, trait_kind, trait_param)
STAGES = (
    (120, 6, 70, 0, "none", 0),
    (260, 10, 100, 0, "rage", 0),
    (480, 16, 150, 1, "lock", 1),
    (820, 24, 210, 1, "vamp", 0),
    (1350, 36, 290, 1, "armor", 35),
    (2200, 50, 390, 2, "crit2", 0),
    (3600, 68, 520, 2, "lock", 2),
    (5000, 82, 700, 3, "chaos", 0),
    (7200, 105, 950, 3, "combo2", 0),
    (10000, 135, 1400, 5, "boss", 0),
)
ACH_IDS = ("first", "ten", "legend", "star3", "clear", "cycle2",
           "master1", "master3", "master10", "master50",
           "combo5", "combo10", "flawless")
QTYPES = ("en2cn", "cn2en", "spell")


def _round(x):
    """四舍五入（对齐 JS Math.round，负数场景用不到）。"""
    return int(x + 0.5)


def need_exp(level):
    return 100 + level * 60


def diff_of(pack_id):
    """卡包难度系数：考试包看 manifest 的 diff（zk 1.0 / gk 1.15 / ... / gre 1.8），主题包 1.1。"""
    p = D.by_id(pack_id)
    if not p:
        return 1.0
    try:
        return float(p.get("diff", 1.0))
    except Exception:
        return 1.0


def add_exp(n):
    S = W.S
    S["exp"] += n
    up = 0
    while S["exp"] >= need_exp(S["level"]):
        S["exp"] -= need_exp(S["level"])
        S["level"] += 1
        S["coins"] += 100
        up += 1
    return up


def unlock_ach(aid):
    S = W.S
    if aid in ACH_IDS and aid not in S["ach"]:
        S["ach"][aid] = 1
        S["coins"] += 50
        return True
    return False


def rarity_roll(force_min=0):
    S = W.S
    pity = S.get("pity", 0)
    p3 = 1.0 if pity >= 60 else (0.05 + (pity - 49) * 0.085 if pity >= 50 else 0.012)
    p2 = 0.11 + (0.05 if pity >= 40 else 0)
    x = random.random()
    r = 3 if x < p3 else (2 if x < p3 + p2 else (1 if x < p3 + p2 + 0.26 else 0))
    if r < force_min:
        r = force_min
    S["pity"] = 0 if r == 3 else pity + 1
    return r


def card_power(rec, rarity):
    return int(round(BASE[rarity] * (1 + 0.5 * (rec.get("star", 1) - 1))
                     * MASTER_MUL[rec.get("m", 0)]))


def draw_one(pack_id, force_min=0):
    """单抽一张（与网页版 drawOne 对齐：不加经验、不掉万能碎片，那些在 open_pack 里按包结算）。
    记录损坏（校验不过）时在同桶内换一条重试，绝不产出空词卡。"""
    S = W.S
    r = rarity_roll(force_min)
    pool = D.bucket(pack_id, r)
    if not pool:
        pool = D.bucket(pack_id, 0)
    if not pool:
        return None
    w = None
    mean = b""
    real_r = 0
    idx = -1
    for _try in range(16):
        idx = pool[random.randrange(len(pool))]
        got = D.get(pack_id, idx)
        if got and got[0]:
            w, mean, real_r = got
            break
    if not w:
        return None
    key = w.lower()
    is_new = key not in S["col"]
    now = W.now_ms()
    if is_new:
        S["col"][key] = {"star": 1, "frag": 0, "pack": pack_id, "m": 0,
                         "rev": now, "t": now}
        S["coins"] += ECON["coinNew"]
    else:
        c = S["col"][key]
        c["frag"] = c.get("frag", 0) + 1
        S["coins"] += ECON["coinDup"]
    S["draws"] = S.get("draws", 0) + 1
    S["recent"] = ([key] + [x for x in S.get("recent", []) if x != key])[:8]
    return {"key": key, "word": w, "mean": mean, "r": real_r, "is_new": is_new,
            "pack": pack_id, "idx": idx}


def open_pack(pack_id, count=1):
    """开包：单抽 100 金币（金币不够时用 1 张券兜底）；十连 900 金币或优先扣 1 张券。
    每包（不是每张）掉 2 碎片 / 十连 25 碎片，经验 12 / 十连 40，与网页版 openPack 对齐。"""
    S = W.S
    ten = (count == 10)
    cost = ECON["ten"] if ten else ECON["draw"]
    if ten and S.get("tickets", 0) > 0:
        S["tickets"] -= 1
        cost = 0
    elif S.get("coins", 0) < cost:
        if not ten and S.get("tickets", 0) > 0:
            S["tickets"] -= 1
            cost = 0
        else:
            return None
    if cost:
        S["coins"] -= cost
    cards = []
    for i in range(count * 5):
        force = 0
        if ten and i == count * 5 - 1:
            force = 2
        elif ten and i == 24 and random.random() < 0.5:
            force = 2
        elif not ten and i == 4 and S["pity"] >= 59:
            force = 3
        c = draw_one(pack_id, force)
        if c:
            cards.append(c)
    S["fragBank"] = S.get("fragBank", 0) + (25 if ten else ECON["fragDraw"])
    add_exp(40 if ten else 12)
    if not S.get("firstDraw"):
        S["firstDraw"] = True
        S["coins"] += ECON["coinFirst"]
    unlock_ach("first")
    if ten:
        unlock_ach("ten")
    if any(c["r"] == 3 for c in cards):
        unlock_ach("legend")
    if S["coins"] > 999999999:
        S["coins"] = 999999999
    W.save()
    return cards


def deck():
    S = W.S
    out = []
    for key, rec in S["col"].items():
        if rec.get("m", 0) < MASTER_FULL:
            continue
        got = D.find(key)
        if not got:
            continue
        p, idx, w = got
        out.append((card_power(rec, w[2]), key, rec, w, p))
    out.sort(key=lambda x: -x[0])
    return out[:5]


def pick_study(pack_id, mode="mix", limit=10):
    S = W.S
    now = W.now_ms()
    if mode == "wrong":
        cand = []
        for key in S["study"].get("wrong", []):
            rec = S["col"].get(key)
            if rec and rec.get("m", 0) < 3 and D.find(key):
                cand.append((key, rec))
    else:
        p = D.by_id(pack_id)
        if not p:
            return []
        cand = []
        with open(D.path_of(pack_id), "rb") as fh:
            fh.seek(D.HEAD)
            for i in range(p["count"]):
                rec_b = fh.read(D.REC)
                if len(rec_b) < D.REC:
                    break
                wb = rec_b[0:20].split(b"\0")[0]
                if not D.word_ok(wb):
                    continue
                key = wb.decode().lower()
                st = S["col"].get(key)
                if st and st.get("m", 0) < 3:
                    cand.append((key, st))
    def pri(item):
        c = item[1]
        m = c.get("m", 0)
        due = now - c.get("rev", now) >= 7 * 86400000
        if m == 0:
            return 100
        if due:
            return 90
        if m == 1:
            return 70
        return 40
    cand.sort(key=lambda x: -pri(x))
    if len(cand) > limit * 3:
        cand = random.sample(cand, limit * 3) if hasattr(random, "sample") else cand[:limit * 3]
    return [x[0] for x in cand[:limit]]


def make_question(key, force_type=None, pos=0):
    got = D.find(key)
    if not got:
        return None
    pack, idx, w = got
    if not w or not w[0] or not w[1]:
        return None
    qtype = force_type if force_type else QTYPES[pos % len(QTYPES)]
    # spell = 看汉选英 + 首字母提示，选项取值与 cn2en 一致
    # 同包挑 3 个不同释义/词的干扰项（损坏记录、空词、与正确项相同的一律跳过）
    corr = w[1] if qtype == "en2cn" else w[0]
    distract = []
    tries = 0
    while len(distract) < 3 and tries < 60:
        tries += 1
        j = random.randrange(pack["count"])
        if j == idx:
            continue
        x = D.get(pack["id"], j)
        if not x:
            continue
        val = x[1] if qtype == "en2cn" else x[0]
        if not val or val == corr or val in distract:
            continue
        distract.append(val)
    if len(distract) < 3:
        return None
    opts = [corr] + distract
    # 洗牌
    for i in range(len(opts) - 1, 0, -1):
        j = random.randrange(i + 1)
        opts[i], opts[j] = opts[j], opts[i]
    hint = ""
    if qtype == "spell" and len(w[0]) > 1:
        # 紧排提示（首字母 + 下划线占位），比 "c _ _ _" 省一半宽度，顶栏放得下
        hint = w[0][0] + "_" * (len(w[0]) - 1)
    return {"type": qtype, "key": key, "word": w[0], "mean": w[1],
            "rarity": w[2], "opts": opts, "correct": corr, "hint": hint}


def answer_study(q, correct):
    S = W.S
    key = q["key"]
    now = W.now_ms()
    c = S["col"].get(key)
    if not c:
        return {}
    S["quizTotal"] = S.get("quizTotal", 0) + 1
    S["study"]["done"] = S["study"].get("done", 0) + 1
    wrong = S["study"]["wrong"]
    if correct:
        S["quizCorrect"] = S.get("quizCorrect", 0) + 1
        S["study"]["correct"] = S["study"].get("correct", 0) + 1
        S["study"]["combo"] = S["study"].get("combo", 0) + 1
        old = c.get("m", 0)
        c["m"] = min(3, old + 1)
        c["rev"] = now
        if key in wrong:
            wrong.remove(key)
        # 奖励与网页版 answerStudy 对齐：连对 3 次 / 5 次起基础金币 4 / 6，再乘词包难度
        combo = S["study"].get("combo", 0)
        if combo > 999:
            combo = 999
            S["study"]["combo"] = 999
        d = diff_of(c.get("pack", ""))
        base = 6 if combo >= 5 else (4 if combo >= 3 else 2)
        S["coins"] += _round(base * d)
        add_exp(max(2, _round(2 * d)))
        if old < 2 <= c["m"]:
            unlock_ach("master1")
        if c["m"] >= 3:
            unlock_ach("master3")
        mastered = sum(1 for x in S["col"].values() if x.get("m", 0) >= 2)
        if mastered >= 10:
            unlock_ach("master10")
        if mastered >= 50:
            unlock_ach("master50")
    else:
        S["study"]["combo"] = 0
        if key not in wrong:
            wrong.append(key)
            if len(wrong) > 200:
                wrong.pop(0)
    W.save()
    return {"m": c.get("m", 0), "combo": S["study"]["combo"]}


def upgrade(key):
    S = W.S
    c = S["col"].get(key)
    if not c or c.get("m", 0) < MASTER_FULL or c.get("star", 1) >= 4:
        return False
    need = FRAG_NEED[c["star"] - 1]
    own = min(c.get("frag", 0), need)
    bank = need - own
    if S.get("fragBank", 0) < bank:
        return False
    c["frag"] = c.get("frag", 0) - own
    S["fragBank"] -= bank
    c["star"] += 1
    if c["star"] >= 3:
        unlock_ach("star3")
    W.save()
    return True


def redeem(key, pack_id):
    S = W.S
    if key in S["col"] or S.get("fragBank", 0) < ECON["redeem"]:
        return False
    S["fragBank"] -= ECON["redeem"]
    now = W.now_ms()
    S["col"][key] = {"star": 1, "frag": 0, "pack": pack_id, "m": 0,
                     "rev": now, "t": now}
    W.save()
    return True


def sign_gain_preview():
    """主界面显示的「今天签到能拿多少」：断签（昨天没签）时从第 1 天 50 算起。"""
    S = W.S
    sd = S.get("signDays", 0)
    if S.get("lastSign") and S.get("lastSign") == W.yesterday_str():
        nxt = (sd % 7) + 1
    else:
        nxt = 1
    return min(ECON["signCap"], ECON["signBase"] + (nxt - 1) * ECON["signStep"])


def sign_daily():
    S = W.S
    today = W.today_str()
    if not today or S.get("lastSign") == today:
        return 0
    if S.get("lastSign") and S.get("lastSign") == W.yesterday_str():
        S["signDays"] = (S.get("signDays", 0) % 7) + 1     # 连续签到
    else:
        S["signDays"] = 1                                   # 断签重新从第 1 天算
    gain = min(ECON["signCap"], ECON["signBase"] + (S["signDays"] - 1) * ECON["signStep"])
    S["coins"] += gain
    S["lastSign"] = today
    add_exp(10)
    if S["signDays"] % 3 == 0:
        S["tickets"] = S.get("tickets", 0) + 1              # 板端保留：每签满 3 天送 1 券
    if S["coins"] > 999999999:
        S["coins"] = 999999999
    W.save()
    return gain


def claim_free():
    """免费券：每 3 个自然日发一次（对齐网页版 claimFree，板端暂无入口）。"""
    S = W.S
    if not W.time_ok():
        return False
    today = W.today_str()
    if S.get("freeDate") == today:
        return False
    S["freeDate"] = today
    now = W.now_ms()
    last = S.get("lastFreeAt", 0) or 0
    if last <= 0 or now - last >= 3 * 86400000:
        S["tickets"] = S.get("tickets", 0) + 1
        S["lastFreeAt"] = now
        W.save()
        return True
    W.save()
    return False


# ---------- 闯关战斗 ----------
BATTLE = None


def stage_info(idx):
    if idx < 0 or idx >= len(STAGES):
        return None
    s = STAGES[idx]
    sc = 1 + (W.S.get("cycle", 1) - 1) * 0.6
    return {"hp": int(s[0] * sc), "atk": int(s[1] * sc),
            "coin": _round(s[2] * sc), "ticket": s[3], "tr": s[4], "param": s[5]}


def start_battle(idx):
    global BATTLE
    dk = deck()
    if not dk or idx < 0 or idx >= len(STAGES):
        return False
    st = stage_info(idx)
    hp = 200 + (W.S.get("level", 1) - 1) * 30 + sum(x[2].get("star", 1) * 60 for x in dk)
    BATTLE = {"stage": idx, "eh": st["hp"], "emax": st["hp"],
              "mh": hp, "mmax": hp, "answers": 0, "combo": 0,
              "maxCombo": 0, "right": 0, "wrong": 0,
              "deckIdx": 0, "q": None, "over": False, "win": False,
              "reason": "", "deck": dk}
    return True


def battle_type():
    st = stage_info(BATTLE["stage"])
    if st["tr"] == "lock":
        # 第3关对齐网页版 lock:cn2en（看汉选英）；第7关网页版是听音锁，板端改成首字母选英
        return "cn2en" if st["param"] == 1 else "spell"
    if st["tr"] == "chaos":
        return QTYPES[random.randrange(3)]
    return QTYPES[BATTLE["answers"] % 3]


def next_battle_q():
    if BATTLE is None or BATTLE["over"]:
        return None
    dk = BATTLE["deck"]
    if not dk:
        return None
    q = None
    for _try in range(len(dk)):
        power, key, rec, w, pack = dk[BATTLE["deckIdx"] % len(dk)]
        BATTLE["deckIdx"] += 1
        q = make_question(key, battle_type(), 0)
        if q:
            q["power"] = power
            BATTLE["answers"] += 1
            BATTLE["q"] = q
            return q
    return None


def answer_battle(correct):
    global BATTLE
    if BATTLE is None or BATTLE["over"] or not BATTLE["q"]:
        return None
    b = BATTLE
    q = b["q"]
    st = stage_info(b["stage"])
    S = W.S
    tr = st["tr"]
    dmg = 0
    back = 0
    if correct:
        b["combo"] += 1
        b["maxCombo"] = max(b["maxCombo"], b["combo"])
        b["right"] += 1
        combo_bonus = 0.32 if tr in ("combo2", "boss") else 0.16
        cmul = 1 + min(b["combo"] - 1, 10) * combo_bonus
        # 羁绊：同包 3 张 +20%，2 张 +10%
        cnt = {}
        for x in b["deck"]:
            pid = x[4]["id"]
            cnt[pid] = cnt.get(pid, 0) + 1
        bond = max(cnt.values()) if cnt else 0
        bm = 1.2 if bond >= 3 else (1.1 if bond == 2 else 1.0)
        avg_r = sum(x[3][2] for x in b["deck"]) / len(b["deck"])
        crit = random.random() < (0.22 if tr == "crit2" else 0.10 + avg_r * 0.04)
        dmg = int(q["power"] * HIT_SCALE * cmul * bm * (1.6 if crit else 1.0))
        if tr == "armor":
            dmg = max(1, dmg - st["param"])
        b["eh"] -= dmg
        S["quizCorrect"] += 1
        if b["combo"] >= 5:
            unlock_ach("combo5")
        if b["combo"] >= 10:
            unlock_ach("combo10")
    else:
        b["combo"] = 0
        b["wrong"] += 1
        # 反击伤害带 ±15% 浮动（网页版 0.85~1.15 倍）
        back = int(st["atk"] * (0.85 + random.random() * 0.3))
        if tr == "rage":
            back = int(back * 1.6)
        b["mh"] -= int(back)
        wrong = S["study"]["wrong"]
        if q["key"] not in wrong:
            wrong.append(q["key"])
        if tr == "vamp":
            b["eh"] = min(b["emax"], b["eh"] + int(back * 0.6))
    S["quizTotal"] += 1
    res = {"dmg": dmg, "back": int(back), "combo": b["combo"], "over": False}
    if b["eh"] <= 0:
        b["over"] = True
        b["win"] = True
        res["over"] = True
        first = b["stage"] >= S.get("stage", 0)
        coin = st["coin"] if first else int(st["coin"] * 0.15)
        S["coins"] += coin
        if st["ticket"] and first:
            S["tickets"] += st["ticket"]
        if first:
            S["stage"] = b["stage"] + 1
        add_exp(coin)
        if b["stage"] == 0:
            unlock_ach("clear")
        if b["wrong"] == 0:
            unlock_ach("flawless")
        if S["stage"] >= len(STAGES):
            unlock_ach("cycle2")
        if S["coins"] > 999999999:
            S["coins"] = 999999999
        res["coin"] = coin
        res["ticket"] = st["ticket"]
    elif b["mh"] <= 0 or b["answers"] >= MAX_BATTLE_Q:
        b["over"] = True
        b["win"] = False
        b["reason"] = "limit" if b["answers"] >= MAX_BATTLE_Q else "dead"
        res["over"] = True
    W.save()
    return res
