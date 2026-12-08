/* Primary Action Focus Component (Todos + Schedules, pure DOM API) */
(function (global) {
  "use strict";
  global.BriefComponents = global.BriefComponents || {};

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function createTodoRow(item) {
    var P = global.BriefMdParser;
    var iid = P.cleanId(item.id, "todo");
    var evId = "ev-" + iid;
    var li = el("li", "item-row");
    li.setAttribute("data-item-id", iid);
    li.setAttribute("data-section", "todo");
    li.setAttribute("data-search", [item.title, item.source, item.evidence, item.actionHint].join(" ").toLowerCase());

    var line = el("div", "item-line");
    var check = el("button", "todo-check ux-btn-squish");
    check.type = "button";
    check.setAttribute("role", "checkbox");
    check.setAttribute("aria-checked", "false");
    check.setAttribute("aria-label", "标记完成：" + item.title);
    check.setAttribute("data-todo-id", iid);
    line.appendChild(check);

    var trig = el("button", "item-trigger");
    trig.type = "button";
    trig.setAttribute("aria-expanded", "false");
    trig.setAttribute("aria-controls", evId);

    var titleLine = el("span", "item-title-line");
    titleLine.appendChild(el("span", "item-title-text", item.title));
    if (item.priority === "high") titleLine.appendChild(el("span", "item-priority", "优先"));
    trig.appendChild(titleLine);

    var meta = el("span", "item-meta");
    if (item.source) meta.appendChild(el("span", "", item.source));
    if (item.time) {
      var t = el("span", "log-time", item.time);
      t.setAttribute("data-tabular", "true");
      meta.appendChild(t);
    }
    trig.appendChild(meta);
    line.appendChild(trig);
    li.appendChild(line);

    var ev = el("div", "item-evidence");
    ev.id = evId;
    ev.hidden = true;
    ev.appendChild(el("p", "evidence-quote", item.evidence || "无额外原话摘录。"));
    if (item.actionHint) ev.appendChild(el("p", "evidence-action", "建议动作：" + item.actionHint));
    li.appendChild(ev);

    return li;
  }

  function createScheduleRow(item) {
    var P = global.BriefMdParser;
    var iid = P.cleanId(item.id, "sched");
    var evId = "ev-" + iid;
    var li = el("li", "item-row");
    li.setAttribute("data-item-id", iid);
    li.setAttribute("data-section", "schedule");
    li.setAttribute("data-search", [item.title, item.when, item.whereOrLink, item.source, item.evidence].join(" ").toLowerCase());

    var line = el("div", "item-line");
    var trig = el("button", "item-trigger");
    trig.type = "button";
    trig.setAttribute("aria-expanded", "false");
    trig.setAttribute("aria-controls", evId);

    var titleLine = el("span", "item-title-line");
    titleLine.appendChild(el("span", "item-title-text", item.title));
    if (item.when) {
      var w = el("span", "log-time", item.when);
      w.setAttribute("data-tabular", "true");
      titleLine.appendChild(w);
    }
    trig.appendChild(titleLine);

    var meta = el("span", "item-meta");
    if (item.source) meta.appendChild(el("span", "", item.source));
    if (item.whereOrLink) meta.appendChild(el("span", "", item.whereOrLink));
    trig.appendChild(meta);
    line.appendChild(trig);
    li.appendChild(line);

    var ev = el("div", "item-evidence no-check");
    ev.id = evId;
    ev.hidden = true;
    ev.appendChild(el("p", "evidence-quote", item.evidence || "无额外原话摘录。"));
    if (item.whereOrLink) ev.appendChild(el("p", "evidence-action", "地点或入口：" + item.whereOrLink));
    li.appendChild(ev);

    return li;
  }

  function renderActionList(doc) {
    var sec = el("section", "action-focus");
    sec.id = "section-actions";
    sec.setAttribute("aria-label", "今日行动");

    var todoHead = el("div", "section-head");
    todoHead.appendChild(el("h2", "section-title", "待办"));
    var prog = el("span", "section-sub ux-tabular", "0 / " + doc.todos.length + " 已完成");
    prog.id = "todo-progress";
    prog.setAttribute("data-tabular", "true");
    todoHead.appendChild(prog);
    sec.appendChild(todoHead);

    if (doc.todos.length) {
      var todoUl = el("ul", "item-list");
      todoUl.id = "todo-list";
      doc.todos.forEach(function (it) { todoUl.appendChild(createTodoRow(it)); });
      sec.appendChild(todoUl);
    } else {
      sec.appendChild(el("p", "empty-note", "本期暂无待处理事项。"));
    }

    var schedBlock = el("div", "section-block");
    var schedHead = el("div", "section-head");
    schedHead.appendChild(el("h2", "section-title", "日程"));
    var sSub = el("span", "section-sub ux-tabular", doc.schedules.length + " 项");
    sSub.setAttribute("data-tabular", "true");
    schedHead.appendChild(sSub);
    schedBlock.appendChild(schedHead);

    if (doc.schedules.length) {
      var schedUl = el("ul", "item-list");
      schedUl.id = "schedule-list";
      doc.schedules.forEach(function (it) { schedUl.appendChild(createScheduleRow(it)); });
      schedBlock.appendChild(schedUl);
    } else {
      schedBlock.appendChild(el("p", "empty-note", "本期暂无明确日程或截止事项。"));
    }
    sec.appendChild(schedBlock);

    return sec;
  }

  global.BriefComponents.ActionList = {
    render: renderActionList,
    createTodoRow: createTodoRow
  };
})(window);
