/* Bottom-sheet drawers on phones (<=480px): overlay + handle + close button
   + swipe-down-to-close + scroll lock. Desktop/tablet keep the inline
   drawer: the CSS only turns a drawer into a sheet under 480px, and this
   module only locks scroll / shows the overlay in that mode.
   Owners keep owning open/close state (hidden + aria-expanded); they call
   enhance(drawer, requestClose) once and afterToggle(drawer, isOpen) on
   every toggle. requestClose must close through the owner's own toggle so
   aria state and the ledger log stay consistent. */
(function (global) {
  "use strict";

  var SHEET_QUERY = "(max-width: 480px)";
  var SWIPE_CLOSE_PX = 70;
  var overlay = null;
  var current = null; // drawer currently open as a sheet
  var drawers = []; // every enhanced drawer, for overlay hand-off

  function isSheet() {
    return Boolean(window.matchMedia) && window.matchMedia(SHEET_QUERY).matches;
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement("div");
    overlay.className = "sheet-overlay";
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    overlay.addEventListener("click", function () { requestClose(); });
    document.body.appendChild(overlay);
    return overlay;
  }

  function requestClose() {
    var d = current;
    if (d && typeof d.__sheetOnClose === "function") d.__sheetOnClose();
  }

  function release() {
    if (overlay) overlay.hidden = true;
    current = null;
    document.documentElement.classList.remove("sheet-open");
  }

  function enhance(drawer, onClose) {
    if (!drawer || drawer.__sheetEnhanced) return;
    drawer.__sheetEnhanced = true;
    drawer.__sheetOnClose = onClose || null;
    drawers.push(drawer);

    var handle = document.createElement("div");
    handle.className = "sheet-handle";
    handle.setAttribute("aria-hidden", "true");
    drawer.insertBefore(handle, drawer.firstChild);

    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "inline-btn ux-btn-squish sheet-close";
    closeBtn.textContent = "关闭";
    closeBtn.setAttribute("aria-label", "关闭抽屉");
    closeBtn.addEventListener("click", function () {
      if (typeof onClose === "function") onClose();
    });
    drawer.appendChild(closeBtn);

    // Swipe down from the top of a settled sheet closes it. Only when the
    // sheet is scrolled to the top, so scrolling long content never closes.
    var startY = null;
    var startScroll = 0;
    drawer.addEventListener("touchstart", function (e) {
      if (!isSheet() || drawer.hidden) return;
      var t = e.touches && e.touches[0];
      if (t) { startY = t.clientY; startScroll = drawer.scrollTop; }
    }, { passive: true });
    drawer.addEventListener("touchend", function (e) {
      if (startY === null) return;
      var t = e.changedTouches && e.changedTouches[0];
      var dy = t ? t.clientY - startY : 0;
      startY = null;
      if (isSheet() && !drawer.hidden && dy > SWIPE_CLOSE_PX && startScroll <= 0) {
        if (typeof onClose === "function") onClose();
      }
    }, { passive: true });
  }

  function afterToggle(drawer, isOpen) {
    if (!drawer) return;
    if (!isSheet()) { release(); return; }
    if (isOpen) {
      ensureOverlay();
      overlay.hidden = false;
      current = drawer;
      document.documentElement.classList.add("sheet-open");
    } else if (current === drawer) {
      release();
      // Another sheet may still be open underneath (e.g. the controls sheet
      // under the AI sheet): hand the overlay + scroll lock back to it.
      var other = null;
      for (var i = 0; i < drawers.length; i++) {
        if (drawers[i] !== drawer && !drawers[i].hidden) { other = drawers[i]; break; }
      }
      if (other) {
        ensureOverlay();
        overlay.hidden = false;
        current = other;
        document.documentElement.classList.add("sheet-open");
      }
    }
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && current) requestClose();
  });

  if (window.matchMedia) {
    window.matchMedia(SHEET_QUERY).addEventListener("change", function (mq) {
      if (!mq.matches) release();
    });
  }

  function closeCurrent() {
    if (current) requestClose();
  }

  global.BriefSheet = { enhance: enhance, afterToggle: afterToggle, isSheet: isSheet, closeCurrent: closeCurrent };
})(window);
