/* Reusable & Extensible Section Component (干货 / 热点 / 技术 / Custom Markdown Sections) */
(function (global) {
  "use strict";
  global.BriefComponents = global.BriefComponents || {};

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderSection(secData, options) {
    var P = global.BriefMdParser;
    var mode = (options && options.mode) || "personal";
    var secKey = P.cleanId(secData.key || secData.title, "sec");
    var sec = el("section", "section-block");
    sec.id = "section-" + secKey;
    sec.setAttribute("aria-label", secData.title);

    // Synthesis prose (今日主线/公开摘要) is a paragraph, not a list item:
    // no item count, no row chrome. Same words, presented as what they are.
    var isProse = secData.title === "今日主线" || secData.title === "公开摘要";
    if (isProse) sec.classList.add("section-prose-block");

    var head = el("div", "section-head");
    head.appendChild(el("h2", "section-title", secData.title));
    if (!isProse) {
      var sub = el("span", "section-sub ux-tabular", secData.items.length + " 条");
      sub.setAttribute("data-tabular", "true");
      head.appendChild(sub);
    }
    sec.appendChild(head);

    if (isProse && secData.items.length) {
      secData.items.forEach(function (item) {
        var text = mode === "share" ? P.redactSensitive(item.title) : P.stripEmoji(item.title);
        if (text) sec.appendChild(el("p", "section-prose", text));
      });
      return sec;
    }

    if (!secData.items.length) {
      sec.appendChild(el("p", "empty-note", "本期暂无高信号条目。"));
      return sec;
    }

    var ul = el("ul", "item-list");
    ul.id = secKey + "-list";

    secData.items.forEach(function (item, idx) {
      var titleText = mode === "share" ? P.redactSensitive(item.title) : P.stripEmoji(item.title);
      var takeawayText = mode === "share" ? P.redactSensitive(item.takeaway) : P.stripEmoji(item.takeaway);
      var sourcesText = (item.sources || []).map(mode === "share" ? P.redactSensitive : P.stripEmoji).filter(Boolean).join(" / ");
      var tagsText = (item.tags || []).map(mode === "share" ? P.redactSensitive : P.stripEmoji).filter(Boolean).join(" · ");

      var li = el("li", "item-row");
      var iid = P.cleanId(item.id, secKey + "-" + (idx + 1));
      li.setAttribute("data-item-id", iid);
      li.setAttribute("data-section", secKey);

      if (mode === "share") {
        var box = el("div", "item-line");
        var idxSpan = el("span", "log-time", String(idx + 1).padStart(2, "0"));
        idxSpan.setAttribute("data-tabular", "true");
        box.appendChild(idxSpan);

        var body = el("div", "item-trigger");
        var siteLinks = (item.links || []).filter(function (lk) { return lk && P.safeSiteUrl(lk.url); });
        if (siteLinks.length) {
          var titleLink = el("a", "item-title-text", titleText);
          titleLink.href = P.safeSiteUrl(siteLinks[0].url);
          body.appendChild(titleLink);
        } else {
          body.appendChild(el("span", "item-title-text", titleText));
        }
        if (takeawayText) body.appendChild(el("span", "item-takeaway", takeawayText));
        var metaText = [sourcesText, tagsText].filter(Boolean).join(" · ");
        if (metaText) {
          var meta = el("span", "item-meta");
          meta.appendChild(el("span", "", metaText));
          body.appendChild(meta);
        }
        box.appendChild(body);
        li.appendChild(box);
        ul.appendChild(li);
        return;
      }

      var evId = "ev-" + iid;
      var evidenceText = P.stripEmoji(item.evidence || "");
      li.setAttribute("data-search", [titleText, takeawayText, sourcesText, tagsText, evidenceText].join(" ").toLowerCase());
      li.setAttribute("data-title", titleText);
      // Section key is cleanId(title): Chinese titles collapse to "sec", so
      // behavior events must carry the real title, not the key.
      li.setAttribute("data-section", secData.title || secKey);
      var behaviorTags = (item.tags || []).map(P.stripEmoji).filter(Boolean);
      var firstSource = ((item.sources || [])[0] || "").split(/[：:·]/)[0].trim();
      if (firstSource && !/重要度|已核验|^\d/.test(firstSource)) {
        behaviorTags.push("来源:" + P.stripEmoji(firstSource));
      }
      li.setAttribute("data-tags", behaviorTags.join(","));

      var line = el("div", "item-line");
      var fav = el("button", "fav-btn", "收藏");
      fav.type = "button";
      fav.setAttribute("aria-pressed", "false");
      fav.setAttribute("aria-label", "收藏");
      fav.title = "收藏";
      line.appendChild(fav);
      var trig = el("button", "item-trigger");
      trig.type = "button";
      trig.setAttribute("aria-expanded", "false");
      trig.setAttribute("aria-controls", evId);
      trig.appendChild(el("span", "item-title-text", titleText));
      if (takeawayText) trig.appendChild(el("span", "item-takeaway", takeawayText));
      if (sourcesText || tagsText) {
        var mEl = el("span", "item-meta");
        if (sourcesText) mEl.appendChild(el("span", "", sourcesText));
        if (tagsText) mEl.appendChild(el("span", "", tagsText));
        trig.appendChild(mEl);
      }
      line.appendChild(trig);
      li.appendChild(line);

      var ev = el("div", "item-evidence no-check");
      ev.id = evId;
      ev.hidden = true;
      ev.appendChild(el("p", "evidence-quote", evidenceText || "无额外原话摘录。"));

      var validLinks = (item.links || []).filter(function (lk) { return lk && P.safeUrl(lk.url); });
      if (validLinks.length) {
        var lkWrap = el("div", "evidence-links");
        validLinks.forEach(function (lk) {
          var a = el("a", "evidence-link", P.stripEmoji(lk.label || "打开链接"));
          a.href = P.safeUrl(lk.url);
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          lkWrap.appendChild(a);
        });
        ev.appendChild(lkWrap);
      }
      li.appendChild(ev);
      ul.appendChild(li);
    });

    sec.appendChild(ul);
    return sec;
  }

  global.BriefComponents.Section = { render: renderSection };
})(window);
