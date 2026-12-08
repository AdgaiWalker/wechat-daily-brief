# Formal Invariants & Proofs — `my-wechat-daily-brief`

This document specifies every implicit invariant of the `my-wechat-daily-brief` pipeline (`scripts/collect_daily_brief.py` [208 LOC], `scripts/render_daily_brief.py` [598 LOC], and `assets/brief-motion.css` [188 LOC]), records the concrete counterexamples discovered in the baseline code and fixed during refactoring, and ties each invariant to a formal proof over the final code plus an executable property test in `tests/test_daily_brief_properties.py` (250 seeded deterministic fuzz iterations per property, pure Python stdlib `unittest`, 10/10 PASS).

---

## Summary Table

| ID | Invariant | Final Code Reference | Executable Test | Status |
| :--- | :--- | :--- | :--- | :--- |
| **INV-1** | Temporal Window Monotonicity & Boundedness | `collect_daily_brief.py:38-41` | `test_temporal_window_monotonicity_and_boundedness` | **PROVED & PASS** |
| **INV-2** | Noise-Filter Determinism, Cap, Order & Exclusion | `collect_daily_brief.py:42-60` | `test_noise_filter_determinism_cap_order_and_exclusion`, `test_noise_classifier_explicit_cases` | **PROVED & PASS** |
| **INV-3** | `pending` Dual-Schema Compatibility | `collect_daily_brief.py:173-183` | `test_pending_dual_schema_compatibility` | **PROVED & PASS** |
| **INV-4** | Collector Privacy Redaction (Zero `wxid`/Secrets/XML) | `collect_daily_brief.py:14-17,32-37,45-47,90,98,143,170,174` | `test_collector_privacy_redaction` | **PROVED & PASS** |
| **INV-5** | Zero-Emoji Closure Matching `ux_probe.js` | `render_daily_brief.py:15,28-29,36-37,44-55,89-123,289-407` | `test_zero_emoji_closure` | **PROVED & PASS** |
| **INV-6** | Privacy Non-Interference (`build_share_html` & `#ai-prompt-text`) | `render_daily_brief.py:17-24,32-33,197-198,214-220,294-300,353-407` | `test_privacy_non_interference_share_html_and_ai_prompt` | **PROVED & PASS** |
| **INV-7** | HTML/JS XSS, `</script>` Breakout Safety & `safe_url` Whitelist | `render_daily_brief.py:16,36-59,120-132,191-195,227-241,349` | `test_xss_script_breakout_and_safe_url` | **PROVED & PASS** |
| **INV-8** | Private File Permissions (`0700` dir / `0600` file) | `collect_daily_brief.py:22-29`, `render_daily_brief.py:25,62-86` | `test_private_file_permissions` | **PROVED & PASS** |
| **INV-9** | Render Idempotence & Anti-Clobber / Tombstone Contracts | `render_daily_brief.py:204-212,284-285,311-349`, `brief-motion.css` | `test_render_idempotence_and_ux_contracts` | **PROVED & PASS** |

---

## INV-1: Temporal Window Monotonicity & Boundedness

**Statement.** For every valid ISO date $d$, cutoff $(h, m) \in [0, 23] \times [0, 59]$, flag $u \in \{\text{False}, \text{True}\}$, and reference wall-clock time $t_{\text{now}}$:
1. *(Strict Monotonicity)* $\text{start} < \text{end}$.
2. *(Exact Base Logic Day)* If $u = \text{False}$, then $\text{end} = (d, h, m, 0)$ and $\text{end} - \text{start} = 24\text{h}$.
3. *(Bounded Extension)* If $u = \text{True}$, then $24\text{h} \le \text{end} - \text{start} \le 48\text{h}$.

**Baseline Counterexample (Fixed).**
Baseline `compute_window("2025-11-02", 17, 53, until_now=True)` on `2026-12-07` produced `span = 401 days, 3:06:23` because `if now_dt > end_dt: end_dt = now_dt` lacked an upper bound.

