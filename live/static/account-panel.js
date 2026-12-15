/* GLOW Ops Account dialog: profile, avatars, security with email MFA, active devices. */
(function () {
  const $ = (id) => document.getElementById(id);
  const STORAGE_AVATAR = "glowops.account.avatar";

  const PRESETS = [
    { id: "lime", type: "initials", c1: "#e3ff99", c2: "#9bd32a", fg: "#0d130b" },
    { id: "forest", type: "initials", c1: "#2fa564", c2: "#0f4a2a", fg: "#ffffff" },
    { id: "teal", type: "initials", c1: "#2bb5aa", c2: "#0c5a63", fg: "#ffffff" },
    { id: "violet", type: "initials", c1: "#8073f0", c2: "#40358f", fg: "#ffffff" },
    { id: "amber", type: "initials", c1: "#ffd479", c2: "#d68a08", fg: "#1c1f26" },
    { id: "rose", type: "initials", c1: "#ff9ea8", c2: "#c03a52", fg: "#ffffff" },
    { id: "eye", type: "eye", c1: "#232b1f", c2: "#0a0f08", fg: "#bff747" },
    { id: "orbit", type: "orbit", c1: "#252f42", c2: "#0e1522", fg: "#bff747" },
  ];

  const state = {
    ready: false,
    tab: "profile",
    me: null,
    billing: null,
    portfolio: null,
    summary: null,
    sessions: null,
    sessionsLoaded: false,
    avatarPreview: "",
    avatarBusy: false,
    maskedEmail: "",
    cooldown: 0,
    cooldownTimer: null,
    dataLoaded: false,
  };

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function clerk() {
    return window.__glowClerk || null;
  }

  function clerkUser() {
    const c = clerk();
    return c && c.user ? c.user : null;
  }

  function primaryEmail() {
    const u = clerkUser();
    return (
      (u && u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) ||
      (u && u.emailAddresses && u.emailAddresses[0] && u.emailAddresses[0].emailAddress) ||
      (state.me && state.me.partner && state.me.partner.email) ||
      ""
    );
  }

  function maskEmail(email) {
    const raw = String(email || "").trim();
    const at = raw.indexOf("@");
    if (at <= 0) return raw;
    const local = raw.slice(0, at);
    const domain = raw.slice(at + 1);
    const shown = local.length <= 2 ? local[0] + "•••" : local[0] + "•••" + local[local.length - 1];
    return shown + "@" + domain;
  }

  function partnerCode(id) {
    return String(id || "")
      .trim()
      .replace(/^#/, "")
      .replace(/^clerk_user_/i, "")
      .replace(/^clerk_/i, "")
      .toUpperCase();
  }

  function fmtDate(value) {
    if (!value) return "—";
    const d = new Date(value);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  }

  function fmtWhen(value) {
    if (!value) return "—";
    const d = new Date(value);
    if (isNaN(d.getTime())) return "—";
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    const isYest = d.toDateString() === yest.toDateString();
    const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    if (sameDay) return "Today at " + time;
    if (isYest) return "Yesterday at " + time;
    return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) + " · " + time;
  }

  function relTime(value) {
    if (!value) return "just now";
    const then = new Date(value).getTime();
    if (!then || isNaN(then)) return "just now";
    const mins = Math.max(0, Math.floor((Date.now() - then) / 60000));
    if (mins < 1) return "just now";
    if (mins < 60) return mins + "m ago";
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + "h ago";
    const days = Math.floor(hrs / 24);
    if (days < 14) return days + "d ago";
    return fmtDate(value);
  }

  function initials() {
    const u = clerkUser();
    const firstEl = $("gaFirstName");
    const lastEl = $("gaLastName");
    let first = (firstEl && firstEl.value.trim()) || (u && u.firstName) || "";
    let last = (lastEl && lastEl.value.trim()) || (u && u.lastName) || "";
    if (!first && !last) {
      const name = (state.me && state.me.partner && state.me.partner.name) || "";
      const email = primaryEmail();
      const source = name || email;
      const parts = source.split(/[\s@._-]+/).filter(Boolean);
      first = parts[0] || "";
      last = parts[1] || "";
    }
    const out = ((first[0] || "") + (last[0] || "")).toUpperCase();
    if (out) return out.slice(0, 2);
    const email = primaryEmail();
    return (email[0] || "G").toUpperCase();
  }

  function drawAvatar(ctx, size, preset, text) {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, preset.c1);
    grad.addColorStop(1, preset.c2);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    if (preset.type === "eye") {
      const cx = size / 2;
      const cy = size / 2;
      const glow = ctx.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.5);
      glow.addColorStop(0, "rgba(191,247,71,0.34)");
      glow.addColorStop(1, "rgba(191,247,71,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      const iris = ctx.createRadialGradient(cx - size * 0.06, cy - size * 0.07, size * 0.03, cx, cy, size * 0.25);
      iris.addColorStop(0, "#e8ff9a");
      iris.addColorStop(0.5, "#9ad428");
      iris.addColorStop(1, "#4e7a0c");
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.25, 0, Math.PI * 2);
      ctx.fillStyle = iris;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.12, 0, Math.PI * 2);
      ctx.fillStyle = "#071820";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx - size * 0.06, cy - size * 0.06, size * 0.04, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      return;
    }

    if (preset.type === "orbit") {
      const cx = size / 2;
      const cy = size / 2;
      ctx.strokeStyle = "rgba(191,247,71,0.85)";
      ctx.lineWidth = size * 0.055;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.27, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = preset.fg;
      ctx.beginPath();
      ctx.arc(cx + size * 0.27, cy, size * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(cx - size * 0.27, cy, size * 0.045, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.07, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fill();
      return;
    }

    ctx.fillStyle = preset.fg;
    ctx.font = "700 " + Math.round(size * 0.4) + "px Archivo, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, size / 2, size / 2 + size * 0.02);
  }

  function presetDataUrl(id, size) {
    const preset = PRESETS.find((p) => p.id === id) || PRESETS[0];
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    drawAvatar(ctx, size, preset, initials());
    return canvas.toDataURL("image/png");
  }

  function presetFile(id) {
    const preset = PRESETS.find((p) => p.id === id) || PRESETS[0];
    const dataUrl = presetDataUrl(preset.id, 256);
    const base64 = dataUrl.split(",")[1] || "";
    try {
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return Promise.resolve(
        new File([bytes], "glowops-avatar-" + preset.id + ".png", { type: "image/png" })
      );
    } catch (err) {
      return Promise.reject(new Error("Could not build the avatar image."));
    }
  }

  async function authHeaders(hasJson) {
    const headers = { Accept: "application/json" };
    if (hasJson) headers["Content-Type"] = "application/json";
    try {
      const token = await window.__glowClerk?.session?.getToken?.();
      if (token) headers.Authorization = "Bearer " + token;
    } catch (_) {}
    const params = new URLSearchParams(location.search);
    if ((location.pathname || "").replace(/\/+$/, "") === "/demo" || params.get("console") === "demo") {
      headers["X-Glow-Console"] = "demo";
    } else if (params.get("console") === "admin") {
      headers["X-Glow-Console"] = "admin";
    }
    return headers;
  }

  async function apiRequest(method, path, body) {
    const hasBody = body !== undefined;
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: await authHeaders(hasBody),
      body: hasBody ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || res.statusText || "Request failed");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function setStatus(el, text, kind) {
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("is-ok", kind === "ok");
    el.classList.toggle("is-err", kind === "err");
  }

  function panelHtml() {
    return (
      '<div class="ga-shell">' +
      '<aside class="ga-side">' +
      '<div class="ga-side-head">' +
      '<h2 id="gaTitle">Account</h2>' +
      "<p>Manage your account info.</p>" +
      "</div>" +
      '<nav class="ga-tabs" role="tablist" aria-label="Account sections">' +
      '<button type="button" class="ga-tab" role="tab" data-ga-tab="profile" aria-selected="true">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>' +
      "<span>Profile</span></button>" +
      '<button type="button" class="ga-tab" role="tab" data-ga-tab="security" aria-selected="false">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>' +
      "<span>Security</span></button>" +
      "</nav>" +
      '<div class="ga-side-foot">' +
      '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>' +
      "<span>Secured by <strong>Clerk</strong></span>" +
      "</div>" +
      "</aside>" +
      '<section class="ga-main">' +
      '<header class="ga-top">' +
      '<h3 id="gaTabTitle">Profile</h3>' +
      '<button type="button" class="ga-close" id="gaClose" aria-label="Close account">×</button>' +
      "</header>" +
      '<div class="ga-body">' +
      // ---------------- Profile ----------------
      '<div class="ga-pane" data-ga-pane="profile">' +
      '<p class="ga-notice" id="gaProfileNotice" hidden></p>' +
      '<section class="ga-card ga-identity">' +
      '<div class="ga-avatar-row">' +
      '<div class="ga-avatar" id="gaAvatar"><img id="gaAvatarImg" alt="Profile photo" hidden /><span id="gaAvatarFallback">GL</span></div>' +
      '<div class="ga-avatar-side">' +
      '<div class="ga-avatar-buttons">' +
      '<button type="button" class="btn lime ga-btn-sm" id="gaAvatarUploadBtn">Upload photo</button>' +
      '<button type="button" class="btn ghost ga-btn-sm" id="gaAvatarChooseBtn">Choose avatar</button>' +
      '<button type="button" class="btn ghost ga-btn-sm" id="gaAvatarRemoveBtn">Remove</button>' +
      "</div>" +
      '<p class="ga-hint">PNG, JPG, or WEBP up to 5 MB. Your photo syncs to the top bar avatar.</p>' +
      '<p class="ga-status" id="gaAvatarStatus" role="status"></p>' +
      "</div>" +
      "</div>" +
      '<input type="file" id="gaAvatarFile" accept="image/png,image/jpeg,image/webp,image/gif" hidden />' +
      '<div class="ga-presets" id="gaAvatarPresets" hidden>' +
      '<p class="ga-subhead">Choose an avatar</p>' +
      '<div class="ga-preset-grid" id="gaPresetGrid"></div>' +
      "</div>" +
      "</section>" +
      '<section class="ga-card">' +
      '<div class="ga-card-head"><h4>Profile details</h4><p>Your name and sign-in email.</p></div>' +
      '<div class="ga-form-grid">' +
      '<label class="ga-field"><span>First name</span><input id="gaFirstName" type="text" maxlength="60" autocomplete="given-name" placeholder="First name" /></label>' +
      '<label class="ga-field"><span>Last name</span><input id="gaLastName" type="text" maxlength="60" autocomplete="family-name" placeholder="Last name" /></label>' +
      '<label class="ga-field ga-field-wide"><span>Email address</span><input id="gaEmail" type="email" readonly tabindex="-1" /></label>' +
      "</div>" +
      '<div class="ga-form-foot"><button type="button" class="btn lime" id="gaProfileSave">Save profile</button><span class="ga-status" id="gaProfileStatus" role="status"></span></div>' +
      "</section>" +
      '<section class="ga-card">' +
      '<div class="ga-card-head"><h4>Account details</h4><p>Account, workspace, and plan information.</p></div>' +
      '<div id="gaFacts" class="ga-facts"></div>' +
      "</section>" +
      "</div>" +
      // ---------------- Security ----------------
      '<div class="ga-pane" data-ga-pane="security" hidden>' +
      '<section class="ga-card">' +
      '<div class="ga-card-head"><h4>Update password</h4><p>Changing your password requires a verification code sent to your email.</p></div>' +
      '<div class="ga-mfa-banner">' +
      '<span class="ga-mfa-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg></span>' +
      '<div><strong>Email verification required (MFA)</strong><span>We’ll email a 6-digit code to <b id="gaMfaEmail">your email</b> before the password can be changed.</span></div>' +
      "</div>" +
      '<form id="gaPasswordForm" class="ga-form" autocomplete="off">' +
      '<label class="ga-field" id="gaCurrentField"><span>Current password</span>' +
      '<div class="ga-input-wrap"><input id="gaCurrentPassword" type="password" autocomplete="current-password" placeholder="Enter current password" /><button type="button" class="ga-eye" data-ga-toggle="gaCurrentPassword" aria-label="Show password">Show</button></div>' +
      "</label>" +
      '<div class="ga-form-grid">' +
      '<label class="ga-field"><span>New password</span>' +
      '<div class="ga-input-wrap"><input id="gaNewPassword" type="password" autocomplete="new-password" placeholder="At least 8 characters" /><button type="button" class="ga-eye" data-ga-toggle="gaNewPassword" aria-label="Show password">Show</button></div>' +
      '<small>Use at least 8 characters.</small></label>' +
      '<label class="ga-field"><span>Confirm password</span>' +
      '<div class="ga-input-wrap"><input id="gaConfirmPassword" type="password" autocomplete="new-password" placeholder="Repeat new password" /><button type="button" class="ga-eye" data-ga-toggle="gaConfirmPassword" aria-label="Show password">Show</button></div>' +
      '<small>Must match the new password.</small></label>' +
      "</div>" +
      '<label class="ga-check" for="gaSignOutOthers">' +
      '<input type="checkbox" id="gaSignOutOthers" />' +
      '<span class="ga-check-copy"><strong>Sign out of all other devices</strong><em>Recommended if someone else might have your old password. Your current device stays signed in.</em></span>' +
      "</label>" +
      '<div class="ga-code-row">' +
      '<label class="ga-field ga-code-field"><span>Email verification code</span><input id="gaMfaCode" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code" /></label>' +
      '<button type="button" class="btn ghost ga-send-code" id="gaSendCode">Send email code</button>' +
      "</div>" +
      '<p class="ga-status" id="gaPasswordStatus" role="status"></p>' +
      '<div class="ga-form-foot"><button type="submit" class="btn lime" id="gaPasswordSubmit" disabled>Update password</button><span class="ga-hint">Email MFA is required for every password change.</span></div>' +
      "</form>" +
      "</section>" +
      '<section class="ga-card">' +
      '<div class="ga-card-head"><h4>Active devices</h4><p>Devices where this account is signed in.</p></div>' +
      '<div class="ga-sessions" id="gaSessions"><p class="ga-empty">Loading devices…</p></div>' +
      '<p class="ga-status" id="gaSessionsStatus" role="status"></p>' +
      "</section>" +
      '<section class="ga-card ga-danger">' +
      '<div class="ga-card-head"><h4>Delete account</h4><p>Permanently remove your account and sign out everywhere.</p></div>' +
      '<button type="button" class="btn ga-danger-btn" id="gaDeleteAccount">Delete account</button>' +
      '<p class="ga-status" id="gaDeleteStatus" role="status"></p>' +
      "</section>" +
      "</div>" +
      "</div>" +
      "</section>" +
      "</div>"
    );
  }

  function ensureDialog() {
    const existing = $("glowAccountDialog");
    if (state.ready && existing) return existing;
    const dlg = document.createElement("dialog");
    dlg.id = "glowAccountDialog";
    dlg.className = "ga-dialog";
    dlg.setAttribute("aria-labelledby", "gaTitle");
    dlg.innerHTML = panelHtml();
    document.body.appendChild(dlg);
    state.ready = true;
    bind(dlg);
    return dlg;
  }

  function bind(dlg) {
    $("gaClose")?.addEventListener("click", close);
    dlg.addEventListener("click", (ev) => {
      if (ev.target === dlg) close();
    });
    dlg.addEventListener("close", () => {
      state.avatarPreview = "";
      renderAvatar();
    });

    dlg.querySelectorAll("[data-ga-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setTab(btn.getAttribute("data-ga-tab") || "profile"));
    });

    const fileInput = $("gaAvatarFile");
    $("gaAvatarUploadBtn")?.addEventListener("click", () => {
      if (!requireClerk("Your profile photo")) return;
      fileInput?.click();
    });
    fileInput?.addEventListener("change", () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = "";
      if (file) uploadAvatarFile(file);
    });
    $("gaAvatarChooseBtn")?.addEventListener("click", () => {
      if (!requireClerk("Avatars")) return;
      const box = $("gaAvatarPresets");
      if (!box) return;
      box.hidden = !box.hidden;
      if (!box.hidden) renderPresets();
    });
    $("gaAvatarRemoveBtn")?.addEventListener("click", removeAvatar);
    $("gaPresetGrid")?.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-ga-preset]");
      if (!btn) return;
      applyPresetAvatar(btn.getAttribute("data-ga-preset"));
    });
    $("gaProfileSave")?.addEventListener("click", saveProfile);
    ["gaFirstName", "gaLastName"].forEach((id) => {
      $(id)?.addEventListener("input", () => renderAvatar());
    });

    ["gaCurrentPassword", "gaNewPassword", "gaConfirmPassword"].forEach((id) => {
      const input = $(id);
      const toggle = dlg.querySelector('[data-ga-toggle="' + id + '"]');
      toggle?.addEventListener("click", () => {
        if (!input) return;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        toggle.textContent = show ? "Hide" : "Show";
        toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
      });
    });

    $("gaSendCode")?.addEventListener("click", sendPasswordCode);
    $("gaMfaCode")?.addEventListener("input", () => {
      const el = $("gaMfaCode");
      if (el) el.value = el.value.replace(/\D+/g, "").slice(0, 6);
      updatePasswordGate();
    });
    $("gaPasswordForm")?.addEventListener("submit", submitPasswordChange);

    $("gaSessions")?.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-ga-revoke]");
      if (!btn) return;
      revokeSession(btn);
    });
    $("gaDeleteAccount")?.addEventListener("click", deleteAccount);

    $("gaFacts")?.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-ga-copy]");
      if (!btn) return;
      const text = btn.getAttribute("data-ga-copy") || "";
      try {
        await navigator.clipboard.writeText(text);
        const old = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = old;
        }, 1400);
      } catch (_) {}
    });
  }

  function requireClerk(what) {
    if (clerkUser()) return true;
    const st = $("gaAvatarStatus");
    setStatus(
      st,
      (what || "This") + " needs a Clerk sign-in. The lab password login cannot change Clerk profile data.",
      "err"
    );
    return false;
  }

  function setTab(tab) {
    const name = tab === "security" ? "security" : "profile";
    state.tab = name;
    const dialog = $("glowAccountDialog");
    if (dialog) {
      dialog.querySelectorAll("[data-ga-tab]").forEach((btn) => {
        const on = btn.getAttribute("data-ga-tab") === name;
        btn.setAttribute("aria-selected", on ? "true" : "false");
      });
      dialog.querySelectorAll("[data-ga-pane]").forEach((pane) => {
        pane.hidden = pane.getAttribute("data-ga-pane") !== name;
      });
    }
    const title = $("gaTabTitle");
    if (title) title.textContent = name === "security" ? "Security" : "Profile";
    if (name === "security") loadSessions();
  }

  function renderAvatar() {
    const img = $("gaAvatarImg");
    const fallback = $("gaAvatarFallback");
    if (!img || !fallback) return;
    const user = clerkUser();
    const initial = initials();
    fallback.textContent = initial || "GL";
    let src = state.avatarPreview || "";
    if (!src && user) {
      if (user.hasImage && user.imageUrl) src = user.imageUrl;
    } else if (!src && !user) {
      try {
        src = localStorage.getItem(STORAGE_AVATAR) || "";
      } catch (_) {}
    }
    if (src) {
      img.onload = () => {
        img.hidden = false;
        fallback.hidden = true;
      };
      img.onerror = () => {
        img.hidden = true;
        fallback.hidden = false;
      };
      img.src = src;
    } else {
      img.hidden = true;
      img.removeAttribute("src");
      fallback.hidden = false;
    }
  }

  function renderPresets() {
    const grid = $("gaPresetGrid");
    if (!grid) return;
    grid.innerHTML = PRESETS.map(
      (p) =>
        '<button type="button" class="ga-preset" data-ga-preset="' +
        esc(p.id) +
        '" aria-label="Avatar ' +
        esc(p.id) +
        '" title="' +
        esc(p.id.charAt(0).toUpperCase() + p.id.slice(1)) +
        ' avatar"><img alt="" src="' +
        presetDataUrl(p.id, 88) +
        '" width="56" height="56" /></button>'
    ).join("");
  }

  async function uploadAvatarFile(file) {
    if (!requireClerk("Your profile photo")) {
      renderAvatar();
      return;
    }
    const status = $("gaAvatarStatus");
    if (!file.type || !/^image\//.test(file.type)) {
      setStatus(status, "Choose an image file (PNG, JPG, or WEBP).", "err");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStatus(status, "That image is over 5 MB. Choose a smaller photo.", "err");
      return;
    }
    const user = clerkUser();
    if (!user || typeof user.setProfileImage !== "function") {
      setStatus(status, "Profile photo upload is not available with this Clerk version.", "err");
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    state.avatarPreview = objectUrl;
    renderAvatar();
    setStatus(status, "Uploading photo…", "");
    try {
      await user.setProfileImage({ file });
      await refreshClerkUser(user);
      state.avatarPreview = "";
      renderAvatar();
      try {
        window.GlowClerkPartner?.remountUserButtons?.();
      } catch (_) {}
      setStatus(status, "Profile photo updated.", "ok");
    } catch (err) {
      state.avatarPreview = "";
      renderAvatar();
      setStatus(status, String(err?.message || err || "Could not update your photo."), "err");
    } finally {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch (_) {}
    }
  }

  async function applyPresetAvatar(id) {
    if (!requireClerk("Avatars")) return;
    const user = clerkUser();
    if (!user || typeof user.setProfileImage !== "function") {
      setStatus($("gaAvatarStatus"), "Avatars are not available with this Clerk version.", "err");
      return;
    }
    const status = $("gaAvatarStatus");
    setStatus(status, "Saving avatar…", "");
    try {
      const file = await presetFile(id);
      const preview = presetDataUrl(id, 160);
      state.avatarPreview = preview;
      renderAvatar();
      await user.setProfileImage({ file });
      await refreshClerkUser(user);
      state.avatarPreview = "";
      renderAvatar();
      try {
        window.GlowClerkPartner?.remountUserButtons?.();
      } catch (_) {}
      setStatus(status, "Avatar updated.", "ok");
    } catch (err) {
      state.avatarPreview = "";
      renderAvatar();
      setStatus(status, String(err?.message || err || "Could not save the avatar."), "err");
    }
  }

  async function removeAvatar() {
    if (!requireClerk("Removing your photo")) return;
    const user = clerkUser();
    if (!user || typeof user.setProfileImage !== "function") return;
    const status = $("gaAvatarStatus");
    setStatus(status, "Removing photo…", "");
    try {
      await user.setProfileImage({ file: null });
      await refreshClerkUser(user);
      state.avatarPreview = "";
      renderAvatar();
      try {
        window.GlowClerkPartner?.remountUserButtons?.();
      } catch (_) {}
      setStatus(status, "Profile photo removed.", "ok");
    } catch (err) {
      setStatus(status, String(err?.message || err || "Could not remove the photo."), "err");
    }
  }

  async function refreshClerkUser(user) {
    try {
      if (user && typeof user.reload === "function") await user.reload();
    } catch (_) {}
  }

  async function saveProfile() {
    const status = $("gaProfileStatus");
    const user = clerkUser();
    if (!user) {
      setStatus(status, "Sign in with Clerk to edit your profile.", "err");
      return;
    }
    if (typeof user.update !== "function") {
      setStatus(status, "Profile editing is not available with this Clerk version.", "err");
      return;
    }
    const btn = $("gaProfileSave");
    const first = ($("gaFirstName")?.value || "").trim();
    const last = ($("gaLastName")?.value || "").trim();
    if (btn) btn.disabled = true;
    setStatus(status, "Saving…", "");
    try {
      await user.update({ firstName: first, lastName: last });
      await refreshClerkUser(user);
      renderIdentity();
      try {
        window.GlowClerkPartner?.remountUserButtons?.();
      } catch (_) {}
      setStatus(status, "Profile saved.", "ok");
    } catch (err) {
      setStatus(status, String(err?.message || err || "Could not save your profile."), "err");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function renderNotice() {
    const note = $("gaProfileNotice");
    if (!note) return;
    const noClerk = !clerkUser();
    note.hidden = !noClerk;
    if (noClerk) {
      note.textContent =
        "You’re signed in on this host without Clerk. Account details are shown read-only; photo, name, and password changes need a Clerk sign-in.";
    }
  }

  function renderIdentity() {
    const user = clerkUser();
    const partner = (state.me && state.me.partner) || {};
    const firstEl = $("gaFirstName");
    const lastEl = $("gaLastName");
    const emailEl = $("gaEmail");
    let first = (user && user.firstName) || "";
    let last = (user && user.lastName) || "";
    if (!first && !last && partner.name) {
      const parts = String(partner.name).trim().split(/\s+/);
      first = parts[0] || "";
      last = parts.slice(1).join(" ");
    }
    if (firstEl && document.activeElement !== firstEl) firstEl.value = first;
    if (lastEl && document.activeElement !== lastEl) lastEl.value = last;
    if (emailEl) emailEl.value = primaryEmail() || partner.email || "";
    [firstEl, lastEl].forEach((el) => {
      if (!el) return;
      el.readOnly = !user;
    });
    const saveBtn = $("gaProfileSave");
    if (saveBtn) saveBtn.disabled = !user;
    const uploadBtn = $("gaAvatarUploadBtn");
    const chooseBtn = $("gaAvatarChooseBtn");
    const removeBtn = $("gaAvatarRemoveBtn");
    [uploadBtn, chooseBtn, removeBtn].forEach((b) => {
      if (b) b.disabled = !user;
    });
    renderNotice();
    renderAvatar();
    renderMfaEmail();
  }

  function renderMfaEmail() {
    const el = $("gaMfaEmail");
    if (!el) return;
    const email = primaryEmail() || (state.me && state.me.partner && state.me.partner.email) || "";
    el.textContent = state.maskedEmail || maskEmail(email) || "your email";
  }

  function planLabel(bill, me) {
    if (!bill) return me && me.access && me.access.ok ? "Active" : "No active plan";
    if (bill.license === "free") return "Free use";
    const status = String(bill.status || "");
    if (status === "trialing") {
      const end = bill.trialEnd ? Number(bill.trialEnd) * 1000 : null;
      if (end && Number.isFinite(end)) {
        const days = Math.max(0, Math.ceil((end - Date.now()) / 86400000));
        return "Trial · " + days + " day" + (days === 1 ? "" : "s") + " left";
      }
      return "Trial";
    }
    if (status === "active") return "Paid · $50/mo platform";
    if (status === "past_due" || status === "unpaid") return "Payment failed";
    if (status === "canceled") return "Canceled";
    if (bill.linked === false) return "No subscription yet";
    if (bill.access && bill.access.ok) return "Active";
    return "No active plan";
  }

  function renderFacts() {
    const box = $("gaFacts");
    if (!box) return;
    const me = state.me || {};
    const partner = me.partner || {};
    const roles = Array.isArray(me.roles) ? me.roles : [];
    const user = clerkUser();
    let role = "Partner";
    if (me.operator) role = "Owner";
    else if (me.adminPortal) role = "Admin";
    else if (roles[0] && roles[0].role) {
      const r = String(roles[0].role);
      role = r.charAt(0).toUpperCase() + r.slice(1);
    }
    const code = partnerCode(partner.id);
    const bill = state.billing;
    const port = state.portfolio;
    const sum = state.summary;
    const businesses =
      port && port.businessCount != null
        ? port.businessCount
        : roles.length || (sum && sum.businessName ? 1 : null);
    const devices =
      port && port.deviceCount != null ? port.deviceCount : sum && sum.deviceCount != null ? sum.deviceCount : null;
    const path = (location.pathname || "").replace(/\/+$/, "") || "/";
    const consoleName =
      path === "/admin" ? "Admin portal" : path === "/demo" ? "Demo console" : path.startsWith("/app") ? "Customer account" : "Partner console";
    const created = user && user.createdAt ? fmtDate(user.createdAt) : "—";
    const lastSignIn =
      (user && user.lastSignInAt) || (clerk() && clerk().session && clerk().session.lastActiveAt) || null;
    const tz = (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || "—";
    const rows = [
      { label: "Role", value: role },
      { label: "Partner ID", value: code || "—", copy: code },
      { label: "Plan", value: planLabel(bill, me) },
      { label: "Workspace", value: consoleName },
      { label: "Businesses", value: businesses == null ? "—" : String(businesses) },
      { label: "Enrolled devices", value: devices == null ? "—" : String(devices) },
      { label: "Member since", value: created },
      { label: "Last sign-in", value: lastSignIn ? fmtWhen(lastSignIn) : "—" },
      { label: "Time zone", value: tz, wide: true },
    ];
    box.innerHTML = rows
      .map(
        (r) =>
          '<div class="ga-fact' +
          (r.wide ? " ga-fact-wide" : "") +
          '"><dt>' +
          esc(r.label) +
          "</dt><dd>" +
          (r.copy
            ? '<span class="ga-mono">' + esc(r.value) + '</span><button type="button" class="ga-copy" data-ga-copy="' + esc(r.copy) + '">Copy</button>'
            : esc(r.value)) +
          "</dd></div>"
      )
      .join("");
  }

  function renderPasswordMode() {
    const user = clerkUser();
    const field = $("gaCurrentField");
    const hasPassword = !user || user.passwordEnabled !== false;
    if (field) field.hidden = !hasPassword;
    const hint = $("gaPasswordSubmit")?.parentElement?.querySelector(".ga-hint");
    if (hint) {
      hint.textContent = hasPassword
        ? "Email MFA is required for every password change."
        : "No password is set yet. Add one with email verification.";
    }
  }

  function updatePasswordGate() {
    const btn = $("gaPasswordSubmit");
    const code = ($("gaMfaCode")?.value || "").trim();
    if (btn) btn.disabled = !/^\d{6}$/.test(code);
  }

  function startCooldown(seconds) {
    const btn = $("gaSendCode");
    if (!btn) return;
    if (state.cooldownTimer) clearInterval(state.cooldownTimer);
    state.cooldown = Math.max(1, Number(seconds) || 30);
    btn.disabled = true;
    btn.textContent = "Resend in " + state.cooldown + "s";
    state.cooldownTimer = setInterval(() => {
      state.cooldown -= 1;
      if (state.cooldown <= 0) {
        clearInterval(state.cooldownTimer);
        state.cooldownTimer = null;
        btn.disabled = false;
        btn.textContent = "Send email code";
      } else {
        btn.textContent = "Resend in " + state.cooldown + "s";
      }
    }, 1000);
  }

  async function sendPasswordCode() {
    const status = $("gaPasswordStatus");
    const btn = $("gaSendCode");
    if (!clerkUser()) {
      setStatus(status, "Sign in with Clerk to change your password.", "err");
      return;
    }
    if (state.cooldown > 0) return;
    if (btn) btn.disabled = true;
    setStatus(status, "Sending verification code…", "");
    try {
      const out = await apiRequest("POST", "/api/account/password/code", {});
      state.maskedEmail = out.email || maskEmail(primaryEmail());
      renderMfaEmail();
      const mins = Math.round(Number(out.expiresInSeconds || 600) / 60);
      setStatus(status, "Code sent to " + state.maskedEmail + ". It expires in " + mins + " minutes.", "ok");
      startCooldown(Number(out.resendAfterSeconds || 30));
      $("gaMfaCode")?.focus();
    } catch (err) {
      if (btn) btn.disabled = false;
      setStatus(status, String(err?.message || err || "Could not send the verification code."), "err");
    }
  }

  async function submitPasswordChange(ev) {
    ev.preventDefault();
    const status = $("gaPasswordStatus");
    const submit = $("gaPasswordSubmit");
    const currentPw = ($("gaCurrentPassword")?.value || "").trim();
    const newPw = $("gaNewPassword")?.value || "";
    const confirmPw = $("gaConfirmPassword")?.value || "";
    const code = ($("gaMfaCode")?.value || "").trim();
    const signOut = !!$("gaSignOutOthers")?.checked;
    const user = clerkUser();
    if (!user) {
      setStatus(status, "Sign in with Clerk to change your password.", "err");
      return;
    }
    if (newPw.length < 8) {
      setStatus(status, "New password must be at least 8 characters.", "err");
      return;
    }
    if (newPw !== confirmPw) {
      setStatus(status, "New password and confirmation do not match.", "err");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setStatus(status, "Enter the 6-digit verification code we emailed you.", "err");
      return;
    }
    if (user.passwordEnabled !== false && !currentPw) {
      setStatus(status, "Enter your current password.", "err");
      return;
    }
    if (submit) {
      submit.disabled = true;
      submit.textContent = "Updating…";
    }
    setStatus(status, "Verifying code and updating password…", "");
    try {
      const out = await apiRequest("POST", "/api/account/password/update", {
        currentPassword: currentPw,
        newPassword: newPw,
        confirmPassword: confirmPw,
        code,
        signOutOfOtherSessions: signOut,
      });
      setStatus(
        status,
        out.signedOutOthers
          ? "Password updated. Your other devices were signed out."
          : "Password updated.",
        "ok"
      );
      const form = $("gaPasswordForm");
      if (form) form.reset();
      ["gaCurrentPassword", "gaNewPassword", "gaConfirmPassword"].forEach((id) => {
        const el = $(id);
        if (el) el.type = "password";
      });
      document.querySelectorAll(".ga-eye").forEach((b) => {
        b.textContent = "Show";
        b.setAttribute("aria-label", "Show password");
      });
      updatePasswordGate();
      await loadSessions();
    } catch (err) {
      setStatus(status, String(err?.message || err || "Could not update your password."), "err");
    } finally {
      if (submit) submit.textContent = "Update password";
      updatePasswordGate();
    }
  }

  function browserIconSvg() {
    return '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>';
  }

  function renderSessions() {
    const box = $("gaSessions");
    if (!box) return;
    const list = state.sessions || [];
    const currentId = clerk() && clerk().session ? clerk().session.id : "";
    if (!list.length) {
      box.innerHTML = '<p class="ga-empty">No active devices found.</p>';
      return;
    }
    box.innerHTML = list
      .map((s) => {
        const act = s.latestActivity || {};
        const browser = [act.browserName || "Browser", act.browserVersion ? String(act.browserVersion).split(".")[0] : ""]
          .filter(Boolean)
          .join(" ");
        const locBits = [];
        if (act.ipAddress) locBits.push(act.ipAddress);
        const city = [act.city, act.country].filter(Boolean).join(", ");
        if (city) locBits.push("(" + city + ")");
        const loc = locBits.join(" ");
        const lastActive = s.lastActiveAt || act.createdAt || null;
        const isCurrent = currentId && s.id === currentId;
        return (
          '<div class="ga-session">' +
          '<span class="ga-session-icon" aria-hidden="true">' +
          browserIconSvg() +
          "</span>" +
          '<div class="ga-session-copy">' +
          '<div class="ga-session-title"><strong>' +
          esc(browser) +
          "</strong>" +
          (isCurrent ? '<span class="ga-chip-current">This device</span>' : "") +
          "</div>" +
          (loc ? '<span class="ga-session-meta">' + esc(loc) + "</span>" : "") +
          '<span class="ga-session-meta">' +
          esc(lastActive ? "Last active " + (sameDay(lastActive) ? "today at " + timeOnly(lastActive) : fmtWhen(lastActive)) : "Active session") +
          "</span>" +
          "</div>" +
          (isCurrent
            ? ""
            : '<button type="button" class="btn ghost ga-btn-sm ga-session-revoke" data-ga-revoke="' +
              esc(s.id) +
              '">Sign out</button>') +
          "</div>"
        );
      })
      .join("");
  }

  function sameDay(value) {
    const d = new Date(value);
    if (isNaN(d.getTime())) return false;
    return d.toDateString() === new Date().toDateString();
  }

  function timeOnly(value) {
    const d = new Date(value);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }

  async function loadSessions() {
    const box = $("gaSessions");
    if (!box) return;
    const user = clerkUser();
    const status = $("gaSessionsStatus");
    if (status) setStatus(status, "", "");
    if (!user || typeof user.getSessions !== "function") {
      state.sessions = [];
      box.innerHTML = '<p class="ga-empty">Active devices appear here when signed in with Clerk.</p>';
      return;
    }
    if (state.sessionsLoaded && state.sessions) {
      renderSessions();
      return;
    }
    box.innerHTML = '<p class="ga-empty">Loading devices…</p>';
    try {
      const list = (await user.getSessions()) || [];
      state.sessions = list
        .filter((s) => String(s.status || "active") !== "revoked" && String(s.status || "active") !== "ended")
        .sort((a, b) => new Date(b.lastActiveAt || 0).getTime() - new Date(a.lastActiveAt || 0).getTime());
      state.sessionsLoaded = true;
      renderSessions();
    } catch (err) {
      state.sessions = [];
      state.sessionsLoaded = false;
      box.innerHTML = '<p class="ga-empty">Could not load active devices right now.</p>';
    }
  }

  async function revokeSession(btn) {
    const id = btn.getAttribute("data-ga-revoke");
    const status = $("gaSessionsStatus");
    const session = (state.sessions || []).find((s) => s.id === id);
    if (!session || typeof session.revoke !== "function") {
      setStatus(status, "Could not find that device session.", "err");
      return;
    }
    btn.disabled = true;
    try {
      const out = await session.revoke();
      if (out && out.status && out.status !== "revoked") {
        btn.disabled = false;
        setStatus(status, "That device could not be signed out. Try again.", "err");
        return;
      }
      state.sessions = (state.sessions || []).filter((s) => s.id !== id);
      renderSessions();
      setStatus(status, "That device was signed out.", "ok");
    } catch (err) {
      btn.disabled = false;
      const msg = String(err?.message || err || "");
      if (/reverification|verification/i.test(msg)) {
        setStatus(
          status,
          "For your security, confirm your identity first. Updating your password with “Sign out of all other devices” signs out every other device.",
          "err"
        );
      } else {
        setStatus(status, msg || "Could not sign out that device.", "err");
      }
    }
  }

  async function deleteAccount() {
    const status = $("gaDeleteStatus");
    const user = clerkUser();
    if (!user || typeof user.delete !== "function") {
      setStatus(status, "Sign in with Clerk to delete your account.", "err");
      return;
    }
    const message = "Delete your GLOW Ops account? This permanently removes access and cannot be undone.";
    let ok = false;
    try {
      if (window.GlowNotify && typeof window.GlowNotify.confirm === "function") {
        ok = await window.GlowNotify.confirm(message);
      } else {
        ok = window.confirm(message);
      }
    } catch (_) {
      ok = false;
    }
    if (!ok) return;
    const btn = $("gaDeleteAccount");
    if (btn) btn.disabled = true;
    setStatus(status, "Deleting account…", "");
    try {
      await user.delete();
      try {
        await window.__glowClerk?.signOut?.({ redirectUrl: "/partner/sign-in" });
      } catch (_) {}
      location.href = "/partner/sign-in";
    } catch (err) {
      if (btn) btn.disabled = false;
      const msg = String(err?.message || err || "");
      setStatus(
        status,
        /reverification|verification/i.test(msg)
          ? "Deleting your account needs a recent identity check. Update your password or sign in again, then try again."
          : msg || "Could not delete your account.",
        "err"
      );
    }
  }

  async function loadAccountData(force) {
    if (state.dataLoaded && !force) return;
    state.dataLoaded = true;
    const jobs = [
      apiRequest("GET", "/api/partner/me").catch(() => null),
      apiRequest("GET", "/api/partner/billing").catch(() => null),
      apiRequest("GET", "/api/partner/portfolio").catch(() => null),
    ];
    const [me, bill, port] = await Promise.all(jobs);
    if (me) state.me = me;
    if (bill) state.billing = bill;
    if (port) state.portfolio = port;
    if (!port) {
      const t = (document.getElementById("tenant") && document.getElementById("tenant").value) || "";
      if (t) {
        try {
          state.summary = await apiRequest("GET", "/api/summary?tenant=" + encodeURIComponent(t));
        } catch (_) {}
      }
    }
    renderIdentity();
    renderFacts();
  }

  function refreshFromClerk() {
    if (!$("glowAccountDialog")) return;
    renderIdentity();
    renderPasswordMode();
    renderFacts();
    loadAccountData(true);
    if (state.sessionsLoaded) {
      state.sessionsLoaded = false;
      if (state.tab === "security") loadSessions();
    } else if (state.tab === "security") {
      loadSessions();
    }
  }

  function open(tab) {
    const dlg = ensureDialog();
    renderIdentity();
    renderFacts();
    renderPasswordMode();
    renderPresets();
    updatePasswordGate();
    setTab(tab || "profile");
    loadAccountData();
    if (!dlg.open) {
      try {
        dlg.showModal();
      } catch (_) {
        dlg.setAttribute("open", "");
      }
    }
    setTimeout(() => {
      const focusEl = state.tab === "security" ? $("gaCurrentPassword") : $("gaFirstName");
      if (focusEl && !focusEl.readOnly && !focusEl.disabled) {
        try {
          focusEl.focus({ preventScroll: true });
        } catch (_) {}
      }
    }, 60);
  }

  function close() {
    const dlg = $("glowAccountDialog");
    if (!dlg) return;
    if (dlg.open) dlg.close();
    else dlg.removeAttribute("open");
  }

  function boot() {
    renderIdentity();
    window.addEventListener("glowops:clerk", refreshFromClerk);

    document.querySelectorAll("#manageAccount").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        if (window.GlowAccount && typeof window.GlowAccount.open === "function") {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          window.GlowAccount.open();
        }
      });
    });

    const params = new URLSearchParams(location.search);
    const accountParam = params.get("account");
    if (accountParam) {
      const tab = accountParam === "security" ? "security" : "profile";
      params.delete("account");
      const next = location.pathname + (params.toString() ? "?" + params.toString() : "") + location.hash;
      try {
        history.replaceState(history.state, "", next);
      } catch (_) {}
      open(tab);
    }
  }

  window.GlowAccount = { open, close };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
