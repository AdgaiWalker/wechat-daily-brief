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

    doc.sections.forEach(function (sec) {
      var customFn = customSectionRenderers[sec.key] || customSectionRenderers[sec.title];
      if (!customFn && sec.title && sec.title.indexOf("九屏幕") === 0 && C.NineScreen) {
        customFn = C.NineScreen.render;
      }
      var secEl = customFn ? customFn(sec, { mode: mode, doc: doc }) : C.Section.render(sec, { mode: mode });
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
    activeCtx = ctx;
    syncTodoCounters();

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
        var trig = e.target && e.target.closest ? e.target.closest(".item-trigger") : null;
        if (trig && trig.tagName === "BUTTON") {
          var evId = trig.getAttribute("aria-controls");
          var evEl = evId ? document.getElementById(evId) : null;
          if (evEl) {
            var willOpen = evEl.hidden;
            evEl.hidden = !willOpen;
            trig.setAttribute("aria-expanded", String(willOpen));
            logEpisode(activeCtx.doc.date, "ui.item_expand", evId + ":" + willOpen);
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
