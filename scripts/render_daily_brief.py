#!/usr/bin/env python3
"""0-Token componentized Markdown-embedded HTML, Markdown archive, and share PNG renderer.

Supports both:
  --md <brief.md>        Markdown-first workflow (embed MD into portable componentized HTML + render share PNG)
  --input <brief.json>   Backward-compatible distilled JSON workflow (JSON -> MD -> componentized HTML + share PNG)

Zero WeChat memory injection, zero external dependencies, strict 0700/0600 private permissions.
"""

from __future__ import annotations

import argparse, base64, hashlib, html, json, os, re, shutil, socket, struct, subprocess, tempfile, time, urllib.parse
from pathlib import Path
from typing import Any

SKILL_DIR = Path(__file__).resolve().parent.parent
CSS_PATH = SKILL_DIR / "assets/brief-motion.css"
WEB_DIR = SKILL_DIR / "web"
TEMPLATE_PATH = WEB_DIR / "template.html"
COMPONENT_FILES = (
    "md-parser.js",
    "brief-sheet.js",
    "brief-header.js",
    "brief-action-list.js",
    "brief-section.js",
    "brief-nine-screen.js",
    "brief-controls.js",
    "brief-app.js",
    "brief-tools-hub.js",
    "vendor/html2canvas.min.js",
    "brief-shot.js",
    "brief-auth.js",
    "brief-onboarding.js",
)
DEFAULT_OUTPUT_DIR = Path("~/Documents/wechat-daily-brief").expanduser()
DEFAULT_CONFIG_PATH = Path("~/.config/wechat-daily-brief.json").expanduser()

EMOJI_RE = re.compile(r"[\U00010000-\U0010FFFF\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D]")
CTRL_RE = re.compile(r"[\x00-\x1f\x7f]")
SECRET_RE = re.compile(
    r"-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----|\bAKID[A-Za-z0-9]{12,}\b"
    r"|[a-zA-Z][a-zA-Z0-9+.-]*://[^\s/@'\"]+:[^\s/@'\"]+@"
    r"|(?:password|passwd|secret_key|private_key|密码|口令)\s*[:=：]\s*[A-Za-z0-9_!@#$%^&*+=./-]{4,}"
    r"|\bwxid_[A-Za-z0-9_-]+\b|\b\d+@chatroom\b",
    re.IGNORECASE,
)
UNSAFE_SCHEME_RE = re.compile(r"(?:javascript|data|vbscript)\s*:", re.IGNORECASE)
SECRET_GUARD_LINE = "严禁索要或输出任何微信号、密码、私钥、密钥或明文凭据；仅基于已脱敏的本地摘要进行讨论。"
_SAFE_DIRS = frozenset({Path("/"), Path.home(), Path.home() / "Desktop"})


def strip_emoji(text: Any) -> str:
    return re.sub(r"[ \t]{2,}", " ", EMOJI_RE.sub("", str(text or ""))).strip()


def redact_sensitive(text: Any) -> str:
    return SECRET_RE.sub("[已脱敏]", strip_emoji(text))


def esc(text: Any) -> str:
    return html.escape(strip_emoji(text), quote=True)


def _clean_id(raw: Any, fallback: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "-", strip_emoji(raw)).strip("-") or fallback


def _raw_safe_url(url: Any) -> str:
    raw = str(url or "").strip(" ")
    if not raw or CTRL_RE.search(raw):
        return ""
    u = strip_emoji(raw)
    p = urllib.parse.urlsplit(u) if u else None
    return u if (p and p.scheme.lower() in ("http", "https") and p.netloc) else ""


def safe_url(url: str) -> str:
    raw = _raw_safe_url(url)
    return html.escape(raw, quote=True) if raw else ""


def _safe_filename_stem(raw: Any, fallback: str = "brief") -> str:
    return re.sub(r"[^0-9A-Za-z._-]", "_", strip_emoji(raw)).replace("..", "_").strip("._") or fallback


def _chmod(path: Path, mode: int) -> None:
    try:
        os.chmod(path, mode)
    except OSError:
        pass


