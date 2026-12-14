/* Portable Componentized Brief Orchestrator & Extensible Section Registry */
(function (global) {
  "use strict";
  global.BriefComponents = global.BriefComponents || {};
  var customSectionRenderers = {};

  function registerSection(keyOrTitle, renderFn) {
    if (keyOrTitle && typeof renderFn === "function") {
      customSectionRenderers[String(keyOrTitle)] = renderFn;
    }
  }
  global.BriefComponents.registerSection = registerSection;

  function readJson(key, fb) {
    try { var r = localStorage.getItem(key); return r ? JSON.parse(r) : fb; }
    catch (_) { return fb; }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  var globalEventsBound = false;
  var activeCtx = null;

  function logEpisode(date, eventName, detail) {
    var list = readJson("wechat_brief_episodes_v1", []);
    list.push({ ts: new Date().toISOString(), date: date, event: eventName, detail: detail || "" });
    if (list.length > 200) list = list.slice(list.length - 200);
    writeJson("wechat_brief_episodes_v1", list);
  }

  /* Behavior loop: favorite/expand/link events feed next-day topic weights.
     Only the authenticated internal page reports (cookie is scoped to
     /internal); share/local copies never send. Unsent events queue in
     localStorage and flush on the next internal visit, so nothing is lost
     while the endpoint is unavailable. */
  var BEHAVIOR_QUEUE = "wechat_brief_behavior_queue_v1";
  var FAVORITES_KEY = "wechat_brief_favorites_v1";

  function behaviorEnabled() {
    return location.pathname.indexOf("/internal") === 0;
  }

  function flushBehavior() {
    if (!behaviorEnabled()) return;
    var queue = readJson(BEHAVIOR_QUEUE, []);
    if (!queue.length) return;
    var batch = queue.slice(0, 50);
    fetch("/internal/behavior", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events: batch }),
      credentials: "same-origin",
      keepalive: true
    }).then(function (r) {
      if (r.status !== 204) return; // login page is 200; only 204 means stored
      var rest = readJson(BEHAVIOR_QUEUE, []).slice(batch.length);
      writeJson(BEHAVIOR_QUEUE, rest);
      if (rest.length) flushBehavior();
    }).catch(function () {});
  }

  function logBehavior(date, type, row) {
    if (!row) return;
    if (type === "expand" || type === "link") {
      // Once per item per day: repeated opens must not inflate weights.
      var seenKey = "wechat_brief_behavior_seen_" + date;
      var seen = readJson(seenKey, {});
      var seenId = type + "|" + favKey(date, row);
      if (seen[seenId]) return;
      seen[seenId] = 1;
      writeJson(seenKey, seen);
    }
    var ev = {
      ts: new Date().toISOString(),
      date: date,
      type: type,
      section: row.getAttribute("data-section") || "",
      item: row.getAttribute("data-item-id") || "",
      title: (row.getAttribute("data-title") || "").slice(0, 200),
      tags: (row.getAttribute("data-tags") || "").split(",").filter(Boolean).slice(0, 8)
    };
    var queue = readJson(BEHAVIOR_QUEUE, []);
    queue.push(ev);
    if (queue.length > 500) queue = queue.slice(queue.length - 500);
    writeJson(BEHAVIOR_QUEUE, queue);
    flushBehavior();
  }

  function favKey(date, row) {
    return date + "|" + (row.getAttribute("data-section") || "") + "|" +
      (row.getAttribute("data-item-id") || "");
  }

  function syncFavButtons(stageEl, date) {
    var favs = readJson(FAVORITES_KEY, {});
    stageEl.querySelectorAll(".fav-btn").forEach(function (btn) {
      var row = btn.closest(".item-row");
      var on = Boolean(row && favs[favKey(date, row)]);
      btn.setAttribute("aria-pressed", String(on));
      btn.textContent = on ? "已收藏" : "收藏";
    });
  }

  /* Information architecture (2026-12-14 restructure): sections are ordered
     by their essential relation to the reader, not by which pipeline
     produced them. 判断 = synthesis and decision derived from everything
     below; 世界 = external world, macro to industry; 与我有关 = his paths
     and costs; 社群 = community signals and the per-group index;
     信号 = raw, unverified provenance. Content is neither added nor
     dropped: unknown sections keep their original order after the groups,
     and a document with no known sections (e.g. a per-group page) renders
     flat exactly as before. */
  var SECTION_GROUPS = [
    { key: "judgment", label: "判断", icon: "compass", titles: [
      "今日主线", "公开摘要", "\u6628\u65e5\u53e3\u55b7" /* internal-only voice section; escaped so the public bundle carries no marker word */, "今日必读", "九屏幕", "值得做"
    ] },
    { key: "world", label: "世界", icon: "globe", titles: [
      "全球重大", "AI 算力", "模型与发布", "AI 数据", "AI 教育", "Web3"
    ] },
    { key: "mine", label: "与我有关", icon: "target", titles: [
      "个人发展", "优惠"
    ] },
    { key: "community", label: "社群", icon: "users", titles: [
      "微信干货", "干货", "微信技术", "技术", "微信热点", "热点", "按群日报"
    ] },
    { key: "signal", label: "信号", icon: "radio", titles: [
      "热榜信号"
    ] }
  ];

  // Lucide icons (ISC, https://lucide.dev) inlined as SVG, same convention
  // as brief-header.js: the icon carries the group meaning at a glance.
  var GROUP_ICONS = {
    compass: '<circle cx="12" cy="12" r="10" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />',
    globe: '<circle cx="12" cy="12" r="10" /><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" /><path d="M2 12h20" />',
    target: '<circle cx="12" cy="12" r="10" /><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="2" />',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><path d="M16 3.128a4 4 0 0 1 0 7.744" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><circle cx="9" cy="7" r="4" />',
    radio: '<path d="M4.93 19.07A10 10 0 0 1 4.93 4.93" /><path d="M7.76 16.24a6 6 0 0 1 0-8.49" /><circle cx="12" cy="12" r="2" /><path d="M16.24 7.76a6 6 0 0 1 0 8.49" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" />'
  };

  function groupIcon(name) {
    var svg = '<svg class="group-icon" xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + GROUP_ICONS[name] + "</svg>";
    return new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  }

  // A section belongs to a group when its title equals a listed title or
  // extends it ("九屏幕 · 今日第一条", "个人发展–小产品", "优惠–基建").
  // Rank is the listed position; ties keep document order.
  function classifySection(sec) {
    var title = sec.title || "";
    for (var g = 0; g < SECTION_GROUPS.length; g++) {
      var titles = SECTION_GROUPS[g].titles;
      for (var t = 0; t < titles.length; t++) {
        if (title === titles[t] || title.indexOf(titles[t]) === 0) {
          return { group: SECTION_GROUPS[g], groupIndex: g, rank: t };
        }
      }
    }
    return null;
  }

  function mount(stageEl, mdText, options) {
    var P = global.BriefMdParser;
    var C = global.BriefComponents;
    var mode = (options && options.mode) || (document.documentElement.getAttribute("data-brief-mode")) || "personal";
    var doc = P.parse(mdText);

    stageEl.textContent = "";
    var headerView = C.Header.render(doc, { mode: mode });
    stageEl.appendChild(headerView.el);

    if (mode !== "share") {
      stageEl.appendChild(C.ActionList.render(doc));
    }

    function renderSectionEl(sec) {
      var customFn = customSectionRenderers[sec.key] || customSectionRenderers[sec.title];
      if (!customFn && sec.title && sec.title.indexOf("九屏幕") === 0 && C.NineScreen) {
        customFn = C.NineScreen.render;
      }
      return customFn ? customFn(sec, { mode: mode, doc: doc }) : C.Section.render(sec, { mode: mode });
    }

    var classified = doc.sections.map(function (sec, i) {
      return { sec: sec, index: i, cls: classifySection(sec) };
    });
    var grouped = classified.filter(function (c) { return c.cls; });
    var ungrouped = classified.filter(function (c) { return !c.cls; });

    if (grouped.length) {
      // Anchor nav: one tap to a layer instead of scrolling the whole page.
      var presentGroups = SECTION_GROUPS.filter(function (g) {
        return grouped.some(function (c) { return c.cls.group === g; });
      });
      if (presentGroups.length > 1) {
        var nav = document.createElement("nav");
        nav.className = "brief-group-nav";
        nav.setAttribute("aria-label", "日报结构");
        presentGroups.forEach(function (g) {
          var a = document.createElement("a");
          a.className = "group-nav-link";
          a.href = "#group-" + g.key;
          a.appendChild(groupIcon(g.icon));
          a.appendChild(document.createTextNode(g.label));
          nav.appendChild(a);
        });
        stageEl.appendChild(nav);
      }

      SECTION_GROUPS.forEach(function (g) {
        var members = grouped
          .filter(function (c) { return c.cls.group === g; })
          .sort(function (a, b) { return (a.cls.rank - b.cls.rank) || (a.index - b.index); });
        if (!members.length) return;
        var wrap = document.createElement("div");
        wrap.className = "brief-group";
        wrap.id = "group-" + g.key;
        var head = document.createElement("div");
        head.className = "group-head";
        var label = document.createElement("h2");
        label.className = "group-title";
        label.appendChild(groupIcon(g.icon));
        label.appendChild(document.createTextNode(g.label));
        head.appendChild(label);
        // Prose synthesis (主线/摘要) is not counted as items.
        var total = members.reduce(function (n, c) {
          return n + ((c.sec.title === "今日主线" || c.sec.title === "公开摘要") ? 0 : c.sec.items.length);
        }, 0);
        var sub = document.createElement("span");
        sub.className = "section-sub ux-tabular";
        sub.setAttribute("data-tabular", "true");
        sub.textContent = total + " 条";
        head.appendChild(sub);
        wrap.appendChild(head);
        members.forEach(function (c) {
          var secEl = renderSectionEl(c.sec);
          if (secEl) wrap.appendChild(secEl);
        });
        stageEl.appendChild(wrap);
      });
    }
    ungrouped.forEach(function (c) {
      var secEl = renderSectionEl(c.sec);
      if (secEl) stageEl.appendChild(secEl);
    });

    var footer = document.createElement("footer");
    footer.className = "brief-footer";
    var fLeft = document.createElement("span");
    fLeft.textContent = mode === "share" ? "AI 资讯每日蒸馏 · 已脱敏公开版" : "本地私密离线归档 · 可迁移组件化视图";
    var fRight = document.createElement("span");
    fRight.className = "log-time";
    fRight.setAttribute("data-tabular", "true");
    fRight.textContent = mode === "share" ? doc.date : ("清单：" + (doc.manifest || "本地 Markdown"));
    footer.appendChild(fLeft);
    footer.appendChild(fRight);
    stageEl.appendChild(footer);

    if (mode === "share") return doc;

    var storeDone = "wechat_brief_done_" + doc.date;
    var storeNotes = "wechat_brief_notes_" + doc.date;
    var doneMap = readJson(storeDone, {});
    var customNotes = readJson(storeNotes, []);

    var ctx = {
      doc: doc,
      storeDone: storeDone,
      storeNotes: storeNotes,
      doneMap: doneMap,
      customNotes: customNotes,
      controls: null
    };

    function syncAiPrompt() {
      if (!ctx.controls || !ctx.controls.aiPromptPre) return;
      var q = P.redactSensitive(ctx.controls.filterInput.value.trim());
      var unchecked = [];
      stageEl.querySelectorAll(".todo-check").forEach(function (btn) {
        if (btn.getAttribute("aria-checked") !== "true") {
          var row = btn.closest(".item-row");
          var t = row && row.querySelector(".item-title-text");
          if (t) unchecked.push("- " + P.redactSensitive(t.textContent.trim()));
        }
      });
      var lines = [
        "请结合我 " + doc.date + " 的微信本地日报继续深入分析以下未完成待办或主题。",
        P.SECRET_GUARD_LINE
      ];
      if (q) lines.push("当前关注关键词：" + q);
      lines.push("未完成待办：", unchecked.length ? unchecked.slice(0, 8).join("\n") : "- 全部已完成");
      ctx.controls.aiPromptPre.textContent = lines.join("\n");
    }

    function syncTodoCounters() {
      var checks = stageEl.querySelectorAll(".todo-check");
      var total = checks.length, done = 0;
      checks.forEach(function (btn) {
        var id = btn.getAttribute("data-todo-id");
        var isDone = Boolean(ctx.doneMap[id]);
        btn.setAttribute("aria-checked", String(isDone));
        var row = btn.closest(".item-row");
        if (row) row.classList.toggle("is-done", isDone);
        if (isDone) done += 1;
      });
      var prog = document.getElementById("todo-progress");
      var mTodo = document.getElementById("metric-todo");
      if (prog) prog.textContent = done + " / " + total + " 已完成";
      if (mTodo) mTodo.textContent = String(total - done);
      syncAiPrompt();
    }

    function prependCustomTodo(note) {
      var list = document.getElementById("todo-list");
      if (!list) {
        var sec = document.getElementById("section-actions");
        var empty = sec && sec.querySelector(".empty-note");
        if (empty) empty.remove();
        list = document.createElement("ul");
        list.className = "item-list";
        list.id = "todo-list";
        var head = sec && sec.querySelector(".section-head");
        if (head && head.parentNode) head.parentNode.insertBefore(list, head.nextSibling);
      }
      if (!list || list.querySelector('[data-item-id="' + P.cleanId(note.id, "custom") + '"]')) return;
      var row = C.ActionList.createTodoRow({
        id: note.id,
        title: note.title,
        priority: "normal",
        source: "个人补充",
        time: note.time || "今日",
        evidence: "个人在日报页随手补充的临时待办。",
        actionHint: ""
      });
      list.insertBefore(row, list.firstChild);
    }

    ctx.controls = C.Controls.render(doc, {
      onFilter: function (query, showStatus) {
        var ql = query.toLowerCase(), visible = 0;
        stageEl.querySelectorAll(".item-row").forEach(function (row) {
          var hay = (row.getAttribute("data-search") || "") + " " + (row.textContent || "").toLowerCase();
          var hit = !ql || hay.indexOf(ql) >= 0;
          row.hidden = !hit;
          if (hit) visible += 1;
        });
        showStatus(ql ? ("已匹配 " + visible + " 条记录") : "");
        syncAiPrompt();
      },
      onSyncPrompt: syncAiPrompt,
      onAddNote: function (val) {
        var now = new Date();
        var hh = String(now.getHours()).padStart(2, "0");
        var mm = String(now.getMinutes()).padStart(2, "0");
        var note = { id: "custom-" + Date.now(), title: P.stripEmoji(val), time: hh + ":" + mm };
        ctx.customNotes.unshift(note);
        writeJson(storeNotes, ctx.customNotes);
        prependCustomTodo(note);
        syncTodoCounters();
        logEpisode(doc.date, "ui.note_added", note.id);
      },
      onLoadMarkdown: function (newMd) {
        var srcEl = document.getElementById("brief-md-source");
        if (srcEl) srcEl.textContent = newMd;
        mount(stageEl, newMd, { mode: mode });
      },
      onExportLog: function (showStatus) {
        var list = readJson("wechat_brief_episodes_v1", []);
        var body = list.map(function (it) { return JSON.stringify(it); }).join("\n") + "\n";
        var blob = new Blob([body], { type: "application/x-ndjson;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "episodes-" + doc.date + ".jsonl";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 500);
        showStatus("已导出 " + list.length + " 条交互日志");
      },
      onLog: function (ev, det) { logEpisode(doc.date, ev, det); }
    });

    headerView.controlsSlot.appendChild(ctx.controls.frag);

    if (headerView.primaryCta) {
      if (global.BriefSheet) {
        global.BriefSheet.enhance(ctx.controls.drawer, function () { headerView.primaryCta.click(); });
        global.BriefSheet.enhance(ctx.controls.aiDrawer, function () { ctx.controls.btnAi.click(); });
        global.BriefSheet.enhance(ctx.controls.fbPanel, function () { ctx.controls.btnFb.click(); });
      }
      headerView.primaryCta.addEventListener("click", function () {
        var open = ctx.controls.drawer.hidden;
        ctx.controls.drawer.hidden = !open;
        headerView.primaryCta.setAttribute("aria-expanded", String(open));
        if (global.BriefSheet) global.BriefSheet.afterToggle(ctx.controls.drawer, open);
        if (!open) {
          ctx.controls.aiDrawer.hidden = true;
          ctx.controls.fbPanel.hidden = true;
          ctx.controls.btnAi.setAttribute("aria-expanded", "false");
          ctx.controls.btnFb.setAttribute("aria-expanded", "false");
          if (global.BriefSheet) {
            global.BriefSheet.afterToggle(ctx.controls.aiDrawer, false);
            global.BriefSheet.afterToggle(ctx.controls.fbPanel, false);
          }
        }
        logEpisode(doc.date, "ui.primary_action", open ? "open_drawer" : "close_drawer");
      });
    }

    ctx.customNotes.forEach(prependCustomTodo);
    ctx.syncTodoCounters = syncTodoCounters;
    ctx.stageEl = stageEl;
    activeCtx = ctx;
    syncTodoCounters();
    syncFavButtons(stageEl, doc.date);
    flushBehavior();

    if (!globalEventsBound) {
      globalEventsBound = true;
      document.addEventListener("click", function (e) {
        if (!activeCtx) return;
        var check = e.target && e.target.closest ? e.target.closest(".todo-check") : null;
        if (check) {
          var tid = check.getAttribute("data-todo-id");
          activeCtx.doneMap[tid] = !activeCtx.doneMap[tid];
          writeJson(activeCtx.storeDone, activeCtx.doneMap);
          activeCtx.syncTodoCounters();
          logEpisode(activeCtx.doc.date, "ui.todo_toggle", tid + ":" + Boolean(activeCtx.doneMap[tid]));
          return;
        }
        var favBtn = e.target && e.target.closest ? e.target.closest(".fav-btn") : null;
        if (favBtn) {
          var favRow = favBtn.closest(".item-row");
          if (favRow) {
            var favs = readJson(FAVORITES_KEY, {});
            var key = favKey(activeCtx.doc.date, favRow);
            var nowOn = !favs[key];
            if (nowOn) {
              favs[key] = {
                ts: new Date().toISOString(),
                title: favRow.getAttribute("data-title") || "",
                section: favRow.getAttribute("data-section") || "",
                tags: (favRow.getAttribute("data-tags") || "").split(",").filter(Boolean)
              };
            } else {
              delete favs[key];
            }
            writeJson(FAVORITES_KEY, favs);
            syncFavButtons(activeCtx.stageEl, activeCtx.doc.date);
            logBehavior(activeCtx.doc.date, nowOn ? "favorite" : "unfavorite", favRow);
            logEpisode(activeCtx.doc.date, "ui.favorite", key + ":" + nowOn);
          }
          return;
        }
        var link = e.target && e.target.closest ? e.target.closest(".evidence-link") : null;
        if (link) {
          logBehavior(activeCtx.doc.date, "link", link.closest(".item-row"));
          return;
        }
        var trig = e.target && e.target.closest ? e.target.closest(".item-trigger") : null;
        if (trig && trig.tagName === "BUTTON") {
          var evId = trig.getAttribute("aria-controls");
          var evEl = evId ? document.getElementById(evId) : null;
          if (evEl) {
            var willOpen = evEl.hidden;
            evEl.hidden = !willOpen;
            trig.setAttribute("aria-expanded", String(willOpen));
            logEpisode(activeCtx.doc.date, "ui.item_expand", evId + ":" + willOpen);
            if (willOpen) logBehavior(activeCtx.doc.date, "expand", trig.closest(".item-row"));
          }
        }
      });

      // Anti-Clobber background sync contract (TB-06)
      global.refreshState = function () {
        if (!activeCtx) return;
        activeCtx.doneMap = readJson(activeCtx.storeDone, activeCtx.doneMap);
        activeCtx.syncTodoCounters();
        var fi = activeCtx.controls && activeCtx.controls.filterInput;
        var ni = activeCtx.controls && activeCtx.controls.noteInput;
        if (fi && fi.getAttribute("data-user-dirty") !== "true") fi.value = "";
        if (ni && ni.getAttribute("data-user-dirty") !== "true") ni.value = "";
      };
      global.addEventListener("ux:background-sync", function () { global.refreshState(); });
    }

    return doc;
  }

  function boot() {
    var stage = document.getElementById("brief-stage");
    var src = document.getElementById("brief-md-source");
    if (stage && src) mount(stage, src.textContent || "");
  }

  global.BriefApp = { mount: mount, boot: boot };
  boot();
})(window);
