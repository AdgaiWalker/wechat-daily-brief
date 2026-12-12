#!/usr/bin/env python3
"""Property-based test suite for my-wechat-daily-brief.

Pure Python stdlib unittest with seeded deterministic randomized fuzzing
(>= 200 iterations per property, zero external packages). Covers every
implicit invariant and every counterexample/bug audited in
collect_daily_brief.py, render_daily_brief.py, and brief-motion.css.
"""

from __future__ import annotations

import copy
import datetime as dt
import html
import importlib.util
import inspect
import json
import os
from pathlib import Path
import random
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from typing import Any

SKILL_DIR = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = SKILL_DIR / "scripts"
CSS_PATH = SKILL_DIR / "assets" / "brief-motion.css"

ITERATIONS = 250
BASE_SEED = 20261207

# Exact regexes mirrored from minimal-ux-motion-guard/scripts/ux_probe.js
# JS: /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u26FF]/
# In Unicode code points, UTF-16 surrogate pairs [\uD83C-\uDBFF][\uDC00-\uDFFF]
# cover U+1F000..U+10FFFF (high surrogate 0xD83C starts at U+1F000).
UX_PROBE_EMOJI_CODEPOINT_RE = re.compile(r"[\U0001F000-\U0010FFFF\u2600-\u26FF]")
RAW_SECRET_RE = re.compile(
    r"-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----"
    r"|\bAKID[A-Za-z0-9]{12,}\b"
    # NOTE: the scheme and userinfo classes below are deliberately bounded.
    # The unbounded form `[a-zA-Z][a-zA-Z0-9+.-]*://[^...]+:[^...]+@`
    # backtracked catastrophically on long share HTML (~280KB, many URLs):
    # RAW_SECRET_RE.search took ~15s per call and the suite hung for hours.
    # Schemes are short (http/https/ftp/ssh...), so {0,15} still catches any
    # real embedded-credential URL; verified 0.04s clean, still matches
    # `https://user:secret123@example.com/x`.
    r"|[a-zA-Z][a-zA-Z0-9+.-]{0,15}://[^\s/@'\"<>]{1,200}:[^\s/@'\"<>]{1,200}@"
    r"|(?:password|passwd|secret_key|private_key|密码|口令)\s*[:=]\s*[A-Za-z0-9_!@#$%^&*+=./-]{4,}",
    re.IGNORECASE,
)
PROMPT_NEG_GUARD_RE = re.compile(
    r"(?:请勿|严禁|切勿|禁止|不要|never|do not)[\s\S]{0,60}"
    r"(?:密码|私钥|密钥|明文|凭据|secret|password|private key)",
    re.IGNORECASE,
)
WXID_RE = re.compile(r"\bwxid_[A-Za-z0-9_-]{4,}\b")
CHATROOM_RE = re.compile(r"\b\d{5,}@chatroom\b")


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, str(path))
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


def has_ux_probe_emoji(text: str) -> bool:
    """Exact UTF-16 surrogate-pair + BMP U+2600..U+26FF check matching ux_probe.js."""
    if UX_PROBE_EMOJI_CODEPOINT_RE.search(text):
        return True
    # Also verify directly on UTF-16 code units to match JS RegExp semantics 1:1.
    u16 = text.encode("utf-16-le", errors="surrogatepass")
    units = [int.from_bytes(u16[i : i + 2], "little") for i in range(0, len(u16), 2)]
    for i, cu in enumerate(units):
        if 0x2600 <= cu <= 0x26FF:
            return True
        if 0xD83C <= cu <= 0xDBFF and i + 1 < len(units) and 0xDC00 <= units[i + 1] <= 0xDFFF:
            return True
    return False


# ---- Deterministic fuzz generators ----

EMOJI_POOL = [
    "\U0001F525",  # 🔥 U+1F525 (D83D DD25)
    "\U0001F680",  # 🚀
    "\U0001F1E8\U0001F1F3",  # 🇨🇳 (D83C DDE8 D83C DDF3)
    "\U0001F9E0",  # 🧠
    "\U0001FA99",  # 🪙
    "\U0001F468\u200D\U0001F4BB",  # 👨‍💻 ZWJ sequence
    "\u2600\uFE0F",  # ☀️
    "\u26A0\uFE0F",  # ⚠️
    "\u2605",  # ★ (U+2605, inside [\u2600-\u26FF])
    "\u2705",  # ✅ (U+2705)
    "\u2728",  # ✨
    "\U00010000",  # Linear B (supplementary plane)
]

XSS_POOL = [
    "</script><script>alert(1)</script>",
    "</SCRIPT><img src=x onerror=alert(1)>",
    "<!-- <script>alert(2)</script> -->",
    '"><svg/onload=alert(3)>',
    "' onclick='alert(4)'",
    "line1\u2028line2\u2029line3",
    "A & B < C > D \"E\" 'F'",
]

SECRET_POOL = [
    "wxid_secretuser987654",
    "12345678901@chatroom",
    "-----BEGIN RSA PRIVATE KEY-----\nMIIEpAIBAAKCAQEA",
    "AKID9876543210ABCDEF",
    "https://admin:SuperPass99@internal.example.com/db",
    "password=MySecretPass123!",
    "密码: abcd1234",
]

