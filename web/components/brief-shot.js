/* One-click full-page screenshot (client-side; html2canvas vendored inline, zero network dependency) */
(function (global) {
  "use strict";

  function $(id) { return document.getElementById(id); }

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

  function shot() {
    var btn = $("btn-shot");
    var stage = $("brief-stage");
    if (!stage) { status("页面未就绪"); return; }
    if (!global.html2canvas) { status("截图组件未加载，请刷新重试"); return; }
    if (btn) btn.disabled = true;
    status("正在生成长图…");
    var date = document.documentElement.getAttribute("data-brief-date") || "";
    var bg = "#fcfcfb";
    try { bg = getComputedStyle(document.body).backgroundColor || bg; } catch (_) {}
    global.html2canvas(stage, { scale: 2, backgroundColor: bg, useCORS: true, logging: false })
      .then(function (canvas) {
        return new Promise(function (resolve, reject) {
          canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error("empty blob")); }, "image/png");
        });
      })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "日报-" + (date || "today") + ".png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        status("长图已下载");
        logEpisode("ui.shot_download", date);
      })
      .catch(function (err) {
        status("生成失败，请重试");
        logEpisode("ui.shot_failed", String((err && err.message) || err));
      })
      .finally(function () { if (btn) btn.disabled = false; });
  }

  var btn = $("btn-shot");
  if (btn) btn.addEventListener("click", shot);
  global.BriefShot = { shot: shot };
})(window);
