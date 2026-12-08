#!/usr/bin/env python3
"""0-Token local WeChat daily brief collector and noise reducer (in-process SQLite)."""
from __future__ import annotations
import datetime as dt, html, json, os, re, sqlite3, sys, time
from collections import Counter; from pathlib import Path
try: from _md5 import md5 as _md5
except ImportError: from hashlib import md5 as _md5
DEFAULT_CONFIG, DEFAULT_VAULT = Path("~/.config/wechat-daily-brief.json").expanduser(), Path("~/Library/Application Support/wechat-local-vault").expanduser()
URL_RE, BARE_MEDIA_RE = re.compile(r"https?://[^\s<>\"'\]]+", re.I), re.compile(r"^\[(?:表情|图片|视频|语音(?:，约\s*[\d.]+\s*秒)?|动画表情|系统消息|链接/文件)\]$")
FILLER_RE = re.compile(r"^(?:[哈呵嘿嘻呜啊哦嗯噢喔哇呀嘛吧呢了的啦~！!?.。，,…\s]+|6+|牛+|强+|冲+|赞+|好+|好的|收到|谢谢|感谢|厉害|可以|行|是的|对|对的|确实|ok+|okok|nb+|tql|yyds|\+1|草|卧槽|笑死|笑死我了|绝了|离谱|逆天)$")
SCHEDULE_RE = re.compile(r"@所有人|截止|提交|会议|腾讯会议|上课|报名|演讲|答辩|地点|时间|明天|后天|今晚|明晚|周[一二三四五六日天]|星期[一二三四五六日天]|\d{1,2}:\d{2}|\d{1,2}月\d{1,2}日|通知|活动|换届|学分|签注|开户|直播|分享会|沙龙|打卡|deadline|ddl")
TECH_SIGNAL_RE = re.compile(r"github|claude|gemini|gpt|codex|cursor|antigravity|agy|mcp|skill|agent|cli|api|prompt|workflow|obsidian|docker|linux|mac|python|node|react|next|vercel|cloudflare|模型|工具|脚本|开源|部署|代码|提示词|工作流|自动化|变现|流量|起号|封面|风控|复盘|方法论|架构")
ACK_RE = re.compile(r"^(?:好的?|好滴|好嘞|嗯+|哦+|噢+|ok|okk|收到|谢谢|感谢|多谢|哈+|嘿+|行|可以|没问题|👌|👍|🙏|\[[^\]]{1,6}\])+[!！。~～.]*$")
WXID_RE, ROOM_RE, XML_ENV_RE = re.compile(r"(?i)(?<![\w])wxid_[A-Za-z0-9_-]+"), re.compile(r"(?i)(?<![\w/\\.-])[A-Za-z0-9_.-]+@(?:chatroom|openim)\b"), re.compile(r"<\s*(?:[\w.-]+:)?(?:sysmsg|msg|appmsg|revokemsg|recordinfo|recorditem|voicemsg|videomsg|img|emoji)\b.*", re.I | re.S)
SECRET_RE = re.compile(r"(?i)(?:-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----(?:[\s\S]*?-----END (?:[A-Z0-9]+ )?PRIVATE KEY-----)?|\bAKID[A-Za-z0-9]{12,}\b|[A-Za-z0-9._-]+:[^@\s/]{4,}@(?=[A-Za-z0-9.-])|(?<![\w-])(?:(?:newformat)?(?:aeskey|fileid)|(?:encrypt|decrypt|auth|access|api)[_-]?key|(?:(?:access|refresh)[_-]?)?token|password|passwd|secret|salt|key|密码|口令)[\"']?\s*[:=：]\s*(?:\"[^\"]*\"|'[^']*'|[^\s,;<>\"'&]+))")
SECRET_KEY_RE = re.compile(r"(?i)^(?:(?:newformat)?(?:aeskey|fileid)|(?:encrypt|decrypt|auth|access|api)[_-]?key|(?:(?:access|refresh)[_-]?)?token|password|passwd|secret|salt|key)$")
ID_FIELDS, TYPE_LABELS = frozenset({"username", "sender_username", "chat_username", "owner_username", "account_username", "last_msg_sender", "wxid", "alias", "payer_username", "receiver_username", "transferid"}), {1: "文本", 3: "图片", 34: "语音", 42: "名片", 43: "视频", 47: "表情", 48: "位置", 49: "链接/文件", 50: "通话", 10000: "系统", 10002: "撤回"}
SYS_ACCOUNTS = frozenset({"brandsessionholder", "brandservicesessionholder", "notifymessage", "filehelper", "weixin", "fmessage", "floatbottle", "medianote", "newsapp", "qqmail", "qmessage", "tmessage", "mphelper", "qqsafe", "voip", "voipapp", "masssendapp", "feedsapp", "blogapp", "qqfriend", "officialaccounts", "helper_entry", "exmail_tool", "userexperience_alarm", "notification_messages"})
TRANSFER_TYPE, RED_PACKET_TYPE, QUOTE_TYPE, PAT_TYPE, _ZSTD_FN = (2000 << 32) | 49, (2001 << 32) | 49, (57 << 32) | 49, (62 << 32) | 49, None
TITLE_RE, TYPE_TAG_RE, AT_RE = re.compile(r"<title>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*</title>", re.S), re.compile(r"<type>\s*(\d+)\s*</type>"), re.compile(r"<atuserlist>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*</atuserlist>", re.S)