HOSTILE_URL_POOL = [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "  javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "http://",
    "https://",
    "ftp://example.com/file",
    "http://evil.com/\x00\x0aalert",
]

SAFE_URL_POOL = [
    "https://example.com/path?a=1&b=2",
    "http://github.com/org/repo",
    "HTTPS://EXAMPLE.COM/UpperScheme",
    "https://docs.python.org/3/library/unittest.html#test-discovery",
]

BARE_MEDIA_POOL = [
    "[表情]",
    "[图片]",
    "[视频]",
    "[语音]",
    "[语音，约 3 秒]",
    "[语音，约 12.5 秒]",
    "[动画表情]",
    "[系统消息]",
    "[链接/文件]",
    "   [图片]  ",
]

FILLER_POOL = [
    "哈哈",
    "哈哈哈",
    "好的",
    "收到",
    "谢谢",
    "666",
    "ok",
    "OK",
    "nb",
    "yyds",
    "+1",
    "确实",
    "笑死",
    "嗯嗯",
]

SIGNAL_WORDS = [
    "github.com/openai/codex 发布新版本架构复盘",
    "明天 14:30 腾讯会议讨论 Claude Agent workflow 优化",
    "https://example.com/guide 这篇开源部署脚本非常详细，推荐大家看下",
    "请问 MCP skill 在 macOS 上如何避免风控问题？",
    "今天实测 Gemini CLI 和 Python 自动化工作流，延迟降低了 90% 以上，附完整代码",
]


def _rand_text(rng: random.Random, include_emoji: bool = True, include_xss: bool = False) -> str:
    parts = [f"条目{rng.randint(1, 9999)}", rng.choice(["复盘", "技术", "热点", "讨论", "更新"])]
    if include_emoji:
        parts.append(rng.choice(EMOJI_POOL))
    if include_xss:
        parts.append(rng.choice(XSS_POOL))
    return " ".join(parts)


def _make_distilled_doc(
    rng: random.Random,
    *,
    include_emoji: bool = True,
    include_xss: bool = False,
    include_secrets: bool = False,
    canary: str = "",
) -> dict[str, Any]:
    def maybe_secret(s: str) -> str:
        return f"{s} {rng.choice(SECRET_POOL)}" if include_secrets else s

    def maybe_canary(s: str) -> str:
        return f"{s} {canary}" if canary else s

    date_str = f"2026-{rng.randint(1, 12):02d}-{rng.randint(1, 28):02d}"
    todos = [
        {
            "id": f"todo-{i}",
            "title": maybe_canary(maybe_secret(_rand_text(rng, include_emoji, include_xss))),
            "source": maybe_canary(maybe_secret(f"私聊对象{i}")),
            "time": f"{rng.randint(0, 23):02d}:{rng.randint(0, 59):02d}",
            "kind": rng.choice(["private_reply", "at_me", "task"]),
            "priority": rng.choice(["high", "normal"]),
            "evidence": maybe_canary(maybe_secret(_rand_text(rng, include_emoji, include_xss))),
            "action_hint": maybe_canary(_rand_text(rng, include_emoji, include_xss)),
        }
        for i in range(rng.randint(1, 4))
    ]
    schedules = [
        {
            "id": f"sched-{i}",
            "title": maybe_canary(maybe_secret(_rand_text(rng, include_emoji, include_xss))),
            "when": f"明日 {rng.randint(8, 21):02d}:00",
            "where_or_link": maybe_canary("腾讯会议 123-456"),
            "source": maybe_canary(f"内部日程群{i}"),
            "evidence": maybe_canary(_rand_text(rng, include_emoji, include_xss)),
        }
        for i in range(rng.randint(1, 3))
    ]

    def make_knowledge(prefix: str) -> list[dict[str, Any]]:
        out = []
        for i in range(rng.randint(1, 3)):
            links: list[Any] = [
                {"label": _rand_text(rng, include_emoji, include_xss), "url": rng.choice(SAFE_URL_POOL)},
            ]
            if include_xss:
                links.append({"label": "bad", "url": rng.choice(HOSTILE_URL_POOL)})
                links.append(rng.choice(HOSTILE_URL_POOL))
            out.append(
                {
                    "id": f"{prefix}-{i}",
                    "title": maybe_secret(_rand_text(rng, include_emoji, include_xss)),
                    "takeaway": maybe_secret(_rand_text(rng, include_emoji, include_xss)),
                    "sources": [maybe_secret(f"公开信号群{i}")],
                    "tags": [_rand_text(rng, include_emoji, False)],
                    "evidence": maybe_secret(_rand_text(rng, include_emoji, include_xss)),
                    "links": links,
                }
            )
        return out

    return {
        "date": date_str + (rng.choice(EMOJI_POOL) if include_emoji else ""),
        "window_start": f"{date_str} 03:30:00" + (rng.choice(EMOJI_POOL) if include_emoji else ""),
        "window_end": f"{date_str} 20:00:00" + (rng.choice(EMOJI_POOL) if include_emoji else ""),
        "manifest": f"manifest-{rng.randint(1, 99)}" + (rng.choice(EMOJI_POOL) if include_emoji else ""),
        "summary_line": maybe_canary(maybe_secret(_rand_text(rng, include_emoji, include_xss))),
        "share_summary": maybe_secret(_rand_text(rng, include_emoji, include_xss)) if rng.random() < 0.5 else "",
        "stats": {"active_groups": rng.randint(1, 20), "raw_messages": rng.randint(10, 5000)},
        "todos": todos,
        "schedules": schedules,
        "insights": make_knowledge("ins"),
        "hotspots": make_knowledge("hot"),
        "tech": make_knowledge("tech"),
    }


