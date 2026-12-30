# -*- coding: utf-8 -*-
"""把「上头单词」装到 AlphaPi One S（默认串口 COM7，可用环境变量 MP_PORT 覆盖）。不传 --fresh 时保留 /wp_save.json 存档。

2026-12-29：mpremote 1.29 的 `fs cp` 在本机 USB-CDC 上会静默丢字节（曾把 6 个词包 bin
截短 16~35 字节，导致背诵页出现空选项）。现在每个文件传完都做「长度 + CRC32」校验，
不一致的自动用 raw REPL + base64 分块重传并复验，直到全部一致。
"""
import base64
import binascii
import glob
import os
import subprocess
import sys
import time

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALPHA = os.path.dirname(BASE)
# 兼容两种目录结构：本地工程（AlphaPi/20-源码/apps + 20-源码/assets/fonts）
# 与公开仓库（alphapi/lib + alphapi/assets/fonts）
APPS = os.path.join(ALPHA, "20-源码", "apps")
if not os.path.isdir(APPS):
    APPS = os.path.join(ALPHA, "lib")
FONTS = os.path.join(ALPHA, "20-源码", "assets", "fonts")
if not os.path.isfile(os.path.join(FONTS, "HZK16")):
    FONTS = os.path.join(ALPHA, "assets", "fonts")
SRC = os.path.join(BASE, "20-源码")
WP = os.path.join(BASE, "30-素材", "wp")
SFX = os.path.join(BASE, "30-素材", "sfx")
PORT = os.environ.get("MP_PORT", "COM7")
for _a in sys.argv[1:]:          # 也支持 `python install.py COM3` 这种位置参数传串口
    if not _a.startswith("-"):
        PORT = _a
        break
PY = sys.executable

LIB_FILES = ["_board.py", "_ui.py", "_font6x12.py", "_font7.py", "_font12.py",
             "_zh.py", "_zhstr.py"]
APP_FILES = ["wp_data.py", "wp_game.py", "wp_save.py", "wp_text.py", "wp_ui.py"]
# 2026-12-30 启动提速：这几个纯逻辑模块用 mpy-cross 1.19.1 预编译成 .mpy 上传
# （板上实测 import 累计 5.3s，其中 wp_ui 2.6s / wp_game 1.4s）。MicroPython 1.19.1
# 在 .py 与 .mpy 并存时优先加载 .py，所以上传后要删掉板上的同名旧 .py。
# 加 --py-only 可退回纯 .py 部署（会删掉板上的 .mpy）。
MPY_APP = ["wp_data", "wp_game", "wp_save", "wp_text", "wp_ui"]
MPY_LIB = ["_board", "_ui", "_font6x12", "_font7", "_font12", "_zh", "_zhstr"]
MPY_FILES = MPY_APP + MPY_LIB
MPY_DIR = os.path.join(SRC, "mpy_build")
MPY_CROSS = os.path.join(SRC, "tools", "mpy-cross.exe")
# 2026-12-29 音效 12 → 7：去掉 flip / coin / up / poke / sign
SFX_NAMES = ["open", "epic", "legend", "right", "wrong", "win", "lose"]
CHUNK = 1024        # 分块重传时每块字节数（base64 后约 1.4KB 文本）


def mpremote(*args, retry=4):
    cmd = [PY, "-I", "-m", "mpremote", "connect", PORT] + list(args)
    for i in range(retry):
        p = subprocess.run(cmd, capture_output=True, text=True)
        if p.returncode == 0:
            return True, p.stdout.strip()
        time.sleep(0.4)
    return False, (p.stdout + p.stderr).strip()


def sfx_items():
    """每个音效独立目录 /snd/<name>/tech.dat：playSound 只认 tech/right/wrong 三个槽
    且按当前工作目录找文件，所以统一叫 tech.dat、靠切目录选择音效。"""
    out = []
    for name in SFX_NAMES:
        out.append((os.path.join(SFX, name + ".dat"), ":/snd/%s/tech.dat" % name))
    return out


