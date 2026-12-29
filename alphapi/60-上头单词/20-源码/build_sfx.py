# -*- coding: utf-8 -*-
"""生成上头单词的板载音效：方波合成（对齐网页版 game.js sfx 的音符序列）。

板子实测：playSound() 忽略 WAV 头，固定 24000Hz / 8bit 无符号单声道播放，
且开头约 60ms 会被吞掉。所以所有音效统一 24kHz/8bit/mono，前面补 LEAD 毫秒静音。
playSound 只认 right/wrong/tech 三个文件名且按当前工作目录找文件，所以每个音效放到
各自目录里、文件名都叫 tech.dat，播放时 chdir 进去（见 wp_ui.sfx 与 install.py）。

用法：python -I 20-源码/build_sfx.py
"""
import os
import wave

RATE = 24000
LEAD = 60            # ms，补偿开头被吞掉的部分
AMP = 70             # 方波幅度（0~127），约中等音量
DST = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                   "30-素材", "sfx")

# (频率Hz, 起始ms, 时长ms, 波形) —— 波形 q=方波 s=锯齿
# 音符序列来自网页版 game.js 的 sfx()；板端 playSound 是同步阻塞的（阻塞≈文件时长），
# 所以把音符时长压短：单个音效 0.19~0.55s，避免动画/操作被音效拖太久。
SOUNDS = {
    # 开包相关：爆开 + 稀有度揭晓（史诗/传说）
    "open":  [(523, 0, 60, "q"), (784, 55, 95, "q")],
    "epic":  [(523, 0, 65, "q"), (659, 65, 65, "q"), (880, 130, 130, "q")],
    "legend": [(523, 0, 65, "q"), (659, 65, 65, "q"), (784, 130, 65, "q"),
               (1047, 195, 70, "q"), (1319, 265, 70, "q"), (1568, 335, 140, "q")],
    # 答题 / 战斗反馈
    "right": [(659, 0, 60, "q"), (880, 60, 110, "q")],
    "wrong": [(300, 0, 90, "s"), (220, 95, 130, "s")],
    "win":   [(523, 0, 65, "q"), (659, 65, 65, "q"), (784, 130, 65, "q"),
              (1047, 195, 70, "q"), (1319, 265, 130, "q")],
    "lose":  [(330, 0, 110, "s"), (262, 115, 115, "s"), (196, 235, 160, "s")],
}


def synth(seq):
    end = max(s + d for _, s, d, _ in seq)
    total = int((LEAD + end + 12) * RATE / 1000)
    buf = bytearray([128] * total)
    lead = int(LEAD * RATE / 1000)
    for freq, start, dur, wave_type in seq:
        s0 = lead + int(start * RATE / 1000)
        n = int(dur * RATE / 1000)
        half = RATE / (2.0 * freq)
        for k in range(n):
            ph = k % int(half) / half if half >= 1 else 0.0
            env = 1.0
            # 起音 4ms 淡入、收音 18ms 线性淡出，避免爆音
            if k < 96:
                env = k / 96.0
            elif n - k < 432:
                env = (n - k) / 432.0
            if wave_type == "q":
                v = AMP if ph < 0.5 else -AMP
            else:
                v = int(AMP * (2 * ph - 1))
            x = 128 + int(v * env)
            if x < 8:
                x = 8
            elif x > 247:
                x = 247
            buf[s0 + k] = x
    return bytes(buf)


def main():
    if not os.path.isdir(DST):
        os.makedirs(DST)
    total = 0
    for name, seq in sorted(SOUNDS.items()):
        data = synth(seq)
        path = os.path.join(DST, name + ".dat")
        w = wave.open(path, "wb")
        w.setnchannels(1)
        w.setsampwidth(1)
        w.setframerate(RATE)
        w.writeframes(data)
        w.close()
        total += len(data)
        print("%-7s %5d B  %.0f ms" % (name, len(data), len(data) * 1000.0 / RATE))
    print("total %d B in %s" % (total, DST))


if __name__ == "__main__":
    main()