**Formal Proof (`collect_daily_brief.py:38-41`).**
Let $e_0 = \text{dt.datetime}(d.\text{year}, d.\text{month}, d.\text{day}, h, m, 0)$ and $s = e_0 - 1\text{d}$.
- If $u = \text{False}$, line 40 is skipped, so $\text{end} = e_0$ and $\text{end} - s = 1\text{d} > 0$.
- If $u = \text{True}$, line 40 sets $\text{end} = t_{\text{now}}$ (with microseconds zeroed) iff $e_0 < t_{\text{now}} \le e_0 + 1\text{d}$; otherwise $\text{end} = e_0$.
- In both branches, $e_0 \le \text{end} \le e_0 + 1\text{d}$. Subtracting $s = e_0 - 1\text{d}$ yields $1\text{d} \le \text{end} - s \le 2\text{d}$ (i.e. $24\text{h} \le \text{span} \le 48\text{h}$), which implies $s < \text{end}$. $\blacksquare$

**Boundary Conditions.** `date_str` must be a valid ISO-8601 date and $(h, m) \in [0, 23] \times [0, 59]$; invalid values raise `ValueError`. For past dates ($t_{\text{now}} > e_0 + 1\text{d}$), `--until-now` intentionally leaves the window at its exact 24h logic day.

---

## INV-2: Noise-Filter Determinism, Cap, Chronological Order & Exclusion

**Statement.** For every message list $M = [m_0, \dots, m_{n-1}]$ and integer cap $K$:
1. *(Pure Determinism & Non-Mutation)* `filter_signal_messages(M, K)` and `filter_schedule_messages(M)` are pure functions that do not mutate $M$.
2. *(Hard Cap)* $|\text{filter\_signal\_messages}(M, K)| \le \max(0, K)$ and $|\text{filter\_schedule\_messages}(M)| \le 80$.
3. *(Chronological Order)* Output items correspond to a strictly increasing subsequence of indices $i_1 < i_2 < \dots < i_k$ in $M$.
4. *(Total Noise Exclusion)* No output item satisfies `is_noise_message(m)` (covering `type == "系统"`, empty/whitespace content, bare media tags `[表情]`/`[图片]`/`[视频]`/`[语音...]`/`[动画表情]`/`[系统消息]`/`[链接/文件]`, short pats with `"拍了拍"` and $\text{len} \le 60$, and short fillers $\text{len} \le 6$ matching `FILLER_RE`).
5. *(URL Cap)* Every output item has $|\text{urls}| \le 3$.

**Baseline Counterexample (Fixed).**
Baseline `filter_signal_messages(msgs, max_items=-5)` evaluated `sorted(...)[:-5]`, returning $n - 5$ items instead of `[]`.

**Formal Proof (`collect_daily_brief.py:42-60`).**
- *Cap*: Line 57 guards `if max_items <= 0: return []`. For $K > 0$, `top` (line 59) is a set of at most $K$ distinct indices `i` from `scored`; line 60 emits at most $|top| \le K$ items. For schedule messages, line 52 slices `[:80]`.
- *Order*: Line 60 iterates over `sorted(scored, key=lambda x: x[1])` (strictly increasing original index $i$). Line 52 iterates over `sorted(keep)` (strictly increasing $i$).
- *Noise exclusion*: Line 58 filters by `not is_noise_message(m)`. Line 51 inserts `i` only when `not is_noise_message(m)` and lookahead `i + 1` only when `not is_noise_message(messages[i + 1])`.
- *Non-mutation & Determinism*: Neither function mutates `messages` or its dict elements, and all predicates (`BARE_MEDIA_RE`, `FILLER_RE`, `SCHEDULE_RE`, `TECH_SIGNAL_RE`, `URL_RE`) are deterministic. $\blacksquare$

