# -*- coding: utf-8 -*-
"""生成板端中文点阵字串表 wp_text.py（GB2312 hex，避开 MicroPython 无 GB2312 编解码）。"""
import os

BASE = os.path.dirname(os.path.abspath(__file__))

TEXT = {
    "title": "上头单词",
    "home": "首页", "packs": "卡包", "codex": "图鉴", "study": "背诵",
    "battle": "闯关", "system": "系统",
    "up": "上", "down": "下", "ok": "确定", "back": "返回", "exit": "退出",
    "sign": "签到", "sign_done": "今日已签到", "draw": "开包", "ten": "十连",
    "shake": "摇一摇开包", "loading": "加载词库中", "ready": "准备好了",
    "coin": "金币", "ticket": "券", "lv": "等级", "pity": "保底还差",
    "next": "下一步", "stats": "战绩", "ach": "成就", "help": "说明",
    "master0": "生卡", "master1": "见习", "master2": "熟卡", "master3": "精通",
    "rar0": "普通", "rar1": "稀有", "rar2": "史诗", "rar3": "传说",
    "en2cn": "看英选汉", "cn2en": "看汉选英", "spell": "首字母选英",
    "right": "答对", "wrong": "答错", "combo": "连击", "crit": "暴击",
    "upgrade": "升星", "redeem": "兑换", "frag": "碎片", "wrongbook": "错词本",
    "win": "闯关成功", "lose": "挑战失败", "limit": "战力不足",
    "reward": "奖励", "again": "再战", "continue": "继续", "backhome": "回首页",
    "notime": "未校时", "timeok": "已校时", "syncing": "校时中",
    "ap": "配置热点", "import": "导入进度码", "export": "复制进度码",
    "sound": "音效", "reset": "恢复出厂", "wifi": "配网",
    "owned": "拥有", "mastered": "掌握", "stars": "星",
    "stage": "关", "word": "词", "pack": "包", "pityleft": "抽",
    "hp": "血", "atk": "攻", "boss": "关底",
    "new": "新卡", "dup": "重复", "legend_hit": "传说降临",
    "sign_gain": "签到获得", "offline": "离线收益", "faded": "卡片遗忘",
    "poke": "戳我", "poke_tip": "按D戳我",
    "shake_tip": "摇一摇开包", "shake_home": "卡包内摇一摇", "c_open": "按C也能开", "not_open": "暂未开放",
    "no_voice": "纯离线版", "tips": "A上 B下 C确定 D返回",
    "wrong_tip": "答错的词会进错词本", "study_done": "本轮完成",
    "deck_short": "先背熟卡才能出战", "stage_lock": "通关前一关解锁",
    "free_ticket": "每日免费券", "claim": "领取",
    "rare_tip": "稀有度=词频", "diff_tip": "越难回报越高",
    "saving": "保存中", "error": "出错了",
    "shi": "释", "open_again": "再开",
    "epic_hit": "史诗到手", "heng": "夯爆了！", "youdian": "有点东西",
    "flip": "翻卡", "flip_all": "全翻", "take": "收下",
    "toast_coin": "金币不足", "toast_up": "升星成功", "toast_frag": "碎片不足",
}

# 星星 36 句骚话中的短句（选 12 句上板，其余可扩充）
QUIPS = [
    "再戳我就上头了", "背单词也能变强", "生卡不背不能打",
    "抽卡是遇见", "背会才叫拥有", "传说词最该学",
    "答对才砍得动", "连击越高越疼", "错词本是仇人录",
    "七天不复习会忘", "签到别断呀", "摇一摇有惊喜",
]


def gbk(s):
    return s.encode("gb2312").hex()


def main():
    lines = [
        "# -*- coding: utf-8 -*-",
        "# 自动生成，勿手改；来源 build_text.py",
        "import ubinascii",
        "",
        "T = {",
    ]
    for k, v in TEXT.items():
        lines.append('    "%s": ubinascii.unhexlify("%s"),' % (k, gbk(v)))
    lines.append("}")
    lines.append("")
    lines.append("QUIPS = (")
    for q in QUIPS:
        lines.append('    ubinascii.unhexlify("%s"),' % gbk(q))
    lines.append(")")
    lines.append("")
    path = os.path.join(BASE, "wp_text.py")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))
    print("wp_text.py:", len(TEXT), "条文本 +", len(QUIPS), "句彩蛋")


if __name__ == "__main__":
    main()