def _chmod(p: Path, mode: int) -> None:
    try: os.chmod(p, mode)
    except OSError: pass
def ensure_private_dir(path: Path) -> None: path.mkdir(parents=True, exist_ok=True); _chmod(path, 0o700)
def write_private_text(path: Path, text: str) -> None:
    ensure_private_dir(path.parent)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f: f.write(text)
    _chmod(path, 0o600)
def load_config(path: Path) -> dict: return json.loads(path.read_text(encoding="utf-8")) if path.exists() else (_ for _ in ()).throw(SystemExit(f"Config not found: {path}"))
def clean_content(text: str) -> str: return "" if not text else (text if ("\n" not in text and "\r" not in text and "\t" not in text and "  " not in text and text[0] != " " and text[-1] != " ") else " ".join(text.split()))
def redact_str(text: str) -> str:
    if not text: return ""
    s = XML_ENV_RE.sub("[内容已隐藏]", html.unescape(text) if "&" in text else text) if "<" in (text if "&" not in text else html.unescape(text)) else (html.unescape(text) if "&" in text else text)
    if ":" in s or "=" in s or "：" in s or "BEGIN " in s or "AKID" in s or "@" in s: s = SECRET_RE.sub("[已隐藏]", s)
    return ROOM_RE.sub("[内部标识已隐藏]", WXID_RE.sub("[内部标识已隐藏]", s) if ("wxid_" in s or "WXID_" in s or "Wxid_" in s) else s) if "@" in s else (WXID_RE.sub("[内部标识已隐藏]", s) if ("wxid_" in s or "WXID_" in s or "Wxid_" in s) else s)
def redact_payload(obj): return {k: ("[已隐藏]" if v and SECRET_KEY_RE.fullmatch(str(k)) else "[内部标识已隐藏]" if v and str(k).lower() in ID_FIELDS else redact_payload(v)) for k, v in obj.items() if str(k).lower() != "raw"} if isinstance(obj, dict) else ([redact_payload(x) for x in obj] if isinstance(obj, list) else (redact_str(obj) if isinstance(obj, str) else obj))
def compute_window(date_str: str, cutoff_hour: int, cutoff_minute: int, until_now: bool, now: dt.datetime | None = None) -> tuple[dt.datetime, dt.datetime]:
    d = dt.date.fromisoformat(date_str); end_dt = dt.datetime(d.year, d.month, d.day, cutoff_hour, cutoff_minute, 0); start_dt = end_dt - dt.timedelta(days=1)
    if until_now and end_dt < (now_dt := (now or dt.datetime.now()).replace(microsecond=0)) <= end_dt + dt.timedelta(days=1): end_dt = now_dt
    return start_dt, end_dt
def is_noise_message(msg: dict) -> bool:
    c = clean_content(str(msg.get("content") or "")); s = c[7:].strip() if c.startswith("[链接/文件]") else c
    return str(msg.get("type") or "") == "系统" or not c or (c[0] == "[" and bool(BARE_MEDIA_RE.match(c))) or ("拍了拍" in c and len(c) <= 60) or not s or (len(s) <= 6 and bool(FILLER_RE.match(s.lower())))
def _pack_msg(m: dict) -> dict:
    raw = str(m.get("content") or ""); t = m.get("time") or (dt.datetime.fromtimestamp(m["ts"]).strftime("%Y-%m-%d %H:%M:%S") if m.get("ts") else "")
    return {"time": t, "sender": redact_str(str(m.get("sender") or "未知")), "type": m.get("type", ""), "content": redact_str(clean_content(raw)[:420]), "urls": [redact_str(u) for u in URL_RE.findall(raw)[:3]] if "http" in raw.lower() else []}
def filter_schedule_messages(messages: list[dict]) -> list[dict]:
    keep: set[int] = set()
    for i, m in enumerate(messages):
        if not is_noise_message(m) and (SCHEDULE_RE.search(cl := clean_content(str(m.get("content") or "")).lower()) or ("http" in cl and URL_RE.search(cl))): keep.add(i); (i + 1 < len(messages) and not is_noise_message(messages[i + 1])) and keep.add(i + 1)
    return [_pack_msg(messages[i]) for i in sorted(keep)][:80]