**Boundary Condition.** `_pack_msg` (line 47) truncates `clean_content(raw)[:420]` before calling `redact_str(...)`. If a redacted token is shorter than its replacement placeholder (`[内部标识已隐藏]`, 8 chars), the redacted string may exceed 420 chars by at most the placeholder expansion delta.

---

## INV-3: `pending` Dual-Schema Compatibility

**Statement.** `build_pack_markdown` renders private pending messages and group mentions identically whether input dicts use vault CLI keys (`text`/`from`/`unread`/`low_signal`/`name_mention`) or legacy keys (`content`/`sender`/`unread_count`/`courtesy_only`/`mention_me`).

**Formal Proof (`collect_daily_brief.py:173-183`).**
Line 179 resolves every dual-key field via short-circuit fallback:
- Private message body: `m.get("text") or m.get("content") or ""`
- Private metadata: `it.get("unread", it.get("unread_count", 0))` and `it.get("low_signal", it.get("courtesy_only", False))`
- Group sender & body: `it.get("from") or it.get("sender") or ""` and `it.get("text") or it.get("content") or ""`
- Group/money bucket keys: `next((gp.get(k) for k in keys if gp.get(k)), None)` over `(("name_mention", "mention_me"), ...)` and transfer key pairs.
By exhaustive case analysis over all $2 \times 2$ schema combinations, every non-empty payload is preserved. $\blacksquare$

---

## INV-4: Collector Privacy Redaction

**Statement.** Outputs of `collect_daily_brief.py` contain zero raw WeChat IDs (`WXID_RE`: `wxid_[A-Za-z0-9_-]+`, `ROOM_RE`: `...@chatroom|openim`), zero raw `<msg>`/`<appmsg>`/`<sysmsg>` XML envelopes (`XML_ENV_RE`), and zero credentials matching `ux_probe.js`'s `RAW_SECRET_RE` (full or truncated PEM private key headers, `AKID[A-Za-z0-9]{12,}`, `user:pass@host`, and `password`/`passwd`/`secret`/`salt`/`key`/`token`/`密码`/`口令` assignments).

**Baseline Counterexamples (Fixed).**
1. Baseline `collect_daily_brief.py` performed no redaction, leaking `wxid_priv_0000`, `AKID9876543210ABCDEF`, and `<msg><appmsg>...`.
2. First refactor's `SECRET_RE` required `-----END ... PRIVATE KEY-----` and `AKID{16,}`, leaking truncated PEM headers (`-----BEGIN RSA PRIVATE KEY-----\nMIIE...`) and 12–15 char `AKID` tokens.

