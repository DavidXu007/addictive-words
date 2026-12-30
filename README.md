# 上头单词（Addictive Words）

把「背单词」包装成**抽卡游戏**的独立小游戏：抽到的卡是生卡、战力为 0，必须去「背诵」答对才能练成熟卡，再用熟卡答题闯关。学习是变强的唯一路径。

同一套玩法有三个端（都在本仓库里）：

| 端 | 位置 | 说明 |
|---|---|---|
| **网页版**（主力） | `web/` | 纯静态、零依赖、无联网；手机/电脑浏览器直接玩，也可打包成单个 HTML 文件分发 |
| **微信小程序** | `miniprogram/` | 原生小程序，本地存储、无云服务；用微信开发者工具导入即可（已去掉统计依赖，AppID 为占位值） |
| **AlphaPi One S 板载版** | `alphapi/` | 160×128 四键掌机离线版，MicroPython，11 个词包 24,246 词全量落板，进度码与网页版互通 |

> 许可：**PolyForm Noncommercial 1.0.0** —— 个人学习、实验、爱好项目等非商业用途可自由使用和修改；**禁止任何商业用途、售卖、付费分发或盈利**，详见 [LICENSE](LICENSE)。

> **直接下载**：到 [Releases](https://github.com/DavidXu007/addictive-words/releases/latest) 下载：`addictive-words-web-v1.0.html`（网页单文件，双击即玩）、`addictive-words-board-v1.0.zip`（AlphaPi 板载版）、`addictive-words-miniprogram-v1.0.zip`（小程序源码）。

> **更新记录**：见 [CHANGELOG.md](CHANGELOG.md)（每次改动的时间、原因与验证）。

---

## 由来

想让背单词变成一件「会惦记着来打卡」的事。面向全年龄，用抽卡来包装：抽卡的积攒和运气让人想再抽一张，但抽到的只是生卡，得背下来才能变强，再拿熟卡去答题打怪、闯关。界面走卡通风格，同一套玩法做了板子、网页、小程序三个端；板子端还加了些手机才有的玩法，比如摇一摇开卡包。

---

## 界面预览

**网页版**

| 首页 | 卡包 | 背诵 |
|---|---|---|
| ![首页](docs/images/web_home.png) | ![卡包](docs/images/web_packs.png) | ![背诵](docs/images/web_study.png) |

| 图鉴 | 闯关 |
|---|---|
| ![图鉴](docs/images/web_codex.png) | ![闯关](docs/images/web_battle.png) |

**AlphaPi One S 板载版**（160×128 实机/仿真渲染）

| 首页 | 卡包 | 关卡地图 |
|---|---|---|
| ![板载首页](docs/images/board_home.png) | ![板载卡包](docs/images/board_packs.png) | ![板载关卡](docs/images/board_stage.png) |

| 开包翻卡 | 传说卡面 |
|---|---|
| ![开包](docs/images/board_open.png) | ![传说卡](docs/images/board_card.png) |

| 开机封面（开机约 5 秒出现，盖住后面几秒的加载黑屏） |
|---|
| ![开机封面](docs/images/board_splash.png) |

---

## 玩法

- **稀有度 = 词频**：越冷僻的词稀有度越高（普通 / 稀有 / 史诗 / 传说）。
- **卡包分档**：6 个考试包（中考 / 高考 / 四六级 / 考研 / 雅思托福 / GRE）+ 5 个主题包（影视 / 歌词 / 极客 / 美食 / 俚语），共 11 包。
- **抽到 ≠ 拥有**：抽到的是生卡；去「背诵」页答对，按掌握度 生卡 → 见习 → 熟卡 → 精通 逐级升级后才真正拥有。
- **闯关 = 答题对决**：出战卡组轮流出题，每答对一题当前这张卡才出手一次；伤害 = 战力 × 1.6 × 连击倍率 × 羁绊 × 暴击。连对叠连击（每连 +16%，上限 +160%），答错断连击并挨打；10 关各有机制（反击、锁题型、回血、暴击翻倍、BOSS…）。
- **完整循环**：开包（遇见词）→ 背诵（练级）→ 熟卡出战 → 答题闯关（答对才出手）→ 拿金币/券 → 再开包。
- **进度码**：`STUDY1.` 开头的字符串可在网页版、小程序、板载版之间导入导出存档，进度互通。
- **零后端**：存档全部在浏览器 `localStorage` / 板子 `/wp_save.json`，不登录、不联网、无广告、无统计。

网页版详细机制与数值见 `web/game.js` 与 `web/style.css`；板载版数值与机制对齐网页版（详见 `alphapi/60-上头单词/20-源码/wp_game.py` 与 `wp_text.py` 等源文件）。

---

## 目录结构

```
addictive-words/
├── web/                           # 网页版（纯静态）
│   ├── index.html
│   ├── style.css
│   ├── game.js                    # 全部玩法逻辑（约 1260 行）
│   ├── data/packs.js              # 11 个词包（约 1.4MB，页面直接引用）
│   ├── data/build_packs.py        # 由 ECDICT 生成 packs.js 的脚本（需自备 ecdict.csv）
│   ├── build_single.py            # 打包成单个 HTML：上头单词.html
│   ├── test_logic.js              # Node 逻辑测试（93 项）
│   └── sim_balance.js             # 数值/经济平衡模拟
├── miniprogram/                   # 微信小程序版
│   ├── app.js / app.json / app.wxss
│   ├── pages/{today,cards,study,battle,index}/
│   ├── components/ custom-tab-bar/
│   ├── core/{game,codec,qview}.js # 玩法核心 + 进度码编解码 + 题目视图
│   ├── data/packs.js
│   ├── assets/                    # 图标与封面
│   └── project.config.json        # appid 为占位 touristappid，导入后换成自己的
├── alphapi/                       # AlphaPi One S 板载版（MicroPython）
│   ├── lib/                       # 板级公共库：_board/_ui/_zh/_zhstr/_font6x12/_font7/_font12
│   ├── assets/fonts/HZK16         # 中文字库
│   └── 60-上头单词/
│       ├── 20-源码/
│       │   ├── main.py            # 入口：页面状态机与主循环（首页/卡包/开包/背诵/图鉴/闯关/系统）
│       │   ├── wp_data.py         # 词库随机读、稀有度分桶、查词缓存
│       │   ├── wp_game.py         # 抽卡、掌握度、出题、背诵、10 关战斗、签到、成就
│       │   ├── wp_save.py         # 存档 / 时间状态机 / RTC 校时 / 进度码
│       │   ├── wp_ui.py           # 三区框架、组件、星星吉祥物、中文折行、音效队列
│       │   ├── wp_text.py         # 中文点阵字串表（生成物）
│       │   ├── build_dict.py      # 网页版 packs.js → 板载定长词库 bin + manifest
│       │   ├── build_text.py      # 生成 wp_text.py
│       │   ├── build_sfx.py       # 方波合成 7 个板载音效
│       │   ├── build_splash.py    # 生成 160×128 开机封面 wp_splash.bin（需 Pillow）
│       │   ├── tools/             # 可选：放 mpy-cross.exe（MicroPython 1.19.1，见下）
│       │   └── install.py         # mpremote 装机脚本（CRC32 校验重传 + .mpy 预编译，可自动回退 .py）
│       └── 30-素材/
│           ├── wp/                # 11 个 p_<id>.bin 词包 + manifest.json（已生成，可直接装）
│           ├── splash/            # 开机封面 wp_splash.bin（160×128 RGB565 大端，已生成）
│           └── sfx/               # 7 个音效 dat（open/epic/legend/right/wrong/win/lose）
├── docs/images/                   # 截图
├── README.md  LICENSE  .gitignore  .gitattributes
```

---

## 网页版：运行与构建

```bash
# 直接玩：双击 web/index.html；或起个静态服务器
cd web && python -m http.server 8000     # 打开 http://localhost:8000

# 单文件版（CSS + 词库 + 逻辑全部内联，约 1.5MB，拷走/发给别人双击即玩）
cd web && python build_single.py         # 生成 web/上头单词.html

# 逻辑测试（需要 Node.js）
cd web && node test_logic.js             # 93 passed, 0 failed
node sim_balance.js                      # 经济/平衡模拟
```

> 微信里直接打开本地 `.html` 文件只会走文件预览器（不执行脚本），要分享请部署成 HTTPS 静态站点（GitHub Pages / 任意静态托管），或让对方在浏览器打开。`index.html` 的 `og:image` / `og:url` 里是占位域名 `https://your-domain.example/`，部署后替换成自己的域名即可。

词库重新生成（可选）：`data/build_packs.py` 需要同目录放一份 [ECDICT](https://github.com/skywind3000/ECDICT) 的 `ecdict.csv`（约 60MB，不随仓库提供），运行后生成 `data/packs.js`。

## 微信小程序：运行

1. 用微信开发者工具导入 `miniprogram/` 目录；
2. 在 `project.config.json` 里把 `"appid": "touristappid"` 换成你的小程序 AppID（或使用测试号）；
3. 编译预览。全部逻辑在 `core/game.js`，数据在本地存储，不依赖任何云服务/网络请求。

## AlphaPi One S 板载版：安装

硬件：AlphaPi One S（ESP32-S2R2 / 160×128 ST7789 / A·B·C·D 四键），MicroPython 1.19.1。
按键：A 上 / B 下 / C 确定 / D 返回；长按 D 2 秒进系统菜单；在「卡包页 → C 进入的等待页」用力来回摇一摇开包。

```bash
pip install mpremote pyserial
cd alphapi/60-上头单词/20-源码
MP_PORT=COM7 python install.py         # 串口按实际改；保留板上存档
MP_PORT=COM7 python install.py --fresh # 顺便清空存档
```

`install.py` 会依次上传 `/HZK16`、`alphapi/lib/*.py`、`wp_*.py`、`main.py`、`/wp_splash.bin`、`manifest.json`、11 个词包和 7 个音效，每个文件都做长度 + CRC32 校验（mpremote 的 `fs cp` 在 USB-CDC 上偶发丢字节，校验不一致会自动用 raw REPL 分块重传）。

**启动提速（可选，.mpy 预编译）**：MicroPython 1.19.1 直接跑 12 个模块的 `.py` 约 5.3s（`wp_ui` 2.6s / `wp_game` 1.4s）。把对应版本的 `mpy-cross.exe`（MicroPython **v1.19.1**，mpy v6，官方工具）放到 `alphapi/60-上头单词/20-源码/tools/mpy-cross.exe`，`install.py` 会自动把它编译到 `20-源码/mpy_build/` 并上传 `.mpy`，import 降到约 3.0s；没放该工具时自动退回纯 `.py` 部署（功能完全一样，只是启动慢约 2s），加 `--py-only` 可强制纯 `.py`。注意两点：MicroPython 1.19.1 里 `.py` 优先于 `.mpy`，所以脚本校验完会删掉板上同名旧 `.py`；入口 `main.py` 必须保持 `.py`（`.mpy` 入口的 `__name__` 不是 `__main__`，不会进主循环）。

**开机封面**：`main.py` 在 `_board` 就绪后立刻读取 `/wp_splash.bin` 上屏（160×128 RGB565 大端，40KB），盖住后面约 5 秒的模块加载 + 读档黑屏；文件缺失时退回纯天蓝屏。3 号板实测：上电约 3.5s 进入 `main.py`、约 4.9s 出封面、约 10.5s 首页接管并**立即响应按键**（音频预热 `audio_warm()` 放在首帧首页之前，所以首页出现前不会再出现「首页已显示但按键没反应、还闪黑」的窗口；厂商 `forTeach231128` 导入 3~4s，波动大，完全就绪约 15s）。

**按键响应**：主循环 6ms 轮询一次按键。提示条/语录（首页 D 签到、彩蛋语录）只是底部浮层，按任意键时先关浮层、这一下照常生效（不再吞掉第一下按键）；首页上下切菜单只局部重画菜单行（约 58ms/帧），金币/券/签到等变化才整帧重建缓存。

重新生成板端词库 / 字串 / 音效 / 封面（可选）：

```bash
python build_dict.py     # 读取 ../../../web/data/packs.js → 30-素材/wp/p_*.bin + manifest.json
python build_text.py     # 生成 wp_text.py
python build_sfx.py      # 重新合成 30-素材/sfx/*.dat
python build_splash.py   # 生成 30-素材/splash/wp_splash.bin + 3x 预览（需 Pillow 与 HZK16）
```

---

## 版权与数据来源

- 代码、UI、文案、板端移植：Copyright (c) 2026 DavidXu007，采用 **PolyForm Noncommercial License 1.0.0**（非商业使用/修改允许，商业用途需授权）。
- 词库数据 `data/packs.js` 由开源词典项目 **ECDICT**（https://github.com/skywind3000/ECDICT ，MIT License）的词条与词频数据整理生成，遵循其 MIT 许可与署名要求；例句/释义为程序裁剪后的简短释义。
- 视觉风格（马里奥卡通风）为原创绘制；未使用任何受版权保护的游戏素材或商标。
