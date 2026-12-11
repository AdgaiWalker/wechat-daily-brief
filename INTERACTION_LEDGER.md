# 交互统计账本 (Interaction Ledger)

> **三大必授权动因与 L0–L4 梯度**：**`L0`** 系统静默承受（零弹窗/`0 Token`） · **`L1`** 手势隐式单次授权 · **`L2`** 预填作用域风险签批（认领风险即放行） · **`L3`** 高危不可逆显式确认（缺凭证 Fail-Closed） · **`L4`** 绝对物理底线（禁明文凭据入盘/入 Prompt、禁锁必开端口，同意也阻断）。

## 1. 现行五元意图控制与按需显现契约

| 场景与意图 | 触发微行为（零打字点火） | AI/系统静默注入与自治预执行 | 人的操控手柄（手改硬锁 / 急停切手动） | 三界驻车点 & 事件标识 |
| :--- | :--- | :--- | :--- | :--- |
| 浏览与勾选今日行动 | 打开页面直接点击待办复选按钮或点击任意条目标题 | 静息态零教程、零筛选栏常驻；本地 `0 Token` 读取 `localStorage` 恢复勾选态，仅在点击条目时原地展开原话出处与链接 | 勾选态按日期与条目 ID 持久化，刷新页面绝不丢失；再次点击即收起详情 | 纯本地读/写 `localStorage`（L0） · `ui.todo_toggle` / `ui.item_expand` |
| 按需筛选、手记待办与 AI 追问 | 点击右上唯一主入口 `#primary-cta`（筛选与工具） | 仅在点击后按需显现 `#brief-controls-drawer`；点击“AI 追问提示词”时 `0 Token` 本地注入当前未勾选待办与筛选词，并自动附带禁明文负向护栏 | `#brief-filter-input` 与 `#brief-note-input` 启用 `data-user-dirty` 硬锁防止后台刷新覆写，内置 WebKit `500ms` IME 回车守卫 | 复制给外部 AI 前显式展示脱敏预览与负向护栏（L2） · `ui.primary_action` |
| 对外页单入口工具 | 点击首屏唯一主入口 `#primary-cta`（筛选与工具） | 仅在点击后按需显现 `#brief-tools-drawer`，内含截长图 / 搭你自己的日报 / 内部登录；静息态三按钮全部收起 | 点入口即展开，再点即收起；截长图与入职一点即达，不藏深 | 点开即授权当次只读/下载（L1） · `ui.primary_action` |
| 确定性降级与交互日志审计 | 在工具抽屉内点击“纯文本视图”或“导出交互日志” | 本地 `0 Token` 展开纯文本归档稿，或导出封顶 200 条的脱敏 `episodes.jsonl` 供 `ux_e2e.py log` 对账 | 零外部网络依赖，随时关闭抽屉回到主阅读画布 | 导出文件仅写用户本地下载目录，不含任何私聊明文凭据（L1/L4） · `ui.export_log` |

## 2. Harness 内外动作与 L0–L4 授权边界全量盘点

| 授权等级 | 触及动因 | 用户交互动作 / 系统承受职责 | 绑定后端路由、能力与前端出口（100% 穷举） | 授权凭证与拒权/异常回退机制 |
| :--- | :--- | :--- | :--- | :--- |
| `L0` 系统静默承受 | 无新增风险（`0 Token`） | 增量解密校验、本地降噪聚簇、HTML/Markdown 离线渲染、待办勾选持久化、脏锁保护、脱敏回合埋点 | `collect_daily_brief.py`、`render_daily_brief.py`、`localStorage` 状态同步、`ux:background-sync` | 零弹窗打扰、零外部 Token 消耗；无 JS 时仍可读静态内容 |
| `L1` 手势隐式授权 | 单次只读跨界 | 点击主入口展开筛选抽屉、点击条目展开原话与外部链接、点击导出交互日志 | `#primary-cta`、`.item-trigger`、`a[href]`、`#btn-export-log` | 单次手势即授权；二次点击即时收起或取消 |
| `L2` 预填作用域签批 | 金钱/Token · 信息安全 · 对外 | 触发 Agent 对话内语义蒸馏，或复制脱敏 AI 追问提示词至外部对话窗口 | `SKILL.md` 语义蒸馏步骤、`#brief-ai-drawer`、`#btn-copy-prompt` | 展示完整脱敏提示词后由用户手动点击复制；取消零副作用 |
| `L3` 高危不可逆确认 | 破坏性覆盖或清理 | 清空所有历史待办勾选状态或覆盖已有日报归档 | `#btn-clear-done`（需二次确认）、命令行显式覆盖参数 | 缺显式确认直接拦截，不删除任何本地历史记录 |
| `L4` 不可越界物理底线 | 防泄密、防标识外泄 | 严禁输出 wxid、微信号、数据库密钥、salt、原始 XML 或私聊凭据；严禁渲染任何 Emoji | `render_daily_brief.py` Emoji/凭据清洗器、`#ai-prompt-text` 负向护栏、私有目录 `0700/0600` 权限 | 硬剥离敏感标识与 Emoji，即使配置误传亦强制拦截 |

