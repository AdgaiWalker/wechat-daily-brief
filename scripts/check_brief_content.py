#!/usr/bin/env python3
"""Content-quality gate for the merged daily brief (2026-12-14 audit rules).

Mechanical checks only; judgment stays with the synthesis step. Fails (exit 1)
when a merged brief Markdown violates the hard content rules (see docs/content-gates.md):
  - no 热榜信号 section (raw signal never enters the brief)
  - no filler columns: AI 数据 / AI 教育 with a single item are dropped whole
  - 今日必读 carries title + one judgment line only (no 原文 link, no 摘要
    duplicate of the column entry)
  - 值得做 items carry 谁付钱 / 今天第一步 / 验收 / 放弃条件 (four fields)
  - 优惠 items carry a price and a 截止/失效 date; vendors in BANNED_VENDORS are excluded
  - 重要度 >= 4 requires a labelled date (日期未标注 cannot be 4+)
  - 今日主线 answers 今天改什么 (contains an action relation marker)
  - 待办 carries no sales pitches; 日程 carries no past dates
Usage: check_brief_content.py <brief.md> [--date YYYY-MM-DD]
"""
from __future__ import annotations

import argparse
import re

# Configure for your own brief: vendors you never want promoted, and
# section titles that are projections/internal (exempt from dedupe).
BANNED_VENDORS: tuple[str, ...] = ()
PROJECTION_SECTIONS = ("今日主线", "公开摘要", "今日必读", "值得做")
import sys
from datetime import date
from pathlib import Path

SALES_RE = re.compile(r"活动价|双12|双11|续费|充值优惠|商标出售|企业版需要|限时优惠.*联系")
ACTION_MARKERS = ("今天", "动作", "改", "先测", "做", "不做", "停", "关系")


def parse_sections(md: str) -> list[tuple[str, list[str]]]:
    sections: list[tuple[str, list[str]]] = []
    current: tuple[str, list[str]] | None = None
    for line in md.splitlines():
        m = re.match(r"^## (.+?)(?: \(\d+\))?$", line)
        if m:
            current = (m.group(1).strip(), [])
            sections.append(current)
        elif current is not None:
            current[1].append(line)
    return sections


def items(lines: list[str]) -> list[list[str]]:
    out: list[list[str]] = []
    for line in lines:
        if re.match(r"^- ", line):
            out.append([line])
        elif out and line.strip():
            out[-1].append(line)
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("brief")
    ap.add_argument("--date", default="")
    args = ap.parse_args()
    md = Path(args.brief).read_text(encoding="utf-8")
    brief_date = args.date
    if not brief_date:
        m = re.search(r"(\d{4}-\d{2}-\d{2})", md)
        brief_date = m.group(1) if m else date.today().isoformat()
    problems: list[str] = []
    sections = parse_sections(md)
    by_title = {t: lines for t, lines in sections}

    if "热榜信号" in by_title:
        problems.append("热榜信号节存在：原始信号不进日报，整节删")
    for filler in ("AI 数据", "AI 教育"):
        if filler in by_title and len(items(by_title[filler])) <= 1:
            problems.append(f"{filler} 只有 ≤1 条：凑栏，整节省略")

    mainline = "\n".join(by_title.get("今日主线", [])).strip()
    if mainline and "今日无单一主线" not in mainline:
        if not any(k in mainline for k in ACTION_MARKERS[2:]):
            problems.append("今日主线未回答今天改什么：缺与他三端的关系/动作句")

    for it in items(by_title.get("今日必读", [])):
        body = "\n".join(it)
        if "原文：" in body or "摘要：" in body:
            problems.append(f"今日必读重复栏目正文（只留标题+一句判断）：{it[0][:60]}")

    for it in items(by_title.get("值得做", [])):
        body = "\n".join(it)
        for field in ("谁付钱", "第一步", "验收", "放弃"):
            if field not in body:
                problems.append(f"值得做缺「{field}」：{it[0][:60]}")

    for title, lines in sections:
        if title.startswith("优惠"):
            for it in items(lines):
                body = "\n".join(it)
                if any(v in body for v in BANNED_VENDORS):
                    problems.append(f"优惠含已弃用厂商：{it[0][:60]}")
                if not re.search(r"截止|失效|至\s*\d|有效期", body):
                    problems.append(f"优惠无截止/失效日：{it[0][:60]}")
                if not re.search(r"\d+\s*(元|美元|\$|折|%)", body):
                    problems.append(f"优惠无价格：{it[0][:60]}")
        for it in items(lines):
            head = it[0]
            imp = re.search(r"重要度\s*(\d)", head)
            if imp and int(imp.group(1)) >= 4 and "日期未标注" in head:
                problems.append(f"重要度≥4 但日期未标注：{head[:60]}")
            if imp and int(imp.group(1)) >= 4 and "仅摘要核对" in head:
                problems.append(f"重要度≥4 但仅摘要核对：{head[:60]}")

    for it in items(by_title.get("待办", [])):
        if SALES_RE.search("\n".join(it)):
            problems.append(f"待办含销售私聊：{it[0][:60]}")
    for it in items(by_title.get("日程", [])):
        for d in re.findall(r"(\d{4}-\d{2}-\d{2})", it[0]):
            if d < brief_date:
                problems.append(f"日程已过期（{d} < {brief_date}）：{it[0][:60]}")

    # Unified dedupe (2026-12-14): same URL or title in two non-judgment
    # sections is a duplicate. Judgment layer （主线/摘要/必读/九屏幕/值得做/
    # voice） is a projection of the columns and may cite their links.
    judgment = PROJECTION_SECTIONS
    seen_url: dict[str, str] = {}
    seen_title: dict[str, str] = {}
    for title, lines in sections:
        if title in judgment or title.startswith("九屏幕") or "voice" in title:
            continue
        for it in items(lines):
            body = "\n".join(it)
            for url in re.findall(r"\((https?://[^)\s]+)\)", body):
                if url in seen_url and seen_url[url] != title:
                    problems.append(f"去重：同一原文链接出现在「{seen_url[url]}」与「{title}」：{url}")
                seen_url.setdefault(url, title)
            m = re.match(r"^- \*\*(.+?)\*\*", it[0])
            if m:
                key = re.sub(r"\s+", "", m.group(1))
                if key in seen_title and seen_title[key] != title:
                    problems.append(f"去重：同一标题出现在「{seen_title[key]}」与「{title}」：{m.group(1)[:50]}")
                seen_title.setdefault(key, title)

    if problems:
        print(f"FAIL check-brief-content: {len(problems)} 个问题")
        for p in problems:
            print("-", p)
        return 1
    print("PASS check-brief-content: 0 问题")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
