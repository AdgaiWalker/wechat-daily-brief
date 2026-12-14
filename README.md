# 属于你自己的 AI 情报系统

> **一句话：让任何一个想追 AI 资讯的人，用这套模式，2 小时内搭出属于自己的情报系统，每天一份围绕他自己的日报。**
>
> 不是又一个聚合器。源、兴趣、判断都是你自己的——系统属于你，不是你属于系统。

![状态：模板 P1 准备中](https://img.shields.io/badge/状态-模板P1准备中-yellow) ![栏目上限：11](https://img.shields.io/badge/栏目上限-11-blue)

**在线示例：** https://report.goodloop.si/ —— 这是 Thompson 用这套模式跑出来的、他自己的日报（分享版）。你的那份长得一样，但内容全是你自己的。

<!-- 截图位：日报首页 / 按群日报 / 一键截长图 三张图待补（脱敏后放 docs/ 并在此引用） -->

## 功能

- **每天一份围绕你自己的日报**：11 栏以内、必读 + 值得做，每条能点回原文，不拿旧内容顶今天的日期。
- **值得做清单**：从当日信息里挑出可动手的条目，带证据、难度、价值——情报的终点是改变一个决定，不是多读一篇。
- **九屏幕问题分析**：只给今日第一条值得做的事做一屏 TRIZ 九屏幕（超系统/系统/子系统 × 过去/现在/未来）；每格必须是资源、重定义或动作，产不出就空格，宁缺毋滥。规则见 [docs/nine-screen.md](docs/nine-screen.md)。
- **按群日报**：你选中的群各出一页，主日报只留索引；私聊与学校群永远不对外。
- **一键截长图**：整份日报存成一张长图，分享到任何地方。
- **数据全在你手里**：静态站、无账号系统、无服务端数据库；导出就是复制文件夹，删除就是删文件夹。
- **全链路整合、低耦合高内聚**：信息源统一登记、搜索统一入口、合成去重、输出四层版式（判断→世界→与我有关→社群）；五模块只经登记接口通信，可单独替换。见 [docs/architecture.md](docs/architecture.md)，登记模板 [templates/SOURCES.template.md](templates/SOURCES.template.md)。
- **内容门槛与去重门**：删凑栏、必读去重、值得做四要素（谁付钱/第一步/验收/放弃）、重要度按决策影响；发布前机械校验，不过不发布。见 [docs/content-gates.md](docs/content-gates.md)。

## 和聚合器的区别

| | 聚合器 | 这个系统 |
|---|---|---|
| 源 | 平台定的全网热门 | 你自己定的源 |
| 兴趣 | 平台画像 | 你答题生成的画像，收藏/忽略持续修正 |
| 输出 | 一堆别人的热门 | 一份围绕你的日报 + 值得做 |
| 数据 | 在平台服务器 | 在你自己的电脑和仓库 |
| 失败时 | 旧内容继续推 | 如实写「今日未生成」 |

> 诚实标注：九屏幕问题分析已同步进本模板（生成规则 + 渲染组件，见 [docs/nine-screen.md](docs/nine-screen.md)）；语音口喷、内部版密码门、WhatsApp 推送为自用件，模板不含。见 [VERIFICATION-GAPS.md](VERIFICATION-GAPS.md) G13/G14。

---

## ⚠️ 先读这段：来源与署名（不可删）

这个仓库的微信采集能力，来自 **Yichen（逸尘）** 的开源作品
**[`yichen-wechat-local-vault`](https://github.com/mcncarl/yichen-skills/tree/main/yichen-wechat-local-vault)**（`mcncarl/yichen-skills` 的一部分）。
它是整个“微信本地解密 → 只读归档”链路的来源与依赖，**不是 Thompson 写的，也不是这个仓库原创的**。

- 用这个模板，就等于在用 Yichen 的作品：请保留这段署名与链接，不要删、不要改成自己的名字。
- 模板里所有用到 vault 的地方（`scripts/collect_daily_brief.py`、`config.example.json` 里的 `vault_skill_dir`），依赖的都是 Yichen 的这个技能。
- 微信源是**可选项**：没有 Mac、不用微信，也能跑出第一份日报（只用公开源，见 [SETUP.md](SETUP.md)）。但如果你要用微信源，请按 Yichen 原项目的说明安装，不要绕过它。

---

## 给谁 / 不给谁

**给谁：**

- 追 AI、做自媒体或做产品的人
- 每天被信息流淹没、想知道“今天发生了什么、跟我有什么关系、我该做什么”的人
- 愿意花 2 小时搭系统、愿意告诉系统自己关心什么的人

**不给谁：**

- 只想随便刷刷的人
- 不愿花 2 小时搭系统的人
- 不愿告诉系统自己关心什么的人（没有兴趣画像，就没有“围绕你自己的”日报）

---

## 它解决什么问题

当你想知道“今天 AI 圈发生了什么、跟我有什么关系、我该做什么”时，现有的聚合器给你一堆**别人的热门**，这个系统给你一份**围绕你自己的答案**。

## 核心循环：产品的全部，就是这五步

```
1. 定源 → 2. 定兴趣 → 3. 日报 → 4. 决策 → 5. 反馈
   ↑                                        │
   └────────────── 越用越懂你 ────────────────┘
```

| 步骤 | 你做什么 | 系统做什么 |
|---|---|---|
| **1. 定源** | 选你自己的源：AI HOT、X、微信群、B 站、YouTube、小红书、抖音、公众号…… | 只从你定的源里取，不加“全网热门” |
| **2. 定兴趣** | 回答 5–8 道案例选择题（站内“搭你自己的日报”入口，`web/components/brief-onboarding.js`），说出你关心什么 | 生成你的第一版兴趣画像 |
| **3. 日报** | 每天打开看 | 每天一份，**11 栏以内**，必读 + 值得做；每条都能点回原文 |
| **4. 决策** | 看“值得做”一节，挑一条动手 | 每条“值得做”都带证据、难度、价值和变现归属（自媒体广告／小产品／FDE），不多于 5 条，不凑数 |
| **5. 反馈** | 收藏你觉得有用的，忽略你不要的；做了“值得做”就回来记一笔结果 | 收藏和忽略是训练信号，系统据此调整；你的点击与收藏决定哪些内容进重点 |

**11 栏（上限，不扩）：** 全球重大、AI 算力、模型与发布、AI 数据、AI 教育、Web3、自媒体广告、小产品、FDE、AI 会员优惠、基建优惠。
每栏每天有固定条数上限，全站正文每天不超过 29 条——少，是设计，不是缺货。

## 2 小时搭好第一份日报

```text
0:00–0:20  Fork 仓库，一键部署到 Cloudflare Pages（见 DEPLOY.md）
0:20–0:50  填你的源和兴趣：改 config，答 5–8 道入职题
0:50–1:30  跑一次采集 + 生成（公开源先行；微信源可选，见 SETUP.md）
1:30–2:00  打开你的站，核对第一份日报：每条能点回原文
```

以上时间为估算，尚未实测；陌生人测试 0 人跑过（2026-12-13 只做过内部预演：样本渲染与 13 项测试跑通），见 VERIFICATION-GAPS.md G6。

完整分步说明见 **[SETUP.md](SETUP.md)**。2 小时的定义是：**从没见过这个系统的人，零帮助，跑出第一份属于他自己的日报**——这是本产品的验收标准，不是口号。

## 这个仓库里有什么

```text
.
├── README.md                          # 本文件：产品说明（你正在读的）
├── DEPLOY.md                          # 一键部署路径（Cloudflare Pages）
├── SETUP.md                           # 从零到第一份日报的分步搭建指南
├── STRANGER-TEST.md                   # 陌生人测试检查表（2 小时复刻标准）
├── P0-VALIDATION-KIT.md               # P0 真人验证材料：访谈提纲、测试脚本、beta 清单
├── VERIFICATION-GAPS.md               # 还没验证的事（诚实清单，先读它再动手）
├── SKILL.md                           # Agent Skill 定义与三段式流程
├── INTERACTION_LEDGER.md              # 界面交互活账本
├── INVARIANTS.md                      # 10 条形式化不变量与证明（含零内存注入边界）
├── config.example.json                # 分层群白名单配置示例（复制后填你自己的）
├── .github/
│   └── workflows/
│       └── daily-brief.yml            # 每日自动渲染发布：briefs/<今天>.md → site/index.html
├── briefs/
│   ├── README.md                      # 每日日报 Markdown 放这里（YYYY-MM-DD.md）
│   └── sample.md                      # 脱敏样本（虚构内容，先跑它验证渲染）
├── assets/
│   └── brief-motion.css               # 零外部依赖极简动效样式
├── web/
│   ├── template.html                  # 可迁移 HTML 外壳（内嵌 text/markdown 源）
│   └── components/                    # 零依赖前端组件：解析、顶栏、待办、板块、
│       │                             # 抽屉、长图、入职问答（brief-onboarding.js）、
│       │                             # 内外视图（brief-auth.js）、九屏幕（brief-nine-screen.js）等
│       └── vendor/html2canvas.min.js  # 一键截长图
├── docs/
│   ├── cost.md                        # 每用户每天运行成本估算
│   └── nine-screen.md                 # 九屏幕生成规则（宁缺毋滥、中心格决定）
├── scripts/
│   ├── collect_daily_brief.py         # 0-Token 本地只读归档与降噪（只读 Yichen vault，
│   │                                  # 03:30 逻辑日切分；严禁内存注入 / Frida / 拉起微信）
│   ├── render_daily_brief.py          # Markdown/JSON → 组件化 HTML + 脱敏分享长图
│   └── sync_daily_brief.sh            # 同步脚本
├── site/
│   ├── index.html                     # 当日日报（静态站入口，部署输出目录就是它）
│   ├── 404.html
│   └── groups/                        # 按群日报页（只给白名单里的群出，主日报只留索引）
└── tests/
    └── test_daily_brief_properties.py # 13 项随机属性测试与零内存注入静态守卫
```

## 三段式架构（技术上一句话）

1. **脚本只读归档（0 Token）**：`collect_daily_brief.py` 只读 Yichen vault 的已解密本地 SQLite，按 `03:30` 逻辑日切分、分层群白名单降噪；**严禁任何 Frida / 进程附加 / 内存注入 / 拉起微信**。
2. **模型语义分析**：模型读私有素材包，跨群去重提炼为标准 Markdown（`YYYY-MM-DD.md`）。
3. **组件化 HTML + 脱敏分享长图**：`render_daily_brief.py` 把 Markdown 嵌进 `web/template.html` 与前端组件，产出离线单文件交互 HTML 和自动剥离待办／日程／私聊的 `460px @ 2x` Retina 分享长图。

## 诚实限制（先读，再决定用不用）

这些是**现在就知道的短板**，不是以后才发现的惊喜。完整清单见 [VERIFICATION-GAPS.md](VERIFICATION-GAPS.md)。

- **每日自动渲染发布已在仓库里（2026-12-12 补上），采集与合成仍在你自己电脑上。** `.github/workflows/daily-brief.yml` 每天 08:39（Asia/Shanghai）把 `briefs/YYYY-MM-DD.md` 渲染成脱敏分享版并提交，push 新日报时也触发；不需要任何密钥。但微信素材只在你的电脑上、模型合成要用你的账号，这两步云端跑不了——你每天仍需采集+合成+push，或按 [SETUP.md](SETUP.md) 第 5 步用自己电脑的 cron / self-hosted runner 全自动。连续 3 天自动出日报的实测还没跑完，见 [VERIFICATION-GAPS.md](VERIFICATION-GAPS.md) G2。
- **刷新链路还不稳。** 2026-12-10 与 2026-12-11 各出现过一次刷新超时（08:20 刷新、“值得做”分析各超时一次）。复刻之前先修稳，再谈产品——目前状态以 `VERIFICATION-GAPS.md` 为准。
- **每用户每天的成本还没算清。** token 数、耗时、费用没有实测账本；先自己跑一周记账。
- **三路搜索已验证可用（2026-12-11，Muse 电脑上实测），但要你自己的账号。** 小红书站内搜“AI产品经理”首屏 20 条、抖音 27 条、公众号搜狗微信搜索 40 条且免登录——三路都通。但那是 Thompson 的账号在 Muse 电脑上跑通的；**你用模板，要用你自己的手机号＋短信验证码登录你自己的账号**，账号密码只存在你自己的密码箱／浏览器里，绝不进仓库。见 [SETUP.md](SETUP.md)。
- **隐私边界是硬的：** 私聊（1:1 对话）与学校群内容永远不对外；公开站只发脱敏分享版。素材、归档与成品只存私有目录（`~/Documents/wechat-daily-brief/`，权限 `0700/0600`）；严禁输出 wxid、微信号、数据库密钥、salt 或原始 XML。明文库（含完整微信隐私）不要同步、分享或复制到项目目录。

## 隐私与数据归属：导出与删除

数据归你，不归这个模板，也不归任何服务器。站是静态的，没有账号系统、没有服务端数据库、没有第三方埋点。

- **你的数据存在哪：** 全部在你自己的电脑上——素材包与日报 Markdown 在 `~/Documents/wechat-daily-brief/`（目录 `0700`、文件 `0600`），配置在 `~/.config/wechat-daily-brief.json`（`chmod 600`），兴趣画像存在你自己的浏览器／配置里。唯一离开你电脑的东西，是你**自己推到公开仓库**的那份脱敏分享版 `site/index.html`。
- **导出（就是复制文件，没有按钮，但一步到位）：**

```bash
cp -r ~/Documents/wechat-daily-brief/ ~/Desktop/我的日报备份/
cp ~/.config/wechat-daily-brief.json ~/Desktop/我的日报备份/
```

  备份里就是全部：素材包、日报 Markdown、配置。换电脑时把这个目录拷过去就能接着用。
- **删除（也是文件操作，分三处，删完即没有副本）：**

```bash
rm -rf ~/Documents/wechat-daily-brief/ ~/.config/wechat-daily-brief.json
```

  再删你 Fork 仓库里已推的 `site/index.html`（GitHub 上删文件或删整个 Fork 仓库），以及 Cloudflare Pages 里对应的项目。删完后：你电脑上无素材、线上无站、无备份——除非你自己另存过。
- **诚实点：** 目前没有图形界面的“一键导出／删除”按钮，上面两步就是全部操作；也没有“撤回已公开内容”的办法——推到公开仓库又被别人 Fork 的分享版，删 Fork 也收不回来。所以推之前务必按 [SETUP.md](SETUP.md) 第 4 步核对脱敏。
- **失败时不拿旧内容顶。** 刷新失败，当天页面如实写“今日未生成”，不把旧日报顶着今天的日期发出去。

## 不做清单

- 不加栏目：11 栏是上限。
- 不做通用聚合：不做“给所有人的热门”。
- 不做社交：不做关注、评论、转发。
- 不承诺自动涨粉、自动变现。

## 可复刻的定义（这个产品成不成的数字标准）

1. **陌生人测试：** 3 个从没见过系统的人，零帮助，2 小时内各跑出第一份日报。
2. **留存：** 5 个 beta 用户，7 天后至少 3 人还在读，30 天后至少 2 人还在读。
3. **闭环：** 30 天内至少 3 条“值得做”被用户采纳并反馈结果。
4. **成本：** 每用户每天成本算得清、控得住。
5. **可审计：** 抽查 20 条，全部能点回原文，0 死链。

其中 2、3、4 目前还是 0——P0 验证还没跑。验证材料在 [P0-VALIDATION-KIT.md](P0-VALIDATION-KIT.md)，**只准备、不执行**：不要联系任何真人。

## 快速开始（给已经读完上面的人）

**依赖：Python 3.10+ 标准库。** `scripts/render_daily_brief.py` 与 `scripts/collect_daily_brief.py` 只 import 标准库（argparse、json、re、sqlite3 等），不需要 `pip install` 任何东西。前端组件零依赖（`web/components/`），不需要 Node。唯一例外：默认生成的脱敏分享长图 PNG 需要本机有 Chrome / Chromium；没有就给渲染命令加 `--no-screenshot`（下面样本命令已加），HTML 照常生成。

### 第一条路：不用微信，先跑样本（推荐先走这条）

不需要 Mac、不需要微信、不需要任何账号，先验证渲染链路通不通：

```bash
# 1. 用仓库自带的脱敏样本渲染一遍（虚构内容，无真实群名/人名）
#    --no-screenshot：不生成分享长图 PNG，因此不需要 Chrome/Chromium；
#    想连长图一起生成且本机有 Chrome，去掉这个参数即可
python3 scripts/render_daily_brief.py --md briefs/sample.md --no-screenshot

# 2. 打开生成的 HTML 看页面是否正常
open ~/Documents/wechat-daily-brief/2026-01-01.html   # Linux 用 xdg-open

# 3. 跑测试（13 项，约 90 秒，跑得慢是正常的，不要中途杀掉）
python3 -m unittest discover -s tests -v
```

样本能出页面 = 模板链路可用。然后把你自己的日报 Markdown 按 `briefs/YYYY-MM-DD.md` 命名放进 `briefs/` 并 push（见下面“发布路径”），或先按 [DEPLOY.md](DEPLOY.md) 把站部署起来。

### 第二条路：接微信源（可选）

> ⚠️ 下面命令里的 `2026-12-07` 是示例日期，**换成你实际要采集的那天**，三处日期保持一致。

```bash
# 1. 复制示例配置到本机私有目录，填你自己的群名（别提交真实群名或密钥）
cp config.example.json ~/.config/wechat-daily-brief.json
chmod 600 ~/.config/wechat-daily-brief.json

# 2. 本地只读采集逻辑日素材包（前一日 03:30 -> 当日 03:30，加 --until-now 可顺延至当前时间）
#    注意把 2026-12-07 换成你的日期
python3 scripts/collect_daily_brief.py --date 2026-12-07 --until-now

# 3. 由模型读取 ~/Documents/wechat-daily-brief/sources/2026-12-07-pack.md
#    生成 ~/Documents/wechat-daily-brief/2026-12-07.md（日期同样替换）

# 4. 一步渲染组件化离线 HTML、Markdown 与脱敏分享长图 PNG（长图需要 Chrome/Chromium，
#    没有就加 --no-screenshot；产物在 ~/Documents/wechat-daily-brief/ 下，是含待办/日程的个人版）
python3 scripts/render_daily_brief.py --md ~/Documents/wechat-daily-brief/2026-12-07.md
```

### 发布路径

- **推荐：推 `briefs/YYYY-MM-DD.md`，走 workflow。** push 到 `main` 后，`.github/workflows/daily-brief.yml` 自动渲染脱敏分享版到 `site/index.html` 并提交，Cloudflare Pages 随即部署；每天 08:39（Asia/Shanghai）也会定时跑一次。你只管合成 Markdown，渲染发布全自动。
- **不要把本地渲染的 HTML 直接推成 `site/index.html`。** 本地 `render_daily_brief.py` 产物在 `~/Documents/wechat-daily-brief/<日期>.html`，是**个人版**，含待办与日程；公开站只能放 workflow 渲染的脱敏分享版。workflow 不可用时就等它恢复，或手动在 GitHub Actions 页面触发 `daily-brief` workflow，不要用个人版顶替。
- **不会互相覆盖的规则：** workflow 只在 `briefs/<今天日期>.md` 存在时才渲染并覆盖 `site/index.html`；当天没有对应 Markdown 时它直接跳过，不动 `site/`。文件名日期不是今天（Asia/Shanghai）的 Markdown 不会被发布。

部署到线上见 [DEPLOY.md](DEPLOY.md)；从零到第一份日报的完整步骤见 [SETUP.md](SETUP.md)。

## 运行成本

- 基础设施（GitHub Actions、Cloudflare Pages/KV）全在免费档，0 元/天。
- 唯一真金白银是模型：便宜档约 ¥0.4–2/天，主力档约 ¥4–15/天，已有订阅则边际约 0。估算依据见 [docs/cost.md](docs/cost.md)。

## 许可证与致谢

- 本仓库模板部分：使用即表示你同意保留顶部的 Yichen 署名。
- 微信本地解密能力：**Yichen（逸尘）**，[`yichen-wechat-local-vault`](https://github.com/mcncarl/yichen-skills/tree/main/yichen-wechat-local-vault)，上游项目 [`mcncarl/yichen-skills`](https://github.com/mcncarl/yichen-skills)。
- 界面动效规范：仓库内 `minimal-ux-motion-guard` 思路（见 `INTERACTION_LEDGER.md`）。