def score_signal_message(msg: dict) -> int:
    c = clean_content(str(msg.get("content") or "")); s = (c[7:].strip() if c.startswith("[链接/文件]") else c).lower(); n = len(s)
    return (5 if ("http" in s and URL_RE.search(s)) else 0) + (3 if SCHEDULE_RE.search(s) else 0) + (3 if TECH_SIGNAL_RE.search(s) else 0) + (2 if ("?" in s or "？" in s) else 0) + (4 if n >= 60 else 3 if n >= 25 else 2 if n >= 12 else 0) + (1 if str(msg.get("type") or "") == "链接/文件" and n >= 8 else 0)
def filter_signal_messages(messages: list[dict], max_items: int) -> list[dict]:
    if max_items <= 0: return []
    scored = [(sc, i, m) for i, m in enumerate(messages) if not is_noise_message(m) and (sc := score_signal_message(m)) >= 2]
    top = {i for _, i, _ in sorted(scored, key=lambda x: (-x[0], x[1]))[:max_items]} if len(scored) > max_items else None
    return [_pack_msg(m) for _, i, m in sorted(scored, key=lambda x: x[1]) if top is None or i in top]
def _get_zstd():
    global _ZSTD_FN
    if _ZSTD_FN is None:
        try: import zstandard; _ZSTD_FN = zstandard.ZstdDecompressor().decompress
        except ImportError: from compression import zstd; _ZSTD_FN = zstd.decompress
    return _ZSTD_FN
def _zraw(val, flag, zd):
    try: return zd(val) if isinstance(val, (bytes, bytearray)) and (flag == 4 or val[:4] == b"\x28\xb5\x2f\xfd") else val
    except Exception: return val
def _decode(val, flag=None, zd=None) -> str: return "" if val is None else (val if isinstance(val, str) else (v.decode("utf-8", "replace") if isinstance(v := _zraw(val, flag, zd or _get_zstd()), (bytes, bytearray)) else str(v)))
def _xml_tag(text: str, tag: str) -> str: m = re.search(rf"<{tag}>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*</{tag}>", text, re.S); return html.unescape(m.group(1)).strip() if m else ""
def _parse_prefix(text: str) -> tuple[str, str]: h, sep, b = text.partition(":\n"); return (h.strip(), b) if (sep and h and "\n" not in h and len(h) <= 80 and h[0] != "<") else ("", text)
def run_incremental_decrypt(vault_skill_dir: Path) -> dict:
    import io; from contextlib import redirect_stderr, redirect_stdout
    (sdir := str(vault_skill_dir / "scripts")) not in sys.path and sys.path.insert(0, sdir)
    import decrypt_all_dbs; out, err, rc, old_argv = io.StringIO(), io.StringIO(), 0, sys.argv
    try:
        sys.argv = ["decrypt_all_dbs.py", "--mode", "incremental"]
        with redirect_stdout(out), redirect_stderr(err): rc = int(decrypt_all_dbs.main() or 0)
    except SystemExit as e: rc = int(e.code) if isinstance(e.code, int) else 1
    finally: sys.argv = old_argv
    ls = out.getvalue().splitlines(); return {"returncode": rc, "manifest": next((l.split(":", 1)[1].strip() for l in ls if l.startswith("Manifest:")), ""), "summary": next((l.strip() for l in ls if l.startswith("Done:")), ""), "stderr": err.getvalue().strip()[:500]}
