---
name: my-wechat-daily-brief
description: >-
  个人微信每日日报（待办/日程/干货/热点/技术）：基于 yichen-wechat-local-vault 本地已解密库只读归档，
  按 03:30 逻辑日切分与分层群白名单进行 0-Token 采集降噪，由模型跨群去重生成 Markdown，
  再嵌入可复用可扩展的组件化 HTML 模板并一步生成脱敏分享长图。
  当用户说“生成今日日报”“看今天/昨天的微信日报”“更新每日日报”时使用。
---

# Personal WeChat Daily Brief

## 架构红线（强解耦）

1. **微信聊天归档用脚本（零内存注入）**：`scripts/collect_daily_brief.py` 只读取本地已解密 SQLite vault（必要时仅复用既有密钥做离线增量解密），**严禁任何微信内存注入、Frida hook、进程附加、重签名或启动微信客户端操作**。
2. **语义分析用模型**：归档脚本只负责 0-Token 采集与降噪，跨群语义提炼完全交由模型完成并输出标准 Markdown（`YYYY-MM-DD.md`）。
3. **展示与出图用可迁移组件化 HTML**：`web/template.html` + 6 个零依赖前端组件（`web/components/*.js`）直接读取嵌入的 `<script type="text/markdown" id="brief-md-source">` 动态渲染，并可复用、可扩展（支持任意自定义 `## 板块` 与 `BriefComponents.registerSection` 注册扩展）、可离线迁移（支持在工具抽屉内直接载入任意本地 `.md` 文件）。
4. **隐私边界**：所有素材、归档与成品仅存于私有目录 `~/Documents/wechat-daily-brief/`（权限 `0700/0600`），成品同步至 `~/Desktop/wechat-daily-brief/`；严禁输出 wxid、微信号、数据库密钥、salt 或原始 XML。

## 标准三段式流程

### 1. 0-Token 本地只读归档与降噪（脚本）

```bash
# 标准逻辑日（前一日 03:30 -> 当日 03:30）
python3 ~/.agents/skills/my-wechat-daily-brief/scripts/collect_daily_brief.py --date YYYY-MM-DD

# 白天手动查看最新进展（顺延至当前时间，最多覆盖 48h）
python3 ~/.agents/skills/my-wechat-daily-brief/scripts/collect_daily_brief.py --date YYYY-MM-DD --until-now
```

输出私有素材包：`~/Documents/wechat-daily-brief/sources/YYYY-MM-DD-pack.md`（与 `.json`）。

### 2. 模型跨群语义分析 -> 输出 Markdown（模型）

读取 `sources/YYYY-MM-DD-pack.md`，按标准 Markdown 结构写入 `~/Documents/wechat-daily-brief/YYYY-MM-DD.md`（包含 `# 微信每日日报 · YYYY-MM-DD`、元信息行、`## 待办`、`## 日程`、`## 干货`、`## 热点`、`## 技术`，以及任意扩展 `## 自定义板块`）。

### 3. 嵌入组件化 HTML 并一步出图（脚本）

```bash
# Markdown 优先（推荐）
python3 ~/.agents/skills/my-wechat-daily-brief/scripts/render_daily_brief.py \
  --md ~/Documents/wechat-daily-brief/YYYY-MM-DD.md

# 兼容结构化 JSON 输入
python3 ~/.agents/skills/my-wechat-daily-brief/scripts/render_daily_brief.py \
  --input ~/Documents/wechat-daily-brief/distilled/YYYY-MM-DD.json
```

一步产出并同步至 `~/Documents/wechat-daily-brief/` 与 `~/Desktop/wechat-daily-brief/`：
- `YYYY-MM-DD.md`（可手改、可迁移的源 Markdown）
- `YYYY-MM-DD.html` 与 `latest.html`（内置 6 个前端组件 + 嵌入源 MD，零外部依赖，双击离线可用）
- `YYYY-MM-DD-share.png` 与 `latest-share.png`（脱敏公开分享长图，严格剔除待办/日程/私聊/密钥，`460px @ 2x` Retina）

## 自动化定时建议

如需每天凌晨自动产出，可使用 `/schedule` 创建 `30 3 * * *` 定时任务触发本 Skill。
