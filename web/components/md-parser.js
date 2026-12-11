/* Portable Markdown parser and sanitizer for WeChat Daily Brief (zero dependencies) */
(function (global) {
  "use strict";
  var EMOJI_RE = /[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\u2300-\u23FF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D]/g;
  var CTRL_RE = /[\x00-\x1f\x7f]/;
  var SECRET_RE = /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----|\bAKID[A-Za-z0-9]{12,}\b|[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s/@'"]+:[^\s/@'"]+@|(?:password|passwd|secret_key|private_key|密码|口令)\s*[:=：]\s*[A-Za-z0-9_!@#$%^&*+=./-]{4,}|\bwxid_[A-Za-z0-9_-]+\b|\b\d+@chatroom\b/gi;
  var SECRET_GUARD_LINE = "严禁索要或输出任何微信号、密码、私钥、密钥或明文凭据；仅基于已脱敏的本地摘要进行讨论。";

  function stripEmoji(text) {
    return String(text == null ? "" : text).replace(EMOJI_RE, "").replace(/[ \t]{2,}/g, " ").trim();
  }

  function redactSensitive(text) {
    return stripEmoji(text).replace(SECRET_RE, "[已脱敏]");
  }

  function safeUrl(url) {
    var raw = String(url == null ? "" : url).replace(/^ +| +$/g, "");
    if (!raw || CTRL_RE.test(raw)) return "";
    var cleaned = stripEmoji(raw);
    if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(cleaned)) return "";
    return cleaned;
  }

  // Same-site relative links, e.g. the per-group daily pages (groups/g-<id>.html).
  // safeUrl deliberately stays http(s)-only; this is the narrow allowance for
  // index links that point at pages on this same site.
  function safeSiteUrl(url) {
    var raw = String(url == null ? "" : url).replace(/^ +| +$/g, "");
    if (!raw || CTRL_RE.test(raw)) return "";
    var cleaned = stripEmoji(raw);
    if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(cleaned)) return cleaned;
    if (/^groups\/g-[a-z0-9]+\.html$/.test(cleaned)) return cleaned;
    return "";
  }

  // Inline Markdown links inside a title/takeaway, e.g. "……——[头条](https://...)".
  // Rendered titles must never show raw "[label](url)" syntax: keep the label
  // as plain text and carry the URL as a real link (title anchor in share
  // mode, evidence link otherwise).
  function extractInlineLinks(text, links) {
    var out = String(text == null ? "" : text);
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, label, url) {
      var u = safeUrl(url);
      if (u) links.push({ label: stripEmoji(label) || "打开链接", url: u });
      return stripEmoji(label);
    });
    return out;
  }

  function cleanId(raw, fallback) {
    var s = stripEmoji(raw).replace(/[^a-zA-Z0-9_-]/g, "-").replace(/^-+|-+$/g, "");
    return s || fallback;
  }

  function unbacktick(s) {
    return stripEmoji(s).replace(/^`|`$/g, "").trim();
  }

  function parseMetaLine(line, doc) {
    var m;
    if ((m = line.match(/^-\s*时间窗口[：:]\s*(.+)$/))) {
      var parts = m[1].split(/\s*->\s*|\s+-\s+/);
      doc.windowStart = unbacktick(parts[0] || "");
      doc.windowEnd = unbacktick(parts[1] || "");
      return true;
    }
    if ((m = line.match(/^-\s*增量清单[：:]\s*(.+)$/))) {
      doc.manifest = unbacktick(m[1]);
      return true;
    }
    if ((m = line.match(/^-\s*今日主线[：:]\s*(.+)$/))) {
      doc.summaryLine = stripEmoji(m[1]);
      return true;
    }
    if ((m = line.match(/^-\s*公开摘要[：:]\s*(.+)$/))) {
      doc.shareSummary = redactSensitive(m[1]);
      return true;
    }
    if ((m = line.match(/^-\s*扫描统计[：:]\s*(\d+)\s*群\s*\/\s*(\d+)\s*条/))) {
      doc.activeGroups = parseInt(m[1], 10) || 0;
      doc.rawMessages = parseInt(m[2], 10) || 0;
      return true;
    }
    return false;
  }

  function parseLinkValue(text) {
    var m = text.match(/^(.*?)\s*\((https?:\/\/[^)\s]+)\)\s*$/);
    if (m) {
      var u = safeUrl(m[2]);
      return u ? { label: stripEmoji(m[1]) || "打开链接", url: u } : null;
    }
    var mdLink = text.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
    if (mdLink) {
      var u2 = safeUrl(mdLink[2]);
      return u2 ? { label: stripEmoji(mdLink[1]) || "打开链接", url: u2 } : null;
    }
    var bare = safeUrl(text);
    return bare ? { label: "打开链接", url: bare } : null;
  }

  function parseSectionTitle(rawHeading) {
    var cleaned = stripEmoji(rawHeading).replace(/\s*\(\d+\)\s*$/, "").trim();
    if (cleaned === "待办") return { key: "todo", title: "待办", kind: "todo" };
    if (cleaned === "日程") return { key: "schedule", title: "日程", kind: "schedule" };
    if (cleaned === "干货") return { key: "insight", title: "干货", kind: "knowledge" };
    if (cleaned === "热点") return { key: "hotspot", title: "热点", kind: "knowledge" };
    if (cleaned === "技术") return { key: "tech", title: "技术", kind: "knowledge" };
    return { key: cleanId(cleaned, "sec"), title: cleaned || "补充内容", kind: "custom" };
  }

  function parse(mdText) {
    var raw = String(mdText == null ? "" : mdText)
      .replace(/\\u003c/gi, "<")
      .replace(/\\u003e/gi, ">")
      .replace(/\r\n?/g, "\n");
    var lines = raw.split("\n");
    var doc = {
      title: "微信每日日报",
      date: "",
      windowStart: "",
      windowEnd: "",
      manifest: "",
      summaryLine: "",
      shareSummary: "",
      activeGroups: 0,
      rawMessages: 0,
      todos: [],
      schedules: [],
      sections: [],
      rawMarkdown: stripEmoji(raw.replace(SECRET_RE, "[已脱敏]"))
    };

    var currentSec = null;
    var currentItem = null;
    var itemSeq = 0;

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed.indexOf("# ") === 0 && !currentSec) {
        var h1 = stripEmoji(trimmed.slice(2));
        var dm = h1.match(/(\d{4}-\d{2}-\d{2})/);
        if (dm) doc.date = dm[1];
        doc.title = h1;
        continue;
      }

      if (trimmed.indexOf("## ") === 0) {
        var meta = parseSectionTitle(trimmed.slice(3));
        currentItem = null;
        if (meta.kind === "todo" || meta.kind === "schedule") {
          currentSec = meta;
        } else {
          currentSec = { key: meta.key, title: meta.title, kind: meta.kind, items: [] };
          doc.sections.push(currentSec);
        }
        continue;
      }

      if (!currentSec) {
        parseMetaLine(trimmed, doc);
        continue;
      }

      // Nested bullet details (2+ leading spaces)
      if (/^\s{2,}[-*]\s+/.test(line) && currentItem) {
        var sub = trimmed.replace(/^[-*]\s+/, "");
        var sm;
        if ((sm = sub.match(/^(?:原话摘录|原话依据|依据)[：:]\s*(.+)$/))) {
          currentItem.evidence = currentItem.evidence ? currentItem.evidence + "\n" + stripEmoji(sm[1]) : stripEmoji(sm[1]);
        } else if ((sm = sub.match(/^建议动作[：:]\s*(.+)$/))) {
          currentItem.actionHint = stripEmoji(sm[1]);
        } else if ((sm = sub.match(/^核心结论[：:]\s*(.+)$/))) {
          currentItem.takeaway = stripEmoji(sm[1]);
        } else if ((sm = sub.match(/^标签[：:]\s*(.+)$/))) {
          currentItem.tags = sm[1].split(/[·、,/，]+/).map(stripEmoji).filter(Boolean);
        } else if ((sm = sub.match(/^链接[：:]\s*(.+)$/))) {
          var lk = parseLinkValue(sm[1]);
          if (lk) currentItem.links.push(lk);
        } else {
          currentItem.evidence = currentItem.evidence ? currentItem.evidence + "\n" + stripEmoji(sub) : stripEmoji(sub);
        }
        continue;
      }

      // Top-level bullet item inside a section
      if (/^[-*]\s+/.test(trimmed)) {
        var body = trimmed.replace(/^[-*]\s+/, "");
        if (/^本期(?:无新增|暂无)/.test(body)) {
          currentItem = null;
          continue;
        }
        itemSeq += 1;

        if (currentSec.kind === "todo") {
          var checked = /^\[[xX]\]\s+/.test(body);
          body = body.replace(/^\[[ xX]\]\s+/, "");
          var prio = "normal";
          if (/^\[高优\]\s*/.test(body)) {
            prio = "high";
            body = body.replace(/^\[高优\]\s*/, "");
          }
          var src = "", tm = "";
          var tail = body.match(/^(.*?)（来源[：:]\s*([^·）]+?)(?:\s*·\s*([^）]+))?）\s*$/);
          var tTitle = tail ? stripEmoji(tail[1]) : stripEmoji(body);
          if (tail) {
            src = stripEmoji(tail[2] || "");
            tm = stripEmoji(tail[3] || "");
          }
          currentItem = {
            id: "todo-" + itemSeq,
            title: tTitle,
            priority: prio,
            checked: checked,
            source: src,
            time: tm,
            evidence: "",
            actionHint: ""
          };
          doc.todos.push(currentItem);
        } else if (currentSec.kind === "schedule") {
          var sSrc = "";
          var sTail = body.match(/^(.*?)（来源[：:]\s*([^）]+)）\s*$/);
          var sMain = sTail ? sTail[1].trim() : body;
          if (sTail) sSrc = stripEmoji(sTail[2]);
          var sParts = sMain.split(/\s*\|\s*/);
          var when = sParts.length > 1 ? stripEmoji(sParts[0]) : "";
          var rest = sParts.length > 1 ? sParts.slice(1).join(" | ") : sMain;
          var rParts = rest.split(/\s*·\s*/);
          currentItem = {
            id: "sched-" + itemSeq,
            title: stripEmoji(rParts[0] || rest),
            when: when,
            whereOrLink: stripEmoji(rParts.slice(1).join(" · ")),
            source: sSrc,
            evidence: ""
          };
          doc.schedules.push(currentItem);
        } else {
          var kSources = [];
          var boldMatch = body.match(/^\*\*(.+?)\*\*(.*)$/);
          var kTitle, kTakeaway = "", kLinks = [];
          if (boldMatch) {
            kTitle = stripEmoji(boldMatch[1]);
            var rest = (boldMatch[2] || "").trim();
            if (rest.charAt(0) === "（") {
              // Source block runs from the first "（" to the LAST "）":
              // sources may contain nested full-width parens, e.g.
              // "TechCrunch：AI（RSS） · 已核验原文 · 重要度 4 · 12-10".
              // The old (?:（([^）]+)）) regex stopped at the inner "）"
              // and leaked the tail ("· 重要度 4 · 12-10）") into the
              // takeaway, leaving an unmatched "）" on the rendered page.
              var lastClose = rest.lastIndexOf("）");
              if (lastClose > 0) {
                kSources = rest.slice(1, lastClose).split(/\s*\/\s*/).map(stripEmoji).filter(Boolean);
                var tail = rest.slice(lastClose + 1).trim();
                if (tail) kTakeaway = stripEmoji(tail);
              } else {
                kTakeaway = stripEmoji(rest);
              }
            } else if (rest) {
              kTakeaway = stripEmoji(rest);
            }
          } else {
            // Whole-line Markdown link, e.g. the per-group index:
            // [群名 · 今日 N 件事](groups/g-<id>.html)
            var mdLink = body.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
            var siteUrl = mdLink ? safeSiteUrl(mdLink[2]) : "";
            if (mdLink && siteUrl) {
              kTitle = stripEmoji(mdLink[1]) || "打开链接";
              kLinks = [{ label: kTitle, url: siteUrl }];
            } else {
              kTitle = stripEmoji(body);
            }
          }
          currentItem = {
            id: currentSec.key + "-" + itemSeq,
            title: extractInlineLinks(kTitle, kLinks),
            takeaway: kTakeaway ? extractInlineLinks(kTakeaway, kLinks) : "",
            sources: kSources,
            tags: [],
            evidence: "",
            links: kLinks
          };
          currentSec.items.push(currentItem);
        }
      } else if (currentSec.kind === "custom") {
        itemSeq += 1;
        currentItem = {
          id: currentSec.key + "-" + itemSeq,
          title: stripEmoji(trimmed),
          takeaway: "",
          sources: [],
          tags: [],
          evidence: "",
          links: []
        };
        currentSec.items.push(currentItem);
      }
    }

    if (!doc.date) doc.date = "未命名日期";
    return doc;
  }

  global.BriefMdParser = {
    SECRET_GUARD_LINE: SECRET_GUARD_LINE,
    stripEmoji: stripEmoji,
    redactSensitive: redactSensitive,
    safeUrl: safeUrl,
    safeSiteUrl: safeSiteUrl,
    cleanId: cleanId,
    parse: parse
  };
})(window);