class FastVault:
    def __init__(self, vault_skill_dir: Path) -> None:
        self.sdir, self._fmt_fn, self._cache, vp = str(vault_skill_dir / "scripts"), None, {}, Path("~/.config/wechat-local-vault.json").expanduser()
        vcfg = json.loads(vp.read_text(encoding="utf-8")) if vp.exists() else {}
        self.wxid, self.dec_dir = str(vcfg.get("wxid") or ""), Path(vcfg.get("decrypted_dir") or (DEFAULT_VAULT / "decrypted/current")).expanduser()
        self.con_c, self.con_s = self._open(self.dec_dir / "contact/contact.db"), self._open(self.dec_dir / "session/session.db")
        self.msg_dbs = [(c, dict(c.execute("SELECT rowid, user_name FROM Name2Id").fetchall())) for p in sorted((self.dec_dir / "message").glob("message_[0-9]*.db")) if (c := self._open(p))]
        self.contacts = {u: (redact_str(rem or nick or al or ""), nick or "", rem or "", int(notify if notify is not None else 1)) for u, rem, nick, al, notify in (self.con_c.execute("SELECT username, remark, nick_name, alias, chat_room_notify FROM contact WHERE local_type=2") if self.con_c else ())}
    @staticmethod
    def _open(path: Path) -> sqlite3.Connection | None:
        if not path.exists(): return None
        con = sqlite3.connect(f"file:{str(path.resolve()).replace('?', '%3F').replace('#', '%23')}?mode=ro&immutable=1", uri=True); con.execute("PRAGMA mmap_size = 536870912"); return con
    def close(self) -> None: [c.close() for c in (self.con_c, self.con_s, *(x[0] for x in self.msg_dbs)) if c]
    def _ensure_contacts(self, users: set[str]) -> None:
        missing = [u for u in users if u and u not in self.contacts]
        for i in range(0, len(missing) if self.con_c else 0, 400): ch = missing[i:i + 400]; self.contacts.update({u: (redact_str(rem or nick or al or ""), nick or "", rem or "", int(notify if notify is not None else 1)) for u, rem, nick, al, notify in self.con_c.execute(f"SELECT c.username, c.remark, c.nick_name, c.alias, c.chat_room_notify FROM name2id n JOIN contact c ON c.id = n.rowid WHERE n.username IN ({','.join('?' * len(ch))})", ch)})
    def name_of(self, u: str, me: str = "", fb: str = "未知") -> str: return "我" if (u and me and u == me) else (dn if (dn := (self.contacts.get(u) or ("",))[0]) and dn != u else fb)
    def resolve_group(self, q: str) -> str | None: ql = q.lower(); return next((u for u, i in self.contacts.items() if i[0].lower() == ql), None) or next((u for u, i in self.contacts.items() if ql in i[0].lower() or ql in i[1].lower() or ql in i[2].lower()), None)
    def _fmt(self, lt: int, body: str) -> str:
        base, sub = int(lt or 0) & 0xFFFFFFFF, int(lt or 0) >> 32
        if base == 1 and "<" not in body and "&" not in body: return body
        if base == 49 and sub not in (19, 2000) and (tm := TITLE_RE.search(body)) and "<" not in (title := html.unescape(tm.group(1)).strip()):
            k = km.group(1) if (km := TYPE_TAG_RE.search(body)) else ""; lbl = "链接" if k == "5" else "小程序" if k in ("33", "36", "44") else "文件" if (k == "6" or sub == 6) else "链接/文件"; return f"[{lbl}] {title}" if title else f"[{lbl}]"
        if self._fmt_fn is None: self.sdir not in sys.path and sys.path.insert(0, self.sdir); from message_display import format_message_content; self._fmt_fn = format_message_content
        return self._fmt_fn(lt, body)
    def query(self, u: str, start: int | None = None, end: int | None = None, limit: int = 2000, types: tuple[int, ...] | None = None, skip_noise: bool = False, need_src: bool = False) -> tuple[list[tuple], dict[int, str]]:
        tbl, cl, pa = "Msg_" + _md5(u.encode("utf-8")).hexdigest(), [], []
        mc, mf = (f"CASE WHEN local_type IN (3,34,43,47,10000,10002,{PAT_TYPE}) THEN NULL ELSE message_content END", f"CASE WHEN local_type IN (3,34,43,47,10000,10002,{PAT_TYPE}) THEN NULL ELSE WCDB_CT_message_content END") if skip_noise else ("message_content", "WCDB_CT_message_content")
        if types: cl.append(f"local_type IN ({','.join('?' * len(types))})"); pa.extend(types)
        elif need_src and not skip_noise: cl.append(f"local_type NOT IN (3,34,43,47,10000,10002,{PAT_TYPE})")
        start is not None and (cl.append("sort_seq >= ?") or pa.append(start * 1000)); end is not None and (cl.append("sort_seq <= ?") or pa.append(end * 1000 + 999))
        sql, rows, merged = f"SELECT local_id, local_type, create_time, real_sender_id, {mc}, {mf}, {'source, WCDB_CT_source' if need_src else 'NULL, NULL'} FROM [{tbl}]" + (" WHERE " + " AND ".join(cl) if cl else "") + f" ORDER BY sort_seq DESC LIMIT {limit}", [], {}
        for con, n2i in self.msg_dbs:
            try:
                got = con.execute(sql, pa).fetchall()
                if len(self.msg_dbs) == 1: got.reverse(); return got, n2i
                rows.extend(got); merged.update(n2i)
            except sqlite3.OperationalError: pass
        rows.sort(key=lambda r: (r[2] or 0, r[0] or 0)); return (rows[-limit:] if len(rows) > limit else rows), merged
    def fetch_group_msgs(self, u: str, start_ts: int, end_ts: int, keep_ph: bool) -> tuple[list[dict], int, dict[str, int]]:
        rows, n2i = ([r for r in self._cache[u][0] if start_ts <= (r[2] or 0) <= end_ts], self._cache[u][1]) if u in self._cache else self.query(u, start_ts, end_ts, 2000, skip_noise=True)
        self._ensure_contacts({n2i.get(r[3], "") for r in rows if r[4] is not None}); out, mcounts, zd = [], Counter(), _get_zstd()
        for _, lt, ts, sid, mc, mf, _, _ in rows:
            tl = TYPE_LABELS.get(int(lt or 0) & 0xFFFFFFFF, f"type_{int(lt or 0) & 0xFFFFFFFF}"); mcounts[tl] += 1
            if mc is None: keep_ph and out.append({"ts": ts, "sender": "未知", "type": tl, "content": f"[{tl}]"})
            else: ps, body = _parse_prefix(_decode(mc, mf, zd)); out.append({"ts": ts, "sender": self.name_of(n2i.get(sid, "") or ps), "type": tl, "content": self._fmt(lt, body)})
        return out, len(rows), dict(mcounts)
    def collect_pending(self, since_spec: str, pending_days: int, prefetch: tuple[set[str], int, int] | None = None) -> dict:
        if not self.con_s: return {"error": "session.db not found"}
        now, m_name, m_ts, zd = time.time(), "", 0.0, _get_zstd()
        for p in sorted((self.dec_dir.parent.parent / "manifests").glob("decrypt-*.json"), reverse=True):
            try:
                if not (d := json.loads(p.read_text(encoding="utf-8"))).get("aborted") and Path(str(d.get("decrypted_dir", ""))).expanduser().resolve() == self.dec_dir.resolve(): m_name, m_ts = p.name, dt.datetime.fromisoformat(str(d["created_at"])).timestamp(); break
            except Exception: pass
        until = int(min(m_ts, now)) if m_ts else int(now); since = max(until - 14 * 86400, until - (int(since_spec[:-1]) * (3600 if since_spec.endswith("h") else 86400) if re.fullmatch(r"\d+[hd]", since_spec) else 48 * 3600)); floor, lookback = until - pending_days * 86400, min(since, until - 3 * 86400)
        sessions = self.con_s.execute("SELECT username, unread_count, last_timestamp FROM SessionTable WHERE last_timestamp >= ? ORDER BY last_timestamp DESC", (min(floor, lookback),)).fetchall()
        priv_set = {u for u, _, ts in sessions if u and "@chatroom" not in u and not u.startswith(("gh_", "@")) and u not in SYS_ACCOUNTS and ts >= floor}
        self._ensure_contacts(priv_set | {self.wxid, re.sub(r"_[0-9a-f]{4}$", "", self.wxid)}); tails = {u: self.query(u, end=until, limit=30) for u in priv_set}
        me = next((x for x in (self.wxid, re.sub(r"_[0-9a-f]{4}$", "", self.wxid)) if x and x in self.contacts), "") or (Counter(n2i.get(r[3], "") for u, (rs, n2i) in tails.items() for r in rs if n2i.get(r[3], "") and n2i.get(r[3], "") != u).most_common(1) or [("",)])[0][0]
        my_names = {x for x in (self.contacts.get(me) or ("", "", ""))[1:3] if len(x) >= 2}; me_tag, needles_b, needles_s = f"<chatusr>{me}</chatusr>".encode(), (b"@\xe6\x89\x80\xe6\x9c\x89\xe4\xba\xba", *(n.encode() for n in my_names)), ("@所有人", *my_names)
        fmt_v = lambda r, n2i: (lambda ps, body: {"time": dt.datetime.fromtimestamp(r[2]).strftime("%Y-%m-%d %H:%M") if r[2] else "", "ts": int(r[2] or 0), "from": self.name_of(n2i.get(r[3], "") or ps, me, "未知成员"), "text": redact_str(clean_content(self._fmt(r[1], body))[:300])})(*_parse_prefix(_decode(r[4], r[5], zd)))
        priv_out, raw_hits, calls, transfers, pf_users, pf_s, pf_e, hits, money = [], [], [], {}, *(prefetch or (set(), since, until)), {"at_me": [], "quote_me": [], "name_mention": [], "at_all": []}, {"pending_to_me": [], "refunded_to_me": [], "pending_from_me": [], "red_packets": []}
        for u, unread, ts in sessions:
            if u in tails:
                tail, n2i = tails[u]; cut = max((i for i, r in enumerate(tail) if (n2i.get(r[3], "") == me and (r[1] & 0xFFFFFFFF) not in (10000, 10002)) or ((r[1] & 0xFFFFFFFF) == 50 and "通话时长" in _decode(r[4], r[5], zd))), default=-1); wait = [r for r in tail[cut + 1:] if n2i.get(r[3], "") != me and (r[1] & 0xFFFFFFFF) != 10002]
                if wait and wait[-1][2] >= floor: priv_out.append({"chat": self.name_of(u, me, "未知联系人"), "unread": int(unread or 0), "waiting_count": len(wait), "last_time": dt.datetime.fromtimestamp(wait[-1][2]).strftime("%Y-%m-%d %H:%M"), "last_ts": int(wait[-1][2]), "new_in_window": wait[-1][2] >= since, "low_signal": all((r[1] & 0xFFFFFFFF) in (47, 10000, 10002) or r[1] == PAT_TYPE or ((r[1] & 0xFFFFFFFF) == 1 and bool(ACK_RE.match(re.sub(r"\s+", "", _parse_prefix(_decode(r[4], r[5], zd))[1]).lower()))) for r in wait), "messages": [fmt_v(r, n2i) for r in wait[-8:]]})
                for r in (([r for r in tail if r[2] >= lookback and r[1] in (TRANSFER_TYPE, RED_PACKET_TYPE, 50)] if (tail and (len(tail) < 30 or tail[0][2] <= lookback)) else self.query(u, lookback, until, 50, types=(TRANSFER_TYPE, RED_PACKET_TYPE, 50) if ts >= since else (TRANSFER_TYPE,))[0]) if ts >= lookback else ()):
                    lt, su = r[1], n2i.get(r[3], "")
                    if lt == TRANSFER_TYPE: body = _parse_prefix(_decode(r[4], r[5], zd))[1]; tid, st = _xml_tag(body, "transferid") or f"{u}-{r[2]}", _xml_tag(body, "paysubtype"); e = transfers.setdefault(tid, {"chat": self.name_of(u, me, "未知会话"), "states": {}}); e["states"][st] = (r[2], su); st == "1" and e.update(payer=_xml_tag(body, "payer_username") or su, receiver=_xml_tag(body, "receiver_username"), amount=_xml_tag(body, "feedesc"), memo=_xml_tag(body, "pay_memo"))
                    elif r[2] >= since and su != me and lt == RED_PACKET_TYPE: money["red_packets"].append({"chat": self.name_of(u, me, "未知会话"), **fmt_v(r, n2i)})
                    elif r[2] >= since and su != me and lt == 50 and "通话时长" not in _decode(r[4], r[5], zd): calls.append({"chat": self.name_of(u, me, "未知会话"), **fmt_v(r, n2i)})
            elif "@chatroom" in u and ts >= since:
                muted, gname, aa, mn = (self.contacts.get(u) or ("", "", "", 1))[3] == 0, self.name_of(u, me, "未命名群"), 0, 0
                grows, n2i = self.query(u, min(since, pf_s), max(until, pf_e), 2000, skip_noise=True, need_src=True) if u in pf_users else self.query(u, since, until, 2000, need_src=True)
                if u in pf_users: self._cache[u] = (grows, n2i)
                for r in grows:
                    if r[4] is None or not (since <= (r[2] or 0) <= until) or n2i.get(r[3], "") == me: continue
                    sb = _zraw(r[6], r[7], zd) if r[6] else b""; ats = {x.strip() for x in am.group(1).split(",") if x.strip()} if (sb and (b"atuserlist" in sb if isinstance(sb, bytes) else "atuserlist" in sb) and (am := AT_RE.search(sb.decode("utf-8", "replace") if isinstance(sb, bytes) else sb))) else ()
                    lt, kind = r[1], ("at_me" if me in ats else "at_all" if "notify@all" in ats else "")
                    if not kind and (lt == QUOTE_TYPE or lt == 1):
                        mb = _zraw(r[4], r[5], zd)
                        if lt == QUOTE_TYPE: kind = "quote_me" if (me_tag in mb if isinstance(mb, bytes) else f"<chatusr>{me}</chatusr>" in mb) else ""
                        elif (any(k in mb for k in needles_b) if isinstance(mb, bytes) else any(k in mb for k in needles_s)): body = _parse_prefix(mb.decode("utf-8", "replace") if isinstance(mb, bytes) else mb)[1]; kind = "at_all" if body.startswith("@所有人") else ("name_mention" if any(n in body for n in my_names) else "")
                    if kind and not (kind == "at_all" and (aa := aa + 1) > 2) and not (kind == "name_mention" and (mn := mn + 1) > 3): raw_hits.append((kind, gname, muted, r, n2i))
        priv_out.sort(key=lambda x: (x["low_signal"], -x["last_ts"])); self._ensure_contacts({n2i.get(r[3], "") for _, _, _, r, n2i in raw_hits}); [hits[k].append({"chat": g, **fmt_v(r, n2i), "muted_group": m}) for k, g, m, r, n2i in raw_hits]
        for k, cap in (("at_me", 80), ("quote_me", 80), ("name_mention", 30), ("at_all", 30)): hits[k].sort(key=lambda x: (x["muted_group"], -x["ts"])); del hits[k][cap:]
        for e in (e for e in transfers.values() if "1" in e["states"]):
            settled, v = bool({"3", "4"} & set(e["states"])), {"chat": e["chat"], "amount": redact_str(e["amount"]), "memo": redact_str(e["memo"])[:80], "time": dt.datetime.fromtimestamp(e["states"]["1"][0]).strftime("%Y-%m-%d %H:%M")}
            (money["pending_to_me"].append(v) if e.get("receiver") == me and not settled else money["refunded_to_me"].append(v) if e.get("receiver") == me and "4" in e["states"] and e["states"]["4"][0] >= since and e["states"]["4"][1] != me else money["pending_from_me"].append(v) if e.get("payer") == me and not settled else None)
        return {"generated_at": dt.datetime.fromtimestamp(now).strftime("%Y-%m-%d %H:%M"), "window": {"since": since, "until": until}, "pending_days": pending_days, "manifest": {"name": m_name}, "counts": {"private_pending": len(priv_out), "private_pending_new": sum(1 for x in priv_out if x["new_in_window"]), **{k: len(v) for k, v in hits.items()}, **{k: len(v) for k, v in money.items()}, "missed_calls": len(calls)}, "private_pending": priv_out, "groups": hits, "money": money, "missed_calls": calls}