def build_mpy():
    """用 mpy-cross 1.19.1 把 MPY_FILES 编译到 20-源码/mpy_build/，返回 {name: 本地 .mpy 路径}。
    没放 tools/mpy-cross.exe 时返回 {}：调用方自动退回纯 .py 部署（功能不受影响，只是启动慢约 2s）。"""
    if not os.path.isfile(MPY_CROSS):
        print("INFO 未找到 tools/mpy-cross.exe，本次按纯 .py 部署（放上 MicroPython 1.19.1 的 "
              "mpy-cross.exe 可启用 .mpy 提速）", flush=True)
        return {}
    os.makedirs(MPY_DIR, exist_ok=True)
    out = {}
    for name in MPY_FILES:
        src = os.path.join(APPS if name in MPY_LIB else SRC, name + ".py")
        dst = os.path.join(MPY_DIR, name + ".mpy")
        p = subprocess.run([MPY_CROSS, "-o", dst, src], capture_output=True, text=True)
        if p.returncode != 0 or not os.path.isfile(dst):
            print("MPY COMPILE FAIL", name, (p.stdout + p.stderr)[:300], flush=True)
            sys.exit(1)
        out[name] = dst
    return out


def items(use_mpy=True, mpy_paths=None):
    # 设备路径必须带 ":" 前缀（:/xxx），否则 mpremote 在 Windows 下会当成本地路径
    out = [(os.path.join(FONTS, "HZK16"), ":/HZK16")]
    if mpy_paths is None:
        mpy_paths = build_mpy() if use_mpy else {}
    for f in LIB_FILES:
        name = f[:-3]
        if use_mpy and name in mpy_paths:
            out.append((mpy_paths[name], ":/" + name + ".mpy"))
        else:
            out.append((os.path.join(APPS, f), ":/" + f))
    for f in APP_FILES:
        name = f[:-3]
        if use_mpy and name in mpy_paths:
            out.append((mpy_paths[name], ":/" + name + ".mpy"))
        else:
            out.append((os.path.join(SRC, f), ":/" + f))
    out.append((os.path.join(SRC, "main.py"), ":/main.py"))
    out.append((os.path.join(BASE, "30-素材", "splash", "wp_splash.bin"), ":/wp_splash.bin"))
    out.append((os.path.join(WP, "manifest.json"), ":/manifest.json"))
    for f in sorted(glob.glob(os.path.join(WP, "p_*.bin"))):
        out.append((f, ":/" + os.path.basename(f)))
    out += sfx_items()
    return out


def local_crc(path):
    data = open(path, "rb").read()
    return len(data), binascii.crc32(data) & 0xFFFFFFFF


def remote_stat(remotes):
    """一次 exec 批量取远端文件 (size, crc32)；返回 {remote: (size, crc)}，失败的值为 None。"""
    code = (
        "import os,ubinascii\n"
        "_ps=@PS@\n"
        "for _p in _ps:\n"
        " try:\n"
        "  _f=open(_p,'rb');_c=0\n"
        "  while True:\n"
        "   _b=_f.read(2048)\n"
        "   if not _b: break\n"
        "   _c=ubinascii.crc32(_b,_c)\n"
        "  _f.close()\n"
        "  print('R %d %d' % (os.stat(_p)[6], _c))\n"
        " except Exception as _e:\n"
        "  print('R -1 -1')\n"
    ).replace("@PS@", repr(list(remotes)))
    ok, out = mpremote("exec", code)
    res = {}
    vals = []
    for ln in out.splitlines():
        ln = ln.strip()
        if ln.startswith("R "):
            parts = ln.split()
            if len(parts) == 3:
                try:
                    vals.append((int(parts[1]), int(parts[2])))
                except Exception:
                    vals.append((-1, -1))
    if len(vals) != len(remotes):
        return None
    for r, v in zip(remotes, vals):
        res[r] = None if v[0] < 0 else v
    return res