def _write_private_bytes(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.parent.resolve() not in _SAFE_DIRS:
        _chmod(path.parent, 0o700)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        os.write(fd, data)
    finally:
        os.close(fd)
    _chmod(path, 0o600)


def write_private_text(path: Path, text: str) -> None:
    _write_private_bytes(path, text.encode("utf-8"))


def _copy_private(src: Path, dst: Path) -> None:
    _write_private_bytes(dst, src.read_bytes())


def _sanitize_markdown(md_text: str, *, public_only: bool = False) -> str:
    lines_out: list[str] = []
    skip_section = False
    in_header = True
    for raw_line in str(md_text or "").replace("\r\n?", "\n").splitlines():
        cleaned = EMOJI_RE.sub("", raw_line)
        cleaned = UNSAFE_SCHEME_RE.sub("", cleaned)
        if public_only:
            cleaned = SECRET_RE.sub("[已脱敏]", cleaned)
            stripped = cleaned.strip()
            if stripped.startswith("## "):
                in_header = False
                sec_name = re.sub(r"\s*\(\d+\)\s*$", "", stripped[3:]).strip()
                skip_section = sec_name in ("待办", "日程")
            elif in_header and re.match(r"^-\s*(?:增量清单|今日主线)[：:]", stripped):
                continue
            if skip_section:
                continue
        lines_out.append(cleaned)
    return "\n".join(lines_out).strip() + "\n"


def _escape_script_md(md_text: str) -> str:
    return (
        md_text.replace("<", "\\u003c")
        .replace(">", "\\u003e")
        .replace("\u2028", "")
        .replace("\u2029", "")
    )


def build_markdown(data: dict[str, Any]) -> str:
    stats = data.get("stats") or {}
    lines = [
        f"# 微信每日日报 · {strip_emoji(data.get('date'))}",
        "",
        f"- 时间窗口：`{strip_emoji(data.get('window_start'))}` -> `{strip_emoji(data.get('window_end'))}`",
    ]
    if data.get("manifest"):
        lines.append(f"- 增量清单：`{strip_emoji(data['manifest'])}`")
    if data.get("summary_line"):
        lines.append(f"- 今日主线：{strip_emoji(data['summary_line'])}")
    if data.get("share_summary"):
        lines.append(f"- 公开摘要：{redact_sensitive(data['share_summary'])}")
    if stats.get("active_groups") or stats.get("raw_messages"):
        lines.append(f"- 扫描统计：{int(stats.get('active_groups') or 0)} 群 / {int(stats.get('raw_messages') or 0)} 条")

    todos, schedules = data.get("todos") or [], data.get("schedules") or []
    lines.extend(["", f"## 待办 ({len(todos)})"])
    if not todos:
        lines.append("- 本期无新增待办。")
    for it in todos:
        prio = "[高优] " if it.get("priority") == "high" else ""
        lines.append(
            f"- [ ] {prio}{strip_emoji(it.get('title'))}（来源：{strip_emoji(it.get('source'))} · {strip_emoji(it.get('time'))}）"
        )
        if it.get("evidence"):
            lines.append(f"  - 原话摘录：{strip_emoji(it['evidence'])}")
        if it.get("action_hint"):
            lines.append(f"  - 建议动作：{strip_emoji(it['action_hint'])}")

    lines.extend(["", f"## 日程 ({len(schedules)})"])
    if not schedules:
        lines.append("- 本期无新增日程。")
    for it in schedules:
        where = strip_emoji(it.get("where_or_link"))
        lines.append(
            f"- {strip_emoji(it.get('when'))} | {strip_emoji(it.get('title'))}{f' · {where}' if where else ''}（来源：{strip_emoji(it.get('source'))}）"
        )
        if it.get("evidence"):
            lines.append(f"  - 依据：{strip_emoji(it['evidence'])}")

    for sec_title, key in (("干货", "insights"), ("热点", "hotspots"), ("技术", "tech")):
        items = data.get(key) or []
        lines.extend(["", f"## {sec_title} ({len(items)})"])
        if not items:
            lines.append(f"- 本期暂无{sec_title}条目。")
        for it in items:
            srcs = " / ".join(strip_emoji(s) for s in (it.get("sources") or []))
            lines.append(f"- **{strip_emoji(it.get('title'))}**（{srcs}）")
            if it.get("takeaway"):
                lines.append(f"  - 核心结论：{strip_emoji(it['takeaway'])}")
            if it.get("tags"):
                lines.append(f"  - 标签：{' · '.join(strip_emoji(t) for t in it['tags'])}")
            if it.get("evidence"):
                lines.append(f"  - 原话依据：{strip_emoji(it['evidence'])}")
            for lk in it.get("links") or []:
                raw_u = _raw_safe_url(lk.get("url") if isinstance(lk, dict) else lk)
                if raw_u:
                    lbl = strip_emoji(lk.get("label") if isinstance(lk, dict) else "") or raw_u
                    lines.append(f"  - 链接：{lbl} ({raw_u})")

    return "\n".join(lines).strip() + "\n"


def _load_component_bundle() -> str:
    blocks = []
    for fname in COMPONENT_FILES:
        src = (WEB_DIR / "components" / fname).read_text(encoding="utf-8")
        blocks.append(f'<script data-component="{fname}">\n{src}\n</script>')
    return "\n".join(blocks)


# Share-mode single-entry tools hub (Mode A): the resting page shows only
# #primary-cta; the three tools (screenshot / onboarding / internal login)
# live inside the hidden drawer, one click away. Personal mode renders an
# empty hub: its #primary-cta comes from the header and the same three tools
# sit inside the controls drawer (brief-controls.js), so the id stays unique.
SHARE_TOOLS_HUB = (
    '<div class="brief-tools" id="brief-tools">\n'
    '  <button id="primary-cta" class="primary-cta ux-btn-squish" type="button"'
    ' aria-expanded="false" aria-controls="brief-tools-drawer">筛选与工具</button>\n'
    '  <div id="brief-tools-drawer" class="tools-drawer" data-ux-single-stroke="true" hidden>\n'
    '    <button id="btn-shot" class="inline-btn ux-btn-squish" type="button">截长图</button>\n'
    '    <button id="btn-onboard" class="inline-btn ux-btn-squish" type="button">搭你自己的日报</button>\n'
    '    <button id="btn-auth" class="inline-btn ux-btn-squish" type="button">内部登录</button>\n'
    '    <span id="toolbar-status" class="drawer-status" role="status" aria-live="polite" hidden></span>\n'
    '  </div>\n'
    '</div>'
)


def render_from_markdown(
    md_text: str,
    *,
    mode: str = "personal",
    css_text: str | None = None,
    page_title: str = "",
) -> str:
    """Embed Markdown into the reusable componentized HTML template (portable single-file)."""
    is_share = mode == "share"
    clean_md = _sanitize_markdown(md_text, public_only=is_share)
    if not page_title:
        m = re.search(r"^#\s+(.+)$", clean_md, re.MULTILINE)
        page_title = strip_emoji(m.group(1)) if m else "微信每日日报"
    if is_share:
        page_title = redact_sensitive(page_title)

    css = css_text if css_text is not None else CSS_PATH.read_text(encoding="utf-8")
    share_override = (
        "\n:root { color-scheme: light; }\n"
        # Desktop share keeps the documented 780px / ~61% column: the old
        # 68%/1200px rule widened the share page to ~870px at 1280px, which
        # contradicted the desktop spec. The padding/title rules below are
        # scoped so they never override the phone (<=480px) 16px margins /
        # 22px title or the tablet (481-1024px) 24px margins in
        # brief-motion.css (this override is appended after the base CSS).
        "@media (min-width: 1025px) {\n"
        "  .brief-stage { padding: 28px 22px 32px; }\n"
        "}\n"
        "@media (min-width: 481px) {\n"
        "  .brief-title { font-size: 24px; }\n"
        "}\n"
        ".item-trigger { cursor: default; padding: 4px 2px; }\n"
        ".item-trigger:hover .item-title-text { color: var(--brief-ink); }\n"
    ) if is_share else ""

    date_m = re.search(r"(\d{4}-\d{2}-\d{2})", clean_md)
    date_str = date_m.group(1) if date_m else ""

    template = TEMPLATE_PATH.read_text(encoding="utf-8")
    return (
        template.replace("__BRIEF_MODE__", "share" if is_share else "personal")
        .replace("__BRIEF_DATE__", date_str)
        .replace("__PAGE_TITLE__", esc(page_title))
        .replace("__TOOLS_HUB__", SHARE_TOOLS_HUB if is_share else "")
        .replace("__STYLE_BLOCK__", f"<style>\n{css}{share_override}\n</style>")
        .replace("__NOSCRIPT_MD__", html.escape(clean_md, quote=False))
        .replace("__EMBEDDED_MD__", _escape_script_md(clean_md))
        .replace("__SCRIPT_BLOCKS__", _load_component_bundle())
    )


def build_html(data: dict[str, Any], css_text: str, md_text: str) -> str:
    """Render personal interactive componentized HTML from distilled data + Markdown."""
    date_str = strip_emoji(data.get("date") or "")
    return render_from_markdown(
        md_text,
        mode="personal",
        css_text=css_text,
        page_title=f"微信每日日报 · {date_str}" if date_str else "微信每日日报",
    )


def build_share_html(data: dict[str, Any]) -> str:
    """Build a static, zero-JS, public-safe share poster HTML (strictly excluding todos/schedules/summary_line/manifest)."""
    date_str = html.escape(redact_sensitive(data.get("date") or ""), quote=True)
    ws = html.escape(redact_sensitive(data.get("window_start") or "")[5:16], quote=True)
    we = html.escape(redact_sensitive(data.get("window_end") or "")[5:16], quote=True)
    ins, hot, tech = data.get("insights") or [], data.get("hotspots") or [], data.get("tech") or []
    explicit = redact_sensitive(data.get("share_summary") or "")
    if explicit:
        summary_block = f'<p class="su">{html.escape(explicit, quote=True)}</p>'
    else:
        titles = [redact_sensitive(it.get("title") or "") for sec in (ins, hot, tech) for it in sec[:2] if it.get("title")]
        if titles:
            # One headline per line — never one dense "；"-joined paragraph.
            items = "".join(f"<li>{html.escape(t, quote=True)}</li>" for t in titles[:3])
            summary_block = f'<ul class="su">{items}</ul>'
        else:
            summary_block = '<p class="su">跨群精选干货、热点与技术观察。</p>'

    stats = data.get("stats") or {}
    raw_msgs, active_groups = int(stats.get("raw_messages") or 0), int(stats.get("active_groups") or 0)

    def render_sec(title: str, items: list[dict[str, Any]]) -> str:
        if not items:
            return ""
        rows = []
        for idx, it in enumerate(items, 1):
            t = html.escape(redact_sensitive(it.get("title") or ""), quote=True)
            tk = html.escape(redact_sensitive(it.get("takeaway") or ""), quote=True)
            srcs = " / ".join(html.escape(redact_sensitive(s), quote=True) for s in (it.get("sources") or []))
            tags = " · ".join(html.escape(redact_sensitive(tg), quote=True) for tg in (it.get("tags") or []))
            meta = " · ".join(p for p in (srcs, tags) if p)
            rows.append(
                f'<li class="si"><div class="sh"><span class="sx">{idx:02d}</span><div class="sb">'
                f'<div class="st">{t}</div><p class="sk">{tk}</p>'
                f'{f"<div class=sm>{meta}</div>" if meta else ""}</div></div></li>'
            )
        return (
            f'<section class="ss"><div class="sd"><h2>{esc(title)}</h2><span>{len(items)} 条</span></div>'
            f'<ul class="sl">{"".join(rows)}</ul></section>'
        )

    secs = render_sec("干货", ins) + render_sec("热点", hot) + render_sec("技术", tech)
    return (
        f'<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8" />'
        f'<meta name="viewport" content="width=device-width, initial-scale=1" />'
        f'<title>AI 资讯每日蒸馏 · {date_str}</title><style>'
        f'*,*::before,*::after{{box-sizing:border-box}}html,body{{margin:0;padding:0;background:#fcfcfb;color:#14161a;'
        f'font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;'
        f'font-size:14px;line-height:1.6;-webkit-font-smoothing:antialiased}}'
        f'.sc{{width:460px;margin:0 auto;padding:28px 22px 32px;background:#fcfcfb}}'
        f'.hr{{padding-bottom:16px;border-bottom:.5px solid rgba(15,23,42,.14)}}'
        f'.kk{{display:flex;justify-content:space-between;font-size:11px;letter-spacing:.04em;color:#6b7280;font-variant-numeric:tabular-nums}}'
        f'h1{{margin:6px 0 8px;font-size:24px;font-weight:700;letter-spacing:-.02em;line-height:1.25;color:#111317;font-variant-numeric:tabular-nums}}'
        f'.su{{margin:0 0 14px;font-size:13px;line-height:1.65;color:#4b5563}}'
        f'ul.su{{list-style:none;padding:0}}ul.su li{{margin-bottom:4px}}'
        f'.mt{{display:flex;flex-wrap:wrap;gap:14px;font-size:12px;color:#6b7280;font-variant-numeric:tabular-nums}}'
        f'.mt strong{{color:#111317;font-weight:600}}.ss{{margin-top:24px}}'
        f'.sd{{display:flex;justify-content:space-between;align-items:baseline;padding-bottom:6px;border-bottom:1px solid rgba(15,23,42,.22)}}'
        f'.sd h2{{margin:0;font-size:12px;font-weight:700;letter-spacing:.1em;color:#111317}}.sd span{{font-size:11px;color:#6b7280;font-variant-numeric:tabular-nums}}'
        f'.sl{{list-style:none;margin:0;padding:0}}.si{{padding:12px 0;border-bottom:.5px solid rgba(15,23,42,.10)}}.si:last-child{{border-bottom:none}}'
        f'.sh{{display:flex;align-items:flex-start;gap:10px}}.sx{{flex:0 0 auto;font-size:11px;font-weight:600;color:#6b7280;padding-top:2px;font-variant-numeric:tabular-nums}}'
        f'.sb{{flex:1 1 auto;min-width:0}}.st{{font-size:14px;font-weight:600;color:#111317;line-height:1.45;overflow-wrap:anywhere}}'
        f'.sk{{margin:4px 0 0;font-size:13px;color:#4b5563;line-height:1.6;overflow-wrap:anywhere}}'
        f'.sm{{margin-top:6px;font-size:11px;color:#7a8190;overflow-wrap:anywhere}}'
        f'.ft{{margin-top:24px;padding-top:12px;border-top:.5px solid rgba(15,23,42,.12);display:flex;justify-content:space-between;font-size:11px;color:#7a8190;font-variant-numeric:tabular-nums}}'
        f'</style></head><body><main class="sc"><header class="hr">'
        f'<div class="kk"><span>AI 资讯每日蒸馏</span><span>{ws} - {we}</span></div>'
        f'<h1>{date_str}</h1>{summary_block}'
        f'<div class="mt"><span>精选 <strong>{len(ins)+len(hot)+len(tech)}</strong> 条</span>'
        f'<span>干货 <strong>{len(ins)}</strong></span><span>热点 <strong>{len(hot)}</strong></span>'
        f'<span>技术 <strong>{len(tech)}</strong></span>'
        f'<span>来源 <strong>{active_groups}</strong> 群 / <strong>{raw_msgs}</strong> 条</span></div>'
        f'</header>{secs}<footer class="ft"><span>AI 资讯每日蒸馏 · 已脱敏公开版</span><span>{date_str}</span></footer>'
        f'</main></body></html>'
    )


class _CDPClient:
    def __init__(self, ws_url: str, timeout: float = 15.0) -> None:
        p = urllib.parse.urlsplit(ws_url)
        host, port = p.hostname or "127.0.0.1", p.port or 80
        path = p.path + (f"?{p.query}" if p.query else "")
        self.sock = socket.create_connection((host, port), timeout=timeout)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        self.sock.sendall(
            f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode("ascii")
        )
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("CDP handshake EOF")
            buf += chunk
        hdr, self._buf = buf.split(b"\r\n\r\n", 1)
        expect = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest())
        if b"101" not in hdr.splitlines()[0] or expect not in hdr:
            raise RuntimeError("CDP handshake rejected")
        self._id = 0

    def _recv_exact(self, n: int) -> bytes:
        out = bytearray()
        if self._buf:
            take = min(len(self._buf), n)
            out.extend(self._buf[:take])
            self._buf = self._buf[take:]
        while len(out) < n:
            chunk = self.sock.recv(n - len(out))
            if not chunk:
                raise RuntimeError("CDP socket closed")
            out.extend(chunk)
        return bytes(out)

    def _send(self, payload: bytes) -> None:
        mask = os.urandom(4)
        ln = len(payload)
        hdr = bytearray([0x81])
        if ln < 126:
            hdr.append(0x80 | ln)
        elif ln < 65536:
            hdr.append(0x80 | 126)
            hdr.extend(struct.pack("!H", ln))
        else:
            hdr.append(0x80 | 127)
            hdr.extend(struct.pack("!Q", ln))
        hdr.extend(mask)
        self.sock.sendall(bytes(hdr) + bytes(b ^ mask[i & 3] for i, b in enumerate(payload)))

    def _recv_msg(self) -> dict[str, Any]:
        while True:
            b1, b2 = self._recv_exact(2)
            op, masked, ln = b1 & 0x0F, bool(b2 & 0x80), b2 & 0x7F
            if ln == 126:
                ln = struct.unpack("!H", self._recv_exact(2))[0]
            elif ln == 127:
                ln = struct.unpack("!Q", self._recv_exact(8))[0]
            mask = self._recv_exact(4) if masked else b""
            data = self._recv_exact(ln)
            if masked:
                data = bytes(b ^ mask[i & 3] for i, b in enumerate(data))
            if op == 0x8:
                raise RuntimeError("CDP closed connection")
            if op == 0x9:
                self.sock.sendall(bytes(bytearray([0x8A, 0x80]) + os.urandom(4)))
                continue
            if op in (0x1, 0x2):
                return json.loads(data.decode("utf-8", errors="replace"))

    def call(self, method: str, params: dict[str, Any] | None = None, session_id: str | None = None) -> dict[str, Any]:
        self._id += 1
        cid = self._id
        msg: dict[str, Any] = {"id": cid, "method": method, "params": params or {}}
        if session_id:
            msg["sessionId"] = session_id
        self._send(json.dumps(msg).encode("utf-8"))
        while True:
            raw = self._recv_msg()
            if raw.get("id") == cid:
                if "error" in raw:
                    raise RuntimeError(f"CDP {method} error: {raw['error']}")
                return raw.get("result") or {}

    def wait_event(self, event_name: str, session_id: str | None = None, timeout: float = 10.0) -> None:
        end = time.time() + timeout
        while time.time() < end:
            raw = self._recv_msg()
            if raw.get("method") == event_name and (session_id is None or raw.get("sessionId") == session_id):
                return

    def close(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


def _find_chromium_binary() -> str:
    env_bin = os.environ.get("CHROME_BIN", "").strip()
    if env_bin and os.path.isfile(env_bin) and os.access(env_bin, os.X_OK):
        return env_bin
    candidates = [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    ] + [shutil.which(n) or "" for n in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge", "brave-browser")]
    for path in candidates:
        if path and os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    raise RuntimeError("未找到本机 Chrome / Chromium 可执行文件，无法生成 PNG 截图。")


def capture_fullpage_png(html_path: Path, png_path: Path, width: int = 460, scale: int = 2) -> None:
    chrome = _find_chromium_binary()
    with tempfile.TemporaryDirectory(prefix="wechat-brief-shot-") as profile_dir:
        proc = subprocess.Popen(
            [
                chrome, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                "--disable-background-networking", "--disable-sync", "--disable-extensions",
                "--disable-component-extensions-with-background-pages", "--disable-default-apps",
                f"--user-data-dir={profile_dir}", "--remote-debugging-port=0", "about:blank",
            ],
            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True,
        )
        cdp: _CDPClient | None = None
        try:
            ws_url = ""
            deadline = time.time() + 10.0
            assert proc.stderr is not None
            while time.time() < deadline:
                line = proc.stderr.readline()
                if not line:
                    if proc.poll() is not None:
                        break
                    continue
                if m := re.search(r"(ws://127\.0\.0\.1:\d+/devtools/browser/[^\s]+)", line):
                    ws_url = m.group(1)
                    break
            if not ws_url:
                raise RuntimeError("Headless Chrome failed to expose browser WebSocket")

            cdp = _CDPClient(ws_url)
            tid = cdp.call("Target.createTarget", {"url": "about:blank"})["targetId"]
            sid = cdp.call("Target.attachToTarget", {"targetId": tid, "flatten": True})["sessionId"]
            cdp.call("Page.enable", session_id=sid)
            cdp.call(
                "Emulation.setDeviceMetricsOverride",
                {"width": width, "height": 900, "deviceScaleFactor": scale, "mobile": False},
                session_id=sid,
            )
            cdp.call("Page.navigate", {"url": html_path.resolve().as_uri()}, session_id=sid)
            cdp.wait_event("Page.loadEventFired", session_id=sid, timeout=10.0)
            res = cdp.call(
                "Runtime.evaluate",
                {
                    "expression": "(async()=>{if(document.fonts)await document.fonts.ready;return Math.ceil(document.documentElement.scrollHeight)})()",
                    "awaitPromise": True,
                    "returnByValue": True,
                },
                session_id=sid,
            )
            scroll_h = max(200, int(res.get("result", {}).get("value") or 1200))
            shot = cdp.call(
                "Page.captureScreenshot",
                {
                    "format": "png",
                    "captureBeyondViewport": True,
                    "fromSurface": True,
                    "clip": {"x": 0, "y": 0, "width": width, "height": scroll_h, "scale": 1},
                },
                session_id=sid,
            )
            _write_private_bytes(png_path, base64.b64decode(shot["data"]))
        finally:
            if cdp is not None:
                cdp.close()
            proc.terminate()
            try:
                proc.wait(timeout=3.0)
            except subprocess.TimeoutExpired:
                proc.kill()


def _load_default_config() -> dict[str, Any]:
    if DEFAULT_CONFIG_PATH.exists():
        try:
            return json.loads(DEFAULT_CONFIG_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def main() -> int:
    cfg = _load_default_config()
    ap = argparse.ArgumentParser(description="Render WeChat daily brief from Markdown (--md) or JSON (--input).")
    src_grp = ap.add_mutually_exclusive_group(required=True)
    src_grp.add_argument("--md", help="Path to Markdown brief file (primary Markdown-first mode)")
    src_grp.add_argument("--input", help="Path to distilled YYYY-MM-DD.json (backward-compatible mode)")
    ap.add_argument("--output-dir", default=str(cfg.get("output_dir") or DEFAULT_OUTPUT_DIR))
    ap.add_argument("--desktop-dir", default=cfg.get("desktop_export_dir"))
    ap.add_argument("--no-desktop", action="store_true")
    ap.add_argument("--no-screenshot", action="store_true")
    ap.add_argument("--share-width", type=int, default=460)
    args = ap.parse_args()

    css_text = CSS_PATH.read_text(encoding="utf-8")
    out_dir = Path(args.output_dir).expanduser()

    if args.md:
        md_in = Path(args.md).expanduser()
        md_text = _sanitize_markdown(md_in.read_text(encoding="utf-8"), public_only=False)
        dm = re.search(r"(\d{4}-\d{2}-\d{2})", md_text)
        date_str = _safe_filename_stem(dm.group(1) if dm else md_in.stem)
        html_text = render_from_markdown(md_text, mode="personal", css_text=css_text)
        share_html = render_from_markdown(md_text, mode="share", css_text=css_text)
    else:
        in_path = Path(args.input).expanduser()
        data = json.loads(in_path.read_text(encoding="utf-8"))
        date_str = _safe_filename_stem(data.get("date") or in_path.stem)
        md_text = build_markdown(data)
        html_text = build_html(data, css_text, md_text)
        share_html = build_share_html(data)

    html_path, md_path, latest_path = out_dir / f"{date_str}.html", out_dir / f"{date_str}.md", out_dir / "latest.html"
    write_private_text(html_path, html_text)
    write_private_text(md_path, md_text)
    _copy_private(html_path, latest_path)

    deliverables = [(html_path, f"{date_str}.html"), (md_path, f"{date_str}.md"), (latest_path, "latest.html")]
    share_png, latest_share = out_dir / f"{date_str}-share.png", out_dir / "latest-share.png"
    should_shot = (not args.no_screenshot) and bool(cfg.get("generate_share_png", True))
    if should_shot:
        with tempfile.NamedTemporaryFile("w", suffix=".html", encoding="utf-8", delete=False) as tf:
            tf.write(share_html)
            tmp_html = Path(tf.name)
        try:
            capture_fullpage_png(tmp_html, share_png, width=args.share_width, scale=2)
            _copy_private(share_png, latest_share)
            deliverables.extend([(share_png, f"{date_str}-share.png"), (latest_share, "latest-share.png")])
        finally:
            try:
                tmp_html.unlink()
            except OSError:
                pass

    if not args.no_desktop and args.desktop_dir:
        desk_dir = Path(args.desktop_dir).expanduser()
        desk_dir.mkdir(parents=True, exist_ok=True)
        for src, name in deliverables:
            _copy_private(src, desk_dir / name)

    print(f"html: {html_path}\nmarkdown: {md_path}\nlatest: {latest_path}")
    if should_shot:
        print(f"share_png: {share_png}\nlatest_share_png: {latest_share}")
    if not args.no_desktop and args.desktop_dir:
        print(f"desktop_dir: {Path(args.desktop_dir).expanduser()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
