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

    var summaryText = mode === "share"
      ? (doc.shareSummary || ("本期精选：" + doc.sections.reduce(function (acc, s) {
          s.items.slice(0, 2).forEach(function (it) { if (acc.length < 3) acc.push(it.title); });
          return acc;
        }, []).join("；") + "。"))
      : doc.summaryLine;
    if (summaryText) {
      header.appendChild(el("p", "brief-summary-line", summaryText));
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

    if (mode !== "share") {
      addMetric("待办", doc.todos.length, "metric-todo");
      addMetric("日程", doc.schedules.length);
    } else {
      var totalPub = doc.sections.reduce(function (n, s) { return n + s.items.length; }, 0);
      addMetric("精选", totalPub);
    }
    doc.sections.forEach(function (sec) {
      addMetric(sec.title, sec.items.length);
    });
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
    header.appendChild(metrics);

    var controlsSlot = el("div", "");
    header.appendChild(controlsSlot);

    return { el: header, primaryCta: primaryCta, controlsSlot: controlsSlot };
  }

  global.BriefComponents.Header = { render: renderHeader };
})(window);