class _Raw:
    """极简 raw REPL 客户端（只依赖 pyserial）：用来做逐块确认的可靠上传。"""

    def __init__(self, port):
        import serial
        last = None
        for _ in range(8):
            try:
                self.ser = serial.Serial(port, 115200, timeout=0.02, write_timeout=20)
                break
            except Exception as e:      # 端口可能还被上一个 mpremote 占着
                last = e
                time.sleep(0.5)
        else:
            raise last
        self.rx = b""
        self.ser.reset_input_buffer()
        self.ser.write(b"\r\x03\x03")
        time.sleep(0.15)
        self.ser.reset_input_buffer()
        self.ser.write(b"\x01")
        self._until(b"raw REPL; CTRL-B to exit\r\n>", 5)
        self.ser.reset_input_buffer()

    def _until(self, marker, timeout=10.0):
        t0 = time.time()
        while marker not in self.rx:
            b = self.ser.read(4096)
            if b:
                self.rx += b
            elif time.time() - t0 > timeout:
                raise TimeoutError("wait %r" % (marker,))
        i = self.rx.index(marker) + len(marker)
        out = self.rx[:i]
        self.rx = self.rx[i:]
        return out

    def exec(self, code):
        self.ser.write(code.encode("utf-8") + b"\x04")
        buf = self._until(b"\x04")
        out = buf[2:-1] if buf.startswith(b"OK") else buf[:-1]
        st = self._until(b"\x04>")[:-2]
        return out.decode("utf-8", "replace"), st.decode("utf-8", "replace")

    def close(self):
        try:
            self.ser.write(b"\x03\x03")
        except Exception:
            pass
        try:
            self.ser.close()
        except Exception:
            pass


def raw_upload(remote, data, exp_crc):
    """分块上传并逐块确认，最后在板上校验长度 + CRC32。"""
    try:
        raw = _Raw(PORT)
    except Exception as e:
        print("  raw upload unavailable: %s" % e, flush=True)
        return False
    try:
        raw.exec("import ubinascii")
        out, st = raw.exec("f=open('%s','wb')" % remote)
        if st.strip():
            print("  open fail:", st.strip()[:200], flush=True)
            return False
        off = 0
        while off < len(data):
            part = data[off:off + CHUNK]
            b64 = base64.b64encode(part).decode("ascii")
            out, st = raw.exec("f.write(ubinascii.a2b_base64('%s'))" % b64)
            if st.strip():
                print("  write fail @%d:" % off, st.strip()[:200], flush=True)
                return False
            off += len(part)
        raw.exec("f.close()")
        out, _ = raw.exec("print(os.stat('%s')[6])" % remote)
        out2, _ = raw.exec(
            "_c=0\n_f=open('%s','rb')\nwhile True:\n _b=_f.read(2048)\n if not _b: break\n"
            " _c=ubinascii.crc32(_b,_c)\n_f.close()\nprint(_c)\n" % remote)
        try:
            got_len = int(out.strip().split()[-1])
        except Exception:
            got_len = -1
        got_crc = out2.strip().split()[-1] if out2.strip() else ""
        return got_len == len(data) and got_crc == str(exp_crc)
    except Exception as e:
        print("  raw upload error: %s" % e, flush=True)
        return False
    finally:
        raw.close()


def verify_and_repair(lst):
    """校验本次上传的每个文件（长度 + CRC32）；不一致的用分块 raw 上传修复。返回失败列表。"""
    remotes = [r[1:] for _, r in lst]
    print("verify %d files ..." % len(remotes), flush=True)
    rs = remote_stat(remotes)
    if rs is None:
        print("  WARN: cannot read remote stats, skip verify", flush=True)
        return []
    bad = []
    for local, r in lst:
        exp = local_crc(local)
        got = rs.get(r[1:])
        if got != exp:
            bad.append((local, r, exp, got))
    if not bad:
        print("verify OK: all %d files match (size+crc32)" % len(remotes), flush=True)
        return []
    for local, r, exp, got in bad:
        print("MISMATCH %s  exp %s got %s -> raw re-upload" % (r, exp, got), flush=True)
        data = open(local, "rb").read()
        if not raw_upload(r[1:], data, exp[1]):
            real = remote_stat([r[1:]])
            print("  retry fs cp", flush=True)
            mpremote("fs", "rm", r, retry=1)
            mpremote("fs", "cp", local, r)
            if not raw_upload(r[1:], data, exp[1]):
                print("  FAIL %s still mismatched: %s" % (r, real), flush=True)
    # 复查
    rs2 = remote_stat(remotes)
    fails = []
    if rs2 is not None:
        for local, r in lst:
            if rs2.get(r[1:]) != local_crc(local):
                fails.append(r)
    if fails:
        print("VERIFY FAILED:", fails, flush=True)
    else:
        print("verify OK after repair: all %d files match" % len(remotes), flush=True)
    return fails