## 3. UX/UI 跨界授权与系统承受状态流向图

```mermaid
flowchart TD
    subgraph S1["1. 用户自然微行为层"]
        U_ACT["用户手势: 勾选待办 / 点开条目 / 点筛选与工具"]
        U_ABORT["用户刹车: 收起抽屉 / 取消复制 / 保持手改"]
    end
    subgraph S2["2. Harness 内系统静默承受层 (L0 · 0 Token · L4 底线)"]
        S_DET["本地持久化 + data-user-dirty 脏锁 + IME 500ms 守卫"]
        S_FLOOR["L4 物理底线校验 (脱敏 + 零 Emoji + 禁明文护栏)"]
    end
    subgraph S3["3. 三界风险授权闸门 (L1 / L2 / L3)"]
        G_AUTH["L1 展开阅读/导出 · L2 复制脱敏 AI 提示词 · L3 清空已办"]
    end
    subgraph S4["4. Harness 外受控执行与无损回退"]
        EXEC_OK["局部状态更新 / 剪贴板写入 -> 无刷新反馈"]
        FALLBACK["<= 200ms 释放控件 -> 保留用户输入与纯文本降级视图"]
    end
    U_ACT --> S_DET --> S_FLOOR
    S_FLOOR -->|"L0 内部消化"| EXEC_OK
    S_FLOOR -->|"触及安全/Token/对外"| G_AUTH
    G_AUTH -->|"用户授权"| EXEC_OK
    G_AUTH -->|"用户拒绝"| FALLBACK
    U_ABORT --> FALLBACK
```

## 4. 否决墓碑表（Anti-Pattern Tombstones · 防回退硬禁令）

> 新会话动刀前必读：以下方案经实战证伪已砍除，除非第 5 节对应假设被真实数据推翻，严禁以任何形式加回代码。`ux_e2e.py audit <url> --ledger <本文件>` 将直接在真实浏览器中执行第四列断言。

| 墓碑编号 | 已否决反模式（禁止回退） | 认知损耗根因 | 机器断言 (`rule:selector`) |
| :--- | :--- | :--- | :--- |
| `TB-01` | 背景衬底 + 居中圆角白卡片套小卡与胶囊堆叠 | 外框卡片喧宾夺主，造成多群后台模板压迫感 | `borderless_shell:.brief-stage,.action-focus` |
| `TB-02` | 首屏静息态裸露筛选表单、AI 追问提示词框或纯文本降级块 | 用户未发起检索或追问前强行征收阅读注意力税 | `rest_hidden:#brief-controls-drawer,#brief-ai-drawer,#brief-fallback-panel` |
| `TB-03` | 主入口按钮置灰锁死或前置弹窗拦截阅读 | 置灰或弹窗打断“打开即看行动项”的首屏直达路径 | `primary_enabled:#primary-cta` |
| `TB-04` | 快速记待办表单漏写 `novalidate` | 浏览器原生气泡截胡提交事件，破坏自定义就地纠错 | `form_novalidate:#brief-note-form` |
| `TB-05` | AI 追问提示词缺失禁明文凭据负向护栏或混入敏感凭据 | 无负向边界会诱导在外部对话窗口粘贴敏感信息 | `prompt_guard:#ai-prompt-text` |
| `TB-06` | 后台刷新信号强行覆写用户正在输入的筛选词或临时待办 | 用户手改输入被静默冲掉，剥夺直接操控权 | `dirty_input_pinned:#brief-filter-input,#brief-note-input` |
| `TB-07` | 首屏常驻多入口工具栏（截长图 / 入职 / 登录三按钮并排常驻） | 静息态出现三个并列入口，3 秒盲看无法锁定唯一核心行为 | `rest_hidden:.brief-toolbar` |