def build_pack_markdown(payload: dict, *, _redacted: bool = False) -> str:
    p = payload if _redacted else redact_payload(payload); pend = p.get("pending") or {}
    lines = [f"# 微信每日日报素材包 · {p['date']}", "", f"- 时间窗口: `{p['window_start']}` -> `{p['window_end']}`", f"- 增量清单: `{p['decrypt'].get('manifest') or 'skipped'}` ({p['decrypt'].get('summary') or 'skipped'})", f"- 统计: 白名单命中 {p['stats']['matched_groups']} 群 / 原始消息 {p['stats']['raw_messages']} 条 / 降噪保留 {p['stats']['kept_messages']} 条", "", "## 一、个人待办与漏回信号（vault_cli pending）"]
    if pend.get("error"): lines.append(f"- 读取失败: {pend['error']}")
    else:
        gp, mon = pend.get("groups") or {}, pend.get("money") or {}
        lines.extend([f"- 计数概览: {json.dumps(pend.get('counts') or {}, ensure_ascii=False)}", *(f"- [私聊未回] {it.get('chat', '未知')} ({it.get('last_time', '')}, 未读={it.get('unread', it.get('unread_count', 0))}, 客套={it.get('low_signal', it.get('courtesy_only', False))}): " + " / ".join(clean_content(str(m.get("text") or m.get("content") or ""))[:100] for m in (it.get("messages") or [])[-2:]) for it in pend.get("private_pending") or []), *(f"- [{lbl}] {it.get('time', '')}【{it.get('chat', '')}】{it.get('from') or it.get('sender') or ''}: {clean_content(str(it.get('text') or it.get('content') or ''))[:180]}" for keys, lbl in ((("at_me",), "群里@我"), (("quote_me",), "群里引用我"), (("name_mention", "mention_me"), "群里提到我"), (("at_all",), "@所有人")) for it in (next((gp.get(k) for k in keys if gp.get(k)), None) or [])[:15]), *(f"- [{lbl}] {json.dumps(it, ensure_ascii=False)[:200]}" for keys, lbl in ((("pending_to_me", "unreceived_in"), "待收转账"), (("refunded_to_me", "refunded_in"), "已退还转账"), (("pending_from_me", "unreceived_out"), "转出未收"), (("red_packets", "private_red_packets"), "私聊红包")) for it in (next((mon.get(k) for k in keys if mon.get(k)), None) or [])), *(f"- [未接来电] {json.dumps(it, ensure_ascii=False)[:180]}" for it in pend.get("missed_calls") or [])])
    for title, key, empty in (("## 二、日程与通知群（定向信号）", "schedule_groups", "本窗口无日程/通知类信号。"), ("## 三、干货 / 热点 / 技术核心群（降噪高信号）", "signal_groups", "本窗口无高信号文本消息。")):
        lines.extend(["", title])
        for g in p.get(key) or []: mc = g.get("media_counts") or {}; extra = f"；图片 {mc.get('图片', 0)}，语音 {mc.get('语音', 0)}" if key == "signal_groups" else ""; lines.append(f"### {g['name']}（原 {g['raw_count']} 条，保留 {len(g['messages'])} 条{extra}）"); lines.extend([f"- 错误: {g['error']}"] if g.get("error") else ([f"- {empty}"] if not g["messages"] else [f"- [{m['time']}] {m['sender']}: {m['content']}" for m in g["messages"]]))
    return "\n".join(lines) + "\n"