def clean_stale_sfx():
    """删掉 /snd 下已不在 SFX_NAMES 里的旧音效目录（如精简掉的 flip/coin/up/poke/sign）。"""
    code = (
        "import os\n"
        "_keep=%r\n"
        "def _rm(p):\n"
        " try:\n"
        "  for _f in os.listdir(p):\n"
        "   os.remove(p+'/'+_f)\n"
        "  os.rmdir(p)\n"
        " except Exception:\n"
        "  pass\n"
        "try:\n"
        " for _n in os.listdir('/snd'):\n"
        "  if _n not in _keep:\n"
        "   _rm('/snd/'+_n)\n"
        "except Exception:\n"
        " pass\n"
    ) % (tuple(SFX_NAMES),)
    mpremote("exec", code)


def clean_old_modules(use_mpy=True):
    """删掉板上与本次部署格式冲突的旧模块：用 .mpy 时删同名 .py（否则 .py 优先被加载），
    退回 --py-only 时删 .mpy。"""
    rm = []
    for name in MPY_FILES:
        rm.append("/%s.%s" % (name, "py" if use_mpy else "mpy"))
    code = (
        "import os\n"
        "_ps=%r\n"
        "for _p in _ps:\n"
        " try:\n"
        "  os.remove(_p)\n"
        " except Exception:\n"
        "  pass\n"
    ) % (rm,)
    mpremote("exec", code)


def main():
    fresh = "--fresh" in sys.argv
    check = "--check" in sys.argv
    mpy_paths = build_mpy() if "--py-only" not in sys.argv else {}
    use_mpy = bool(mpy_paths)
    lst = items(use_mpy, mpy_paths)
    if fresh and not check:
        mpremote("fs", "rm", "/wp_save.json", retry=1)
    if check:
        ok, out = mpremote("fs", "ls", "/wp")
        print(out)
        return
    src_only = "--src-only" in sys.argv
    with_sfx = "--sfx" in sys.argv
    if src_only:
        mods = [f[:-3] for f in LIB_FILES + APP_FILES]
        keep = set(":/%s.%s" % (n, "mpy" if (use_mpy and n in MPY_FILES) else "py")
                   for n in mods)
        keep.add(":/main.py")
        keep.add(":/wp_splash.bin")
        if with_sfx:
            keep |= set(remote for _, remote in sfx_items())
        lst = [x for x in lst if x[1] in keep]
    # 音效目录先建好（已存在会报错，忽略即可）
    if any(r.startswith(":/snd/") for _, r in lst):
        mpremote("fs", "mkdir", ":/snd", retry=1)
        for _, r in lst:
            if r.startswith(":/snd/"):
                mpremote("fs", "mkdir", r[:-len("/tech.dat")], retry=1)
    n = 0
    for local, remote in lst:
        if not os.path.isfile(local):
            print("MISS", local, flush=True)
            continue
        ok, out = mpremote("fs", "cp", local, remote)
        if not ok:
            print("FAIL", remote, out[:300], flush=True)
            sys.exit(1)
        n += 1
        print("%3d/%d  %s  %d B" % (n, len(lst), remote, os.path.getsize(local)), flush=True)
    if any(r.startswith(":/snd/") for _, r in lst):
        clean_stale_sfx()
    fails = verify_and_repair(lst)
    if fails:
        sys.exit(1)
    clean_old_modules(use_mpy)
    ok, out = mpremote("reset", retry=2)
    print("all ok: %d files" % n, "board rebooted" if ok else "reset failed", flush=True)


if __name__ == "__main__":
    main()
