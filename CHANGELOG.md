# 更新记录（CHANGELOG）

本项目每次改动都按「日期 + 一句话标题 + 改动点 / 原因 / 验证」记录。仓库提交信息（commit message）同步遵循
「`type(scope): 中文摘要` + 正文分条列出改了什么、为什么、怎么验证」的格式。

## 2026-12-30 · 按键响应修复（AlphaPi 板载版）

- **首页出来后按 B 没反应、还闪一下黑屏**：`run()` 里把 `audio_warm()` 从首帧之后前移到首帧之前。
  音频预热（`import protocol` 1~2s + `import forTeach231128` 3~4s）期间不再冻住按键轮询；
  阻塞时屏上仍是开机封面，预热完才画首页，首页一出现即可操作（板端日志 `HOME → LOOP` 331ms）。
- **提示条/语录吞掉第一下按键**：主循环里 `TOAST / QUIP` 显示期间按任意键只关浮层并 `continue`，
  导致「按上下没反应、再按一下才动」。改为关浮层后这一下照常生效；主循环轮询间隔 10ms → 6ms。
- **首页上下切菜单整帧重建缓存**：拆出 `_home_row()`，只有菜单索引变化时局部重画菜单行，
  其它状态（金币/券/等级/签到/已掌握数）变化才整帧重建。切菜单一帧 85ms → 58ms。
- 涉及文件：`alphapi/60-上头单词/20-源码/main.py`、`README.md`；验证：板端 CRC 34 文件一致、像素级缓存一致。

## 2026-12-30 · 开机封面 + .mpy 启动提速（AlphaPi 板载版）

- **开机封面**：新增 `build_splash.py`，以网页版 `cover.png` 为蓝本重排 160×128 封面，
  输出 `30-素材/splash/wp_splash.bin`（RGB565 大端 40KB）；`main.py` 在 `_board` 就绪后立刻上屏，
  盖住后续模块加载与读档的黑屏（上电约 4.9s 出封面，此前全黑到 10.4s）。
- **启动提速**：`install.py` 用 MicroPython 1.19.1 的 `mpy-cross.exe` 把 12 个模块预编译成 `.mpy`
  上传（import 累计 5.3s → 约 3.0s）；缺工具时自动退回纯 `.py`；`.py` 优先于 `.mpy`，
  校验后自动删除板上同名旧 `.py`；入口 `main.py` 保持 `.py`。
- `install.py` 新增 `:/wp_splash.bin` 上传与校验；`build_splash.py` 兼容本地/仓库两种字体路径。
- 验证：`wp_logic_test7.py`（T32 封面像素校验）、板端时间线：封面 4.9s / 首页 10.5s / 完全就绪约 15s。

## 2026-12-30 · install.py 支持位置参数传串口

- `python install.py COM3` 与 `MP_PORT=COM3 python install.py` 等价；不传时默认 `COM7`。

## 2026-12-30 · 文档：README 增加 Release 下载链接

- README 顶部补充网页版单文件、小程序源码、板载版 zip 与 APK 的下载入口。

## 2026-12-29 · 首个公开版本 v1.0

- 网页版「上头单词」（`web/`）：抽卡·背词·闯关，纯本地运行。
- 微信小程序源码（`miniprogram/`，逻辑在 `core/game.js`，本地存储、无网络请求）。
- AlphaPi One S 板载移植（`alphapi/`）：160×128 单卡式 UI、A/B/C/D 四键、11 个词包纯离线、
  `forTeach231128` 音效（7 个）。
- 词库由 ECDICT 整理，遵循 MIT 许可。
