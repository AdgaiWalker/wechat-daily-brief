# wechat-daily-brief

个人微信每日日报工具（待办 / 日程 / 干货 / 热点 / 技术），采用强解耦三段式架构：

1. **脚本只读归档（0 Token，零微信内存注入）**：`scripts/collect_daily_brief.py` 仅只读 `yichen-wechat-local-vault` 的已解密本地 SQLite vault，按 `03:30` 逻辑日切分与分层群白名单进行本地降噪，严禁任何 Frida / 进程附加 / 内存注入 / 拉起微信操作。
2. **模型语义分析**：由模型读取私有素材包，跨群去重提炼为标准 Markdown（`YYYY-MM-DD.md`）。
3. **可复用可扩展组件化 HTML + 一步生成脱敏分享长图**：`scripts/render_daily_brief.py` 将 Markdown 嵌入 `web/template.html` 与 6 个零依赖前端组件（`web/components/*.js`），产出离线单文件交互 HTML、Markdown 归档，以及自动剥离个人待办/日程/私聊的 `460px @ 2x` Retina 脱敏分享长图。

## 目录结构

```text
.
├── SKILL.md                          # Agent Skill 定义与三段式流程
├── INTERACTION_LEDGER.md             # minimal-ux-motion-guard 单文件活账本
├── INVARIANTS.md                     # 10 条形式化不变量与证明（含零内存注入边界）
├── config.example.json               # 分层群白名单配置示例
├── assets/
│   └── brief-motion.css              # 零外部依赖极简光学与物理动效样式
├── web/
│   ├── template.html                 # 可迁移 HTML 外壳（内嵌 text/markdown 源）
│   └── components/
│       ├── md-parser.js              # Markdown 解析、去 Emoji、脱敏与 URL 校验
│       ├── brief-header.js           # 顶栏、等宽数字指标与主入口
│       ├── brief-action-list.js      # 待办勾选持久化与日程组件
│       ├── brief-section.js          # 干货/热点/技术及任意自定义板块组件
│       ├── brief-controls.js         # 按需抽屉（筛选、手记待办、载入本地 MD、AI 追问）
│       └── brief-app.js              # 编排器与 BriefComponents.registerSection 扩展点
├── scripts/
│   ├── collect_daily_brief.py        # 0-Token 本地只读归档与降噪脚本
│   └── render_daily_brief.py         # Markdown/JSON -> 组件化 HTML + 脱敏分享长图
└── tests/
    └── test_daily_brief_properties.py # 12 项随机属性测试与零内存注入静态守卫
```

## 快速开始

1. 复制示例配置到本机私有目录并按需填入自己的群名（请勿提交真实群名或密钥）：

```bash
cp config.example.json ~/.config/wechat-daily-brief.json
chmod 600 ~/.config/wechat-daily-brief.json
```

2. 本地只读采集逻辑日素材包（`前一日 03:30 -> 当日 03:30`，加 `--until-now` 可顺延至当前时间）：

```bash
python3 scripts/collect_daily_brief.py --date 2026-12-07 --until-now
```

3. 由模型读取 `~/Documents/wechat-daily-brief/sources/2026-12-07-pack.md` 并生成 `~/Documents/wechat-daily-brief/2026-12-07.md`。

4. 一步渲染组件化离线 HTML、Markdown 与脱敏分享长图 PNG：

```bash
python3 scripts/render_daily_brief.py --md ~/Documents/wechat-daily-brief/2026-12-07.md
```

## 运行测试

```bash
python3 -m unittest discover -s tests -v
```
