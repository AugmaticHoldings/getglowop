(() => {
  const $ = (id) => document.getElementById(id);

  function replyEmail() {
    try {
      const clerk = window.__glowClerk;
      return (
        clerk?.user?.primaryEmailAddress?.emailAddress ||
        clerk?.user?.emailAddresses?.[0]?.emailAddress ||
        String(($("sideUserName") && $("sideUserName").textContent) || "").trim() ||
        ""
      );
    } catch (_) {
      return "";
    }
  }

  function pageTitle() {
    return ($("qcPageTitle") && $("qcPageTitle").textContent) || document.title || "";
  }

  async function authHeaders() {
    const headers = { Accept: "application/json", "Content-Type": "application/json" };
    try {
      const token = await window.__glowClerk?.session?.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch (_) {}
    const params = new URLSearchParams(location.search);
    if ((location.pathname || "").replace(/\/+$/, "") === "/demo" || params.get("console") === "demo") {
      headers["X-Glow-Console"] = "demo";
    }
    return headers;
  }

  function setHelpOpen(open) {
    const panel = $("glowHelpPanel");
    const fab = $("glowHelpOpen");
    const sideBtn = $("skyHelpBtn");
    if (!panel) return;
    panel.hidden = !open;
    if (fab) fab.setAttribute("aria-expanded", open ? "true" : "false");
    if (sideBtn) sideBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      showHelpView("home");
      const email = replyEmail();
      ["glowHelpEmail", "glowHelpFeatureEmail"].forEach((id) => {
        const el = $(id);
        if (el && !el.value && email && email.includes("@")) el.value = email;
      });
    }
  }

  function showHelpView(which) {
    const views = {
      home: $("glowHelpHome"),
      guides: $("glowHelpFaq"),
      contact: $("glowHelpContact"),
      feature: $("glowHelpFeature"),
    };
    Object.entries(views).forEach(([key, el]) => {
      if (el) el.hidden = key !== which;
    });
    const back = $("glowHelpBack");
    if (back) back.hidden = which === "home";
    const title = $("glowHelpTitle");
    if (title) {
      title.textContent =
        which === "guides"
          ? "Guides"
          : which === "contact"
            ? "Contact support"
            : which === "feature"
              ? "Request a feature"
              : "Help & support";
    }
  }

  async function sendHelpForm(form, statusId, sendId, topic, emailId, messageId, okText) {
    const status = $(statusId);
    const send = $(sendId);
    const email = $(emailId)?.value || "";
    const message = $(messageId)?.value || "";
    if (status) status.textContent = "Sending…";
    if (send) send.disabled = true;
    try {
      const res = await fetch("/api/partner/support", {
        method: "POST",
        credentials: "same-origin",
        headers: await authHeaders(),
        body: JSON.stringify({ topic, email, message, page: pageTitle() }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || "Could not send.");
      if (status) status.textContent = out.ok ? okText : out.error || "Could not send.";
      if (out.ok && $(messageId)) $(messageId).value = "";
    } catch (err) {
      const msg = String(err.message || err);
      if (status) {
        status.innerHTML = /support@getglowop\.com|mailto/i.test(msg)
          ? `${msg} <a href="mailto:support@getglowop.com">Open email</a>`
          : msg;
      }
    } finally {
      if (send) send.disabled = false;
    }
    form?.querySelector("button[type=submit]")?.blur();
  }

  function openFeatureRequest() {
    setHelpOpen(true);
    showHelpView("feature");
  }

  function eyeMarkup() {
    return '<span class="ghe-sclera"><span class="ghe-iris"><span class="ghe-pupil"></span></span></span>';
  }

  function startHelpEyes() {
    const irisEls = Array.from(document.querySelectorAll(".glow-help .ghe-iris"));
    if (!irisEls.length) return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const eyes = irisEls
      .map((iris) => ({
        iris,
        sclera: iris.parentElement,
        host: iris.closest(".glow-help-eye-fab, .glow-help-head-eye"),
        tx: 0,
        ty: 0,
        cx: 0,
        cy: 0,
      }))
      .filter((eye) => eye.sclera && eye.host);
    if (!eyes.length) return;
    function aim(ev) {
      for (const eye of eyes) {
        const r = eye.sclera.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const max = Math.max(2, (r.width - eye.iris.offsetWidth) / 2 - 1);
        const dx = ev.clientX - (r.left + r.width / 2);
        const dy = ev.clientY - (r.top + r.height / 2);
        const angle = Math.atan2(dy, dx);
        const dist = Math.min(max, Math.hypot(dx, dy) / 32);
        eye.tx = Math.cos(angle) * dist;
        eye.ty = Math.sin(angle) * dist;
        if (reduce) {
          eye.iris.style.transform =
            "translate3d(" + eye.tx.toFixed(2) + "px," + eye.ty.toFixed(2) + "px,0)";
        }
      }
    }
    window.addEventListener("mousemove", aim, { passive: true });
    // Reduced motion: follow the pointer directly on move, without a
    // continuous animation loop or blinking.
    if (reduce) return;
    let rafId = 0;
    function tick() {
      for (const eye of eyes) {
        eye.cx += (eye.tx - eye.cx) * 0.16;
        eye.cy += (eye.ty - eye.cy) * 0.16;
        eye.iris.style.transform =
          "translate3d(" + eye.cx.toFixed(2) + "px," + eye.cy.toFixed(2) + "px,0)";
      }
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    });
    function scheduleBlink() {
      setTimeout(() => {
        for (const eye of eyes) {
          eye.host.classList.add("is-blinking");
          setTimeout(() => eye.host.classList.remove("is-blinking"), 140);
        }
        scheduleBlink();
      }, 4000 + Math.random() * 3200);
    }
    scheduleBlink();
  }

  function enhanceHelpEyes() {
    const fab = $("glowHelpOpen");
    if (fab && !fab.querySelector(".ghe-sclera")) {
      fab.classList.add("glow-help-eye-fab");
      fab.insertAdjacentHTML("afterbegin", eyeMarkup());
    }
    const headLeft = document.querySelector("#glowHelpPanel .glow-help-head-left");
    if (headLeft && !headLeft.querySelector(".glow-help-head-eye")) {
      const badge = document.createElement("span");
      badge.className = "glow-help-head-eye";
      badge.setAttribute("aria-hidden", "true");
      badge.innerHTML = eyeMarkup();
      const titleBox = headLeft.querySelector("div");
      if (titleBox) headLeft.insertBefore(badge, titleBox);
      else headLeft.appendChild(badge);
    }
    startHelpEyes();
  }

  function boot() {
    if (!$("glowHelpPanel")) return;
    enhanceHelpEyes();
    $("skyHelpBtn")?.addEventListener("click", () => {
      const panel = $("glowHelpPanel");
      setHelpOpen(!!(panel && panel.hidden));
    });
    $("skyFeatureRequestLink")?.addEventListener("click", (e) => {
      e.preventDefault();
      openFeatureRequest();
    });
    document.querySelectorAll(".js-feature-request").forEach((btn) => {
      btn.addEventListener("click", () => openFeatureRequest());
    });
    const params = new URLSearchParams(location.search);
    if (params.get("help") === "feature" || location.hash === "#feature-request") {
      openFeatureRequest();
    }
    $("glowHelpOpen")?.addEventListener("click", () => {
      const panel = $("glowHelpPanel");
      setHelpOpen(!!(panel && panel.hidden));
    });
    $("glowHelpClose")?.addEventListener("click", () => setHelpOpen(false));
    $("glowHelpBack")?.addEventListener("click", () => showHelpView("home"));
    document.querySelectorAll("[data-help-go]").forEach((btn) => {
      btn.addEventListener("click", () => showHelpView(btn.getAttribute("data-help-go") || "home"));
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && $("glowHelpPanel") && !$("glowHelpPanel").hidden) setHelpOpen(false);
    });
    $("glowHelpForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      sendHelpForm(e.target, "glowHelpStatus", "glowHelpSend", $("glowHelpTopic")?.value || "support", "glowHelpEmail", "glowHelpMessage", "Sent. We’ll reply by email.");
    });
    $("glowHelpFeatureForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      sendHelpForm(e.target, "glowHelpFeatureStatus", "glowHelpFeatureSend", "feature", "glowHelpFeatureEmail", "glowHelpFeatureMessage", "Feature request sent to support.");
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