def collect(cfg: dict, date_str: str, *, until_now: bool = False, skip_decrypt: bool = False, now: dt.datetime | None = None) -> tuple[dict, Path, Path]:
    vdir, out_dir = Path(cfg.get("vault_skill_dir", "~/.agents/skills/yichen-wechat-local-vault")).expanduser(), Path(cfg.get("output_dir", "~/Documents/wechat-daily-brief")).expanduser()
    sources_dir = out_dir / "sources"; ensure_private_dir(out_dir); ensure_private_dir(sources_dir)
    start_dt, end_dt = compute_window(date_str, int(cfg.get("cutoff_hour", 3)), int(cfg.get("cutoff_minute", 30)), until_now, now=now)
    s_ts, e_ts, start_str, end_str, decrypt_info = int(start_dt.timestamp()), int(end_dt.timestamp()), start_dt.strftime("%Y-%m-%d %H:%M:%S"), end_dt.strftime("%Y-%m-%d %H:%M:%S"), {"returncode": 0, "manifest": "", "summary": "skipped"}
    if not skip_decrypt and (decrypt_info := run_incremental_decrypt(vdir))["returncode"] != 0: raise RuntimeError(decrypt_info["stderr"] or "incremental decrypt failed")
    vault, s_names, g_names = FastVault(vdir), list(cfg.get("schedule_groups") or []), list(cfg.get("signal_groups") or [])
    try:
        resolved = {n: vault.resolve_group(n) for n in s_names + g_names}; pending_data = vault.collect_pending(str(cfg.get("pending_since", "48h")), int(cfg.get("pending_days", 7)), prefetch=({u for u in resolved.values() if u}, s_ts, e_ts))
        max_per, raw_total, kept_total, matched = int(cfg.get("max_messages_per_signal_group", 120)), 0, 0, 0
        def fetch_group(name: str, mode: str) -> dict:
            nonlocal raw_total, kept_total, matched
            if not (u := resolved.get(name)): return {"name": name, "raw_count": 0, "media_counts": {}, "messages": [], "error": f"找不到聊天对象: {name}"}
            matched += 1; msgs, rcnt, mcnts = vault.fetch_group_msgs(u, s_ts, e_ts, keep_ph=(mode == "schedule")); raw_total += rcnt; kept = filter_schedule_messages(msgs) if mode == "schedule" else filter_signal_messages(msgs, max_per); kept_total += len(kept); return {"name": name, "raw_count": rcnt, "media_counts": mcnts, "messages": kept}
        sched, sig = [fetch_group(n, "schedule") for n in s_names], [fetch_group(n, "signal") for n in g_names]
    finally: vault.close()
    payload = {"date": date_str, "window_start": start_str, "window_end": end_str, "decrypt": decrypt_info, "stats": {"matched_groups": matched, "raw_messages": raw_total, "kept_messages": kept_total}, "pending": pending_data, "schedule_groups": sched, "signal_groups": sig}
    json_path, md_path = sources_dir / f"{date_str}.json", sources_dir / f"{date_str}-pack.md"; write_private_text(json_path, json.dumps(payload, ensure_ascii=False)); write_private_text(md_path, build_pack_markdown(payload, _redacted=True)); return payload, json_path, md_path
def main() -> int:
    import argparse; ap = argparse.ArgumentParser(description="Collect local WeChat daily brief source pack (0-Token).")
    ap.add_argument("--date", default=dt.date.today().isoformat()); ap.add_argument("--until-now", action="store_true"); ap.add_argument("--skip-decrypt", action="store_true"); ap.add_argument("--config", default=str(DEFAULT_CONFIG)); args = ap.parse_args()
    try: payload, json_path, md_path = collect(load_config(Path(args.config).expanduser()), args.date, until_now=args.until_now, skip_decrypt=args.skip_decrypt)
    except RuntimeError as e: print(f"ERROR: incremental decrypt failed: {e}", file=sys.stderr); return 1
    st = payload["stats"]; print(f"date: {payload['date']}\nwindow: {payload['window_start']} -> {payload['window_end']}\nmanifest: {payload['decrypt'].get('manifest') or 'skipped'}\ngroups_matched: {st['matched_groups']}, raw_messages: {st['raw_messages']}, kept_messages: {st['kept_messages']}\nsource_json: {json_path}\nsource_pack: {md_path}"); return 0
if __name__ == "__main__": raise SystemExit(main())
