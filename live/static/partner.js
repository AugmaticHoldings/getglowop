(() => {
  const pathName = (location.pathname || "/").replace(/\/+$/, "") || "/";
  const bootParams = new URLSearchParams(location.search);
  if (pathName === "/partner") {
    const named = bootParams.get("console");
    const adminView = ["admin", "freeuse", "owner", "ownerbill", "ownerprice"].includes(bootParams.get("view") || "");
    if (named === "admin" || named === "demo" || adminView) {
      const dest = named === "demo" && !adminView ? "demo" : "admin";
      bootParams.delete("console");
      const q = bootParams.toString();
      location.replace(`/${dest}/${q ? `?${q}` : ""}`);
      return;
    }
  }

  const $ = (id) => document.getElementById(id);
  const loginView = $("loginView");
  const paywallView = $("paywallView");
  const unauthView = $("unauthView");
  const dashView = $("dashView");

  function portalKind() {
    const path = (location.pathname || "/").replace(/\/+$/, "") || "/";
    if (path === "/admin") return "admin";
    if (path === "/demo") return "demo";
    return "account";
  }

  function portalLabel() {
    const kind = portalKind();
    if (kind === "admin") return "Admin";
    if (kind === "demo") return "Demo";
    return "Partner console";
  }

  function paintPortalChrome() {
    const label = portalLabel();
    const gate = $("dashGateLabel");
    if (gate) gate.textContent = label;
    if (portalKind() !== "account") {
      try { document.title = `${label} · GLOW Ops`; } catch (_) {}
    }
  }
  paintPortalChrome();
  let businessesCache = [];
  let businessesLoaded = false;
  let businessesError = "";
  let meAccess = { ok: false, reason: "unpaid" };

  const DEFAULT_DASH_URL = "https://getglowop.com";
  let dashboardUrl = DEFAULT_DASH_URL;

  function mcpBase() {
    return `${window.location.origin}/mcp`;
  }

  function setEnrollDashUrl(url) {
    const next = (url || DEFAULT_DASH_URL).trim().replace(/\/+$/, "") || DEFAULT_DASH_URL;
    dashboardUrl = next;
    ["enrollDashUrl", "freshDashUrl"].forEach((id) => {
      const el = $(id);
      if (el) el.textContent = next;
    });
  }

  const accountLogos = new Map();
  let logosReady = Promise.resolve();
  let pendingLogoBiz = "";
  let brandName = "";
  let mePartnerId = "";

  function partnerCodeCore(id) {
    return String(id || "")
      .trim()
      .replace(/^#/, "")
      .replace(/^clerk_user_/i, "")
      .replace(/^clerk_/i, "")
      .toUpperCase();
  }

  function supportPartnerCode(id) {
    return partnerCodeCore(id);
  }

  function dropLogo(key) {
    const prev = accountLogos.get(key);
    if (prev && String(prev).startsWith("blob:")) URL.revokeObjectURL(prev);
    accountLogos.delete(key);
  }

  function logoImg(businessId) {
    const src = accountLogos.get(businessId || "");
    if (!src) return "";
    return `<img class="acct-logo" src="${src}" alt="" />`;
  }

  function paintGlobalLogo() {
    const src = accountLogos.get("") || "";
    const custom = (brandName || "").trim();
    const preview = $("globalLogoImg");
    const mark = $("sideBrandLogo");
    const dot = $("sideBrandMark");
    const nameEl = $("sideBrandName");
    const link = $("sideBrand");
    const hint = $("globalLogoHint");
    const remove = $("globalLogoRemove");
    [preview, mark].forEach((el) => {
      if (!el) return;
      if (src) {
        el.src = src;
        el.hidden = false;
      } else {
        el.hidden = true;
        el.removeAttribute("src");
      }
    });
    if (dot) dot.hidden = !!src;
    if (nameEl) {
      nameEl.hidden = false;
      nameEl.textContent = custom || "GLOW Ops";
    }
    const title = custom || (src ? "Partner home" : "GLOW Ops");
    if (link) {
      link.title = title;
      if (src && !custom) link.setAttribute("aria-label", "Partner home");
      else link.removeAttribute("aria-label");
    }
    const nameInput = $("brandName");
    if (nameInput && document.activeElement !== nameInput) nameInput.value = custom;
    if (hint) hint.textContent = src ? "Change logo" : "Upload logo";
    if (remove) remove.hidden = !src;
  }

  async function pullLogo(businessId) {
    await refreshClerkToken();
    const headers = {};
    if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;
    const key = businessId || "";
    const q = key ? `?businessId=${encodeURIComponent(key)}` : "";
    const res = await fetch(`/api/partner/logo${q}`, { credentials: "same-origin", headers });
    dropLogo(key);
    if (!res.ok) return "";
    const url = URL.createObjectURL(await res.blob());
    accountLogos.set(key, url);
    return url;
  }

  function loadLogos() {
    logosReady = (async () => {
      try {
        const index = await api("/api/partner/logos");
        brandName = String(index.brandName || "");
        const ids = new Set(index.businesses || []);
        for (const key of [...accountLogos.keys()]) {
          if (key && !ids.has(key)) dropLogo(key);
        }
        const jobs = [];
        if (index.global) jobs.push(pullLogo(""));
        else dropLogo("");
        ids.forEach((id) => {
          if (!accountLogos.has(id)) jobs.push(pullLogo(id));
        });
        await Promise.all(jobs);
      } catch (_) {}
      paintGlobalLogo();
      if (businessesLoaded && typeof renderBizGrid === "function") renderBizGrid();
    })();
    return logosReady;
  }

  function readFileB64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function uploadLogo(file, businessId) {
    if (!file) return;
    if (file.size > 512 * 1024) throw new Error("Logo must be under 512 KB.");
    const data = await readFileB64(file);
    const body = { mime: file.type || "image/png", data };
    if (businessId) body.businessId = businessId;
    await api("/api/partner/logo", { method: "POST", body: JSON.stringify(body) });
    await pullLogo(businessId || "");
    paintGlobalLogo();
    renderBizGrid();
  }

  function setSideIdentity(name, role) {
    const nameEl = $("sideUserName");
    const roleEl = $("partnerRoleLabel");
    if (nameEl && name) nameEl.textContent = name;
    if (roleEl) roleEl.textContent = role || "Partner";
  }

  let mcpBusinessesCache = [];

  function paintMcpBusinessPicker() {
    const list = $("mcpBusinessList");
    if (!list) return;
    const businesses = mcpBusinessesCache.length
      ? mcpBusinessesCache
      : (businessesCache || []).map((b) => ({
          id: b.business_id,
          name: b.business_name || b.business_id,
        }));
    list.innerHTML = businesses.length
      ? businesses
          .map(
            (b) =>
              `<label class="global-collector"><input type="checkbox" data-mcp-biz="${esc(b.id)}" /> <span>${esc(b.name || b.id)}</span></label>`
          )
          .join("")
      : `<span class="hint">No accounts on this partner yet.</span>`;
    const picker = $("mcpBusinessPicker");
    const scope = $("mcpAccountScope");
    if (picker && scope) picker.hidden = scope.value !== "selected";
  }

  function forgetFreshKey() {
    const box = $("freshKey");
    const value = $("freshKeyValue");
    if (value) value.textContent = "";
    if (box) box.hidden = true;
    const copy = $("copyKey");
    if (copy) copy.textContent = "Copy";
    renderConfig();
  }

  function renderConfig() {
    const key = "gow_mcp_YOUR_KEY";
    const cfg = $("mcpConfig");
    const urlEl = $("mcpUrl");
    if (cfg) {
      cfg.textContent = JSON.stringify(
        {
          mcpServers: {
            glowops: {
              url: mcpBase(),
              headers: { Authorization: `Bearer ${key}` },
            },
          },
        },
        null,
        2
      );
    }
    if (urlEl) urlEl.textContent = mcpBase().replace(/^https?:\/\//, "");
  }

  const PAGE_TITLES = {
    overview: "Overview",
    exec: "Executive",
    accounts: "Accounts",
    home: "Accounts",
    deploy: "Deploy agents",
    mintkeys: "Minted Keys",
    billing: "Billing",
    admin: "Accounts",
    freeuse: "Free use",
    owner: "Overview",
    ownerbill: "Billing",
    ownerprice: "Pricing",
    people: "People",
    analyze: "Global Analytics",
    reports: "Global Reports",
    costs: "Cost structure",
    repairmap: "Local Repair Map",
    alerts: "Global Alerts",
    coming: "Feature Roadmap",
    resources: "Documentation",
    settings: "Settings",
    assistant: "AI Assistant",
  };

  function setPartnerLevel({ level, title, kicker }) {
    const wrap = $("qcLevel");
    const bar = $("qcPageTitle");
    const kick = $("qcLevelKicker");
    const nextLevel = level === "account" ? "account" : "partner";
    if (wrap) wrap.dataset.level = nextLevel;
    if (kick) kick.textContent = kicker || (nextLevel === "account" ? "Account level" : "Partner level");
    if (bar && title) bar.textContent = title;
    try {
      document.title = `${title || PAGE_TITLES.overview} · GLOW Ops`;
    } catch (_) {}
  }

  function setPageChrome(name) {
    const title = PAGE_TITLES[name] || "Overview";
    const adminView = ADMIN_VIEWS.has(name) || portalKind() === "admin";
    const kicker = adminView
      ? "Admin center"
      : name === "deploy" || name === "mintkeys"
        ? "Partner level · Deployments"
        : "Partner level";
    setPartnerLevel({
      level: "partner",
      title,
      kicker,
    });
  }

  const ADMIN_VIEWS = new Set(["admin", "freeuse", "owner", "ownerbill", "ownerprice"]);
  let lastAccountView = "overview";
  let lastAdminView = "owner";

  function viewForConsole(name, mode) {
    const consoleMode = mode || currentConsole();
    const next = name || (consoleMode === "admin" ? lastAdminView : lastAccountView);
    if (consoleMode === "admin") return ADMIN_VIEWS.has(next) || next === "settings" ? next : lastAdminView || "admin";
    if (ADMIN_VIEWS.has(next)) return lastAccountView || "overview";
    return next || "overview";
  }

  const NAV_GROUP_KEY = "glowops.navCollapsed";

  function navGroupParent(group) {
    return document.querySelector(`[data-nav-parent="${CSS.escape(group)}"]`);
  }

  function navGroupSubnav(group) {
    return document.querySelector(`.sky-subnav[data-nav-group="${CSS.escape(group)}"]`);
  }

  function navGroupChildren(group) {
    const sub = navGroupSubnav(group);
    return sub ? [...sub.querySelectorAll("[data-pview]")] : [];
  }

  function navCollapsedMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(NAV_GROUP_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch (_) {
      return {};
    }
  }

  function setNavGroupOpen(group, open, { persist = true } = {}) {
    const parent = navGroupParent(group);
    const sub = navGroupSubnav(group);
    if (!parent || !sub) return;
    if (navGroupChildren(group).length <= 1) return;
    sub.hidden = !open;
    parent.setAttribute("aria-expanded", open ? "true" : "false");
    parent.classList.toggle("is-group-open", open);
    parent.classList.toggle("is-group-collapsed", !open);
    if (persist) {
      const map = navCollapsedMap();
      if (open) delete map[group];
      else map[group] = true;
      try {
        localStorage.setItem(NAV_GROUP_KEY, JSON.stringify(map));
      } catch (_) {}
    }
  }

  function initNavGroups() {
    const collapsed = navCollapsedMap();
    document.querySelectorAll("[data-nav-parent]").forEach((parent) => {
      const group = parent.getAttribute("data-nav-parent");
      const count = navGroupChildren(group).length;
      const collapsible = count > 1;
      parent.toggleAttribute("data-collapsible", collapsible);
      if (!collapsible) return;
      // Default open; only collapse if the user collapsed it.
      setNavGroupOpen(group, !collapsed[group], { persist: false });
    });
  }

  function openActiveNavGroup(name) {
    document.querySelectorAll("[data-nav-parent]").forEach((parent) => {
      const group = parent.getAttribute("data-nav-parent");
      if (!parent.hasAttribute("data-collapsible")) return;
      const children = navGroupChildren(group);
      if (children.some((child) => child.getAttribute("data-pview") === name)) {
        setNavGroupOpen(group, true, { persist: false });
      }
    });
  }

  function setPView(name) {
    // Legacy aliases: home/biz → accounts list; enroll is the old Deployments name.
    if (name === "biz" || name === "home") name = "accounts";
    if (name === "enroll") name = "deploy";
    name = viewForConsole(name);
    const map = {
      overview: "pviewOverview",
      exec: "pviewExec",
      accounts: "pviewHome",
      deploy: "pviewDeploy",
      mintkeys: "pviewMintKeys",
      billing: "pviewBilling",
      admin: "pviewAdmin",
      freeuse: "pviewFreeUse",
      owner: "pviewOwner",
      ownerbill: "pviewOwnerBill",
      ownerprice: "pviewOwnerPrice",
      people: "pviewPeople",
      analyze: "pviewAnalyze",
      reports: "pviewReports",
      costs: "pviewCosts",
      repairmap: "pviewRepairMap",
      alerts: "pviewAlerts",
      coming: "pviewComing",
      resources: "pviewResources",
      settings: "pviewSettings",
      assistant: "pviewAssistant",
    };
    if (!map[name]) name = "overview";
    try {
      const url = new URL(window.location.href);
      if (portalKind() === "admin" && (ADMIN_VIEWS.has(name) || name === "settings")) {
        url.searchParams.delete("console");
        url.searchParams.set("view", name);
        history.replaceState(history.state, "", url.pathname + "?" + url.searchParams.toString());
      }
    } catch (e) {}
    Object.entries(map).forEach(([key, id]) => {
      const el = $(id);
      if (!el) return;
      const on = key === name;
      el.hidden = !on;
      el.dataset.active = on ? "true" : "false";
      if (on) el.style.removeProperty("display");
      else el.style.setProperty("display", "none", "important");
    });
    document.querySelectorAll("[data-pview]").forEach((tab) => {
      if (tab.hasAttribute("data-nav-parent")) {
        const group = tab.getAttribute("data-nav-parent");
        const inGroup = navGroupChildren(group).some(
          (child) => child.getAttribute("data-pview") === name
        );
        tab.classList.toggle("is-group-active", inGroup);
        return;
      }
      const pv = tab.getAttribute("data-pview");
      const selected = pv === name || (name === "accounts" && (pv === "home" || pv === "accounts"));
      tab.setAttribute("aria-selected", selected ? "true" : "false");
    });
    openActiveNavGroup(name);
    setPageChrome(name);
    if (ADMIN_VIEWS.has(name)) lastAdminView = name;
    else lastAccountView = name;
    if (name === "overview") {
      renderOverview();
      refreshBizSeatGate();
    }
    if (name === "exec") {
      renderExecutive();
    }
    if (name === "accounts") {
      renderHome();
      refreshBizSeatGate();
    }
    if (name === "deploy") {
      if (!bizRows.length && businessesCache.length) {
        loadBizRows({ paintRisk: false }).then(() => renderDeployPage());
      } else {
        renderDeployPage();
      }
    }
    if (name === "mintkeys") paintMintKeys();
    if (name === "billing") renderBilling();
    if (name === "admin" || name === "owner" || name === "ownerbill" || name === "ownerprice") renderAdminBilling();
    if (name === "freeuse") renderFreeUseRequests();
    if (name === "analyze") renderAnalyze();
    if (name === "reports") renderReports();
    if (name === "costs") renderPartnerCosts();
    if (name === "repairmap" && window.GlowRepairMap) window.GlowRepairMap.mount("#partnerRepairMapHost");
    if (name === "alerts") loadAlerts();
    if (name === "people") renderPeople();
    if (name === "resources") refreshPartnerDownloads();
    if (name === "settings") {
      forgetFreshKey();
      paintMcpBusinessPicker();
      loadGlobalAgentSettings();
      loadMailSettings();
      loadSettingsServiceStatus();
      refreshPartnerDownloads();
    } else if (name === "assistant") {
      renderAssistant();
    }
    else forgetFreshKey();
  }

  let partnerDownloadStatus = null;
  async function refreshPartnerDownloads() {
    try {
      const res = await fetch("/api/downloads", { credentials: "same-origin" });
      partnerDownloadStatus = res.ok
        ? await res.json()
        : { windowsReady: false, windowsExe: false, windowsMsi: false, win32Zip: false, launcher: true, mac: true, linux: true };
    } catch {
      partnerDownloadStatus = { windowsReady: false, windowsExe: false, windowsMsi: false, win32Zip: false, launcher: true, mac: true, linux: true };
    }
    paintPartnerDownloads(partnerDownloadStatus);
  }

  function paintPartnerDownloads(status) {
    const ready = status || {};
    const note = $("partnerDownloadNote");
    if (note) {
      const text = ready.windowsReady
        ? ""
        : (ready.note || "Windows agent is not published on this host yet. Download is unavailable.");
      note.textContent = text;
      note.hidden = !text;
    }
    document.querySelectorAll("#pviewResources [data-download-row]").forEach((row) => {
      const key = row.getAttribute("data-download-row");
      row.hidden = !ready[key];
    });
    document.querySelectorAll("#pviewResources a[data-download]").forEach((el) => {
      const key = el.getAttribute("data-download");
      const ok = !!ready[key];
      if (!el.dataset.label) el.dataset.label = el.textContent.trim() || "Download";
      el.classList.toggle("is-disabled", !ok);
      el.setAttribute("aria-disabled", ok ? "false" : "true");
      el.tabIndex = ok ? 0 : -1;
      el.textContent = ok ? el.dataset.label : "Not published";
      if (!ok) el.removeAttribute("href");
      else if (!el.getAttribute("href")) {
        const hrefs = {
          windowsMsi: "/download/GlowOpsAgent.msi",
          windowsExe: "/download/GlowOpsAgent.exe",
          win32Zip: "/download/GlowOpsAgent-Win32.zip",
          launcher: "/download/Open-GlowOpsAgent.cmd",
          mac: "/download/GlowOps-Mac.sh",
          linux: "/download/GlowOps-Linux.sh",
        };
        if (hrefs[key]) el.setAttribute("href", hrefs[key]);
      }
    });
  }

  document.addEventListener("click", (ev) => {
    const docTab = ev.target.closest?.("#pviewResources [data-doc-tab]");
    if (docTab) {
      showPartnerDocTab(docTab.getAttribute("data-doc-tab"));
      return;
    }
    const link = ev.target.closest?.("a[data-download]");
    if (!link) return;
    if (link.getAttribute("aria-disabled") === "true" || link.classList.contains("is-disabled")) {
      ev.preventDefault();
    }
  });

  let clerkToken = null;
  let clerkEnabled = false;
  let meRoles = [];
  let peopleCanManage = false;

  async function refreshClerkToken() {
    try {
      const clerk = window.__glowClerk;
      if (clerk?.session && typeof clerk.session.getToken === "function") {
        const fresh = await clerk.session.getToken();
        if (fresh) clerkToken = fresh;
      } else if (window.GlowClerkPartner?.sessionToken && clerk) {
        const fresh = await window.GlowClerkPartner.sessionToken(clerk);
        if (fresh) clerkToken = fresh;
      }
    } catch (_) {
      /* keep prior token */
    }
    return clerkToken;
  }

  function currentConsole() {
    const portal = portalKind();
    if (portal === "admin" || portal === "demo") return portal;
    return (dashView && dashView.dataset.console) || "account";
  }

  function appFleetHref(businessId, extra) {
    const params = new URLSearchParams({ from: "partner", view: "fleet" });
    if (businessId) params.set("tenant", businessId);
    if (currentConsole() === "demo") params.set("console", "demo");
    if (extra && typeof extra === "object") {
      Object.entries(extra).forEach(([key, value]) => {
        if (value != null && value !== "") params.set(key, String(value));
      });
    }
    return `/app/?${params.toString()}`;
  }

  function partnerHomeHref(extra) {
    const params = new URLSearchParams();
    const base = portalKind() === "demo" ? "/demo/" : portalKind() === "admin" ? "/admin/" : "/partner/";
    if (extra && typeof extra === "object") {
      Object.entries(extra).forEach(([key, value]) => {
        if (value != null && value !== "") params.set(key, String(value));
      });
    }
    const q = params.toString();
    return q ? `${base}?${q}` : base;
  }

  async function api(path, opts = {}) {
    const headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    // Clerk session JWTs expire quickly — refresh before every Partner API call.
    await refreshClerkToken();
    if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;
    if (currentConsole() === "demo") headers["X-Glow-Console"] = "demo";
    const res = await fetch(path, {
      credentials: "same-origin",
      ...opts,
      headers,
    });
    // One retry on 401 after forcing a fresh token (common after idle / long mint form).
    if (res.status === 401 && window.__glowClerk?.session) {
      clerkToken = null;
      await refreshClerkToken();
      if (clerkToken) {
        headers.Authorization = `Bearer ${clerkToken}`;
        if (currentConsole() === "demo") headers["X-Glow-Console"] = "demo";
        const retry = await fetch(path, {
          credentials: "same-origin",
          ...opts,
          headers,
        });
        const retryData = await retry.json().catch(() => ({}));
        if (!retry.ok) throw new Error(retryData.error || retryData.message || `HTTP ${retry.status}`);
        return retryData;
      }
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || `HTTP ${res.status}`);
    return data;
  }

  function hideWelcome() {
    const w = document.getElementById("glowWelcome");
    if (w) w.remove();
  }

  function mountClerkSignIn() {
    const signIn = (window.GlowClerkPartner && GlowClerkPartner.SIGN_IN) || "/partner/sign-in";
    const bounced = sessionStorage.getItem("glowConsoleBounce") === "1";
    if (bounced) sessionStorage.removeItem("glowConsoleBounce");
    else sessionStorage.setItem("glowConsoleBounce", "1");
    const here = location.pathname + location.search;
    location.replace(bounced ? signIn : signIn + "?next=" + encodeURIComponent(here));
  }

  function accessOk(me) {
    if (me && me.operator) return true;
    const access = (me && me.access) || {};
    return Boolean(access.ok);
  }

  function clerkEmail() {
    const user = window.__glowClerk && window.__glowClerk.user;
    return (
      (user && user.primaryEmailAddress && user.primaryEmailAddress.emailAddress) ||
      (user && user.emailAddresses && user.emailAddresses[0] && user.emailAddresses[0].emailAddress) ||
      ""
    );
  }

  function lockSetupLight() {
    if (window.GlowTheme && typeof GlowTheme.lockSetupLight === "function") {
      GlowTheme.lockSetupLight();
      return;
    }
    document.documentElement.setAttribute("data-setup-light", "1");
    document.documentElement.removeAttribute("data-theme");
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute("content", "light");
  }

  function unlockSetupLight() {
    if (window.GlowTheme && typeof GlowTheme.unlockSetupLight === "function") {
      GlowTheme.unlockSetupLight();
      return;
    }
    document.documentElement.removeAttribute("data-setup-light");
  }

  function showPaywall(me) {
    hideWelcome();
    lockSetupLight();
    document.body.classList.add("is-authed");
    document.body.classList.add("is-setup");
    if (loginView) loginView.hidden = true;
    if (dashView) dashView.hidden = true;
    if (unauthView) unauthView.hidden = true;
    if (paywallView) paywallView.hidden = false;
    const partnerEmail = (me && me.partner && me.partner.email) || "";
    const email = clerkEmail() || partnerEmail || "";
    const emailEl = $("paywallEmail");
    if (emailEl) emailEl.textContent = email ? email : "Signed in";
    const title = $("paywallTitle");
    const lede = $("paywallLede");
    const reason = (me && me.access && me.access.reason) || "unpaid";
    if (title) {
      title.textContent =
        reason === "payment_failed"
          ? "Update your billing"
          : reason === "canceled"
            ? "Restart billing to open the dashboard"
            : "Start your 14-day trial";
    }
    if (lede) {
      if (reason === "payment_failed") {
        lede.textContent = "Your card needs an update before this account can use the dashboard again.";
      } else if (reason === "canceled") {
        lede.textContent = "This subscription ended. Start a new trial with a card on file to reopen the partner console.";
      } else {
        lede.textContent =
          "You are not charged until the trial ends. After that, you're charged the platform fee ($59, 5 devices included) plus device overage. Sign up or request a free-use license.";
      }
    }
    const status = $("paywallStatus");
    if (status) {
      const billing = new URLSearchParams(location.search).get("billing");
      if (billing === "ok") status.textContent = "Checkout finished. Checking your subscription…";
      else if (billing === "cancel") status.textContent = "Checkout canceled. You can continue when ready.";
      else status.textContent = "";
    }
    const checkoutBtn = $("paywallCheckout");
    if (checkoutBtn) {
      checkoutBtn.textContent = reason === "payment_failed" ? "Update card on Stripe" : "Continue to Stripe";
    }
    loadFreeUseRequestStatus();
  }

  function showUnauthorized(me) {
    hideWelcome();
    lockSetupLight();
    document.body.classList.add("is-authed");
    document.body.classList.add("is-setup");
    if (loginView) loginView.hidden = true;
    if (dashView) dashView.hidden = true;
    if (paywallView) paywallView.hidden = true;
    if (unauthView) unauthView.hidden = false;
    const kind = portalKind();
    const kicker = $("unauthKicker");
    if (kicker) kicker.textContent = kind === "demo" ? "Demo" : "Admin";
    const lede = $("unauthLede");
    if (lede) {
      lede.textContent = kind === "demo"
        ? "The demo dashboard is limited to the owner and people they add."
        : "The admin portal is limited to the owner and people they add.";
    }
    const partnerEmail = (me && me.partner && me.partner.email) || "";
    const email = clerkEmail() || partnerEmail || "";
    const emailEl = $("unauthEmail");
    if (emailEl) emailEl.textContent = email || "Signed in";
    try { document.title = "No access · GLOW Ops"; } catch (_) {}
  }

  async function enterPartnerSession(me) {
    meAccess = (me && me.access) || { ok: false, reason: "unpaid" };
    if (portalKind() !== "account" && !me.adminPortal) {
      showUnauthorized(me);
      return;
    }
    if (!accessOk(me)) {
      showPaywall(me);
      const billing = new URLSearchParams(location.search).get("billing");
      if (billing === "ok") {
        setTimeout(() => refreshPartnerAccess(), 1200);
      }
      return;
    }
    if (paywallView) paywallView.hidden = true;
    showDash(me.partner, me.roles || [], Boolean(me.operator), Boolean(me.adminPortal));
  }

  async function refreshPartnerAccess() {
    const status = $("paywallStatus");
    try {
      if (status) status.textContent = "Checking billing…";
      const me = await api("/api/partner/me");
      if (accessOk(me)) {
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete("billing");
          history.replaceState(history.state, "", url.pathname + (url.searchParams.toString() ? `?${url.searchParams}` : ""));
        } catch (e) {}
        await enterPartnerSession(me);
        return;
      }
      showPaywall(me);
      if (status) status.textContent = "No active trial, subscription, or free-use license on this email yet.";
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  }

  async function startPaywallCheckout() {
    const status = $("paywallStatus");
    try {
      if (status) status.textContent = "Opening Stripe…";
      if (meAccess && meAccess.reason === "payment_failed") {
        try {
          const portal = await api("/api/partner/billing/portal", { method: "POST", body: "{}" });
          if (portal.url) {
            window.location.href = portal.url;
            return;
          }
        } catch (e) {}
      }
      const checkoutEmail = clerkEmail() || "";
      // Paywall is the trial sign-up path; direct Billing checkout charges now.
      const trial = !meAccess || !meAccess.reason || meAccess.reason === "unpaid";
      const out = await api("/api/partner/billing/checkout", {
        method: "POST",
        body: JSON.stringify({
          ...(checkoutEmail ? { email: checkoutEmail } : {}),
          trial,
        }),
      });
      if (out.url) {
        window.location.href = out.url;
        return;
      }
      if (status) status.textContent = out.error || "Could not start checkout.";
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  }

  async function afterClerkSession(session) {
    if (!session) {
      clerkToken = null;
      showLogin();
      if (clerkEnabled) mountClerkSignIn();
      return;
    }
    clerkToken = await session.getToken();
    try {
      const me = await api("/api/partner/me");
      await enterPartnerSession(me);
    } catch (err) {
      hideWelcome();
      const text = String(err.message || err);
      if ($("loginErr")) $("loginErr").textContent = text;
    }
  }

  async function initClerk() {
    try {
      if (!window.GlowClerkPartner) return false;
      const cfg = await GlowClerkPartner.fetchPublicConfig();
      const c = cfg.clerk || {};
      clerkEnabled = !!(c.enabled && c.publishableKey);
      const form = $("loginForm");
      const mount = $("clerkMount");
      const lede = $("dashGateLede");
      const skel = $("dashGateSkel");
      if (!clerkEnabled) {
        hideWelcome();
        if (form) form.hidden = false;
        if (mount) mount.hidden = true;
        if (skel) skel.hidden = true;
        if (lede) {
          lede.hidden = false;
          const missing = [];
          if (!c.publishableSet) missing.push("CLERK_PUBLISHABLE_KEY");
          if (!c.secretSet) missing.push("CLERK_SECRET_KEY");
          lede.textContent = missing.length
            ? `Clerk is off on this host — server reports missing: ${missing.join(", ")}. Set them and redeploy (Railway only picks up env changes on redeploy).`
            : "Clerk is off on this host. Check /api/config/public, then redeploy.";
        }
        return false;
      }
      // One front door: Clerk hosts always use /partner/sign-in, never the lab password form.
      if (form) form.hidden = true;
      if (mount) mount.hidden = true;
      if (lede) {
        lede.hidden = false;
        lede.textContent = portalKind() === "account" ? "Opening partner console…" : `Opening ${portalLabel().toLowerCase()}…`;
      }
      if (skel) skel.hidden = false;
      const clerk = await GlowClerkPartner.createClerk(c.publishableKey);
      if (clerk.session) {
        await afterClerkSession(clerk.session);
        return true;
      }
      const next = encodeURIComponent(location.pathname + location.search);
      location.replace(`/partner/sign-in?next=${next}`);
      return true;
    } catch (err) {
      console.warn("Clerk init skipped", err);
      hideWelcome();
      if ($("loginErr")) $("loginErr").textContent = "Clerk failed to load: " + String(err.message || err);
      return false;
    }
  }

  async function reloadConsoleScope() {
    try {
      const me = await api("/api/partner/me");
      meRoles = me.roles || [];
      await refresh();
      if ($("pviewOverview")?.dataset.active === "true") renderOverview();
      if ($("pviewHome")?.dataset.active === "true") renderHome();
      if ($("pviewAnalyze")?.dataset.active === "true") renderAnalyze();
      if ($("pviewBilling")?.dataset.active === "true") renderBilling();
    } catch (err) {
      const status = $("addBizStatus");
      if (status) status.textContent = String(err.message || err);
    }
  }

  function setConsole(mode, view) {
    const portal = portalKind();
    const next = portal === "admin" ? "admin" : portal === "demo" ? "demo" : "account";
    const prev = (dashView && dashView.dataset.console) || "account";
    const dash = $("dashView");
    if (dash) dash.dataset.console = next;
    const kicker = document.querySelector(".nav-kicker");
    if (kicker) kicker.textContent = portalLabel();
    const brand = $("sideBrand");
    if (brand) brand.href = next === "admin" ? "/admin/" : next === "demo" ? "/demo/" : "/partner/";
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("console");
      const shown = viewForConsole(view || (next === "admin" ? lastAdminView : lastAccountView), next);
      url.searchParams.set("view", shown);
      history.replaceState(history.state, "", url.pathname + "?" + url.searchParams.toString());
    } catch (e) {}
    setPView(viewForConsole(view, next));
    const scopeChanged = (prev === "demo") !== (next === "demo");
    if (scopeChanged) reloadConsoleScope();
  }

  function paintSettingsPartnerId(id) {
    const el = $("settingsPartnerId");
    if (el) el.textContent = supportPartnerCode(id) || "—";
  }

  function showDash(me, roles, operator, adminPortal) {
    if (!me) {
      showLogin();
      return;
    }
    if (portalKind() !== "account" && !adminPortal) {
      showUnauthorized({ partner: me });
      return;
    }
    const portalLinks = $("portalLinks");
    if (portalLinks) portalLinks.hidden = !adminPortal;
    meRoles = roles || [];
    mePartnerId = String(me.id || "").trim();
    paintSettingsPartnerId(mePartnerId);
    try { sessionStorage.removeItem("glowConsoleBounce"); } catch (e) {}
    hideWelcome();
    document.body.classList.add("is-authed");
    document.body.classList.remove("is-setup");
    // New / returning partners keep their saved preference only after setup.
    // First-time browsers default to light (theme.js savedTheme).
    try {
      if (!localStorage.getItem((window.GlowTheme && GlowTheme.KEY) || "glowops-color-scheme")) {
        localStorage.setItem((window.GlowTheme && GlowTheme.KEY) || "glowops-color-scheme", "light");
      }
    } catch (e) {}
    unlockSetupLight();
    if (loginView) loginView.hidden = true;
    if (paywallView) paywallView.hidden = true;
    if (unauthView) unauthView.hidden = true;
    const clerkUser = window.__glowClerk && window.__glowClerk.user;
    const who =
      (clerkUser && clerkUser.primaryEmailAddress && clerkUser.primaryEmailAddress.emailAddress) ||
      me.email ||
      me.name ||
      "Signed in";
    setSideIdentity(who, "");
    loadLogos();
    const ub = $("partnerUserButton");
    if (window.__glowClerk && window.GlowClerkPartner && ub) {
      GlowClerkPartner.mountUserButton(window.__glowClerk, ub);
    } else if (ub) {
      ub.hidden = true;
    }
    if ($("logoutBtn")) $("logoutBtn").hidden = false;
    renderConfig();
    const params = new URLSearchParams(location.search);
    const wantRaw = params.get("view");
    const want = wantRaw === "enroll" ? "deploy" : wantRaw;
    const portal = portalKind();
    const allowed = new Set([
      "overview",
      "exec",
      "accounts",
      "home",
      "deploy",
      "mintkeys",
      "biz",
      "billing",
      "people",
      "analyze",
      "reports",
      "costs",
      "repairmap",
      "alerts",
      "coming",
      "resources",
      "settings",
      "assistant",
    ]);
    let view = "overview";
    if (portal === "admin") {
      view = ADMIN_VIEWS.has(want) || want === "settings" ? want : "owner";
    } else if (allowed.has(want) && !ADMIN_VIEWS.has(want)) {
      view = want;
    }
    setConsole(portal, view);
    if (dashView) dashView.hidden = false;
    api("/api/partner/billing")
      .then((bill) => {
        billingCache = bill;
        paintTrialReminder(bill);
      })
      .catch(() => paintTrialReminder(null));
    refresh()
      .then(() => {
        const tenantPref = params.get("tenant");
        const peopleBiz = $("peopleBiz");
        if (tenantPref && peopleBiz && [...peopleBiz.options].some((o) => o.value === tenantPref)) {
          peopleBiz.value = tenantPref;
          peopleBiz.dispatchEvent(new Event("change"));
        }
        // One-shot deep link only. Clear deploy=1 / enroll+tenant so refresh and
        // re-auth cannot keep popping the account Deploy dialog open.
        const shouldOpenDeploy =
          !!tenantPref && (want === "deploy" || params.get("deploy") === "1");
        if (shouldOpenDeploy) {
          const requestedChannel = params.get("channel") || "device";
          const channel = ["device", "intune", "rmm", "key", "offboard"].includes(requestedChannel)
            ? requestedChannel
            : "device";
          consumeDeployUrlIntent();
          setPView("deploy");
          openDeploy(tenantPref, { channel });
        } else {
          consumeDeployUrlIntent();
        }
        const back = tenantPref ? appFleetHref(tenantPref) : partnerHomeHref();
        const peopleBack = $("peopleBack");
        if (peopleBack) peopleBack.href = back;
        return finishIntuneConsent();
      })
      .catch((err) => {
        console.error(err);
        if ($("loginErr")) $("loginErr").textContent = String(err.message || err);
      });
  }

  // Neutral boot gate: never claim Clerk is off before /api/config/public answers.
  function showGateChecking() {
    document.body.classList.remove("is-authed");
    document.body.classList.add("is-setup");
    lockSetupLight();
    if (loginView) loginView.hidden = false;
    if (paywallView) paywallView.hidden = true;
    if (unauthView) unauthView.hidden = true;
    if (dashView) dashView.hidden = true;
    if ($("logoutBtn")) $("logoutBtn").hidden = true;
    const ub = $("partnerUserButton");
    if (ub) {
      ub.hidden = true;
      ub.innerHTML = "";
    }
    const chip = $("partnerRoleChip");
    if (chip) chip.hidden = true;
    const form = $("loginForm");
    if (form) form.hidden = true;
    const mount = $("clerkMount");
    if (mount) mount.hidden = true;
    const skel = $("dashGateSkel");
    if (skel) skel.hidden = false;
    const lede = $("dashGateLede");
    if (lede) {
      lede.hidden = false;
      lede.textContent = "Checking sign-in…";
    }
  }

  function showLogin() {
    document.body.classList.remove("is-authed");
    document.body.classList.add("is-setup");
    lockSetupLight();
    if (loginView) loginView.hidden = false;
    if (paywallView) paywallView.hidden = true;
    if (unauthView) unauthView.hidden = true;
    if (dashView) dashView.hidden = true;
    if ($("logoutBtn")) $("logoutBtn").hidden = true;
    const ub = $("partnerUserButton");
    if (ub) {
      ub.hidden = true;
      ub.innerHTML = "";
    }
    const chip = $("partnerRoleChip");
    if (chip) chip.hidden = true;
    if (clerkEnabled) {
      const form = $("loginForm");
      if (form) form.hidden = true;
      const mount = $("clerkMount");
      if (mount) mount.hidden = false;
      const lede = $("dashGateLede");
      if (lede) lede.hidden = true;
    } else {
      const form = $("loginForm");
      if (form) form.hidden = false;
      const mount = $("clerkMount");
      if (mount) mount.hidden = true;
      const lede = $("dashGateLede");
      if (lede) {
        lede.hidden = false;
        // Keep a specific init failure message if one was already set.
        if (!($("loginErr")?.textContent || "").trim()) {
          lede.textContent = "Clerk is off on this host, so the lab password login is shown. If Clerk should be on, set CLERK_PUBLISHABLE_KEY + CLERK_SECRET_KEY and redeploy.";
        }
      }
    }
  }

  const qcSelected = new Set();

  function qcHealth(b) {
    const status = bizStatus(b);
    if (status.key === "stale") return { key: "critical", status };
    if ((b.ghostCount || 0) > 0) return { key: "warn", status };
    if (status.key === "none") return { key: "idle", status };
    return { key: "ok", status };
  }

  function qcRing(score, health) {
    const c = 100.53;
    const n = Number(score);
    const has = score != null && score !== "" && !Number.isNaN(n);
    const len = has ? Math.max(0, Math.min(100, n)) * (c / 100) : 0;
    return `<svg class="qc-ring" data-health="${health}" viewBox="0 0 40 40" width="40" height="40" role="img" aria-label="GLOW Score ${has ? esc(n) : "not available"}">
      <circle class="qc-ring-track" cx="20" cy="20" r="16" />
      ${len > 0 ? `<circle class="qc-ring-value" cx="20" cy="20" r="16" stroke-dasharray="${len.toFixed(2)} ${c}" transform="rotate(-90 20 20)" />` : ""}
      <text x="20" y="24" text-anchor="middle">${has ? esc(Math.round(n)) : "—"}</text>
    </svg>`;
  }

  function qcAccountRow(b) {
    const id = b.businessId;
    const name = b.businessName || "Business";
    const href = appFleetHref(id);
    const h = qcHealth(b);
    return `<tr class="acct-row" data-href="${href}">
      <td class="acct-name"><a href="${href}">${esc(name)}</a></td>
      <td>${esc(h.status.label)}</td>
      <td class="num">${esc(b.deviceCount ?? 0)}</td>
      <td class="num">${esc(b.avgGlowScore ?? "—")}</td>
      <td class="num">${esc(b.ghostCount ?? 0)}</td>
      <td>${esc(sinceText(b.lastCheckIn))}</td>
    </tr>`;
  }

  function paintAtRisk(rows, total) {
    const risk = $("homeRiskList");
    const count = $("qcRiskCount");
    const panel = $("overviewRiskPanel");
    const clear = !total;
    if (panel) {
      panel.classList.toggle("is-clear", clear);
      panel.classList.toggle("is-alert", !clear);
    }
    if (count) {
      count.textContent = total
        ? `${total} device${total === 1 ? "" : "s"} need action across the portfolio`
        : "All enrolled devices look clear";
    }
    if (!risk) return;
    const label = {
      recycle: "Recycle",
      refresh: "Refresh",
      repair: "Repair",
      redeploy: "Redeploy",
      ghost: "Ghost",
    };
    if (!rows.length) {
      risk.innerHTML = `<div class="overview-clear">
        <i class="overview-clear-mark" aria-hidden="true"></i>
        <strong>Portfolio clear</strong>
        <p class="overview-clear-copy">No repair, refresh, recycle, redeploy, or ghost calls right now.</p>
      </div>`;
      return;
    }
    risk.innerHTML = `<table class="acct-table risk-table">
      <thead><tr><th>Device</th><th>Business</th><th>Call</th><th>GLOW</th><th>Why</th><th></th></tr></thead>
      <tbody>${rows
        .map((d) => {
          const href = appFleetHref(d.businessId || "", { device: d.deviceId || "" });
          const call = label[d.call] || d.call || "";
          return `<tr>
            <td>
              <b>${esc(d.deviceName || "")}</b>
              <span class="risk-meta">${esc(d.model || d.operatingSystem || "")}</span>
            </td>
            <td>${esc(d.businessName || "")}</td>
            <td><span class="risk-call" data-call="${esc(d.call || "")}">${esc(call)}</span></td>
            <td class="num">${esc(d.glowScore ?? "—")}</td>
            <td class="risk-why">${esc(d.rationale || "")}</td>
            <td><a class="btn ghost" href="${href}">Open</a></td>
          </tr>`;
        })
        .join("")}</tbody>
    </table>`;
  }

  function paintOverviewBizList(p) {
    const list = $("overviewBizList");
    if (!list) return;
    const rows = (p?.businesses || bizRows || [])
      .map((r) => ({
        id: r.businessId || r.business_id || "",
        name: r.businessName || r.business_name || "Business",
        devices: Number(r.deviceCount || 0),
        glow: r.avgGlowScore,
        status: bizStatus(r),
      }))
      .sort((a, b) => (b.glow ?? -1) - (a.glow ?? -1) || b.devices - a.devices || a.name.localeCompare(b.name))
      .slice(0, 6);
    if (!rows.length) {
      list.innerHTML = `<li class="overview-biz-empty">No businesses yet. Add one from Accounts.</li>`;
      return;
    }
    list.innerHTML = rows
      .map(
        (r) => `<li class="sky-region-row">
          <a href="${appFleetHref(r.id)}">${esc(r.name)}</a>
          <span>${esc(r.devices)}</span>
          <b>${esc(r.glow ?? "—")}</b>
        </li>`
      )
      .join("");
  }

  async function renderOverview() {
    const page = $("pviewOverview");
    const firstPaint = !portfolioCache;
    if (page && firstPaint) page.classList.add("is-booting");
    try {
      await loadBizRows({ paintRisk: true });
    } finally {
      if (page) page.classList.remove("is-booting");
    }
    if (typeof qcSyncActionBar === "function") qcSyncActionBar();
  }

  async function renderHome() {
    await loadBizRows({ paintRisk: false });
    if (typeof qcSyncActionBar === "function") qcSyncActionBar();
  }

  // ---- Executive overview + grounded Ask AI --------------------------------
  let execUiBound = false;
  let execAskBusy = false;
  let execHasAsked = false;
  let execDecisionData = [];
  let execDecisionFilter = "all";
  let execDecisionQuery = "";
  let execDecisionsLimit = 40;
  let execDecisionCounts = { high: 0, medium: 0, low: 0 };
  const EXEC_DECISION_PAGE = 40;

  function execInt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function execMoney(n) {
    const value = Number(n || 0);
    const whole = Math.abs(value - Math.round(value)) < 0.005;
    return (
      "$" +
      value.toLocaleString("en-US", {
        minimumFractionDigits: whole ? 0 : 2,
        maximumFractionDigits: whole ? 0 : 2,
      })
    );
  }

  function execPct(part, total) {
    const t = Number(total || 0);
    return t ? Math.round((Number(part || 0) / t) * 100) : 0;
  }

  function execBizHref(id) {
    return `/app/?from=partner&view=fleet&tenant=${encodeURIComponent(id || "")}`;
  }

  function execViewForHref(href) {
    const m = String(href || "").match(/^\/partner\/\?[^#]*\bview=([a-z]+)/);
    return m ? m[1] : "";
  }

  function execActionButton(label, href, extra = "") {
    const view = execViewForHref(href);
    if (view) {
      return `<button type="button" class="exec-link-btn${extra ? " " + extra : ""}" data-exec-view="${esc(view)}">${esc(label)}</button>`;
    }
    if (!href) return "";
    return `<a class="exec-link-btn${extra ? " " + extra : ""}" href="${esc(href)}">${esc(label)}</a>`;
  }

  function execSuggestionHtml(action) {
    if (!action) return "";
    if (action.kind === "ask" && action.question) {
      return `<button type="button" class="exec-chip" data-exec-question="${esc(action.question)}">${esc(action.label)}</button>`;
    }
    const view = execViewForHref(action.href);
    const cls = action.requiresConfirm ? "exec-link-btn is-confirm" : "exec-link-btn";
    const note = action.requiresConfirm
      ? ` data-exec-confirm="1" title="${esc(action.note || "Write actions require your confirmation in the app.")}"`
      : "";
    if (view) {
      return `<button type="button" class="${cls}" data-exec-view="${esc(view)}"${note}>${esc(action.label)}${action.requiresConfirm ? " · confirm in app" : ""}</button>`;
    }
    if (!action.href) return "";
    return `<a class="${cls}" href="${esc(action.href)}"${note}>${esc(action.label)}${action.requiresConfirm ? " · confirm in app" : ""}</a>`;
  }

  function execDecisionsFiltered() {
    const q = execDecisionQuery.trim().toLowerCase();
    return execDecisionData.filter((d) => {
      if (execDecisionFilter !== "all" && String(d.priority || "").toLowerCase() !== execDecisionFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${d.title || ""} ${d.detail || ""} ${d.businessName || ""} ${d.impact || ""} ${d.category || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function renderExecDecisions() {
    const wrap = $("execDecisions");
    if (!wrap) return;
    const countEl = $("execDecisionsCount");
    const shownEl = $("execDecisionsShown");
    const moreBtn = $("execDecisionsMore");
    const totalAll = execDecisionData.length;
    const list = execDecisionsFiltered();
    if (countEl) countEl.textContent = `${execInt(totalAll)} decision${totalAll === 1 ? "" : "s"}`;
    if (!list.length) {
      wrap.innerHTML = `<p class="hint">${
        totalAll
          ? "No decisions match that search or filter."
          : "No urgent decisions in scope. The fleet is stable."
      }</p>`;
      if (shownEl) shownEl.textContent = totalAll ? "0 matching" : "";
      if (moreBtn) moreBtn.hidden = true;
      return;
    }
    const shown = list.slice(0, execDecisionsLimit);
    wrap.innerHTML = shown
      .map(
        (d) => `<article class="exec-decision is-${esc(d.priority || "medium")}">
          <div class="exec-decision-head">
            <strong>${esc(d.title)}</strong>
            <span class="exec-impact">${esc(d.impact || "")}</span>
          </div>
          <p>${esc(d.detail || "")}</p>
          <div class="exec-decision-actions">
            ${execActionButton(d.actionLabel || "Open", d.href)}
            <button type="button" class="exec-chip is-quiet" data-exec-question="Explain this: ${esc(
              d.title || ""
            )}">Explain this</button>
          </div>
        </article>`
      )
      .join("");
    if (shownEl) {
      shownEl.textContent = `Showing ${execInt(shown.length)} of ${execInt(list.length)}${
        list.length === totalAll ? "" : " matching"
      }`;
    }
    if (moreBtn) {
      const remaining = list.length - shown.length;
      moreBtn.hidden = remaining <= 0;
      moreBtn.textContent = remaining > 0 ? `Show ${execInt(Math.min(EXEC_DECISION_PAGE, remaining))} more` : "Show more";
    }
  }

  function bindExecutiveUi() {
    if (execUiBound) return;
    execUiBound = true;
    const form = $("execAskForm");
    form?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = $("execAskInput");
      const q = (input?.value || "").trim();
      if (!q || execAskBusy) return;
      if (input) input.value = "";
      askExecutive(q);
    });
    const decSearch = $("execDecisionSearch");
    decSearch?.addEventListener("input", () => {
      execDecisionQuery = decSearch.value || "";
      execDecisionsLimit = EXEC_DECISION_PAGE;
      renderExecDecisions();
    });
    $("execRefreshBtn")?.addEventListener("click", () => renderExecutive({ force: true }));
    $("execPrintBtn")?.addEventListener("click", () => {
      try { window.print(); } catch (_) {}
    });
    $("pviewExec")?.addEventListener("click", (e) => {
      const filterBtn = e.target.closest("[data-exec-filter]");
      if (filterBtn) {
        execDecisionFilter = filterBtn.getAttribute("data-exec-filter") || "all";
        execDecisionsLimit = EXEC_DECISION_PAGE;
        document.querySelectorAll("[data-exec-filter]").forEach((btn) => {
          const on = (btn.getAttribute("data-exec-filter") || "all") === execDecisionFilter;
          btn.classList.toggle("is-on", on);
          btn.classList.toggle("is-quiet", !on);
        });
        renderExecDecisions();
        return;
      }
      const moreBtn = e.target.closest("#execDecisionsMore");
      if (moreBtn) {
        execDecisionsLimit += EXEC_DECISION_PAGE;
        renderExecDecisions();
        return;
      }
      const explain = e.target.closest("[data-exec-kpi]");
      if (explain) {
        const q = explain.getAttribute("data-exec-question") || "Explain this KPI.";
        const kpi = explain.getAttribute("data-exec-kpi") || "";
        askExecutive(q, { kpi });
        document.querySelector(".exec-ask-card")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      const prompt = e.target.closest("[data-exec-question]");
      if (prompt) {
        askExecutive(prompt.getAttribute("data-exec-question") || "", {
          kpi: prompt.getAttribute("data-exec-kpi") || "",
        });
        return;
      }
      const viewBtn = e.target.closest("[data-exec-view]");
      if (viewBtn) {
        const view = viewBtn.getAttribute("data-exec-view") || "";
        if (view) setPView(viewForConsole(view));
      }
    });
  }

  async function renderExecutive({ force = false } = {}) {
    bindExecutiveUi();
    const page = $("pviewExec");
    if (page) page.classList.add("is-booting");
    try {
      const data = await api("/api/partner/executive", { cache: "no-store" });
      paintExecutive(data);
      paintExecQuickPrompts(data.quickPrompts || []);
    } catch (err) {
      const head = $("execHeadline");
      if (head) head.textContent = String(err.message || err || "Could not load the executive overview.");
      const dec = $("execDecisions");
      if (dec) dec.innerHTML = `<p class="hint">Could not load the executive brief. Try Refresh data.</p>`;
    } finally {
      if (page) page.classList.remove("is-booting");
      if (force) execHasAsked = false;
    }
    if (typeof qcSyncActionBar === "function") qcSyncActionBar();
  }

  function paintExecQuickPrompts(prompts) {
    const wrap = $("execQuickPrompts");
    if (!wrap) return;
    const list = prompts.length
      ? prompts
      : [
          { id: "refresh", label: "What should I refresh this quarter?", question: "What should I refresh this quarter?" },
          { id: "exposure", label: "Where are we overexposed?", question: "Where are we overexposed?" },
          { id: "savings", label: "What's our projected savings?", question: "What's our projected savings?" },
          { id: "audit", label: "Which devices need attention before audit?", question: "Which devices need attention before audit?" },
        ];
    wrap.innerHTML = list
      .map(
        (p) =>
          `<button type="button" class="exec-chip" data-exec-question="${esc(p.question || p.label)}">${esc(
            p.label || p.question
          )}</button>`
      )
      .join("");
  }

  function paintExecutive(data) {
    if (!data) return;
    const set = (id, text) => {
      const el = $(id);
      if (el) el.textContent = text == null || text === "" ? "—" : String(text);
    };
    set("execHeadline", data.headline || "");
    const bizCount = Number(data.businessCount || 0);
    const devCount = Number(data.deviceCount || 0);
    set(
      "execBriefSub",
      `Scope: ${execInt(bizCount)} ${bizCount === 1 ? "business" : "businesses"} · ${execInt(devCount)} ${
        devCount === 1 ? "device" : "devices"
      } · read-only`
    );

    const kpis = $("execKpis");
    if (kpis) {
      kpis.innerHTML = (data.kpis || [])
        .map(
          (k) => `<button type="button" class="exec-kpi" data-exec-kpi="${esc(k.id)}" data-exec-question="${esc(
            k.explainPrompt || `Explain the ${k.label} KPI.`
          )}" title="Ask AI to explain this KPI">
            <span class="exec-kpi-label">${esc(k.label)}</span>
            <strong class="exec-kpi-value">${esc(k.display != null ? k.display : k.value)}</strong>
            <span class="exec-kpi-sub">${esc(k.sub || "")}</span>
            <span class="exec-kpi-explain">Explain →</span>
          </button>`
        )
        .join("");
    }

    execDecisionData = data.brief && Array.isArray(data.brief.decisions) ? data.brief.decisions : [];
    execDecisionCounts = (data.brief && data.brief.decisionCounts) || { high: 0, medium: 0, low: 0 };
    execDecisionFilter = "all";
    execDecisionQuery = "";
    execDecisionsLimit = EXEC_DECISION_PAGE;
    const decSearch = $("execDecisionSearch");
    if (decSearch) decSearch.value = "";
    const filterLabels = { all: "All", high: "High", medium: "Medium", low: "Low" };
    document.querySelectorAll("[data-exec-filter]").forEach((btn) => {
      const key = btn.getAttribute("data-exec-filter") || "all";
      const on = key === "all";
      btn.classList.toggle("is-on", on);
      btn.classList.toggle("is-quiet", !on);
      const count = key === "all" ? execDecisionData.length : Number(execDecisionCounts[key] || 0);
      btn.textContent = `${filterLabels[key] || "All"} ${execInt(count)}`;
    });
    renderExecDecisions();

    const refresh = data.refresh || {};
    const cost = data.cost || {};
    set(
      "execRefreshMeta",
      `${execInt(refresh.count)} refresh · ${execMoney(refresh.spend)} planned · ${execInt(
        refresh.warrantyEndingSoon
      )} warranties end within 90 days · savings vs replace-all ${execMoney(cost.savingsVsReplaceAll)}`
    );
    const refreshList = $("execRefreshList");
    if (refreshList) {
      const items = refresh.items || [];
      refreshList.innerHTML = items.length
        ? items
            .slice(0, 8)
            .map(
              (d) => `<div class="exec-row">
                <div class="exec-row-main">
                  <strong>${esc(d.deviceName)}</strong>
                  <span>${esc(d.businessName)} · GLOW ${esc(d.glowScore != null ? d.glowScore : "—")} · age ${esc(
                    d.ageYears != null ? d.ageYears : "—"
                  )}y</span>
                </div>
                <div class="exec-row-side">
                  <strong>${execMoney(d.replacementCost)}</strong>
                  <a class="exec-row-link" href="${esc(execBizHref(d.businessId))}">Open fleet</a>
                </div>
              </div>`
            )
            .join("")
        : `<p class="hint">No Refresh calls in scope right now.</p>`;
    }

    const risk = data.risk || {};
    set(
      "execRiskMeta",
      `${execInt(data.atRiskCount)} at risk (${execPct(data.atRiskCount, data.deviceCount)}% of fleet) · ${execInt(
        (data.coverage && data.coverage.staleBusinesses && data.coverage.staleBusinesses.length) || 0
      )} stale businesses`
    );
    const riskList = $("execRiskList");
    if (riskList) {
      const topBiz = (risk.topBusinesses || []).filter((b) => Number(b.atRiskCount || 0) > 0).slice(0, 4);
      const topDevices = (risk.topDevices || []).slice(0, 5);
      const bizBars = topBiz
        .map((b) => {
          const share = execPct(b.atRiskCount, Math.max(1, data.atRiskCount || 1));
          return `<div class="exec-bar-row">
            <span class="exec-bar-label">${esc(b.businessName)}</span>
            <span class="exec-bar-track"><i style="width:${Math.max(4, share)}%"></i></span>
            <span class="exec-bar-value">${execInt(b.atRiskCount)} · ${share}%</span>
          </div>`;
        })
        .join("");
      const deviceRows = topDevices
        .map(
          (d) => `<div class="exec-row">
            <div class="exec-row-main">
              <strong>${esc(d.deviceName)}</strong>
              <span>${esc(d.businessName)} · ${esc(String(d.call || "").toUpperCase())} · GLOW ${esc(
                d.glowScore != null ? d.glowScore : "—"
              )}</span>
            </div>
            <div class="exec-row-side">
              <a class="exec-row-link" href="${esc(execBizHref(d.businessId))}">Open fleet</a>
            </div>
          </div>`
        )
        .join("");
      riskList.innerHTML = (bizBars ? `<div class="exec-bars">${bizBars}</div>` : "") + (deviceRows || `<p class="hint">No at-risk devices.</p>`);
    }

    const coverage = data.coverage || {};
    const coverageBox = $("execCoverage");
    if (coverageBox) {
      const stale = coverage.staleBusinesses || [];
      const undeployed = coverage.undeployedBusinesses || [];
      const stat = (label, value, hint, cls = "") =>
        `<div class="exec-coverage-stat${cls}"><span>${esc(label)}</span><strong>${execInt(value)}</strong><em>${esc(
          hint
        )}</em></div>`;
      const names = (list, label) =>
        list.length
          ? `<p class="exec-coverage-note">${label}: ${list
              .slice(0, 4)
              .map((b) => esc(b.businessName))
              .join(" · ")}</p>`
          : "";
      coverageBox.innerHTML =
        stat("Stale 7d+", stale.length, "No check-in for 7+ days", stale.length ? " is-warn" : "") +
        stat("Not deployed", undeployed.length, "No devices enrolled", undeployed.length ? " is-warn" : "") +
        stat("Non-compliant", coverage.complianceNoncompliant, "complianceState not compliant", coverage.complianceNoncompliant ? " is-warn" : "") +
        stat("Low battery", coverage.lowBattery, "Battery under 70%", coverage.lowBattery ? " is-warn" : "") +
        stat("Quiet 7d+", coverage.quietDevices, "Devices with no recent check-in", coverage.quietDevices ? " is-warn" : "") +
        stat("Flagged", (data.attention || []).length, "Any attention reason") +
        names(stale, "Stale") +
        names(undeployed, "Not deployed");
    }

    const mix = $("execMix");
    if (mix) {
      const byCall = data.byCall || {};
      const order = ["keep", "repair", "redeploy", "refresh", "recycle", "ghost"];
      const labels = data.callLabels || {};
      set("execMixMeta", `Keep / Repair / Redeploy / Refresh / Recycle / Ghost · ${execInt(data.deviceCount)} devices`);
      mix.innerHTML = order
        .map((call) => {
          const n = Number(byCall[call] || 0);
          const pct = execPct(n, data.deviceCount);
          return `<div class="exec-bar-row">
            <span class="exec-bar-label">${esc(labels[call] || call)}</span>
            <span class="exec-bar-track exec-bar-${esc(call)}"><i style="width:${n ? Math.max(3, pct) : 0}%"></i></span>
            <span class="exec-bar-value">${execInt(n)} · ${pct}%</span>
          </div>`;
        })
        .join("");
    }

    const body = document.querySelector("#execBizTable tbody");
    if (body) {
      const rows = data.businesses || [];
      body.innerHTML = rows.length
        ? rows
            .map(
              (b) => `<tr>
                <td><a class="exec-biz-link" href="${esc(execBizHref(b.businessId))}">${esc(b.businessName)}</a></td>
                <td>${execInt(b.deviceCount)}</td>
                <td>${esc(b.avgGlowScore != null ? b.avgGlowScore : "—")}</td>
                <td>${execInt(b.atRiskCount)}</td>
                <td>${execMoney(b.plannedSpend)}</td>
                <td>${execMoney(b.savingsVsReplaceAll)}</td>
                <td><span class="exec-status is-${esc(b.status)}">${esc(b.statusLabel)}</span></td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="7">No businesses in scope.</td></tr>`;
    }
  }

  function execAnswerHtml(answer) {
    if (!answer) return "";
    const highlights = (answer.highlights || [])
      .map(
        (h) => `<div class="exec-answer-kpi"><span>${esc(h.label)}</span><strong>${esc(h.value)}</strong><em>${esc(
          h.detail || ""
        )}</em></div>`
      )
      .join("");
    const bullets = (answer.bullets || []).length
      ? `<ul class="exec-answer-list">${answer.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
      : "";
    const links = (answer.links || []).map((l) => execActionButton(l.label, l.href)).join("");
    const suggestions = (answer.suggestedActions || []).map(execSuggestionHtml).join("");
    const audit = answer.audit
      ? answer.audit.recorded
        ? `<span class="exec-audit is-ok">Audited · read-only</span>`
        : `<span class="exec-audit">Read-only</span>`
      : `<span class="exec-audit">Read-only</span>`;
    return `<div class="exec-answer">
      <div class="exec-answer-head">
        <strong>${esc(answer.title || "Answer")}</strong>
        ${audit}
      </div>
      <p class="exec-answer-text">${esc(answer.answer || "")}</p>
      ${highlights ? `<div class="exec-answer-kpis">${highlights}</div>` : ""}
      ${bullets}
      ${links ? `<div class="exec-answer-links">${links}</div>` : ""}
      ${suggestions ? `<div class="exec-answer-suggest">${suggestions}</div>` : ""}
      ${answer.sources ? `<p class="exec-answer-source">${esc(answer.sources.join(" "))}</p>` : ""}
    </div>`;
  }

  async function askExecutive(question, { kpi = "" } = {}) {
    const q = String(question || "").trim();
    const log = $("execAskLog");
    if (!q || !log || execAskBusy) return;
    bindExecutiveUi();
    execAskBusy = true;
    execHasAsked = true;
    const btn = $("execAskSubmit");
    if (btn) btn.disabled = true;
    const pending = document.createElement("div");
    const userBubble = document.createElement("div");
    userBubble.className = "exec-msg is-user";
    userBubble.textContent = q;
    pending.className = "exec-msg is-ai is-pending";
    pending.textContent = "Reading your live fleet data…";
    log.hidden = false;
    if (!log.querySelector(".exec-msg")) log.innerHTML = "";
    log.appendChild(userBubble);
    log.appendChild(pending);
    log.scrollTop = log.scrollHeight;
    try {
      const answer = await api("/api/partner/ask", {
        method: "POST",
        body: JSON.stringify({ question: q, kpi: kpi || undefined }),
      });
      pending.classList.remove("is-pending");
      pending.innerHTML = execAnswerHtml(answer);
    } catch (err) {
      pending.classList.remove("is-pending");
      pending.classList.add("is-error");
      pending.textContent = String(err.message || err || "Ask AI could not answer that right now.");
    } finally {
      execAskBusy = false;
      if (btn) btn.disabled = false;
      log.scrollTop = log.scrollHeight;
      $("execAskInput")?.focus();
    }
  }

  function deploySourceRows() {
    if (bizRows.length) return bizRows;
    return businessesCache.map((b) => ({
      businessId: b.business_id,
      businessName: b.business_name || "Business",
      deviceCount: null,
      loading: true,
    }));
  }

  function deployStatusRank(r) {
    const key = bizStatus(r).key;
    return { none: 0, stale: 1, collecting: 2, ready: 3 }[key] ?? 4;
  }

  function skyPagerHtml(kind, page, total, size) {
    if (!total) return "";
    const pages = Math.max(1, Math.ceil(total / size));
    if (pages <= 1) return `<span class="sky-pager-info">Showing all ${total}</span>`;
    const safePage = Math.min(Math.max(1, page), pages);
    const start = (safePage - 1) * size + 1;
    const end = Math.min(total, safePage * size);
    const nums = [];
    if (pages <= 7) {
      for (let i = 1; i <= pages; i += 1) nums.push(i);
    } else {
      nums.push(1);
      if (safePage > 4) nums.push("…");
      const from = Math.max(2, safePage - 1);
      const to = Math.min(pages - 1, safePage + 1);
      for (let i = from; i <= to; i += 1) nums.push(i);
      if (safePage < pages - 3) nums.push("…");
      nums.push(pages);
    }
    const btn = (label, target, disabled, current) =>
      `<button type="button" data-page-kind="${kind}" data-page="${target}"${current ? ' aria-current="page"' : ""}${disabled ? " disabled" : ""}>${label}</button>`;
    return `<span class="sky-pager-info">Showing ${start}–${end} of ${total}</span>
      <div class="sky-pager-btns">
        ${btn("Prev", safePage - 1, safePage <= 1)}
        ${nums
          .map((n) =>
            n === "…" ? `<span class="sky-pager-ellipsis" aria-hidden="true">…</span>` : btn(n, n, false, n === safePage)
          )
          .join("")}
        ${btn("Next", safePage + 1, safePage >= pages)}
      </div>`;
  }

  function filteredDeployRows() {
    const q = ($("deploySearch")?.value || "").trim().toLowerCase();
    const filter = $("deployFilter")?.value || "";
    const sort = $("deploySort")?.value || "deploy";
    let rows = deploySourceRows().map((r) => ({ ...r, status: bizStatus(r) }));
    if (q) rows = rows.filter((r) => String(r.businessName || r.business_id || "").toLowerCase().includes(q));
    if (filter) rows = rows.filter((r) => r.status.key === filter);
    const cmp = {
      deploy: (a, b) => deployStatusRank(a) - deployStatusRank(b) || a.businessName.localeCompare(b.businessName),
      name: (a, b) => a.businessName.localeCompare(b.businessName),
      devices: (a, b) =>
        Number(b.deviceCount || 0) - Number(a.deviceCount || 0) ||
        a.businessName.localeCompare(b.businessName),
      recent: (a, b) =>
        (Date.parse(b.lastCheckIn || 0) || 0) - (Date.parse(a.lastCheckIn || 0) || 0) ||
        a.businessName.localeCompare(b.businessName),
    };
    return rows.sort(cmp[sort] || cmp.deploy);
  }

  function paintDeployMetrics() {
    const box = $("deployMetrics");
    if (!box) return;
    const rows = deploySourceRows();
    if (!businessesLoaded || !rows.length) {
      box.innerHTML = "";
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const loading = rows.every((r) => r.loading);
    const total = rows.length;
    const devices = loading ? "…" : rows.reduce((sum, r) => sum + Number(r.deviceCount || 0), 0);
    const notDeployed = loading ? "…" : rows.filter((r) => Number(r.deviceCount || 0) === 0).length;
    const stale = loading ? "…" : rows.filter((r) => bizStatus(r).key === "stale").length;
    const notDeployedSub = loading
      ? "Checking accounts…"
      : notDeployed === 0
        ? "Every account has devices"
        : "No devices enrolled yet";
    const staleSub = loading
      ? "Checking check-ins…"
      : stale === 0
        ? "All check-ins recent"
        : "No check-in in a week or more";
    box.innerHTML = `
      <div class="sky-acct-kpi"><span class="sky-acct-kpi-l">Accounts</span><strong class="sky-acct-kpi-v">${total}</strong><span class="sky-acct-kpi-sub">Client businesses</span></div>
      <div class="sky-acct-kpi"><span class="sky-acct-kpi-l">Devices enrolled</span><strong class="sky-acct-kpi-v">${devices}</strong><span class="sky-acct-kpi-sub">Across all businesses</span></div>
      <div class="sky-acct-kpi${!loading && notDeployed > 0 ? " is-warn" : ""}"><span class="sky-acct-kpi-l">Awaiting deploy</span><strong class="sky-acct-kpi-v">${notDeployed}</strong><span class="sky-acct-kpi-sub">${notDeployedSub}</span></div>
      <div class="sky-acct-kpi${!loading && stale > 0 ? " is-warn" : ""}"><span class="sky-acct-kpi-l">Stale 7d+</span><strong class="sky-acct-kpi-v">${stale}</strong><span class="sky-acct-kpi-sub">${staleSub}</span></div>`;
  }

  function paintDeployTable() {
    const body = $("enrollDeployBody");
    if (!body) return;
    const source = deploySourceRows();
    const shown = $("deployShown");
    const pager = $("deployPager");
    if (!businessesLoaded) {
      body.innerHTML = `<tr><td colspan="5" class="deploy-empty">Loading accounts…</td></tr>`;
      if (shown) shown.textContent = "";
      if (pager) pager.innerHTML = "";
      return;
    }
    if (!source.length) {
      const msg = businessesError
        ? esc(businessesError)
        : `No accounts yet. Add a business first, then deploy the agent.
          <button type="button" class="btn lime deploy-empty-add" data-onboard-add data-telemetry="deploy_empty_add_business">+ Add business</button>`;
      body.innerHTML = `<tr><td colspan="5" class="deploy-empty">${msg}</td></tr>`;
      if (shown) shown.textContent = "";
      if (pager) pager.innerHTML = "";
      return;
    }
    const rows = filteredDeployRows();
    const pages = Math.max(1, Math.ceil(rows.length / DEPLOY_PAGE_SIZE));
    if (deployPage > pages) deployPage = pages;
    if (deployPage < 1) deployPage = 1;
    const slice = rows.slice((deployPage - 1) * DEPLOY_PAGE_SIZE, deployPage * DEPLOY_PAGE_SIZE);
    if (shown) shown.textContent = `${rows.length} of ${source.length}`;
    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="5" class="deploy-empty">No accounts match these filters.</td></tr>`;
    } else {
      body.innerHTML = slice
        .map((r) => {
          const id = r.businessId || r.business_id || "";
          const name = r.businessName || r.business_name || "Business";
          const status = r.status || bizStatus(r);
          const checkIn = r.loading ? "…" : sinceText(r.lastCheckIn);
          const canDeploy = r.canDeploy !== false;
          const action = r.loading
            ? ""
            : canDeploy
              ? `<button type="button" class="btn lime" data-deploy="${esc(id)}">Deploy</button>`
              : `<span class="hint">No deploy access</span>`;
          return `<tr class="sky-deploy-line">
            <td class="deploy-biz"><a href="${appFleetHref(id)}">${esc(name)}</a></td>
            <td class="num">${r.loading ? "…" : esc(r.deviceCount ?? 0)}</td>
            <td>${r.loading ? "…" : `<span class="biz-status s-${esc(status.key)}" title="${esc(status.label)}">${esc(status.label)}</span>`}</td>
            <td class="deploy-checkin">${esc(checkIn)}</td>
            <td class="col-actions">${action}</td>
          </tr>`;
        })
        .join("");
    }
    if (pager) pager.innerHTML = skyPagerHtml("deploy", deployPage, rows.length, DEPLOY_PAGE_SIZE);
  }

  function renderDeployPage() {
    paintDeployMetrics();
    paintDeployTable();
  }

  function enrollStatusOf(k) {
    return k.status || (k.revoked_at ? "revoked" : k.expired ? "expired" : "active");
  }

  function keyLimitLabel(k) {
    const max = Number((k && k.max_uses) || 0);
    if (max <= 0) return "Unlimited";
    if (max === 1) return "One-time";
    return `${max} devices`;
  }

  function businessNameById(id) {
    const hit =
      businessesCache.find((b) => b.business_id === id) ||
      bizRows.find((r) => r.businessId === id);
    return (hit && (hit.business_name || hit.businessName)) || id || "Business";
  }

  function paintMintKeysMetrics() {
    const box = $("mintKeysMetrics");
    if (!box) return;
    const keys = enrollKeysCache || [];
    if (!keys.length) {
      box.innerHTML = "";
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const active = keys.filter((k) => enrollStatusOf(k) === "active").length;
    const expired = keys.filter((k) => enrollStatusOf(k) === "expired").length;
    const revoked = keys.filter((k) => enrollStatusOf(k) === "revoked").length;
    const joins = keys.reduce((sum, k) => sum + Number(k.use_count || 0), 0);
    box.innerHTML = `
      <div class="sky-acct-kpi"><span class="sky-acct-kpi-l">Active keys</span><strong class="sky-acct-kpi-v">${active}</strong><span class="sky-acct-kpi-sub">Can join new devices</span></div>
      <div class="sky-acct-kpi"><span class="sky-acct-kpi-l">Expired</span><strong class="sky-acct-kpi-v">${expired}</strong><span class="sky-acct-kpi-sub">Past their expiry window</span></div>
      <div class="sky-acct-kpi"><span class="sky-acct-kpi-l">Revoked</span><strong class="sky-acct-kpi-v">${revoked}</strong><span class="sky-acct-kpi-sub">Manually stopped</span></div>
      <div class="sky-acct-kpi"><span class="sky-acct-kpi-l">Total joins</span><strong class="sky-acct-kpi-v">${joins}</strong><span class="sky-acct-kpi-sub">Devices joined with these keys</span></div>`;
  }

  function paintMintKeysBizOptions() {
    const sel = $("mintKeysBiz");
    if (!sel) return;
    const current = sel.value;
    const ids = [...new Set(enrollKeysCache.map((k) => k.business_id).filter(Boolean))];
    const options = ids
      .map((id) => ({ id, name: businessNameById(id) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    sel.innerHTML =
      `<option value="">All businesses</option>` +
      options.map((o) => `<option value="${esc(o.id)}">${esc(o.name)}</option>`).join("");
    if (current && ids.includes(current)) sel.value = current;
  }

  function filteredMintKeys() {
    const q = ($("mintKeysSearch")?.value || "").trim().toLowerCase();
    const status = $("mintKeysStatus")?.value || "";
    const hideRevoked = $("mintKeysHideRevoked")?.checked !== false;
    const biz = $("mintKeysBiz")?.value || "";
    const sort = $("mintKeysSort")?.value || "newest";
    let rows = enrollKeysCache.map((k) => {
      const st = enrollStatusOf(k);
      const name = businessNameById(k.business_id);
      return { ...k, _status: st, _bizName: name };
    });
    if (q) {
      rows = rows.filter((k) =>
        [k.label, k.key_code, k.key_prefix, k._bizName, k.business_id].some((v) =>
          String(v || "").toLowerCase().includes(q)
        )
      );
    }
    if (status) rows = rows.filter((k) => k._status === status);
    // Revoked keys clutter the ledger; hide them by default unless the user
    // explicitly filtered to Revoked.
    if (hideRevoked && status !== "revoked") rows = rows.filter((k) => k._status !== "revoked");
    if (biz) rows = rows.filter((k) => k.business_id === biz);
    const expiryValue = (k) => {
      const t = Date.parse(k.expires_at || 0);
      return Number.isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
    };
    const createdValue = (k) => Date.parse(k.created_at || 0) || 0;
    const cmp = {
      newest: (a, b) => createdValue(b) - createdValue(a),
      expires: (a, b) => {
        const rank = (k) => (k._status === "active" ? 0 : 1);
        return rank(a) - rank(b) || expiryValue(a) - expiryValue(b);
      },
      uses: (a, b) => Number(b.use_count || 0) - Number(a.use_count || 0) || createdValue(b) - createdValue(a),
      business: (a, b) => a._bizName.localeCompare(b._bizName) || createdValue(b) - createdValue(a),
    };
    return rows.sort(cmp[sort] || cmp.newest);
  }

  function paintMintKeysTable() {
    const body = $("enrollBody");
    if (!body) return;
    const pager = $("mintKeysPager");
    const shown = $("mintKeysShown");
    const all = enrollKeysCache.length;
    const rows = filteredMintKeys();
    // Drop any selected ids that are no longer present (deleted/revoked elsewhere).
    const liveIds = new Set(enrollKeysCache.map((k) => String(k.id)));
    [...mintKeysSelected].forEach((id) => {
      if (!liveIds.has(id)) mintKeysSelected.delete(id);
    });
    const pages = Math.max(1, Math.ceil(rows.length / MINT_KEYS_PAGE_SIZE));
    if (mintKeysPage > pages) mintKeysPage = pages;
    if (mintKeysPage < 1) mintKeysPage = 1;
    const slice = rows.slice((mintKeysPage - 1) * MINT_KEYS_PAGE_SIZE, mintKeysPage * MINT_KEYS_PAGE_SIZE);
    if (shown) shown.textContent = all ? `${rows.length} of ${all}` : "";
    const syncBulkBar = () => {
      const bar = $("mintKeysBulkBar");
      const countEl = $("mintKeysSelectedCount");
      const revokeBtn = $("mintKeysBulkRevoke");
      const removeBtn = $("mintKeysBulkRemove");
      const selectAll = $("mintKeysSelectAll");
      const selectedVisible = slice.filter((k) => mintKeysSelected.has(String(k.id)));
      if (selectAll) {
        selectAll.disabled = !slice.length;
        selectAll.checked = slice.length > 0 && selectedVisible.length === slice.length;
        selectAll.indeterminate = selectedVisible.length > 0 && selectedVisible.length < slice.length;
      }
      const n = mintKeysSelected.size;
      if (bar) bar.hidden = n === 0;
      if (countEl) countEl.textContent = `${n} selected`;
      if (revokeBtn) {
        const revocable = enrollKeysCache.filter(
          (k) => mintKeysSelected.has(String(k.id)) && enrollStatusOf(k) !== "revoked"
        ).length;
        revokeBtn.disabled = revocable === 0;
      }
      if (removeBtn) removeBtn.disabled = n === 0;
    };
    if (!all) {
      body.innerHTML = `<tr><td colspan="10" class="deploy-empty">No join keys minted yet. Open <strong>Deploy agents</strong>, then choose a business and mint a key.</td></tr>`;
      if (pager) pager.innerHTML = "";
      mintKeysSelected.clear();
      syncBulkBar();
      return;
    }
    if (!rows.length) {
      const hiddenRevoked = $("mintKeysHideRevoked")?.checked ? enrollKeysCache.filter((k) => enrollStatusOf(k) === "revoked").length : 0;
      body.innerHTML = `<tr><td colspan="10" class="deploy-empty">${
        hiddenRevoked
          ? `${hiddenRevoked} revoked key${hiddenRevoked === 1 ? " is" : "s are"} hidden. Uncheck <strong>Hide revoked</strong> to view or delete them.`
          : "No keys match these filters."
      }</td></tr>`;
      if (pager) pager.innerHTML = "";
      syncBulkBar();
      return;
    }
    body.innerHTML = slice
      .map((k) => {
        const statusName = k._status;
        const bizName = k._bizName;
        const label = k.label || "—";
        const keyCode = k.key_masked || k.key_code || (k.key_prefix ? `${k.key_prefix}…` : "");
        const expiresRaw = k.expires_at || "";
        const expires = expiresRaw ? expiresRaw.slice(0, 10) : "—";
        const usedRaw = k.last_used_at || "";
        const used = usedRaw ? usedRaw.slice(0, 10) : "Never";
        const maxUses = Number(k.max_uses || 0);
        const usesText = maxUses > 0 ? `${esc(k.use_count ?? 0)} / ${esc(maxUses)}` : esc(k.use_count ?? 0);
        const checked = mintKeysSelected.has(String(k.id)) ? " checked" : "";
        return `<tr class="sky-deploy-line mint-row${checked ? " is-selected" : ""}">
          <td class="mint-sel"><input type="checkbox" class="mint-row-check" data-mint-select="${esc(k.id)}" aria-label="Select ${esc(label)} key"${checked} /></td>
          <td class="mint-label" title="${esc(label)}">${esc(label)}</td>
          <td class="mint-biz" title="${esc(bizName)}">${esc(bizName)}</td>
          <td class="key-cell"><code title="${esc(keyCode)}">${esc(keyCode)}</code></td>
          <td><span class="key-status s-${esc(statusName)}">${esc(statusName)}</span></td>
          <td class="mint-limit">${esc(keyLimitLabel(k))}</td>
          <td class="mint-date" title="${esc(expiresRaw)}">${esc(expires)}</td>
          <td class="mint-date" title="${esc(usedRaw)}">${esc(used)}</td>
          <td class="num">${usesText}</td>
          <td class="col-actions">
            ${k.business_id ? `<button type="button" class="sky-row-btn" data-deploy="${esc(k.business_id)}">Open</button>` : ""}
            ${statusName === "active" ? `<button type="button" class="sky-row-btn is-danger" data-revoke-enroll="${esc(k.id)}">Revoke</button>` : ""}
            ${statusName === "revoked" ? `<button type="button" class="sky-row-btn is-danger" data-delete-enroll="${esc(k.id)}" title="Delete this revoked key permanently">Delete</button>` : ""}
          </td>
        </tr>`;
      })
      .join("");
    syncBulkBar();
    if (pager) pager.innerHTML = skyPagerHtml("mintkeys", mintKeysPage, rows.length, MINT_KEYS_PAGE_SIZE);
  }

  function paintMintKeysNav() {
    const badge = $("enrollKeyCount");
    if (!badge) return;
    const active = enrollKeysCache.filter((k) => enrollStatusOf(k) === "active").length;
    badge.textContent = String(active);
    badge.hidden = active === 0;
  }

  function paintMintKeys() {
    paintMintKeysMetrics();
    paintMintKeysBizOptions();
    paintMintKeysTable();
    paintMintKeysNav();
  }

  function roleLabel(role) {
    const r = String(role || "").trim();
    if (!r) return "—";
    return r.charAt(0).toUpperCase() + r.slice(1);
  }

  async function renderPeople() {
    const sel = $("peopleBiz");
    const membersBody = $("membersBody");
    const invitesBody = $("invitesBody");
    const catalog = $("rbacCatalog");
    if (!sel || !membersBody) return;
    function displayEmail(email) {
      const e = (email || "").trim();
      if (!e || e.endsWith("@getglowop.internal") || e.endsWith("@clerk.local")) return "Signed-in account";
      return e;
    }
    function displayName(name, email) {
      const n = (name || "").trim();
      if (n && n.toLowerCase() !== "partner") return n;
      const e = displayEmail(email);
      return e === "Signed-in account" ? "You" : e.split("@")[0];
    }

    if (!businessesCache.length) {
      sel.innerHTML = "";
      membersBody.innerHTML = `<p class="people-empty">Add a business first, then invite people.</p>`;
      if (invitesBody) invitesBody.innerHTML = "";
      return;
    }
    const prev = sel.value;
    sel.innerHTML = businessesCache
      .map(
        (b) =>
          `<option value="${esc(b.business_id)}">${esc(b.business_name || b.business_id)}</option>`
      )
      .join("");
    if (prev && businessesCache.some((b) => b.business_id === prev)) sel.value = prev;

    const businessId = sel.value;
    try {
      const data = await api(`/api/partner/members?businessId=${encodeURIComponent(businessId)}`);
      peopleCanManage = !!data.canManage;
      const roleEl = $("peopleMyRole");
      if (roleEl) roleEl.textContent = `Your role: ${roleLabel(data.myRole)}`;
      membersBody.innerHTML = (data.members || [])
        .map((m) => {
          const roleSelect = peopleCanManage
            ? `<select data-role-partner="${esc(m.partnerId)}" class="role-select" aria-label="Role">
                ${["owner", "admin", "operator", "viewer"]
                  .map(
                    (r) =>
                      `<option value="${r}" ${r === m.role ? "selected" : ""}>${roleLabel(r)}</option>`
                  )
                  .join("")}
              </select>`
            : `<span class="p-meta">${esc(roleLabel(m.role))}</span>`;
          const revokeBtn = peopleCanManage
            ? `<button type="button" class="btn ghost danger" data-revoke-member="${esc(
                m.partnerId
              )}">Remove</button>`
            : "";
          return `<div class="people-row">
            <span class="p-email" title="${esc(m.email || "")}">${esc(displayEmail(m.email))}</span>
            <span class="p-name">${esc(displayName(m.name, m.email))}</span>
            ${roleSelect}
            ${revokeBtn || "<span></span>"}
          </div>`;
        })
        .join("") || `<p class="people-empty">No members yet.</p>`;

      if (invitesBody) {
        invitesBody.innerHTML = (data.invitations || [])
          .map((inv) => {
            const revoke =
              peopleCanManage && inv.status === "pending"
                ? `<button type="button" class="btn ghost" data-revoke-invite="${esc(
                    inv.id
                  )}">Revoke</button>`
                : "<span></span>";
            return `<div class="people-row invite">
              <span class="p-email">${esc(inv.email)}</span>
              <span class="p-meta">${esc(roleLabel(inv.role))}</span>
              <span class="p-meta">${esc(inv.status)}</span>
              <span class="p-meta">${esc((inv.expiresAt || "").slice(0, 10))}</span>
              ${revoke}
            </div>`;
          })
          .join("") || `<p class="people-empty">No pending invites.</p>`;
      }

      if (catalog) {
        const cat = await api("/api/partner/rbac/catalog");
        catalog.innerHTML = (cat.permissions || [])
          .map(
            (p) =>
              `<div class="perm-item"><strong>${esc(p.permission)}</strong><span>${esc(
                (p.roles || []).join(" · ")
              )}</span></div>`
          )
          .join("") || `<p class="people-empty">No permissions listed.</p>`;
      }

      const inviteForm = $("inviteForm");
      if (inviteForm) {
        const controls = inviteForm.querySelectorAll("input, select, button");
        controls.forEach((el) => {
          el.disabled = !peopleCanManage;
        });
      }
    } catch (err) {
      membersBody.innerHTML = `<p class="people-empty">${esc(err.message || err)}</p>`;
    }
  }

  async function savedReportDocument(report) {
    const calls = new Set(report.calls || []);
    const filterDevices = (list) => (list || []).filter((d) => {
      if (!calls.size) return true;
      return calls.has(String(d.call_label || d.call || "keep").toLowerCase());
    });
    const needsCost =
      (report.sections || []).indexOf("costs") !== -1 || report.template === "costs";
    if (report.businessId) {
      const [summary, devices] = await Promise.all([
        api(`/api/summary?tenant=${encodeURIComponent(report.businessId)}`),
        api(`/api/devices?tenant=${encodeURIComponent(report.businessId)}`),
      ]);
      let cost = null;
      if (needsCost) {
        try {
          const data = await api(`/api/cost-structure?tenant=${encodeURIComponent(report.businessId)}`);
          cost = data.cost || null;
        } catch (_) {}
      }
      return {
        title: report.name,
        watermark: !!summary.reportWatermark,
        parts: report.sections,
        cost,
        sections: [{ name: report.name, summary, devices: filterDevices(devices.devices) }],
      };
    }
    const portfolio = await api("/api/partner/portfolio");
    const sections = await Promise.all((portfolio.businesses || []).map(async (b) => {
      const devices = await api(`/api/devices?tenant=${encodeURIComponent(b.businessId)}`);
      return {
        name: b.businessName || "Business",
        summary: {
          deviceCount: b.deviceCount,
          avgGlowScore: b.avgGlowScore,
          ghostCount: b.ghostCount,
          repairBeforeReplaceCount: b.repairCount,
        },
        devices: filterDevices(devices.devices),
      };
    }));
    let cost = null;
    if (needsCost) {
      try {
        cost = await api("/api/partner/cost-structure");
      } catch (_) {}
    }
    return {
      title: report.name,
      parts: report.sections,
      cost,
      kpis: {
        devices: portfolio.deviceCount,
        glow: portfolio.avgGlowScore,
        ghosts: portfolio.ghostCount,
        repair: portfolio.repairCount,
        kg: portfolio.manufacturingKgOnBooks,
        water: portfolio.glowOpGallons,
      },
      sections,
    };
  }

  /** Portfolio report hero mirrors the branded report cover. */
  function paintReportHero() {
    if (!$("partnerReportStats")) return;
    const set = (id, value) => {
      const el = $(id);
      if (el) el.textContent = value == null || value === "" ? "—" : String(value);
    };
    const p = portfolioCache;
    if (!p) {
      ["prAccounts", "prDevices", "prGlow", "prKeep", "prRisk", "prOp"].forEach((id) => set(id, "—"));
      return;
    }
    const by = p.byCall || {};
    const devices = Number(p.deviceCount || 0);
    const keep = p.healthyCount != null ? Number(p.healthyCount) : Number(by.keep || 0);
    const atRisk =
      p.atRiskCount != null
        ? Number(p.atRiskCount)
        : Number(by.repair || 0) + Number(by.redeploy || 0) + Number(by.refresh || 0) + Number(by.recycle || 0) + Number(by.ghost || 0);
    set("prAccounts", p.businessCount != null ? p.businessCount : businessesCache.length);
    set("prDevices", devices);
    set("prGlow", p.avgGlowScore != null ? p.avgGlowScore : "—");
    set("prKeep", keep);
    set("prRisk", atRisk);
    const opKg = Math.round(Number(p.glowOpKg != null ? p.glowOpKg : p.glowNextKg) || 0);
    set("prOp", `${opKg.toLocaleString("en-US")} kg`);
    $("prRisk")?.closest(".report-stat")?.classList.toggle("is-warn", atRisk > 0);
  }

  function renderReports() {
    paintReportHero();
    const root = $("glowReportLibrary");
    if (!root || !window.GlowReportLibrary) return;
    GlowReportLibrary.mount(root, {
      scope: "global",
      businessId: () => "",
      api,
      open: async (report) => {
        if (report.businessId) return;
        GlowReport.openPrint(await withReportWatermark(await savedReportDocument(report)));
      },
    });
  }

  let partnerCostCache = null;

  async function paintPartnerCostBrand() {
    const bar = $("partnerCostBrand");
    if (!bar) return;
    const brand = await partnerBrandDoc();
    if (!brand.name && !brand.logo) {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    bar.hidden = false;
    bar.innerHTML =
      (brand.logo ? `<img class="cost-brand-logo" src="${esc(brand.logo)}" alt="" />` : "") +
      `<span><em>Prepared by</em><strong>${esc(brand.name || "GLOW Ops")}</strong></span>`;
  }

  async function renderPartnerCosts() {
    const body = $("partnerCostBody");
    if (!body) return;
    paintPartnerCostBrand();
    body.innerHTML = `<p class="hint">Loading portfolio cost structure…</p>`;
    try {
      const cost = await api("/api/partner/cost-structure");
      partnerCostCache = cost;
      if (window.GlowCost) {
        GlowCost.render(body, cost, { scope: "partner" });
        body.querySelectorAll("[data-cost-go]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const go = btn.getAttribute("data-cost-go") || "deploy";
            setPView(go === "reporting" ? "reports" : "deploy");
          });
        });
      } else {
        body.innerHTML = `<p class="hint">Cost view failed to load.</p>`;
      }
    } catch (err) {
      partnerCostCache = null;
      body.innerHTML = `<p class="hint">${esc(err.message || err)}</p>`;
    }
  }

  const printPartnerCost = $("printPartnerCost");
  if (printPartnerCost) {
    printPartnerCost.addEventListener("click", async () => {
      try {
        if (!partnerCostCache) await renderPartnerCosts();
        if (!partnerCostCache || !window.GlowCost) return;
        const doc = await withReportWatermark(
          GlowCost.doc(partnerCostCache, {
            title: "Portfolio — Cost structure & budget",
            businessName: "Portfolio",
          })
        );
        GlowReport.openPrint(doc);
      } catch (err) {
        alert(String(err.message || err));
      }
    });
  }

  let analyzeSummaries = new Map();

  async function renderAnalyze() {
    const grid = $("analyzeGrid");
    if (!grid) return;
    const summary = $("analyzeSummary");
    const shown = $("analyzeShown");
    if (!businessesCache.length) {
      if (summary) summary.hidden = true;
      if (shown) shown.textContent = "";
      grid.innerHTML = `<p class="people-empty">Add a business first, then open its report here.</p>`;
      return;
    }
    if (summary) summary.hidden = false;
    const calls = [
      ["repair", "Repair"],
      ["ghost", "Ghosts"],
      ["recycle", "Recycle"],
      ["refresh", "Refresh"],
      ["redeploy", "Redeploy"],
      ["keep", "Keep"],
    ];
    grid.innerHTML = businessesCache
      .map((b) => {
        const fleet = appFleetHref(b.business_id);
        const settings = appFleetHref(b.business_id, { view: "settings" });
        const callLinks = calls
          .map(
            ([id, label]) =>
              `<a class="call-chip" href="${appFleetHref(b.business_id, { call: id })}">${label}</a>`
          )
          .join("");
        return `<article class="analyze-card" data-biz="${esc(b.business_id)}" data-biz-name="${esc((b.business_name || "Business").toLowerCase())}">
          <div class="analyze-card-top">
            <h3>${esc(b.business_name || "Business")}</h3>
            <div class="kpis" id="an-${esc(b.business_id)}"><span>Loading…</span></div>
          </div>
          <div class="analyze-actions">
            <a class="btn lime" href="${fleet}">Device report</a>
            <button type="button" class="btn ghost" data-print="${esc(b.business_id)}" data-biz-name="${esc(b.business_name || "Business")}">Print PDF</button>
            <a class="btn ghost" href="${settings}">Account settings</a>
          </div>
          <div class="analyze-calls">
            <span class="analyze-calls-label">Calls</span>
            <div class="call-chips">${callLinks}</div>
          </div>
        </article>`;
      })
      .join("");

    analyzeSummaries = new Map();
    await Promise.all(
      businessesCache.map(async (b) => {
        const slot = document.getElementById(`an-${b.business_id}`);
        if (!slot) return;
        try {
          const s = await api(`/api/summary?tenant=${encodeURIComponent(b.business_id)}`);
          analyzeSummaries.set(b.business_id, s);
          slot.innerHTML = `
            <div><span>Devices</span> <strong>${s.deviceCount ?? 0}</strong></div>
            <div><span class="glow-mark">Avg GLOW Score</span> <strong>${s.avgGlowScore ?? "—"}</strong></div>
            <div><span>Ghosts</span> <strong>${s.ghostCount ?? 0}</strong></div>
            <div><span>Repair</span> <strong>${s.repairBeforeReplaceCount ?? 0}</strong></div>`;
        } catch {
          slot.innerHTML = `<span>Could not load summary</span>`;
        }
      })
    );
    paintAnalyzeSummary();
    applyAnalyzeFilter();
  }

  function paintAnalyzeSummary() {
    const sum = $("analyzeSummary");
    if (!sum || sum.hidden) return;
    let devices = 0, glowSum = 0, glowN = 0, ghosts = 0, repair = 0;
    analyzeSummaries.forEach((s) => {
      devices += Number(s.deviceCount || 0);
      ghosts += Number(s.ghostCount || 0);
      repair += Number(s.repairBeforeReplaceCount || 0);
      if (s.avgGlowScore != null) { glowSum += Number(s.avgGlowScore); glowN += 1; }
    });
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set("anSumAccounts", String(businessesCache.length));
    set("anSumDevices", String(devices));
    set("anSumGlow", glowN ? (glowSum / glowN).toFixed(1) : "—");
    set("anSumGhosts", String(ghosts));
  }

  function applyAnalyzeFilter() {
    const grid = $("analyzeGrid");
    const shown = $("analyzeShown");
    const input = $("analyzeSearch");
    if (!grid) return;
    const q = (input?.value || "").trim().toLowerCase();
    let visible = 0;
    grid.querySelectorAll(".analyze-card").forEach((card) => {
      const name = card.getAttribute("data-biz-name") || "";
      const on = !q || name.includes(q);
      card.hidden = !on;
      if (on) visible += 1;
    });
    if (shown) shown.textContent = q ? `${visible} of ${businessesCache.length}` : `${businessesCache.length} businesses`;
  }

  $("analyzeSearch")?.addEventListener("input", applyAnalyzeFilter);

  async function refresh() {
    const status = $("addBizStatus");
    try {
      const biz = await api("/api/partner/businesses");
      businessesCache = biz.businesses || [];
      businessesLoaded = true;
      businessesError = "";
      if ($("bizCount")) $("bizCount").textContent = String(businessesCache.length);
      loadBizRows();
      if (status && status.textContent.indexOf("Could not load accounts") === 0) status.textContent = "";
    } catch (err) {
      businessesLoaded = true;
      businessesError = String(err.message || err);
      if ($("bizCount")) $("bizCount").textContent = "!";
      if (status) status.textContent = "Could not load accounts. " + businessesError;
      renderBizGrid();
    }
    try {
      const keys = await api("/api/partner/mcp-keys");
      mcpBusinessesCache = Array.isArray(keys.businesses) ? keys.businesses : [];
      const active = (keys.keys || []).filter((k) => !k.revoked_at);
      if ($("keyCount")) $("keyCount").textContent = String(active.length);
      const keysBody = $("keysBody");
      if (keysBody) {
        keysBody.innerHTML = (keys.keys || [])
          .map((k) => {
            const revoked = !!k.revoked_at;
            const permission = String(k.scopes || "read").toLowerCase() === "full" ? "Full access" : "Read only";
            const selected = Array.isArray(k.businessIds) ? k.businessIds : [];
            const accountsLabel =
              String(k.accountScope || "all").toLowerCase() === "selected"
                ? selected
                    .map((id) => mcpBusinessesCache.find((b) => b.id === id)?.name || id)
                    .join(", ") || "Selected accounts"
                : "All accounts";
            return `<tr>
          <td class="cell-clip" title="${esc(k.label)}">${esc(k.label)}</td>
          <td class="cell-clip" title="${esc(k.key_prefix)}…"><code>${esc(k.key_prefix)}…</code></td>
          <td class="cell-clip">${esc(permission)}</td>
          <td class="cell-clip" title="${esc(accountsLabel)}">${esc(accountsLabel)}</td>
          <td class="cell-clip">${esc((k.created_at || "").slice(0, 10))}</td>
          <td class="cell-clip">${esc((k.last_used_at || "—").toString().slice(0, 10))}</td>
          <td class="biz-row-actions">${
            revoked
              ? "<em>revoked</em>"
              : `<button type="button" class="btn ghost danger" data-revoke="${esc(k.id)}">Revoke</button>`
          }</td>
        </tr>`;
          })
          .join("");
      }
      paintMcpBusinessPicker();
    } catch (err) {
      if ($("keyCount")) $("keyCount").textContent = "!";
    }
    try {
      const enroll = await api("/api/partner/enrollment-keys");
      enrollKeysCache = enroll.keys || [];
      paintMintKeys();
    } catch (_) {}

    if ($("pviewHome")?.dataset.active === "true") renderHome();
    if ($("pviewAnalyze")?.dataset.active === "true") {
      renderAnalyze();
      renderReports();
    }
    if ($("pviewPeople")?.dataset.active === "true") renderPeople();
  }

  // ---- Businesses grid ----
  let bizRows = [];
  let portfolioCache = null;
  let enrollKeysCache = [];
  let mintKeysSelected = new Set();
  let deployPage = 1;
  let mintKeysPage = 1;
  const DEPLOY_PAGE_SIZE = 25;
  const MINT_KEYS_PAGE_SIZE = 25;
  let bizLayout = localStorage.getItem("glowops.bizLayout") || "table";
  const pins = new Set(JSON.parse(localStorage.getItem("glowops.bizPins") || "[]"));
  const DAY = 86400000;

  function bizStatus(b) {
    const last = b.lastCheckIn ? Date.parse(b.lastCheckIn) : 0;
    if (!b.deviceCount && !last) return { key: "none", label: "Not deployed" };
    if (last && Date.now() - last > 7 * DAY) {
      return { key: "stale", label: `Stale · quiet ${Math.floor((Date.now() - last) / DAY)} days` };
    }
    const first = b.firstCheckIn ? Date.parse(b.firstCheckIn) : last || Date.now();
    const day = Math.max(1, Math.floor((Date.now() - first) / DAY) + 1);
    if (day < 30) return { key: "collecting", label: `Collecting · day ${day} of 30` };
    return { key: "ready", label: "Report ready" };
  }

  function sinceText(iso) {
    if (!iso) return "never";
    const mins = Math.floor((Date.now() - Date.parse(iso)) / 60000);
    if (mins < 60) return `${Math.max(1, mins)}m ago`;
    if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
    return `${Math.floor(mins / 1440)}d ago`;
  }

  function paintAccountsStrip(p, { paintRisk = true } = {}) {
    const set = (id, value) => {
      const el = $(id);
      if (el) el.textContent = value == null || value === "" ? "—" : String(value);
    };
    if (!p) {
      ["stripAccounts", "stripDevices", "stripGlow", "stripGhosts", "stripRepair", "stripRisk", "stripHealthy"].forEach(
        (id) => set(id, "—")
      );
      const glowHint = $("overviewGlowHint");
      if (glowHint) glowHint.textContent = "Across enrolled devices";
      if (paintRisk) paintAtRisk([], 0);
      paintOverviewBizList(null);
      paintOverviewBoard(null);
      paintAccountsNext();
      paintReportHero();
      return;
    }
    const devices = Number(p.deviceCount || 0);
    const atRisk = Number(
      p.atRiskCount != null ? p.atRiskCount : (p.atRisk || []).length || 0
    );
    const healthy =
      p.healthyCount != null
        ? Number(p.healthyCount)
        : Math.max(0, devices - atRisk);
    set("stripAccounts", p.businessCount ?? businessesCache.length);
    set("stripDevices", devices);
    set("stripGlow", p.avgGlowScore ?? "—");
    set("stripGhosts", p.ghostCount ?? 0);
    set("stripRepair", p.repairCount ?? 0);
    set("stripRisk", atRisk);
    set("stripHealthy", healthy);
    const glowHint = $("overviewGlowHint");
    if (glowHint) {
      glowHint.textContent = devices
        ? `Across ${devices} enrolled device${devices === 1 ? "" : "s"}`
        : "No enrolled devices yet";
    }
    if (paintRisk) paintAtRisk(Array.isArray(p.atRisk) ? p.atRisk : [], atRisk);
    paintOverviewBizList(p);
    paintOverviewBoard(p);
    paintAccountsNext();
    paintReportHero();
  }

  function paintOverviewBoard(p) {
    const calls = p && p.byCall ? p.byCall : {};
    const order = [
      ["keep", "Keep", "#3d9a62"],
      ["repair", "Repair", "#e0a106"],
      ["redeploy", "Redeploy", "#5b8def"],
      ["refresh", "Refresh", "#8b6ccf"],
      ["recycle", "Recycle", "#d64545"],
      ["ghost", "Ghost", "#8b919a"],
    ];
    const counts = order.map(([key, label, color]) => ({
      key,
      label,
      color,
      n: Number(calls[key] || 0),
    }));
    const max = Math.max(1, ...counts.map((row) => row.n));
    const devices = Number((p && p.deviceCount) || 0);
    const keep = counts[0].n;
    const set = (id, value) => {
      const el = $(id);
      if (el) el.textContent = value == null || value === "" ? "" : String(value);
    };
    set("stripKeep", p ? keep : "—");
    set("stripDevicesFoot", p ? devices : "—");
    const pct = (n) => (devices ? Math.round((n / devices) * 100) : 0);
    set("stripHealthyDelta", p && devices ? `${pct(Number(p.healthyCount || keep))}%` : "");
    set("stripRiskDelta", p && devices ? `${pct(Number(p.atRiskCount || 0))}%` : "");
    set("stripGlowDelta", p && p.avgGlowScore != null ? "0–100" : "");
    set("stripDevicesDelta", p ? "live" : "");
    set("stripAccountsDelta", p ? "now" : "");
    const bars = $("overviewCallBars");
    if (bars) {
      bars.innerHTML = counts
        .map(
          (row) => `<div class="sky-hbar">
            <span>${esc(row.label)}</span>
            <i><b style="width:${Math.round((row.n / max) * 100)}%;background:${row.color}"></b></i>
            <strong>${esc(row.n)}</strong>
          </div>`
        )
        .join("");
    }
    const cols = $("overviewCallCols");
    if (cols) {
      cols.innerHTML = counts
        .map((row) => {
          const h = Math.max(8, Math.round((row.n / max) * 100));
          return `<div class="sky-vbar">
            <b style="height:${h}%;background:${row.n ? row.color : "#e6e8ee"}"></b>
            <span>${esc(row.label)}</span>
            <em>${esc(row.n)}</em>
          </div>`;
        })
        .join("");
    }
    const depList = $("overviewDeployTypes");
    if (depList) {
      const counts = { Windows: 0, macOS: 0, Linux: 0, Other: 0 };
      const allDevs = [];
      if (Array.isArray(p?.devices)) allDevs.push(...p.devices);
      else if (Array.isArray(p?.businesses)) {
        p.businesses.forEach((b) => {
          if (Array.isArray(b.devices)) allDevs.push(...b.devices);
        });
      }
      if (allDevs.length) {
        allDevs.forEach((d) => {
          const raw = String(d.os || d.os_name || d.platform || d.osFamily || "").toLowerCase();
          if (raw.includes("win")) counts.Windows += 1;
          else if (raw.includes("mac") || raw.includes("darwin") || raw.includes("osx")) counts.macOS += 1;
          else if (raw.includes("linux") || raw.includes("ubuntu") || raw.includes("debian") || raw.includes("fedora")) counts.Linux += 1;
          else counts.Other += 1;
        });
      } else {
        const total = Number(p?.deviceCount ?? p?.totalDevices ?? 0);
        if (total > 0) counts.Windows = total;
      }
      const rows = [
        { label: "Windows Agent", count: counts.Windows },
        { label: "macOS Agent", count: counts.macOS },
        { label: "Linux Agent", count: counts.Linux },
      ];
      if (counts.Other > 0) rows.push({ label: "Other / MDM", count: counts.Other });
      depList.innerHTML = rows
        .map(
          (r) => `<li class="sky-deploy-row">
            <span>${esc(r.label)}</span>
            <strong>${esc(r.count)}</strong>
          </li>`
        )
        .join("");
    }
  }

  /** Guided next step when accounts need deploy (Nielsen: recognition + help users recover). */
  function paintAccountsNext() {
    const box = $("accountsNext");
    const title = $("accountsNextTitle");
    const text = $("accountsNextText");
    const actions = $("accountsNextActions");
    if (!box || !title || !text || !actions) return;
    if (!businessesLoaded || !bizRows.length) {
      box.hidden = true;
      return;
    }
    const undeployed = bizRows.filter((r) => !r.loading && Number(r.deviceCount || 0) === 0);
    const stale = bizRows.filter((r) => !r.loading && (r.status?.key === "stale" || bizStatus(r).key === "stale"));
    if (undeployed.length) {
      const first = undeployed[0];
      title.textContent = undeployed.length === 1 ? "Next: deploy this account" : `Next: deploy ${undeployed.length} accounts`;
      text.textContent =
        undeployed.length === 1
          ? `${first.businessName} has no devices yet. Mint a join key or connect Intune from Deploy.`
          : `${undeployed.length} businesses still have 0 devices. Start with ${first.businessName}.`;
      actions.innerHTML = `
        <button type="button" class="btn lime" data-telemetry="accounts_next_deploy" data-deploy="${esc(first.businessId)}">Deploy ${esc(first.businessName)}</button>
        <button type="button" class="btn ghost" data-telemetry="accounts_next_open" data-href="${appFleetHref(first.businessId)}">Open devices</button>`;
      box.hidden = false;
      return;
    }
    if (stale.length) {
      const first = stale[0];
      title.textContent = "Next: refresh stale inventory";
      text.textContent = `${first.businessName} looks stale. Open the business and sync Intune or confirm agents are checking in.`;
      actions.innerHTML = `
        <button type="button" class="btn lime" data-telemetry="accounts_next_stale" data-href="${appFleetHref(first.businessId)}">Open ${esc(first.businessName)}</button>`;
      box.hidden = false;
      return;
    }
    box.hidden = true;
  }

  function attentionCount(r) {
    const by = r.byCall || {};
    return ["ghost", "repair", "recycle", "refresh", "redeploy"].reduce(
      (sum, key) => sum + Number(by[key] || 0),
      0
    );
  }

  function callMix(r) {
    const by = r.byCall || {};
    const parts = ["keep", "repair", "redeploy", "refresh", "recycle", "ghost"]
      .map((key) => ({ key, n: Number(by[key] || 0) }))
      .filter((row) => row.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 3)
      .map((row) => `${row.n} ${row.key}`);
    return parts.join(" · ") || "—";
  }

  async function loadBizRows({ paintRisk = true } = {}) {
    const grid = $("bizList");
    bizRows = businessesCache.map((b) => ({
      businessId: b.business_id,
      businessName: b.business_name || "Business",
      deviceCount: 0,
      loading: true,
    }));
    if (grid) renderBizGrid();
    try {
      const p = await api("/api/partner/portfolio");
      portfolioCache = p;
      paintAccountsStrip(p, { paintRisk });
      const byId = new Map((p.businesses || []).map((r) => [r.businessId, r]));
      bizRows = bizRows.map((r) => ({ ...r, ...(byId.get(r.businessId) || {}), loading: false }));
    } catch (_) {
      portfolioCache = null;
      paintAccountsStrip(null, { paintRisk });
      bizRows = bizRows.map((r) => ({ ...r, loading: false }));
    }
    if (grid) renderBizGrid();
    if ($("pviewDeploy") && !$("pviewDeploy").hidden) renderDeployPage();
    if ($("pviewMintKeys") && !$("pviewMintKeys").hidden) paintMintKeys();
  }

  function visibleBizRows() {
    const q = ($("bizSearch")?.value || "").trim().toLowerCase();
    const filter = $("bizFilter")?.value || "";
    const sort = $("bizSort")?.value || "name";
    const rows = bizRows
      .map((r) => ({ ...r, status: bizStatus(r) }))
      .filter((r) => !q || r.businessName.toLowerCase().includes(q))
      .filter((r) => !filter || r.status.key === filter);
    const cmp = {
      name: (a, b) => a.businessName.localeCompare(b.businessName),
      ghosts: (a, b) => (b.ghostCount || 0) - (a.ghostCount || 0),
      glow: (a, b) => (a.avgGlowScore ?? 999) - (b.avgGlowScore ?? 999),
      devices: (a, b) => (b.deviceCount || 0) - (a.deviceCount || 0),
      recent: (a, b) => (Date.parse(b.lastCheckIn || 0) || 0) - (Date.parse(a.lastCheckIn || 0) || 0),
    }[sort];
    return rows.sort((a, b) => (pins.has(b.businessId) - pins.has(a.businessId)) || cmp(a, b));
  }

  function groupedBizRows(rows) {
    const mode = $("bizGroup")?.value || "";
    if (mode !== "status") return [{ label: "", rows }];
    const order = [
      ["none", "Not deployed"],
      ["collecting", "Collecting"],
      ["ready", "Report ready"],
      ["stale", "Stale"],
    ];
    return order
      .map(([key, label]) => ({ label, rows: rows.filter((r) => r.status.key === key) }))
      .filter((g) => g.rows.length);
  }

  function manageMenu(id, name, href, canDeploy) {
    const deploy = canDeploy === false
      ? ""
      : `<button type="button" role="menuitem" data-deploy="${esc(id)}">Deploy account</button>`;
    return `<details class="biz-manage">
      <summary class="biz-cog" aria-label="Account actions" title="Account actions">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="19" r="1.7" fill="currentColor"/></svg>
      </summary>
      <div class="biz-manage-menu" role="menu">
        <button type="button" role="menuitem" data-print="${esc(id)}" data-biz-name="${esc(name)}">Print PDF</button>
        ${deploy}
        <button type="button" role="menuitem" data-biz-pin="${esc(id)}">${pins.has(id) ? "Unpin" : "Pin to top"}</button>
        <button type="button" role="menuitem" data-biz-logo="${esc(id)}">Custom logo</button>
        ${accountLogos.has(id) ? `<button type="button" role="menuitem" data-biz-logo-clear="${esc(id)}">Remove logo</button>` : ""}
        <button type="button" role="menuitem" data-biz-rename="${esc(id)}" data-biz-name="${esc(name)}">Rename</button>
        <a role="menuitem" href="/partner/?view=people&tenant=${encodeURIComponent(id)}">People</a>
        <button type="button" role="menuitem" class="danger" data-biz-remove="${esc(id)}" data-biz-name="${esc(name)}">Remove</button>
      </div>
    </details>`;
  }

  function mainCall(r) {
    const by = r.byCall || {};
    const names = ["keep", "repair", "redeploy", "refresh", "recycle", "ghost"];
    let best = "";
    let n = 0;
    names.forEach((name) => {
      const count = Number(by[name] || 0);
      if (count > n) {
        n = count;
        best = name;
      }
    });
    if (!n) return "—";
    return best.charAt(0).toUpperCase() + best.slice(1);
  }

  function paintAccountsTotal() {
    const el = $("accountsTotalCount");
    if (!el) return;
    el.textContent = businessesLoaded ? String(bizRows.length) : "—";
  }

  function renderBizGrid() {
    if (!document.querySelector("[data-bizlayout]")) bizLayout = "table";
    const grid = $("bizList");
    if (!grid) return;
    paintAccountsTotal();
    document.querySelectorAll("[data-bizlayout]").forEach((b) =>
      b.setAttribute("aria-pressed", b.getAttribute("data-bizlayout") === bizLayout ? "true" : "false")
    );
    if (!businessesLoaded) {
      grid.className = "biz-grid";
      grid.innerHTML = `<p class="people-empty">Loading accounts…</p>`;
      paintAccountsNext();
      return;
    }
    if (businessesError && !bizRows.length) {
      grid.className = "biz-grid";
      grid.innerHTML = `<p class="people-empty">${esc(businessesError)}</p>`;
      paintAccountsNext();
      return;
    }
    if (!bizRows.length) {
      grid.className = "biz-grid";
      grid.innerHTML = `<p class="people-empty">No businesses yet. Open <strong>Actions → Add business…</strong>, then deploy the agent.</p>`;
      if ($("bizShown")) $("bizShown").textContent = "";
      paintAccountsStrip(null, { paintRisk: false });
      return;
    }
    const rows = visibleBizRows();
    const groups = groupedBizRows(rows);
    if ($("bizShown")) $("bizShown").textContent = `${rows.length} of ${bizRows.length}`;
    if (portfolioCache) {
      const onOverview = $("pviewOverview") && !$("pviewOverview").hidden;
      paintAccountsStrip(portfolioCache, { paintRisk: !!onOverview });
    }
    const num = (r, v) => (r.loading ? "…" : esc(v));
    if (bizLayout === "table") {
      grid.className = "biz-grid biz-grid-table table-fit";
      const colCount = 9;
      const body = groups
        .map((g) => {
          const head = g.label
            ? `<tr class="biz-group"><td colspan="${colCount}">${esc(g.label)} · ${g.rows.length}</td></tr>`
            : "";
          const lines = g.rows
            .map((r) => {
              const href = appFleetHref(r.businessId);
              const status = r.status || bizStatus(r);
              const checkIn = r.loading ? "…" : sinceText(r.lastCheckIn);
              const mix = r.loading ? "…" : callMix(r);
              const attention = r.loading ? "…" : attentionCount(r);
              return `<tr class="biz-line" data-href="${href}" data-qc-account="${esc(r.businessId)}">
              <td class="biz-name">
                <div class="biz-name-row">${logoImg(r.businessId)}<span class="biz-name-text">${pins.has(r.businessId) ? "★ " : ""}${esc(r.businessName)}</span></div>
                <span class="biz-name-meta">${esc(mix)}${!r.loading && Number(r.deviceCount || 0) === 0 ? " · Deploy to add devices" : ""}</span>
              </td>
              <td class="biz-status-cell">${r.loading ? "…" : `<span class="biz-status s-${esc(status.key)}" title="${esc(status.label)}">${esc(status.label)}</span>`}</td>
              <td class="num" data-label="Devices">${num(r, r.deviceCount ?? 0)}</td>
              <td class="num" data-label="GLOW">${num(r, r.avgGlowScore ?? "—")}</td>
              <td class="num" data-label="Ghosts">${num(r, r.ghostCount ?? 0)}</td>
              <td class="num" data-label="Repair">${num(r, r.repairCount ?? 0)}</td>
              <td class="num" data-label="Attention" title="Ghost + repair + replace calls">${attention}</td>
              <td class="biz-checkin" data-label="Check-in">${esc(checkIn)}</td>
              <td class="biz-row-actions">
                <div class="sky-row-act-wrap">
                  ${!r.loading && Number(r.deviceCount || 0) === 0 && r.canDeploy !== false
                    ? `<button type="button" class="sky-row-btn is-primary" data-deploy="${esc(r.businessId)}">Deploy</button>`
                    : `<a class="sky-row-btn" href="${href}">Open</a>`}
                  ${manageMenu(r.businessId, r.businessName, href, r.canDeploy !== false)}
                </div>
              </td>
            </tr>`;
            })
            .join("");
          return head + lines;
        })
        .join("");
      grid.innerHTML = `<table>
        <colgroup>
          <col class="c-name" /><col class="c-status" /><col class="c-num" /><col class="c-num" /><col class="c-num" /><col class="c-num" /><col class="c-num" /><col class="c-checkin" /><col class="c-actions" />
        </colgroup>
        <thead><tr>
          <th>Business</th><th>Status</th><th>Devs</th><th>GLOW</th><th>Ghosts</th><th>Repair</th><th>Attn</th><th>Check-in</th>
          <th class="biz-actions-head"><span class="sr-only">Actions</span></th>
        </tr></thead>
        <tbody>${body || `<tr><td colspan="${colCount}">No businesses match.</td></tr>`}</tbody></table>`;
      paintAccountsNext();
      return;
    }
    grid.className = "biz-grid";
    grid.innerHTML =
      groups
        .map((g) => {
          const head = g.label ? `<h3 class="biz-group-label">${esc(g.label)} · ${g.rows.length}</h3>` : "";
          return (
            head +
            g.rows
              .map((r) => {
                const href = appFleetHref(r.businessId);
                return `<article class="biz-card${pins.has(r.businessId) ? " pinned" : ""}" data-href="${href}">
          <header class="biz-card-head">
            <h3 title="${esc(r.businessName)}">${logoImg(r.businessId)}<span>${esc(r.businessName)}</span></h3>
            ${manageMenu(r.businessId, r.businessName, href, r.canDeploy !== false)}
          </header>
          <span class="biz-status s-${r.status.key}">${r.loading ? "Loading…" : esc(r.status.label)}</span>
          <dl class="biz-card-kpis">
            <div><dt>Devices</dt><dd>${num(r, r.deviceCount ?? 0)}</dd></div>
            <div><dt><span class="glow-mark">Avg GLOW Score</span></dt><dd>${num(r, r.avgGlowScore ?? "—")}</dd></div>
            <div><dt>Ghosts</dt><dd>${num(r, r.ghostCount ?? 0)}</dd></div>
            <div><dt>Repair</dt><dd>${num(r, r.repairCount ?? 0)}</dd></div>
            <div><dt>Attention</dt><dd>${r.loading ? "…" : esc(attentionCount(r))}</dd></div>
            <div><dt>Last check-in</dt><dd>${r.loading ? "…" : esc(sinceText(r.lastCheckIn))}</dd></div>
          </dl>
          <p class="biz-card-mix">${r.loading ? "" : esc(callMix(r))}${!r.loading && Number(r.deviceCount || 0) === 0 ? " · Deploy to add devices" : ""}</p>
        </article>`;
              })
              .join("")
          );
        })
        .join("") || `<p class="people-empty">No businesses match.</p>`;
    paintAccountsNext();
  }

  const savedGroup = localStorage.getItem("glowops.bizGroup");
  if ($("bizGroup") && savedGroup) $("bizGroup").value = savedGroup;
  ["bizSearch", "bizFilter", "bizSort", "bizGroup"].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener(id === "bizSearch" ? "input" : "change", renderBizGrid);
  });
  document.querySelectorAll("[data-bizlayout]").forEach((btn) =>
    btn.addEventListener("click", () => {
      bizLayout = btn.getAttribute("data-bizlayout");
      localStorage.setItem("glowops.bizLayout", bizLayout);
      renderBizGrid();
    })
  );
  if ($("bizGroup")) {
    $("bizGroup").addEventListener("change", () => {
      localStorage.setItem("glowops.bizGroup", $("bizGroup").value);
      renderBizGrid();
    });
  }

  // ---- Deploy dialog ----
  let deployBizId = "";

  async function apiDownloadGet(path) {
    await refreshClerkToken();
    const buildHeaders = () => {
      const headers = {};
      if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;
      if (currentConsole() === "demo") headers["X-Glow-Console"] = "demo";
      return headers;
    };
    let res = await fetch(path, { method: "GET", credentials: "same-origin", headers: buildHeaders() });
    if (res.status === 401 && window.__glowClerk?.session) {
      clerkToken = null;
      await refreshClerkToken();
      res = await fetch(path, { method: "GET", credentials: "same-origin", headers: buildHeaders() });
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    const disp = res.headers.get("Content-Disposition") || "";
    const name = (disp.match(/filename="([^"]+)"/) || [])[1] || "glowops-offboard";
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
    return { name };
  }

  async function apiDownload(path, body) {
    await refreshClerkToken();
    const buildHeaders = () => {
      const headers = { "Content-Type": "application/json" };
      if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;
      if (currentConsole() === "demo") headers["X-Glow-Console"] = "demo";
      return headers;
    };
    let res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: buildHeaders(),
      body: JSON.stringify(body),
    });
    if (res.status === 401 && window.__glowClerk?.session) {
      clerkToken = null;
      await refreshClerkToken();
      res = await fetch(path, {
        method: "POST",
        credentials: "same-origin",
        headers: buildHeaders(),
        body: JSON.stringify(body),
      });
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    const disp = res.headers.get("Content-Disposition") || "";
    const name = (disp.match(/filename="([^"]+)"/) || [])[1] || "glowops-package";
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
    const maxUsesRaw = res.headers.get("X-GlowOps-Max-Uses");
    const ttlRaw = res.headers.get("X-GlowOps-Ttl-Hours");
    return {
      name,
      expiresAt: res.headers.get("X-GlowOps-Expires") || "",
      maxUses: maxUsesRaw == null ? null : Number(maxUsesRaw || 0),
      ttlHours: ttlRaw == null ? 0 : Number(ttlRaw || 0),
    };
  }

  function renderDeployKeys() {
    const box = $("deployKeys");
    if (!box) return;
    const all = enrollKeysCache.filter((k) => k.business_id === deployBizId);
    // Keep the deploy dialog short: only show keys that are still active or
    // already assigned to devices (have joins). Revoked/expired unused keys
    // stay in the Minted Keys ledger.
    const relevant = all
      .filter((k) => enrollStatusOf(k) === "active" || Number(k.use_count || 0) > 0)
      .sort((a, b) => {
        const rank = (k) => (enrollStatusOf(k) === "active" ? 0 : 1);
        return (
          rank(a) - rank(b) ||
          (Date.parse(b.created_at || 0) || 0) - (Date.parse(a.created_at || 0) || 0)
        );
      });
    const MAX_SHOWN = 5;
    const keys = relevant.slice(0, MAX_SHOWN);
    const hidden = all.length - keys.length;
    const rows = keys
      .map((k) => {
        const st = enrollStatusOf(k);
        const codeLabel = k.key_masked || (k.key_prefix ? `${k.key_prefix}…` : "");
        return `<div class="people-row">
            <span class="p-email">${esc(k.label)}</span>
            <span class="p-meta"><code>${esc(codeLabel)}</code></span>
            <span class="p-meta">${esc(st)} · ${esc(keyLimitLabel(k))} · expires ${esc((k.expires_at || "").slice(0, 10))} · ${esc(k.use_count ?? 0)} joins</span>
            ${
              st === "active"
                ? `<button type="button" class="btn ghost danger" data-revoke-enroll="${esc(k.id)}">Revoke</button>`
                : "<span></span>"
            }
          </div>`;
      })
      .join("");
    const more =
      hidden > 0
        ? `<p class="hint deploy-keys-more">${hidden} inactive or expired key${hidden === 1 ? "" : "s"} hidden. Open Minted Keys to review or delete them.</p>`
        : "";
    box.innerHTML =
      (rows || `<p class="people-empty">No active keys yet. Mint one above, or download a pack.</p>`) + more;
  }

  function setIntuneStepRail(phase) {
    const order = ["sign", "app", "grant", "push"];
    const idx = order.indexOf(phase);
    order.forEach((key, i) => {
      const el = document.getElementById(
        key === "sign"
          ? "intuneStepSign"
          : key === "app"
            ? "intuneStepApp"
            : key === "grant"
              ? "intuneStepGrant"
              : "intuneStepPush"
      );
      if (!el) return;
      el.removeAttribute("aria-current");
      el.removeAttribute("data-done");
      if (idx < 0) return;
      if (i < idx) el.setAttribute("data-done", "");
      else if (i === idx) el.setAttribute("aria-current", "step");
    });
  }

  function showIntuneCeremony(opts) {
    const dlg = $("intuneCeremony");
    if (!dlg) return;
    const kind = opts.kind || "success";
    const detail = String(opts.detail || "").trim();
    const bizId = opts.businessId || deployBizId || "";
    const title = $("intuneCeremonyTitle");
    const kicker = $("intuneCeremonyKicker");
    const lede = $("intuneCeremonyLede");
    const panel = $("intuneCeremonyPanel");
    const actions = $("intuneCeremonyActions");
    const steps = [...($("intuneCeremonySteps")?.querySelectorAll("[data-cstep]") || [])];

    const markSteps = (doneThrough, current) => {
      const order = ["sign", "app", "grant", "ready"];
      const doneIdx = order.indexOf(doneThrough);
      const curIdx = order.indexOf(current);
      steps.forEach((li) => {
        const key = li.getAttribute("data-cstep");
        const i = order.indexOf(key);
        li.removeAttribute("aria-current");
        li.removeAttribute("data-done");
        if (i >= 0 && i <= doneIdx) li.setAttribute("data-done", "");
        if (i === curIdx) li.setAttribute("aria-current", "step");
      });
    };

    kicker.textContent = "Microsoft Intune · GLOW Ops";
    panel.classList.toggle("is-fail", kind === "failed" || kind === "expired");
    actions.innerHTML = "";

    if (kind === "success") {
      const viaConnect = opts.path === "connect";
      title.textContent = "Intune is linked";
      lede.textContent = viaConnect
        ? "Admin consent for the GLOW Ops app is recorded for this business. Inventory stays scoped to this client only."
        : "This client’s Microsoft tenant now has a GLOW Ops app registration. Device inventory can sync into this business only.";
      markSteps("grant", "ready");
      panel.innerHTML = viaConnect
        ? `
        <h3>Consent complete</h3>
        <p>Microsoft’s admin-consent page approved the multi-tenant GLOW Ops app for this directory. This business is connected.</p>
        <p>Next: push the Win32 agent so devices install and join automatically.</p>`
        : `
        <h3>Registration complete</h3>
        <p>GLOW Ops created (or reused) the app in <strong>their</strong> Entra directory and granted device-read for this business.</p>
        <div class="why-box">
          <strong>Why no second consent popup?</strong>
          You already signed in as their admin. Microsoft issued a delegated token for that session. GLOW Ops used it to register the app and assign <code>DeviceManagementManagedDevices.Read.All</code> — so Microsoft’s separate admin-consent page is not required on this Create path. The alternate “Approve multi-tenant GLOW Ops app” button still uses that consent screen if you need it.
        </div>
        <p>Next: push the Win32 agent (or collect analytics if Advanced Analytics is licensed).</p>`;
      actions.innerHTML = `
        <button type="button" class="btn ghost" data-intune-cer-close>Close</button>
        <button type="button" class="btn lime" data-intune-cer-push>Push agent to Intune</button>`;
    } else if (kind === "leaving") {
      title.textContent = "Continue with Microsoft";
      lede.textContent =
        "You will sign in on login.microsoftonline.com as a Global Admin or Privileged Role Administrator for this client. Then you return here.";
      markSteps("", "sign");
      panel.innerHTML = `
        <h3>What happens next</h3>
        <p>1. Pick the <strong>customer</strong> Microsoft account (not your personal GLOW Ops login).</p>
        <p>2. Approve the delegated scopes so GLOW Ops can create the app registration in their tenant.</p>
        <p>3. We create the app, grant device-read, and mark this business connected — no PowerShell.</p>
        <div class="why-box">
          <strong>White glove</strong>
          Stay on this client’s Deploy page after you return. We will show a branded confirmation instead of a browser alert.
        </div>`;
      actions.innerHTML = `
        <button type="button" class="btn ghost" data-intune-cer-close>Cancel</button>
        <button type="button" class="btn lime" data-intune-cer-go>Open Microsoft sign-in</button>`;
    } else if (kind === "expired") {
      title.textContent = "Sign-in expired";
      lede.textContent = "The Microsoft session timed out before registration finished.";
      markSteps("", "sign");
      panel.innerHTML = `
        <h3>Try again</h3>
        <p>Click Continue with Microsoft and complete sign-in without leaving the tab idle too long.</p>`;
      actions.innerHTML = `
        <button type="button" class="btn ghost" data-intune-cer-close>Close</button>
        <button type="button" class="btn lime" data-intune-cer-retry>Continue with Microsoft</button>`;
    } else {
      title.textContent = "Could not finish Intune setup";
      lede.textContent = "Microsoft sign-in or app registration did not complete for this business.";
      markSteps("sign", "app");
      panel.innerHTML = `
        <h3>What went wrong</h3>
        <p>${esc(detail || "Sign in as Global Administrator or Privileged Role Administrator on the customer tenant, then try again.")}</p>
        <div class="why-box">
          <strong>Check</strong>
          Correct customer tenant · admin role · Railway Intune app vars · redirect URIs on the GLOW Ops Entra app.
        </div>`;
      actions.innerHTML = `
        <button type="button" class="btn ghost" data-intune-cer-close>Close</button>
        <button type="button" class="btn lime" data-intune-cer-retry>Try again</button>`;
    }

    const onAction = async (ev) => {
      const t = ev.target.closest("button");
      if (!t) return;
      if (t.hasAttribute("data-intune-cer-close")) {
        dlg.close();
        return;
      }
      if (t.hasAttribute("data-intune-cer-push")) {
        dlg.close();
        if (bizId) openDeploy(bizId, { channel: "intune" });
        setTimeout(() => $("intunePush")?.focus(), 50);
        return;
      }
      if (t.hasAttribute("data-intune-cer-retry") || t.hasAttribute("data-intune-cer-go")) {
        if (t.hasAttribute("data-intune-cer-go") && typeof opts.onContinue === "function") {
          t.disabled = true;
          try {
            await opts.onContinue();
          } catch (err) {
            panel.innerHTML = `<h3>Could not start Microsoft sign-in</h3><p>${esc(err.message || err)}</p>`;
            t.disabled = false;
          }
          return;
        }
        dlg.close();
        if (bizId) {
          openDeploy(bizId, { channel: "intune" });
          setTimeout(() => ($("intuneReauth") || $("intuneCreate"))?.click(), 80);
        }
      }
    };
    actions.onclick = onAction;
    if (!dlg.open) dlg.showModal();
  }

  let intuneGroupsCache = [];

  function setIntuneGroupControls() {
    const wantsGroup = ($("intuneAssign")?.value || "all") === "group";
    const row = $("intuneGroupRow");
    if (row) row.hidden = !wantsGroup;
  }

  async function detectIntuneGroups() {
    if (!deployBizId) return;
    const sel = $("intuneGroup");
    const out = $("intuneResult");
    const btn = $("intuneDetectGroups");
    if ($("intuneAssign")) $("intuneAssign").value = "group";
    setIntuneGroupControls();
    if (btn) btn.disabled = true;
    if (out) out.textContent = "Detecting Entra security groups…";
    try {
      const r = await api(`/api/partner/intune/groups?businessId=${encodeURIComponent(deployBizId)}`);
      intuneGroupsCache = r.groups || [];
      if (sel) {
        sel.innerHTML = intuneGroupsCache.length
          ? intuneGroupsCache
              .map((g) => `<option value="${esc(g.id)}">${esc(g.name)}${g.kind ? ` · ${esc(g.kind)}` : ""}</option>`)
              .join("")
          : `<option value="">No Entra security groups found</option>`;
        sel.hidden = false;
      }
      if (out) {
        out.textContent = intuneGroupsCache.length
          ? `Found ${intuneGroupsCache.length} group(s). Pick a target, then Build & push to Intune.`
          : "No Entra security groups found in this tenant. Try All Intune devices instead.";
      }
    } catch (err) {
      intuneGroupsCache = [];
      if (sel) {
        sel.innerHTML = `<option value="">Groups unavailable — try again</option>`;
        sel.hidden = false;
      }
      if (out) {
        const msg = String(err?.message || err || "Could not load Entra groups.");
        const needsPerms = /group read|permission|grant|credentials|access|Refresh Microsoft/i.test(msg);
        out.textContent = needsPerms
          ? `${msg} Click Refresh Microsoft permissions below, then sign in with the customer Global Administrator.`
          : msg;
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function renderIntuneState() {
    const pill = $("intuneState");
    const heading = $("intuneHeading");
    const lede = $("intuneLede");
    const roleNote = $("intuneRoleNote");
    const batteryNote = $("intuneBatteryNote");
    const connectRow = $("intuneConnectRow");
    const pushRow = $("intunePushRow");
    const logsRow = $("intuneLogsRow");
    const repairRow = $("intuneRepairRow");
    const createRow = $("intuneCreateRow");
    if (connectRow) connectRow.hidden = true;
    if (pushRow) pushRow.hidden = true;
    if (logsRow) logsRow.hidden = true;
    if (repairRow) repairRow.hidden = true;
    if (batteryNote) batteryNote.hidden = true;
    if (createRow) createRow.hidden = true;
    if (roleNote) roleNote.hidden = true;
    if (heading) heading.textContent = "Connect this client's Intune";
    pill.textContent = "Checking…";
    pill.className = "deploy-pill";
    setIntuneStepRail("sign");
    try {
      const s = await api(`/api/partner/intune/status?businessId=${encodeURIComponent(deployBizId)}`);
      if (!s.configured) {
        pill.textContent = "Not linked";
        setIntuneStepRail("sign");
        if (heading) heading.textContent = "Connect this client's Intune";
        lede.textContent = s.canConnect
          ? "Continue with Microsoft as a Global Admin or Privileged Role Administrator on this client’s tenant. GLOW Ops creates the app registration and grants device-read — no PowerShell."
          : "An owner or admin links Intune for this business. You can still download the package below.";
        if (roleNote) roleNote.hidden = !s.canConnect;
        if (createRow) createRow.hidden = !s.canConnect;
        return;
      }
      if (createRow && s.canConnect && !s.connected) createRow.hidden = false;
      if (s.connected) {
        pill.textContent = "Connected";
        pill.classList.add("on");
        if (heading) heading.textContent = "Push the agent with Intune";
        lede.textContent =
          "Intune is linked. Choose a target, then push the GLOW Ops agent. It uploads the Win32 app, assigns it Required, and mints a join key for this business.";
        setIntuneStepRail("push");
        if (pushRow) pushRow.hidden = false;
        setIntuneGroupControls();
        if (logsRow) logsRow.hidden = !s.canConnect;
        if (batteryNote) batteryNote.hidden = !s.canConnect;
        if (repairRow) repairRow.hidden = !s.canConnect;
      } else {
        pill.textContent = "App ready · connect";
        if (heading) heading.textContent = "Finish linking Intune";
        setIntuneStepRail("grant");
        if (roleNote) roleNote.hidden = !s.canConnect;
        if (connectRow) connectRow.hidden = !s.canConnect;
        lede.textContent = s.canConnect
          ? "App credentials are stored. Continue with Microsoft to grant permissions and connect this business, or use the shared GLOW Ops app."
          : "An admin or owner finishes Intune connect. You can still download the package below.";
      }
    } catch (err) {
      pill.textContent = "Unavailable";
      lede.textContent = String(err.message || err);
    }
  }

  function consumeDeployUrlIntent() {
    const clean = new URL(location.href);
    let changed = false;
    if (clean.searchParams.get("deploy") === "1") {
      clean.searchParams.delete("deploy");
      changed = true;
    }
    if (clean.searchParams.get("channel")) {
      clean.searchParams.delete("channel");
      changed = true;
    }
    // Account deploy used view=enroll|deploy&tenant=… as a deep link; don't leave it sticky.
    const deepView = clean.searchParams.get("view");
    if ((deepView === "enroll" || deepView === "deploy") && clean.searchParams.get("tenant")) {
      clean.searchParams.delete("view");
      changed = true;
    }
    if (changed) {
      const next = clean.pathname + (clean.searchParams.toString() ? `?${clean.searchParams}` : "") + clean.hash;
      history.replaceState(null, "", next);
    }
    return changed;
  }

  function deployTtlLabel(hours) {
    const n = Number(hours || 0);
    if (n === 1) return "1 hour";
    if (n === 24) return "24 hours";
    if (n === 168) return "7 days";
    if (n === 720) return "30 days";
    return n ? `${n} hours` : "30 days";
  }

  function deployLimitLabel(limit) {
    const n = Number(limit || 0);
    if (n <= 0) return "unlimited devices";
    if (n === 1) return "one-time use (1 device)";
    return `up to ${n} devices`;
  }

  function currentDeployMaxUses() {
    if ($("deployUseMode")?.value === "one_time") return 1;
    const raw = Number($("deployMaxDevices")?.value || 0);
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  }

  let deployTtlTouched = false;

  function syncDeployPolicy() {
    const maxSel = $("deployMaxDevices");
    const oneTime = $("deployUseMode")?.value === "one_time";
    if (maxSel) {
      if (oneTime) {
        maxSel.value = "1";
        maxSel.disabled = true;
      } else {
        maxSel.disabled = false;
      }
    }
    const summary = $("deployKeyPolicySummary");
    if (summary) {
      const channel =
        document.querySelector("#deployChannels [data-deploy-channel][aria-selected='true']")?.getAttribute("data-deploy-channel") ||
        "device";
      const ttl = Number($("deployTtl")?.value || (channel === "device" ? 168 : 720));
      const defaultText =
        channel === "device"
          ? "Installer default: 7 days."
          : channel === "key"
            ? "Join key default: 30 days."
            : "Package default: 30 days.";
      summary.textContent = `${defaultText} Selected: expires in ${deployTtlLabel(ttl)} · ${deployLimitLabel(
        currentDeployMaxUses()
      )}.`;
    }
    const devHint = $("deployDeviceBizHint");
    if (devHint && deployBizId) {
      const row = bizRows.find((r) => r.businessId === deployBizId);
      const bizName =
        row?.businessName || businessesCache.find((b) => b.business_id === deployBizId)?.business_name || "this business";
      devHint.textContent = `Windows Installer (.msi) for ${bizName}, with a ${deployLimitLabel(
        currentDeployMaxUses()
      )} key that expires in ${deployTtlLabel($("deployTtl")?.value || 168)}.`;
    }
  }

  function applyDeployPolicyDefaults(channel, { reset = true } = {}) {
    const isDevice = channel === "device";
    if ($("deployUseMode")) $("deployUseMode").value = "multi";
    if ($("deployMaxDevices")) {
      $("deployMaxDevices").value = "0";
      $("deployMaxDevices").dataset.prev = "0";
      $("deployMaxDevices").disabled = false;
    }
    if ($("deployTtl")) {
      if (reset || !deployTtlTouched) $("deployTtl").value = isDevice ? "168" : "720";
    }
    if (reset) deployTtlTouched = false;
    syncDeployPolicy();
  }

  function setDeployChannel(channel) {
    const next = ["device", "intune", "rmm", "key", "offboard"].includes(channel) ? channel : "device";
    document.querySelectorAll("#deployChannels [data-deploy-channel]").forEach((btn) => {
      btn.setAttribute("aria-selected", btn.getAttribute("data-deploy-channel") === next ? "true" : "false");
    });
    document.querySelectorAll("#deployDialog [data-deploy-pane]").forEach((pane) => {
      pane.hidden = pane.getAttribute("data-deploy-pane") !== next;
    });
    const policy = $("deployKeyPolicy");
    if (policy) policy.hidden = next === "offboard";
    if (!deployTtlTouched) {
      if ($("deployTtl")) $("deployTtl").value = next === "device" ? "168" : "720";
    }
    syncDeployPolicy();
    if (next === "intune") renderIntuneState();
    if (next === "key") renderDeployKeys();
  }

  function currentDeployBizName() {
    if (!deployBizId) return "this business";
    const row = bizRows.find((r) => r.businessId === deployBizId);
    return (
      row?.businessName ||
      businessesCache.find((b) => b.business_id === deployBizId)?.business_name ||
      "this business"
    );
  }

  function deployResultHtml({ title, badge, meta, steps, businessId }) {
    const biz = currentDeployBizName();
    const appHref = `/app/?tenant=${encodeURIComponent(businessId)}&view=fleet`;
    const keysHref = `/partner/?view=mintkeys&tenant=${encodeURIComponent(businessId)}`;
    return `<div class="deploy-result-card">
      <div class="deploy-result-head">
        <strong>${esc(title)}</strong>
        <span class="deploy-pill on">${esc(badge || `Keyed for ${biz}`)}</span>
      </div>
      ${meta ? `<p class="hint">${esc(meta)}</p>` : ""}
      ${
        steps && steps.length
          ? `<ol class="deploy-steps">${steps.map((s, i) => `<li><span>${i + 1}</span>${s}</li>`).join("")}</ol>`
          : ""
      }
      <div class="deploy-result-actions">
        <a class="btn lime" href="${esc(appHref)}">Open devices for ${esc(biz)}</a>
        <a class="btn ghost" href="${esc(keysHref)}">View minted keys</a>
      </div>
    </div>`;
  }

  function openDeploy(businessId, { channel = "device" } = {}) {
    const dlg = $("deployDialog");
    if (!dlg || !businessId) return;
    // Keep the current partner page; dialog overlays Accounts or Deployments.
    consumeDeployUrlIntent();
    deployBizId = businessId;
    const row = bizRows.find((r) => r.businessId === businessId);
    const bizName =
      row?.businessName || businessesCache.find((b) => b.business_id === businessId)?.business_name || "Business";
    $("deployTitle").textContent = bizName;
    const ledeBiz = $("deployLedeBiz");
    if (ledeBiz) ledeBiz.textContent = bizName;
    const kick = $("deployLevelKicker");
    if (kick) kick.textContent = "Partner level · Deployments";
    setPartnerLevel({
      level: "partner",
      title: bizName,
      kicker: "Partner level · Deployments",
    });
    const statusEl = $("deployStatus");
    if (statusEl) {
      statusEl.innerHTML = "";
      statusEl.hidden = true;
    }
    $("intuneResult").textContent = "";
    if ($("intuneLogsResult")) $("intuneLogsResult").textContent = "";
    if ($("intuneCreateResult")) $("intuneCreateResult").textContent = "Opens Microsoft sign-in for this client. You return here when done.";
    const devHint = $("deployDeviceBizHint");
    if (devHint) devHint.textContent = `Windows Installer for ${bizName} with a join key already inside.`;
    const obBiz = $("deployOffboardBiz");
    if (obBiz) obBiz.textContent = bizName;
    if ($("deployOffboardStatus")) $("deployOffboardStatus").textContent = "";
    const obCustomer = $("deployOffboardOpenCustomer");
    if (obCustomer) {
      obCustomer.href = `/app/?tenant=${encodeURIComponent(businessId)}&view=resources&deploy=offboard`;
    }
    const obKeys = $("deployOffboardKeysLink");
    if (obKeys) {
      obKeys.href = `/partner/?view=mintkeys&tenant=${encodeURIComponent(businessId)}`;
    }
    intuneGroupsCache = [];
    const groupSel = $("intuneGroup");
    if (groupSel) {
      groupSel.innerHTML = `<option value="">Detect groups first…</option>`;
      groupSel.hidden = false;
    }
    if ($("intuneAssign")) $("intuneAssign").value = "all";
    setIntuneGroupControls();
    const fresh = $("freshEnroll");
    if (fresh) fresh.hidden = true;
    const label = $("deployLabel");
    if (label) label.value = "";
    setDeployChannel(channel);
    applyDeployPolicyDefaults(channel, { reset: true });
    renderDeployKeys();
    renderIntuneState();
    if (!dlg.open) dlg.showModal();
  }

  function closeDeployLevel() {
    if ($("deployDialog")?.open) return;
    consumeDeployUrlIntent();
    const onDeploy = $("pviewDeploy") && !$("pviewDeploy").hidden;
    const onKeys = $("pviewMintKeys") && !$("pviewMintKeys").hidden;
    const onOverview = $("pviewOverview") && !$("pviewOverview").hidden;
    const name = onDeploy ? "deploy" : onKeys ? "mintkeys" : onOverview ? "overview" : "accounts";
    setPageChrome(name);
  }

  async function reloadKeys() {
    const enroll = await api("/api/partner/enrollment-keys");
    enrollKeysCache = enroll.keys || [];
    renderDeployKeys();
    paintMintKeys();
  }

  const deployDialog = $("deployDialog");
  if (deployDialog) {
    $("deployChannels")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-deploy-channel]");
      if (!btn) return;
      setDeployChannel(btn.getAttribute("data-deploy-channel"));
    });
    $("deployUseMode")?.addEventListener("change", () => {
      const maxSel = $("deployMaxDevices");
      if (maxSel) {
        if ($("deployUseMode").value === "one_time") {
          if (!maxSel.disabled) maxSel.dataset.prev = maxSel.value || "0";
          maxSel.value = "1";
          maxSel.disabled = true;
        } else {
          maxSel.disabled = false;
          maxSel.value = maxSel.dataset.prev || "0";
        }
      }
      syncDeployPolicy();
    });
    $("deployMaxDevices")?.addEventListener("change", () => {
      const maxSel = $("deployMaxDevices");
      if (maxSel && !maxSel.disabled) maxSel.dataset.prev = maxSel.value || "0";
      syncDeployPolicy();
    });
    $("deployTtl")?.addEventListener("change", () => {
      deployTtlTouched = true;
      syncDeployPolicy();
    });
    deployDialog.addEventListener("close", () => {
      deployBizId = "";
      consumeDeployUrlIntent();
      closeDeployLevel();
    });
    deployDialog.addEventListener("cancel", () => {
      consumeDeployUrlIntent();
    });
    // Click the dimmed backdrop to close (native <dialog> only closes on Esc / form method=dialog).
    deployDialog.addEventListener("click", (e) => {
      if (e.target === deployDialog) {
        consumeDeployUrlIntent();
        deployDialog.close();
      }
    });
    deployDialog.addEventListener("click", async (e) => {
      const offBtn = e.target.closest("[data-offboard-kit]");
      if (offBtn) {
        const out = $("deployOffboardStatus");
        offBtn.disabled = true;
        if (out) out.textContent = "Building offboarding kit…";
        try {
          const platform = offBtn.getAttribute("data-offboard-kit") || "kit";
          const got = await apiDownloadGet(
            `/api/partner/offboard/kit?businessId=${encodeURIComponent(deployBizId)}&platform=${encodeURIComponent(platform)}`
          );
          if (out) {
            out.textContent = `Downloaded ${got.name}. Run Uninstall.ps1 as SYSTEM, or use the OS script for macOS / Linux.`;
          }
        } catch (err) {
          if (out) out.textContent = String(err.message || err);
        } finally {
          offBtn.disabled = false;
        }
        return;
      }
      const kitBtn = e.target.closest("[data-kit]");
      if (kitBtn) {
        const st = $("deployStatus");
        kitBtn.disabled = true;
        st.hidden = false;
        st.innerHTML = `<p class="hint">Building keyed package…</p>`;
        try {
          const channel = kitBtn.getAttribute("data-kit");
          const ttlHours = Number($("deployTtl")?.value || (channel === "device" ? 168 : 720));
          const maxUses = currentDeployMaxUses();
          const got = await apiDownload("/api/partner/deploy-kit", {
            businessId: deployBizId,
            channel,
            ttlHours,
            maxUses,
          });
          const usedTtl = got.ttlHours || ttlHours;
          const usedLimit = got.maxUses != null ? got.maxUses : maxUses;
          const meta = `Key expires ${(got.expiresAt || "").slice(0, 10)} (${deployTtlLabel(
            usedTtl
          )} from now) · ${deployLimitLabel(usedLimit)}. Keep this file private — it holds a join key for ${currentDeployBizName()}.`;
          const steps =
            channel === "rmm"
              ? [
                  "Paste the <code>.ps1</code> into your RMM and run it as <strong>SYSTEM</strong> on Windows endpoints.",
                  "It installs the agent, joins this business, and sends the first inventory automatically.",
                  "Refresh the devices view — the first endpoint appears within seconds.",
                ]
              : channel === "intune"
                ? [
                    "Extract the zip and upload <code>GlowOpsAgent.intunewin</code> in Intune as a Windows app (or use the one-click push above).",
                    "Install command: <code>GlowOpsAgent.exe install --no-elevate</code>; use <code>Detect.ps1</code> for detection.",
                    "Assign <strong>Required</strong> — devices install as SYSTEM and appear here automatically.",
                  ]
                : [
                    "Unzip the download, then double-click <code>GlowOpsAgent.msi</code> (or <code>GlowOpsAgent.exe</code>).",
                    "Approve the Windows UAC prompt and click through the installer wizard.",
                    "The device joins and sends its first inventory automatically — refresh devices in a few seconds.",
                  ];
          st.innerHTML = deployResultHtml({
            title: `Downloaded ${got.name}`,
            badge: `Keyed for ${currentDeployBizName()}`,
            meta,
            steps,
            businessId: deployBizId,
          });
          await reloadKeys();
        } catch (err) {
          st.hidden = false;
          st.innerHTML = `<p class="hint">${esc(String(err.message || err))}</p>`;
        } finally {
          kitBtn.disabled = false;
        }
        return;
      }
      const revokeBtn = e.target.closest("[data-revoke-enroll]");
      if (revokeBtn) {
        e.stopPropagation();
        if (!(await GlowNotify.confirm("Revoke this key? Devices that joined with it stop reporting too."))) return;
        try {
          await api(`/api/partner/enrollment-keys/${encodeURIComponent(revokeBtn.getAttribute("data-revoke-enroll"))}/revoke`, {
            method: "POST",
            body: "{}",
          });
          await reloadKeys();
        } catch (err) {
          alert(String(err.message || err));
        }
      }
    });
    $("intuneAssign").addEventListener("change", () => {
      setIntuneGroupControls();
      if ($("intuneAssign").value === "group" && !intuneGroupsCache.length) detectIntuneGroups();
    });
    $("intuneDetectGroups")?.addEventListener("click", () => detectIntuneGroups());
    const beginIntuneSignIn = () => {
      const out = $("intuneCreateResult");
      if (!deployBizId) return;
      const startMicrosoft = async () => {
        if (out) out.textContent = "Opening Microsoft sign-in…";
        const r = await api("/api/partner/intune/setup-start", {
          method: "POST",
          body: JSON.stringify({ businessId: deployBizId }),
        });
        if (!r.authUrl) throw new Error("Microsoft sign-in URL missing.");
        location.href = r.authUrl;
      };
      showIntuneCeremony({
        kind: "leaving",
        businessId: deployBizId,
        onContinue: startMicrosoft,
      });
    };
    $("intuneCreate")?.addEventListener("click", beginIntuneSignIn);
    $("intuneReauth")?.addEventListener("click", beginIntuneSignIn);
    $("intuneLogs")?.addEventListener("click", async () => {
      const btn = $("intuneLogs");
      const out = $("intuneLogsResult");
      if (!deployBizId) return;
      btn.disabled = true;
      out.textContent = "Reading analytics…";
      try {
        const r = await api("/api/partner/intune/logs", {
          method: "POST",
          body: JSON.stringify({ businessId: deployBizId }),
        });
        const battery = r.battery || 0;
        const resource = r.resource || 0;
        out.textContent = battery || resource
          ? `Battery rows ${battery}. Resource rows ${resource}. Updated ${r.updated || 0} devices.`
          : "No analytics rows. This tenant needs Advanced Analytics, and endpoint analytics turned on.";
      } catch (err) {
        out.textContent = String(err.message || err);
      } finally {
        btn.disabled = false;
      }
    });
    $("intuneConnect").addEventListener("click", async () => {
      try {
        const r = await api("/api/partner/intune/connect", {
          method: "POST",
          body: JSON.stringify({ businessId: deployBizId }),
        });
        location.href = r.consentUrl;
      } catch (err) {
        $("intuneResult").textContent = String(err.message || err);
      }
    });
    $("intunePush").addEventListener("click", async () => {
      const btn = $("intunePush");
      const out = $("intuneResult");
      const assign = ($("intuneAssign")?.value || "all").trim() || "all";
      const groupId = ($("intuneGroup")?.value || "").trim();
      if (assign === "group" && !groupId) {
        out.textContent = intuneGroupsCache.length
          ? "Pick a target Entra group, then click Build & push to Intune."
          : "Loading Entra groups — pick a target, then click Build & push again.";
        if (!intuneGroupsCache.length) await detectIntuneGroups();
        return;
      }
      btn.disabled = true;
      out.textContent =
        assign === "all"
          ? "Uploading the agent and assigning Required to all Intune devices. About a minute…"
          : "Uploading the agent to Intune and assigning the group. About a minute…";
      try {
        const r = await api("/api/partner/intune/deploy", {
          method: "POST",
          body: JSON.stringify({
            businessId: deployBizId,
            assign,
            groupId,
          }),
        });
        const who = r.assigned
          ? `Assigned <strong>Required</strong> to ${esc(r.assigned)}.`
          : "App content is in Intune; assign devices in the portal if needed.";
        const appHref = `/app/?tenant=${encodeURIComponent(deployBizId)}&view=fleet`;
        out.innerHTML = `${r.created ? "Pushed" : "Updated"} <strong>GLOW Ops Agent</strong> into this tenant. ${who} Join key works until ${esc(
          (r.expiresAt || "").slice(0, 10)
        )}. Enrolled devices install as SYSTEM and appear here automatically. <a href="${esc(
          r.portalUrl
        )}" target="_blank" rel="noopener">Open in Intune</a> · <a href="${esc(appHref)}">Open devices</a>`;
        await reloadKeys();
        setIntuneStepRail("push");
        const pill = $("intuneState");
        if (pill) {
          pill.textContent = r.assigned ? "Pushed · assigned" : "Pushed";
          pill.classList.add("on");
        }
      } catch (err) {
        out.textContent = String(err.message || err);
      } finally {
        btn.disabled = false;
      }
    });
  }

  async function finishIntuneConsent() {
    const params = new URLSearchParams(location.search);
    const state = params.get("intuneState");
    const intune = params.get("intune") || "";
    const directoryId = params.get("intuneDirectory") || "";
    const failed = intune === "failed";
    const setupFailed = intune === "setup_failed" || intune === "setup_expired";
    const created = intune === "created";
    if (!state && !failed && !setupFailed && !created) return;
    const detail = params.get("detail") || "";
    const bizFromSetup = params.get("businessId") || "";
    const clean = new URL(location.href);
    ["intuneState", "intuneDirectory", "intune", "detail", "businessId"].forEach((k) => clean.searchParams.delete(k));
    history.replaceState(null, "", clean.pathname + clean.search);
    if (failed) {
      setPView("accounts");
      showIntuneCeremony({
        kind: "failed",
        detail: "Microsoft admin consent was not granted. Try again with a Global Administrator on the customer tenant.",
        businessId: bizFromSetup || deployBizId,
      });
      return;
    }
    if (setupFailed) {
      setPView("accounts");
      if (bizFromSetup) openDeploy(bizFromSetup, { channel: "intune" });
      showIntuneCeremony({
        kind: intune === "setup_expired" ? "expired" : "failed",
        detail:
          detail ||
          "Sign in as Global Administrator or Privileged Role Administrator on the customer tenant, then try again.",
        businessId: bizFromSetup || deployBizId,
      });
      return;
    }
    if (created) {
      setPView("accounts");
      if (bizFromSetup) openDeploy(bizFromSetup, { channel: "intune" });
      showIntuneCeremony({ kind: "success", path: "create", businessId: bizFromSetup || deployBizId });
      return;
    }
    try {
      const r = await api("/api/partner/intune/complete", {
        method: "POST",
        body: JSON.stringify({ state, directoryId }),
      });
      setPView("accounts");
      openDeploy(r.businessId, { channel: "intune" });
      showIntuneCeremony({ kind: "success", path: "connect", businessId: r.businessId });
    } catch (err) {
      showIntuneCeremony({
        kind: "failed",
        detail: String(err.message || err),
        businessId: bizFromSetup || deployBizId,
      });
    }
  }

  $("intuneCeremonyClose")?.addEventListener("click", () => $("intuneCeremony")?.close());
  $("intuneCeremony")?.addEventListener("click", (e) => {
    if (e.target === $("intuneCeremony")) $("intuneCeremony").close();
  });

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let alertState = { rules: [], channels: [], deliveries: [], metrics: {}, smtpConfigured: false };

  function chanFields(kind) {
    const wrap = $("chanFields");
    if (!wrap) return;
    const blocks = {
      connectwise: [
        ["site", "Site URL", "https://na.myconnectwise.net"],
        ["company", "Company", ""],
        ["publicKey", "Public key", ""],
        ["privateKey", "Private key", ""],
        ["clientId", "Client id", ""],
        ["boardId", "Board id", "1"],
      ],
      halo: [
        ["base", "Site URL", "https://example.halopsa.com"],
        ["clientId", "Client id", ""],
        ["clientSecret", "Client secret", ""],
      ],
      autotask: [
        ["base", "API URL", "https://webservices.autotask.net/atservicesrest/v1.0"],
        ["user", "User", ""],
        ["secret", "Secret", ""],
        ["integrationCode", "Integration code", ""],
      ],
      webhook: [["url", "HTTPS URL", "https://example.com/tickets"]],
      slack: [["url", "Webhook URL", "https://hooks.slack.com/services/…"]],
      teams: [["url", "Webhook URL", "https://outlook.office.com/webhook/…"]],
    };
    wrap.innerHTML = (blocks[kind] || []).map(([key, label, placeholder]) =>
      `<label>${esc(label)}<input data-chan="${esc(key)}" placeholder="${esc(placeholder)}" ${/key|secret|password/i.test(key) ? "type=\"password\"" : ""} /></label>`
    ).join("");
  }

  function paintAlerts() {
    const smtp = $("alertSmtp");
    if (smtp) {
      smtp.textContent = alertState.smtpConfigured
        ? "Email is ready on this host."
        : "Email sends after SMTP_HOST and SMTP_FROM are set on the host. Ticket systems send as soon as the connection is saved.";
    }
    const metric = $("alertMetric");
    if (metric && !metric.dataset.ready) {
      metric.innerHTML = Object.entries(alertState.metrics || {}).map(([id, label]) =>
        `<option value="${esc(id)}">${esc(label)}</option>`
      ).join("");
      metric.dataset.ready = "1";
    }
    const biz = $("alertBusiness");
    if (biz) {
      const current = biz.value;
      biz.innerHTML = `<option value="">All accounts</option>` + businessesCache.map((b) =>
        `<option value="${esc(b.business_id)}">${esc(b.business_name || b.business_id)}</option>`
      ).join("");
      if ([...biz.options].some((o) => o.value === current)) biz.value = current;
    }
    const picks = $("alertChannels");
    if (picks) {
      picks.innerHTML = (alertState.channels || []).map((c) =>
        `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.kind)})</option>`
      ).join("");
    }
    const rules = $("ruleList");
    if (rules) {
      rules.innerHTML = (alertState.rules || []).map((r) =>
        `<li><span><b>${esc(r.name)}</b><br><span class="hint">${esc((alertState.metrics || {})[r.metric] || r.metric)} ${esc(r.operator)} ${esc(r.threshold)}</span></span><button type="button" class="btn ghost" data-del-rule="${esc(r.id)}">Remove</button></li>`
      ).join("") || `<li><span class="hint">No conditions yet.</span></li>`;
    }
    const chans = $("chanList");
    if (chans) {
      chans.innerHTML = (alertState.channels || []).map((c) =>
        `<li><span>${esc(c.name)} <span class="hint">${esc(c.kind)}</span></span><button type="button" class="btn ghost" data-del-chan="${esc(c.id)}">Remove</button></li>`
      ).join("");
    }
    const log = $("alertLog");
    if (log) {
      log.innerHTML = (alertState.deliveries || []).map((d) =>
        `<tr><td>${esc(String(d.createdAt).slice(0, 16))}</td><td>${esc(d.kind)}</td><td>${esc(d.target)}</td><td>${esc(d.status)}</td><td>${esc(d.detail)}</td></tr>`
      ).join("") || `<tr><td colspan="5">Nothing sent yet.</td></tr>`;
    }
  }

  async function loadAlerts() {
    try {
      alertState = await api("/api/partner/alerts");
      paintAlerts();
      chanFields($("chanKind")?.value || "connectwise");
    } catch (err) {
      const msg = $("alertMsg");
      if (msg) msg.textContent = String(err.message || err);
    }
  }

  $("chanKind")?.addEventListener("change", () => chanFields($("chanKind").value));

  $("alertRuleForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const selected = [...($("alertChannels")?.selectedOptions || [])].map((o) => o.value);
    try {
      alertState = await api("/api/partner/alerts/rules", {
        method: "POST",
        body: JSON.stringify({
          name: $("alertName").value,
          businessId: $("alertBusiness").value,
          metric: $("alertMetric").value,
          operator: $("alertOp").value,
          threshold: $("alertThreshold").value,
          sendAlert: $("alertSend").checked,
          sendReport: $("alertReport").checked,
          includeMembers: $("alertMembers").checked,
          extraEmails: $("alertEmails").value,
          channelIds: selected,
        }),
      });
      $("alertName").value = "";
      paintAlerts();
      $("alertMsg").textContent = "Condition saved.";
    } catch (err) {
      $("alertMsg").textContent = String(err.message || err);
    }
  });

  $("alertChannelForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const config = {};
    document.querySelectorAll("#chanFields [data-chan]").forEach((input) => {
      config[input.getAttribute("data-chan")] = input.value.trim();
    });
    try {
      alertState = await api("/api/partner/alerts/channels", {
        method: "POST",
        body: JSON.stringify({ name: $("chanName").value, kind: $("chanKind").value, config }),
      });
      $("chanName").value = "";
      paintAlerts();
      $("alertMsg").textContent = "Connection saved. Secrets stay on the server.";
    } catch (err) {
      $("alertMsg").textContent = String(err.message || err);
    }
  });

  $("alertRun")?.addEventListener("click", async () => {
    $("alertMsg").textContent = "Checking conditions…";
    try {
      alertState = await api("/api/partner/alerts/run", { method: "POST", body: "{}" });
      paintAlerts();
      $("alertMsg").textContent = `Matched ${alertState.matched || 0} condition(s).`;
    } catch (err) {
      $("alertMsg").textContent = String(err.message || err);
    }
  });

  $("pviewAlerts")?.addEventListener("click", async (e) => {
    const rule = e.target.closest("[data-del-rule]");
    const chan = e.target.closest("[data-del-chan]");
    if (!rule && !chan) return;
    const path = rule ? "/api/partner/alerts/rules/delete" : "/api/partner/alerts/channels/delete";
    const id = rule ? rule.getAttribute("data-del-rule") : chan.getAttribute("data-del-chan");
    try {
      alertState = await api(path, { method: "POST", body: JSON.stringify({ id }) });
      paintAlerts();
    } catch (err) {
      $("alertMsg").textContent = String(err.message || err);
    }
  });

  document.querySelectorAll("[data-pview]").forEach((tab) => {
    tab.addEventListener("click", () => {
      if (tab.hasAttribute("data-scroll-risk")) {
        $("overviewRiskPanel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      if (tab.hasAttribute("data-nav-parent") && tab.hasAttribute("data-collapsible")) {
        const group = tab.getAttribute("data-nav-parent");
        const sub = navGroupSubnav(group);
        setNavGroupOpen(group, !!sub && sub.hidden, { persist: true });
        return;
      }
      setPView(viewForConsole(tab.getAttribute("data-pview")));
    });
  });
  initNavGroups();

  const loginForm = $("loginForm");
  const loginBtn = loginForm ? loginForm.querySelector('button[type="submit"]') : null;
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      $("loginErr").textContent = "";
      if (loginBtn) {
        loginBtn.disabled = true;
        loginBtn.textContent = "Signing in…";
      }
      try {
        const me = await api("/api/partner/login", {
          method: "POST",
          body: JSON.stringify({ email: $("email").value, password: $("password").value }),
        });
        await enterPartnerSession(me);
      } catch (err) {
        $("loginErr").textContent = String(err.message || err);
      } finally {
        if (loginBtn) {
          loginBtn.disabled = false;
          loginBtn.textContent = "Sign in";
        }
      }
    });
  }

  const paywallCheckout = $("paywallCheckout");
  if (paywallCheckout) paywallCheckout.addEventListener("click", () => startPaywallCheckout());
  const paywallRefresh = $("paywallRefresh");
  if (paywallRefresh) paywallRefresh.addEventListener("click", () => refreshPartnerAccess());
  $("manageAccount")?.addEventListener("click", () => {
    if (window.GlowAccount && typeof window.GlowAccount.open === "function") {
      window.GlowAccount.open();
      return;
    }
    const clerk = window.__glowClerk;
    if (clerk && typeof clerk.openUserProfile === "function") clerk.openUserProfile();
  });

  document.querySelectorAll("#paywallSignOut, #unauthSignOut").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        if (window.__glowClerk) {
          await window.__glowClerk.signOut({ redirectUrl: "/partner/sign-in" });
          return;
        }
        await api("/api/partner/logout", { method: "POST", body: "{}" });
      } catch (_) {}
      clerkToken = null;
      showLogin();
    });
  });

  let freeUseOptionsLoaded = false;
  async function ensureFreeUseOptions() {
    if (freeUseOptionsLoaded) return;
    const size = $("furSize");
    const devices = $("furDevices");
    const mail = $("paywallSupportMail");
    try {
      const data = await api("/api/partner/free-use/options");
      if (size) {
        (data.companySizes || []).forEach((opt) => {
          const o = document.createElement("option");
          o.value = opt.id;
          o.textContent = opt.label;
          size.appendChild(o);
        });
      }
      if (devices) {
        (data.deviceCounts || []).forEach((opt) => {
          const o = document.createElement("option");
          o.value = opt.id;
          o.textContent = opt.label;
          devices.appendChild(o);
        });
      }
      if (mail && data.supportEmail) {
        mail.href = `mailto:${data.supportEmail}?subject=${encodeURIComponent("GLOW Ops support")}`;
      }
      freeUseOptionsLoaded = true;
    } catch (_) {}
  }

  function closePaywallFreeModal() {
    const modal = $("paywallFreeModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("glow-modal-open");
    const toggle = $("paywallFreeToggle");
    if (toggle) toggle.setAttribute("aria-expanded", "false");
  }

  async function openPaywallFreeModal() {
    const modal = $("paywallFreeModal");
    if (!modal) return;
    await ensureFreeUseOptions();
    const email = clerkEmail() || (($("paywallEmail") && $("paywallEmail").textContent) || "");
    if ($("furEmail") && email) $("furEmail").value = email;
    modal.hidden = false;
    document.body.classList.add("glow-modal-open");
    const toggle = $("paywallFreeToggle");
    if (toggle) toggle.setAttribute("aria-expanded", "true");
    const first = $("furName");
    if (first) first.focus();
  }

  async function loadFreeUseRequestStatus() {
    const status = $("furStatus") || $("paywallStatus");
    const toggle = $("paywallFreeToggle");
    try {
      await ensureFreeUseOptions();
      const email = clerkEmail() || (($("paywallEmail") && $("paywallEmail").textContent) || "");
      if ($("furEmail") && email && !$("furEmail").value) $("furEmail").value = email;
      const data = await api("/api/partner/free-use/request");
      const req = data && data.request;
      if (!req) return;
      if (req.status === "pending") {
        closePaywallFreeModal();
        if (toggle) {
          toggle.disabled = true;
          toggle.textContent = "Free-use request pending review";
        }
        if (status) status.textContent = "Your free-use application is in review. We will email you when it is decided.";
        if ($("paywallStatus")) {
          $("paywallStatus").textContent = "Your free-use application is in review. We will email you when it is decided.";
        }
      } else if (req.status === "approved") {
        closePaywallFreeModal();
        if (toggle) {
          toggle.disabled = true;
          toggle.textContent = "Free-use approved — refresh access";
        }
        if ($("paywallStatus")) $("paywallStatus").textContent = "Free-use was approved. Click Refresh access.";
      } else if (req.status === "denied") {
        if (toggle) {
          toggle.disabled = false;
          toggle.textContent = "Request free-use again";
        }
        if ($("paywallStatus")) {
          $("paywallStatus").textContent = "Previous free-use request was denied. You can apply again or start a Stripe trial.";
        }
      }
    } catch (_) {}
  }

  const paywallFreeToggle = $("paywallFreeToggle");
  if (paywallFreeToggle) {
    paywallFreeToggle.addEventListener("click", async () => {
      if (paywallFreeToggle.disabled) return;
      const modal = $("paywallFreeModal");
      if (modal && !modal.hidden) closePaywallFreeModal();
      else await openPaywallFreeModal();
    });
  }
  ["furCancel", "furCancelSecondary", "paywallFreeBackdrop"].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener("click", () => closePaywallFreeModal());
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const modal = $("paywallFreeModal");
    if (modal && !modal.hidden) {
      e.preventDefault();
      closePaywallFreeModal();
    }
  });
  const paywallFreeForm = $("paywallFreeForm");
  if (paywallFreeForm) {
    paywallFreeForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const status = $("furStatus");
      const btn = $("furSubmit");
      try {
        if (btn) btn.disabled = true;
        if (status) status.textContent = "Submitting…";
        const out = await api("/api/partner/free-use/request", {
          method: "POST",
          body: JSON.stringify({
            contactName: $("furName")?.value || "",
            email: $("furEmail")?.value || "",
            company: $("furCompany")?.value || "",
            website: $("furWebsite")?.value || "",
            titleRole: $("furTitle")?.value || "",
            companySize: $("furSize")?.value || "",
            deviceCount: $("furDevices")?.value || "",
            industry: $("furIndustry")?.value || "",
            phone: $("furPhone")?.value || "",
            useCase: $("furUseCase")?.value || "",
          }),
        });
        const doneMsg = out.notified && out.notified.ok
          ? "Submitted. Support was notified — we will review and email you."
          : "Submitted for review. Refresh access after you hear back.";
        if (status) status.textContent = doneMsg;
        if ($("paywallStatus")) $("paywallStatus").textContent = doneMsg;
        closePaywallFreeModal();
        if (paywallFreeToggle) {
          paywallFreeToggle.disabled = true;
          paywallFreeToggle.textContent = "Free-use request pending review";
        }
      } catch (err) {
        if (status) status.textContent = String(err.message || err);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  async function renderFreeUseRequests() {
    const list = $("freeUseList");
    const status = $("freeUseStatus");
    if (!list) return;
    const filter = ($("freeUseFilter") && $("freeUseFilter").value) || "pending";
    try {
      if (status) status.textContent = "Loading requests…";
      const data = await api(`/api/partner/admin/free-use-requests?status=${encodeURIComponent(filter)}`);
      const rows = data.requests || [];
      if (!rows.length) {
        list.innerHTML = `<li class="free-use-empty">No ${filter === "all" ? "" : filter + " "}free-use requests.</li>`;
        if (status) status.textContent = "0 requests";
        return;
      }
      if (status) status.textContent = `${rows.length} request${rows.length === 1 ? "" : "s"}`;
      list.innerHTML = rows
        .map((r) => {
          const pending = r.status === "pending";
          return `<li data-fur-id="${esc(r.id)}">
            <div class="fur-top">
              <strong>${esc(r.contactName || r.email || "Applicant")}</strong>
              <span class="pay-flag ${r.status === "approved" ? "free" : r.status === "denied" ? "failed" : ""}">${esc(r.status)}</span>
            </div>
            <p class="fur-meta">${esc(r.email || "")} · ${esc(r.company || "—")} · size ${esc(r.companySize || "—")} · devices ${esc(r.deviceCount || "—")}${r.industry ? ` · ${esc(r.industry)}` : ""}${r.website ? ` · ${esc(r.website)}` : ""}</p>
            <p class="fur-use">${esc(r.useCase || "")}</p>
            ${pending ? `<div class="fur-actions">
              <button type="button" class="btn lime" data-fur-approve="${esc(r.id)}">Approve free use</button>
              <button type="button" class="btn ghost" data-fur-deny="${esc(r.id)}">Deny</button>
            </div>` : (r.adminNote ? `<p class="fur-meta">Note: ${esc(r.adminNote)}</p>` : "")}
          </li>`;
        })
        .join("");
    } catch (err) {
      list.innerHTML = "";
      if (status) status.textContent = String(err.message || err);
    }
  }

  const freeUseList = $("freeUseList");
  if (freeUseList) {
    freeUseList.addEventListener("click", async (e) => {
      const approveBtn = e.target.closest("[data-fur-approve]");
      const denyBtn = e.target.closest("[data-fur-deny]");
      if (!approveBtn && !denyBtn) return;
      const id = (approveBtn || denyBtn).getAttribute(approveBtn ? "data-fur-approve" : "data-fur-deny");
      const approve = Boolean(approveBtn);
      const ok = await openAdminConfirm(
        approve
          ? {
              title: "Approve free-use license",
              lead: "Grant a free-use license to this partner?",
              bullets: [
                "They skip Stripe and get dashboard access with free use (1 business).",
                "You can switch them to real billing later from Licensing actions.",
                "Use this for test accounts you trust.",
              ],
              requireCheck: true,
              checkLabel: "I reviewed their survey and approve free use",
              confirmLabel: "Approve free use",
              danger: false,
            }
          : {
              title: "Deny free-use request",
              lead: "Deny this free-use application?",
              bullets: [
                "They stay on the paywall and can still start a Stripe trial.",
                "They can submit another request later.",
              ],
              requireCheck: true,
              checkLabel: "I confirm this request should be denied",
              confirmLabel: "Deny request",
              danger: true,
            }
      );
      if (!ok) return;
      const status = $("freeUseStatus");
      try {
        if (status) status.textContent = approve ? "Approving…" : "Denying…";
        await api(`/api/partner/admin/free-use-requests/${encodeURIComponent(id)}/decide`, {
          method: "POST",
          body: JSON.stringify({ approve }),
        });
        await renderFreeUseRequests();
        renderAdminBilling();
      } catch (err) {
        if (status) status.textContent = String(err.message || err);
      }
    });
  }
  $("freeUseRefresh")?.addEventListener("click", () => renderFreeUseRequests());
  $("freeUseFilter")?.addEventListener("change", () => renderFreeUseRequests());

  const logoutBtn = $("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      try {
        if (window.__glowClerk) {
          await window.__glowClerk.signOut({ redirectUrl: "/partner/" });
          return;
        }
        await api("/api/partner/logout", { method: "POST", body: "{}" });
      } catch (_) {}
      clerkToken = null;
      showLogin();
      if (clerkEnabled) mountClerkSignIn();
    });
  }

  let globalAgentCache = null;

  function paintGlobalAgent(data) {
    globalAgentCache = { ...(globalAgentCache || {}), ...(data || {}) };
    const current = globalAgentCache;
    const mode = $("globalAutoUpdateMode");
    const list = $("globalCollectorList");
    const summary = $("globalCollectorSummary");
    const status = $("globalAgentStatus");
    if (mode) {
      mode.value = current.autoUpdate ? "automatic" : "manual";
      mode.disabled = current.autoUpdateReady === false;
    }
    if (list) {
      const labels = current.collectorLabels || {};
      const collectors = current.collectors || {};
      list.innerHTML = Object.keys(collectors)
        .map(
          (key) =>
            `<label class="global-collector"><input type="checkbox" data-gcol="${esc(key)}" ${
              collectors[key] ? "checked" : ""
            } /> <span>${esc(labels[key] || key)}</span></label>`
        )
        .join("");
    }
    if (summary) {
      const off = Object.keys(current.collectors || {}).filter((k) => !current.collectors[k]).length;
      summary.textContent = off ? `${off} off` : "all on";
    }
    if (status) {
      const notes = [];
      if (!current.ready) notes.push("Agent policy storage is not live yet — apply migration 04.");
      if (current.autoUpdateReady === false) notes.push("Auto updates are not live yet — apply migration 11.");
      if (!notes.length) {
        const n = Number(current.businesses || 0);
        notes.push(`Applies to ${n} business${n === 1 ? "" : "es"} in this partner account.`);
      }
      status.textContent = notes.join(" ");
    }
  }

  async function loadGlobalAgentSettings() {
    const status = $("globalAgentStatus");
    if (status) status.textContent = "Loading global agent settings…";
    try {
      paintGlobalAgent(await api("/api/partner/agent-global"));
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  }

  document.querySelector("#globalCollectorList")?.addEventListener("change", () => {
    const boxes = [...document.querySelectorAll("#globalCollectorList [data-gcol]")];
    const off = boxes.filter((b) => !b.checked).length;
    const summary = $("globalCollectorSummary");
    if (summary) summary.textContent = off ? `${off} off` : "all on";
  });

  $("globalAgentSave")?.addEventListener("click", async () => {
    const status = $("globalAgentStatus");
    const mode = $("globalAutoUpdateMode");
    const collectors = {};
    document.querySelectorAll("#globalCollectorList [data-gcol]").forEach((box) => {
      collectors[box.getAttribute("data-gcol")] = !!box.checked;
    });
    if (status) status.textContent = "Saving global agent settings…";
    try {
      const body = {};
      if (Object.keys(collectors).length) body.collectors = collectors;
      if (mode && !mode.disabled) body.autoUpdate = mode.value === "automatic";
      const saved = await api("/api/partner/agent-global", {
        method: "POST",
        body: JSON.stringify(body),
      });
      paintGlobalAgent(saved);
      const n = Number(saved.businesses ?? globalAgentCache?.businesses ?? 0);
      if (status) status.textContent = `Saved global agent settings for ${n} business${n === 1 ? "" : "es"}.`;
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  });

  function paintMailSettings(data) {
    const d = data || {};
    const set = (id, value) => {
      const el = $(id);
      if (el) el.value = value == null ? "" : String(value);
    };
    set("mailFromEmail", d.email || "");
    set("mailFromName", d.fromName || "");
    set("mailReplyTo", d.replyTo || "");
    set("mailSmtpHost", d.smtpHost || "");
    set("mailSmtpPort", d.smtpPort || 587);
    set("mailSmtpUser", d.smtpUser || "");
    const pwd = $("mailSmtpPassword");
    if (pwd) pwd.value = "";
    const enabled = $("mailEnabled");
    if (enabled) enabled.checked = d.enabled !== false;
    return d;
  }

  async function loadMailSettings() {
    const status = $("mailSettingsStatus");
    if (status) status.textContent = "Loading email settings…";
    try {
      const data = paintMailSettings(await api("/api/partner/mail-settings"));
      if (status) {
        const bits = [];
        if (data.email) bits.push(`Alerts from ${data.email}.`);
        if (data.smtpHost) bits.push("Custom SMTP mailbox connected.");
        else if (data.email) bits.push("Uses the platform SMTP gateway.");
        bits.push(data.platformSmtp ? "Platform email is configured." : "Platform SMTP is not configured on this host yet.");
        status.textContent = bits.join(" ");
      }
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  }

  function mailSettingsPayload() {
    return {
      email: ($("mailFromEmail")?.value || "").trim(),
      fromName: ($("mailFromName")?.value || "").trim(),
      replyTo: ($("mailReplyTo")?.value || "").trim(),
      smtpHost: ($("mailSmtpHost")?.value || "").trim(),
      smtpPort: Number($("mailSmtpPort")?.value || 587),
      smtpUser: ($("mailSmtpUser")?.value || "").trim(),
      smtpPassword: $("mailSmtpPassword")?.value || "",
      enabled: !!$("mailEnabled")?.checked,
    };
  }

  $("mailSettingsForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = $("mailSettingsStatus");
    if (status) status.textContent = "Saving email settings…";
    try {
      const saved = await api("/api/partner/mail-settings", {
        method: "POST",
        body: JSON.stringify(mailSettingsPayload()),
      });
      paintMailSettings({ ...saved, passwordSet: saved.passwordSet });
      if (status) status.textContent = saved.email ? `Saved. Alerts will be sent from ${saved.email}.` : "Saved. Add a From email to send alerts from your mailbox.";
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  });

  $("mailSettingsTest")?.addEventListener("click", async () => {
    const status = $("mailSettingsStatus");
    const to = ($("mailFromEmail")?.value || "").trim();
    if (status) status.textContent = "Sending test email…";
    try {
      const out = await api("/api/partner/mail-settings/test", {
        method: "POST",
        body: JSON.stringify(to ? { to } : {}),
      });
      if (status) status.textContent = `Test email sent to ${out.to}.`;
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  });

  async function loadSettingsServiceStatus() {
    const el = $("settingsServiceStatus");
    if (!el) return;
    try {
      const res = await fetch("/api/health", { credentials: "same-origin", cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      el.textContent = res.ok && data.ok !== false ? "Service healthy." : "Service degraded.";
    } catch (_) {
      el.textContent = "Service unreachable.";
    }
  }
  $("settingsRefreshStatus")?.addEventListener("click", loadSettingsServiceStatus);
  $("settingsHelpOpen")?.addEventListener("click", () => setHelpOpen(true));

  const brandNameForm = $("brandNameForm");
  if (brandNameForm) {
    brandNameForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = $("brandName");
      const status = $("brandNameStatus");
      const name = (input?.value || "").trim();
      try {
        if (status) status.textContent = "Saving…";
        const saved = await api("/api/partner/brand", {
          method: "POST",
          body: JSON.stringify({ name }),
        });
        brandName = String(saved.brandName || "");
        if (input) input.value = brandName;
        paintGlobalLogo();
        if (status) status.textContent = brandName ? "Saved." : "Using GLOW Ops.";
      } catch (err) {
        if (status) status.textContent = String(err.message || err);
      }
    });
  }
  const globalLogoFile = $("globalLogoFile");
  if (globalLogoFile) {
    globalLogoFile.addEventListener("change", async () => {
      const file = globalLogoFile.files && globalLogoFile.files[0];
      globalLogoFile.value = "";
      const hint = $("globalLogoHint");
      if (!file) return;
      try {
        if (hint) hint.textContent = "Saving…";
        await uploadLogo(file, "");
      } catch (err) {
        if (hint) hint.textContent = String(err.message || err);
      }
    });
  }
  const globalLogoRemove = $("globalLogoRemove");
  if (globalLogoRemove) {
    globalLogoRemove.addEventListener("click", async () => {
      const hint = $("globalLogoHint");
      try {
        if (hint) hint.textContent = "Removing…";
        await api("/api/partner/logo", { method: "POST", body: JSON.stringify({ remove: true }) });
        dropLogo("");
        paintGlobalLogo();
      } catch (err) {
        if (hint) hint.textContent = String(err.message || err);
      }
    });
  }
  const bizLogoFile = $("bizLogoFile");
  if (bizLogoFile) {
    bizLogoFile.addEventListener("change", async () => {
      const file = bizLogoFile.files && bizLogoFile.files[0];
      const businessId = pendingLogoBiz;
      bizLogoFile.value = "";
      pendingLogoBiz = "";
      if (!file || !businessId) return;
      try {
        await uploadLogo(file, businessId);
      } catch (err) {
        alert(String(err.message || err));
      }
    });
  }

  function billMoney(cents) {
    if (cents === null || cents === undefined || cents === "") return "—";
    return "$" + (Number(cents) / 100).toFixed(2);
  }

  function billWhen(unix) {
    if (!unix) return "—";
    return new Date(Number(unix) * 1000).toLocaleDateString();
  }

  let billingCache = null;

  function seatBlockMessage(bill) {
    if (!bill || bill.canAddBusiness) return "";
    if (bill.license === "free") {
      return "Free-use license: limited to 1 business. Open Billing to switch to a paid plan.";
    }
    if (bill.seatError) return String(bill.seatError);
    if (!bill.linked) return "Complete checkout first before adding a business.";
    return "An active subscription is required before adding a business.";
  }

  function applyBizSeatGate(bill) {
    const form = $("addBizForm");
    const wrap = $("bizAddWrap");
    const openBtn = $("bizOnboardOpen");
    const nameInput = $("newBizName");
    const submit = form ? form.querySelector('button[type="submit"]') : null;
    const st = $("addBizStatus");
    if (!bill) return;
    const allowed = !!bill.canAddBusiness;
    const blockMsg = seatBlockMessage(bill);
    if (openBtn) {
      openBtn.disabled = !allowed;
      openBtn.title = allowed ? "" : blockMsg;
    }
    if (nameInput) {
      nameInput.disabled = !allowed;
      nameInput.title = allowed ? "" : blockMsg;
    }
    if (submit) {
      submit.disabled = !allowed;
      submit.title = allowed ? "" : blockMsg;
    }
    if (wrap) {
      wrap.dataset.blocked = allowed ? "0" : "1";
      wrap.setAttribute("aria-disabled", allowed ? "false" : "true");
    }
    if (!allowed && typeof closeOnboard === "function") closeOnboard();
    const banner = $("addBizBanner");
    const billCta = $("addBizBillingCta");
    if (st && !allowed) {
      st.textContent = blockMsg;
      if (banner) banner.hidden = false;
      if (billCta) {
        billCta.hidden = false;
        if (!billCta.dataset.wired) {
          billCta.dataset.wired = "1";
          billCta.addEventListener("click", () => {
            const navBill = document.querySelector('[data-pview="billing"], [data-view="billing"]');
            if (navBill) navBill.click();
          });
        }
      }
    } else if (st && allowed && /Free-use license|checkout first|No seats available|paid seat|Open Billing/i.test(st.textContent || "")) {
      st.textContent = "";
      if (banner) banner.hidden = true;
      if (billCta) billCta.hidden = true;
    } else if (banner && st) {
      banner.hidden = !(st.textContent || "").trim();
      if (billCta) billCta.hidden = true;
    }
  }

  function billDisplayEmail(bill) {
    const raw = String(bill.email || "").trim();
    if (!raw || bill.emailSynthetic) {
      const clerk =
        window.__glowClerk?.user?.primaryEmailAddress?.emailAddress ||
        window.__glowClerk?.user?.emailAddresses?.[0]?.emailAddress ||
        "";
      return String(clerk || "").trim();
    }
    return raw;
  }

  function paintTrialReminder(bill) {
    const banner = $("trialReminderBanner");
    const text = $("trialReminderText");
    if (!banner || !text) return;
    const end = Number(bill && bill.trialEnd);
    const trialing = bill && bill.license !== "free" && bill.status === "trialing" && end > 0;
    const daysLeft = trialing ? Math.ceil((end * 1000 - Date.now()) / 86400000) : 0;
    const stage = daysLeft <= 1 ? "final" : daysLeft <= 4 ? "day10" : "";
    let dismissed = "";
    try {
      dismissed = sessionStorage.getItem("glowops-trial-banner") || "";
    } catch (e) {}
    if (!trialing || !stage || dismissed === `${end}:${stage}`) {
      banner.hidden = true;
      return;
    }
    const when = new Date(end * 1000).toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    text.textContent =
      stage === "final"
        ? "Your trial ends today. Pay to keep devices enrolled and checking in."
        : `Your trial ends on ${when}. Pay to keep devices enrolled.`;
    banner.hidden = false;
    banner.dataset.stage = stage;
    banner.dataset.trialEnd = String(end);
  }

  const PRICING = {
    platform: 59,
    tiers: [
      { rate: 0.3, label: "Tier 1–100", rateLabel: "$0.30/device" },
      { rate: 0.18, label: "Tier 101–1,000", rateLabel: "$0.18/device" },
      { rate: 0.12, label: "Tier 1,001+", rateLabel: "$0.12/device" },
    ],
  };

  function graduatedDeviceFee(billable) {
    const n = Math.max(0, Math.floor(Number(billable) || 0));
    const tier1 = Math.min(n, 100);
    const tier2 = Math.min(Math.max(n - 100, 0), 900);
    const tier3 = Math.max(n - 1000, 0);
    const tier1Fee = tier1 * PRICING.tiers[0].rate;
    const tier2Fee = tier2 * PRICING.tiers[1].rate;
    const tier3Fee = tier3 * PRICING.tiers[2].rate;
    return {
      billable: n,
      tier1,
      tier2,
      tier3,
      tier1Fee,
      tier2Fee,
      tier3Fee,
      fee: tier1Fee + tier2Fee + tier3Fee,
    };
  }

  function devicePlanQuote(devices) {
    const total = Math.max(5, Math.floor(Number(devices) || 5));
    const fees = graduatedDeviceFee(total - 5);
    return { total, ...fees, monthly: PRICING.platform + fees.fee };
  }

  function devicePlanTier(devices) {
    const q = devicePlanQuote(devices);
    if (!q.billable) return { label: "5 included", rate: 0 };
    if (q.billable <= 100) return { label: `${PRICING.tiers[0].label} · ${PRICING.tiers[0].rateLabel}`, rate: PRICING.tiers[0].rate };
    if (q.billable <= 1000) return { label: `${PRICING.tiers[1].label} · ${PRICING.tiers[1].rateLabel}`, rate: PRICING.tiers[1].rate };
    return { label: `${PRICING.tiers[2].label} · ${PRICING.tiers[2].rateLabel}`, rate: PRICING.tiers[2].rate };
  }

  function devicePlanQuoteHtml(devices) {
    const q = devicePlanQuote(devices);
    const tier = devicePlanTier(devices);
    const rows = [
      `<div class="bill-qrow"><span>Platform · 5 devices included</span><span>${moneyUsd(PRICING.platform)}</span></div>`,
    ];
    if (q.tier1) {
      rows.push(
        `<div class="bill-qrow"><span>${q.tier1.toLocaleString("en-US")} extra × $${PRICING.tiers[0].rate.toFixed(2)}</span><span>${moneyUsd(q.tier1Fee)}</span></div>`
      );
    }
    if (q.tier2) {
      rows.push(
        `<div class="bill-qrow"><span>${q.tier2.toLocaleString("en-US")} extra × $${PRICING.tiers[1].rate.toFixed(2)}</span><span>${moneyUsd(q.tier2Fee)}</span></div>`
      );
    }
    if (q.tier3) {
      rows.push(
        `<div class="bill-qrow"><span>${q.tier3.toLocaleString("en-US")} extra × $${PRICING.tiers[2].rate.toFixed(2)}</span><span>${moneyUsd(q.tier3Fee)}</span></div>`
      );
    }
    if (!q.billable) {
      rows.push(`<div class="bill-qrow is-muted"><span>All devices included · no extra fee</span><span>$0.00</span></div>`);
    }
    return `<div class="bill-quote-head">
      <div class="bill-quote-amount"><strong>${moneyUsd(q.monthly)}</strong><span>/ month</span></div>
      <span class="bill-tier-chip">${esc(tier.label)}</span>
    </div>
    <div class="bill-quote-rows">${rows.join("")}</div>`;
  }

  function paintBillLicenseQuote(devices) {
    const quote = $("billLicenseQuote");
    if (!quote) return;
    quote.innerHTML = devicePlanQuoteHtml(devices);
  }

  function paintBilling(bill) {
    billingCache = bill;
    paintTrialReminder(bill);
    const status = $("billStatus");
    const facts = $("billFacts");
    const license = $("billLicense");
    const copy = $("billLicenseCopy");
    const on = $("billFreeOn");
    const off = $("billFreeOff");
    const portal = $("billPortal");
    const resume = $("billResumeBilling");
    const cancelBtn = $("billCancel");
    const managePanel = $("billManagePanel");
    const manageCopy = $("billManageCopy");
    const keepBox = $("billKeepOffer");
    const licensesCopy = $("billLicensesCopy");
    const licenseMeter = $("billLicenseMeter");
    const licenseInput = $("billLicenseInput");
    const licensesForm = $("billLicensesForm");
    const checkoutBtn = $("billCheckout");
    const updateBtn = $("billUpdateLicenses");

    const free = bill.license === "free";
    const linked = !!bill.linked;
    const configured = !!bill.configured;
    const state = String(bill.status || "");
    const trialing = linked && state === "trialing";
    const active = linked && state === "active";
    const pastDue = linked && ["past_due", "unpaid", "incomplete", "incomplete_expired"].includes(state);
    const canceled = linked && state === "canceled";
    const email = billDisplayEmail(bill);
    const bizCount = Number(bill.businessCount || 0);
    const included = Number(bill.includedDevices != null ? bill.includedDevices : 5);
    const enrolled = Number(bill.deviceCount || 0);
    const deviceQty = Number(bill.deviceQuantity || 0);
    const billedDevices = free
      ? 0
      : Number(bill.billableDeviceCount != null ? bill.billableDeviceCount : deviceQty);
    const trialEnd = Number(bill.trialEnd || 0);
    const trialDaysLeft = trialEnd
      ? Math.max(0, Math.ceil((trialEnd * 1000 - Date.now()) / 86400000))
      : null;
    const covered = Math.max(included, included + deviceQty);
    const planDevices = Math.max(covered, enrolled);
    const statusLabel = free
      ? "Free use"
      : !linked
        ? "No subscription"
        : trialing
          ? "Trial"
          : active
            ? "Paid"
            : pastDue
              ? "Payment failed"
              : canceled
                ? "Canceled"
                : String(state || "—");

    if (status) {
      if (!configured && !free) {
        status.textContent = "Billing is not configured on this host yet.";
      } else if (!free && linked && bill.error) {
        status.textContent = bill.error;
      } else {
        status.textContent = "";
      }
    }

    if (facts) {
      const planValue = free
        ? "Free use · not billed"
        : trialing
          ? `Trial${trialDaysLeft == null ? "" : ` · ${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} left`}`
          : active
            ? `$${PRICING.platform}/mo platform${deviceQty ? ` + ${deviceQty} extra license${deviceQty === 1 ? "" : "s"}` : ""}`
            : pastDue
              ? "Payment needs attention"
              : canceled
                ? "Canceled"
                : "No subscription";
      const invoiceValue = trialing
        ? trialEnd
          ? billWhen(trialEnd)
          : "—"
        : linked && bill.nextInvoiceAt
          ? `${billMoney(bill.nextAmount)} · ${billWhen(bill.nextInvoiceAt)}`
          : "—";
      const rows = [
        ["Status", statusLabel],
        ["Plan", planValue],
        ["Billing email", email || "—"],
        ["Devices enrolled", String(enrolled)],
        ["Businesses", free ? `${bizCount} / 1` : `${bizCount} · unlimited`],
        [trialing ? "Trial ends" : "Next invoice", invoiceValue],
      ];
      facts.innerHTML = rows
        .map(([label, value]) => `<div class="bill-fact"><span>${esc(label)}</span><strong>${esc(String(value))}</strong></div>`)
        .join("");
    }

    const showCheckout = configured && !linked;
    const showResume = free && linked;
    const showUpdate = active && !free;
    const showPortal = !free && linked;
    const showForm = configured && (showCheckout || showUpdate);
    if (licensesForm) licensesForm.hidden = !showForm;
    if (checkoutBtn) checkoutBtn.hidden = !showCheckout;
    if (updateBtn) updateBtn.hidden = !showUpdate;
    if (resume) resume.hidden = !showResume;
    if (licenseInput) {
      const fallback = showUpdate ? planDevices : Math.max(included, enrolled);
      if (document.activeElement !== licenseInput || !licenseInput.value) {
        licenseInput.value = String(fallback);
      }
      paintBillLicenseQuote(licenseInput.value);
    }
    if (licensesCopy) {
      const deviceWord = enrolled === 1 ? "device" : "devices";
      if (free) {
        licensesCopy.textContent = linked
          ? `You have ${enrolled} ${deviceWord} enrolled. Free use doesn't bill devices. Switch to a paid plan to add device licenses.`
          : `You have ${enrolled} ${deviceWord} enrolled. Free use doesn't bill devices. Start a paid plan below to add device licenses.`;
      } else if (!configured) {
        licensesCopy.textContent = "Billing is not configured on this host yet.";
      } else if (!linked) {
        licensesCopy.textContent = `You have ${enrolled} ${deviceWord} enrolled. Your plan includes ${included} devices — choose how many devices to cover.`;
      } else if (trialing) {
        licensesCopy.textContent = `You have ${enrolled} ${deviceWord} enrolled. Your trial covers up to ${bill.trialDeviceLimit || included} devices; extra device licenses are set once the plan is paid.`;
      } else if (active) {
        licensesCopy.textContent = `You have ${enrolled} ${deviceWord} enrolled. Your plan covers ${planDevices} devices (${included} included + ${Math.max(0, planDevices - included)} extra).`;
      } else if (pastDue) {
        licensesCopy.textContent = `You have ${enrolled} ${deviceWord} enrolled. Update your card in the Stripe portal to keep devices reporting.`;
      } else {
        licensesCopy.textContent = `You have ${enrolled} ${deviceWord} enrolled.`;
      }
    }
    if (licenseMeter) {
      const extraCovered = free ? 0 : Math.max(0, covered - included);
      const extraEnrolled = Math.max(0, enrolled - included);
      licenseMeter.innerHTML = `
        <div class="bill-meter-item"><span>Enrolled</span><strong>${enrolled}</strong></div>
        <div class="bill-meter-item"><span>Included</span><strong>${included}</strong></div>
        <div class="bill-meter-item"><span>Extra licenses</span><strong>${free ? 0 : extraCovered || extraEnrolled}</strong></div>`;
    }
    if (managePanel) managePanel.hidden = free || !linked;
    if (manageCopy) {
      manageCopy.textContent = trialing
        ? "Stripe holds the card for the trial. Open the portal to update the card or download invoices. Cancel offers a one-time 50% first-month keep deal."
        : "Stripe holds the card, tax details, and invoices. Open the portal to update the card or download invoices. Cancel offers a one-time 50% first-month keep deal.";
    }
    if (portal) {
      portal.hidden = !showPortal;
      portal.textContent = "Open Stripe portal";
    }
    const planActions = $("billPlanActions");
    if (planActions) planActions.hidden = !showResume;
    applyBizSeatGate(bill);
    if (license) license.hidden = true;
    if (copy) {
      copy.textContent = free
        ? "This license covers 1 business past the trial. Devices on it are not billed. Real billing is what adds the rest of the accounts."
        : "Free use is one complimentary business so they can learn the dashboard. Mark it from Admin. Real billing charges the subscription after that.";
    }
    if (on) on.hidden = free || !bill.canGrantFree;
    if (off) off.hidden = !free;
    if (cancelBtn) cancelBtn.hidden = free || !linked || !!bill.cancelAtPeriodEnd || bill.status === "canceled";
    if (keepBox) {
      const msLeft = bill.trialEnd ? Number(bill.trialEnd) * 1000 - Date.now() : null;
      const endingSoon = bill.status === "trialing" && msLeft != null && msLeft <= 3 * 86400000;
      const showKeep =
        !free &&
        !!bill.keepOfferAvailable &&
        (!!bill.cancelAtPeriodEnd || endingSoon || keepBox.dataset.force === "1");
      keepBox.hidden = !showKeep;
    }
  }

  let partnerBrandDataCache = null;

  async function partnerBrandDoc() {
    if (partnerBrandDataCache) return partnerBrandDataCache;
    let logo = "";
    try {
      await refreshClerkToken();
      const headers = {};
      if (clerkToken) headers.Authorization = `Bearer ${clerkToken}`;
      const res = await fetch("/api/partner/logo", { credentials: "same-origin", headers });
      if (res.ok) {
        const blob = await res.blob();
        const b64 = await readFileB64(blob);
        if (b64) logo = `data:${blob.type || "image/png"};base64,${b64}`;
      }
    } catch (_) {}
    partnerBrandDataCache = { name: (brandName || "").trim(), logo };
    return partnerBrandDataCache;
  }

  async function withReportWatermark(doc) {
    let watermark = !!(billingCache && billingCache.reportWatermark);
    if (!billingCache) {
      try {
        const bill = await api("/api/partner/billing");
        billingCache = bill;
        watermark = !!bill.reportWatermark;
      } catch (_) {}
    }
    const brand = await partnerBrandDoc();
    return Object.assign({}, doc, {
      watermark,
      brandName: doc.brandName || brand.name,
      brandLogo: doc.brandLogo || brand.logo,
    });
  }

  function billStatusLabel(row) {
    if (row.paymentFailed) return row.status === "past_due" ? "Past due" : row.status === "unpaid" ? "Unpaid" : "Payment failed";
    if (row.status === "trialing") return "Trial";
    if (row.status === "active") return "Paid";
    if (row.status === "canceled") return "Canceled";
    if (!row.stripeConfigured) return "Stripe off";
    if (row.error) return "Stripe error";
    return "No subscription";
  }

  let adminRowsCache = [];

  function adminFilterQuery() {
    return String(($("adminSearch") && $("adminSearch").value) || "").trim().toLowerCase();
  }

  function adminSelectVal(id, fallback) {
    return String(($(id) && $(id).value) || fallback || "all");
  }

  function adminAccountRole(row) {
    if (row.owner) return "owner";
    if (row.platformAdmin) return "admin";
    return "partner";
  }

  function adminBizCount(row) {
    if (row.businessCount != null && row.businessCount !== "") return Number(row.businessCount) || 0;
    return (row.businesses || []).length;
  }

  function adminDeviceCount(row) {
    return Number(row.deviceCount || 0);
  }

  function adminBillableCount(row) {
    const billed = row.billableDeviceCount != null ? row.billableDeviceCount : row.deviceQuantity;
    return Number(billed || 0);
  }

  function trialDaysLeft(row) {
    if (row.license === "free" || row.status !== "trialing") return null;
    const end = Number(row.trialEnd || 0);
    if (!end) return null;
    const ms = end * 1000 - Date.now();
    if (ms <= 0) return 0;
    return Math.ceil(ms / 86400000);
  }

  function trialLeftLabel(row) {
    const days = trialDaysLeft(row);
    if (days == null) return { text: "—", title: "" };
    const end = row.trialEnd ? new Date(Number(row.trialEnd) * 1000).toLocaleDateString() : "";
    if (days <= 0) return { text: "Ends today", title: end ? `Trial ends ${end}` : "" };
    if (days === 1) return { text: "1 day left", title: end ? `Trial ends ${end}` : "" };
    return { text: `${days} days left`, title: end ? `Trial ends ${end}` : "" };
  }

  function adminRowMatches(row) {
    const license = adminSelectVal("adminLicenseFilter", "all");
    const status = adminSelectVal("adminStatusFilter", "all");
    const role = adminSelectVal("adminRoleFilter", "all");
    const stripe = adminSelectVal("adminStripeFilter", "all");
    const biz = adminSelectVal("adminBizFilter", "all");
    const usage = adminSelectVal("adminUsageFilter", "all");
    const q = adminFilterQuery();
    if (license === "free" && row.license !== "free") return false;
    if (license === "stripe" && row.license === "free") return false;
    if (status === "failed" && !row.paymentFailed) return false;
    if (status === "trialing" && row.status !== "trialing") return false;
    if (status === "active" && !(row.status === "active" && !row.paymentFailed)) return false;
    if (status === "canceled" && row.status !== "canceled") return false;
    if (status === "none" && (row.linked || row.license === "free" || row.paymentFailed)) return false;
    if (role === "staff" && !(row.owner || row.platformAdmin)) return false;
    if (role === "owner" || role === "admin" || role === "partner") {
      if (adminAccountRole(row) !== role) return false;
    }
    if (stripe === "linked" && !row.linked) return false;
    if (stripe === "customer" && !row.customerId) return false;
    if (stripe === "none" && (row.linked || row.customerId)) return false;
    if (biz === "has" && adminBizCount(row) < 1) return false;
    if (biz === "none" && adminBizCount(row) > 0) return false;
    if (usage === "enrolled" && adminDeviceCount(row) < 1) return false;
    if (usage === "empty" && adminDeviceCount(row) > 0) return false;
    if (usage === "billable" && adminBillableCount(row) < 1) return false;
    if (q) {
      const code = partnerCodeCore(row.partnerId);
      const qCode = partnerCodeCore(q);
      const hay = [
        row.email,
        row.name,
        row.partnerId,
        code,
        supportPartnerCode(row.partnerId),
        row.customerId,
        ...((row.businesses || []).map((b) => b.name || b.id)),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q) && !(qCode && code.includes(qCode))) return false;
    }
    return true;
  }

  function adminSortedRows(rows) {
    const sort = adminSelectVal("adminSort", "email");
    const list = rows.slice();
    const emailOf = (r) => String(r.email || r.name || "").toLowerCase();
    const byEmail = (a, b) => emailOf(a).localeCompare(emailOf(b));
    const cmp = {
      email: byEmail,
      license: (a, b) => String(a.license || "").localeCompare(String(b.license || "")) || byEmail(a, b),
      status: (a, b) => String(billStatusLabel(a)).localeCompare(String(billStatusLabel(b))) || byEmail(a, b),
      businesses: (a, b) => adminBizCount(b) - adminBizCount(a) || byEmail(a, b),
      usage: (a, b) => adminDeviceCount(b) - adminDeviceCount(a) || byEmail(a, b),
      invoice: (a, b) => Number(b.nextAmount ?? -1) - Number(a.nextAmount ?? -1) || byEmail(a, b),
    }[sort];
    return list.sort(cmp || byEmail);
  }

  function resetAdminFilterControls() {
    const search = $("adminSearch");
    if (search) search.value = "";
    [
      ["adminLicenseFilter", "all"],
      ["adminStatusFilter", "all"],
      ["adminRoleFilter", "all"],
      ["adminStripeFilter", "all"],
      ["adminBizFilter", "all"],
      ["adminUsageFilter", "all"],
      ["adminSort", "email"],
    ].forEach(([id, value]) => {
      const el = $(id);
      if (el) el.value = value;
    });
  }

  function clearAdminFilters() {
    resetAdminFilterControls();
    paintAdminRows();
  }

  function applyAdminChipFilter(chip) {
    resetAdminFilterControls();
    if (chip === "free") {
      const license = $("adminLicenseFilter");
      if (license) license.value = "free";
    } else if (chip === "trial") {
      const status = $("adminStatusFilter");
      if (status) status.value = "trialing";
    } else if (chip === "failed") {
      const status = $("adminStatusFilter");
      if (status) status.value = "failed";
    } else if (chip === "admin") {
      const role = $("adminRoleFilter");
      if (role) role.value = "staff";
    }
    paintAdminRows();
  }

  function paintAdminSummary(rows) {
    const el = $("adminSummary");
    if (!el) return;
    const free = rows.filter((r) => r.license === "free").length;
    const failed = rows.filter((r) => r.paymentFailed).length;
    const admins = rows.filter((r) => r.platformAdmin || r.owner).length;
    const trial = rows.filter((r) => r.status === "trialing").length;
    const license = adminSelectVal("adminLicenseFilter", "all");
    const status = adminSelectVal("adminStatusFilter", "all");
    const role = adminSelectVal("adminRoleFilter", "all");
    const q = adminFilterQuery();
    const extrasIdle =
      adminSelectVal("adminStripeFilter", "all") === "all" &&
      adminSelectVal("adminBizFilter", "all") === "all" &&
      adminSelectVal("adminUsageFilter", "all") === "all";
    let activeChip = "";
    if (!q && extrasIdle) {
      if (license === "all" && status === "all" && role === "all") activeChip = "all";
      else if (license === "free" && status === "all" && role === "all") activeChip = "free";
      else if (status === "trialing" && license === "all" && role === "all") activeChip = "trial";
      else if (status === "failed" && license === "all" && role === "all") activeChip = "failed";
      else if (role === "staff" && license === "all" && status === "all") activeChip = "admin";
    }
    el.hidden = !rows.length;
    const cards = [
      { chip: "all", cls: "", label: "Accounts", value: rows.length, sub: "All partner accounts" },
      { chip: "free", cls: "is-accent", label: "Free use", value: free, sub: "Complimentary license" },
      { chip: "trial", cls: "", label: "Trial", value: trial, sub: "Currently trialing" },
      {
        chip: "failed",
        cls: failed ? "is-warn" : "",
        label: "Failed",
        value: failed,
        sub: failed ? "Payment needs attention" : "No failed payments",
      },
      { chip: "admin", cls: "", label: "Admins", value: admins, sub: "Owner & admins" },
    ];
    el.innerHTML = cards
      .map(
        (c) =>
          `<button type="button" class="admin-stat${c.cls ? " " + c.cls : ""}${activeChip === c.chip ? " is-on" : ""}" data-admin-chip="${c.chip}" aria-pressed="${activeChip === c.chip ? "true" : "false"}">
            <span class="admin-stat-label">${esc(c.label)}</span>
            <strong class="admin-stat-value">${esc(String(c.value))}</strong>
            <span class="admin-stat-sub">${esc(c.sub)}</span>
          </button>`
      )
      .join("");
  }

  /** Reflect active secondary filters on the More filters control and Clear button. */
  function paintAdminFilterState() {
    const extras = [
      ["adminStripeFilter", "all"],
      ["adminBizFilter", "all"],
      ["adminUsageFilter", "all"],
    ];
    const moreCount = extras.filter(([id, def]) => adminSelectVal(id, def) !== def).length;
    const panel = $("adminMorePanel");
    const toggle = $("adminMoreToggle");
    const countEl = $("adminMoreCount");
    if (countEl) {
      countEl.hidden = !moreCount;
      countEl.textContent = String(moreCount);
    }
    if (toggle) toggle.classList.toggle("has-active", moreCount > 0 || !!(panel && !panel.hidden));
    const active =
      !!adminFilterQuery() ||
      adminSelectVal("adminLicenseFilter", "all") !== "all" ||
      adminSelectVal("adminStatusFilter", "all") !== "all" ||
      adminSelectVal("adminRoleFilter", "all") !== "all" ||
      adminSelectVal("adminSort", "email") !== "email" ||
      moreCount > 0;
    const clear = $("adminFilterClear");
    if (clear) clear.disabled = !active;
  }

  function adminManageMenu(row) {
    const nextMode = row.license === "free" ? "stripe" : "free";
    const nextLabel = row.license === "free" ? "Switch to real billing" : "Grant free use";
    const accessLabel = row.owner ? "Owner" : row.platformAdmin ? "Remove admin" : "Make admin";
    const accessDisabled = row.owner ? " disabled" : "";
    const deleteDisabled = row.owner ? " disabled" : "";
    const stripeDisabled = row.customerId ? "" : " disabled";
    return `<details class="admin-manage">
      <summary class="admin-cog" aria-label="License actions" title="License actions">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="5" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="19" r="1.7" fill="currentColor"/></svg>
      </summary>
      <div class="admin-manage-menu" role="menu">
        <button type="button" role="menuitem" data-admin-license="${esc(row.partnerId)}" data-mode="${nextMode}">${nextLabel}</button>
        <button type="button" role="menuitem" data-admin-portal="${esc(row.partnerId)}"${stripeDisabled}>Open Stripe</button>
        <button type="button" role="menuitem" data-admin-access="${esc(row.partnerId)}" data-admin="${row.platformAdmin ? "0" : "1"}" data-admin-email="${esc(row.email || row.name || "")}"${accessDisabled}>${accessLabel}</button>
        <button type="button" role="menuitem" data-admin-copy-id="${esc(supportPartnerCode(row.partnerId))}">Copy partner ID</button>
        <button type="button" role="menuitem" data-admin-delete="${esc(row.partnerId)}" data-admin-email="${esc(row.email || row.name || "")}"${deleteDisabled}>Delete account</button>
      </div>
    </details>`;
  }

  let adminConfirmResolver = null;

  function closeAdminConfirm() {
    const modal = $("adminConfirmModal");
    if (modal) modal.hidden = true;
    document.body.classList.remove("glow-modal-open");
    const check = $("adminConfirmCheck");
    if (check) check.checked = false;
    if (adminConfirmResolver) {
      const resolve = adminConfirmResolver;
      adminConfirmResolver = null;
      resolve(false);
    }
  }

  function openAdminConfirm(opts) {
    const modal = $("adminConfirmModal");
    const title = $("adminConfirmTitle");
    const lead = $("adminConfirmLead");
    const list = $("adminConfirmList");
    const warn = $("adminConfirmWarn");
    const checkWrap = $("adminConfirmCheckWrap");
    const check = $("adminConfirmCheck");
    const checkLabel = $("adminConfirmCheckLabel");
    const okBtn = $("adminConfirmOk");
    if (!modal || !okBtn) return Promise.resolve(false);
    if (adminConfirmResolver) closeAdminConfirm();
    if (title) title.textContent = opts.title || "Confirm";
    if (lead) lead.textContent = opts.lead || "";
    if (list) {
      list.innerHTML = (opts.bullets || []).map((item) => `<li>${esc(item)}</li>`).join("");
    }
    if (warn) {
      warn.hidden = !opts.warn;
      warn.textContent = opts.warn || "";
    }
    if (checkWrap) checkWrap.hidden = !opts.requireCheck;
    if (checkLabel) checkLabel.textContent = opts.checkLabel || "I understand and want to continue";
    if (check) check.checked = false;
    okBtn.textContent = opts.confirmLabel || "Confirm";
    okBtn.classList.toggle("danger", Boolean(opts.danger));
    okBtn.disabled = Boolean(opts.requireCheck);
    modal.hidden = false;
    document.body.classList.add("glow-modal-open");
    return new Promise((resolve) => {
      adminConfirmResolver = resolve;
    });
  }

  function syncAdminConfirmOk() {
    const okBtn = $("adminConfirmOk");
    const check = $("adminConfirmCheck");
    const checkWrap = $("adminConfirmCheckWrap");
    if (!okBtn) return;
    if (checkWrap && !checkWrap.hidden && check) okBtn.disabled = !check.checked;
    else okBtn.disabled = false;
  }

  {
    const check = $("adminConfirmCheck");
    if (check) check.addEventListener("change", syncAdminConfirmOk);
    ["adminConfirmCancel", "adminConfirmClose", "adminConfirmBackdrop"].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener("click", () => closeAdminConfirm());
    });
    const okBtn = $("adminConfirmOk");
    if (okBtn) {
      okBtn.addEventListener("click", () => {
        if (okBtn.disabled) return;
        const resolve = adminConfirmResolver;
        adminConfirmResolver = null;
        const modal = $("adminConfirmModal");
        if (modal) modal.hidden = true;
        document.body.classList.remove("glow-modal-open");
        const box = $("adminConfirmCheck");
        if (box) box.checked = false;
        if (resolve) resolve(true);
      });
    }
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const modal = $("adminConfirmModal");
      if (modal && !modal.hidden) {
        e.preventDefault();
        closeAdminConfirm();
      }
    });
  }

  function paintAdminRows() {
    const status = $("adminBillStatus");
    const body = $("adminBillBody");
    if (!body) return;
    const rows = adminSortedRows(adminRowsCache.filter(adminRowMatches));
    paintAdminSummary(adminRowsCache);
    paintAdminFilterState();
    if (status) {
      const total = adminRowsCache.length;
      status.textContent = total
        ? `Showing ${rows.length} of ${total} account${total === 1 ? "" : "s"}.`
        : "No accounts yet.";
    }
    if (!rows.length) {
      body.innerHTML = `<tr class="admin-empty"><td colspan="9">${adminRowsCache.length ? "No accounts match this search." : "No accounts yet."}</td></tr>`;
      return;
    }
    body.innerHTML = rows
      .map((row) => {
        const bizList = row.businesses || [];
        const businesses = bizList.map((b) => esc(b.name || b.id)).join(", ") || "—";
        const paid = row.license === "free" ? "free use" : row.linked ? `platform $${PRICING.platform}` : "—";
        const open = `${row.businessCount ?? 0} open`;
        const devices = row.linked
          ? `${row.billableDeviceCount ?? row.deviceQuantity ?? "—"} billed · ${row.deviceCount ?? 0} enrolled`
          : `${row.deviceCount ?? 0} enrolled`;
        const invoice = row.linked ? `${billMoney(row.nextAmount)} · ${billWhen(row.nextInvoiceAt)}` : "No invoice";
        const license = row.license === "free" ? "Free use" : "Stripe";
        const code = supportPartnerCode(row.partnerId);
        const roleBits = [];
        if (row.owner) roleBits.push("Owner");
        else if (row.platformAdmin) roleBits.push("Admin");
        else roleBits.push("Partner");
        return `<tr class="${row.paymentFailed ? "is-failed" : ""}">
          <td class="lic-account">
            <strong class="lic-email" title="${esc(row.email || row.name || "Account")}">${esc(row.email || row.name || "Account")}</strong>
            <span class="lic-role">${esc(roleBits.join(" · "))}${row.name && row.name !== row.email ? ` · ${esc(row.name)}` : ""}</span>
          </td>
          <td class="lic-biz" data-label="Businesses" title="${businesses}">${businesses}</td>
          <td class="lic-usage" data-label="Usage">${esc(paid)} · ${esc(open)} · ${esc(devices)}</td>
          <td class="lic-invoice" data-label="Invoice">${esc(invoice)}</td>
          <td class="lic-id" data-label="Partner ID">
            ${code ? `<span class="lic-id-row"><code class="lic-id-code" title="${esc(code)}">${esc(code)}</code><button type="button" class="lic-id-copy" data-admin-copy-id="${esc(code)}" title="Copy partner ID">Copy</button></span>` : "—"}
          </td>
          <td class="lic-license" data-label="License"><span class="pay-flag ${row.license === "free" ? "free" : ""}">${license}</span></td>
          <td class="lic-trial" data-label="Trial left" title="${esc(trialLeftLabel(row).title)}">${esc(trialLeftLabel(row).text)}</td>
          <td class="lic-status" data-label="Status"><span class="pay-flag ${row.paymentFailed ? "failed" : ""}" title="${esc(row.error || "")}">${esc(billStatusLabel(row))}</span>${row.status === "trialing" ? `<span class="lic-remind">${row.day10SentAt ? "Day-10 sent" : "Day-10 not sent"} · ${row.finalSentAt ? "Final sent" : "Final not sent"}</span>` : ""}</td>
          <td class="lic-actions">
            ${row.status === "trialing" && row.license !== "free" ? `<div class="lic-remind-actions">
              <button type="button" class="btn" data-admin-remind="${esc(row.partnerId)}" data-kind="day10" data-admin-email="${esc(row.email || "")}">Send day 10</button>
              <button type="button" class="btn" data-admin-remind="${esc(row.partnerId)}" data-kind="final" data-admin-email="${esc(row.email || "")}">Send final day</button>
            </div>` : ""}
            ${adminManageMenu(row)}
          </td>
        </tr>`;
      })
      .join("");
  }

  function deviceBand(enrolled) {
    const billable = Math.max(0, Math.floor(Number(enrolled) || 0) - 5);
    if (billable <= 0) return { rate: 0, label: "5 included", key: "t0" };
    if (billable <= 100) return { rate: PRICING.tiers[0].rate, label: "1–100 billable", key: "t1" };
    if (billable <= 1000) return { rate: PRICING.tiers[1].rate, label: "101–1,000 billable", key: "t2" };
    return { rate: PRICING.tiers[2].rate, label: "1,001+ billable", key: "t3" };
  }

  function moneyUsd(n) {
    return "$" + Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function accountQuote(row) {
    const enrolled = Math.max(0, Number(row.deviceCount) || 0);
    const band = deviceBand(enrolled);
    const comped = row.license === "free";
    const paying = !comped && row.linked && row.status === "active" && !row.paymentFailed;
    const billable = paying
      ? Math.max(0, row.billableDeviceCount != null ? Number(row.billableDeviceCount) : enrolled - 5)
      : 0;
    const deviceFee = graduatedDeviceFee(billable).fee;
    const platform = paying ? PRICING.platform : 0;
    const list = PRICING.platform + graduatedDeviceFee(Math.max(0, enrolled - 5)).fee;
    return { enrolled, band, comped, paying, billable, deviceFee, platform, total: platform + deviceFee, list };
  }

  function paintOwnerBoards() {
    const rows = adminRowsCache || [];
    const quotes = rows.map((row) => ({ row, q: accountQuote(row) }));
    const paying = quotes.filter((item) => item.q.paying);
    const comped = quotes.filter((item) => item.q.comped);
    const mrr = paying.reduce((sum, item) => sum + item.q.total, 0);
    const platform = paying.reduce((sum, item) => sum + item.q.platform, 0);
    const deviceFees = paying.reduce((sum, item) => sum + item.q.deviceFee, 0);
    const waived = comped.reduce((sum, item) => sum + item.q.list, 0);
    const devices = rows.reduce((sum, row) => sum + (Number(row.deviceCount) || 0), 0);
    const set = (id, value) => {
      const el = $(id);
      if (el) el.textContent = value;
    };
    set("ownMrr", moneyUsd(mrr));
    set("ownAccounts", String(rows.length));
    set("ownAccountsSub", `${paying.length} paying · ${rows.filter((r) => r.status === "trialing").length} trial · ${comped.length} free use`);
    set("ownDevices", devices.toLocaleString("en-US"));
    set("ownFree", String(comped.length));
    set("ownWaived", waived ? `${moneyUsd(waived)} list price waived` : "No free-use accounts");
    set("billPlat", moneyUsd(platform));
    set("billDev", moneyUsd(deviceFees));
    set("billWaive", moneyUsd(waived));
    set("billMrr", moneyUsd(mrr));
    const mix = $("ownMix");
    const totalMix = platform + deviceFees || 1;
    if (mix) {
      mix.innerHTML = `<i style="width:${(platform / totalMix) * 100}%"></i><b style="width:${(deviceFees / totalMix) * 100}%"></b>`;
    }
    set("ownMixText", `${moneyUsd(platform)} platform · ${moneyUsd(deviceFees)} devices`);
    const bands = [
      ["t3", "1,001+ billable"],
      ["t2", "101–1,000 billable"],
      ["t1", "1–100 billable"],
      ["t0", "5 included"],
    ];
    const bandBox = $("ownBands");
    if (bandBox) {
      bandBox.innerHTML = bands
        .map(([key, label]) => {
          const count = quotes.filter((item) => item.q.band.key === key).length;
          return `<li><span>${label}</span><strong>${count}</strong></li>`;
        })
        .join("");
    }
    const top = $("ownTop");
    if (top) {
      const ranked = quotes.slice().sort((a, b) => b.q.total - a.q.total || b.q.enrolled - a.q.enrolled).slice(0, 8);
      top.innerHTML = ranked.length
        ? ranked
            .map(({ row, q }) => {
              const state = q.comped ? "Free use" : row.paymentFailed ? "Past due" : row.status === "trialing" ? "Trial" : row.linked ? "Active" : "No subscription";
              return `<tr><td>${esc(row.email || row.name || "Account")}</td><td>${q.enrolled.toLocaleString("en-US")}</td><td>${esc(q.band.label)}</td><td>${q.comped ? "Waived" : moneyUsd(q.total)}</td><td>${esc(state)}</td></tr>`;
            })
            .join("")
        : `<tr><td colspan="5">No partner accounts yet.</td></tr>`;
    }
    paintAdminBillingBreakdown(rows, quotes);
    paintOwnerQuote();
  }

  function paintAdminBillingBreakdown(rows, quotes) {
    const states = $("billStates");
    if (states) {
      const count = (fn) => rows.filter(fn).length;
      const paying = quotes.filter((item) => item.q.paying).length;
      const trial = count((r) => r.license !== "free" && r.status === "trialing" && !r.paymentFailed);
      const free = count((r) => r.license === "free");
      const failed = count((r) => r.paymentFailed);
      const none = count((r) => r.license !== "free" && !r.linked && !r.paymentFailed);
      const items = [
        ["Paying", paying],
        ["Trial", trial],
        ["Free use", free],
        ["Payment failed", failed],
        ["No subscription", none],
      ];
      states.innerHTML = items.map(([label, n]) => `<li><span>${esc(label)}</span><strong>${n}</strong></li>`).join("");
    }
    const body = $("billAccountsBody");
    if (body) {
      const billable = quotes.filter((item) => item.q.paying).sort((a, b) => b.q.total - a.q.total || b.q.enrolled - a.q.enrolled);
      body.innerHTML = billable.length
        ? billable
            .map(({ row, q }) => {
              const next =
                row.nextAmount != null
                  ? `${billMoney(row.nextAmount)}${row.nextInvoiceAt ? ` · ${billWhen(row.nextInvoiceAt)}` : ""}`
                  : "—";
              return `<tr>
                <td>${esc(row.email || row.name || "Account")}</td>
                <td>${esc(billStatusLabel(row))}</td>
                <td class="num">${q.enrolled.toLocaleString("en-US")}</td>
                <td class="num">${q.billable.toLocaleString("en-US")}</td>
                <td>${esc(q.band.label)} · $${q.band.rate.toFixed(2)}</td>
                <td class="num">${moneyUsd(q.total)}</td>
                <td>${esc(next)}</td>
              </tr>`;
            })
            .join("")
        : `<tr><td colspan="7">No paying accounts yet.</td></tr>`;
    }
  }

  function paintOwnerQuote() {
    const input = $("ownerQuote");
    const out = $("ownerQuoteOut");
    if (!input || !out) return;
    const enrolled = Math.max(0, Math.floor(Number(input.value) || 0));
    const billable = Math.max(0, enrolled - 5);
    const fees = graduatedDeviceFee(billable);
    const rows = [
      `<li><span>Enrolled devices</span><strong>${enrolled.toLocaleString("en-US")}</strong></li>`,
      `<li><span>Platform (includes 5)</span><strong>${moneyUsd(PRICING.platform)}</strong></li>`,
      `<li><span>Billable devices</span><strong>${billable.toLocaleString("en-US")}</strong></li>`,
    ];
    if (fees.tier1) rows.push(`<li><span>${fees.tier1.toLocaleString("en-US")} × $${PRICING.tiers[0].rate.toFixed(2)}</span><strong>${moneyUsd(fees.tier1Fee)}</strong></li>`);
    if (fees.tier2) rows.push(`<li><span>${fees.tier2.toLocaleString("en-US")} × $${PRICING.tiers[1].rate.toFixed(2)}</span><strong>${moneyUsd(fees.tier2Fee)}</strong></li>`);
    if (fees.tier3) rows.push(`<li><span>${fees.tier3.toLocaleString("en-US")} × $${PRICING.tiers[2].rate.toFixed(2)}</span><strong>${moneyUsd(fees.tier3Fee)}</strong></li>`);
    if (!billable) rows.push(`<li><span>Extra devices</span><strong>$0.00</strong></li>`);
    rows.push(`<li class="quote-total"><span>Estimated monthly total</span><strong>${moneyUsd(PRICING.platform + fees.fee)}</strong></li>`);
    out.innerHTML = `<ul class="owner-bands price-quote-list">${rows.join("")}</ul>`;
  }

  $("ownerQuote")?.addEventListener("input", paintOwnerQuote);

  function renderAdminBilling() {
    const status = $("adminBillStatus");
    if (status) status.textContent = "Loading accounts…";
    api("/api/partner/admin/billing")
      .then((data) => {
        adminRowsCache = data.accounts || [];
        paintAdminRows();
        paintOwnerBoards();
      })
      .catch((err) => {
        adminRowsCache = [];
        paintAdminSummary([]);
        paintOwnerBoards();
        if (status) status.textContent = String(err.message || err);
      });
  }

  async function renderBilling() {
    const status = $("billStatus");
    try {
      paintBilling(await api("/api/partner/billing"));
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  }

  async function refreshBizSeatGate() {
    try {
      const bill = billingCache || (await api("/api/partner/billing"));
      billingCache = bill;
      applyBizSeatGate(bill);
    } catch (_) {}
  }

  async function setBillingLicense(mode) {
    const status = $("billStatus");
    try {
      if (status) status.textContent = "Saving…";
      paintBilling(await api("/api/partner/billing/license", {
        method: "POST",
        body: JSON.stringify({ mode }),
      }));
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  }

  const billFreeOn = $("billFreeOn");
  if (billFreeOn) billFreeOn.addEventListener("click", () => setBillingLicense("free"));
  const billFreeOff = $("billFreeOff");
  if (billFreeOff) billFreeOff.addEventListener("click", () => setBillingLicense("stripe"));

  const adminBillBody = $("adminBillBody");
  function placeFixedMenu(details) {
    if (!details || !details.open) return;
    const menu =
      details.querySelector(".biz-manage-menu") ||
      details.querySelector(".admin-manage-menu");
    const summary = details.querySelector("summary");
    if (!menu || !summary) return;
    menu.style.visibility = "hidden";
    menu.style.left = "0px";
    menu.style.top = "0px";
    const rect = summary.getBoundingClientRect();
    const width = Math.max(menu.offsetWidth || 184, 184);
    const height = Math.max(menu.offsetHeight || 220, 40);
    let left = rect.right - width;
    let top = rect.bottom + 4;
    if (left < 8) left = 8;
    if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
    if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 4);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    menu.style.visibility = "";
  }
  function placeAdminMenu(details) {
    placeFixedMenu(details);
  }
  function placeOpenMenus() {
    document
      .querySelectorAll("details.biz-manage[open], details.admin-manage[open]")
      .forEach((el) => placeFixedMenu(el));
  }
  document.addEventListener(
    "toggle",
    (e) => {
      const opened = e.target.closest && e.target.closest("details.biz-manage, details.admin-manage");
      if (!opened) return;
      if (!opened.open) return;
      const root = opened.closest("#bizList, #adminBillBody, .biz-grid, .licensing-board, .admin-accounts") || document;
      root.querySelectorAll("details.biz-manage[open], details.admin-manage[open]").forEach((el) => {
        if (el !== opened) el.open = false;
      });
      placeFixedMenu(opened);
      requestAnimationFrame(() => placeFixedMenu(opened));
    },
    true
  );
  window.addEventListener("resize", placeOpenMenus);
  document.addEventListener(
    "scroll",
    (e) => {
      if (!document.querySelector("details.biz-manage[open], details.admin-manage[open]")) return;
      if (e.target && e.target.closest && e.target.closest(".biz-manage-menu, .admin-manage-menu")) return;
      placeOpenMenus();
    },
    true
  );

  async function copyText(value) {
    const text = String(value || "").trim();
    if (!text) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  if (adminBillBody) {
    adminBillBody.addEventListener("click", async (e) => {
      const copyBtn = e.target.closest("[data-admin-copy-id]");
      const licenseBtn = e.target.closest("[data-admin-license]");
      const portalBtn = e.target.closest("[data-admin-portal]");
      const accessBtn = e.target.closest("[data-admin-access]");
      const deleteBtn = e.target.closest("[data-admin-delete]");
      const remindBtn = e.target.closest("[data-admin-remind]");
      if (!copyBtn && !licenseBtn && !portalBtn && !accessBtn && !deleteBtn && !remindBtn) return;
      e.preventDefault();
      const menu = e.target.closest("details.admin-manage");
      if (menu) menu.open = false;
      const status = $("adminBillStatus");
      try {
        if (copyBtn) {
          const pid = copyBtn.getAttribute("data-admin-copy-id") || "";
          const ok = await copyText(pid);
          if (status) status.textContent = ok ? `Copied partner ID ${pid}.` : "Could not copy partner ID.";
          return;
        }
        if (remindBtn) {
          const email = remindBtn.getAttribute("data-admin-email") || "this account";
          const kind = remindBtn.getAttribute("data-kind") === "final" ? "final" : "day10";
          const label = kind === "final" ? "final-day" : "day-10";
          const ok = await openAdminConfirm({
            title: `Send ${label} reminder`,
            lead: `Email the ${label} trial reminder to ${email}?`,
            bullets: [
              "Manual send. Automatic trial reminders are currently off.",
              "The message goes to the partner email on this account.",
              "This can be sent again if the earlier email was missed.",
              "Only this account is emailed. Free-use and paid accounts are not eligible.",
            ],
            confirmLabel: "Send reminder",
          });
          if (!ok) {
            if (status) status.textContent = "Reminder canceled.";
            return;
          }
          if (status) status.textContent = "Sending reminder…";
          await api("/api/partner/admin/trial-reminder", {
            method: "POST",
            body: JSON.stringify({
              partnerId: remindBtn.getAttribute("data-admin-remind"),
              kind,
            }),
          });
          if (status) status.textContent = `Sent the ${label} reminder to ${email}.`;
          renderAdminBilling();
          return;
        }
        if (accessBtn && !accessBtn.disabled) {
          const grant = accessBtn.getAttribute("data-admin") === "1";
          const email = accessBtn.getAttribute("data-admin-email") || "this account";
          const ok = await openAdminConfirm(
            grant
              ? {
                  title: "Grant Admin access",
                  lead: `Let ${email} open the admin portal?`,
                  bullets: [
                    "They can open the admin portal and the demo dashboard.",
                    "They can grant or revoke free-use licenses for other partners.",
                    "They can add or remove admin access for other partners (not the owner).",
                    "This does not change Stripe billing, platform fee, or trial status.",
                  ],
                  warn: "Only grant Admin to people you trust with every partner account.",
                  requireCheck: true,
                  checkLabel: `I understand ${email} will get full Admin console access`,
                  confirmLabel: "Grant Admin",
                  danger: true,
                }
              : {
                  title: "Remove Admin access",
                  lead: `Remove Admin from ${email}?`,
                  bullets: [
                    "They can no longer open the admin portal or the demo dashboard.",
                    "They keep their partner account, businesses, and billing.",
                    "You can grant Admin again later.",
                  ],
                  requireCheck: true,
                  checkLabel: `I confirm Admin should be removed from ${email}`,
                  confirmLabel: "Remove Admin",
                  danger: true,
                }
          );
          if (!ok) {
            if (status) status.textContent = "Admin change canceled.";
            return;
          }
          if (status) status.textContent = "Saving…";
          await api("/api/partner/admin/access", {
            method: "POST",
            body: JSON.stringify({
              partnerId: accessBtn.getAttribute("data-admin-access"),
              admin: grant,
              confirmed: true,
            }),
          });
          if (status) status.textContent = grant ? `Admin granted to ${email}.` : `Admin removed from ${email}.`;
          renderAdminBilling();
        } else if (deleteBtn && !deleteBtn.disabled) {
          const email = deleteBtn.getAttribute("data-admin-email") || "this account";
          const ok = await openAdminConfirm({
            title: "Delete partner account",
            lead: `Permanently remove ${email} from GLOW Ops Licensing?`,
            bullets: [
              "They disappear from this Licensing list and lose console access.",
              "Partner sessions and API keys for this account are revoked.",
              "Business and device records stay for audit; they are not wiped.",
              "This does not cancel or change any Stripe subscription.",
              "If this Clerk user signs in again, a partner row can come back.",
            ],
            warn: "This cannot be undone from Licensing. Owner accounts cannot be deleted.",
            requireCheck: true,
            checkLabel: `I understand I am deleting ${email}`,
            confirmLabel: "Delete account",
            danger: true,
          });
          if (!ok) {
            if (status) status.textContent = "Delete canceled.";
            return;
          }
          if (status) status.textContent = "Deleting…";
          await api("/api/partner/admin/delete", {
            method: "POST",
            body: JSON.stringify({
              partnerId: deleteBtn.getAttribute("data-admin-delete"),
              confirmed: true,
            }),
          });
          if (status) status.textContent = `Deleted ${email}.`;
          renderAdminBilling();
        } else if (licenseBtn) {
          if (status) status.textContent = "Saving…";
          await api("/api/partner/admin/billing/license", {
            method: "POST",
            body: JSON.stringify({
              partnerId: licenseBtn.getAttribute("data-admin-license"),
              mode: licenseBtn.getAttribute("data-mode"),
            }),
          });
          renderAdminBilling();
        } else if (portalBtn && !portalBtn.disabled) {
          if (status) status.textContent = "Opening Stripe…";
          const out = await api("/api/partner/admin/billing/portal", {
            method: "POST",
            body: JSON.stringify({ partnerId: portalBtn.getAttribute("data-admin-portal") }),
          });
          if (out.url) window.location.href = out.url;
        }
      } catch (err) {
        if (status) status.textContent = String(err.message || err);
      }
    });
  }

  const copyPartnerIdBtn = $("copyPartnerId");
  if (copyPartnerIdBtn) {
    copyPartnerIdBtn.addEventListener("click", async () => {
      const status = $("copyPartnerIdStatus");
      const code = supportPartnerCode(mePartnerId);
      const ok = await copyText(code);
      if (status) status.textContent = ok ? "Copied." : code ? "Could not copy." : "Sign in to see your Partner ID.";
    });
  }
  document.addEventListener("click", (e) => {
    if (e.target.closest("details.admin-manage")) return;
    document.querySelectorAll("details.admin-manage[open]").forEach((el) => {
      el.open = false;
    });
  });

  const adminSearch = $("adminSearch");
  if (adminSearch) adminSearch.addEventListener("input", () => paintAdminRows());
  [
    "adminLicenseFilter",
    "adminStatusFilter",
    "adminRoleFilter",
    "adminStripeFilter",
    "adminBizFilter",
    "adminUsageFilter",
    "adminSort",
  ].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener("change", () => paintAdminRows());
  });
  const adminFilterClear = $("adminFilterClear");
  if (adminFilterClear) adminFilterClear.addEventListener("click", () => clearAdminFilters());
  const adminMoreToggle = $("adminMoreToggle");
  const adminMorePanel = $("adminMorePanel");
  if (adminMoreToggle && adminMorePanel) {
    adminMoreToggle.addEventListener("click", () => {
      const open = adminMorePanel.hidden;
      adminMorePanel.hidden = !open;
      adminMoreToggle.setAttribute("aria-expanded", open ? "true" : "false");
      adminMoreToggle.classList.toggle("is-open", open);
      paintAdminFilterState();
    });
  }
  const adminRefresh = $("adminRefresh");
  if (adminRefresh) adminRefresh.addEventListener("click", () => renderAdminBilling());
  $("adminSendDueReminders")?.addEventListener("click", async () => {
    const status = $("adminBillStatus");
    const ok = await openAdminConfirm({
      title: "Send due trial reminders",
      lead: "Send the day-10 and final-day trial emails that are due right now?",
      bullets: [
        "Manual send. Automatic trial reminders are currently off — nothing goes out until you confirm.",
        "Not everyone: only trialing accounts inside the reminder window (4 days left for day-10, 1 day left for final) are emailed.",
        "An account that already received that reminder is skipped.",
        "Free-use accounts, paid accounts, and skipped statuses are not emailed.",
      ],
      confirmLabel: "Send due trial emails",
    });
    if (!ok) {
      if (status) status.textContent = "Due reminders not sent.";
      return;
    }
    if (status) status.textContent = "Sending due reminders…";
    try {
      const out = await api("/api/partner/admin/trial-reminder", {
        method: "POST",
        body: JSON.stringify({ kind: "due" }),
      });
      if (status) {
        status.textContent = `Due reminders: ${out.sent || 0} sent, ${out.skipped || 0} skipped, ${out.failed || 0} failed.`;
      }
      renderAdminBilling();
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  });
  const adminSummary = $("adminSummary");
  if (adminSummary) {
    adminSummary.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-admin-chip]");
      if (!chip) return;
      applyAdminChipFilter(chip.getAttribute("data-admin-chip") || "all");
    });
  }
  const adminFindBtn = $("adminFindBtn");
  if (adminFindBtn) {
    adminFindBtn.addEventListener("click", () => {
      setConsole("admin", "admin");
      const input = $("adminSearch");
      if (input) {
        input.focus();
        input.select();
      }
    });
  }

  const billPortal = $("billPortal");
  if (billPortal) {
    billPortal.addEventListener("click", async () => {
      const status = $("billStatus");
      try {
        if (status) status.textContent = "Opening Stripe…";
        const out = await api("/api/partner/billing/portal", { method: "POST", body: "{}" });
        if (out.url) window.location.href = out.url;
      } catch (err) {
        if (status) status.textContent = String(err.message || err);
      }
    });
  }

  const billLicensesForm = $("billLicensesForm");
  const billLicenseInput = $("billLicenseInput");

  function clampBillDevices(raw) {
    const n = Math.floor(Number(raw));
    if (!Number.isFinite(n)) return 5;
    return Math.max(5, Math.min(100000, n));
  }

  billLicenseInput?.addEventListener("input", () => paintBillLicenseQuote(billLicenseInput.value));
  document.querySelectorAll("[data-bill-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!billLicenseInput) return;
      const step = Number(btn.getAttribute("data-bill-step")) || 0;
      billLicenseInput.value = String(clampBillDevices(clampBillDevices(billLicenseInput.value) + step));
      paintBillLicenseQuote(billLicenseInput.value);
    });
  });

  async function startBillCheckout(trial) {
    const status = $("billStatus");
    const devices = clampBillDevices(billLicenseInput?.value);
    try {
      if (status) status.textContent = "Opening checkout…";
      const checkoutEmail = clerkEmail() || billDisplayEmail(billingCache || {}) || "";
      const out = await api("/api/partner/billing/checkout", {
        method: "POST",
        body: JSON.stringify({
          ...(checkoutEmail ? { email: checkoutEmail } : {}),
          devices,
          trial: !!trial,
        }),
      });
      if (out.url) {
        window.location.href = out.url;
        return;
      }
      if (status) status.textContent = out.error || "Checkout is not available.";
    } catch (err) {
      const msg = String(err.message || err);
      if (/already has a glowops subscription|stripe portal/i.test(msg)) {
        try {
          const portal = await api("/api/partner/billing/portal", { method: "POST", body: "{}" });
          if (portal.url) {
            window.location.href = portal.url;
            return;
          }
        } catch (_) {}
      }
      if (status) status.textContent = msg;
    }
  }

  async function updateBillLicenses() {
    const status = $("billStatus");
    const devices = clampBillDevices(billLicenseInput?.value);
    if (status) status.textContent = "Updating device licenses…";
    try {
      const out = await api("/api/partner/billing/devices", {
        method: "POST",
        body: JSON.stringify({ devices }),
      });
      if (out.billing) paintBilling(out.billing);
      if (status) status.textContent = `Device licenses updated: ${devices} devices covered.`;
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
    }
  }

  if (billLicensesForm) {
    billLicensesForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const bill = billingCache || {};
      const isActivePaid = bill.linked && String(bill.status) === "active" && bill.license !== "free";
      if (isActivePaid) updateBillLicenses();
      else startBillCheckout(false);
    });
  }

  const billResumeBilling = $("billResumeBilling");
  if (billResumeBilling) {
    billResumeBilling.addEventListener("click", async () => {
      const ok = await GlowNotify.confirm(
        "Turn on real billing for this account? This resumes your Stripe subscription. If the trial is still open it ends now and the first invoice is issued."
      );
      if (!ok) return;
      setBillingLicense("stripe");
    });
  }

  const billAddSeat = $("billAddSeat");
  if (billAddSeat) {
    billAddSeat.hidden = true;
  }

  async function postKeepOffer(accept) {
    const status = $("billStatus");
    try {
      if (status) status.textContent = accept ? "Applying 50% first-month offer…" : "Scheduling cancel…";
      const out = await api("/api/partner/billing/keep-offer", {
        method: "POST",
        body: JSON.stringify({ accept: !!accept }),
      });
      paintBilling(out.billing || (await api("/api/partner/billing")));
      if (status && accept) status.textContent = "Offer applied. Your first paid month is 50% off.";
    } catch (err) {
      if (status) status.textContent = String(err.message || err);
      alert(String(err.message || err));
    }
  }

  const billKeepAccept = $("billKeepAccept");
  if (billKeepAccept) billKeepAccept.addEventListener("click", () => postKeepOffer(true));
  const billKeepDecline = $("billKeepDecline");
  if (billKeepDecline) {
    billKeepDecline.addEventListener("click", async () => {
      if (!(await GlowNotify.confirm("Cancel at the end of the current period? You can still take the 50% first-month offer instead."))) return;
      postKeepOffer(false);
    });
  }
  const billCancel = $("billCancel");
  if (billCancel) {
    billCancel.addEventListener("click", () => {
      const keepBox = $("billKeepOffer");
      if (keepBox) {
        keepBox.dataset.force = "1";
        keepBox.hidden = false;
        keepBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      const status = $("billStatus");
      if (status) {
        status.textContent =
          "Before you go — take 50% off your first paid month for every account and device, then full price after. Or decline to cancel at period end.";
      }
    });
  }

  let onboardBizId = "";
  let onboardBizName = "";

  function closeAccountsMenu() {
    const menu = $("accountsMenu");
    if (menu) menu.open = false;
  }

  function setOnboardStep(step) {
    const panel = $("bizOnboard");
    if (!panel) return;
    panel.querySelectorAll("[data-onboard-panel]").forEach((el) => {
      el.hidden = el.getAttribute("data-onboard-panel") !== String(step);
    });
    panel.querySelectorAll("#bizOnboardSteps [data-step]").forEach((el) => {
      const n = Number(el.getAttribute("data-step"));
      el.setAttribute("aria-current", n === step ? "step" : "false");
      el.toggleAttribute("data-done", n < step);
    });
    const title = $("bizOnboardTitle");
    if (title) {
      title.textContent =
        step === 1 ? "Add a client business" : step === 2 ? "Deploy the agent" : "Account is ready";
    }
  }

  function openOnboard(step = 1) {
    const wrap = $("bizAddWrap");
    closeAccountsMenu();
    if (wrap?.dataset.blocked === "1") {
      const st = $("addBizStatus");
      if (st && !st.textContent) st.textContent = "Complete checkout first before adding businesses.";
      return;
    }
    if (step === 1) {
      onboardBizId = "";
      onboardBizName = "";
      if ($("newBizName")) $("newBizName").value = "";
      if ($("addBizStatus")) $("addBizStatus").textContent = "";
      if ($("addBizDialogStatus")) $("addBizDialogStatus").textContent = "";
    }
    setOnboardStep(step);
    const dlg = $("bizOnboard");
    if (dlg && typeof dlg.showModal === "function" && !dlg.open) dlg.showModal();
    if (step === 1) $("newBizName")?.focus();
  }

  function closeOnboard() {
    const dlg = $("bizOnboard");
    if (dlg?.open) dlg.close();
    onboardBizId = "";
    onboardBizName = "";
  }

  $("bizOnboardOpen")?.addEventListener("click", () => openOnboard(1));
  $("bizOnboard")?.addEventListener("close", () => {
    onboardBizId = "";
    onboardBizName = "";
  });
  $("bizOnboardClose")?.addEventListener("click", closeOnboard);
  $("bizOnboardDone")?.addEventListener("click", closeOnboard);
  document.addEventListener("click", (e) => {
    const menu = $("accountsMenu");
    if (!menu?.open) return;
    if (!e.target.closest("#accountsMenu")) menu.open = false;
  });
  $("bizOnboardSkipDeploy")?.addEventListener("click", () => {
    const lede = $("bizOnboardLiveLede");
    if (lede) {
      lede.textContent = onboardBizName
        ? `${onboardBizName} is on your list. Deploy later from the row menu on Accounts.`
        : "The account is on your list. Deploy later from the row menu on Accounts.";
    }
    setOnboardStep(3);
  });
  $("bizOnboardDeploy")?.addEventListener("click", () => {
    const bizId = onboardBizId;
    closeOnboard();
    if (bizId) {
      setPView("accounts");
      openDeploy(bizId);
    } else {
      setPView("accounts");
    }
  });
  $("bizOnboardOpenBiz")?.addEventListener("click", () => {
    if (onboardBizId) {
      location.href = appFleetHref(onboardBizId);
      return;
    }
    closeOnboard();
  });

  const addBizForm = $("addBizForm");
  if (addBizForm) {
    addBizForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const st = $("addBizDialogStatus") || $("addBizStatus");
      const name = ($("newBizName")?.value || "").trim();
      if (!name) {
        if (st) st.textContent = "Name required";
        return;
      }
      if (st) st.textContent = "Creating…";
      const submitBtn = addBizForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const created = await api("/api/partner/businesses", {
          method: "POST",
          body: JSON.stringify({ name }),
        });
        onboardBizName = created.business?.business_name || name;
        onboardBizId = created.business?.business_id || created.businessId || "";
        if (st) st.textContent = `Created ${onboardBizName}`;
        if ($("newBizName")) $("newBizName").value = "";
        const deployLede = $("bizOnboardDeployLede");
        if (deployLede) {
          deployLede.textContent = `Next: put the GLOW Ops agent on devices for ${onboardBizName}.`;
        }
        const liveLede = $("bizOnboardLiveLede");
        if (liveLede) {
          liveLede.textContent = `${onboardBizName} is on your list. Open it anytime for devices, people, and reports.`;
        }
        await refresh();
        renderHome();
        setOnboardStep(2);
      } catch (err) {
        if (st) st.textContent = String(err.message || err);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  $("accountsNext")?.addEventListener("click", (e) => {
    const deployBtn = e.target.closest("[data-deploy]");
    if (deployBtn) {
      e.preventDefault();
      openDeploy(deployBtn.getAttribute("data-deploy"));
      return;
    }
    const openBtn = e.target.closest("[data-href]");
    if (openBtn) {
      e.preventDefault();
      const href = openBtn.getAttribute("data-href");
      if (href) window.location.href = href;
    }
  });

  const bizList = $("bizList");
  if (bizList) {
    async function businessDoc(id, name) {
      const [summary, devices] = await Promise.all([
        api(`/api/summary?tenant=${encodeURIComponent(id)}`),
        api(`/api/devices?tenant=${encodeURIComponent(id)}`),
      ]);
      return {
        title: name || summary.businessName || "Business",
        sections: [{ name: name || summary.businessName || "Business", summary, devices: devices.devices || [] }],
      };
    }

    async function portfolioDoc() {
      const portfolio = await api("/api/partner/portfolio");
      const sections = await Promise.all(
        (portfolio.businesses || []).map(async (b) => {
          const devices = await api(`/api/devices?tenant=${encodeURIComponent(b.businessId)}`);
          return {
            name: b.businessName || "Business",
            summary: {
              deviceCount: b.deviceCount,
              avgGlowScore: b.avgGlowScore,
              ghostCount: b.ghostCount,
              repairBeforeReplaceCount: b.repairCount,
            },
            devices: devices.devices || [],
          };
        })
      );
      return {
        title: "All businesses",
        kpis: {
          devices: portfolio.deviceCount,
          glow: portfolio.avgGlowScore,
          ghosts: portfolio.ghostCount,
          repair: portfolio.repairCount,
          kg: portfolio.manufacturingKgOnBooks,
          water: portfolio.glowOpGallons,
        },
        sections,
      };
    }

    const printPortfolio = $("printPortfolio");
    const sendPortfolio = $("sendPortfolio");
    const copyQbr = $("copyQbrSummary");
    if (printPortfolio) {
      printPortfolio.addEventListener("click", async () => {
        try { GlowReport.openPrint(await withReportWatermark(await portfolioDoc())); } catch (err) { alert(String(err.message || err)); }
      });
    }
    if (sendPortfolio) {
      sendPortfolio.addEventListener("click", async () => {
        try { await GlowReport.send(await withReportWatermark(await portfolioDoc())); } catch (err) { alert(String(err.message || err)); }
      });
    }
    if (copyQbr) {
      copyQbr.addEventListener("click", async () => {
        const note = $("qbrCopyNote");
        try {
          const doc = await portfolioDoc();
          const k = doc.kpis || {};
          const lines = [
            `GLOW Ops QBR summary — ${new Date().toISOString().slice(0, 10)}`,
            `Accounts: ${businessesCache.length || (doc.sections || []).length || "—"}`,
            `Devices: ${k.devices ?? "—"}`,
            `Avg GLOW: ${k.glow ?? "—"}`,
            `Ghosts: ${k.ghosts ?? "—"} · Repair: ${k.repair ?? "—"}`,
            `Manufacturing CO₂ (kg): ${k.kg ?? "—"}`,
            "",
            "Calls (keep / repair / recycle first). Open Analytics → Print PDF for the full board pack.",
          ];
          const text = lines.join("\n");
          if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
          else {
            const ta = document.createElement("textarea");
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            ta.remove();
          }
          if (note) {
            note.hidden = false;
            note.textContent = "QBR summary copied. Paste into your deck or email.";
          }
        } catch (err) {
          if (note) {
            note.hidden = false;
            note.textContent = String(err.message || err);
          } else alert(String(err.message || err));
        }
      });
    }

    async function callReport(call) {
      const base = await portfolioDoc();
      const label = call.charAt(0).toUpperCase() + call.slice(1);
      const sections = (base.sections || [])
        .map((s) => ({
          ...s,
          devices: (s.devices || []).filter(
            (d) => String(d.call_label || d.call || "").toLowerCase() === call
          ),
        }))
        .filter((s) => s.devices.length);
      return { title: `${label} across businesses`, sections };
    }

    $("pviewAnalyze")?.addEventListener("click", async (e) => {
      const callBtn = e.target.closest("[data-report-call]");
      if (callBtn) {
        const call = callBtn.getAttribute("data-report-call");
        try {
          const doc = await withReportWatermark(await callReport(call));
          if (callBtn.getAttribute("data-report-act") === "print") GlowReport.openPrint(doc);
          else await GlowReport.send(doc);
        } catch (err) {
          alert(String(err.message || err));
        }
        return;
      }
      const reportBtn = e.target.closest("[data-print], [data-send]");
      if (!reportBtn) return;
      const id = reportBtn.getAttribute("data-print") || reportBtn.getAttribute("data-send");
      const name = reportBtn.getAttribute("data-biz-name");
      try {
        const doc = await withReportWatermark(await businessDoc(id, name));
        if (reportBtn.hasAttribute("data-print")) GlowReport.openPrint(doc);
        else await GlowReport.send(doc);
      } catch (err) {
        alert(String(err.message || err));
      }
    });

    bizList.addEventListener("click", async (e) => {
      const reportBtn = e.target.closest("[data-print], [data-send]");
      if (reportBtn) {
        const id = reportBtn.getAttribute("data-print") || reportBtn.getAttribute("data-send");
        const name = reportBtn.getAttribute("data-biz-name");
        try {
          const doc = await withReportWatermark(await businessDoc(id, name));
          if (reportBtn.hasAttribute("data-print")) GlowReport.openPrint(doc);
          else await GlowReport.send(doc);
        } catch (err) {
          alert(String(err.message || err));
        }
        return;
      }
      const deployBtn = e.target.closest("[data-deploy]");
      if (deployBtn) {
        e.preventDefault();
        e.stopPropagation();
        openDeploy(deployBtn.getAttribute("data-deploy"));
        return;
      }
      const logoBtn = e.target.closest("[data-biz-logo]");
      if (logoBtn) {
        e.preventDefault();
        pendingLogoBiz = logoBtn.getAttribute("data-biz-logo") || "";
        $("bizLogoFile")?.click();
        return;
      }
      const clearLogoBtn = e.target.closest("[data-biz-logo-clear]");
      if (clearLogoBtn) {
        e.preventDefault();
        const businessId = clearLogoBtn.getAttribute("data-biz-logo-clear");
        if (!businessId) return;
        try {
          await api("/api/partner/logo", {
            method: "POST",
            body: JSON.stringify({ businessId, remove: true }),
          });
          dropLogo(businessId);
          renderBizGrid();
        } catch (err) {
          alert(String(err.message || err));
        }
        return;
      }
      const pinBtn = e.target.closest("[data-biz-pin]");
      if (pinBtn) {
        const id = pinBtn.getAttribute("data-biz-pin");
        if (pins.has(id)) pins.delete(id);
        else pins.add(id);
        localStorage.setItem("glowops.bizPins", JSON.stringify([...pins]));
        renderBizGrid();
        return;
      }
      const renameBtn = e.target.closest("[data-biz-rename]");
      if (renameBtn) {
        e.preventDefault();
        const businessId = renameBtn.getAttribute("data-biz-rename");
        const current = renameBtn.getAttribute("data-biz-name") || "";
        const next = await GlowNotify.prompt("New business name", current);
        if (next == null) return;
        const name = next.trim();
        if (!name || !businessId) return;
        try {
          await api("/api/business", {
            method: "POST",
            body: JSON.stringify({ tenantId: businessId, businessId, name }),
          });
          await refresh();
        } catch (err) {
          alert(String(err.message || err));
        }
        return;
      }
      const removeBtn = e.target.closest("[data-biz-remove]");
      if (removeBtn) {
        e.preventDefault();
        const businessId = removeBtn.getAttribute("data-biz-remove");
        const label = removeBtn.getAttribute("data-biz-name") || "this business";
        if (
          !businessId ||
          !(await GlowNotify.confirm(
            `This will deactivate the agents and remove “${label}” from GLOW Ops. Click OK to proceed.`
          ))
        ) {
          return;
        }
        try {
          const out = await api("/api/partner/businesses/unbind", {
            method: "POST",
            body: JSON.stringify({ businessId }),
          });
          if (out && out.billingError) {
            alert(`Removed, but billing did not update yet: ${out.billingError}`);
          }
          await refresh();
          renderHome();
        } catch (err) {
          alert(String(err.message || err));
        }
        return;
      }
      if (e.target.closest("a, button, summary, .biz-manage")) return;
      const line = e.target.closest("tr.biz-line, article.biz-card");
      if (!line) return;
      const href = line.getAttribute("data-href");
      if (href) location.href = href;
    });
  }

  const deployMintForm = $("deployMintForm");
  if (deployMintForm) {
    deployMintForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!deployBizId) {
        alert("Open Deploy from a client business first.");
        return;
      }
      const submitBtn = deployMintForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const minted = await api("/api/partner/enrollment-keys", {
          method: "POST",
          body: JSON.stringify({
            businessId: deployBizId,
            ttlHours: Number($("deployTtl")?.value || 720),
            maxUses: currentDeployMaxUses(),
            label: ($("deployLabel")?.value || "").trim() || "Device join",
          }),
        });
        setEnrollDashUrl(minted.dashboardUrl || dashboardUrl);
        const fresh = $("freshEnroll");
        if (fresh) fresh.hidden = false;
        $("freshJoinKey").textContent = minted.joinKey;
        $("freshJoinExp").textContent = `Expires ${minted.expiresAt} (${deployTtlLabel(minted.ttlHours)}) · ${deployLimitLabel(
          minted.maxUses
        )} · scope ${minted.scope}`;
        if ($("deployLabel")) $("deployLabel").value = "";
        await reloadKeys();
        await refresh();
      } catch (err) {
        alert(String(err.message || err));
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  async function copyText(value, btn) {
    const text = (value || "").trim();
    if (!text || !btn) return;
    const prev = btn.textContent;
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = "Copied";
    } catch (_) {
      btn.textContent = "Copy failed";
    }
    setTimeout(() => {
      btn.textContent = prev;
    }, 1400);
  }

  const copyEnroll = $("copyEnroll");
  if (copyEnroll) {
    copyEnroll.addEventListener("click", async () => {
      const text = [
        `Dashboard URL: ${$("freshDashUrl")?.textContent || dashboardUrl}`,
        `Join Key: ${$("freshJoinKey").textContent}`,
      ].join("\n");
      await copyText(text, copyEnroll);
    });
  }
  document.querySelectorAll(".secret-copy[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-copy-target");
      await copyText($(id)?.textContent || "", btn);
    });
  });

  const enrollBody = $("enrollBody");
  if (enrollBody) {
    enrollBody.addEventListener("click", async (e) => {
      const deployBtn = e.target.closest("[data-deploy]");
      if (deployBtn) {
        e.preventDefault();
        e.stopPropagation();
        openDeploy(deployBtn.getAttribute("data-deploy"));
        return;
      }
      const delBtn = e.target.closest("[data-delete-enroll]");
      if (delBtn) {
        if (
          !(await GlowNotify.confirm(
            "Delete this revoked key permanently? Its row is removed from the ledger. Devices that joined with it are already stopped and will need a new join key."
          ))
        )
          return;
        try {
          const delId = String(delBtn.getAttribute("data-delete-enroll"));
          await api(
            `/api/partner/enrollment-keys/${encodeURIComponent(delId)}/delete`,
            { method: "POST", body: "{}" }
          );
          mintKeysSelected.delete(delId);
          await refresh();
        } catch (err) {
          alert(String(err.message || err));
        }
        return;
      }
      const btn = e.target.closest("[data-revoke-enroll]");
      if (!btn) return;
      if (!(await GlowNotify.confirm("Revoke this join key? Agents using it will fail closed."))) return;
      try {
        await api(
          `/api/partner/enrollment-keys/${encodeURIComponent(btn.getAttribute("data-revoke-enroll"))}/revoke`,
          { method: "POST", body: "{}" }
        );
        await refresh();
      } catch (err) {
        alert(String(err.message || err));
      }
    });
  }

  // Deployments → Deploy agents table: the Deploy button opens the account dialog,
  // and the empty state offers + Add business so a new partner is never at a dead end.
  const enrollDeployBody = $("enrollDeployBody");
  if (enrollDeployBody) {
    enrollDeployBody.addEventListener("click", (e) => {
      const addBtn = e.target.closest("[data-onboard-add]");
      if (addBtn) {
        e.preventDefault();
        e.stopPropagation();
        // If adding is gated by billing, land on Accounts so the banner + Billing CTA is visible.
        if ($("bizAddWrap")?.dataset.blocked === "1") setPView("accounts");
        openOnboard(1);
        return;
      }
      const deployBtn = e.target.closest("[data-deploy]");
      if (!deployBtn) return;
      e.preventDefault();
      e.stopPropagation();
      openDeploy(deployBtn.getAttribute("data-deploy"));
    });
  }

  ["deploySearch", "deployFilter", "deploySort"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener(id === "deploySearch" ? "input" : "change", () => {
      deployPage = 1;
      paintDeployTable();
    });
  });

  ["mintKeysSearch", "mintKeysStatus", "mintKeysHideRevoked", "mintKeysBiz", "mintKeysSort"].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener(id === "mintKeysSearch" ? "input" : "change", () => {
      mintKeysPage = 1;
      paintMintKeysTable();
    });
  });

  enrollBody?.addEventListener("change", (e) => {
    const box = e.target.closest("[data-mint-select]");
    if (!box) return;
    const id = String(box.getAttribute("data-mint-select"));
    if (box.checked) mintKeysSelected.add(id);
    else mintKeysSelected.delete(id);
    paintMintKeysTable();
  });

  $("mintKeysSelectAll")?.addEventListener("change", (e) => {
    const on = !!e.target.checked;
    document.querySelectorAll("#enrollBody [data-mint-select]").forEach((box) => {
      const id = String(box.getAttribute("data-mint-select"));
      if (on) mintKeysSelected.add(id);
      else mintKeysSelected.delete(id);
    });
    paintMintKeysTable();
  });

  $("mintKeysBulkClear")?.addEventListener("click", () => {
    mintKeysSelected.clear();
    paintMintKeysTable();
  });

  async function runMintKeysBulk(action) {
    const ids = [...mintKeysSelected].filter((id) => enrollKeysCache.some((k) => String(k.id) === id));
    if (!ids.length) return;
    const count = ids.length;
    if (action === "revoke") {
      if (
        !(await GlowNotify.confirm(
          `Revoke ${count} selected join key${count === 1 ? "" : "s"}? Devices using them will fail closed.`
        ))
      )
        return;
    } else {
      if (
        !(await GlowNotify.confirm(
          `Remove ${count} selected key${count === 1 ? "" : "s"} permanently? Any active keys are revoked first, then removed from the ledger. Devices that joined with them will need a new join key.`
        ))
      )
        return;
    }
    try {
      const out = await api("/api/partner/enrollment-keys/bulk", {
        method: "POST",
        body: JSON.stringify({ action, ids }),
      });
      mintKeysSelected.clear();
      await refresh();
      if (action === "revoke" && out && out.count === 0) {
        alert("Those keys were already revoked.");
      }
    } catch (err) {
      alert(String(err.message || err));
    }
  }

  $("mintKeysBulkRevoke")?.addEventListener("click", () => runMintKeysBulk("revoke"));
  $("mintKeysBulkRemove")?.addEventListener("click", () => runMintKeysBulk("delete"));

  $("deployPager")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-kind]");
    if (!btn || btn.disabled) return;
    deployPage = Number(btn.getAttribute("data-page")) || 1;
    paintDeployTable();
  });

  $("mintKeysPager")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page-kind]");
    if (!btn || btn.disabled) return;
    mintKeysPage = Number(btn.getAttribute("data-page")) || 1;
    paintMintKeysTable();
  });

  $("mcpAccountScope")?.addEventListener("change", () => {
    const picker = $("mcpBusinessPicker");
    if (picker) picker.hidden = $("mcpAccountScope").value !== "selected";
  });

  const mcpKeyForm = $("mcpKeyForm");
  if (mcpKeyForm) {
    mcpKeyForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const status = $("mcpKeyStatus");
      const label = ($("mcpKeyLabel")?.value || "").trim() || "MCP key";
      const scope = $("mcpPermission")?.value === "full" ? "full" : "read";
      const accountScope = $("mcpAccountScope")?.value === "selected" ? "selected" : "all";
      const businessIds = [...document.querySelectorAll("#mcpBusinessList [data-mcp-biz]:checked")].map(
        (box) => box.getAttribute("data-mcp-biz")
      );
      if (accountScope === "selected" && !businessIds.length) {
        if (status) status.textContent = "Choose at least one account for this key.";
        return;
      }
      if (status) status.textContent = "Generating MCP key…";
      try {
        const minted = await api("/api/partner/mcp-keys", {
          method: "POST",
          body: JSON.stringify({ label, scope, accountScope, businessIds }),
        });
        const box = $("freshKey");
        const value = $("freshKeyValue");
        if (value) value.textContent = minted.apiKey || "";
        if (box) box.hidden = !minted.apiKey;
        const copy = $("copyKey");
        if (copy) copy.textContent = "Copy";
        if ($("mcpKeyLabel")) $("mcpKeyLabel").value = "";
        if (status) {
          status.textContent = `Generated ${scope === "full" ? "full-access" : "read-only"} key scoped to ${
            accountScope === "selected" ? `${businessIds.length} selected account${businessIds.length === 1 ? "" : "s"}` : "all accounts"
          }. Copy it now — it will not be shown again.`;
        }
        await refresh();
      } catch (err) {
        if (status) status.textContent = String(err.message || err);
      }
    });
  }

  const copyKey = $("copyKey");
  if (copyKey) {
    copyKey.addEventListener("click", async () => {
      const v = $("freshKeyValue").textContent;
      try {
        await navigator.clipboard.writeText(v);
        copyKey.textContent = "Copied";
      } catch (_) {
        copyKey.textContent = "Copy";
      }
    });
  }

  const keysBody = $("keysBody");
  if (keysBody) {
    keysBody.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-revoke]");
      if (!btn) return;
      if (!(await GlowNotify.confirm("Revoke this MCP key?"))) return;
      try {
        await api(`/api/partner/mcp-keys/${encodeURIComponent(btn.getAttribute("data-revoke"))}/revoke`, {
          method: "POST",
          body: "{}",
        });
        await refresh();
      } catch (err) {
        alert(String(err.message || err));
      }
    });
  }

  showGateChecking();
  setEnrollDashUrl(DEFAULT_DASH_URL);
  fetch("/api/config/public")
    .then((r) => (r.ok ? r.json() : null))
    .then((cfg) => {
      if (cfg?.publicUrl) setEnrollDashUrl(cfg.publicUrl);
    })
    .catch(() => {});
  initClerk().then((usedClerk) => {
    if (usedClerk) return;
    api("/api/partner/me")
      .then((data) => enterPartnerSession(data))
      .catch(() => showLogin());
  });

  const peopleBiz = $("peopleBiz");
  if (peopleBiz) {
    peopleBiz.addEventListener("change", () => renderPeople());
  }

  const inviteForm = $("inviteForm");
  if (inviteForm) {
    inviteForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const st = $("inviteStatus");
      const businessId = $("peopleBiz")?.value;
      const email = ($("inviteEmail")?.value || "").trim();
      const role = $("inviteRole")?.value || "viewer";
      if (!businessId || !email) {
        if (st) st.textContent = "Business and email required";
        return;
      }
      if (st) st.textContent = "Creating invite…";
      try {
        const invited = await api("/api/partner/invitations", {
          method: "POST",
          body: JSON.stringify({ businessId, email, role }),
        });
        const link = `${location.origin}${invited.acceptPath}`;
        if (st) st.textContent = `Invite created for ${invited.email} (${invited.role})`;
        const box = $("freshInvite");
        const code = $("freshInviteLink");
        if (box && code) {
          box.hidden = false;
          code.textContent = link;
        }
        if ($("inviteEmail")) $("inviteEmail").value = "";
        await renderPeople();
      } catch (err) {
        if (st) st.textContent = String(err.message || err);
      }
    });
  }

  const copyInvite = $("copyInvite");
  if (copyInvite) {
    copyInvite.addEventListener("click", async () => {
      const v = $("freshInviteLink")?.textContent || "";
      try {
        await navigator.clipboard.writeText(v);
        copyInvite.textContent = "Copied";
      } catch (_) {}
    });
  }

  document.addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-role-partner]");
    if (!sel) return;
    const businessId = $("peopleBiz")?.value;
    const partnerId = sel.getAttribute("data-role-partner");
    const role = sel.value;
    try {
      await api("/api/partner/members/role", {
        method: "POST",
        body: JSON.stringify({ businessId, partnerId, role }),
      });
      await renderPeople();
    } catch (err) {
      alert(String(err.message || err));
      await renderPeople();
    }
  });

  document.addEventListener("click", async (e) => {
    const rm = e.target.closest("[data-revoke-member]");
    if (rm) {
      const businessId = $("peopleBiz")?.value;
      const partnerId = rm.getAttribute("data-revoke-member");
      if (!(await GlowNotify.confirm("Remove this member from the business?"))) return;
      try {
        await api("/api/partner/members/revoke", {
          method: "POST",
          body: JSON.stringify({ businessId, partnerId }),
        });
        await renderPeople();
      } catch (err) {
        alert(String(err.message || err));
      }
      return;
    }
    const ri = e.target.closest("[data-revoke-invite]");
    if (ri) {
      const businessId = $("peopleBiz")?.value;
      const id = ri.getAttribute("data-revoke-invite");
      try {
        await api(`/api/partner/invitations/${encodeURIComponent(id)}/revoke`, {
          method: "POST",
          body: JSON.stringify({ businessId }),
        });
        await renderPeople();
      } catch (err) {
        alert(String(err.message || err));
      }
    }
  });

  // ---- Quiet Command: account selection, action bar, scope switcher (visual layer) ----
  function qcSelectedRows() {
    const byId = new Map(businessesCache.map((b) => [b.business_id, b]));
    return [...qcSelected].filter((id) => byId.has(id)).map((id) => ({ id, name: byId.get(id).business_name || "Business" }));
  }

  function qcSyncActionBar() {
    const bar = $("qcActionBar");
    if (!bar) return;
    const n = qcSelected.size;
    const onList = $("pviewHome")?.dataset.active === "true" || $("pviewBiz")?.dataset.active === "true";
    bar.hidden = !(n > 0 && onList);
    if ($("qcSelCount")) $("qcSelCount").textContent = n;
    if ($("qcSelNoun")) $("qcSelNoun").textContent = n === 1 ? "account selected" : "accounts selected";
    const one = n === 1 ? [...qcSelected][0] : null;
    const deployable = one && (bizRows.find((r) => r.businessId === one)?.canDeploy !== false);
    bar.querySelectorAll("[data-qc-act]").forEach((btn) => {
      const act = btn.getAttribute("data-qc-act");
      if (act === "clear") btn.disabled = n === 0;
      else if (act === "open") btn.disabled = n !== 1;
      else if (act === "deploy") btn.disabled = !deployable;
      else btn.disabled = n === 0;
    });
  }

  function qcSetSelected(id, on) {
    if (on) qcSelected.add(id);
    else qcSelected.delete(id);
    document.querySelectorAll(`[data-qc-account="${CSS.escape(id)}"]`).forEach((card) => {
      card.dataset.selected = on ? "true" : "false";
      card.querySelector("[data-qc-toggle]")?.setAttribute("aria-pressed", on ? "true" : "false");
    });
    qcSyncActionBar();
  }

  function qcClearSelection() {
    [...qcSelected].forEach((id) => qcSetSelected(id, false));
  }

  async function qcSelectionDoc() {
    const rows = qcSelectedRows();
    const sections = await Promise.all(
      rows.map(async (r) => {
        const [summary, devices] = await Promise.all([
          api(`/api/summary?tenant=${encodeURIComponent(r.id)}`),
          api(`/api/devices?tenant=${encodeURIComponent(r.id)}`),
        ]);
        return { name: r.name || summary.businessName || "Business", summary, devices: devices.devices || [] };
      })
    );
    return { title: sections.length === 1 ? sections[0].name : `${sections.length} businesses`, sections };
  }

  const homeView = $("pviewHome");
  if (homeView) {
    homeView.addEventListener("click", (e) => {
      if (e.target.closest("[data-qc-retry-home]")) renderHome();
    });
  }

  const qcBar = $("qcActionBar");
  if (qcBar) {
    qcBar.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-qc-act]");
      if (!btn || btn.disabled) return;
      const act = btn.getAttribute("data-qc-act");
      if (act === "clear") {
        qcClearSelection();
        return;
      }
      const rows = qcSelectedRows();
      if (!rows.length) return;
      if (act === "open" && rows.length === 1) {
        location.href = appFleetHref(rows[0].id);
        return;
      }
      if (act === "deploy" && rows.length === 1) {
        e.preventDefault();
        openDeploy(rows[0].id);
        return;
      }
      if (act === "print" || act === "send") {
        const label = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Preparing…";
        try {
          const doc = await withReportWatermark(await qcSelectionDoc());
          if (act === "print") GlowReport.openPrint(doc);
          else await GlowReport.send(doc);
        } catch (err) {
          alert(String(err.message || err));
        } finally {
          btn.textContent = label;
          qcSyncActionBar();
        }
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-pview]")) qcSyncActionBar();
  });

  function openGlowInfo(which) {
    const modal = $("glowInfoModal");
    if (!modal) return;
    const kind = which === "op" ? "op" : "score";
    const title = $("glowInfoTitle");
    if (title) title.textContent = kind === "op" ? "GLOW OP" : "GLOW Score";
    modal.querySelectorAll("[data-glow-panel]").forEach((el) => {
      el.hidden = el.getAttribute("data-glow-panel") !== kind;
    });
    modal.hidden = false;
    document.body.classList.add("glow-modal-open");
    $("glowInfoClose")?.focus();
  }

  function closeGlowInfo() {
    const modal = $("glowInfoModal");
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("glow-modal-open");
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest(".glow-info")) {
      e.preventDefault();
      openGlowInfo(e.target.closest(".glow-info").getAttribute("data-glow-info"));
      return;
    }
    if (
      e.target.closest("#glowInfoClose") ||
      e.target.closest("#glowInfoBackdrop") ||
      e.target === $("glowInfoModal")
    ) closeGlowInfo();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeGlowInfo();
  });

  if (window.GlowQC) {
    GlowQC.init({
      enabled: () => document.body.classList.contains("is-authed"),
      load: async () => {
        await logosReady;
        try {
          const biz = await api("/api/partner/businesses");
          businessesCache = biz.businesses || [];
        } catch (_) {}
        const rows = new Map(bizRows.map((r) => [r.businessId, r]));
        return [
          {
            scope: "global",
            id: "",
            name: "Partner console",
            meta: `${businessesCache.length} ${businessesCache.length === 1 ? "account" : "accounts"}`,
            current: true,
          },
          ...businessesCache.map((b) => {
            const r = rows.get(b.business_id) || {};
            const meta =
              r.loading || r.deviceCount == null
                ? "Customer level"
                : `${r.deviceCount} devices · last check-in ${sinceText(r.lastCheckIn)}`;
            return {
              scope: "account",
              id: b.business_id,
              name: b.business_name || "Business",
              meta,
              logo: accountLogos.get(b.business_id) || "",
            };
          }),
        ];
      },
      onSelect: (it) => {
        if (it.scope === "global") {
          if (portalKind() !== "admin") setPView(lastAccountView || "overview");
          qcSyncActionBar();
          return;
        }
        qcClearSelection();
        GlowQC.setScope({ scope: "account", name: it.name, kicker: "Opening customer level" });
        location.href = appFleetHref(it.id);
      },
    });
  }

  function setHelpOpen(open) {
    const panel = $("glowHelpPanel");
    const fab = $("glowHelpOpen");
    if (!panel || !fab) return;
    panel.hidden = !open;
    fab.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      const email = $("glowHelpEmail");
      if (email && !email.value) {
        email.value =
          clerkEmail() ||
          String(($("sideUserName") && $("sideUserName").textContent) || "").trim() ||
          "";
      }
    }
  }

  function showHelpTab(which) {
    const faq = which !== "contact";
    const faqPanel = $("glowHelpFaq");
    const contactPanel = $("glowHelpContact");
    const tabFaq = $("glowHelpTabFaq");
    const tabContact = $("glowHelpTabContact");
    if (faqPanel) faqPanel.hidden = !faq;
    if (contactPanel) contactPanel.hidden = faq;
    if (tabFaq) tabFaq.setAttribute("aria-selected", faq ? "true" : "false");
    if (tabContact) tabContact.setAttribute("aria-selected", faq ? "false" : "true");
  }

  let partnerAssistant = null;

  function partnerAssistantContext() {
    return {
      mode: "partner",
      portfolio: portfolioCache || {},
      businesses: bizRows || [],
      accountsCount: businessesCache.length || 0,
    };
  }

  function showPartnerDocTab(tab) {
    const key = String(tab || "intune");
    const tabs = document.querySelectorAll("#pviewResources [data-doc-tab]");
    let matched = false;
    tabs.forEach((btn) => {
      const on = btn.getAttribute("data-doc-tab") === key;
      if (on) matched = true;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.classList.toggle("is-active", on);
    });
    if (!matched) return;
    document.querySelectorAll("#pviewResources [data-doc-pane]").forEach((pane) => {
      const on = pane.getAttribute("data-doc-pane") === key;
      pane.hidden = !on;
      pane.classList.toggle("is-active", on);
    });
  }

  function openPartnerAction(actions) {
    const list = Array.isArray(actions) ? actions : [actions || {}];
    let view = "";
    let doc = "";
    let href = "";
    let anchor = "";
    list.forEach((a) => {
      if (a.view && !view) view = a.view;
      if (a.doc) doc = a.doc;
      if (a.href && !href) href = a.href;
      if (a.anchor && !anchor) anchor = a.anchor;
    });
    if (view) {
      let target = view;
      if (target === "fleet" || target === "pviewHome") target = "accounts";
      if (target === "reporting") target = "reports";
      if (target === "viewResources") target = "resources";
      if (target === "accounts" && portalKind() === "admin") target = "admin";
      setPView(target);
      if (target === "resources" && doc) {
        showPartnerDocTab(doc);
        try {
          document.getElementById("docsTabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (_) {}
      }
    }
    if (anchor) {
      try {
        document.querySelector(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch (_) {}
    }
    if (href) {
      try {
        const url = new URL(href, window.location.origin);
        if (url.pathname === "/partner/" && url.searchParams.get("view")) {
          setPView(url.searchParams.get("view"));
        } else {
          window.location.href = href;
        }
      } catch (_) {
        window.location.href = href;
      }
    }
  }

  function renderAssistant() {
    if (!partnerAssistant && window.GlowAssistant && $("assistantLog")) {
      partnerAssistant = window.GlowAssistant.createChat({
        badge: "GLOW Ops Portfolio AI",
        welcomeTitle: "What would you like to know about your fleet?",
        welcomeText:
          "Ask how to add accounts, deploy with Intune / RMM / SCCM / Windows, mint join keys, read GLOW Score, or find documentation and screenshots.",
        getContext: partnerAssistantContext,
        onAction: openPartnerAction,
        focusOnRender: true,
      });
    }
    if (partnerAssistant) {
      partnerAssistant.render();
      $("assistantInput")?.focus();
    }
  }

  $("trialReminderBilling")?.addEventListener("click", () => {
    const navBill = document.querySelector('[data-pview="billing"]');
    if (navBill) navBill.click();
  });
  $("trialReminderDismiss")?.addEventListener("click", () => {
    const banner = $("trialReminderBanner");
    if (!banner) return;
    try {
      sessionStorage.setItem(
        "glowops-trial-banner",
        `${banner.dataset.trialEnd || ""}:${banner.dataset.stage || ""}`
      );
    } catch (e) {}
    banner.hidden = true;
  });
})();



