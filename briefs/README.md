# briefs/ — 每日日报 Markdown 放这里

把模型合成好的日报 Markdown 按 `YYYY-MM-DD.md` 命名放进这个目录并 push 到 `main`，
仓库自带的 GitHub Actions workflow（`.github/workflows/daily-brief.yml`）会自动把它
渲染成脱敏分享版 `site/index.html` 并提交，Cloudflare Pages 随即部署。

`sample.md` 是脱敏样本（虚构内容，无真实群名/人名）：先用它本地跑一遍渲染验证链路（见仓库 README 快速开始）。它的文件名不是日期格式，不会被 workflow 当成当日日报发布。

注意：

- 只放**已经合成、可以对外**的日报 Markdown。原始素材包、私聊、学校群内容永远不要进仓库。
- 分享版渲染会自动剥离待办／日程／私聊段落，但这不是你把私密内容放进来的理由。
- 当天文件不存在时 workflow 跳过发布，不拿旧日报顶今天的日期。
