/* Editorial Header & Metrics Component */
(function (global) {
  "use strict";
  global.BriefComponents = global.BriefComponents || {};

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  // Lucide icons (ISC, https://lucide.dev) inlined as SVG: the icon carries
  // the meaning so a text label is not needed. Only the three icons the
  // metrics block uses are bundled here; add more only when a new metric
  // needs one.
  var LUCIDE_ICONS = {
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" />',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" />',
    "message-square": '<path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" />'
  };

  function lucideIcon(name) {
    var svg = '<svg class="metric-icon" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + LUCIDE_ICONS[name] + "</svg>";
    return new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  }

  // Meta/index sections never supply summary headlines: the first two used
  // to leak "今日无单一主线" and the ~400-char 公开摘要 paragraph into a
  // single dense "本期精选" line.
  var META_SUMMARY_SECTIONS = ["今日主线", "公开摘要", "按群日报", "热榜信号", "待办", "日程", "\u6628\u65e5\u53e3\u55b7" /* internal-only voice section; escaped so the public bundle carries no marker word */];

  function pickSummaryTitles(doc) {
    // 本期精选 is a projection of 今日必读, the curated selection — not of
    // whichever section happens to come first (九屏幕 cells used to leak in
    // here because that section precedes 必读 in the Markdown).
    var mustRead = null;
    doc.sections.forEach(function (s) { if (s.title === "今日必读") mustRead = s; });
    var out = [];
    if (mustRead) {
      mustRead.items.forEach(function (it) {
        if (out.length < 3 && it.title) out.push(it.title);
      });
      if (out.length) return out;
    }
    doc.sections.forEach(function (s) {
      if (META_SUMMARY_SECTIONS.indexOf(s.title) >= 0) return;
      if (s.title.indexOf("九屏幕") === 0 || s.title === "值得做") return;
      s.items.forEach(function (it) {
        if (out.length < 3 && it.title) out.push(it.title);
      });
    });
    return out;
  }

  function renderHeader(doc, options) {
    var mode = (options && options.mode) || "personal";
    var header = el("header", "brief-header");
    var top = el("div", "brief-header-top");
    var titleGroup = el("div", "brief-title-group");

    var kicker = el("div", "brief-kicker");
    kicker.appendChild(el("span", "", mode === "share" ? "AI 资讯每日蒸馏" : "微信每日日报"));
    if (doc.windowStart || doc.windowEnd) {
      var winText = mode === "share"
        ? (doc.windowStart.slice(5, 16) + " - " + doc.windowEnd.slice(5, 16))
        : (doc.windowStart + " - " + doc.windowEnd);
      var tSpan = el("span", "log-time", winText);
      tSpan.setAttribute("data-tabular", "true");
      kicker.appendChild(tSpan);
    }
    titleGroup.appendChild(kicker);

    var h1 = el("h1", "brief-title ux-tabular", doc.date || doc.title);
    h1.setAttribute("data-tabular", "true");
    titleGroup.appendChild(h1);
    top.appendChild(titleGroup);

    var primaryCta = null;
    if (mode !== "share") {
      primaryCta = el("button", "primary-cta ux-btn-squish", "筛选与工具");
      primaryCta.type = "button";
      primaryCta.id = "primary-cta";
      primaryCta.setAttribute("aria-expanded", "false");
      primaryCta.setAttribute("aria-controls", "brief-controls-drawer");
      top.appendChild(primaryCta);
    }
    header.appendChild(top);

    if (mode === "share") {
      if (doc.shareSummary) {
        header.appendChild(el("p", "brief-summary-line", doc.shareSummary));
      } else {
        // One headline per line, three lines max — never one dense paragraph.
        var summaryTitles = pickSummaryTitles(doc);
        if (summaryTitles.length) {
          var sumHead = el("h2", "brief-summary-title", "本期精选");
          sumHead.id = "brief-summary-title";
          header.appendChild(sumHead);
          var sumList = el("ul", "brief-summary-list");
          sumList.setAttribute("aria-label", "本期精选");
          sumList.setAttribute("aria-labelledby", "brief-summary-title");
          summaryTitles.forEach(function (t) {
            sumList.appendChild(el("li", "brief-summary-item", t));
          });
          header.appendChild(sumList);
        }
      }
    } else if (doc.summaryLine) {
      header.appendChild(el("p", "brief-summary-line", doc.summaryLine));
    }

    var metrics = el("div", "brief-metrics");
    metrics.setAttribute("aria-label", "日报概览计数");

    function addMetric(label, value, id) {
      var wrap = el("span", "metric-item");
      wrap.appendChild(document.createTextNode(label + " "));
      var val = el("span", "metric-val ux-tabular", String(value));
      val.setAttribute("data-tabular", "true");
      if (id) val.id = id;
      wrap.appendChild(val);
      metrics.appendChild(wrap);
    }

    if (mode === "share") {
      // Two tiers, no tag cloud: one big primary number (精选 total, Lucide
      // star icon) + one quiet secondary row (来源, Lucide icons). The old
      // block duplicated every section count here (24 items); each section
      // head already shows its own "N 条", so the duplicates only made a
      // cloud and are dropped. Text labels are replaced by icons; the
      // aria-label keeps the meaning for assistive tech.
      metrics.classList.add("brief-metrics-share");
      var totalPub = doc.sections.reduce(function (n, s) { return n + s.items.length; }, 0);
      var primary = el("div", "metric-primary");
      primary.appendChild(lucideIcon("star"));
      primary.appendChild(el("span", "metric-primary-val ux-tabular", String(totalPub)));
      primary.setAttribute("aria-label", "精选 " + totalPub + " 条");
      metrics.appendChild(primary);
      if (doc.activeGroups || doc.rawMessages) {
        var scan = el("div", "metric-secondary");
        scan.appendChild(lucideIcon("users"));
        scan.appendChild(el("span", "metric-val ux-tabular", String(doc.activeGroups)));
        scan.appendChild(lucideIcon("message-square"));
        scan.appendChild(el("span", "metric-val ux-tabular", String(doc.rawMessages)));
        scan.setAttribute("aria-label", "来源 " + doc.activeGroups + " 群 " + doc.rawMessages + " 条");
        metrics.appendChild(scan);
      }
    } else {
      // Header is an overview, not a duplicate index: per-section counts
      // already sit on each section head (same rule as share mode above).
      addMetric("待办", doc.todos.length, "metric-todo");
      addMetric("日程", doc.schedules.length);
      var totalAll = doc.sections.reduce(function (n, s) { return n + s.items.length; }, 0);
      addMetric("精选", totalAll);
      if (doc.activeGroups || doc.rawMessages) {
        var scanWrap = el("span", "metric-item");
        scanWrap.appendChild(document.createTextNode((mode === "share" ? "来源 " : "扫描 ")));
        var gVal = el("span", "metric-val ux-tabular", String(doc.activeGroups));
        gVal.setAttribute("data-tabular", "true");
        scanWrap.appendChild(gVal);
        scanWrap.appendChild(document.createTextNode(" 群 / "));
        var mVal = el("span", "metric-val ux-tabular", String(doc.rawMessages));
        mVal.setAttribute("data-tabular", "true");
        scanWrap.appendChild(mVal);
        scanWrap.appendChild(document.createTextNode(" 条"));
        metrics.appendChild(scanWrap);
      }
    }
    header.appendChild(metrics);

    var controlsSlot = el("div", "");
    header.appendChild(controlsSlot);

    return { el: header, primaryCta: primaryCta, controlsSlot: controlsSlot };
  }

  global.BriefComponents.Header = { render: renderHeader };
})(window);
