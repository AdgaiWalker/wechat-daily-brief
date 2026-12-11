/* Internal / external views on a static site: signed-link + persistent cookie.
   - Public page (share mode) never contains the internal URL or token.
   - Internal page lives at internal-<token>.html (unguessable URL); first visit sets a
     1-year cookie and remembers the URL in this browser's localStorage.
   - Wrong code just lands on a 404: no internal content is ever shipped to outsiders. */
(function (global) {
  "use strict";

  var COOKIE = "brief_internal";
  var LS_URL = "brief_internal_url";

  function $(id) { return document.getElementById(id); }

  function mode() { return document.documentElement.getAttribute("data-brief-mode") || "personal"; }

  function getCookie(name) {
    var m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    return m ? decodeURIComponent(m[1]) : "";
  }

  function setCookie(name, value, days) {
    var d = new Date();
    d.setTime(d.getTime() + days * 864e5);
    document.cookie = name + "=" + encodeURIComponent(value) + "; expires=" + d.toUTCString() + "; path=/; SameSite=Lax";
  }

  function status(msg) {
    var s = $("toolbar-status");
    if (s) { s.textContent = msg || ""; s.hidden = !msg; }
  }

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

  function init() {
    var btn = $("btn-auth");
    if (!btn) return;
    if (mode() === "personal") {
      // This IS the internal page: remember the login for a year.
      setCookie(COOKIE, "1", 365);
      try { localStorage.setItem(LS_URL, location.href); } catch (_) {}
      btn.textContent = "返回公开版";
      btn.addEventListener("click", function () { location.href = "index.html"; });
      return;
    }
    // Public (share) page.
    var saved = "";
    try { saved = localStorage.getItem(LS_URL) || ""; } catch (_) {}
    if (getCookie(COOKIE) === "1" && saved) {
      btn.textContent = "进入内部版";
      btn.addEventListener("click", function () {
        logEpisode("ui.auth_enter", "cookie");
        location.href = saved;
      });
    } else {
      btn.textContent = "内部登录";
      btn.addEventListener("click", function () {
        var code = global.prompt ? global.prompt("请输入内部访问码") : "";
        if (!code) return;
        code = String(code).trim();
        if (!/^[A-Za-z0-9_-]{8,64}$/.test(code)) { status("访问码格式不对"); return; }
        logEpisode("ui.auth_enter", "code");
        location.href = "internal-" + code + ".html";
      });
    }
  }

  init();
  global.BriefAuth = { mode: mode };
})(window);
