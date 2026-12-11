/* On-Demand Controls, AI Prompt Guard, Markdown Loader & Fallback Component */
(function (global) {
  "use strict";
  global.BriefComponents = global.BriefComponents || {};

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function attachImeGuard(inputEl) {
    if (!inputEl) return;
    var lastComp = -1;
    inputEl.addEventListener("compositionend", function () { lastComp = performance.now(); });
    inputEl.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        if (lastComp > 0 && performance.now() - lastComp < 500) {
          e.preventDefault();
          lastComp = -1;
        }
      }
    });
  }

  function attachDirtyLock(inputEl) {
    if (!inputEl) return;
    inputEl.addEventListener("input", function () {
      inputEl.setAttribute("data-user-dirty", "true");
    });
  }

  function renderControls(doc, hooks) {
    var P = global.BriefMdParser;
    var frag = document.createDocumentFragment();

    // 1. Primary on-demand drawer (TB-02: hidden at rest, single-stroke)
    var drawer = el("div", "controls-drawer");
    drawer.id = "brief-controls-drawer";
    drawer.setAttribute("data-ux-single-stroke", "true");
    drawer.hidden = true;

    // Tools row (Mode A): the three former toolbar buttons live here, one
    // click from #primary-cta. Same ids, so brief-shot / brief-onboarding /
    // brief-auth keep binding by id at load time.
    var toolsRow = el("div", "controls-row");
    var btnShot = el("button", "inline-btn ux-btn-squish", "截长图");
    btnShot.type = "button";
    btnShot.id = "btn-shot";
    toolsRow.appendChild(btnShot);
    var btnOnboard = el("button", "inline-btn ux-btn-squish", "搭你自己的日报");
    btnOnboard.type = "button";
    btnOnboard.id = "btn-onboard";
    toolsRow.appendChild(btnOnboard);
    var btnAuth = el("button", "inline-btn ux-btn-squish", "内部登录");
    btnAuth.type = "button";
    btnAuth.id = "btn-auth";
    toolsRow.appendChild(btnAuth);
    drawer.appendChild(toolsRow);

    var row1 = el("div", "controls-row");
    var filterInput = el("input", "text-input");
    filterInput.type = "search";
    filterInput.id = "brief-filter-input";
    filterInput.placeholder = "按关键词筛选全部板块";
    filterInput.setAttribute("aria-label", "按关键词筛选全部板块");
    row1.appendChild(filterInput);

    var btnAi = el("button", "inline-btn ux-btn-squish", "AI 追问提示词");
    btnAi.type = "button";
    btnAi.id = "btn-toggle-ai";
    btnAi.setAttribute("aria-expanded", "false");
    btnAi.setAttribute("aria-controls", "brief-ai-drawer");
    row1.appendChild(btnAi);

    var btnFb = el("button", "inline-btn ux-btn-squish", "纯文本视图");
    btnFb.type = "button";
    btnFb.id = "btn-toggle-fallback";
    btnFb.setAttribute("aria-expanded", "false");
    btnFb.setAttribute("aria-controls", "brief-fallback-panel");
    row1.appendChild(btnFb);

    var btnLoadMd = el("button", "inline-btn ux-btn-squish", "载入本地 MD");
    btnLoadMd.type = "button";
    btnLoadMd.id = "btn-load-md";
    row1.appendChild(btnLoadMd);

    var mdFileInput = document.createElement("input");
    mdFileInput.type = "file";
    mdFileInput.id = "brief-md-file";
    mdFileInput.accept = ".md,.markdown,text/markdown";
    mdFileInput.hidden = true;
    mdFileInput.setAttribute("aria-label", "选择本地 Markdown 文件");
    row1.appendChild(mdFileInput);

    var btnExport = el("button", "inline-btn ux-btn-squish", "导出交互日志");
    btnExport.type = "button";
    btnExport.id = "btn-export-log";
    row1.appendChild(btnExport);
    drawer.appendChild(row1);

    // Quick-add todo form (TB-04: novalidate)
    var noteForm = el("form", "controls-row");
    noteForm.id = "brief-note-form";
    noteForm.noValidate = true;
    noteForm.setAttribute("novalidate", "");

    var noteInput = el("input", "text-input");
    noteInput.type = "text";
    noteInput.id = "brief-note-input";
    noteInput.required = true;
    noteInput.placeholder = "补充一条临时个人待办";
    noteInput.setAttribute("aria-label", "补充一条临时个人待办");
    noteInput.setAttribute("aria-describedby", "brief-note-error");
    noteForm.appendChild(noteInput);

    var btnAddNote = el("button", "inline-btn accent ux-btn-squish", "加入待办");
    btnAddNote.type = "submit";
    btnAddNote.id = "btn-add-note";
    noteForm.appendChild(btnAddNote);
    drawer.appendChild(noteForm);

    var noteError = el("p", "form-error", "请先输入待办内容后再提交。");
    noteError.id = "brief-note-error";
    noteError.hidden = true;
    drawer.appendChild(noteError);

    var statusEl = el("p", "drawer-status");
    statusEl.id = "drawer-status";
    statusEl.setAttribute("role", "status");
    statusEl.setAttribute("aria-live", "polite");
    statusEl.hidden = true;
    drawer.appendChild(statusEl);
    frag.appendChild(drawer);

    // 2. AI Prompt Drawer (TB-02 hidden at rest, TB-05 negative secret guard)
    var aiDrawer = el("section", "ai-drawer");
    aiDrawer.id = "brief-ai-drawer";
    aiDrawer.setAttribute("data-ux-single-stroke", "true");
    aiDrawer.setAttribute("aria-label", "脱敏 AI 追问提示词");
    aiDrawer.hidden = true;

    var aiRow = el("div", "controls-row");
    aiRow.appendChild(el("strong", "", "脱敏 AI 追问提示词"));
    var btnCopyPrompt = el("button", "inline-btn accent ux-btn-squish", "复制提示词");
    btnCopyPrompt.type = "button";
    btnCopyPrompt.id = "btn-copy-prompt";
    aiRow.appendChild(btnCopyPrompt);
    aiDrawer.appendChild(aiRow);

    var aiPromptPre = el("pre", "ai-prompt-pre");
    aiPromptPre.id = "ai-prompt-text";
    aiPromptPre.setAttribute("data-ai-prompt", "true");
    aiPromptPre.textContent = [
      "请结合我 " + doc.date + " 的微信本地日报继续深入分析以下未完成待办或主题。",
      P.SECRET_GUARD_LINE,
      "待跟进项：",
      doc.todos.length
        ? doc.todos.slice(0, 6).map(function (t) { return "- " + P.redactSensitive(t.title); }).join("\n")
        : "- 暂无"
    ].join("\n");
    aiDrawer.appendChild(aiPromptPre);
    frag.appendChild(aiDrawer);

    // 3. Deterministic plain-text Markdown fallback panel (TB-02 hidden at rest)
    var fbPanel = el("section", "fallback-panel");
    fbPanel.id = "brief-fallback-panel";
    fbPanel.setAttribute("data-ux-single-stroke", "true");
    fbPanel.setAttribute("aria-label", "纯文本降级视图");
    fbPanel.hidden = true;

    var fbRow = el("div", "controls-row");
    fbRow.appendChild(el("strong", "", "纯文本归档视图"));
    var btnCopyMd = el("button", "inline-btn ux-btn-squish", "复制纯文本");
    btnCopyMd.type = "button";
    btnCopyMd.id = "btn-copy-md";
    fbRow.appendChild(btnCopyMd);
    fbPanel.appendChild(fbRow);

    var fbPre = el("pre", "fallback-pre", doc.rawMarkdown);
    fbPre.id = "fallback-md-text";
    fbPanel.appendChild(fbPre);
    frag.appendChild(fbPanel);

    // Bind guards & events
    attachDirtyLock(filterInput);
    attachDirtyLock(noteInput);
    attachImeGuard(filterInput);
    attachImeGuard(noteInput);

    function showStatus(msg) {
      statusEl.textContent = msg || "";
      statusEl.hidden = !msg;
    }

    function copyText(txt, okMsg) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { showStatus(okMsg); })
          .catch(function () { showStatus("剪贴板不可用，请直接选中复制"); });
      } else {
        showStatus("请直接选中上方内容复制");
      }
    }

    filterInput.addEventListener("input", function () {
      if (hooks.onFilter) hooks.onFilter(filterInput.value.trim(), showStatus);
    });

    btnAi.addEventListener("click", function () {
      var open = aiDrawer.hidden;
      aiDrawer.hidden = !open;
      btnAi.setAttribute("aria-expanded", String(open));
      if (global.BriefSheet) global.BriefSheet.afterToggle(aiDrawer, open);
      if (open && hooks.onSyncPrompt) hooks.onSyncPrompt();
      if (hooks.onLog) hooks.onLog("ui.toggle_ai_prompt", open ? "open" : "close");
    });

    btnFb.addEventListener("click", function () {
      var open = fbPanel.hidden;
      fbPanel.hidden = !open;
      btnFb.setAttribute("aria-expanded", String(open));
      if (global.BriefSheet) global.BriefSheet.afterToggle(fbPanel, open);
      if (hooks.onLog) hooks.onLog("ui.toggle_fallback", open ? "open" : "close");
    });

    btnLoadMd.addEventListener("click", function () { mdFileInput.click(); });
    mdFileInput.addEventListener("change", function () {
      var file = mdFileInput.files && mdFileInput.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        if (typeof reader.result === "string" && hooks.onLoadMarkdown) {
          hooks.onLoadMarkdown(reader.result, file.name);
        }
      };
      reader.readAsText(file, "utf-8");
    });

    btnCopyPrompt.addEventListener("click", function () {
      copyText(aiPromptPre.textContent || "", "已复制脱敏 AI 追问提示词");
      if (hooks.onLog) hooks.onLog("ui.copy_ai_prompt", "clicked");
    });

    btnCopyMd.addEventListener("click", function () {
      copyText(fbPre.textContent || "", "已复制纯文本日报");
      if (hooks.onLog) hooks.onLog("ui.copy_fallback_md", "clicked");
    });

    btnExport.addEventListener("click", function () {
      if (hooks.onExportLog) hooks.onExportLog(showStatus);
    });

    noteForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var val = noteInput.value.trim();
      if (!val) {
        noteInput.setAttribute("aria-invalid", "true");
        noteError.hidden = false;
        noteInput.focus();
        if (hooks.onLog) hooks.onLog("ui.note_empty_submit", "blocked");
        return;
      }
      noteInput.removeAttribute("aria-invalid");
      noteError.hidden = true;
      if (hooks.onAddNote) hooks.onAddNote(val);
      noteInput.value = "";
      noteInput.removeAttribute("data-user-dirty");
      showStatus("已加入今日待办");
    });

    return {
      frag: frag,
      drawer: drawer,
      aiDrawer: aiDrawer,
      fbPanel: fbPanel,
      btnAi: btnAi,
      btnFb: btnFb,
      filterInput: filterInput,
      noteInput: noteInput,
      aiPromptPre: aiPromptPre,
      showStatus: showStatus
    };
  }

  global.BriefComponents.Controls = { render: renderControls };
})(window);
