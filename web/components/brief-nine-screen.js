/* Nine-screen (TRIZ system operator) section renderer: "## 九屏幕 · 今日第一条".
   Revised 2026-12-12: the screen exists to analyse a problem — find ignored
   resources, redefine the problem, name an executable action. Cells that
   cannot produce one of those are omitted, never filled with speculation.
   New cell format: "- <格名>：[资源|重定义|动作] <内容>。" Centre cell must
   carry "决定：做|不做|先测". At least centre + 2 other cells, otherwise the
   whole section is omitted. The old 9-cell "。所以：" format still parses so
   re-rendering older briefs does not break. Any violation returns null and
   the rest of the page renders normally. */
(function (global) {
  "use strict";
  global.BriefComponents = global.BriefComponents || {};

  var ROWS = ["超系统", "系统", "子系统"];
  var COLS = ["过去", "现在", "未来"];
  var NAMES = [];
  ROWS.forEach(function (row) {
    COLS.forEach(function (col) { NAMES.push(row + "·" + col); });
  });
  var SEP = "。所以：";
  var TYPES = ["资源", "重定义", "动作"];

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // Returns {cells: {index: {type, body, so, links}}, count} or null.
  function parseCells(secData) {
    var items = (secData && secData.items) || [];
    if (items.length < 3 || items.length > 9) return null;
    var cells = {};
    var lastIdx = -1;
    // Row names settled 2026-12-12: 超系统/系统/子系统. Older briefs used
    // 父系统/子系统/子子系统; map those onto the new rows when re-rendering.
    var oldStyle = items.some(function (it) {
      return /^(父系统|子子系统)·/.test(String((it && it.title) || "").trim());
    });
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!item || item.takeaway || item.evidence) return null;
      var raw = String(item.title || "").trim();
      var m = raw.match(/^([^：]+)：([\s\S]+)$/);
      if (!m) return null;
      var name = m[1].replace(/（推演）$/, "").trim();
      if (oldStyle) {
        name = name.replace(/^子子系统/, "\u0001")
                   .replace(/^父系统/, "超系统")
                   .replace(/^子系统(?=·)/, "系统")
                   .replace(/^\u0001/, "子系统");
      }
      var idx = NAMES.indexOf(name);
      if (idx === -1 || idx <= lastIdx || cells[idx]) return null;
      lastIdx = idx;
      var rest = m[2].trim();
      var type = null, body = rest, so = null;
      var tm = rest.match(/^\[(资源|重定义|动作)\]\s*([\s\S]+)$/);
      if (tm) {
        type = tm[1];
        body = tm[2].trim();
      } else if (items.length === 9) {
        // Legacy format (full 9 cells only): "<事实>。所以：<行动>。"
        var first = rest.indexOf(SEP);
        if (first <= 0) return null;
        if (rest.indexOf(SEP, first + SEP.length) !== -1) return null;
        body = rest.slice(0, first).trim();
        so = rest.slice(first + SEP.length).trim();
        if (!so) return null;
      }
      if (!body) return null;
      cells[idx] = {
        type: type,
        body: body.replace(/\*\*/g, ""),
        so: so ? so.replace(/\*\*/g, "") : null,
        links: item.links || []
      };
    }
    var center = cells[4];
    if (!center) return null;
    var centerText = center.body + (center.so || "");
    if (!/决定：(做|不做|先测)/.test(centerText)) return null;
    return { cells: cells, count: items.length };
  }

  function renderNineScreen(secData, options) {
    var P = global.BriefMdParser;
    var mode = (options && options.mode) || "personal";
    var clean = mode === "share" ? P.redactSensitive : P.stripEmoji;
    var parsed;
    try {
      parsed = parseCells(secData);
    } catch (_) {
      return null;
    }
    if (!parsed) return null;

    var sec = el("section", "section-block ns-section");
    sec.id = "section-nine-screen";
    sec.setAttribute("aria-label", secData.title);

    var head = el("div", "section-head");
    head.appendChild(el("h2", "section-title", clean(secData.title)));
    head.appendChild(el("span", "section-sub", parsed.count + " 格"));
    sec.appendChild(head);
    sec.appendChild(el("p", "ns-axis", "横轴：过去 → 现在 → 未来　·　纵轴：超系统 → 系统 → 子系统　·　每格：资源 / 重定义 / 动作，空格即无据"));

    var grid = el("div", "ns-grid");
    for (var idx = 0; idx < 9; idx++) {
      var row = ROWS[Math.floor(idx / 3)];
      var col = COLS[idx % 3];
      var isCenter = idx === 4;
      var cell = parsed.cells[idx];
      var box = el("div", "ns-cell" + (isCenter ? " ns-cell-center" : "") + (cell ? "" : " ns-cell-empty"));
      var pos = el("div", "ns-pos", (isCenter ? "中心 · " : "") + row + " · " + col);
      if (cell && cell.type) pos.appendChild(el("span", "ns-tag", cell.type));
      box.appendChild(pos);
      if (cell) {
        box.appendChild(el("p", "ns-fact", clean(cell.body)));
        var validLinks = (cell.links || []).filter(function (lk) { return lk && P.safeUrl(lk.url); });
        if (validLinks.length) {
          var lkWrap = el("p", "ns-links");
          validLinks.forEach(function (lk) {
            var a = el("a", "ns-link", clean(lk.label || "打开链接"));
            a.href = P.safeUrl(lk.url);
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            lkWrap.appendChild(a);
          });
          box.appendChild(lkWrap);
        }
        if (cell.so) box.appendChild(el("p", "ns-so", "所以：" + clean(cell.so)));
      }
      grid.appendChild(box);
    }
    sec.appendChild(grid);
    return sec;
  }

  global.BriefComponents.NineScreen = { render: renderNineScreen, parseCells: parseCells };
  if (typeof global.BriefComponents.registerSection === "function") {
    global.BriefComponents.registerSection("九屏幕 · 今日第一条", renderNineScreen);
  }
})(window);