class TestDailyBriefProperties(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.collect = _load_module("collect_daily_brief", SCRIPTS_DIR / "collect_daily_brief.py")
        cls.render = _load_module("render_daily_brief", SCRIPTS_DIR / "render_daily_brief.py")
        cls.css_text = CSS_PATH.read_text(encoding="utf-8")

    # ------------------------------------------------------------------
    # Property 1: Temporal Window Monotonicity & Boundedness
    # ------------------------------------------------------------------
    def test_temporal_window_monotonicity_and_boundedness(self) -> None:
        rng = random.Random(BASE_SEED + 1)
        sig = inspect.signature(self.collect.compute_window)
        accepts_now = "now" in sig.parameters

        for _ in range(ITERATIONS):
            year = rng.randint(2024, 2027)
            month = rng.randint(1, 12)
            day = rng.randint(1, 28)
            date_str = f"{year:04d}-{month:02d}-{day:02d}"
            ch = rng.randint(0, 23)
            cm = rng.randint(0, 59)

            # Case A: until_now=False -> strictly 24h ending at (date, ch, cm)
            s_base, e_base = self.collect.compute_window(date_str, ch, cm, False)
            self.assertLess(s_base, e_base)
            self.assertEqual(e_base - s_base, dt.timedelta(days=1))
            self.assertEqual((e_base.hour, e_base.minute, e_base.second), (ch, cm, 0))

            # Case B: until_now=True (including far-past dates!)
            if accepts_now:
                delta_days = rng.randint(-10, 30)
                fake_now = e_base + dt.timedelta(days=delta_days, hours=rng.randint(0, 23), minutes=rng.randint(0, 59))
                s_ext, e_ext = self.collect.compute_window(date_str, ch, cm, True, now=fake_now)
            else:
                s_ext, e_ext = self.collect.compute_window(date_str, ch, cm, True)

            self.assertEqual(s_ext, s_base)
            self.assertLess(s_ext, e_ext)
            span = e_ext - s_ext
            self.assertGreaterEqual(span, dt.timedelta(days=1))
            # Crucial boundedness invariant: even with --date <past> --until-now,
            # a single logic-day brief MUST NEVER silently expand beyond 48 hours!
            self.assertLessEqual(
                span,
                dt.timedelta(days=2),
                f"Unbounded window for date={date_str}, cutoff={ch:02d}:{cm:02d}, until_now=True: span={span}",
            )

    # ------------------------------------------------------------------
    # Property 2: Noise-Filter Determinism, Cap, Order & Exclusion
    # ------------------------------------------------------------------
    def test_noise_filter_determinism_cap_order_and_exclusion(self) -> None:
        rng = random.Random(BASE_SEED + 2)
        for _ in range(ITERATIONS):
            n_msgs = rng.randint(0, 60)
            msgs: list[dict[str, Any]] = []
            for idx in range(n_msgs):
                t_str = f"2026-12-07 {idx // 60:02d}:{idx % 60:02d}:00"
                roll = rng.random()
                if roll < 0.15:
                    msgs.append({"time": t_str, "sender": "系统", "type": "系统", "content": "某人加入了群聊"})
                elif roll < 0.30:
                    msgs.append({"time": t_str, "sender": f"U{idx}", "type": "图片", "content": rng.choice(BARE_MEDIA_POOL)})
                elif roll < 0.42:
                    msgs.append({"time": t_str, "sender": f"U{idx}", "type": "文本", "content": f'"张三" 拍了拍 "李四"'})
                elif roll < 0.55:
                    msgs.append({"time": t_str, "sender": f"U{idx}", "type": "文本", "content": rng.choice(FILLER_POOL)})
                elif roll < 0.62:
                    msgs.append({"time": t_str, "sender": f"U{idx}", "type": "文本", "content": "   \n\t  "})
                else:
                    msgs.append(
                        {
                            "time": t_str,
                            "sender": f"U{idx}",
                            "type": rng.choice(["文本", "链接/文件"]),
                            "content": f"[#{idx:03d}] " + rng.choice(SIGNAL_WORDS),
                        }
                    )

            snapshot = copy.deepcopy(msgs)
            cap = rng.choice([-5, -1, 0, 1, 5, 15, 120])

            # Determinism & non-mutation
            sig1 = self.collect.filter_signal_messages(msgs, cap)
            sig2 = self.collect.filter_signal_messages(msgs, cap)
            self.assertEqual(sig1, sig2)
            self.assertEqual(msgs, snapshot)

            sch1 = self.collect.filter_schedule_messages(msgs)
            sch2 = self.collect.filter_schedule_messages(msgs)
            self.assertEqual(sch1, sch2)
            self.assertEqual(msgs, snapshot)

            # Cap invariant
            self.assertLessEqual(len(sig1), max(0, cap), f"Signal cap violated for cap={cap}: got {len(sig1)}")
            self.assertLessEqual(len(sch1), 80)

            # Chronological order preservation (timestamps non-decreasing)
            sig_times = [m["time"] for m in sig1]
            self.assertEqual(sig_times, sorted(sig_times))
            sch_times = [m["time"] for m in sch1]
            self.assertEqual(sch_times, sorted(sch_times))

            # Bare-media / pat / system / filler exclusion & field bounds
            for out_list in (sig1, sch1):
                for m in out_list:
                    self.assertNotEqual(m.get("type"), "系统")
                    self.assertFalse(self.collect.is_noise_message(m), f"Noise leaked into output: {m}")
                    self.assertLessEqual(len(m["content"]), 420)
                    self.assertLessEqual(len(m["urls"]), 3)

    def test_noise_classifier_explicit_cases(self) -> None:
        for bare in BARE_MEDIA_POOL:
            self.assertTrue(self.collect.is_noise_message({"type": "文本", "content": bare}), bare)
        for filler in FILLER_POOL:
            self.assertTrue(self.collect.is_noise_message({"type": "文本", "content": filler}), filler)
        self.assertTrue(self.collect.is_noise_message({"type": "系统", "content": "重要会议通知"}))
        self.assertTrue(self.collect.is_noise_message({"type": "文本", "content": '"A"拍了拍"B"'}))
        self.assertTrue(self.collect.is_noise_message({"type": "文本", "content": ""}))
        self.assertTrue(self.collect.is_noise_message({"type": "文本", "content": "[链接/文件]   "}))
        self.assertFalse(self.collect.is_noise_message({"type": "文本", "content": "明天 10:00 腾讯会议讨论架构"}))

    # ------------------------------------------------------------------
    # Property 3: pending Schema Compatibility (text/content & from/sender)
    # ------------------------------------------------------------------
    def test_pending_dual_schema_compatibility(self) -> None:
        rng = random.Random(BASE_SEED + 3)
        for i in range(ITERATIONS):
            use_text_key = rng.choice([True, False])
            use_from_key = rng.choice([True, False])
            priv_msg_token = f"PRIV_TOKEN_{i}_{rng.randint(1000, 9999)}"
            grp_msg_token = f"GRP_TOKEN_{i}_{rng.randint(1000, 9999)}"
            sender_token = f"SENDER_{i}_{rng.randint(100, 999)}"

            priv_msg = {"text": priv_msg_token} if use_text_key else {"content": priv_msg_token}
            grp_item: dict[str, Any] = {
                "time": "2026-12-07 10:00:00",
                "chat": "核心研发群",
                ("from" if use_from_key else "sender"): sender_token,
                ("text" if use_text_key else "content"): grp_msg_token,
            }
            payload = {
                "date": "2026-12-07",
                "window_start": "2026-12-06 03:30:00",
                "window_end": "2026-12-07 20:00:00",
                "decrypt": {"manifest": "m1", "summary": "ok"},
                "stats": {"matched_groups": 1, "raw_messages": 2, "kept_messages": 1},
                "pending": {
                    "counts": {"private": 1, "at_me": 1},
                    "private_pending": [
                        {
                            "chat": "好友甲",
                            "last_time": "2026-12-07 09:30:00",
                            "unread_count": 1,
                            "courtesy_only": False,
                            "messages": [priv_msg],
                        }
                    ],
                    "groups": {rng.choice(["at_me", "quote_me", "mention_me", "at_all"]): [grp_item]},
                    "money": {},
                    "missed_calls": [],
                },
                "schedule_groups": [],
                "signal_groups": [],
            }
            md = self.collect.build_pack_markdown(payload)
            self.assertIn(priv_msg_token, md)
            self.assertIn(grp_msg_token, md)
            self.assertIn(sender_token, md)

    # ------------------------------------------------------------------
    # Property 4: Collector Privacy Redaction (zero wxid / chatroom / secrets / XML)
    # ------------------------------------------------------------------
    def test_collector_privacy_redaction(self) -> None:
        rng = random.Random(BASE_SEED + 4)
        for i in range(ITERATIONS):
            secret = rng.choice(SECRET_POOL)
            xml_blob = f"<msg><appmsg><title>RawXML{i}</title></appmsg></msg>"
            msgs = [
                {
                    "time": "2026-12-07 12:00:00",
                    "sender": f"wxid_sender_{i:04d}",
                    "type": "文本",
                    "content": f"明天 15:00 讨论 github 架构 {secret} {xml_blob}",
                }
            ]
            kept_sig = self.collect.filter_signal_messages(msgs, 50)
            kept_sch = self.collect.filter_schedule_messages(msgs)
            payload = {
                "date": "2026-12-07",
                "window_start": "2026-12-06 03:30:00",
                "window_end": "2026-12-07 20:00:00",
                "decrypt": {"manifest": "m1", "summary": "ok"},
                "stats": {"matched_groups": 1, "raw_messages": 1, "kept_messages": len(kept_sig)},
                "pending": {
                    "counts": {},
                    "private_pending": [
                        {
                            "chat": f"wxid_priv_{i:04d}",
                            "last_time": "2026-12-07 12:00:00",
                            "unread_count": 1,
                            "messages": [{"text": f"发你凭据 {secret} {xml_blob}"}],
                        }
                    ],
                    "groups": {
                        "at_me": [
                            {
                                "time": "2026-12-07 12:00:00",
                                "chat": f"123456{i:04d}@chatroom",
                                "from": f"wxid_grp_{i:04d}",
                                "text": f"看下 {secret}",
                            }
                        ]
                    },
                    "money": {},
                    "missed_calls": [],
                },
                "schedule_groups": [{"name": "日程群", "raw_count": 1, "media_counts": {}, "messages": kept_sch}],
                "signal_groups": [{"name": "信号群", "raw_count": 1, "media_counts": {}, "messages": kept_sig}],
            }
            md = self.collect.build_pack_markdown(payload)
            self.assertIsNone(WXID_RE.search(md), f"wxid leaked in collector pack md: {md[:300]}")
            self.assertIsNone(CHATROOM_RE.search(md), f"@chatroom leaked in collector pack md")
            self.assertIsNone(RAW_SECRET_RE.search(md), f"Secret leaked in collector pack md: {secret}")
            self.assertNotIn("<msg>", md, "Raw XML leaked in collector pack md")

    # ------------------------------------------------------------------
    # Property 5: Zero-Emoji Closure Matching ux_probe.js
    # ------------------------------------------------------------------
    def test_zero_emoji_closure(self) -> None:
        rng = random.Random(BASE_SEED + 5)
        for _ in range(ITERATIONS):
            doc = _make_distilled_doc(rng, include_emoji=True, include_xss=False)
            md = self.render.build_markdown(doc)
            html_out = self.render.build_html(doc, self.css_text, md)
            share_out = self.render.build_share_html(doc)

            self.assertFalse(has_ux_probe_emoji(md), f"Emoji leaked in Markdown: {md[:200]}")
            self.assertFalse(has_ux_probe_emoji(html_out), "Emoji leaked in personal HTML")
            self.assertFalse(has_ux_probe_emoji(share_out), "Emoji leaked in share HTML")

            # Idempotence of strip_emoji
            sample = _rand_text(rng, include_emoji=True)
            once = self.render.strip_emoji(sample)
            twice = self.render.strip_emoji(once)
            self.assertEqual(once, twice)
            self.assertFalse(has_ux_probe_emoji(once))

    # ------------------------------------------------------------------
    # Property 6: Privacy Non-Interference (build_share_html & #ai-prompt-text)
    # ------------------------------------------------------------------
    def test_privacy_non_interference_share_html_and_ai_prompt(self) -> None:
        rng = random.Random(BASE_SEED + 6)
        prompt_re = re.compile(r'<pre[^>]*id="ai-prompt-text"[^>]*>(.*?)</pre>', re.DOTALL)

        for i in range(ITERATIONS):
            canary_a = f"CANARY_PRIVATE_A_{i}_{rng.randint(10000, 99999)}"
            canary_b = f"CANARY_PRIVATE_B_{i}_{rng.randint(10000, 99999)}"

            doc_a = _make_distilled_doc(rng, include_emoji=True, include_secrets=True, canary=canary_a)
            doc_b = copy.deepcopy(doc_a)
            # Mutate ONLY private fields (todos, schedules, summary_line, manifest)
            doc_b["todos"] = [
                {"id": "t-mut", "title": canary_b, "source": f"私聊{canary_b}", "time": "09:00", "evidence": canary_b}
            ]
            doc_b["schedules"] = [
                {"id": "s-mut", "title": canary_b, "when": "明天", "where_or_link": canary_b, "source": canary_b}
            ]
            doc_b["summary_line"] = f"个人主线 {canary_b}"
            doc_b["manifest"] = f"manifest-{canary_b}"

            share_a = self.render.build_share_html(doc_a)
            share_b = self.render.build_share_html(doc_b)

            # Strict non-interference: mutating private fields MUST NOT change share HTML by a single byte!
            self.assertEqual(share_a, share_b, "Non-interference violated: private fields affected build_share_html")
            self.assertNotIn(canary_a, share_a)
            self.assertNotIn(canary_b, share_a)

            # Zero wxid / chatroom / secrets in share HTML
            self.assertIsNone(WXID_RE.search(share_a), "wxid leaked in build_share_html")
            self.assertIsNone(CHATROOM_RE.search(share_a), "@chatroom leaked in build_share_html")
            self.assertIsNone(RAW_SECRET_RE.search(share_a), "Secret leaked in build_share_html")

            # TB-05: componentized personal HTML embeds negative guard and redactSensitive for #ai-prompt-text
            md_a = self.render.build_markdown(doc_a)
            html_a = self.render.build_html(doc_a, self.css_text, md_a)
            self.assertIn('id="brief-md-source"', html_a)
            self.assertIsNotNone(PROMPT_NEG_GUARD_RE.search(html_a), "TB-05 negative guard missing in component bundle")
            self.assertIn("redactSensitive", html_a)

    # ------------------------------------------------------------------
    # Property 7: HTML/JS XSS, </script> Breakout Safety & safe_url Whitelist
    # ------------------------------------------------------------------
    def test_xss_script_breakout_and_safe_url(self) -> None:
        rng = random.Random(BASE_SEED + 7)
        script_re = re.compile(r"<script>(.*?)</script>", re.DOTALL | re.IGNORECASE)
        boot_re = re.compile(r"var (?:BOOT|B)\s*=\s*(\{)")

        # Direct safe_url checks
        for bad in HOSTILE_URL_POOL:
            self.assertEqual(self.render.safe_url(bad), "", f"Hostile URL accepted: {bad!r}")
        for good in SAFE_URL_POOL:
            out = self.render.safe_url(good)
            self.assertTrue(out.lower().startswith(("http://", "https://")), f"Valid URL rejected: {good!r}")
            self.assertFalse(has_ux_probe_emoji(out))

        for _ in range(ITERATIONS):
            doc = _make_distilled_doc(rng, include_emoji=True, include_xss=True)
            md = self.render.build_markdown(doc)
            html_out = self.render.build_html(doc, self.css_text, md)
            share_out = self.render.build_share_html(doc)

            # Embedded Markdown script + modular component scripts (no breakout!)
            # Count must equal the components embedded by render: every file in
            # web/components/*.js plus vendor/html2canvas.min.js (12 as of
            # 2026-12-11; was 6 when this test was written). If you add or
            # remove a component, update this number to match.
            md_blocks = re.findall(r'<script type="text/markdown" id="brief-md-source">(.*?)</script>', html_out, re.DOTALL)
            self.assertEqual(len(md_blocks), 1, "Expected exactly 1 embedded Markdown script block")
            self.assertNotIn("</", md_blocks[0])
            self.assertNotIn("<!--", md_blocks[0])
            self.assertNotIn("\u2028", md_blocks[0])
            self.assertNotIn("\u2029", md_blocks[0])

            comp_blocks = re.findall(r'<script data-component="([^"]+)">(.*?)</script>', html_out, re.DOTALL)
            self.assertEqual(len(comp_blocks), 13, f"Expected 13 modular component scripts, found {len(comp_blocks)}")

            # No raw injected XSS tags in HTML or Share HTML
            for rendered in (html_out, share_out):
                self.assertNotIn("<svg/onload=alert(3)>", rendered)
                self.assertNotIn("<img src=x onerror=alert(1)>", rendered)
                self.assertNotIn("<script>alert(1)</script>", rendered)
                self.assertNotIn('href="javascript:', rendered.lower())
                self.assertNotIn('href="data:', rendered.lower())

            # Share HTML must have zero <script> tags
            self.assertEqual(len(script_re.findall(share_out)), 0)

            # Markdown must not leak javascript:/data:/vbscript: links
            self.assertNotIn("javascript:alert", md.lower())
            self.assertNotIn("data:text/html", md.lower())
            self.assertNotIn("vbscript:", md.lower())

            # Zero innerHTML usage in FIRST-PARTY components only.
            # Security boundary: first-party code must contain zero
            # "innerHTML" (brief-header.js builds its static Lucide SVGs
            # with DOMParser, never with innerHTML, and no user data ever
            # flows into markup). The vendor bundle
            # "vendor/html2canvas.min.js" is excluded by name: its single
            # "innerHTML" is html2canvas's SUPPORT_WORD_BREAKING capability
            # probe, which writes a static string (an emoji entity, or "")
            # into a temporary probe element and removes it after measuring
            # -- no user data, not a sink for injected content.
            first_party_js = "\n".join(
                body for name, body in comp_blocks
                if not name.startswith("vendor/")
            )
            self.assertNotIn("innerHTML", first_party_js)

    # ------------------------------------------------------------------
    # Property 8: Private File Permissions (0700 dir / 0600 file)
    # ------------------------------------------------------------------
    def test_private_file_permissions(self) -> None:
        with tempfile.TemporaryDirectory(prefix="brief-perm-test-") as tmp:
            root = Path(tmp)

            # Collector private dir/file
            c_dir = root / "collect_priv"
            c_file = c_dir / "2026-12-07.json"
            self.collect.write_private_text(c_file, "{}")
            self.assertEqual(stat.S_IMODE(c_dir.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(c_file.stat().st_mode), 0o600)

            # Renderer private dir/file
            r_dir = root / "render_priv"
            r_file = r_dir / "2026-12-07.html"
            self.render.write_private_text(r_file, "<html></html>")
            self.assertEqual(stat.S_IMODE(r_dir.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(r_file.stat().st_mode), 0o600)

            # Renderer _copy_private (if present) must also chmod parent dir to 0700 & file to 0600
            if hasattr(self.render, "_copy_private"):
                copy_dir = root / "copy_priv"
                copy_file = copy_dir / "latest.html"
                self.render._copy_private(r_file, copy_file)
                self.assertEqual(stat.S_IMODE(copy_dir.stat().st_mode), 0o700)
                self.assertEqual(stat.S_IMODE(copy_file.stat().st_mode), 0o600)

    # ------------------------------------------------------------------
    # Property 9: Render Idempotence & Anti-Clobber / Tombstone Contracts
    # ------------------------------------------------------------------
    def test_render_idempotence_and_ux_contracts(self) -> None:
        rng = random.Random(BASE_SEED + 9)
        for _ in range(ITERATIONS):
            doc = _make_distilled_doc(rng, include_emoji=True, include_xss=False)
            doc_copy = copy.deepcopy(doc)

            md1 = self.render.build_markdown(doc)
            md2 = self.render.build_markdown(doc)
            self.assertEqual(md1, md2)

            h1 = self.render.build_html(doc, self.css_text, md1)
            h2 = self.render.build_html(doc, self.css_text, md2)
            self.assertEqual(h1, h2)

            s1 = self.render.build_share_html(doc)
            s2 = self.render.build_share_html(doc)
            self.assertEqual(s1, s2)

            # Input dict must not be mutated
            self.assertEqual(doc, doc_copy)

        # Structural tombstone & anti-clobber contracts in componentized HTML
        sample_doc = _make_distilled_doc(random.Random(BASE_SEED), include_emoji=False)
        sample_md = self.render.build_markdown(sample_doc)
        sample_html = self.render.build_html(sample_doc, self.css_text, sample_md)

        for drawer_id in ("brief-controls-drawer", "brief-ai-drawer", "brief-fallback-panel"):
            self.assertIn(drawer_id, sample_html)
        self.assertIn("primary-cta", sample_html)
        self.assertIn("brief-note-form", sample_html)
        self.assertIn("novalidate", sample_html)
        self.assertIn("data-ai-prompt", sample_html)
        self.assertIn("data-user-dirty", sample_html)
        self.assertIn("refreshState", sample_html)
        self.assertIn("ux:background-sync", sample_html)
        self.assertIn("compositionend", sample_html)
        self.assertIn("500", sample_html)
        self.assertIn("200", sample_html)
        self.assertIn("registerSection", sample_html)
        self.assertFalse(has_ux_probe_emoji(self.css_text))

    # ------------------------------------------------------------------
    # Property 10: Zero WeChat Memory Injection Static Guard (INV-10)
    # ------------------------------------------------------------------
    def test_zero_wechat_memory_injection_guard(self) -> None:
        forbidden = re.compile(
            r"\b(?:frida|extract_keys|task_for_pid|OpenProcess|ReadProcessMemory|mach_vm_read)\b|WeChat\.app",
            re.IGNORECASE,
        )
        for pattern in ("scripts/*.py", "web/components/*.js", "web/*.html"):
            for path in SKILL_DIR.glob(pattern):
                text = path.read_text(encoding="utf-8")
                self.assertIsNone(
                    forbidden.search(text),
                    f"Forbidden memory-injection / WeChat spawn token found in {path}",
                )

    # ------------------------------------------------------------------
    # Property 11: Markdown-First Component Embedding & Custom Sections
    # ------------------------------------------------------------------
    def test_markdown_first_component_embedding_and_extensibility(self) -> None:
        rng = random.Random(BASE_SEED + 11)
        for i in range(ITERATIONS):
            secret = rng.choice(SECRET_POOL)
            emoji = rng.choice(EMOJI_POOL)
            canary = f"PRIVATE_TODO_{i}"
            custom_heading = f"扩展专栏{i}"
            raw_md = (
                f"# 微信每日日报 · 2026-12-07 {emoji}\n\n"
                f"- 时间窗口：`2026-12-06 03:30:00` -> `2026-12-07 18:00:00`\n"
                f"- 增量清单：`manifest-{canary}`\n"
                f"- 今日主线：个人主线 {canary}\n"
                f"- 公开摘要：公开进展 {secret} {emoji}\n\n"
                f"## 待办 (1)\n- [ ] [高优] {canary}（来源：私聊 · 09:00）\n\n"
                f"## 日程 (1)\n- 14:00 | {canary} 会议（来源：群）\n\n"
                f"## 干货 (1)\n- **技巧 </script><!-- {emoji}**（核心群）\n"
                f"  - 核心结论：结论 {secret}\n"
                f"  - 链接：坏链 (javascript:alert(1))\n"
                f"  - 链接：好链 (https://example.com/{i})\n\n"
                f"## {custom_heading}\n- **自定义条目 {i}**（扩展来源）\n  - 核心结论：可扩展内容\n"
            )
            personal_html = self.render.render_from_markdown(raw_md, mode="personal", css_text=self.css_text)
            share_html = self.render.render_from_markdown(raw_md, mode="share", css_text=self.css_text)

            self.assertFalse(has_ux_probe_emoji(personal_html))
            self.assertFalse(has_ux_probe_emoji(share_html))
            self.assertIn(custom_heading, personal_html)
            self.assertIn(custom_heading, share_html)
            self.assertNotIn("javascript:alert", personal_html.lower())
            self.assertNotIn("javascript:alert", share_html.lower())

            # Share mode strictly drops private todos, schedules, personal summary, manifest, and secrets
            self.assertNotIn(canary, share_html)
            self.assertIsNone(RAW_SECRET_RE.search(share_html))
            self.assertIsNone(WXID_RE.search(share_html))
            self.assertIsNone(CHATROOM_RE.search(share_html))

            # Embedded script block has zero breakout
            for h in (personal_html, share_html):
                m = re.findall(r'<script type="text/markdown" id="brief-md-source">(.*?)</script>', h, re.DOTALL)
                self.assertEqual(len(m), 1)
                self.assertNotIn("</", m[0])
                self.assertNotIn("<!--", m[0])


    # ------------------------------------------------------------------
    # Property 12: Nine-Screen (TRIZ) Template Wiring
    # ------------------------------------------------------------------
    def test_nine_screen_template_wiring(self) -> None:
        # Component ships in the template and is embedded by the renderer,
        # with its ns- CSS; the app dispatches 九屏幕 sections to it.
        self.assertIn("brief-nine-screen.js", self.render.COMPONENT_FILES)
        self.assertTrue((SKILL_DIR / "web/components/brief-nine-screen.js").is_file())
        for selector in (".ns-grid", ".ns-cell-center", ".ns-cell-empty", ".ns-tag"):
            self.assertIn(selector, self.css_text)

        sample_md = (SKILL_DIR / "briefs/sample.md").read_text(encoding="utf-8")
        self.assertIn("## 九屏幕 · 今日第一条", sample_md)

        personal_html = self.render.render_from_markdown(sample_md, mode="personal", css_text=self.css_text)
        share_html = self.render.render_from_markdown(sample_md, mode="share", css_text=self.css_text)
        for h in (personal_html, share_html):
            self.assertIn('data-component="brief-nine-screen.js"', h)
            self.assertIn("九屏幕 · 今日第一条", h)
            self.assertIn("决定：先测", h)
        # Nine-screen present in share mode must not weaken todo/schedule stripping.
        self.assertNotIn("示例待办", share_html)
        self.assertNotIn("示例日程", share_html)

        # Parse contract, exercised with the real JS when node is available:
        # 3-9 cell subset with centre decision parses; missing centre,
        # missing decision, and out-of-order cells are rejected (null).
        node = shutil.which("node")
        if not node:
            self.skipTest("node not available for nine-screen parse contract")
        harness = (
            "global.window = global;"
            "require(process.argv[2]);"
            "require(process.argv[1]);"
            # The shipped sample must parse as a 5-cell subset via the real md-parser.
            "const fs = require('fs');"
            "const doc = global.BriefMdParser.parse(fs.readFileSync(process.argv[3], 'utf8'));"
            "const sampleSec = doc.sections.find(s => s.title.indexOf('九屏幕') === 0);"
            "const sampleParsed = global.BriefComponents.NineScreen.parseCells(sampleSec);"
            "if (!sampleParsed || sampleParsed.count !== 5) process.exit(6);"
            "const parse = global.BriefComponents.NineScreen.parseCells;"
            "const sec = titles => ({title:'九屏幕 · 今日第一条',"
            " items: titles.map(t => ({title: t, links: []}))});"
            "const ok = parse(sec(['超系统·现在：[资源] 甲',"
            " '系统·现在：[重定义] 真问题不是甲而是乙；决定：先测。最小第一步：丙',"
            " '子系统·未来：[动作] 丁，成本 0 元、10 分钟']));"
            "if (!ok || ok.count !== 3 || !ok.cells[4]) process.exit(2);"
            "const noCentre = parse(sec(['超系统·现在：[资源] 甲',"
            " '系统·过去：[资源] 乙', '子系统·现在：[资源] 丙']));"
            "if (noCentre) process.exit(3);"
            "const noDecision = parse(sec(['超系统·现在：[资源] 甲',"
            " '系统·现在：[重定义] 乙', '子系统·现在：[资源] 丙']));"
            "if (noDecision) process.exit(4);"
            "const outOfOrder = parse(sec(['系统·现在：[重定义] 甲；决定：做',"
            " '超系统·现在：[资源] 乙', '子系统·现在：[资源] 丙']));"
            "if (outOfOrder) process.exit(5);"
        )
        proc = subprocess.run(
            [node, "-e", harness, str(SKILL_DIR / "web/components/brief-nine-screen.js"),
             str(SKILL_DIR / "web/components/md-parser.js"), str(SKILL_DIR / "briefs/sample.md")],
            capture_output=True, text=True, timeout=30,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
