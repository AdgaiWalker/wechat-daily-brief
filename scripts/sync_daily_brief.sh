#!/usr/bin/env bash
# 每天把本地最新简报脱敏后发布到 report.goodloop.si。
# 用法：先改下面两行路径，然后跑 ./scripts/sync_daily_brief.sh；
# 每天 03:30 生成完简报后跑一次即可（可加进 cron）。
# 注意：只发布脱敏版（share 模式，自动去掉待办/日程/私聊），个人版不上传。
set -euo pipefail

BRIEF_DIR="${BRIEF_DIR:-$HOME/Documents/wechat-daily-brief}"
REPO_DIR="${REPO_DIR:-$HOME/wechat-daily-brief}"

MD="$(ls -t "$BRIEF_DIR"/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9].md 2>/dev/null | head -n 1)"
if [ -z "$MD" ]; then echo "no brief md found in $BRIEF_DIR"; exit 1; fi

python3 - "$MD" "$REPO_DIR" <<'PY'
import sys
from pathlib import Path
md_path, repo = Path(sys.argv[1]), Path(sys.argv[2])
sys.path.insert(0, str(repo / "scripts"))
from render_daily_brief import render_from_markdown
md = md_path.read_text(encoding="utf-8")
css = (repo / "assets/brief-motion.css").read_text(encoding="utf-8")
title = "微信每日日报"
for line in md.splitlines():
    if line.startswith("# "):
        title = line[2:].strip()
        break
html = render_from_markdown(md, mode="share", css_text=css, page_title=title)
out = repo / "site" / "index.html"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding="utf-8")
print(f"wrote {out} from {md_path}")
PY

cd "$REPO_DIR"
git add site/index.html
if git diff --cached --quiet; then echo "no changes"; exit 0; fi
git commit -m "daily brief: $(basename "$MD" .md)"
git push
echo "pushed; Vercel will redeploy report.goodloop.si"
