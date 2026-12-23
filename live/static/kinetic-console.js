/* GLOW Ops — Kinetic × Scandinavian calm: console motion controller.
   Progressive enhancement only. If this file fails, every view still renders. */
(function () {
  if (window.__glowKineticConsole) return;
  window.__glowKineticConsole = true;

  var docEl = document.documentElement;
  var reduce = !!(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  function isVisible(el) {
    if (!el) return false;
    if (el.hidden) return false;
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  /* ============================================================
     1 · Scroll progress rail (thin, calm, transit-line style)
     ============================================================ */
  var rail = document.createElement("div");
  rail.className = "kc-rail";
  rail.setAttribute("aria-hidden", "true");
  rail.innerHTML = "<i></i><b></b>";
  var railFill = rail.querySelector("i");
  var railDot = rail.querySelector("b");

  function mountRail() {
    if (!rail.parentNode) document.body.appendChild(rail);
  }

  function updateRail(p) {
    if (p == null || isNaN(p)) p = 0;
    p = Math.max(0, Math.min(1, p));
    railFill.style.transform = "scaleX(" + p.toFixed(4) + ")";
    railDot.style.left = (p * 100).toFixed(2) + "%";
    rail.classList.toggle("is-on", p > 0.002);
  }

  function fractionOf(el) {
    if (!el) return null;
    var sh = el.scrollHeight;
    var ch = el.clientHeight;
    var st = el.scrollTop;
    if (!sh || sh - ch < 6) return null;
    return st / (sh - ch);
  }

  function activeScroller() {
    // The partner console scrolls its active .pview; the customer console scrolls .workspace.
    var candidates = [
      ".pview[data-active='true']",
      ".view[data-active='true']",
      ".workspace",
      ".main-pane",
      ".qc-main",
      ".app-frame",
    ];
    for (var i = 0; i < candidates.length; i++) {
      var el = document.querySelector(candidates[i]);
      if (!el || !isVisible(el)) continue;
      if (fractionOf(el) != null) return el;
    }
    return null;
  }

  var railTicking = false;
  function syncRail() {
    railTicking = false;
    var sc = activeScroller();
    if (sc) {
      updateRail(fractionOf(sc));
      return;
    }
    // page-level scroll fallback
    var se = document.scrollingElement || document.documentElement;
    var f = se && se.scrollHeight - se.clientHeight > 6 ? se.scrollTop / (se.scrollHeight - se.clientHeight) : 0;
    updateRail(f);
  }
  function queueRail() {
    if (railTicking) return;
    railTicking = true;
    window.requestAnimationFrame(syncRail);
  }
  document.addEventListener("scroll", queueRail, true);
  window.addEventListener("resize", queueRail);

  /* ============================================================
     2 · Soft count-up for numeric metrics
     ============================================================ */
  var COUNTER_SEL = [
    ".overview-metric strong",
    ".sky-acct-kpi-v",
    ".sky-kpi strong",
    ".fleet-kpi strong",
    ".report-stat strong",
    ".sky-acct-kpi > strong",
  ].join(",");

  function parseCount(raw) {
    var m = String(raw || "").trim().match(/^([$€£]?)(\d[\d,]*(?:\.\d+)?)(\s?[%a-zA-Z×]*)$/);
    if (!m) return null;
    return { pre: m[1] || "", num: m[2], suf: m[3] || "" };
  }

  function formatLike(original, value) {
    var hasComma = original.indexOf(",") !== -1;
    var hasDec = original.indexOf(".") !== -1;
    var decimals = hasDec ? original.split(".")[1].length : 0;
    var out = decimals ? value.toFixed(decimals) : String(Math.round(value));
    if (hasComma) {
      var parts = out.split(".");
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      out = parts.join(".");
    }
    return out;
  }

  function countUp(el) {
    if (!el || el.getAttribute("data-kc-counted") === "1") return;
    var raw = el.textContent;
    var p = parseCount(raw);
    if (!p) return;
    var target = parseFloat(p.num.replace(/,/g, ""));
    if (!isFinite(target) || target === 0) return;
    el.setAttribute("data-kc-counted", "1");
    if (reduce) return;
    var started = null;
    var dur = 780;
    function frame(ts) {
      if (started === null) started = ts;
      var t = Math.min(1, (ts - started) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      if (t >= 1) {
        el.textContent = raw;
        return;
      }
      el.textContent = p.pre + formatLike(p.num, target * eased) + p.suf;
      window.requestAnimationFrame(frame);
    }
    el.textContent = p.pre + formatLike(p.num, 0) + p.suf;
    window.requestAnimationFrame(frame);
  }

  function countIn(root) {
    if (!root || !root.querySelectorAll) return;
    var list = root.querySelectorAll(COUNTER_SEL);
    for (var i = 0; i < list.length; i++) countUp(list[i]);
  }

  /* ============================================================
     3 · Meter fills (chart bars drawn inline with width/height)
     ============================================================ */
  function fillBars(root) {
    if (!root || !root.querySelectorAll || reduce) return;
    var bars = root.querySelectorAll(".sky-hbar i b, .sky-vbar b, .bar-fill, .fleet-bar b");
    for (var i = 0; i < bars.length; i++) {
      var b = bars[i];
      if (b.getAttribute("data-kc-filled") === "1") continue;
      var st = b.style;
      var w = st.width;
      var h = st.height;
      if (!w && !h) continue;
      b.setAttribute("data-kc-filled", "1");
      if (w) {
        st.transition = "width .9s cubic-bezier(.22,1,.36,1)";
        st.width = "0%";
        (function (node, target, delay) {
          window.setTimeout(function () {
            node.style.width = target;
          }, delay);
        })(b, w, 120 + i * 45);
      } else if (h) {
        st.transition = "height .9s cubic-bezier(.22,1,.36,1)";
        st.height = "0%";
        (function (node, target, delay) {
          window.setTimeout(function () {
            node.style.height = target;
          }, delay);
        })(b, h, 120 + i * 45);
      }
    }
  }

  /* ============================================================
     4 · View arrival choreography
     ============================================================ */
  function staggerTargets(view) {
    if (!view) return [];
    var kids = Array.prototype.slice.call(view.children).filter(function (el) {
      if (el.hidden) return false;
      if (el.tagName === "INPUT" || el.tagName === "DIALOG") return false;
      var r = el.getBoundingClientRect();
      return r.height > 4 && r.width > 4;
    });
    // Customer console views wrap everything in one plain container div.
    if (kids.length === 1) {
      var only = kids[0];
      if (only.tagName === "DIV" || only.tagName === "SECTION") {
        var inner = Array.prototype.slice.call(only.children).filter(function (el) {
          if (el.hidden) return false;
          var r = el.getBoundingClientRect();
          return r.height > 4 && r.width > 4;
        });
        if (inner.length > 1) return inner;
      }
    }
    return kids;
  }

  function enterView(view) {
    if (!view || !isVisible(view)) return;
    var targets = staggerTargets(view);
    if (!reduce && targets.length) {
      for (var i = 0; i < targets.length; i++) {
        var el = targets[i];
        el.classList.remove("kc-in");
        el.style.setProperty("--kc-d", Math.min(i, 8) * 55 + "ms");
        // force the animation to restart if this view has been shown before
        void el.offsetWidth;
        el.classList.add("kc-in");
        (function (node) {
          window.setTimeout(function () {
            node.classList.remove("kc-in");
            node.style.removeProperty("--kc-d");
          }, 1100 + Math.min(i, 8) * 55);
        })(el);
      }
    }
    // Metric numbers and bars animate once their content has arrived.
    window.setTimeout(function () {
      countIn(view);
      fillBars(view);
    }, 260);
  }

  function watchViews() {
    var views = Array.prototype.slice.call(document.querySelectorAll(".pview, .workspace > .view, .view"));
    if (!views.length) return;
    var seen = new WeakMap();

    function check() {
      for (var i = 0; i < views.length; i++) {
        var v = views[i];
        var active = v.getAttribute("data-active") === "true" && !v.hidden && isVisible(v);
        var was = seen.get(v) || false;
        if (active && !was) enterView(v);
        seen.set(v, active);
      }
      queueRail();
    }

    var mo = new MutationObserver(function (muts) {
      var relevant = false;
      for (var i = 0; i < muts.length; i++) {
        var attr = muts[i].attributeName;
        if (attr === "data-active" || attr === "hidden" || attr === "style") {
          relevant = true;
          break;
        }
      }
      if (relevant) check();
    });
    views.forEach(function (v) {
      mo.observe(v, { attributes: true, attributeFilter: ["data-active", "hidden", "style"] });
    });

    // First paint: whichever view is already visible.
    check();
  }

  /* ============================================================
     5 · Boot
     ============================================================ */
  function boot() {
    mountRail();
    watchViews();
    syncRail();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  window.addEventListener("pageshow", function () {
    queueRail();
  });
})();