## 5. 体验假设与数据翻案阈值（Hypotheses & Thresholds）

> 迭代依据：`ux_e2e.py log <episodes.jsonl> --ledger <本文件>` 自动读取第五列与真实日志对账。样本未达下限或指标未越界时判定 `HOLD`（保持极简勿动）；越界时判定 `FALSIFIED`（启动定向迭代）。

| 假设编号 | 当前极简决策与假设 | 观测指标 | 保持现状条件 | 允许翻案阈值 |
| :--- | :--- | :--- | :--- | :--- |
| `HYP-01` | 首屏收起筛选与工具抽屉（假设多数阅读只需直扫待办与五栏标题） | 首屏 3 秒直穿率 `fast_pierce_rate` | `< 0.40` 或样本 `< 5` | `fast_pierce_rate >= 0.40 (min_episodes=5)` |
| `HYP-02` | 知识条目默认折叠原话出处，点击才展开 | 重复手动切换次数 `repeat_manual_count` | `< 3` 或样本 `< 5` | `repeat_manual_count >= 3 (min_episodes=5)` |
| `HYP-03` | 空提交快速待办时就地聚焦提示而不弹窗 | 触发后纯交互放弃率 `ui_abandon_rate` | `< 0.40` 或触发 `< 4` | `ui_abandon_rate >= 0.40 (min_triggers=4)` |
| `HYP-04` | 复制 AI 追问提示词后无需二次编辑即可衔接对话 | AI 代办后纯交互放弃率 `ai_abandon_rate` | `< 0.50` 或复制 `< 4` | `ai_abandon_rate >= 0.50 (min_ai_copied=4)` |
| `HYP-05` | 取消卡片壳与排行榜后所有点击均命中有效交互控件 | 无效死点次数 `dead_click_count` | `< 2` 或样本 `< 5` | `dead_click_count >= 2 (min_episodes=5)` |
| `HYP-06` | 对外页单入口工具抽屉（假设读者一点核心入口即找到截长图/入职/登录） | 核心入口点开工具抽屉率 `tools_hub_open_rate` | `< 0.50` 或样本 `< 5` | `tools_hub_open_rate >= 0.50 (min_episodes=5)` |

## 6. 多端适配备注（2026-12-11）

- 三档断点：手机 `≤480px` 单列（`.brief-stage` 左右 16px 固定边距——对“桌面 15%–20% 边距”原则的可读性取舍，桌面仍约 61% 宽）、平板 `481–1024px` 过渡（`max-width: 680px`、侧边距 24px）、桌面 `>1024px` 不动（分享页与内部页统一 `max-width: 780px`，旧分享页 `68%/1200px` 加宽规则已删）。
- 手机/平板档触控目标 ≥44px：`#primary-cta`、`.inline-btn`、`.todo-check`、`.item-trigger`、`a.item-title-text`、`.evidence-link`、入职选项、文本输入框。
- 手机抽屉底部弹出：`≤480px` 时 `#primary-cta` 打开的工具/筛选抽屉与 AI 追问/降级面板改为底部弹出（圆角顶边 + 把手 + 遮罩）；点遮罩/下滑/关闭按钮/ Esc 均可关；打开时锁住背后滚动，关闭后恢复。平板仍为页内展开。墓碑与 L0–L4 边界不变。
- 截长图一键分享：生成 PNG 后优先 `navigator.share({files})`（先 `canShare` 判）；支持则走系统分享面板（选“存储图像”进相册，或发微信/X），不支持或用户取消回落到现有 PNG 下载。网页无 API 可直写 iOS 相册，分享面板是唯一合规一键路径。
- 入职刷新自动恢复（2026-12-11 纠偏）：页面加载时读 `localStorage`（`brief_onboard_profile_v1`），已有画像即在原有 `#onboard-panel` 位置自动渲染画像 top-3 + 首份日报（≤8 条），不重答、不弹窗、不滚动、不新增常驻区块；样式与点入职入口展开的卡片一致，首屏唯一入口仍是 `#primary-cta`。墓碑与 L0–L4 边界不变。
