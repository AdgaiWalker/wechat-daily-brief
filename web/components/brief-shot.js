/* One-click full-page screenshot (client-side; html2canvas vendored inline, zero network dependency).
   Share-first: after the PNG is built, prefer the system share sheet
   (navigator.share with the PNG as a File, canShare checked first) so on a
   phone the user can pick "Save Image" into the photo album or send it to
   WeChat / X in one tap. There is no web API that writes straight into the
   iOS photo album; the share sheet is the only compliant one-tap path.
   If sharing is unsupported, unavailable, or the user cancels, fall back to
   the previous direct PNG download. The share call runs in the same async
   chain that starts from the tap handler. */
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

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function shareFile(file) {
    try {
      if (!navigator.share || typeof navigator.canShare !== "function") return false;
      return navigator.canShare({ files: [file] });
    } catch (_) {
      return false;
    }
  }

  async function shot() {
    var btn = $("btn-shot");
    var stage = $("brief-stage");
    if (!stage) { status("页面未就绪"); return; }
    if (!global.html2canvas) { status("截图组件未加载，请刷新重试"); return; }
    if (btn) btn.disabled = true;
    status("正在生成长图…");
    var date = document.documentElement.getAttribute("data-brief-date") || "";
    var filename = "日报-" + (date || "today") + ".png";
    var bg = "#fcfcfb";
    try { bg = getComputedStyle(document.body).backgroundColor || bg; } catch (_) {}
    try {
      var canvas = await global.html2canvas(stage, { scale: 2, backgroundColor: bg, useCORS: true, logging: false });
      var blob = await new Promise(function (resolve, reject) {
        canvas.toBlob(function (b) { b ? resolve(b) : reject(new Error("empty blob")); }, "image/png");
      });
      var shared = false;
      try {
        var file = new File([blob], filename, { type: "image/png" });
        if (shareFile(file)) {
          await navigator.share({ files: [file] });
          shared = true;
        }
      } catch (err) {
        // Share unavailable / cancelled / gesture expired: fall through to
        // the download below. AbortError means the user dismissed the sheet.
        logEpisode("ui.shot_share_fallback", String((err && err.name) || err));
      }
      if (shared) {
        status("已打开系统分享，可存入相册或发送");
        logEpisode("ui.shot_shared", date);
      } else {
        downloadBlob(blob, filename);
        status("长图已下载");
        logEpisode("ui.shot_download", date);
      }
    } catch (err) {
      status("生成失败，请重试");
      logEpisode("ui.shot_failed", String((err && err.message) || err));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  var btn = $("btn-shot");
  if (btn) btn.addEventListener("click", shot);
  global.BriefShot = { shot: shot };
})(window);
