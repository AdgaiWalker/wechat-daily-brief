/* Share-mode single-entry tools hub (Mode A): #primary-cta toggles the
   hidden tools drawer (TB-02/TB-03). Personal mode has no #brief-tools-drawer
   (its tools live inside the controls drawer), so this binds nothing there
   and the header's #primary-cta keeps owning the controls drawer. */
(function (global) {
  "use strict";

  function $(id) { return document.getElementById(id); }

  function logEpisode(ev, det) {
    try {
      var key = "wechat_brief_episodes_v1";
      var list = JSON.parse(localStorage.getItem(key) || "[]");
      var date = document.documentElement.getAttribute("data-brief-date") || "";
      list.push({ ts: new Date().toISOString(), date: date, event: ev, detail: det || "" });
      if (list.length > 200) list = list.slice(list.length - 200);
      localStorage.setItem(key, JSON.stringify(list));
    } catch (_) {}
  }

  var cta = $("primary-cta");
  var drawer = $("brief-tools-drawer");
  if (cta && drawer) {
    if (global.BriefSheet) {
      global.BriefSheet.enhance(drawer, function () { cta.click(); });
    }
    cta.addEventListener("click", function () {
      var open = drawer.hidden;
      drawer.hidden = !open;
      cta.setAttribute("aria-expanded", String(open));
      if (global.BriefSheet) global.BriefSheet.afterToggle(drawer, open);
      logEpisode("ui.primary_action", open ? "open_tools" : "close_tools");
    });
  }

  global.BriefToolsHub = {
    toggle: function () { if (cta) cta.click(); }
  };
})(window);
