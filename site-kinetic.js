/* GLOW Ops — Kinetic × Scandinavian calm: shared motion controller.
   Progressive enhancement only: if this file fails, the site stays static and readable. */
(function () {
  if (window.__glowKinetic) return;
  window.__glowKinetic = true;

  var docEl = document.documentElement;
  var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function normPath() {
    var p = location.pathname || "/";
    p = p.replace(/\/index\.html$/, "/");
    if (p.length > 1) p = p.replace(/\/+$/, "");
    return p || "/";
  }

  /* ---------- scroll progress + transit marker ---------- */
  function initScrollUI() {
    var bar = document.createElement("div");
    bar.className = "k-progress";
    bar.setAttribute("aria-hidden", "true");
    bar.innerHTML = "<i></i><b></b>";
    document.body.appendChild(bar);
    var fill = bar.querySelector("i");
    var dot = bar.querySelector("b");
    var nav = document.getElementById("siteNav");
    var ticking = false;

    function update() {
      ticking = false;
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var y = window.pageYOffset || doc.scrollTop || 0;
      var p = max > 0 ? Math.max(0, Math.min(1, y / max)) : 0;
      fill.style.transform = "scaleX(" + p.toFixed(4) + ")";
      dot.style.left = (p * 100).toFixed(2) + "%";
      bar.classList.toggle("is-on", y > 6 || p > 0);
      if (nav) nav.classList.toggle("k-stuck", y > 8);
    }
    function onScroll() {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
  }

  /* ---------- accent color classification (emerald = carbon, blue = water) ---------- */
  function classifyAccents() {
    var stats = document.querySelectorAll(".home-stat");
    for (var i = 0; i < stats.length; i++) {
      var t = (stats[i].textContent || "").toLowerCase();
      if (t.indexOf("water") !== -1 || t.indexOf("gal") !== -1) stats[i].classList.add("k-water");
      else if (t.indexOf("co") !== -1 || t.indexOf("carbon") !== -1) stats[i].classList.add("k-carbon");
    }
    var rows = document.querySelectorAll(".ledger-row");
    for (var j = 0; j < rows.length; j++) {
      var numEl = rows[j].querySelector(".ledger-num");
      var numTxt = (numEl ? numEl.textContent : "").trim().toLowerCase();
      if (!/^\d/.test(numTxt)) continue; // only numeric evidence rows get the accent
      var rowTxt = (rows[j].textContent || "").toLowerCase();
      if (numTxt.indexOf("gal") !== -1) rows[j].classList.add("k-water");
      else if (numTxt.indexOf("kg") !== -1) rows[j].classList.add("k-carbon");
      else if (rowTxt.indexOf("gallon") !== -1 || rowTxt.indexOf("water") !== -1) rows[j].classList.add("k-water");
      else if (rowTxt.indexOf("co") !== -1 || rowTxt.indexOf("carbon") !== -1) rows[j].classList.add("k-carbon");
    }
  }

  /* ---------- counters (soft, mechanical) ---------- */
  function countUp(el) {
    if (!el || el.getAttribute("data-k-counted") === "1") return;
    var node = el.firstChild;
    if (!node || node.nodeType !== 3) return;
    var raw = node.nodeValue;
    var m = raw.match(/^(\d+)([a-zA-Z ]*)$/);
    if (!m) return;
    var target = parseInt(m[1], 10);
    var suffix = m[2] || "";
    if (!isFinite(target) || target <= 0) return;
    el.setAttribute("data-k-counted", "1");
    if (reduce) return; // leave the final number in place
    var start = null;
    var dur = 1150;
    function frame(ts) {
      if (start === null) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      var v = Math.round(target * eased);
      node.nodeValue = p < 1 ? v + suffix : raw;
      if (p < 1) window.requestAnimationFrame(frame);
    }
    node.nodeValue = "0" + suffix;
    window.requestAnimationFrame(frame);
  }
  function countIn(el) {
    if (!el || !el.querySelectorAll) return;
    var targets = el.querySelectorAll(".home-stat strong, .ledger-num");
    for (var i = 0; i < targets.length; i++) countUp(targets[i]);
  }

  /* ---------- scroll reveal (sequential, never leaves content hidden) ---------- */
  var REVEAL_SEL = [
    ".home-head",
    ".home-why-head",
    ".home-process-step",
    ".home-stat",
    ".home-cta-card",
    ".home-providers-k",
    ".providers-marquee",
    ".home-why-link",
    "main section > .wrap > .sec-index",
    "main section > .wrap > h2",
    "main section > .wrap > .sec-lede",
    "main section > .wrap > .sec-head",
    "main section > .wrap > p",
    "#faq .sec-head",
    ".doors > .door",
    ".steps > .step",
    ".sub-grid > .sub-card",
    ".sub-grid-3 > .sub-card",
    ".problem-grid > .p-block",
    ".grid > .card",
    ".grid > .supply-panel",
    ".roles li",
    ".flow",
    ".callout",
    ".honest",
    ".ledger-row",
    ".src-list li",
    ".supply-viz",
    ".supply-figure",
    ".calc-grid > *",
    ".faq-list > .faq-item",
    "table.sample-table",
    ".price-promise-item",
    ".sub-cta-band .wrap > *"
  ].join(",");

  function initReveal() {
    if (reduce || !("IntersectionObserver" in window)) return;
    var nodes = Array.prototype.slice.call(document.querySelectorAll(REVEAL_SEL));
    var list = [];
    nodes.forEach(function (el) {
      if (list.indexOf(el) === -1) list.push(el);
    });
    // drop anything nested inside another reveal target
    list = list.filter(function (el) {
      for (var i = 0; i < list.length; i++) {
        if (list[i] !== el && list[i].contains(el)) return false;
      }
      return true;
    });
    // stagger siblings within the same parent
    var parentIdx = [];
    var parentCount = [];
    function idxOf(el) {
      var p = el.parentNode;
      var i = parentIdx.indexOf(p);
      if (i === -1) {
        parentIdx.push(p);
        parentCount.push(0);
        i = parentIdx.length - 1;
      }
      var n = parentCount[i];
      parentCount[i] = n + 1;
      return Math.min(n, 8);
    }
    function reveal(el) {
      el.classList.add("k-in");
      io.unobserve(el);
      countIn(el);
      window.setTimeout(function () {
        el.classList.remove("k-rv");
      }, 1700);
    }
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) reveal(entry.target);
        });
      },
      { threshold: 0.06, rootMargin: "0px 0px -6% 0px" }
    );
    list.forEach(function (el) {
      el.style.setProperty("--k-d", idxOf(el) * 70 + "ms");
      el.classList.add("k-rv");
      io.observe(el);
    });
    // If the visitor jumps down the page (End key, anchor, fast flick), sections that
    // were skipped never intersect. Reveal anything at or above the viewport bottom.
    var checking = false;
    function checkPending() {
      checking = false;
      var vh = window.innerHeight || document.documentElement.clientHeight || 0;
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (!el.classList.contains("k-rv") || el.classList.contains("k-in")) continue;
        var r = el.getBoundingClientRect();
        if (r.top < vh - 24) reveal(el);
      }
    }
    function onScrollCheck() {
      if (!checking) {
        checking = true;
        window.requestAnimationFrame(checkPending);
      }
    }
    window.addEventListener("scroll", onScrollCheck, { passive: true });
    window.addEventListener("resize", onScrollCheck);
    window.addEventListener("load", onScrollCheck);
    // Failsafe: if the observer never fires for some reason, reveal everything later.
    window.setTimeout(function () {
      list.forEach(function (el) {
        if (el.classList.contains("k-rv") && !el.classList.contains("k-in")) reveal(el);
      });
    }, 9000);
    window.addEventListener("error", function () {
      list.forEach(function (el) {
        if (el.classList.contains("k-rv") && !el.classList.contains("k-in")) reveal(el);
      });
    });
  }

  /* ---------- homepage hardware meters: fill in on arrival ---------- */
  function initMeters() {
    if (reduce) return;
    var fills = document.querySelectorAll(".dc-meter-fill");
    if (!fills.length) return;
    var targets = [];
    for (var i = 0; i < fills.length; i++) {
      var f = fills[i];
      var w = f.style.width;
      if (!w) continue;
      targets.push([f, w, i]);
      f.style.width = "0%";
      f.style.transition = "width 1.15s cubic-bezier(.22,1,.36,1)";
      f.style.transitionDelay = 420 + i * 130 + "ms";
      // force layout so the 0% start is painted
      void f.offsetWidth;
    }
    window.requestAnimationFrame(function () {
      targets.forEach(function (t) {
        t[0].style.width = t[1];
      });
    });
  }

  /* ---------- hero eye parallax (tiny, watch-like) ---------- */
  function initEyeParallax() {
    if (reduce) return;
    var eye = document.querySelector(".hero-eye");
    if (!eye) return;
    var ticking = false;
    function update() {
      ticking = false;
      var y = window.pageYOffset || document.documentElement.scrollTop || 0;
      var shift = Math.max(-700, Math.min(0, -y)) * 0.055;
      eye.style.transform = "translate3d(0," + shift.toFixed(2) + "px,0)";
    }
    window.addEventListener(
      "scroll",
      function () {
        if (!ticking) {
          ticking = true;
          window.requestAnimationFrame(update);
        }
      },
      { passive: true }
    );
    update();
  }

  /* ---------- multi-page journey: "next" strip ---------- */
  var JOURNEY = {
    "/": { href: "/why/vision", title: "Our Vision", note: "Why we exist, and how device data becomes a clear call." },
    "/why/vision": { href: "/integrations/deploy", title: "Integrations", note: "How devices get in: Intune, RMM, SCCM, or the lightweight agent." },
    "/integrations/deploy": { href: "/pricing", title: "Pricing", note: "One price, no contract, unlimited client businesses." },
    "/pricing": { href: "/security/tenant-isolation", title: "Security", note: "Encrypted, and each business sees only its own devices." },
    "/security/tenant-isolation": { href: "/resources/facts", title: "Facts and Resources", note: "Water, carbon, and the sources behind every number." },
    "/resources/facts": { href: "/why/market", title: "Market Analysis", note: "Who it's for, and why this matters now." },
    "/why/market": { href: "/resources/screening-calculator", title: "GLOW Ops Calculator", note: "See what a longer keep saves your fleet." },
    "/resources/screening-calculator": { href: "/why/leverage", title: "Save Money and the Environment", note: "Keep good laptops in service. Spend less and waste less." },
    "/why/leverage": { href: "/partner/sign-up", title: "Start the 14-day trial", note: "5 devices, $0 today. See the call on your own fleet." }
  };

  function initJourney() {
    var next = JOURNEY[normPath()];
    if (!next) return;
    var sec = document.createElement("section");
    sec.className = "k-next";
    sec.setAttribute("aria-label", "Next page");
    sec.innerHTML =
      '<div class="wrap"><a class="k-next-link" href="' + esc(next.href) + '">' +
      '<span class="k-next-kicker">Next</span>' +
      '<span class="k-next-copy">' +
      '<span class="k-next-title">' + esc(next.title) + "</span>" +
      '<span class="k-next-note">' + esc(next.note) + "</span>" +
      "</span>" +
      '<span class="k-next-go" aria-hidden="true">\u2192</span>' +
      "</a></div>";
    var footer = document.getElementById("siteFooter");
    if (footer && footer.parentNode) {
      footer.parentNode.insertBefore(sec, footer);
      return;
    }
    var footMount = document.getElementById("site-foot");
    if (footMount && footMount.parentNode) {
      footMount.parentNode.insertBefore(sec, footMount);
      return;
    }
    var main = document.querySelector("main");
    if (main && main.parentNode) main.parentNode.insertBefore(sec, main.nextSibling);
    else document.body.appendChild(sec);
  }

  /* ---------- page relay transition ---------- */
  function initRelay() {
    if (reduce) return;
    document.addEventListener(
      "click",
      function (ev) {
        if (ev.defaultPrevented || ev.button !== 0) return;
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        var t = ev.target;
        var a = t && t.closest ? t.closest("a") : null;
        if (!a) return;
        if (a.target && a.target !== "_self") return;
        if (a.hasAttribute("download")) return;
        var href = a.getAttribute("href") || "";
        if (!href || href.charAt(0) === "#") return;
        if (/^(mailto:|tel:|javascript:)/i.test(href)) return;
        var url;
        try {
          url = new URL(href, location.href);
        } catch (_) {
          return;
        }
        if (url.origin !== location.origin) return;
        if (url.pathname.indexOf("/app") === 0 || url.pathname.indexOf("/partner") === 0) return;
        if (url.pathname === location.pathname && url.search === location.search) return;
        ev.preventDefault();
        docEl.classList.add("k-leaving");
        window.setTimeout(function () {
          location.href = url.href;
        }, 185);
      },
      true
    );
    window.addEventListener("pageshow", function () {
      docEl.classList.remove("k-leaving");
    });
  }

  /* ---------- boot ---------- */
  function boot() {
    classifyAccents();
    initScrollUI();
    initReveal();
    initMeters();
    initEyeParallax();
    initJourney();
    initRelay();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