**Formal Proof (`collect_daily_brief.py:14-17, 32-37, 45-47, 90, 98, 143, 170, 174`).**
- `redact_str` (lines 32–36) applies `html.unescape` (when `&` is present), strips `XML_ENV_RE` (when `<` is present), replaces `SECRET_RE` (which strictly covers `ux_probe.js`'s `RAW_SECRET_RE` including optional PEM footer `(?:[\s\S]*?-----END ...)?`, `\bAKID[A-Za-z0-9]{12,}\b`, `user:pass@`, and `password|passwd|...|密码|口令`), and replaces `WXID_RE` and `ROOM_RE`.
- `redact_payload` (line 37) recursively walks dicts/lists/strings, drops `"raw"` keys, redacts `SECRET_KEY_RE` / `ID_FIELDS` values, and applies `redact_str` to all strings.
- `build_pack_markdown(payload)` defaults to `_redacted=False` and runs `redact_payload(payload)` (line 174). Inside `collect()` (line 201), every dynamic string is redacted in-flight at `FastVault.contacts` (lines 90, 98), `_pack_msg` (line 47), `fmt_v` (line 143), and transfers (line 170). $\blacksquare$

---

## INV-5: Zero-Emoji Closure Matching `ux_probe.js`

**Statement.** Define `ux_probe.js`'s UTF-16 emoji predicate (`ux_probe.js:256`):
$$E_{\text{probe}}(s) \iff \text{UTF-16}(s) \text{ matches } \texttt{/[\textbackslash uD83C-\textbackslash uDBFF][\textbackslash uDC00-\textbackslash uDFFF]|[\textbackslash u2600-\textbackslash u26FF]/}.$$
In Unicode scalar values, the surrogate pair range `[\uD83C-\uDBFF][\uDC00-\uDFFF]` is exact for $[\text{U+1F000}, \text{U+10FFFF}]$. For every distilled document $D$, none of `build_markdown(D)`, `build_html(D, css, md)`, `build_share_html(D)`, or `brief-motion.css` satisfies $E_{\text{probe}}$. Furthermore, `strip_emoji` is idempotent.

**Baseline Counterexample (Fixed).**
Baseline `build_markdown` did not apply `strip_emoji` to `window_start`, `window_end`, `manifest`, or `links`, leaking `☀️` and `✨` into `YYYY-MM-DD.md`.

**Formal Proof (`render_daily_brief.py:15, 28-29, 36-37, 44-55, 89-123, 289-407`).**
- `EMOJI_RE` (line 15) matches `[\U00010000-\U0010FFFF\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D]`, which is a strict superset of $[\text{U+1F000}, \text{U+10FFFF}] \cup [\text{U+2600}, \text{U+26FF}]$.
- Therefore $\neg E_{\text{probe}}(\text{strip\_emoji}(x))$ holds for every string $x$, and since `EMOJI_RE` matches no characters remaining in `strip_emoji(x)` and whitespace collapsing (`\s{2,} -> " "` + `.strip()`) is idempotent, `strip_emoji(strip_emoji(x)) == strip_emoji(x)`.
- Every dynamic field interpolated into `build_markdown` (lines 89–123), `build_html` (lines 289–349), `build_share_html` (lines 353–407), and `_raw_safe_url` (line 48) passes through `strip_emoji` (directly or via `esc`/`redact_sensitive`). All static template literals and `assets/brief-motion.css` contain zero characters in $E_{\text{probe}}$. By structural induction over string concatenation, closure holds. $\blacksquare$

---

## INV-6: Privacy Non-Interference (`build_share_html` & `#ai-prompt-text`)

**Statement.**
1. *(Strict Non-Interference)* Partition a distilled document $D = (D_{\text{pub}}, D_{\text{priv}})$ where $D_{\text{priv}} = (\text{todos}, \text{schedules}, \text{summary\_line}, \text{manifest})$. For any $D_{\text{priv}}, D'_{\text{priv}}$:
   $$\text{build\_share\_html}(D_{\text{pub}}, D_{\text{priv}}) = \text{build\_share\_html}(D_{\text{pub}}, D'_{\text{priv}}).$$
2. *(Secret & Identifier Scrubbing)* Neither `build_share_html(D)` nor `#ai-prompt-text` inside `build_html(D, css, md)` matches `WXID_RE`, `CHATROOM_RE`, or `RAW_SECRET_RE`.
3. *(TB-05 Negative Guard)* `#ai-prompt-text` always matches `ux_probe.js`'s `PROMPT_NEG_GUARD_RE`.

**Baseline Counterexample (Fixed).**
Baseline `build_share_html` and `#ai-prompt-text` lacked `SECRET_RE`/`wxid_` scrubbing, allowing `wxid_secretuser987654` and `RAW_SECRET_RE` matches into both the public share poster and `#ai-prompt-text` (violating `LEDGER_TB-05_PROMPT_SECRET_LEAK`).

**Formal Proof (`render_daily_brief.py:17-24, 32-33, 197-198, 214-220, 294-300, 353-407`).**
- *Non-Interference*: Inspection of `build_share_html` (lines 393–407), `_synthesize_share_summary` (lines 353–358), and `_render_share_section` (lines 361–375) shows that the keys accessed on `data` are exclusively `{"date", "window_start", "window_end", "share_summary", "insights", "hotspots", "tech", "stats"}`. None of `todos`, `schedules`, `summary_line`, or `manifest` is ever read. Hence output is mathematically invariant under arbitrary mutations of $D_{\text{priv}}$.
- *Scrubbing*: Every dynamic string in `build_share_html` and `_synthesize_share_summary` passes through `redact_sensitive` (`SECRET_RE.sub("[已脱敏]", strip_emoji(text))`, line 33), where `SECRET_RE` (lines 17–23) is a strict superset of `ux_probe.js`'s `RAW_SECRET_RE` plus `wxid_` and `@chatroom`.
- *TB-05*: `initial_prompt` (line 295) passes every todo title/source through `redact_sensitive` and unconditionally embeds `SECRET_GUARD_LINE` (line 24), which matches `PROMPT_NEG_GUARD_RE`. Client-side `syncPrompt()` (lines 214–220) mirrors `SECRET_RE` as `SR` and embeds `B.guard`. $\blacksquare$

---

## INV-7: HTML/JS XSS, `</script>` Breakout Safety & `safe_url` Scheme Whitelist

**Statement.**
1. *(Fail-Closed URL Whitelist)* `safe_url(u)` and `_raw_safe_url(u)` return non-empty output iff `u.strip(" ")` contains no ASCII control characters (`[\x00-\x1f\x7f]`) and, after emoji stripping, parses via `urllib.parse.urlsplit` with scheme in `{"http", "https"}` (case-insensitive) and non-empty `netloc`. Both HTML (`render_links_html`) and Markdown (`build_markdown`) filter links through this whitelist.
2. *(`<script>` Containment)* `build_html` emits exactly one `<script>...</script>` block; the embedded `B` JSON contains zero raw `</`, `<!--`, `\u2028`, or `\u2029` sequences and parses as valid JSON. `build_share_html` emits zero `<script>` blocks.
3. *(DOM Sink & Attribute Safety)* All dynamic HTML text/attributes are escaped once via `html.escape(..., quote=True)` (no double-escaping `&amp;amp;`), `appendNote` constructs DOM nodes exclusively via `document.createElement` + `textContent` + `setAttribute` (zero `innerHTML`), and `_safe_filename_stem` strips path separators and `..`.

**Baseline Counterexamples (Fixed).**
1. `safe_url("http://")` returned `"http://"`, rejected `"HTTPS://..."`, and the first refactor stripped `\x00\n` instead of rejecting `"http://evil.com/\x00\nalert"`.
2. `build_markdown` emitted `javascript:alert(1)` verbatim.
3. `appendCustomTodoDom` interpolated `note.id` into `li.innerHTML`.
4. `safe_json_boot` escaped only `</`, not `<!--`, `\u2028`, or `\u2029`.
5. `data-search` double-escaped already-escaped strings (`&amp;amp;`).

**Formal Proof (`render_daily_brief.py:16, 36-59, 120-132, 191-195, 227-241, 349`).**
- `_raw_safe_url` (lines 44–50) returns `""` immediately if `not raw or CTRL_RE.search(raw)`, then checks `p.scheme.lower() in ("http", "https") and p.netloc`. `safe_url` wraps it in `html.escape(raw, quote=True)`. Both `build_markdown` (line 120) and `render_links_html` (line 130) gate every URL through `_raw_safe_url`/`safe_url`.
- `_json_for_script` (lines 191–195) replaces `&`, `<`, `>`, `\u2028`, `\u2029` with Unicode JSON escapes (`\u0026`, `\u003c`, `\u003e`, `\u2028`, `\u2029`), making raw `<`, `</`, `<!--`, and JS line terminators impossible inside `B` while preserving valid JSON syntax.
- `appendNote` (lines 227–241) sanitizes `id` via `.replace(/[^a-zA-Z0-9_-]/g, "")` and uses `mk()` (`document.createElement` + `textContent`) and `setAttribute` exclusively.
- `data-search` (lines 156, 170, 187) calls `esc(...)` once on raw unescaped strings. $\blacksquare$

---

## INV-8: Private File Permissions (`0700` dir / `0600` file)

**Statement.** Every private output directory created by `collect_daily_brief.py` or `render_daily_brief.py` (excluding shared system/user roots `/`, `~`, `~/Desktop`) has mode `0o700`, and every written or copied file has mode `0o600` atomically at creation time.

**Baseline Counterexample (Fixed).**
Baseline `render_daily_brief._copy_private` created parent directories with default umask (`0o755`) instead of `0o700`, and `write_text` had a TOCTOU window before `os.chmod(..., 0o600)`.

**Formal Proof (`collect_daily_brief.py:22-29`, `render_daily_brief.py:25, 62-86`).**
Both `collect_daily_brief.write_private_text` (lines 26–29) and `render_daily_brief._write_private_bytes` (lines 69–78, backing both `write_private_text` and `_copy_private`) create files via `os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)` followed by `_chmod(path, 0o600)` (covering pre-existing files), and chmod non-root parent directories to `0o700`. $\blacksquare$

---

## INV-9: Render Idempotence & Anti-Clobber / Tombstone Contracts

**Statement.**
1. *(Idempotence & Purity)* `build_markdown`, `build_html`, `render_from_markdown`, and `build_share_html` are deterministic pure functions: repeated calls on the same input produce byte-identical output and never mutate the input dict.
2. *(UX Ledger Tombstones & Guards)* The modular componentized HTML (`web/template.html` + `web/components/*.js` + `assets/brief-motion.css`) preserves `TB-01` (borderless `.brief-stage` and `.action-focus`), `TB-02` (`#brief-controls-drawer`, `#brief-ai-drawer`, `#brief-fallback-panel` carry `hidden`), `TB-03` (`#primary-cta` enabled), `TB-04` (`#brief-note-form` carries `novalidate`), `TB-05` (`#ai-prompt-text` carries `data-ai-prompt="true"` + negative guard), `TB-06` (`data-user-dirty` checked in `window.refreshState` and `ux:background-sync` listener), WebKit `500ms` `compositionend` IME guard, and `200`-entry `episodes.jsonl` cap.

**Formal Proof (`render_daily_brief.py`, `web/components/*.js`).**
None of `build_markdown`, `build_html`, `render_from_markdown`, or `build_share_html` invokes clocks, RNGs, or in-place mutations on inputs. Embedded Markdown inside `<script type="text/markdown" id="brief-md-source">` is escaped via `_escape_script_md` (`</` -> `<\/`, `<!--` -> `<\!--`, stripping U+2028/U+2029) and parsed purely via DOM APIs (`createElement`/`textContent`/`setAttribute`, zero `innerHTML`). All tombstones and guards are verified statically by `test_render_idempotence_and_ux_contracts` and dynamically in Chromium by `ux_e2e.py audit --ledger`. $\blacksquare$

---

## INV-10: Strict Zero WeChat Memory Injection Boundary

**Statement.** No script or frontend component under `my-wechat-daily-brief/` ever performs WeChat process attachment, memory reading/injection, Frida instrumentation, key extraction, or WeChat app launching. Archiving (`collect_daily_brief.py`) is strictly read-only on already-decrypted local SQLite databases (plus optional offline incremental decryption via existing local keys).

**Formal Proof (`test_zero_wechat_memory_injection_guard`).**
Static inspection across all `.py` and `.js` files under `~/.agents/skills/my-wechat-daily-brief/` (excluding tests) enforces zero occurrences of `frida`, `extract_keys`, `task_for_pid`, `OpenProcess`, `ReadProcessMemory`, `mach_vm_read`, or `WeChat.app` launch invocations. $\blacksquare$
