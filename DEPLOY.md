# 一键部署：把模板站跑起来

> 状态：**路径按仓库现状与 Thompson 现有部署如实写；陌生人 Fork 后走一遍尚未亲测**（见文末“还缺的验证”）。
> 本文件只写已验证的部署方式，不编没跑过的命令。

## 现在的部署方式（Thompson 的站就是这么跑的）

| 项 | 事实 |
|---|---|
| 托管 | Cloudflare Pages，项目名 `wechat-daily-brief` |
| 代码来源 | GitHub 仓库 `AdgaiWalker/wechat-daily-brief`，`main` 分支 |
| 构建 | **无构建命令**——站是纯静态文件，直接发布 `site/` 目录 |
| 输出目录 | `site`（里面是 `index.html`、`404.html`、`groups/`） |
| 线上地址 | `https://report.goodloop.si/`（Cloudflare 上 proxied CNAME → `wechat-daily-brief.pages.dev`，域名状态 active） |
| 发布触发 | 推到 `main` → Pages 自动构建发布；未触发时可在 Pages 面板手动触发一次 |
| 每日自动渲染 | 仓库自带 GitHub Actions workflow（`.github/workflows/daily-brief.yml`，2026-12-12 补上）：每天 08:39（Asia/Shanghai）或 push `briefs/*.md` 时，把 `briefs/<今天日期>.md` 渲染成脱敏分享版 `site/index.html` 并提交回 `main`，Pages 随即部署；不需要任何密钥 |
| 最近一次成功部署 | 2026-12-11（线上已是当日新版） |

仓库里**没有** `wrangler.toml`、没有构建脚本——部署就是“把 `site/` 目录原样发布”。任何写了构建命令的部署说明都是编的。GitHub Actions 只负责把 `briefs/` 里的日报 Markdown 渲染成 `site/index.html`，不参与 Pages 构建。

## 路径 A：Fork 后在 Cloudflare 面板接管（推荐，10 分钟）

这是唯一按现有部署写得出的真实路径。

**你要有的东西（你自己在平台侧做）：**

1. 一个 GitHub 账号（用来 Fork）。
2. 一个 Cloudflare 账号（免费版即可；用来建 Pages 项目）。
3. 你的域名（可选；没有就先用 `*.pages.dev` 的默认地址，站照样跑）。

**步骤：**

1. 打开 https://github.com/AdgaiWalker/wechat-daily-brief ，点 **Fork**，Fork 到你自己的账号。仓库是公开的，不用申请权限。
2. 打开 Cloudflare 面板 → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
3. 选 GitHub，授权 Cloudflare 读取你的仓库（只读授权给这一个 Fork 仓库即可），选中你 Fork 出来的 `wechat-daily-brief`。
4. 生产分支填 `main`。**Framework preset 选 None（或留空）。Build command 留空。Build output directory 填 `site`。** 这三项填错站就跑不起来；对照上表核对。
5. 点 **Save and Deploy**。第一次部署 1–3 分钟。成功后你会得到一个 `https://<你的项目名>.pages.dev` 地址，打开它，应该看到一份日报（Fork 时仓库里 `site/index.html` 是 Thompson 自带的那份——**那是他的内容，不是你的日报**；换成你自己的见 [SETUP.md](SETUP.md)）。
6. （可选）绑你自己的域名：在 Pages 项目 → **Custom domains** → **Set up a custom domain**，按提示加一条 CNAME 到 `<你的项目名>.pages.dev`，在你的域名 DNS 处做同样一条记录；Cloudflare 侧用 proxied（橙色云朵）即可。Thompson 的 `report.goodloop.si` 就是这么绑的。

**验证部署成功的标准：**

- [ ] `https://<你的项目名>.pages.dev` 能打开，标题含日报日期（Fork 时是仓库自带示例日报的日期，不要求是今天——日期对得上你推的那份日报即可）
- [ ] 页面能正常滚动、无空白区块
- [ ] 改动 `site/index.html` 后推到 `main`，几分钟内线上跟着变（自动构建生效）

## 发布路径

站部署好之后，每天这样更新内容：

- **推荐：推 `briefs/YYYY-MM-DD.md`，走 workflow。** 把合成好的日报 Markdown 按日期命名放进 `briefs/` 并 push 到 `main`，`.github/workflows/daily-brief.yml` 自动渲染脱敏分享版到 `site/index.html` 并提交，Pages 随即部署（每天 08:39 Asia/Shanghai 也会定时跑一次）。先想验证渲染，可用仓库自带的脱敏样本 `briefs/sample.md` 本地跑一遍（见 README 快速开始），样本不会被 workflow 当成当日日报发布。
- **不要把本地渲染的 HTML 直接推成 `site/index.html`。** 本地 `scripts/render_daily_brief.py` 产物在 `~/Documents/wechat-daily-brief/<日期>.html`，是含待办/日程的个人版；公开站只能放 workflow 渲染的脱敏分享版。workflow 不可用时手动在 GitHub Actions 页面触发 `daily-brief`，不要用个人版顶替。
- **不会互相覆盖的规则：** workflow 只在 `briefs/<今天日期>.md` 存在时才渲染并覆盖 `site/index.html`；当天没有对应 Markdown 时它直接跳过，不动 `site/`。文件名日期不是今天（Asia/Shanghai）的 Markdown 不会被发布。

## 路径 B：本地预览（不部署，先看一眼）

```bash
# 仓库根目录下，用任意静态服务器指到 site/ 目录即可，例如：
python3 -m http.server 8000 --directory site
# 打开 http://localhost:8000
```

这只是预览，不能代替部署；日报内容还是仓库里的示例。

## 部署后还不是“你的日报”

部署只解决了“站能打开”。站里的内容在你跑完 [SETUP.md](SETUP.md) 之前，是 Thompson 的示例日报。**部署 ≠ 搭好系统**：2 小时计时从 Fork 开始，到“第一份属于你自己的日报出现在你自己的站上”结束。

## 还缺的验证（部署这一步的诚实清单）

- [ ] **陌生人 Fork → 面板接管全流程未亲测。** Thompson 的站是 2026-12-11 从 Vercel 文件直传切到 Cloudflare Pages 的（项目 `wechat-daily-brief`，接 GitHub、main 分支、输出目录 `site`），切过去之后部署成功、线上可访；但“一个陌生人从 Fork 开始走路径 A”还没有人计时走过。这是陌生人测试（[STRANGER-TEST.md](STRANGER-TEST.md)）的第一项。
- [ ] **没有一键部署按钮。** Cloudflare 的 Deploy 按钮需要模板链接，本仓库还没配；不要自己拼一个 URL。路径 A 的面板操作就是当前的一键程度。
- [ ] **没有回滚说明。** Pages 面板自带部署历史与回滚（每次部署可点回滚），但尚未在本文里写出带截图的操作步骤——陌生人测试时如有人卡在这一步，补写。
- [ ] Vercel 路线已停用：仓库以前走 Vercel 文件直传，因 VM 单参数 128KB 上限被挡、且 Thompson 已定“用 Cloudflare”，Vercel 项目已停用。**不要再按 Vercel 部署本仓库。**
