(() => {
  const $ = (id) => document.getElementById(id);
  const CALLS = ["all", "keep", "repair", "redeploy", "refresh", "recycle", "ghost"];
  const REPORT_CALLS = ["keep", "repair", "redeploy", "refresh", "recycle", "ghost"];
  // Top nav: Devices → Reporting → Deployments → Agent Settings → Settings.
  // Agent Settings is the open business's policy. A device's full record is a panel on Devices.
  const VIEWS = ["overview", "assistant", "fleet", "reporting", "costs", "repairmap", "coming", "resources", "docs", "agent", "settings"];
  const FLEET_SCOPES = ["all", "groups"];
  const FLEET_SCOPE_LABELS = {
    all: "Devices",
    groups: "Device groups",
  };
  const DEPLOY_TABS = ["onboarded", "windows", "mac", "linux", "intune", "rmm", "offboard"];
  const AGENT_OS_TABS = ["windows", "mac", "linux"];
  const DEPLOY_TAB_COPY = {
    onboarded: {
      title: "Active devices",
      lede: "",
      sub: "Who each device belongs to, and how it was onboarded into this business.",
    },
    windows: {
      title: "Windows agent",
      lede: "Download a keyed installer for this business, or grab individual agent binaries for manual installs.",
      sub: "Install the Windows agent for this business.",
    },
    mac: {
      title: "macOS agent",
      lede: "Download the macOS shell agent, then run it with a join key minted in Deploy.",
      sub: "Install the macOS agent for this business.",
    },
    linux: {
      title: "Linux agent",
      lede: "Download the Linux shell agent, then run it with a join key minted in Deploy.",
      sub: "Install the Linux agent for this business.",
    },
    intune: {
      title: "Intune",
      lede: "",
      sub: "Sync Intune inventory into this business. iPhone, iPad, and Android come through Intune.",
    },
    rmm: {
      title: "RMM",
      lede: "",
      sub: "Deploy via RMM script for this business.",
    },
    offboard: {
      title: "Offboarding",
      lede: "",
      sub: "Remove the GLOW Ops agent from devices and retire records from this business.",
    },
  };

  let devices = [];
  let summary = null;
  // Devices list is never call-filtered; call picks live on Reporting.
  let activeCall = "all";
  let deviceGroups = [];
  let groupsReady = true;
  let groupsCanWrite = false;
  let activeGroup = "";
  let groupEditor = "";
  let openGroupId = "";
  let selectedId = null;
  let page = 0;
  let pageSize = 12;
  let currentView = "overview";
  let customerDocTab = "intune";
  let fleetScope = "all";
  let railExpanded = { devices: false, deployments: false };
  let recordDevice = null;
  let recordOpen = false;
  let seekSelection = false;

  const tenantEl = $("tenant");
  const bizNameLabel = $("bizNameLabel");
  const bizNameInput = $("bizNameInput");
  const statusEl = $("status");
  const tbody = $("tbody");
  const callsEl = $("calls");
  const emptyEl = $("empty");
  const searchEl = $("search");
  let bizNameSaved = "";
  let authToken = null;
  let signedIn = false;

  function tenant() {
    return (tenantEl.value || "").trim();
  }

  function consoleMode() {
    return (new URLSearchParams(window.location.search).get("console") || "").trim().toLowerCase();
  }

  function withConsole(url) {
    const next = new URL(url, window.location.origin);
    const demo = consoleMode() === "demo";
    if (demo && (next.pathname === "/partner" || next.pathname === "/partner/")) {
      next.pathname = "/demo/";
    }
    if (demo) next.searchParams.set("console", "demo");
    else next.searchParams.delete("console");
    return next.pathname + (next.searchParams.toString() ? `?${next.searchParams}` : "");
  }

  function apiHeaders(extra) {
    const h = Object.assign({ Accept: "application/json" }, extra || {});
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    if (consoleMode() === "demo") h["X-Glow-Console"] = "demo";
    return h;
  }

  // Clerk tokens are short-lived. Ask for a current one before a later call.
  async function freshHeaders(extra) {
    try {
      if (window.__glowClerk?.session) authToken = (await window.__glowClerk.session.getToken()) || authToken;
    } catch (_) {}
    return apiHeaders(extra);
  }

  async function partnerApi(path, opts) {
    const res = await fetch(path, {
      method: (opts && opts.method) || "GET",
      credentials: "same-origin",
      headers: await freshHeaders(opts && opts.body ? { "Content-Type": "application/json" } : {}),
      body: opts && opts.body,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || res.statusText || "Request failed");
    return data;
  }

  function setBizNameDisplay(name) {
    const label = (name || "").trim();
    bizNameSaved = label;
    if (bizNameLabel) bizNameLabel.textContent = label;
    if (bizNameInput && document.activeElement !== bizNameInput) {
      bizNameInput.value = label;
    }
  }

  async function saveBizNameFromSettings(nextRaw) {
    const next = (nextRaw || "").trim();
    const st = $("bizRenameStatus");
    if (!next) {
      if (st) st.textContent = "Enter a name.";
      return;
    }
    if (next === bizNameSaved) {
      if (st) st.textContent = "No change.";
      return;
    }
    if (!tenant()) {
      if (st) st.textContent = "Sign in first — no business selected.";
      return;
    }
    if (st) st.textContent = "Saving…";
    try {
      const res = await fetch("/api/business", {
        method: "POST",
        headers: apiHeaders({ "Content-Type": "application/json" }),
        credentials: "same-origin",
        body: JSON.stringify({ tenantId: tenant(), name: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "rename failed");
      setBizNameDisplay(data.business?.name || next);
      if (st) st.textContent = "Saved.";
      if (statusEl && summary) {
        const n = summary.deviceCount ?? devices.length;
        statusEl.textContent =
          n === 0 ? `No devices · ${bizNameSaved}` : `${n} scored · ${bizNameSaved}`;
      }
    } catch (err) {
      console.error(err);
      if (bizNameInput) bizNameInput.value = bizNameSaved;
      if (st) st.textContent = String(err.message || err);
    }
  }

  function glowClass(n) {
    if (n == null) return "mid";
    if (n < 40) return "low";
    if (n < 60) return "mid";
    return "high";
  }

  function callLabel(raw) {
    const call = String(raw || "keep").toLowerCase();
    return call.charAt(0).toUpperCase() + call.slice(1);
  }

  function callPill(raw) {
    const call = String(raw || "keep").toLowerCase();
    return `<span class="pill ${call}">${callLabel(call)}</span>`;
  }

  /** GLOW Score™ on the label. GLOW Ops keeps its own mark. */
  function glowMarkHtml({ info = false, avg = false } = {}) {
    const label = avg ? "Avg GLOW Score" : "GLOW Score";
    const tip = info
      ? `<button type="button" class="glow-info" data-glow-info="score" aria-label="What is the GLOW Score?" aria-haspopup="dialog">i</button>`
      : "";
    return `<span class="glow-mark">${label}${tip}</span>`;
  }

  // Same part prices as live/score.py. Carbon is the module. Water does not follow that ratio.
  const PART_SPEND = {
    laptop: {
      battery: [8, 500],
      ram: [18, 6000],
      storage: [16, 4000],
      screen: [36, 18000],
      motherboard: [27, 14000],
      cpu: [12, 6000],
      case: [9, 800],
      keyboard: [4, 300],
      trackpad: [2, 200],
      charger: [8, 1200],
    },
    desktop: {
      battery: [1, 50],
      ram: [18, 6000],
      storage: [16, 4000],
      screen: [90, 30000],
      motherboard: [40, 18000],
      cpu: [15, 8000],
      case: [12, 1000],
      keyboard: [4, 300],
      trackpad: [0, 0],
      charger: [6, 1000],
    },
  };

  function isDesktop(deviceClass, deviceKg) {
    const kind = String(deviceClass || "").toLowerCase();
    if (kind === "desktop") return true;
    if (kind === "laptop" || kind === "tablet") return false;
    return (Number(deviceKg) || 0) >= 300;
  }

  function partFor(call, rationale, deviceClass) {
    const text = ` ${String(rationale || "").toLowerCase()}`;
    const words = [
      ["motherboard", ["motherboard", "logic board", "mainboard"]],
      ["cpu", ["cpu", "processor"]],
      ["screen", ["screen", "display", "lcd", "panel"]],
      ["keyboard", ["keyboard"]],
      ["trackpad", ["trackpad", "touchpad", "mousepad"]],
      ["ram", [" ram", "memory"]],
      ["storage", ["ssd", "hdd", "disk", "storage"]],
      ["charger", ["charger", "adapter", "power brick"]],
      ["case", ["chassis", "enclosure", "case"]],
      ["battery", ["battery"]],
    ];
    for (const [part, list] of words) {
      if (list.some((word) => text.includes(word))) return part;
    }
    if (call === "repair") return isDesktop(deviceClass) ? "storage" : "battery";
    if (call === "redeploy") return "storage";
    return "";
  }

  function partSpend(call, rationale, deviceClass, deviceKg) {
    const part = partFor(call, rationale, deviceClass);
    if (!part) return [0, 0];
    const family = isDesktop(deviceClass, deviceKg) ? "desktop" : "laptop";
    return PART_SPEND[family][part] || [0, 0];
  }

  function glowNextKg(call, deviceKg, rationale, deviceClass) {
    const kg = Math.max(0, Number(deviceKg) || 0);
    const name = String(call || "keep").toLowerCase();
    if (!kg || name === "keep" || name === "ghost") return 0;
    if (name === "refresh" || name === "recycle") return kg;
    const [still] = partSpend(name, rationale, deviceClass, kg);
    return Math.min(kg, still);
  }

  function glowOp(call, deviceKg, rationale, deviceClass) {
    const kg = Math.max(0, Number(deviceKg) || 0);
    const name = String(call || "keep").toLowerCase();
    if (!kg || name === "ghost") return { kg: 0, gallons: 0 };
    const desktop = isDesktop(deviceClass, kg);
    const baseline = desktop ? 320 : 300;
    const fullGal = desktop ? 80000 : 50000;
    if (name === "keep") return { kg: baseline, gallons: fullGal };
    if (name === "refresh" || name === "recycle") return { kg: 0, gallons: 0 };
    const [stillKg, stillGal] = partSpend(name, rationale, deviceClass, kg);
    return {
      kg: Math.max(0, baseline - Math.min(baseline, stillKg)),
      gallons: Math.max(0, fullGal - Math.min(fullGal, stillGal)),
    };
  }

  function openGlowInfo(which) {
    const modal = $("glowInfoModal");
    if (!modal) return;
    const titles = {
      op: "GLOW OP",
      co2: "Manufacturing CO2",
      avoid: "Avoided purchases",
    };
    const kind = titles[which] ? which : "score";
    const title = $("glowInfoTitle");
    if (title) title.textContent = titles[kind] || "GLOW Score";
    modal.querySelectorAll("[data-glow-panel]").forEach((el) => {
      el.hidden = el.getAttribute("data-glow-panel") !== kind;
    });
    const scoped = impactForInfo();
    fillCo2Info(scoped);
    fillAvoidInfo(scoped);
    modal.hidden = false;
    document.body.classList.add("glow-modal-open");
    $("glowInfoClose")?.focus();
  }

  function closeGlowInfo() {
    const modal = $("glowInfoModal");
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("glow-modal-open");
  }

  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function val(v, fallback = "—") {
    if (v == null || v === "") return fallback;
    return String(v);
  }

  function findDevice(id) {
    return devices.find((d) => String(d.id) === String(id)) || null;
  }

  const ACCT_CALL_BARS = [
    ["keep", "Keep", "#3d9a62"],
    ["repair", "Repair", "#e0a106"],
    ["redeploy", "Redeploy", "#5b8def"],
    ["refresh", "Refresh", "#8b6ccf"],
    ["recycle", "Recycle", "#d64545"],
    ["ghost", "Ghost", "#8b919a"],
  ];
  const ACCT_RISK_CALLS = ["repair", "redeploy", "refresh", "recycle", "ghost"];
  const ACCT_RISK_RANK = { recycle: 0, refresh: 1, ghost: 2, repair: 3, redeploy: 4 };

  function acctOverviewSet(id, value) {
    const el = $(id);
    if (!el) return;
    el.textContent = value == null || value === "" ? "—" : String(value);
  }

  /** Devices that match the active group scope (overview ignores table search filters). */
  function acctOverviewDevices() {
    const group = currentGroup();
    if (!group) return devices;
    const ids = groupIds(group);
    return devices.filter((d) => ids.has(String(d.id)));
  }

  /** Account-level overview mirroring the partner Overview dashboard. */
  function paintAccountOverview(s) {
    s = s || {};
    const rows = acctOverviewDevices();
    const by = Object.assign(
      { keep: 0, repair: 0, redeploy: 0, refresh: 0, recycle: 0, ghost: 0 },
      s.byCall || {}
    );
    const deviceCount = Number(s.deviceCount != null ? s.deviceCount : rows.length) || 0;
    const keep = Number(by.keep || 0);
    const repair = Number(by.repair != null ? by.repair : s.repairBeforeReplaceCount || 0);
    const atRisk = ACCT_RISK_CALLS.reduce((sum, key) => sum + Number(by[key] || 0), 0);
    const healthy = keep;
    const pct = (n) => (deviceCount ? `${Math.round((n / deviceCount) * 100)}%` : "");

    acctOverviewSet("ovDevices", deviceCount);
    acctOverviewSet("ovDevicesDelta", tenant() && deviceCount ? "live" : "");
    acctOverviewSet(
      "ovDevicesHint",
      deviceCount
        ? `Across ${deviceCount} enrolled device${deviceCount === 1 ? "" : "s"}`
        : "No enrolled devices yet"
    );
    acctOverviewSet("ovGlow", s.avgGlowScore != null ? s.avgGlowScore : "—");
    acctOverviewSet("ovGlowDelta", s.avgGlowScore != null ? "0–100" : "");
    acctOverviewSet("ovRisk", atRisk);
    acctOverviewSet("ovRiskDelta", deviceCount ? pct(atRisk) : "");
    acctOverviewSet("ovHealthy", healthy);
    acctOverviewSet("ovHealthyDelta", deviceCount ? pct(healthy) : "");
    acctOverviewSet("ovRepair", repair);
    acctOverviewSet("ovRepairDelta", "");

    // Lifecycle Management card.
    acctOverviewSet("ovKeep", keep);
    acctOverviewSet("ovRepairStat", repair);
    const riskCount = $("acctRiskCount");
    if (riskCount) {
      riskCount.textContent =
        deviceCount === 0
          ? "No enrolled devices yet"
          : atRisk > 0
            ? `${atRisk} device${atRisk === 1 ? " needs" : "s need"} action`
            : "All enrolled devices look clear";
    }
    const bars = $("acctCallBars");
    if (bars) {
      const counts = ACCT_CALL_BARS.map(([key, label, color]) => ({
        key,
        label,
        color,
        n: Number(by[key] || 0),
      }));
      const max = Math.max(1, ...counts.map((row) => row.n));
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

    // Next step banner: deploy when empty, refresh stale inventory when devices look quiet.
    const next = $("acctNext");
    if (next) {
      let show = false;
      let title = "Next step";
      let text = "";
      let actions = "";
      if (!tenant()) {
        show = false;
      } else if (!deviceCount) {
        show = true;
        title = "Next: deploy the agent";
        text = "No devices yet. Connect Intune or deploy the agent and scoring starts as soon as the first device reports in.";
        actions = `<button type="button" class="btn lime" data-ov-next="deploy">Open Deployments</button>`;
      } else {
        const stale = rows.filter((d) => {
          const days = Number(d.check_in_days);
          return Number.isFinite(days) && days > 7;
        }).length;
        if (stale > 0) {
          show = true;
          title = "Next: refresh stale inventory";
          text = `${stale} device${stale === 1 ? " looks" : "s look"} stale. Sync Intune or confirm agents are checking in.`;
          actions = `<button type="button" class="btn lime" data-ov-next="stale">Review devices</button>`;
        }
      }
      const titleEl = $("acctNextTitle");
      const textEl = $("acctNextText");
      const actionsEl = $("acctNextActions");
      if (titleEl) titleEl.textContent = title;
      if (textEl) textEl.textContent = text;
      if (actionsEl) actionsEl.innerHTML = actions;
      next.hidden = !show;
    }

    // Deployment Types card.
    const depList = $("acctDeployTypes");
    if (depList) {
      const counts = { windows: 0, macos: 0, linux: 0, other: 0 };
      rows.forEach((d) => {
        const raw = String(
          d.operating_system || d.os || d.os_name || d.platform || ""
        ).toLowerCase();
        if (raw.includes("win")) counts.windows += 1;
        else if (raw.includes("mac") || raw.includes("darwin") || raw.includes("osx") || raw.includes("os x"))
          counts.macos += 1;
        else if (
          raw.includes("linux") ||
          raw.includes("ubuntu") ||
          raw.includes("debian") ||
          raw.includes("fedora") ||
          raw.includes("centos")
        )
          counts.linux += 1;
        else counts.other += 1;
      });
      if (!rows.length && deviceCount > 0) counts.windows = deviceCount;
      const depRows = [
        { label: "Windows Agent", count: counts.windows },
        { label: "macOS Agent", count: counts.macos },
        { label: "Linux Agent", count: counts.linux },
      ];
      if (counts.other > 0) depRows.push({ label: "Other / MDM", count: counts.other });
      depList.innerHTML = depRows
        .map(
          (row) => `<li class="sky-deploy-row">
            <span>${esc(row.label)}</span>
            <strong>${esc(row.count)}</strong>
          </li>`
        )
        .join("");
    }
    acctOverviewSet("acctDevicesFoot", deviceCount);

    // At risk card.
    const riskEl = $("acctRiskList");
    if (riskEl) {
      const riskRows = rows
        .filter((d) => {
          const call = String(d.call_label || d.call || "keep").toLowerCase();
          return call in ACCT_RISK_RANK;
        })
        .sort((a, b) => {
          const ac = String(a.call_label || a.call || "keep").toLowerCase();
          const bc = String(b.call_label || b.call || "keep").toLowerCase();
          const ag = a.glow_score == null ? 101 : Number(a.glow_score);
          const bg = b.glow_score == null ? 101 : Number(b.glow_score);
          return (
            (ACCT_RISK_RANK[ac] ?? 9) - (ACCT_RISK_RANK[bc] ?? 9) ||
            ag - bg ||
            String(a.device_name || "").localeCompare(String(b.device_name || ""))
          );
        });
      if (!riskRows.length) {
        riskEl.innerHTML = `<div class="overview-clear">
          <i class="overview-clear-mark" aria-hidden="true"></i>
          <strong>Fleet clear</strong>
          <p class="overview-clear-copy">No repair, refresh, recycle, redeploy, or ghost calls right now.</p>
        </div>`;
      } else {
        riskEl.innerHTML = `<table class="acct-table risk-table">
          <thead><tr><th>Device</th><th>Call</th><th class="num">GLOW</th><th></th></tr></thead>
          <tbody>${riskRows
            .map((d) => {
              const call = String(d.call_label || d.call || "keep").toLowerCase();
              const id = String(d.id);
              const why = d.rationale || d.score_note || "";
              return `<tr>
                <td>
                  <b>${esc(d.device_name || "—")}</b>
                  <span class="risk-meta">${esc(d.model || d.operating_system || "")}</span>
                  ${why ? `<span class="risk-why">${esc(why)}</span>` : ""}
                </td>
                <td><span class="risk-call" data-call="${esc(call)}">${esc(callLabel(call))}</span></td>
                <td class="num">${esc(d.glow_score ?? "—")}</td>
                <td><button type="button" class="btn ghost" data-risk-open="${esc(id)}">Open</button></td>
              </tr>`;
            })
            .join("")}</tbody>
        </table>`;
      }
    }

    // Fleet impact card (keeps the account environmental totals visible).
    const usedKg = Math.round(Number(s.manufacturingKgOnBooks) || 0);
    const opKg = Math.round(Number(s.glowOpKg ?? s.glowNextKg) || 0);
    const water = Math.round(Number(s.glowOpGallons) || 0);
    const avoid = Number(s.avoidablePurchasesIfExtended) || 0;
    acctOverviewSet("ovCo2", `${usedKg.toLocaleString("en-US")} kg`);
    acctOverviewSet("ovGlowOp", `${opKg.toLocaleString("en-US")} kg`);
    acctOverviewSet("ovWater", `${water.toLocaleString("en-US")} gal`);
    acctOverviewSet("ovAvoid", avoid.toLocaleString("en-US"));
  }

  /** Reporting hero mirrors the branded report cover for the open account/group. */
  function paintReportHero(s) {
    if (!$("reportHeroStats")) return;
    const sum = s || {};
    const by = sum.byCall || {};
    const set = (id, value) => {
      const node = $(id);
      if (node) node.textContent = value == null || value === "" ? "—" : String(value);
    };
    const count = sum.deviceCount != null ? Number(sum.deviceCount) : devices.length;
    set("rhDevices", count);
    set("rhGlow", sum.avgGlowScore != null ? sum.avgGlowScore : "—");
    const keep = Number(by.keep || 0);
    const repair = Number(by.repair != null ? by.repair : sum.repairBeforeReplaceCount || 0);
    const ghost = Number(by.ghost != null ? by.ghost : sum.ghostCount || 0);
    set("rhKeep", keep);
    set("rhRepair", repair);
    set("rhGhosts", ghost);
    const opKg = Math.round(Number(sum.glowOpKg != null ? sum.glowOpKg : sum.glowNextKg) || 0);
    set("rhOp", `${opKg.toLocaleString("en-US")} kg`);
    $("rhRepair")?.closest(".report-stat")?.classList.toggle("is-warn", repair > 0);
    $("rhGhosts")?.closest(".report-stat")?.classList.toggle("is-warn", ghost > 0);
  }

  function setMeta(s) {
    paintAccountOverview(s);
    paintReportHero(s);
    syncKpiSummary();
    paintDecisionStrip(s);
  }

  // ---- Branded cost structure (CTO / finance view) ----
  let reportBrandCache = null;
  let costState = { tenant: "", cost: null };

  function blobToDataUrl(blob) {
    return new Promise((resolve) => {
      try {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => resolve("");
        reader.readAsDataURL(blob);
      } catch (_) {
        resolve("");
      }
    });
  }

  async function reportBrand() {
    if (reportBrandCache) return reportBrandCache;
    try {
      const headers = await freshHeaders();
      const res = await fetch("/api/partner/logos", { credentials: "same-origin", headers });
      if (!res.ok) return { name: "", logo: "" };
      const index = await res.json();
      let logo = "";
      if (index.global) {
        const lres = await fetch("/api/partner/logo", { credentials: "same-origin", headers });
        if (lres.ok) logo = await blobToDataUrl(await lres.blob());
      }
      reportBrandCache = { name: String(index.brandName || "").trim(), logo };
      return reportBrandCache;
    } catch (_) {
      return { name: "", logo: "" };
    }
  }

  async function paintCostBrandBar() {
    const bar = $("costBrandBar");
    if (!bar) return;
    const brand = await reportBrand();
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

  function bindCostGo(container) {
    container.querySelectorAll("[data-cost-go]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const go = btn.getAttribute("data-cost-go");
        setView(go === "reporting" ? "reporting" : "resources", { push: true });
      });
    });
  }

  async function renderCosts() {
    const body = $("costBody");
    if (!body) return;
    const t = tenant();
    paintCostBrandBar();
    if (!t) {
      body.innerHTML =
        '<section class="sky-card cost-empty"><div class="sky-card-head"><h2>No business open</h2></div>' +
        '<p class="hint">Open a business from the partner console to see its cost structure.</p></section>';
      costState = { tenant: "", cost: null };
      return;
    }
    body.innerHTML = '<p class="hint">Loading cost structure…</p>';
    try {
      const data = await partnerApi(`/api/cost-structure?tenant=${encodeURIComponent(t)}`);
      costState = { tenant: t, cost: data.cost || null };
      if (window.GlowCost) {
        GlowCost.render(body, costState.cost, { scope: "account" });
        bindCostGo(body);
      } else {
        body.innerHTML = '<p class="hint">Cost view failed to load.</p>';
      }
    } catch (err) {
      costState = { tenant: "", cost: null };
      body.innerHTML = `<p class="hint">${esc(err.message || err)}</p>`;
    }
  }

  /** Keep/repair/recycle board signal (architecture §19.1 positioning). */
  function paintDecisionStrip(s) {
    const el = $("decisionStrip");
    if (!el) return;
    const by = (s && s.byCall) || {};
    const keep = Number(by.keep || 0);
    const repair = Number(by.repair || 0);
    const recycle = Number(by.recycle || 0) + Number(by.refresh || 0);
    const ghost = Number(by.ghost || 0);
    const total = Number(s?.deviceCount || 0);
    if (!total) {
      el.innerHTML = `<p class="decision-empty">No devices yet — connect Intune or deploy an agent to score keep / repair / recycle.</p>`;
      return;
    }
    el.innerHTML = `
      <div class="decision-card"><span>Keep</span><strong>${keep}</strong></div>
      <div class="decision-card"><span>Repair</span><strong>${repair}</strong></div>
      <div class="decision-card"><span>Recycle / refresh</span><strong>${recycle}</strong></div>
      <div class="decision-card${ghost ? " warn" : ""}"><span>Ghost</span><strong>${ghost}</strong></div>`;
  }

  function renderFilters() {
    // Call chips removed from Devices (Nielsen: aesthetic & minimalist — filters belong on Reporting).
    paintReportScopeNote();
  }

  function selectedReportCalls() {
    const boxes = document.querySelectorAll('#reportCallPicks input[name="reportCall"]');
    if (!boxes.length) return REPORT_CALLS.slice();
    const picked = [...boxes].filter((b) => b.checked).map((b) => b.value);
    return picked.length ? picked : REPORT_CALLS.slice();
  }

  function paintReportScopeNote() {
    const note = $("reportScopeNote");
    if (!note) return;
    const calls = selectedReportCalls();
    const group = currentGroup();
    const pool = group
      ? devices.filter((d) => groupIds(group).has(String(d.id)))
      : devices;
    const n = pool.filter((d) => {
      const call = String(d.call_label || d.call || "keep").toLowerCase();
      return calls.includes(call);
    }).length;
    const callLabel = calls.length === REPORT_CALLS.length ? "All calls" : calls.join(", ");
    const scope = group ? group.name : "full fleet";
    note.textContent = `${callLabel} · ${scope} · ${n} device${n === 1 ? "" : "s"}`;
  }

  function syncKpiSummary() {
    const el = $("kpiSummaryText");
    if (!el) return;
    const n = summary?.deviceCount ?? devices.length;
    const attention =
      (summary?.ghostCount || 0) + (summary?.repairBeforeReplaceCount || 0);
    el.textContent =
      attention > 0
        ? `${n} devices · ${attention} need attention`
        : `${n} devices`;
  }

  function setUpdatedAgo(text) {
    const el = $("updatedAgo");
    if (el) el.textContent = text || "Updated just now";
  }

  function isNarrowDetail() {
    return window.matchMedia("(max-width: 1360px)").matches;
  }

  function openDetailDrawer() {
    const peek = $("devicePeek");
    if (!peek) return;
    if (typeof peek.showModal === "function" && !peek.open) peek.showModal();
  }

  function closeDetailDrawer() {
    const peek = $("devicePeek");
    if (peek?.open) peek.close();
    const backdrop = $("detailBackdrop");
    if (backdrop) backdrop.hidden = true;
  }

  function filterVal(id) {
    return (($(id) && $(id).value) || "").trim().toLowerCase();
  }

  function paintFilterOptions() {
    const fill = (id, values, blankLabel) => {
      const el = $(id);
      if (!el) return;
      const keep = el.value || "";
      const opts = [...values].filter(Boolean).sort((a, b) => a.localeCompare(b));
      el.innerHTML =
        `<option value="">${blankLabel}</option>` +
        opts.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
      if ([...el.options].some((o) => o.value === keep)) el.value = keep;
      else el.value = "";
    };
    const mfr = new Set();
    const sources = new Set();
    const classes = new Set();
    devices.forEach((d) => {
      if (d.manufacturer) mfr.add(String(d.manufacturer).trim());
      if (d.source) sources.add(String(d.source).trim());
      const cls = String(d.device_class || "").trim();
      if (cls) classes.add(cls);
    });
    fill("filterMfr", mfr, "Any manufacturer");
    fill("filterSource", sources, "Any source");
    fill("filterClass", classes, "Any class");
  }

  function deviceOsBlob(d) {
    return [d.operating_system, d.os_version, d.model, d.manufacturer, d.device_name]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }

  function matchesFleetScope(d, scope) {
    if (!scope || scope === "all" || scope === "groups") return true;
    const blob = deviceOsBlob(d);
    if (scope === "windows") {
      return /\bwindows\b|\bwin(?:dows)?\s*(?:10|11|server)?\b|\bmicrosoft windows\b/.test(blob);
    }
    if (scope === "mac") {
      return /\bmac\s?os\b|\bmacos\b|\bos\s?x\b|\bdarwin\b|\bmacbook\b|\bimac\b|\bmac\s?mini\b|\bmac\s?pro\b/.test(blob);
    }
    if (scope === "linux") {
      return /\blinux\b|\bubuntu\b|\bdebian\b|\bfedora\b|\bcentos\b|\brhel\b|\bred\s?hat\b|\bopensuse\b|\barch\b|\balpine\b/.test(blob);
    }
    if (scope === "ios") {
      return /\bios\b|\bipados\b|\biphone\b|\bipad\b/.test(blob);
    }
    if (scope === "android") {
      return /\bandroid\b/.test(blob);
    }
    return true;
  }

  const ACCOUNT_TITLES = {
    overview: "Overview",
    assistant: "AI Assistant",
    fleet: "Devices",
    reporting: "Reporting",
    costs: "Cost structure",
    repairmap: "Local Repair Map",
    coming: "Feature Roadmap",
    resources: "Deployments",
    docs: "Documentation",
    agent: "Agent Settings",
    settings: "Settings",
  };

  function setAccountChrome(name) {
    const title = name === "fleet"
      ? (FLEET_SCOPE_LABELS[fleetScope] || "Devices")
      : (ACCOUNT_TITLES[name] || "Devices");
    const bar = $("qcPageTitle");
    const kick = $("qcLevelKicker");
    if (kick) kick.textContent = "Account level";
    if (bar) bar.textContent = title;
    try { document.title = `${title} · GLOW Ops`; } catch (_) {}
  }

  function paintFleetScopeChrome() {
    const title = $("fleetTitle");
    if (title) title.textContent = FLEET_SCOPE_LABELS[fleetScope] || "Devices";
    if (currentView === "fleet") setAccountChrome("fleet");
    // Devices and Device groups are separate panes. The groups pane never
    // renders the device table; devices in a group live in the group dialog.
    const onGroups = fleetScope === "groups";
    const devicesPane = $("fleetDevicesPane");
    const groupsPane = $("fleetGroupsPane");
    if (devicesPane) devicesPane.hidden = onGroups;
    if (groupsPane) groupsPane.hidden = !onGroups;
    if (onGroups) renderGroups();
  }

  function setFleetScope(scope, { render = true } = {}) {
    const next = FLEET_SCOPES.includes(scope) ? scope : "all";
    if (next === "groups") {
      closeDetailDrawer();
      closeGroupDialog();
      if (recordOpen) setRecordOpen(false);
    }
    fleetScope = next;
    paintFleetScopeChrome();
    syncRailNav();
    if (render && currentView === "fleet") {
      page = 0;
      renderDevices();
    }
  }

  function filtered() {
    const q = (searchEl.value || "").trim().toLowerCase();
    const group = currentGroup();
    const ids = group ? groupIds(group) : null;
    const call = filterVal("filterCall");
    const glow = filterVal("filterGlow");
    const age = filterVal("filterAge");
    const sync = filterVal("filterSync");
    const cls = filterVal("filterClass");
    const mfr = filterVal("filterMfr");
    const source = filterVal("filterSource");
    const compliance = filterVal("filterCompliance");
    return devices.filter((d) => {
      if (ids && !ids.has(String(d.id))) return false;
      if (!matchesFleetScope(d, fleetScope)) return false;
      const dCall = String(d.call_label || d.call || "keep").toLowerCase();
      if (call && dCall !== call) return false;
      const score = d.glow_score;
      if (glow === "good" && !(Number(score) >= 60)) return false;
      if (glow === "attention" && !(Number(score) >= 40 && Number(score) < 60)) return false;
      if (glow === "act" && !(Number(score) >= 0 && Number(score) < 40 && score != null && score !== ""))
        return false;
      if (glow === "missing" && !(score == null || score === "")) return false;
      const years = Number(d.age_years);
      const ageKnown = Number.isFinite(years);
      if (age === "lt1" && !(ageKnown && years < 1)) return false;
      if (age === "1to3" && !(ageKnown && years >= 1 && years < 3)) return false;
      if (age === "3to5" && !(ageKnown && years >= 3 && years < 5)) return false;
      if (age === "5plus" && !(ageKnown && years >= 5)) return false;
      if (age === "unknown" && ageKnown) return false;
      const days = Number(d.check_in_days);
      const syncKnown = Number.isFinite(days) && days >= 0;
      if (sync === "fresh" && !(syncKnown && days < 7)) return false;
      if (sync === "week" && !(syncKnown && days >= 7 && days < 14)) return false;
      if (sync === "stale" && !(syncKnown && days >= 14 && days < 30)) return false;
      if (sync === "old" && !(syncKnown && days >= 30)) return false;
      if (sync === "never" && syncKnown) return false;
      if (cls && String(d.device_class || "").trim().toLowerCase() !== cls) return false;
      if (mfr && String(d.manufacturer || "").trim().toLowerCase() !== mfr) return false;
      if (source && String(d.source || "").trim().toLowerCase() !== source) return false;
      const comp = String(d.compliance_state || "").trim().toLowerCase();
      if (compliance === "compliant") {
        if (!comp || comp.includes("non")) return false;
        if (!(comp.includes("compliant") || comp === "ok" || comp === "true")) return false;
      }
      if (compliance === "noncompliant") {
        if (!(comp.includes("non") || comp === "noncompliant" || comp === "false")) return false;
      }
      if (compliance === "unknown" && comp) return false;
      if (!q) return true;
      const blob = [
        d.device_name,
        d.serial_number,
        d.manufacturer,
        d.model,
        d.user_upn,
        d.rationale,
        d.source,
        d.operating_system,
        d.os_version,
        d.compliance_state,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(q);
    });
  }

  function paintFilterCount(shown) {
    const el = $("filterCount");
    if (!el) return;
    const total = devices.length;
    el.textContent =
      shown === total ? `${total} device${total === 1 ? "" : "s"}` : `Showing ${shown} of ${total}`;
  }

  function clearFleetFilters() {
    [
      "groupFilter",
      "filterCall",
      "filterGlow",
      "filterAge",
      "filterSync",
      "filterClass",
      "filterMfr",
      "filterSource",
      "filterCompliance",
    ].forEach((id) => {
      const el = $(id);
      if (el) el.value = "";
    });
    activeGroup = "";
    if (searchEl) searchEl.value = "";
    page = 0;
    applyGroupScope();
    renderDevices();
    syncUrl(currentView, recordOpen ? selectedId : null, { push: false });
  }

  function currentGroup() {
    return deviceGroups.find((g) => g.id === activeGroup) || null;
  }

  function groupIds(group) {
    return new Set((group && group.deviceIds ? group.deviceIds : []).map(String));
  }

  // Same books factors and Avoid rule as live/score.py.
  const LAPTOP_MFG_KG = 219;
  const DESKTOP_MFG_KG = 320;
  const AVOID_MIN_AGE_YEARS = 3;
  const AVOID_CALLS = ["keep", "repair"];

  function kgPhrase(n) {
    const rounded = Math.round((Number(n) || 0) * 10) / 10;
    const whole = Math.abs(rounded - Math.round(rounded)) < 0.05;
    const text = whole
      ? Math.round(rounded).toLocaleString("en-US")
      : rounded.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return `${text} kg`;
  }

  function classLabel(kind, count) {
    const name = kind || "device";
    if (count === 1 || name.endsWith("s")) return name;
    return `${name}s`;
  }

  function impactExtras(rows) {
    const buckets = new Map();
    let avoidable = 0;
    let enrolledPast = 0;
    let ageMin = null;
    let ageMax = null;
    for (const d of rows) {
      const call = String(d.call_label || d.call || "keep").toLowerCase();
      const kg = Number(d.mfg_kg) || 0;
      const kind = String(d.device_class || "laptop").trim().toLowerCase() || "laptop";
      const kgEach = Math.round(kg * 10) / 10;
      const key = `${kind}|${kgEach}`;
      const cur = buckets.get(key) || { deviceClass: kind, kgEach, count: 0 };
      cur.count += 1;
      buckets.set(key, cur);
      const age = d.age_years;
      if (age == null || age === "") continue;
      const ageF = Number(age);
      if (Number.isNaN(ageF)) continue;
      ageMin = ageMin == null ? ageF : Math.min(ageMin, ageF);
      ageMax = ageMax == null ? ageF : Math.max(ageMax, ageF);
      if (ageF >= AVOID_MIN_AGE_YEARS) {
        enrolledPast += 1;
        if (AVOID_CALLS.includes(call)) avoidable += 1;
      }
    }
    const lines = [...buckets.values()]
      .sort((a, b) => a.deviceClass.localeCompare(b.deviceClass) || a.kgEach - b.kgEach)
      .map((line) => ({ ...line, kgTotal: Math.round(line.kgEach * line.count) }));
    const roundAge = (n) => (n == null ? null : Math.round(n * 10) / 10);
    return {
      avoidable,
      co2Used: {
        totalKg: Math.round(lines.reduce((sum, line) => sum + line.kgEach * line.count, 0)),
        laptopKgEach: LAPTOP_MFG_KG,
        desktopKgEach: DESKTOP_MFG_KG,
        lines,
      },
      avoid: {
        count: avoidable,
        minAgeYears: AVOID_MIN_AGE_YEARS,
        calls: AVOID_CALLS,
        devicesAtLeastMinAge: enrolledPast,
        ageYearsMin: roundAge(ageMin),
        ageYearsMax: roundAge(ageMax),
      },
    };
  }

  function impactForInfo() {
    const scoped = scopeSummary() || {};
    if (scoped.co2Used && Array.isArray(scoped.co2Used.lines)) return scoped;
    const group = currentGroup();
    const rows = group ? devices.filter((d) => groupIds(group).has(String(d.id))) : devices;
    const extra = impactExtras(rows);
    return Object.assign({}, scoped, {
      co2Used: extra.co2Used,
      avoid: extra.avoid,
      avoidablePurchasesIfExtended: extra.avoidable,
    });
  }

  function fillCo2Info(s) {
    const el = $("co2UsedMath");
    if (!el) return;
    const used = s && s.co2Used;
    const lines = (used && used.lines) || [];
    if (!lines.length) {
      el.textContent = "No devices in view, so the total is 0 kg.";
      return;
    }
    const bits = lines.map(
      (line) =>
        `${line.count} ${classLabel(line.deviceClass, line.count)} × ${kgPhrase(line.kgEach)} = ${kgPhrase(line.kgTotal)}`
    );
    el.textContent = `This view: ${bits.join("; ")}. Total ${kgPhrase(used.totalKg)}.`;
  }

  function fillAvoidInfo(s) {
    const el = $("avoidMath");
    if (!el) return;
    const info = (s && s.avoid) || {};
    const count = info.count ?? s?.avoidablePurchasesIfExtended ?? 0;
    const minAge = info.minAgeYears ?? AVOID_MIN_AGE_YEARS;
    const atLeast = info.devicesAtLeastMinAge ?? 0;
    const lo = info.ageYearsMin;
    const hi = info.ageYearsMax;
    let ageLine = "No enrollment age is on these devices.";
    if (lo != null && hi != null) {
      ageLine =
        lo === hi
          ? `Enrollment age in this view is ${lo} years.`
          : `Enrollment age in this view runs from ${lo} to ${hi} years.`;
    }
    el.textContent = `This view: ${count}. Devices enrolled at least ${minAge} years: ${atLeast}. ${ageLine}`;
  }

  function summarizeDevices(rows) {
    const byCall = { keep: 0, repair: 0, redeploy: 0, refresh: 0, recycle: 0, ghost: 0 };
    let mfg = 0;
    let opKg = 0;
    let opGal = 0;
    let glow = 0;
    for (const d of rows) {
      const call = String(d.call_label || d.call || "keep").toLowerCase();
      byCall[call] = (byCall[call] || 0) + 1;
      const kg = Number(d.mfg_kg) || 0;
      mfg += kg;
      const saved = glowOp(call, kg, d.rationale, d.device_class);
      opKg += saved.kg;
      opGal += saved.gallons;
      glow += Number(d.glow_score) || 0;
    }
    const extra = impactExtras(rows);
    const n = rows.length;
    return {
      deviceCount: n,
      byCall,
      manufacturingKgOnBooks: Math.round(mfg),
      glowOpKg: Math.round(opKg),
      glowOpGallons: Math.round(opGal),
      glowNextKg: Math.round(opKg),
      avoidablePurchasesIfExtended: extra.avoidable,
      co2Used: extra.co2Used,
      avoid: extra.avoid,
      ghostCount: byCall.ghost || 0,
      repairBeforeReplaceCount: byCall.repair || 0,
      avgGlowScore: n ? Math.round(glow / n) : null,
      businessName: summary && summary.businessName,
    };
  }

  function scopeSummary() {
    const group = currentGroup();
    if (!group) return summary;
    return summarizeDevices(devices.filter((d) => groupIds(group).has(String(d.id))));
  }

  function fleetStatus(scoped) {
    const name = (scoped && scoped.businessName) || (summary && summary.businessName) || tenant();
    const n = scoped ? scoped.deviceCount || 0 : 0;
    const group = currentGroup();
    if (group) return n === 1 ? `${group.name} · 1 device` : `${group.name} · ${n} devices`;
    return n === 0 ? `No devices · ${name}` : `${n} scored · ${name}`;
  }

  function paintDeviceGroups(d) {
    const row = $("d-groups-row");
    const addWrap = $("detailGroupAdd");
    const addSel = $("groupAddSelect");
    const addBtn = $("groupAdd");
    const remove = $("groupRemove");
    if (!row || !addWrap) return;
    if (!d) {
      row.hidden = true;
      addWrap.hidden = true;
      return;
    }
    const mine = deviceGroups.filter((g) => groupIds(g).has(String(d.id)));
    row.hidden = !mine.length;
    const label = $("d-groups");
    if (label) label.textContent = mine.length ? mine.map((g) => g.name).join(", ") : "None";
    const writable = deviceGroups.filter((g) => !g.readonly);
    const others = writable.filter((g) => !groupIds(g).has(String(d.id)));
    const showAdd = groupsCanWrite && others.length > 0;
    const viewing = currentGroup();
    const showRemove = !!(groupsCanWrite && viewing && !viewing.readonly && groupIds(viewing).has(String(d.id)));
    addWrap.hidden = !showAdd && !showRemove;
    if (addSel) {
      addSel.hidden = !showAdd;
      addSel.innerHTML = others
        .map((g) => `<option value="${esc(g.id)}">${esc(g.name)}</option>`)
        .join("");
    }
    if (addBtn) addBtn.hidden = !showAdd;
    if (remove) {
      remove.hidden = !showRemove;
      remove.textContent = viewing ? `Remove from ${viewing.name}` : "Remove";
    }
  }

  function fillGroupSelect(select, { emptyLabel = "All devices", keep } = {}) {
    if (!select) return;
    const selected = keep != null ? keep : activeGroup;
    select.innerHTML =
      `<option value="">${esc(emptyLabel)}</option>` +
      deviceGroups
        .map((g) => `<option value="${esc(g.id)}">${esc(g.name)} (${(g.deviceIds || []).length}${g.builtin ? " · built-in" : ""})</option>`)
        .join("");
    if ([...select.options].some((o) => o.value === selected)) select.value = selected;
    else select.value = "";
  }

  function groupById(id) {
    return deviceGroups.find((g) => g.id === id) || null;
  }

  function groupRowHtml(g) {
    const n = (g.deviceIds || []).length;
    const sub = g.builtin ? "Computed from device OS · read-only" : "Custom logical group";
    const kind = g.builtin ? "Built-in" : "Custom";
    return `<tr class="group-row${g.builtin ? " is-builtin" : ""}" data-group-open="${esc(g.id)}" tabindex="0">
      <td class="group-name"><strong>${esc(g.name)}</strong></td>
      <td><span class="group-badge">${kind}</span></td>
      <td class="num">${n} device${n === 1 ? "" : "s"}</td>
      <td class="group-source">${sub}</td>
      <td class="group-act"><button type="button" class="btn ghost" data-group-open="${esc(g.id)}">View devices</button></td>
    </tr>`;
  }

  function paintGroupCards() {
    const box = $("groupCards");
    if (!box) return;
    const builtin = deviceGroups.filter((g) => g.builtin);
    const manual = deviceGroups.filter((g) => !g.builtin);
    const all = [...builtin, ...manual];
    if (!all.length) {
      box.innerHTML = `<p class="group-empty">No device groups yet.</p>`;
      return;
    }
    const customNote =
      !manual.length && groupsCanWrite
        ? `<p class="group-empty">No custom groups yet. Choose <strong>+ New device group</strong> to create one.</p>`
        : "";
    box.innerHTML = `<div class="table-fit group-table-fit">
      <table class="group-table">
        <thead>
          <tr>
            <th>Group</th>
            <th>Type</th>
            <th class="num">Devices</th>
            <th>Source</th>
            <th></th>
          </tr>
        </thead>
        <tbody>${all.map(groupRowHtml).join("")}</tbody>
      </table>
    </div>${customNote}`;
  }

  function paintGroupsStatus() {
    const status = $("groupsStatus");
    if (!status) return;
    if (!groupsReady && !deviceGroups.some((g) => g.builtin)) {
      status.textContent = "Device groups are not live yet";
      return;
    }
    const manual = deviceGroups.filter((g) => !g.builtin).length;
    const builtin = deviceGroups.filter((g) => g.builtin).length;
    const parts = [];
    if (manual) parts.push(`${manual} custom group${manual === 1 ? "" : "s"}`);
    if (builtin) parts.push(`${builtin} built-in group${builtin === 1 ? "" : "s"}`);
    status.textContent = parts.length ? parts.join(" · ") : "No groups yet";
  }

  function renderGroups() {
    const select = $("groupFilter");
    const keep = activeGroup;
    fillGroupSelect(select, { emptyLabel: "All devices", keep });
    if (select && ![...select.options].some((o) => o.value === keep)) {
      activeGroup = "";
    }
    const editing = groupEditor === "create";
    const form = $("groupNameForm");
    const create = $("groupCreate");
    const note = $("groupNote");
    if (form) form.hidden = !editing;
    if (create) create.hidden = !groupsCanWrite || editing;
    if (note) {
      let text = "";
      if (!groupsReady && !deviceGroups.some((g) => g.builtin)) {
        text = "Device groups are not live yet.";
      } else if (!deviceGroups.some((g) => !g.builtin) && groupsCanWrite) {
        text = "Create a device group, then add devices from a device’s detail.";
      } else if (!deviceGroups.some((g) => !g.builtin)) {
        text = "No custom groups yet.";
      } else {
        text = "Click a group to view its devices. Built-in groups are read-only and computed from each device’s OS.";
      }
      note.textContent = text;
    }
    paintGroupsStatus();
    paintGroupCards();
    paintGroupDialog();
    paintDeviceGroups(findDevice(selectedId));
  }

  // ---- Group dialog: devices in one group, with remove / rename / delete ----
  function openGroupDialog(groupId) {
    const dlg = $("groupDialog");
    const group = groupById(groupId);
    if (!dlg || !group) return;
    openGroupId = group.id;
    groupEditor = "";
    const renameForm = $("groupDialogRenameForm");
    if (renameForm) renameForm.hidden = true;
    if (!dlg.open) dlg.showModal();
    paintGroupDialog();
  }

  function closeGroupDialog() {
    const dlg = $("groupDialog");
    if (dlg?.open) dlg.close();
    openGroupId = "";
    const renameForm = $("groupDialogRenameForm");
    if (renameForm) renameForm.hidden = true;
  }

  function paintGroupDialog() {
    const dlg = $("groupDialog");
    if (!dlg || !dlg.open) return;
    const group = groupById(openGroupId);
    if (!group) {
      closeGroupDialog();
      return;
    }
    const readonly = !!group.readonly;
    const ids = groupIds(group);
    const members = devices.filter((d) => ids.has(String(d.id)));
    const title = $("groupDialogTitle");
    const kicker = $("groupDialogKicker");
    const note = $("groupDialogNote");
    const body = $("groupDialogBody");
    const renameBtn = $("groupDialogRename");
    const delBtn = $("groupDialogDelete");
    const edit = groupsCanWrite && !readonly;
    if (kicker) kicker.textContent = readonly ? "Built-in device group" : "Device group";
    if (title) title.textContent = group.name;
    if (note) {
      note.textContent = readonly
        ? `${members.length} device${members.length === 1 ? "" : "s"} · computed from each device’s OS. Read-only.`
        : `${members.length} device${members.length === 1 ? "" : "s"} in this group.`;
    }
    if (renameBtn) renameBtn.hidden = !edit;
    if (delBtn) delBtn.hidden = !edit;
    if (!edit) {
      const renameForm = $("groupDialogRenameForm");
      if (renameForm) renameForm.hidden = true;
    }
    if (!body) return;
    if (!members.length) {
      body.innerHTML = `<p class="group-empty">${
        readonly
          ? "No devices currently match this built-in group."
          : "No devices in this group yet. Add devices from a device’s detail."
      }</p>`;
      return;
    }
    body.innerHTML = `<div class="group-device-list" role="table" aria-label="Devices in ${esc(group.name)}">
      <div class="group-device-row group-device-head" role="row">
        <span role="columnheader">Device</span>
        <span role="columnheader">Call</span>
        <span role="columnheader">GLOW</span>
        <span role="columnheader"></span>
      </div>
      ${members
        .map((d) => {
          const call = String(d.call_label || d.call || "keep").toLowerCase();
          const glow = d.glow_score;
          const id = String(d.id);
          return `<div class="group-device-row" role="row">
            <span class="group-device-name" role="cell">
              <strong>${esc(d.device_name || "—")}</strong>
              <em>${esc(d.serial_number || "")}</em>
            </span>
            <span role="cell">${callPill(call)}</span>
            <span role="cell" class="glow ${glowClass(glow)}">${glow ?? "—"}</span>
            <span role="cell" class="group-device-act">
              ${
                edit
                  ? `<button type="button" class="btn ghost group-danger" data-group-remove="${esc(id)}">Remove</button>`
                  : ""
              }
            </span>
          </div>`;
        })
        .join("")}
    </div>`;
  }

  function applyGroupScope() {
    const scoped = scopeSummary();
    if (scoped) setMeta(scoped);
    renderFilters();
    if (statusEl && scoped) statusEl.textContent = fleetStatus(scoped);
    renderGroups();
  }

  async function loadGroups() {
    const t = tenant();
    if (!t) {
      deviceGroups = [];
      groupsReady = true;
      groupsCanWrite = false;
      renderGroups();
      return;
    }
    try {
      const res = await fetch(`/api/device-groups?tenant=${encodeURIComponent(t)}`, {
        credentials: "same-origin",
        headers: apiHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not load groups.");
      deviceGroups = Array.isArray(data.groups) ? data.groups : [];
      groupsReady = data.storageReady !== false;
      groupsCanWrite = !!data.canWrite;
      if (activeGroup && !deviceGroups.some((g) => g.id === activeGroup)) activeGroup = "";
    } catch (err) {
      deviceGroups = [];
      groupsReady = false;
      groupsCanWrite = false;
    }
    applyGroupScope();
  }

  async function postGroup(body) {
    const res = await fetch("/api/device-groups", {
      method: "POST",
      credentials: "same-origin",
      headers: await freshHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(Object.assign({ businessId: tenant() }, body)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
    deviceGroups = Array.isArray(data.groups) ? data.groups : [];
    groupsReady = data.storageReady !== false;
    groupsCanWrite = !!data.canWrite;
    return data;
  }

  function calcPageSize() {
    const fit = document.querySelector(".table-fit");
    if (!fit) return 12;
    const head = fit.querySelector("thead");
    const headH = head ? head.getBoundingClientRect().height : 28;
    const avail = fit.clientHeight - headH - 8;
    // A short ledger is one page of rows, not a stretched blank under a single device.
    if (avail < 240) return 12;
    return Math.max(12, Math.floor(avail / 44));
  }

  function showDetail(d, { openDrawer = false } = {}) {
    const empty = $("detailEmpty");
    const body = $("detailBody");
    if (!d) {
      if (empty) empty.hidden = false;
      if (body) body.hidden = true;
      paintDeviceGroups(null);
      if (openDrawer) closeDetailDrawer();
      return;
    }
    if (empty) empty.hidden = true;
    if (body) body.hidden = false;
    if ($("d-name")) $("d-name").textContent = d.device_name || "—";
    if ($("d-serial")) $("d-serial").textContent = d.serial_number || "no serial";
    if ($("d-model")) $("d-model").textContent = [d.manufacturer, d.model].filter(Boolean).join(" ") || "—";
    if ($("d-call")) $("d-call").innerHTML = callPill(d.call_label || d.call);
    if ($("d-glow")) {
      $("d-glow").textContent = d.glow_score ?? "—";
      $("d-glow").className = glowClass(d.glow_score);
    }
    const cls = String(d.device_class || "").toLowerCase();
    if ($("d-batt")) {
      $("d-batt").textContent =
        d.battery_health != null
          ? `${d.battery_health}%`
          : cls === "desktop"
            ? "N/A"
            : "—";
    }
    if ($("d-comp")) $("d-comp").textContent = d.compliance_state || "—";
    if ($("d-user")) $("d-user").textContent = d.user_upn || "—";
    const whyBits = [d.rationale || d.health_notes || "", d.score_note || ""].filter(Boolean);
    if ($("d-why")) $("d-why").textContent = whyBits.join("\n\n");
    paintDeviceGroups(d);
    if (openDrawer) openDetailDrawer();
  }

  const TZ_KEY = "glowops_tz";
  function currentTz() {
    return localStorage.getItem(TZ_KEY) || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  }
  function formatWhen(iso) {
    if (!iso) return "—";
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return String(iso);
    try {
      const date = new Intl.DateTimeFormat(undefined, {
        timeZone: currentTz(),
        year: "numeric",
        month: "short",
        day: "2-digit",
      }).format(dt);
      const time = new Intl.DateTimeFormat(undefined, {
        timeZone: currentTz(),
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).format(dt);
      return `${date} · ${time}`;
    } catch {
      return String(iso);
    }
  }
  function formatBytes(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v <= 0) return "—";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let x = v;
    let i = 0;
    while (x >= 1024 && i < units.length - 1) {
      x /= 1024;
      i += 1;
    }
    return `${x.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }
  function yn(v) {
    if (v === true) return "Yes";
    if (v === false) return "No";
    return "—";
  }

  function propRow(label, value) {
    return `<div class="prop-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }

  function propRowHtml(labelHtml, value) {
    return `<div class="prop-row"><span>${labelHtml}</span><strong>${esc(value)}</strong></div>`;
  }

  function inventoryBits(full, d) {
    const inv =
      full?.inventory ||
      full?.raw?.glowopsInventory ||
      (full?.raw?.device ? full.raw : null) ||
      d?.inventory ||
      null;
    const base = inv && typeof inv === "object" ? inv : {};
    return {
      battery: base.battery || null,
      signals: base.signals || d?.signals || {},
      storage: Array.isArray(base.storage) ? base.storage : Array.isArray(d?.storage) ? d.storage : [],
      volumes: Array.isArray(base.volumes) ? base.volumes : Array.isArray(d?.volumes) ? d.volumes : [],
      system: base.system || {},
      device: base.device || {},
      resources: base.resources || d?.resources || {},
    };
  }

  function renderProperties(d, full, { loading = false } = {}) {
    const body = $("propsBody");
    const title = $("p-title");
    if (!d) {
      title.textContent = "No device selected";
      body.innerHTML = `<p class="detail-empty">Pick a device from the list to open it.</p>`;
      return;
    }
    title.textContent = d.device_name || d.id || "Device";
    const call = String(d.call_label || "keep").toLowerCase();
    const callHtml = callPill(call);
    const inv = inventoryBits(full || d, d);
    const waitingInventory = loading && !(inv.storage || []).length && !(inv.resources || {}).cpuName;
    const batt =
      d.battery_health != null
        ? `${d.battery_health}%`
        : inv.battery?.healthPercent != null
          ? `${inv.battery.healthPercent}%`
          : inv.battery?.present === false
            ? "N/A (desktop)"
            : "—";
    const notesArr = [].concat(inv.signals.notes || []).filter(Boolean);
    const notes = d.health_notes || d.rationale || notesArr.join(" ") || "—";
    const res = inv.resources || {};
    const bitlocker =
      d.bitlockerEnabled != null ? d.bitlockerEnabled : inv.signals.bitlockerEnabled;
    const tpm = d.tpmPresent != null ? d.tpmPresent : inv.signals.tpmPresent;
    const reboot =
      d.pendingReboot != null ? d.pendingReboot : inv.system.pendingReboot;

    const volumeRows = (inv.volumes || [])
      .map((v) => {
        const size = Number(v.sizeBytes || 0);
        const free = Number(v.freeBytes || 0);
        const pct = size > 0 ? Math.round((100 * free) / size) : null;
        return `<li><strong>${esc(v.drive || "?")}</strong> ${formatBytes(free)} free of ${formatBytes(
          size
        )}${pct != null ? ` (${pct}%)` : ""} · ${esc(v.fileSystem || "")}</li>`;
      })
      .join("");

    const diskRows = (inv.storage || [])
      .map((s) => {
        const fail = s.predictiveFailure === true;
        return `<li><strong>${esc(s.name || s.model || "Disk")}</strong> ${esc(
          [s.mediaType, s.busType].filter(Boolean).join(" · ")
        )} · ${formatBytes(s.sizeBytes)} ${
          fail ? '<span class="pill recycle">predictive failure</span>' : '<span class="pill keep">healthy</span>'
        }</li>`;
      })
      .join("");

    body.innerHTML = `
      <div class="props-hero">
        <div>
          <p class="mono">${esc(d.serial_number || "no serial")}</p>
          <p class="props-model">${esc([d.manufacturer, d.model].filter(Boolean).join(" ") || "—")}</p>
          <p class="why">${esc(notes)}</p>
        </div>
        <div class="props-kpis">
          <div><span>Call</span><strong>${callHtml}</strong></div>
          <div><span>${glowMarkHtml({ info: true })}</span><strong class="${glowClass(d.glow_score)}">${esc(d.glow_score ?? "—")}</strong></div>
          <div><span>Battery</span><strong>${esc(batt)}</strong></div>
          <div><span>RAM used</span><strong>${res.ramUsedPercent != null ? res.ramUsedPercent + "%" : "—"}</strong></div>
          <div><span>CPU load</span><strong>${res.cpuLoadPercent != null ? res.cpuLoadPercent + "%" : "—"}</strong></div>
          <div><span>Mfg kg</span><strong>${esc(d.mfg_kg ?? "—")}</strong></div>
        </div>
      </div>

      <div class="props-columns">
        <section class="props-card">
          <h3>Identity</h3>
          ${propRow("Hostname", d.device_name)}
          ${propRow("Serial", d.serial_number)}
          ${propRow("Manufacturer", d.manufacturer)}
          ${propRow("Model", d.model)}
          ${propRow("Class", d.device_class || inv.device.chassis || "—")}
          ${propRow("Source", d.source)}
          ${propRow("Device id", d.id)}
        </section>
        <section class="props-card">
          <h3>Lifecycle</h3>
          ${propRow("Call", call)}
          ${propRowHtml(glowMarkHtml({ info: true }) + " score", d.glow_score)}
          ${propRow("Why this score", d.score_note || "—")}
          ${propRow("Age (years)", d.age_years)}
          ${propRow("Check-in (days)", d.check_in_days)}
          ${propRow("Enrolled", formatWhen(d.enrolled_at))}
          ${propRow("Last sync", formatWhen(d.last_sync_at))}
          ${propRow("Updated", formatWhen(d.updated_at))}
          ${propRow("Time zone", currentTz())}
        </section>
        <section class="props-card">
          <h3>Health & security</h3>
          ${propRow("Battery", batt)}
          ${propRow("Compliance", d.compliance_state)}
          ${propRow("BitLocker", bitlocker == null ? "—" : bitlocker ? "On" : "Off")}
          ${propRow("TPM", tpm == null ? "—" : tpm ? "Present" : "Missing")}
          ${propRow("Pending reboot", yn(reboot))}
          ${propRow("User", d.user_upn || inv.system.lastInteractiveUser)}
          ${propRow("OS", [d.operating_system || inv.system.osCaption, d.os_version || inv.system.osVersion].filter(Boolean).join(" "))}
        </section>
        <section class="props-card">
          <h3>Resources (agent)</h3>
          ${propRow("CPU", res.cpuName || "—")}
          ${propRow("Cores / logical", res.cpuCores != null ? `${res.cpuCores} / ${res.cpuLogical ?? "—"}` : "—")}
          ${propRow("CPU load", res.cpuLoadPercent != null ? `${res.cpuLoadPercent}%` : "—")}
          ${propRow("RAM total", res.ramTotalMB != null ? `${res.ramTotalMB} MB` : "—")}
          ${propRow("RAM free", res.ramFreeMB != null ? `${res.ramFreeMB} MB` : "—")}
          ${propRow("RAM used", res.ramUsedPercent != null ? `${res.ramUsedPercent}%` : "—")}
        </section>
        <section class="props-card">
          <h3>Storage</h3>
          ${
            diskRows
              ? `<ul class="props-list">${diskRows}</ul>`
              : waitingInventory
                ? `<p class="hint">Loading inventory…</p>`
                : `<p class="hint">No disk inventory on this row yet. Re-run the GLOW Ops Agent / collector.</p>`
          }
          ${volumeRows ? `<h4>Volumes</h4><ul class="props-list">${volumeRows}</ul>` : ""}
        </section>
      </div>
    `;
  }

  let trendDays = [];

  function paintTrends() {
    if (!window.GlowQC) return;
    GlowQC.trendChart($("fleetTrendChart"), trendDays);
  }

  async function loadTrend() {
    const t = tenant();
    trendDays = [];
    if (t) {
      try {
        const res = await fetch(`/api/trend?tenant=${encodeURIComponent(t)}`, {
          credentials: "same-origin",
          headers: apiHeaders(),
        });
        const data = await res.json();
        if (res.ok) trendDays = data.days || [];
      } catch (err) {
        console.error(err);
      }
    }
    paintTrends();
  }

  function fromPartner() {
    return new URLSearchParams(window.location.search).get("from") === "partner";
  }

  function buildAppUrl(view, deviceId) {
    const params = new URLSearchParams(window.location.search);
    params.set("tenant", tenant());
    if (fromPartner()) params.set("from", "partner");
    else params.delete("from");
    // A device record is a devices URL: ?view=fleet&device=
    const record = view === "fleet" && deviceId != null && deviceId !== "";
    if (record || (view && view !== "fleet")) params.set("view", view);
    else params.delete("view");
    if (record) params.set("device", String(deviceId));
    else params.delete("device");
    if (view === "reporting") {
      const calls = selectedReportCalls();
      if (calls.length === 1) params.set("call", calls[0]);
      else params.delete("call");
    } else {
      params.delete("call");
    }
    if ((view === "fleet" || view === "reporting") && activeGroup) params.set("group", activeGroup);
    else params.delete("group");
    if (view === "fleet" && fleetScope && fleetScope !== "all") params.set("scope", fleetScope);
    else params.delete("scope");
    if (view === "resources" && deployTab && deployTab !== "onboarded") params.set("deploy", deployTab);
    else params.delete("deploy");
    const qs = params.toString();
    return `/app/${qs ? `?${qs}` : ""}`;
  }

  function syncUrl(view, deviceId, { push = false } = {}) {
    const url = buildAppUrl(view, deviceId);
    const state = { view, deviceId: deviceId || null, pushed: !!push };
    if (push) history.pushState(state, "", url);
    else history.replaceState(state, "", url);
  }

  function updateHomeBack() {
    // Partner home is always the first top-bar control (#partnerBack).
    // Devices return uses the Reports tab + bottom dock — no second top Back.
  }

  function goFleet({ push = false } = {}) {
    setView("fleet", { sync: false });
    syncUrl("fleet", null, { push });
    updateHomeBack();
  }

  // Path one: a row click selects and opens the device peek popup.
  function selectDevice(id) {
    if (id == null) return;
    selectedId = String(id);
    tbody.querySelectorAll("tr[data-id]").forEach((tr) => {
      const on = tr.getAttribute("data-id") === selectedId;
      tr.classList.toggle("is-selected", on);
      tr.setAttribute("aria-selected", on ? "true" : "false");
    });
    showDetail(findDevice(selectedId), { openDrawer: true });
  }

  function setRecordOpen(on) {
    recordOpen = !!on;
    const view = $("viewFleet");
    const panel = $("deviceRecord");
    if (panel) panel.hidden = !recordOpen;
    if (view) {
      if (recordOpen) view.dataset.record = "open";
      else delete view.dataset.record;
    }
    if (recordOpen) closeDetailDrawer();
  }

  // Path two: the full record, opened from the detail pane. A panel on Devices, not a view.
  async function openRecord(id, { push = true } = {}) {
    if (id == null || id === "") return;
    selectedId = String(id);
    const local = findDevice(selectedId);
    recordDevice = local;
    renderProperties(local, null, { loading: true });
    const wasOpen = recordOpen;
    if (currentView !== "fleet") setView("fleet", { sync: false });
    setRecordOpen(true);
    syncUrl("fleet", selectedId, { push: push && !wasOpen });
    const asked = selectedId;
    try {
      const res = await fetch(
        `/api/devices/${encodeURIComponent(asked)}?tenant=${encodeURIComponent(tenant())}`,
        { credentials: "same-origin", headers: await freshHeaders() }
      );
      if (!res.ok) throw new Error("device fetch failed");
      const data = await res.json();
      if (!recordOpen || selectedId !== asked) return;
      recordDevice = data.device || local;
      renderProperties(recordDevice, recordDevice);
    } catch (err) {
      console.error(err);
      if (recordOpen && selectedId === asked) renderProperties(local, null);
    }
  }

  // Turn the ledger to the page that holds the selected row.
  function pageToSelection() {
    pageSize = calcPageSize();
    const idx = filtered().findIndex((d) => String(d.id) === String(selectedId));
    if (idx >= 0) page = Math.floor(idx / pageSize);
  }

  // Back from the record lands on the row that was selected.
  function closeRecord({ sync = true } = {}) {
    if (!recordOpen) return;
    setRecordOpen(false);
    if (sync) syncUrl("fleet", null, { push: false });
    pageToSelection();
    renderDevices();
    const row = [...tbody.querySelectorAll("tr[data-id]")].find((tr) => tr.getAttribute("data-id") === String(selectedId));
    if (row) row.focus({ preventScroll: true });
  }

  function renderDevices() {
    // The ledger is not laid out while the record covers it. closeRecord() renders it again.
    if (recordOpen) return;
    // The Device groups pane replaces the devices table entirely.
    if (fleetScope === "groups") {
      renderGroups();
      return;
    }
    pageSize = calcPageSize();
    const rows = filtered();
    paintFilterCount(rows.length);

    const pages = Math.max(1, Math.ceil(rows.length / pageSize) || 1);
    if (page >= pages) page = pages - 1;
    if (page < 0) page = 0;
    const slice = rows.slice(page * pageSize, page * pageSize + pageSize);
    emptyEl.hidden = rows.length > 0;
    const emptyFilter = $("emptyFilter");
    const emptyConnect = $("emptyConnect");
    const emptyBiz = $("emptyBizName");
    if (emptyBiz) emptyBiz.textContent = bizNameSaved || "this business";
    const emptyDeployLink = $("emptyDeployLink");
    if (emptyDeployLink) emptyDeployLink.href = deployDialogHref("device");
    if (devices.length) {
      if (emptyFilter) {
        emptyFilter.hidden = false;
        emptyFilter.textContent = activeGroup
          ? "No devices in this group."
          : "No devices match this search.";
      }
      if (emptyConnect) emptyConnect.hidden = true;
    } else {
      if (emptyFilter) emptyFilter.hidden = true;
      if (emptyConnect) emptyConnect.hidden = false;
    }
    $("pageInfo").textContent = `${page + 1} / ${pages}`;
    $("prevPage").disabled = page <= 0;
    $("nextPage").disabled = page >= pages - 1;

    const selectedStr = selectedId == null ? null : String(selectedId);

    tbody.innerHTML = slice
      .map((d) => {
        const call = String(d.call_label || d.call || "keep").toLowerCase();
        const glow = d.glow_score;
        const id = String(d.id);
        const sel = id === selectedStr ? "is-selected" : "";
        return `<tr class="${sel}" data-id="${esc(id)}" tabindex="0" aria-selected="${sel ? "true" : "false"}">
          <td class="device">
            <span class="device-link">
              <strong>${esc(d.device_name || "—")}</strong>
              <span class="serial">${esc(d.serial_number || "")}</span>
            </span>
          </td>
          <td>${callPill(call)}</td>
          <td class="glow ${glowClass(glow)}" title="${esc(d.score_note || "")}">${glow ?? "—"}</td>
          <td>${d.age_years != null ? d.age_years + "y" : "—"}</td>
          <td>${d.check_in_days != null ? d.check_in_days + "d" : "—"}</td>
        </tr>`;
      })
      .join("");

    paintReportScopeNote();
  }

  function setView(name, { sync = true, push = false } = {}) {
    if (name === "dashboard") name = "overview";
    // Old ?view=properties links land on Agent, not on a device.
    if (name === "properties") name = "agent";
    if (!VIEWS.includes(name)) name = "overview";
    // Any nav move closes the device record. The selected row is kept.
    if (recordOpen) {
      setRecordOpen(false);
      seekSelection = true;
    }
    currentView = name;
    setAccountChrome(name);
    if (name === "repairmap" && window.GlowRepairMap) {
      window.GlowRepairMap.mount("#customerRepairMapHost");
    }
    if (name === "reporting" && window.GlowReportLibrary) {
      const lib = $("accountReportLibrary");
      if (lib) {
        GlowReportLibrary.mount(lib, {
          scope: "account",
          businessId: () => tenant(),
          api: partnerApi,
          open: async (report) => {
            if (!report.businessId || report.businessId !== tenant()) return;
            const calls = report.calls || [];
            const rows = devices.filter((d) => {
              const call = String(d.call_label || d.call || "keep").toLowerCase();
              return !calls.length || calls.indexOf(call) !== -1;
            });
            const brand = await reportBrand();
            const needsCost = (report.sections || []).indexOf("costs") !== -1 || report.template === "costs";
            let cost = null;
            if (needsCost) {
              try {
                const data = await partnerApi(`/api/cost-structure?tenant=${encodeURIComponent(tenant())}`);
                cost = data.cost || null;
              } catch (_) {}
            }
            GlowReport.openPrint({
              title: report.name,
              watermark: !!(summary && summary.reportWatermark),
              parts: report.sections,
              brandName: brand.name,
              brandLogo: brand.logo,
              cost,
              sections: [{ name: report.name, summary: summarizeDevices(rows), devices: rows }],
            });
          },
        });
      }
    }
    const map = {
      overview: "viewOverview",
      assistant: "viewAssistant",
      fleet: "viewFleet",
      reporting: "viewReporting",
      costs: "viewCosts",
      repairmap: "viewRepairmap",
      coming: "viewComing",
      agent: "viewAgent",
      resources: "viewResources",
      docs: "viewDocs",
      settings: "viewSettings",
    };
    Object.entries(map).forEach(([key, id]) => {
      const el = $(id);
      if (!el) return;
      const on = key === name;
      el.hidden = !on;
      el.dataset.active = on ? "true" : "false";
    });
    document.querySelectorAll(".view-tab[data-view], #bottomNav button[data-view]").forEach((tab) => {
      if (tab.classList.contains("rail-nav-child")) return;
      const view = tab.getAttribute("data-view");
      const scope = tab.getAttribute("data-fleet-scope");
      const on = scope ? name === "fleet" && scope === fleetScope : view === name;
      tab.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (name === "fleet") {
      railExpanded.devices = true;
      railExpanded.deployments = false;
    } else if (name === "resources") {
      railExpanded.deployments = true;
      railExpanded.devices = false;
    } else {
      railExpanded.devices = false;
      railExpanded.deployments = false;
    }
    syncRailNav();
    if (name !== "fleet" || fleetScope !== "groups") closeGroupDialog();
    if (name !== "fleet") closeDetailDrawer();
    if (name === "fleet") {
      paintFleetScopeChrome();
      requestAnimationFrame(() => {
        if (seekSelection && !recordOpen) {
          pageToSelection();
          seekSelection = false;
        }
        renderDevices();
        requestAnimationFrame(renderDevices);
      });
    }
    if (name === "overview") {
      if (summary) paintAccountOverview(scopeSummary() || summary || {});
    }
    if (name === "reporting") {
      paintDecisionStrip(scopeSummary() || summary || {});
      paintReportScopeNote();
      paintTrends();
      loadTrend();
    }
    if (name === "costs") renderCosts();
    if (name === "agent") loadAgent();
      if (name === "resources") {
      setDeployTab(deployTab || "onboarded");
      refreshAppReg();
      refreshDownloads();
      paintDeployStats();
    }
    if (name === "assistant") renderCustomerAssistant();
    if (name === "docs") showCustomerDocTab(customerDocTab || "intune");
    if (name === "settings" || name === "fleet") refreshDownloads();
    if (sync) syncUrl(name, null, { push });
    updateHomeBack();
  }

  function syncRailNav() {
    const onFleet = currentView === "fleet";
    const onResources = currentView === "resources";

    document.querySelectorAll(".rail-nav-group[data-rail-group='devices']").forEach((group) => {
      const open = !!railExpanded.devices;
      group.classList.toggle("is-open", open);
      const parent = group.querySelector(".rail-nav-parent");
      const sub = group.querySelector(".rail-nav-sub");
      if (parent) {
        parent.setAttribute("aria-expanded", open ? "true" : "false");
        parent.setAttribute("aria-selected", onFleet ? "true" : "false");
      }
      if (sub) {
        if (open) sub.removeAttribute("hidden");
        else sub.setAttribute("hidden", "");
      }
    });
    document.querySelectorAll(".rail-nav-child[data-fleet-scope]").forEach((btn) => {
      const scope = btn.getAttribute("data-fleet-scope") || "all";
      const match = onFleet && scope === fleetScope;
      btn.setAttribute("aria-selected", match ? "true" : "false");
    });

    document.querySelectorAll(".rail-nav-group[data-rail-group='deployments']").forEach((group) => {
      const open = !!railExpanded.deployments;
      group.classList.toggle("is-open", open);
      const parent = group.querySelector(".rail-nav-parent");
      const sub = group.querySelector(".rail-nav-sub");
      if (parent) {
        parent.setAttribute("aria-expanded", open ? "true" : "false");
        parent.setAttribute("aria-selected", onResources ? "true" : "false");
      }
      if (sub) {
        if (open) sub.removeAttribute("hidden");
        else sub.setAttribute("hidden", "");
      }
    });
    document.querySelectorAll(".rail-nav-child[data-deploy-tab], .deploy-subnav-btn[data-deploy-tab]").forEach((btn) => {
      const match = onResources && btn.getAttribute("data-deploy-tab") === deployTab;
      btn.setAttribute("aria-selected", match ? "true" : "false");
    });
  }

  function syncDeployNav() {
    syncRailNav();
  }

  let downloadStatus = null;
  let deployTab = "onboarded";
  let onboarding = null;
  let onboardingLoading = false;
  let onboardingError = "";
  let onboardingSeq = 0;
  let onboardChannel = "all";
  let onboardQuery = "";
  let onboardSelected = new Set();
  let onboardFlash = "";
  let offboardBusy = false;
  let lastIntuneSync = null;
  let lastIntuneLogs = null;
  let intuneLinkState = null;

  function deployChannelOf(d) {
    const s = String(d?.source || "").toLowerCase();
    if (!s) return "other";
    if (s.includes("intune") || s.includes("graph")) return "intune";
    if (
      s.includes("rmm") ||
      s.includes("ninja") ||
      s.includes("datto") ||
      s.includes("connectwise") ||
      s.includes("n-able") ||
      s.includes("nable")
    ) {
      return "rmm";
    }
    if (
      s.includes("agent") ||
      s.includes("join") ||
      s.includes("collector") ||
      s.includes("win32") ||
      s.includes("manual") ||
      s === "api"
    ) {
      return "agent";
    }
    return "other";
  }

  function summarizeDeployRows(rows) {
    const ghosts = rows.filter((d) => String(d.call_label || d.call || "").toLowerCase() === "ghost").length;
    const noncompliant = rows.filter((d) => {
      const c = String(d.compliance_state || d.complianceState || "").toLowerCase();
      return c.includes("non") || c === "noncompliant";
    }).length;
    const stale = rows.filter((d) => {
      const days = Number(d.check_in_days);
      return Number.isFinite(days) && days >= 14;
    }).length;
    const never = rows.filter((d) => {
      const days = d.check_in_days;
      return days == null || days === "" || Number(days) < 0;
    }).length;
    return {
      total: rows.length,
      ghosts,
      noncompliant,
      stale,
      never,
      fleet: devices.length,
    };
  }

  function deployStatsFor(channel) {
    return summarizeDeployRows(devices.filter((d) => deployChannelOf(d) === channel));
  }

  function deployStatsForTab(tab) {
    if (AGENT_OS_TABS.includes(tab)) {
      return summarizeDeployRows(devices.filter((d) => matchesFleetScope(d, tab)));
    }
    if (tab === "intune") return deployStatsFor("intune");
    if (tab === "rmm") return deployStatsFor("rmm");
    return summarizeDeployRows(devices);
  }

  function normalizeDeployTab(tab) {
    if (tab === "agent") return "windows";
    if (tab === "devices") return "onboarded";
    if (tab === "offboarding") return "offboard";
    return DEPLOY_TABS.includes(tab) ? tab : "onboarded";
  }

  function paintAgentOsPanel() {
    const title = $("deployAgentsTitle");
    const lede = $("deployAgentsLede");
    const copy = DEPLOY_TAB_COPY[deployTab];
    if (title && copy?.title && AGENT_OS_TABS.includes(deployTab)) title.textContent = copy.title;
    if (lede && copy?.lede && AGENT_OS_TABS.includes(deployTab)) lede.textContent = copy.lede;
    document.querySelectorAll("#deployPaneAgent [data-agent-os]").forEach((row) => {
      const os = row.getAttribute("data-agent-os") || "";
      const tabs = os.split(",").map((s) => s.trim());
      row.hidden = !tabs.includes(deployTab);
    });
  }

  function setDeployTab(tab) {
    const next = normalizeDeployTab(tab);
    deployTab = next;
    const showAgent = AGENT_OS_TABS.includes(next);
    document.querySelectorAll("[data-deploy-pane]").forEach((pane) => {
      const id = pane.getAttribute("data-deploy-pane");
      if (id === "agent") pane.hidden = !showAgent;
      else pane.hidden = id !== next;
    });
    if (showAgent) paintAgentOsPanel();
    syncDeployNav();
    paintDeployStats();
    paintDownloads(downloadStatus);
    if (next === "intune") refreshAppReg();
    if (next === "onboarded") {
      if (!onboarding && !onboardingLoading) loadOnboarding();
      else renderOnboarding();
    }
    if (next === "offboard") {
      renderOffboardPane();
      if (!onboarding && !onboardingLoading) loadOnboarding();
    }
  }

  function onboardingStats() {
    if (onboarding) {
      const keys = Array.isArray(onboarding.keys) ? onboarding.keys : [];
      return {
        total: Number(onboarding.total || 0),
        active: Number(onboarding.active || 0),
        stale: Number(onboarding.stale || 0),
        ghost: Number(onboarding.ghost || 0),
        never: Number(onboarding.never || 0),
        channels: Array.isArray(onboarding.channels) ? onboarding.channels : [],
        activeKeys: keys.filter((k) => k.status === "active").length,
        keys: keys.length,
      };
    }
    const s = summarizeDeployRows(devices);
    return { ...s, active: 0, channels: [], activeKeys: 0, keys: 0 };
  }

  function paintDeployStats() {
    const strip = $("deployStatStrip");
    if (!strip) return;
    const sub = $("deployPageSub");
    const copy = DEPLOY_TAB_COPY[deployTab];
    if (sub && copy?.sub) sub.textContent = copy.sub;
    const stats = deployStatsForTab(deployTab);
    const cards = [];
    if (AGENT_OS_TABS.includes(deployTab)) {
      const label =
        deployTab === "windows" ? "Windows devices" : deployTab === "mac" ? "macOS devices" : "Linux devices";
      cards.push(
        { label, value: stats.total },
        { label: "Stale 14d+", value: stats.stale, warn: stats.stale > 0 },
        { label: "Ghosts", value: stats.ghosts, danger: stats.ghosts > 0 },
        { label: "Fleet total", value: stats.fleet }
      );
    } else if (deployTab === "intune") {
      cards.push(
        { label: "Intune devices", value: stats.total },
        {
          label: "Last sync",
          value: lastIntuneSync ? lastIntuneSync.received ?? 0 : "—",
          warn: !!(lastIntuneSync && lastIntuneSync.truncated),
        },
        { label: "Noncompliant", value: stats.noncompliant, warn: stats.noncompliant > 0 },
        { label: "Ghosts", value: stats.ghosts, danger: stats.ghosts > 0 }
      );
    } else if (deployTab === "rmm") {
      cards.push(
        { label: "RMM devices", value: stats.total },
        { label: "Stale 14d+", value: stats.stale, warn: stats.stale > 0 },
        { label: "Ghosts", value: stats.ghosts, danger: stats.ghosts > 0 },
        { label: "Fleet total", value: stats.fleet }
      );
    } else if (deployTab === "onboarded") {
      const ob = onboardingStats();
      cards.push(
        { label: "Enrolled devices", value: ob.total },
        { label: "Active", value: ob.active },
        { label: "Stale / never", value: ob.stale + ob.never, warn: ob.stale + ob.never > 0 },
        { label: "Sources", value: ob.channels.length }
      );
    } else {
      const ob = onboardingStats();
      cards.push(
        { label: "Enrolled devices", value: ob.total },
        { label: "Active join keys", value: ob.activeKeys },
        { label: "Stale 14d+", value: ob.stale, warn: ob.stale > 0 },
        { label: "Ghosts", value: ob.ghost, danger: ob.ghost > 0 }
      );
    }
    strip.innerHTML = cards
      .map((c) => {
        const cls = c.danger ? "deploy-stat danger" : c.warn ? "deploy-stat warn" : "deploy-stat";
        return `<div class="${cls}"><span>${esc(c.label)}</span><strong>${esc(c.value)}</strong></div>`;
      })
      .join("");

    const rmmLink = $("deployRmmPartnerLink");
    if (rmmLink) rmmLink.href = deployDialogHref("rmm");
    const keyedLink = $("openKeyedDeployLink");
    if (keyedLink) keyedLink.href = deployDialogHref("device");
    const macLink = $("openDeployForKey");
    if (macLink) macLink.href = deployDialogHref("key");
    const intuneLink = $("openIntuneDeployLink");
    if (intuneLink) intuneLink.href = deployDialogHref("intune");
    const emptyLink = $("emptyDeployLink");
    if (emptyLink) emptyLink.href = deployDialogHref("device");
  }

  function deployDialogHref(channel) {
    const t = tenant();
    const base = consoleMode() === "demo" ? "/demo/?" : "/partner/?";
    const params = new URLSearchParams();
    params.set("deploy", "1");
    if (t) params.set("tenant", t);
    if (channel) params.set("channel", channel);
    return `${base}${params.toString()}`;
  }

  async function downloadKeyedKit(channel, noteEl) {
    const t = tenant();
    if (!t) throw new Error("Select a business first.");
    if (noteEl) {
      noteEl.hidden = false;
      noteEl.textContent = "Building keyed package for this business…";
    }
    const ttlHours = channel === "device" ? 168 : 720;
    const res = await fetch("/api/partner/deploy-kit", {
      method: "POST",
      credentials: "same-origin",
      headers: await freshHeaders({ "Content-Type": "application/json", Accept: "*/*" }),
      body: JSON.stringify({ businessId: t, channel, ttlHours, maxUses: 0 }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Could not build package (${res.status}).`);
    }
    const blob = await res.blob();
    const disp = res.headers.get("Content-Disposition") || "";
    const name = (disp.match(/filename="?([^";]+)"?/) || [])[1] || "GlowOps-package";
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(href);
      a.remove();
    }, 1000);
    const exp = (res.headers.get("X-GlowOps-Expires") || "").slice(0, 10);
    if (noteEl) {
      noteEl.hidden = false;
      noteEl.textContent =
        channel === "rmm"
          ? `Downloaded ${name}. Paste it into your RMM and run as SYSTEM — the first device appears here within seconds.${exp ? ` Key expires ${exp}.` : ""}`
          : `Downloaded ${name}. Unzip, run the installer, and approve UAC — the device appears here within seconds.${exp ? ` Key expires ${exp}.` : ""}`;
    }
    return name;
  }

  // ---- Onboarding visibility (who/where/how) + offboarding actions ----
  function obDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: currentTz(),
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(d);
    } catch {
      return d.toLocaleDateString();
    }
  }

  function obChannelClass(channel) {
    return `ob-channel-${String(channel || "manual").replace(/[^a-z0-9-]/gi, "")}`;
  }

  function visibleOnboardDevices() {
    const rows = Array.isArray(onboarding?.devices) ? onboarding.devices : [];
    const q = onboardQuery.trim().toLowerCase();
    return rows.filter((d) => {
      if (onboardChannel !== "all" && d.channel !== onboardChannel) return false;
      if (!q) return true;
      const hay = [
        d.name,
        d.user,
        d.serial,
        d.model,
        d.manufacturer,
        d.os,
        d.osVersion,
        d.channelLabel,
        d.joinedVia?.label,
        d.joinedVia?.keyPrefix,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderOnboarding() {
    const tbodyEl = $("onboardTbody");
    if (!tbodyEl) return;
    const chips = $("onboardChannelSummary");
    const emptyEl2 = $("onboardEmpty");
    const notice = $("onboardNotice");
    const filter = $("onboardChannelFilter");
    const wrap = $("onboardTableWrap");

    if (notice) {
      let text = "";
      let cls = "";
      if (onboardingLoading) text = "Loading enrolled devices and onboarding sources…";
      else if (onboardingError) {
        text = onboardingError;
        cls = "is-error";
      } else if (onboardFlash) text = onboardFlash;
      notice.textContent = text;
      notice.classList.toggle("is-error", cls === "is-error");
      notice.hidden = !text;
    }

    const channels = Array.isArray(onboarding?.channels) ? onboarding.channels : [];
    if (chips) {
      chips.innerHTML = channels.length
        ? channels
            .map(
              (c) =>
                `<span class="ob-chip ${esc(obChannelClass(c.id))}"><strong>${esc(c.count)}</strong> ${esc(c.label)}</span>`
            )
            .join("")
        : `<span class="ob-chip"><strong>0</strong> devices onboarded</span>`;
    }
    if (filter) {
      const cur = onboardChannel;
      const opts = [`<option value="all">All sources</option>`].concat(
        channels.map((c) => `<option value="${esc(c.id)}">${esc(c.label)} (${esc(c.count)})</option>`)
      );
      filter.innerHTML = opts.join("");
      const next = cur === "all" || channels.some((c) => c.id === cur) ? cur : "all";
      filter.value = next;
      if (next !== cur) onboardChannel = next;
    }

    if (onboarding) {
      const alive = new Set((onboarding.devices || []).map((d) => d.id));
      onboardSelected = new Set([...onboardSelected].filter((id) => alive.has(id)));
    }
    const rows = visibleOnboardDevices();
    if (!rows.length) {
      tbodyEl.innerHTML = "";
      if (wrap) wrap.hidden = true;
      if (emptyEl2) {
        emptyEl2.hidden = onboardingLoading || !!onboardingError;
        if (!onboarding?.total && !onboardingLoading && !onboardingError) {
          emptyEl2.textContent =
            "No devices are enrolled in this business yet. Deploy the agent or sync Intune from the Deploy tabs.";
        } else if (onboarding?.total) {
          emptyEl2.textContent = "No devices match this search or source filter.";
        } else {
          emptyEl2.textContent = "";
        }
      }
    } else {
      if (wrap) wrap.hidden = false;
      if (emptyEl2) emptyEl2.hidden = true;
      tbodyEl.innerHTML = rows
        .map((d) => {
          const checked = onboardSelected.has(d.id) ? " checked" : "";
          const key = d.joinedVia;
          const keyHtml = key
            ? `<span class="ob-cell-sub">Key: ${esc(key.label)}${
                key.keyPrefix ? ` <span class="ob-key-prefix">${esc(key.keyPrefix)}…</span>` : ""
              }</span>`
            : `<span class="ob-cell-sub">Direct / no join key</span>`;
          const modelBits = [d.manufacturer, d.model].filter(Boolean).join(" ");
          const statusCls = ["active", "stale", "ghost", "never"].includes(d.status) ? d.status : "never";
          const osHtml = d.os
            ? `${esc(d.os)}${d.osVersion ? `<span class="ob-cell-sub">${esc(d.osVersion)}</span>` : ""}`
            : "—";
          return `<tr data-onboard-row="${esc(d.id)}">
            <td class="ob-check-col"><input type="checkbox" data-onboard-select="${esc(d.id)}" aria-label="Select ${esc(
            d.name
          )}"${checked} /></td>
            <td><span class="ob-device-name">${esc(d.name)}</span>${
            d.glowScore != null ? `<span class="ob-cell-sub">GLOW Score ${esc(d.glowScore)}</span>` : ""
          }</td>
            <td>${d.user ? esc(d.user) : `<span class="ob-cell-sub">Not reported</span>`}</td>
            <td>${modelBits ? esc(modelBits) : "—"}${
            d.serial ? `<span class="ob-cell-sub">${esc(d.serial)}</span>` : ""
          }</td>
            <td><span class="ob-badge ${esc(obChannelClass(d.channel))}">${esc(
            d.channelLabel || d.channel || "Manual"
          )}</span>${keyHtml}</td>
            <td>${esc(obDate(d.joinedAt))}</td>
            <td>${esc(obDate(d.lastSeenAt))}${
            d.checkInDays != null ? `<span class="ob-cell-sub">${esc(d.checkInDays)}d ago</span>` : ""
          }</td>
            <td><span class="ob-badge is-${esc(statusCls)}">${esc(d.statusLabel || d.status || "—")}</span></td>
            <td><button type="button" class="btn ghost ob-danger" data-onboard-one="${esc(d.id)}">Offboard</button></td>
          </tr>`;
        })
        .join("");
    }

    const bulk = $("onboardBulkBar");
    const count = $("onboardBulkCount");
    const allBox = $("onboardSelectAll");
    if (bulk) bulk.hidden = onboardSelected.size === 0;
    if (count) count.textContent = `${onboardSelected.size} selected`;
    if (allBox) {
      const visibleIds = rows.map((d) => d.id);
      const selectedVisible = visibleIds.filter((id) => onboardSelected.has(id)).length;
      allBox.disabled = visibleIds.length === 0;
      allBox.checked = visibleIds.length > 0 && selectedVisible === visibleIds.length;
      allBox.indeterminate = selectedVisible > 0 && selectedVisible < visibleIds.length;
    }
    paintDeployStats();
  }

  async function loadOnboarding() {
    const t = tenant();
    const seq = ++onboardingSeq;
    if (!t) {
      onboarding = null;
      onboardingLoading = false;
      onboardingError = signedIn
        ? "Open a business from the partner console to see its onboarded devices."
        : "Sign in to see onboarded devices and onboarding sources.";
      onboardSelected = new Set();
      renderOnboarding();
      return;
    }
    onboardingLoading = true;
    onboardingError = "";
    renderOnboarding();
    try {
      const res = await fetch(`/api/partner/onboarding?businessId=${encodeURIComponent(t)}`, {
        credentials: "same-origin",
        headers: await freshHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (seq !== onboardingSeq) return;
      if (res.status === 401) {
        onboarding = null;
        onboardingError = "Sign in to see onboarded devices and onboarding sources.";
      } else if (!res.ok) {
        onboarding = null;
        onboardingError = data.error || "Could not load enrolled devices.";
      } else {
        onboarding = data;
        onboardingError = "";
      }
    } catch {
      if (seq !== onboardingSeq) return;
      onboarding = null;
      onboardingError = "Could not load enrolled devices. Check your connection and try again.";
    } finally {
      if (seq === onboardingSeq) {
        onboardingLoading = false;
        renderOnboarding();
      }
    }
  }

  async function offboardDeviceIds(ids) {
    const t = tenant();
    const list = (Array.isArray(ids) ? ids : []).filter(Boolean);
    if (!t || !list.length || offboardBusy) return;
    const revoke = !!$("onboardRevokeKeys")?.checked;
    const n = list.length;
    const msg =
      `Offboard ${n} device${n === 1 ? "" : "s"} from this business?\n\n` +
      "This removes them from reports, scores, alerts, and device counts. " +
      (revoke
        ? "Join keys used by these devices will be revoked, so every device joined with those keys stops reporting."
        : "Join keys are kept. Tick 'Revoke join keys used by these devices' first if you also want to stop them re-joining.") +
      "\n\nRemove the agent from the device itself using the Offboarding tab.";
    if (!window.confirm(msg)) return;
    offboardBusy = true;
    onboardFlash = "";
    onboardingError = "";
    const notice = $("onboardNotice");
    if (notice) {
      notice.textContent = "Offboarding…";
      notice.hidden = false;
    }
    try {
      const data = await partnerApi("/api/partner/devices/offboard", {
        method: "POST",
        body: JSON.stringify({ businessId: t, deviceIds: list, revokeKeys: revoke }),
      });
      const removed = Number(data.removed || 0);
      const revoked = (data.revokedKeys || []).length;
      list.forEach((id) => onboardSelected.delete(id));
      const parts = [`Offboarded ${removed} device${removed === 1 ? "" : "s"} from ${bizNameSaved || "this business"}.`];
      if (revoked) parts.push(`${revoked} join key${revoked === 1 ? "" : "s"} revoked.`);
      onboardFlash = parts.join(" ");
      await loadOnboarding();
      load();
    } catch (err) {
      onboardingError = err.message || "Could not offboard those devices.";
      renderOnboarding();
    } finally {
      offboardBusy = false;
    }
  }

  async function downloadOffboard(platform) {
    const t = tenant();
    const note = $("offboardNotice");
    if (!t) return;
    const map = {
      kit: { q: "kit", file: "GlowOps-Offboard.zip" },
      windows: { q: "windows", file: "Uninstall.ps1" },
      macos: { q: "macos", file: "Offboard-macOS.sh" },
      linux: { q: "linux", file: "Offboard-Linux.sh" },
    };
    const spec = map[platform] || map.kit;
    try {
      const res = await fetch(
        `/api/partner/offboard/kit?businessId=${encodeURIComponent(t)}&platform=${encodeURIComponent(spec.q)}`,
        { credentials: "same-origin", headers: await freshHeaders() }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Offboarding download failed.");
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") || "";
      const m = /filename="([^"]+)"/.exec(cd);
      const name = (m && m[1]) || spec.file;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      if (note) {
        note.textContent = `Downloaded ${name}.`;
        note.hidden = false;
      }
    } catch (err) {
      if (note) {
        note.textContent = err.message || "Offboarding download failed.";
        note.hidden = false;
      }
    }
  }

  async function copyTextFrom(id, btn) {
    const el = $(id);
    if (!el) return;
    const text = (el.textContent || "").trim();
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      if (btn) {
        const old = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = old;
        }, 1400);
      }
    } catch (_) {}
  }

  function renderOffboardPane() {
    const bizEl = $("offboardBizName");
    if (bizEl) bizEl.textContent = bizNameSaved || tenant() || "this business";
    const keysLink = $("offboardKeysLink");
    if (keysLink) {
      const t = tenant();
      keysLink.href = t ? `/partner/?view=mintkeys&tenant=${encodeURIComponent(t)}` : "/partner/?view=mintkeys";
    }
  }

  async function pushIntuneUninstall(assign, groupId) {
    const t = tenant();
    const note = $("offboardIntuneNote");
    if (!t) return;
    if (assign === "group" && !/^[0-9a-fA-F-]{36}$/.test(groupId || "")) {
      if (note) note.textContent = "Enter the Entra device group object ID (a GUID).";
      return;
    }
    const target = assign === "all" ? "all Intune devices" : `group ${groupId}`;
    const ok = window.confirm(
      `Switch the GLOW Ops Intune app assignment to Uninstall for ${target}?\n\n` +
        "Intune removes the agent on Windows devices that currently have it installed."
    );
    if (!ok) return;
    const b1 = $("offboardIntuneAll");
    const b2 = $("offboardIntuneGroupBtn");
    if (b1) b1.disabled = true;
    if (b2) b2.disabled = true;
    if (note) note.textContent = "Asking Intune to switch the assignment to Uninstall…";
    try {
      const data = await partnerApi("/api/partner/intune/uninstall", {
        method: "POST",
        body: JSON.stringify({ businessId: t, assign, groupId: groupId || "" }),
      });
      if (note) {
        note.textContent = `Intune uninstall assigned (${data.assigned || target}). Devices remove the agent on their next Intune check-in.`;
      }
    } catch (err) {
      if (note) note.textContent = err.message || "Could not assign the Intune uninstall.";
    } finally {
      if (b1) b1.disabled = false;
      if (b2) b2.disabled = false;
    }
  }

  async function refreshDownloads() {
    try {
      const res = await fetch("/api/downloads", { credentials: "same-origin" });
      downloadStatus = res.ok
        ? await res.json()
        : { windowsReady: false, windowsExe: false, windowsMsi: false, win32Zip: false, launcher: true, mac: true, linux: true };
    } catch {
      downloadStatus = { windowsReady: false, windowsExe: false, windowsMsi: false, win32Zip: false, launcher: true, mac: true, linux: true };
    }
    paintDownloads(downloadStatus);
  }

  function paintDownloads(status) {
    const ready = status || {};
    const note = $("deployDownloadNote");
    if (note) {
      let text = "";
      if (deployTab === "windows" && !ready.windowsReady) {
        text = ready.note || "Windows agent is not published on this host yet. Download is unavailable.";
      }
      note.textContent = text;
      note.hidden = !text;
    }
    document.querySelectorAll("#deployPaneAgent [data-download-row]").forEach((row) => {
      const os = row.getAttribute("data-agent-os");
      const key = row.getAttribute("data-download-row");
      if (AGENT_OS_TABS.includes(deployTab) && os && os !== deployTab) {
        row.hidden = true;
        return;
      }
      if (key === "windowsExe" || key === "windowsMsi" || key === "win32Zip" || key === "launcher") {
        row.hidden = deployTab !== "windows";
        return;
      }
      row.hidden = !ready[key] || (os && os !== deployTab);
    });
    document.querySelectorAll("a[data-download]").forEach((el) => {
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
    const link = ev.target.closest?.("a[data-download]");
    if (!link) return;
    if (link.getAttribute("aria-disabled") === "true" || link.classList.contains("is-disabled")) {
      ev.preventDefault();
    }
  });

  async function load() {
    const t = tenant();
    if (!t) {
      devices = [];
      summary = {
        deviceCount: 0,
        avgGlowScore: null,
        ghostCount: 0,
        repairBeforeReplaceCount: 0,
        manufacturingKgOnBooks: 0,
        glowOpKg: 0,
        glowOpGallons: 0,
        glowNextKg: 0,
        avoidablePurchasesIfExtended: 0,
        byCall: {},
        businessName: bizNameSaved,
      };
      setMeta(summary);
      renderFilters();
      deviceGroups = [];
      groupsCanWrite = false;
      renderGroups();
      renderDevices();
      statusEl.textContent = signedIn
        ? "Open a business from the partner console"
        : "Sign in to open a customer";
      loadTrend();
      return;
    }
    $("exportCsv").href = `/api/export.csv?tenant=${encodeURIComponent(t)}`;
    statusEl.textContent = "Loading…";
    try {
      const [sumRes, devRes] = await Promise.all([
        fetch(`/api/summary?tenant=${encodeURIComponent(t)}`, {
          credentials: "same-origin",
          headers: apiHeaders(),
        }),
        fetch(`/api/devices?tenant=${encodeURIComponent(t)}`, {
          credentials: "same-origin",
          headers: apiHeaders(),
        }),
      ]);
      if (!sumRes.ok || !devRes.ok) throw new Error("API error");
      summary = await sumRes.json();
      const payload = await devRes.json();
      devices = Array.isArray(payload.devices) ? payload.devices : [];
      page = 0;
      paintFilterOptions();
      setBizNameDisplay(summary.businessName || t);
      setMeta(summary);
      renderFilters();
      renderDevices();
      statusEl.textContent = fleetStatus(summary);
      setUpdatedAgo("Updated just now");
      await loadGroups();
      renderDevices();
      loadTrend();
      if (currentView === "costs") renderCosts();
      if (currentView === "resources") {
        paintDeployStats();
        if (deployTab === "onboarded" || deployTab === "offboard") loadOnboarding();
      }
    } catch (err) {
      statusEl.textContent = "Load failed";
      devices = [];
      renderDevices();
      if (currentView === "resources") paintDeployStats();
      console.error(err);
    }
  }

  // ---- Agent properties: the open business. It never reads selectedId. ----
  // Only collectors the agent and the Graph mapping already upload.
  const AGENT_COLLECTORS = [
    ["heartbeat", "Heartbeat", (iv) => `Check-in every ${iv.heartbeatMinutes} minutes`],
    ["inventory", "Full inventory", (iv) => `The whole device row, every ${iv.inventoryHours} hours`],
    ["identity", "Identity", () => "Manufacturer, model, serial number"],
    ["os", "OS", () => "Operating system and version"],
    ["checkin", "Check-in", () => "Last check-in and enrolled date"],
    ["compliance", "Compliance", () => "Compliance state, BitLocker, TPM"],
    ["battery", "Battery", () => "Battery health percent"],
    ["disk", "Disk", () => "Drives and volumes, when the device reports them"],
  ];
  const AGENT_STATE_LABEL = { default: "Default", pending: "Pending", applied: "Applied", unsaved: "Not saved" };
  let agentView = null; // last answer from /api/agent/policy
  let agentDraft = null; // the switches as shown, saved or not
  let agentError = "";
  let agentSeq = 0;

  const agentCount = (n) => `${n} agent${n === 1 ? "" : "s"}`;

  function agentDraftFrom(policy) {
    return {
      collectors: Object.assign({}, policy.collectors),
      autoUpdate: policy.autoUpdate === true,
    };
  }

  function agentDirty() {
    if (!agentView || !agentDraft) return false;
    const saved = agentView.policy;
    const collectors = AGENT_COLLECTORS.some(([key]) => (saved.collectors[key] !== false) !== (agentDraft.collectors[key] !== false));
    const updates = !!agentView.autoUpdateReady && (saved.autoUpdate === true) !== (agentDraft.autoUpdate === true);
    return collectors || updates;
  }

  function agentStatePill(state, labels) {
    return `<span class="pill agent-state" data-state="${esc(state)}">${esc(labels[state] || state)}</span>`;
  }

  function agentPolicyNote() {
    const v = agentView;
    if (!v) return agentError || "Loading…";
    if (!v.storageReady) return "You can't save an agent policy yet. Saving turns on once the database migration is applied.";
    const st = v.status || {};
    const parts = [];
    if (agentDirty()) {
      parts.push("Changes are not saved.");
    } else if (!v.policy.version) {
      parts.push("Never saved. Agents run the built-in schedule.");
    } else {
      const seen = st.agentsSeen || 0;
      parts.push(`Saved ${formatWhen(v.policy.updatedAt)}.`);
      if (!seen) parts.push("No agent has checked in this week, so it is Pending.");
      else if (st.state === "applied") parts.push(`Read by ${seen === 1 ? "the 1 agent" : `all ${seen} agents`} that checked in this week.`);
      else if (!st.agentsReadPolicy) parts.push(`${agentCount(seen)} checked in this week. None reads a policy yet, so it stays Pending.`);
      else parts.push(`Read by ${st.agentsApplied || 0} of ${agentCount(seen)} that checked in this week.`);
    }
    if (v.storageReady && !v.autoUpdateReady) parts.push("Auto updates need migration 11.");
    if (!v.canManage) parts.push("An owner or admin can change it.");
    return parts.join(" ");
  }

  function renderAgentPolicy() {
    const rowsEl = $("agentPolicyRows");
    if (!rowsEl) return;
    const fit = $("agentPolicyFit");
    const save = $("agentSave");
    $("agentPolicyNote").textContent = agentPolicyNote();
    if (!agentView || !agentDraft) {
      if (fit) fit.hidden = true;
      rowsEl.innerHTML = "";
      save.hidden = true;
      return;
    }
    const iv = agentView.intervals || { heartbeatMinutes: 15, inventoryHours: 6 };
    const saved = agentView.policy;
    const base = (agentView.status && agentView.status.state) || "default";
    const editable = !!agentView.canManage && !!agentView.storageReady;
    const row = (key, label, what, savedOn, draftOn) => `<tr>
        <td><strong>${esc(label)}</strong></td>
        <td>${esc(what)}</td>
        <td>${agentStatePill(savedOn !== draftOn ? "unsaved" : base, AGENT_STATE_LABEL)}</td>
        <td><input type="checkbox" data-agent-key="${esc(key)}" aria-label="${esc(label)}, on for this business"${
          draftOn ? " checked" : ""
        }${editable ? "" : " disabled"} /></td>
      </tr>`;
    const updatesEditable = editable && !!agentView.autoUpdateReady;
    const updateRow = `<tr>
        <td><strong>Auto updates</strong></td>
        <td>On the next check-in, agents download the published program and replace themselves.</td>
        <td>${agentStatePill((saved.autoUpdate === true) !== (agentDraft.autoUpdate === true) ? "unsaved" : base, AGENT_STATE_LABEL)}</td>
        <td><input type="checkbox" data-agent-update="1" aria-label="Auto updates, on for this business"${
          agentDraft.autoUpdate ? " checked" : ""
        }${updatesEditable ? "" : " disabled"} /></td>
      </tr>`;
    rowsEl.innerHTML =
      `<tr class="agent-group"><th colspan="4" scope="colgroup">Updates</th></tr>` +
      updateRow +
      `<tr class="agent-group"><th colspan="4" scope="colgroup">Collects</th></tr>` +
      AGENT_COLLECTORS.map(([key, label, what]) =>
        row(key, label, what(iv), saved.collectors[key] !== false, agentDraft.collectors[key] !== false)
      ).join("");
    if (fit) fit.hidden = false;
    save.hidden = !editable;
    save.disabled = !agentDirty();
  }

  function renderAgent() {
    const nameEl = $("agentBizName");
    if (nameEl) nameEl.textContent = bizNameSaved || "this business";
    renderAgentPolicy();
  }

  async function loadAgent() {
    const t = tenant();
    const seq = ++agentSeq;
    if (!t) {
      agentView = null;
      agentDraft = null;
      agentError = signedIn
        ? "Open a business from the partner console to see its agent policy."
        : "Sign in to see a business's agent policy.";
      renderAgent();
      return;
    }
    if (!agentView) {
      agentError = "";
      renderAgent();
    }
    try {
      const q = `?tenant=${encodeURIComponent(t)}`;
      const res = await fetch(`/api/agent/policy${q}`, { credentials: "same-origin", headers: await freshHeaders() });
      if (seq !== agentSeq) return;
      if (res.status === 401) throw new Error("Sign in to see this business's agent policy.");
      if (res.status === 403) throw new Error("You do not have access to this business.");
      if (!res.ok) throw new Error("Could not load the agent policy.");
      const view = await res.json();
      if (seq !== agentSeq) return;
      agentView = view;
      agentDraft = agentDraftFrom(view.policy);
      agentError = "";
    } catch (err) {
      if (seq !== agentSeq) return;
      agentView = null;
      agentDraft = null;
      agentError = (err && err.message) || "Could not load the agent policy.";
    }
    renderAgent();
  }

  async function agentPost(path, body) {
    const res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: await freshHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(Object.assign({ businessId: tenant() }, body)),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
    return data;
  }

  $("agentPolicyRows")?.addEventListener("change", (e) => {
    const update = e.target.closest("input[data-agent-update]");
    if (update && agentDraft) {
      agentDraft.autoUpdate = update.checked;
      renderAgentPolicy();
      $("agentPolicyRows").querySelector("input[data-agent-update]")?.focus();
      return;
    }
    const box = e.target.closest("input[data-agent-key]");
    if (!box || !agentDraft) return;
    const key = box.getAttribute("data-agent-key");
    agentDraft.collectors[key] = box.checked;
    renderAgentPolicy();
    $("agentPolicyRows").querySelector(`input[data-agent-key="${key}"]`)?.focus();
  });

  $("agentSave")?.addEventListener("click", async () => {
    if (!agentView || !agentDraft || !agentDirty()) return;
    const save = $("agentSave");
    save.disabled = true;
    $("agentPolicyNote").textContent = "Saving…";
    try {
      const view = await agentPost("/api/agent/policy", {
        collectors: agentDraft.collectors,
        autoUpdate: agentDraft.autoUpdate === true,
      });
      agentView = view;
      agentDraft = agentDraftFrom(view.policy);
      renderAgent();
    } catch (err) {
      renderAgent();
      $("agentPolicyNote").textContent = `Not saved. ${err.message}`;
    }
  });

  function bindViewTabs(selector) {
    document.querySelectorAll(selector).forEach((tab) => {
      // People is a real <a> link (partner console), not a data-view tab.
      // Calling setView(null) falls through to Devices and pushState can cancel the navigation.
      const name = tab.getAttribute("data-view");
      if (!name || !VIEWS.includes(name)) return;
      tab.addEventListener("click", (e) => {
        e.preventDefault();
        const isParent = tab.classList.contains("rail-nav-parent");
        const group = tab.closest(".rail-nav-group")?.getAttribute("data-rail-group");
        const deploy = tab.getAttribute("data-deploy-tab");
        const scope = tab.getAttribute("data-fleet-scope");

        // Parent already open on this section → collapse submenu (stay on view).
        if (isParent && group === "devices" && currentView === "fleet" && railExpanded.devices) {
          railExpanded.devices = false;
          syncRailNav();
          return;
        }
        if (isParent && group === "deployments" && currentView === "resources" && railExpanded.deployments) {
          railExpanded.deployments = false;
          syncRailNav();
          return;
        }

        if (name === "resources" && deploy) deployTab = normalizeDeployTab(deploy);
        if (name === "fleet" && scope) fleetScope = FLEET_SCOPES.includes(scope) ? scope : "all";
        else if (name === "fleet" && isParent) fleetScope = "all";

        if (group === "devices") {
          railExpanded.devices = true;
          railExpanded.deployments = false;
        } else if (group === "deployments") {
          railExpanded.deployments = true;
          railExpanded.devices = false;
        }

        setView(name, { push: true });
      });
    });
  }
  bindViewTabs(".view-tab");
  bindViewTabs("#bottomNav button");

  $("manageAccount")?.addEventListener("click", () => {
    if (window.GlowAccount && typeof window.GlowAccount.open === "function") {
      window.GlowAccount.open();
      return;
    }
    const clerk = window.__glowClerk;
    if (clerk && typeof clerk.openUserProfile === "function") clerk.openUserProfile();
  });
  $("signOutBtn")?.addEventListener("click", async () => {
    try {
      if (window.__glowClerk) {
        await window.__glowClerk.signOut({ redirectUrl: "/partner/sign-in" });
        return;
      }
    } catch (_) {}
    location.href = "/partner/sign-in";
  });

  $("detailClose")?.addEventListener("click", () => closeDetailDrawer());
  $("detailBackdrop")?.addEventListener("click", () => closeDetailDrawer());
  $("acctOverview")?.addEventListener("click", (e) => {
    const nextBtn = e.target.closest?.("[data-ov-next]");
    if (!nextBtn) return;
    const action = nextBtn.getAttribute("data-ov-next");
    if (action === "deploy") setView("resources", { push: true });
    else if (action === "stale") $("fleetDevicesPane")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("acctRiskList")?.addEventListener("click", (e) => {
    const btn = e.target.closest?.("[data-risk-open]");
    if (!btn) return;
    openRecord(btn.getAttribute("data-risk-open"), { push: true });
  });
  document.querySelectorAll("[data-back-fleet]").forEach((btn) => {
    btn.addEventListener("click", () => goFleet({ push: false }));
  });
  document.querySelectorAll("[data-empty-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const action = btn.getAttribute("data-empty-action");
      const note = $("emptyDeployStatus");
      if (action === "intune") {
        deployTab = "intune";
        setView("resources", { push: true });
        connectMicrosoftApp();
        return;
      }
      if (action === "rmm") {
        deployTab = "rmm";
        setView("resources", { push: true });
        return;
      }
      if (action === "keyed") {
        if (note) {
          note.hidden = false;
          note.textContent = "Building keyed installer…";
        }
        btn.disabled = true;
        try {
          await downloadKeyedKit("device", note);
        } catch (err) {
          if (note) {
            note.hidden = false;
            note.textContent = String(err.message || err);
          }
        } finally {
          btn.disabled = false;
        }
        return;
      }
      if (action === "agent") {
        window.location.href = deployDialogHref("device");
      }
    });
  });
  // The bottom nav is already bound above. Binding it twice pushed two history entries.
  document.querySelectorAll("[data-view]:not(.view-tab):not(#bottomNav button)").forEach((btn) => {
    const name = btn.getAttribute("data-view");
    if (!name || !VIEWS.includes(name)) return;
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      setView(name, { push: true });
    });
  });
  $("openRecord")?.addEventListener("click", () => {
    closeDetailDrawer();
    if (selectedId) openRecord(selectedId, { push: true });
  });
  $("recordBack")?.addEventListener("click", () => {
    // Opened from the pane: step back in history. Opened from a link: just close.
    if (history.state && history.state.pushed && history.state.deviceId) history.back();
    else closeRecord();
  });
  window.addEventListener("popstate", (e) => {
    const st = e.state || {};
    const params = new URLSearchParams(window.location.search);
    const view = st.view || params.get("view") || "overview";
    if (view === "resources" && params.get("deploy")) deployTab = normalizeDeployTab(params.get("deploy"));
    const device = st.deviceId || params.get("device");
    if (view === "fleet" && device) {
      openRecord(device, { push: false });
      return;
    }
    if (view === "fleet" && currentView === "fleet" && recordOpen) {
      closeRecord({ sync: false });
      return;
    }
    setView(view, { sync: false });
  });

  searchEl.addEventListener("input", () => {
    page = 0;
    renderDevices();
  });

  [
    "filterCall",
    "filterGlow",
    "filterAge",
    "filterSync",
    "filterClass",
    "filterMfr",
    "filterSource",
    "filterCompliance",
  ].forEach((id) => {
    $(id)?.addEventListener("change", () => {
      page = 0;
      renderDevices();
    });
  });
  $("filterClear")?.addEventListener("click", () => clearFleetFilters());

  function onActiveGroupChange(nextId) {
    activeGroup = nextId || "";
    groupEditor = "";
    page = 0;
    applyGroupScope();
    renderDevices();
    syncUrl(currentView, recordOpen ? selectedId : null, { push: false });
  }
  $("groupFilter")?.addEventListener("change", () => {
    onActiveGroupChange($("groupFilter").value || "");
  });
  $("groupCreate")?.addEventListener("click", () => {
    groupEditor = "create";
    const input = $("groupNameInput");
    if (input) input.value = "";
    renderGroups();
    input?.focus();
  });
  $("groupNameCancel")?.addEventListener("click", () => {
    groupEditor = "";
    renderGroups();
  });
  $("groupNameForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("groupNameInput");
    const note = $("groupNote");
    const name = (input && input.value || "").trim();
    if (!name) {
      if (note) note.textContent = "Name the group.";
      return;
    }
    try {
      // Side-effect free: creating a group never auto-selects it or changes
      // the device list, filters, KPIs, or URL. Applying is always deliberate.
      await postGroup({ action: "create", name });
      groupEditor = "";
      if (input) input.value = "";
      applyGroupScope();
      renderDevices();
    } catch (err) {
      if (note) note.textContent = err.message;
    }
  });

  // Clicking a group row opens the dialog listing that group's devices.
  $("groupCards")?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-group-open]");
    if (!card) return;
    openGroupDialog(card.getAttribute("data-group-open"));
  });
  $("groupCards")?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest("button")) return;
    const row = e.target.closest("[data-group-open]");
    if (!row) return;
    e.preventDefault();
    openGroupDialog(row.getAttribute("data-group-open"));
  });

  $("groupDialog")?.addEventListener("close", () => {
    openGroupId = "";
    const renameForm = $("groupDialogRenameForm");
    if (renameForm) renameForm.hidden = true;
    const status = $("groupDialogStatus");
    if (status) status.textContent = "";
  });

  $("groupDialogBody")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-group-remove]");
    if (!btn) return;
    const group = groupById(openGroupId);
    if (!group || group.readonly) return;
    btn.disabled = true;
    try {
      await postGroup({ action: "remove", groupId: group.id, deviceId: btn.getAttribute("data-group-remove") });
      paintGroupDialog();
      renderGroups();
      renderDevices();
    } catch (err) {
      const status = $("groupDialogStatus");
      if (status) status.textContent = err.message;
      btn.disabled = false;
    }
  });

  $("groupDialogRename")?.addEventListener("click", () => {
    const group = groupById(openGroupId);
    if (!group || group.readonly || !groupsCanWrite) return;
    const form = $("groupDialogRenameForm");
    const input = $("groupDialogRenameInput");
    if (input) input.value = group.name;
    if (form) form.hidden = false;
    input?.focus();
    input?.select?.();
  });

  $("groupDialogRenameCancel")?.addEventListener("click", () => {
    const form = $("groupDialogRenameForm");
    if (form) form.hidden = true;
  });

  $("groupDialogRenameForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const group = groupById(openGroupId);
    const input = $("groupDialogRenameInput");
    const status = $("groupDialogStatus");
    const name = (input && input.value || "").trim();
    if (!group || group.readonly) return;
    if (!name) {
      if (status) status.textContent = "Name the group.";
      return;
    }
    try {
      await postGroup({ action: "rename", groupId: group.id, name });
      const form = $("groupDialogRenameForm");
      if (form) form.hidden = true;
      if (status) status.textContent = "";
      renderGroups();
    } catch (err) {
      if (status) status.textContent = err.message;
    }
  });

  $("groupDialogDelete")?.addEventListener("click", async () => {
    const group = groupById(openGroupId);
    const status = $("groupDialogStatus");
    if (!group || group.readonly || !groupsCanWrite) return;
    const ok = window.GlowNotify && typeof GlowNotify.confirm === "function"
      ? await GlowNotify.confirm(`Delete ${group.name}? The devices stay enrolled.`)
      : window.confirm(`Delete ${group.name}? The devices stay enrolled.`);
    if (!ok) return;
    try {
      await postGroup({ action: "delete", groupId: group.id });
      if (activeGroup === group.id) activeGroup = "";
      closeGroupDialog();
      page = 0;
      applyGroupScope();
      renderDevices();
      syncUrl("fleet", recordOpen ? selectedId : null, { push: false });
    } catch (err) {
      if (status) status.textContent = err.message;
    }
  });
  $("groupAdd")?.addEventListener("click", async () => {
    const note = $("groupNote");
    const groupId = $("groupAddSelect") && $("groupAddSelect").value;
    if (!selectedId || !groupId) return;
    try {
      await postGroup({ action: "add", groupId, deviceId: selectedId });
      applyGroupScope();
      renderDevices();
      showDetail(findDevice(selectedId), { openDrawer: false });
    } catch (err) {
      if (note) note.textContent = err.message;
    }
  });
  $("groupRemove")?.addEventListener("click", async () => {
    const note = $("groupNote");
    const group = currentGroup();
    if (!selectedId || !group) return;
    try {
      await postGroup({ action: "remove", groupId: group.id, deviceId: selectedId });
      applyGroupScope();
      renderDevices();
      showDetail(findDevice(selectedId), { openDrawer: false });
    } catch (err) {
      if (note) note.textContent = err.message;
    }
  });
  $("prevPage").addEventListener("click", () => {
    page -= 1;
    renderDevices();
  });
  $("nextPage").addEventListener("click", () => {
    page += 1;
    renderDevices();
  });

  document.addEventListener(
    "click",
    (e) => {
      const infoBtn = e.target.closest(".glow-info");
      if (infoBtn) {
        e.preventDefault();
        e.stopPropagation();
        openGlowInfo(infoBtn.getAttribute("data-glow-info"));
        return;
      }
      if (
        e.target.closest("#glowInfoClose") ||
        e.target.closest("#glowInfoBackdrop") ||
        e.target === $("glowInfoModal")
      ) {
        e.preventDefault();
        closeGlowInfo();
      }
    },
    true
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeGlowInfo();
  });
  $("glowInfoClose")?.addEventListener("click", closeGlowInfo);
  $("glowInfoBackdrop")?.addEventListener("click", closeGlowInfo);

  tbody.addEventListener("click", (e) => {
    if (e.target.closest(".glow-info")) return;
    const tr = e.target.closest("tr[data-id]");
    if (!tr) return;
    selectDevice(tr.getAttribute("data-id"));
  });
  tbody.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest(".glow-info")) return;
    const tr = e.target.closest("tr[data-id]");
    if (!tr) return;
    e.preventDefault();
    selectDevice(tr.getAttribute("data-id"));
  });

  $("refresh").addEventListener("click", () => {
    load();
    if (currentView === "agent") loadAgent();
    if (currentView === "costs") renderCosts();
  });
  async function fleetDoc() {
    const name = bizNameSaved || (summary && summary.businessName) || "Business";
    const calls = selectedReportCalls();
    const group = currentGroup();
    const pool = group
      ? devices.filter((d) => groupIds(group).has(String(d.id)))
      : devices;
    const rows = pool.filter((d) => {
      const call = String(d.call_label || d.call || "keep").toLowerCase();
      return calls.includes(call);
    });
    const scoped = summarizeDevices(rows);
    const callTitle =
      calls.length === REPORT_CALLS.length ? name : `${name} · ${calls.join(", ")}`;
    const brand = await reportBrand();
    return {
      title: callTitle,
      watermark: !!(summary && summary.reportWatermark),
      brandName: brand.name,
      brandLogo: brand.logo,
      sections: [{ name: callTitle, summary: scoped, devices: rows }],
    };
  }
  const printReport = $("printReport");
  const sendReport = $("sendReport");
  if (printReport) printReport.addEventListener("click", async () => GlowReport.openPrint(await fleetDoc()));
  if (sendReport) sendReport.addEventListener("click", async () => GlowReport.send(await fleetDoc()));
  $("printCostReport")?.addEventListener("click", async () => {
    if (!costState.cost || costState.tenant !== tenant()) await renderCosts();
    if (!costState.cost) return;
    const brand = await reportBrand();
    const name = bizNameSaved || (summary && summary.businessName) || "Business";
    GlowReport.openPrint(
      GlowCost.doc(costState.cost, {
        title: `${name} — Cost structure & budget`,
        businessName: name,
        watermark: !!(summary && summary.reportWatermark),
        brandName: brand.name,
        brandLogo: brand.logo,
        summary: summary || null,
      })
    );
  });
  $("reportCallPicks")?.addEventListener("change", () => paintReportScopeNote());
  $("bizRenameForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    saveBizNameFromSettings(bizNameInput?.value);
  });
  $("bizBadge")?.addEventListener("click", () => setView("settings", { push: true }));
  $("bizBadge")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setView("settings", { push: true });
    }
  });
  window.addEventListener("resize", () => {
    if (currentView === "fleet") renderDevices();
  });

  async function refreshAppReg() {
    const note = $("appRegNote");
    const btn = $("connectApp");
    const sync = $("syncApp");
    const logs = $("collectLogs");
    const create = $("createAppReg");
    const t = tenant();
    if (sync) sync.hidden = true;
    if (logs) logs.hidden = true;
    if (create) create.hidden = true;
    if (!note) return;
    if (!t) {
      note.textContent = "Open a business to connect Intune.";
      if (btn) btn.hidden = true;
      return;
    }
    try {
      const res = await fetch(`/api/partner/intune/status?businessId=${encodeURIComponent(t)}`, {
        credentials: "same-origin",
        headers: await freshHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        note.textContent = "Sign in to connect Intune.";
        if (btn) btn.hidden = true;
        return;
      }
      if (!res.ok) return;
      intuneLinkState = data;
      if (!data.configured) {
        note.textContent = data.canConnect
          ? "Sign in with Microsoft to create the app registration."
          : "Intune is not configured on this host.";
        if (btn) btn.hidden = true;
        if (create) create.hidden = !data.canConnect;
        paintDeployStats();
        return;
      }
      if (create) create.hidden = !data.canConnect;
      if (data.connected) {
        note.textContent = "Connected. Sync to pull devices.";
        if (btn) {
          btn.hidden = false;
          btn.disabled = true;
          btn.textContent = "Connected";
        }
        if (sync) sync.hidden = !data.canConnect;
        if (logs) logs.hidden = !data.canConnect;
        paintDeployStats();
        return;
      }
      note.textContent = data.canConnect
        ? "Connect Intune for this business."
        : "An owner or admin must connect Intune.";
      if (btn) {
        btn.hidden = !data.canConnect;
        btn.disabled = false;
        btn.textContent = "Connect";
      }
      paintDeployStats();
    } catch (err) {
      console.error(err);
    }
  }

  $("deploySubnav")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-deploy-tab]");
    if (!btn) return;
    setDeployTab(btn.getAttribute("data-deploy-tab"));
  });
  $("downloadKeyedInstaller")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const note = $("keyedInstallerStatus");
    btn.disabled = true;
    try {
      await downloadKeyedKit("device", note);
    } catch (err) {
      if (note) {
        note.hidden = false;
        note.textContent = String(err.message || err);
      }
    } finally {
      btn.disabled = false;
    }
  });
  $("downloadKeyedRmm")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const note = $("keyedRmmStatus");
    btn.disabled = true;
    try {
      await downloadKeyedKit("rmm", note);
    } catch (err) {
      if (note) {
        note.hidden = false;
        note.textContent = String(err.message || err);
      }
    } finally {
      btn.disabled = false;
    }
  });
  $("settingsKeyedInstaller")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const note = $("settingsKeyedStatus");
    btn.disabled = true;
    try {
      await downloadKeyedKit("device", note);
    } catch (err) {
      if (note) {
        note.hidden = false;
        note.textContent = String(err.message || err);
      }
    } finally {
      btn.disabled = false;
    }
  });
  $("onboardSearch")?.addEventListener("input", (e) => {
    onboardQuery = e.target.value || "";
    renderOnboarding();
  });
  $("onboardChannelFilter")?.addEventListener("change", (e) => {
    onboardChannel = e.target.value || "all";
    renderOnboarding();
  });
  $("onboardTbody")?.addEventListener("change", (e) => {
    const box = e.target.closest?.("[data-onboard-select]");
    if (!box) return;
    const id = box.getAttribute("data-onboard-select");
    if (box.checked) onboardSelected.add(id);
    else onboardSelected.delete(id);
    renderOnboarding();
  });
  $("onboardTbody")?.addEventListener("click", (e) => {
    const btn = e.target.closest?.("[data-onboard-one]");
    if (!btn) return;
    offboardDeviceIds([btn.getAttribute("data-onboard-one")]);
  });
  $("onboardSelectAll")?.addEventListener("change", (e) => {
    const rows = visibleOnboardDevices();
    rows.forEach((d) => {
      if (e.target.checked) onboardSelected.add(d.id);
      else onboardSelected.delete(d.id);
    });
    renderOnboarding();
  });
  $("onboardOffboardSelected")?.addEventListener("click", () => offboardDeviceIds([...onboardSelected]));
  $("offboardGoDevices")?.addEventListener("click", () => setDeployTab("onboarded"));
  $("offboardIntuneAll")?.addEventListener("click", () => pushIntuneUninstall("all", ""));
  $("offboardIntuneGroupBtn")?.addEventListener("click", () =>
    pushIntuneUninstall("group", ($("offboardIntuneGroup")?.value || "").trim())
  );
  document.querySelectorAll("[data-offboard-download]").forEach((btn) => {
    btn.addEventListener("click", () => downloadOffboard(btn.getAttribute("data-offboard-download")));
  });
  document.querySelectorAll(".ob-copy").forEach((btn) => {
    btn.addEventListener("click", () => copyTextFrom(btn.getAttribute("data-copy-target"), btn));
  });
  $("customerDocsTabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-doc-tab]");
    if (!btn) return;
    showCustomerDocTab(btn.getAttribute("data-doc-tab"));
  });
  document.querySelector(".rail-nav-group[data-rail-group='deployments']")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-deploy-tab]");
    if (!btn || !btn.classList.contains("rail-nav-child")) return;
    // Child click already handled by bindViewTabs; keep pane in sync if view is already open.
    if (currentView === "resources") setDeployTab(btn.getAttribute("data-deploy-tab"));
  });
  document.querySelector(".rail-nav-group[data-rail-group='devices']")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fleet-scope]");
    if (!btn || !btn.classList.contains("rail-nav-child")) return;
    if (currentView === "fleet") {
      setFleetScope(btn.getAttribute("data-fleet-scope") || "all");
      syncUrl("fleet", recordOpen ? selectedId : null, { push: false });
    }
  });

  async function connectMicrosoftApp() {
    const note = $("appRegNote");
    const btn = $("connectApp");
    const t = tenant();
    if (!t) {
      if (note) note.textContent = "Open a business, then connect the Microsoft app.";
      return;
    }
    if (btn) btn.disabled = true;
    try {
      const res = await fetch("/api/partner/intune/connect", {
        method: "POST",
        credentials: "same-origin",
        headers: await freshHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ businessId: t }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not start the Microsoft approval.");
      if (data.consentUrl) {
        window.location.href = data.consentUrl;
        return;
      }
      throw new Error("Microsoft did not return an approval link.");
    } catch (err) {
      if (note) note.textContent = err.message;
      if (btn) btn.disabled = false;
    }
  }

  async function startAppRegistration() {
    const note = $("appRegNote");
    const btn = $("createAppReg");
    const t = tenant();
    if (!t) return;
    if (note) note.textContent = "Opening Microsoft sign-in…";
    if (btn) btn.disabled = true;
    try {
      const res = await fetch("/api/partner/intune/setup-start", {
        method: "POST",
        credentials: "same-origin",
        headers: await freshHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ businessId: t }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not start Microsoft sign-in.");
      if (!data.authUrl) throw new Error("Microsoft sign-in URL missing.");
      window.location.href = data.authUrl;
    } catch (err) {
      if (note) note.textContent = err.message;
      if (btn) btn.disabled = false;
    }
  }

  $("createAppReg")?.addEventListener("click", () => startAppRegistration());
  $("connectApp")?.addEventListener("click", () => connectMicrosoftApp());

  $("collectLogs")?.addEventListener("click", async () => {
    const note = $("appRegNote");
    const btn = $("collectLogs");
    const t = tenant();
    if (!t) return;
    if (btn) btn.disabled = true;
    if (note) note.textContent = "Reading analytics…";
    try {
      const res = await fetch("/api/partner/intune/logs", {
        method: "POST",
        credentials: "same-origin",
        headers: await freshHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ businessId: t }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not read analytics.");
      const battery = data.battery || 0;
      const resource = data.resource || 0;
      lastIntuneLogs = { battery, resource, updated: data.updated || 0 };
      if (note) {
        note.textContent = battery || resource
          ? `Analytics updated · ${data.updated || 0} devices`
          : "No analytics data.";
      }
      await load();
      paintDeployStats();
    } catch (err) {
      if (note) note.textContent = err.message;
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  $("syncApp")?.addEventListener("click", async () => {
    const note = $("appRegNote");
    const sync = $("syncApp");
    const t = tenant();
    if (!t) return;
    if (sync) sync.disabled = true;
    if (note) note.textContent = "Reading devices…";
    try {
      const res = await fetch("/api/partner/intune/sync", {
        method: "POST",
        credentials: "same-origin",
        headers: await freshHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ businessId: t }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not read devices.");
      const n = data.received || 0;
      const noun = n === 1 ? "device" : "devices";
      lastIntuneSync = { received: n, truncated: !!data.truncated };
      if (note) {
        note.textContent = data.truncated ? `Synced ${n} ${noun} (cap reached).` : `Synced ${n} ${noun}.`;
      }
      await load();
      paintDeployStats();
    } catch (err) {
      if (note) note.textContent = err.message;
    } finally {
      if (sync) sync.disabled = false;
    }
  });

  const tzSelect = $("tzSelect");
  if (tzSelect) {
    const zones = [
      currentTz(),
      "America/New_York",
      "America/Chicago",
      "America/Denver",
      "America/Los_Angeles",
      "UTC",
      "Europe/London",
      "Europe/Berlin",
    ];
    const uniq = [...new Set(zones)];
    tzSelect.innerHTML = uniq.map((z) => `<option value="${esc(z)}">${esc(z)}</option>`).join("");
    tzSelect.value = currentTz();
    tzSelect.addEventListener("change", () => {
      localStorage.setItem(TZ_KEY, tzSelect.value);
      if (recordOpen) renderProperties(recordDevice || findDevice(selectedId), recordDevice);
      if (currentView === "agent") renderAgent();
      renderDevices();
      paintBizTime();
    });
  }

  function paintBizTime() {
    const el = $("sideBizTime");
    if (!el) return;
    try {
      el.textContent = new Intl.DateTimeFormat(undefined, {
        timeZone: currentTz(),
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date());
    } catch (_) {
      el.textContent = "—";
    }
  }
  paintBizTime();
  setInterval(paintBizTime, 30000);

  const params = new URLSearchParams(window.location.search);
  const tenantParam = params.get("tenant");
  if (tenantParam) tenantEl.value = tenantParam;
  const callParam = (params.get("call") || "").toLowerCase();
  activeGroup = params.get("group") || "";
  const scopeParam = (params.get("scope") || "").toLowerCase();
  if (FLEET_SCOPES.includes(scopeParam)) fleetScope = scopeParam;
  paintFleetScopeChrome();
  const viewParam = (params.get("view") || "").toLowerCase();
  if (params.get("deploy")) deployTab = normalizeDeployTab(params.get("deploy"));
  const deviceParam = params.get("device");
  // Deep links with ?call= open Reporting with that call checked (not Devices filters).
  if (REPORT_CALLS.includes(callParam)) {
    document.querySelectorAll('#reportCallPicks input[name="reportCall"]').forEach((box) => {
      box.checked = box.value === callParam;
    });
  }

  function setSignedInChrome(email) {
    const signIn = $("fleetSignIn");
    const settingsSignIn = $("settingsSignIn");
    const who = $("settingsWho");
    const people = $("managePeople");
    if (signIn) signIn.hidden = true;
    if (settingsSignIn) settingsSignIn.hidden = true;
    if (who) who.textContent = email ? `Signed in as ${email}` : "Signed in.";
    const sideName = $("sideUserName");
    if (sideName) sideName.textContent = email || "Signed in";
    if (people) people.hidden = false;
    if ($("manageAccount")) $("manageAccount").hidden = false;
    if ($("signOutBtn")) $("signOutBtn").hidden = false;
  }

  function setSignedOutChrome() {
    const signIn = $("fleetSignIn");
    const settingsSignIn = $("settingsSignIn");
    const who = $("settingsWho");
    const people = $("managePeople");
    const ub = $("userButton");
    if (signIn) signIn.hidden = false;
    if (settingsSignIn) settingsSignIn.hidden = false;
    if (who) who.textContent = "Not signed in.";
    const sideName = $("sideUserName");
    if (sideName) sideName.textContent = "Not signed in";
    paintHomeBrand("", "");
    const role = $("appRoleLabel");
    if (role) role.textContent = "—";
    if (people) people.hidden = true;
    if (ub) ub.hidden = true;
    if ($("manageAccount")) $("manageAccount").hidden = true;
    if ($("signOutBtn")) $("signOutBtn").hidden = true;
  }

  async function initFleetAuth() {
    setSignedOutChrome();
    if (!window.GlowClerkPartner) return false;
    try {
      const cfg = await GlowClerkPartner.fetchPublicConfig();
      if (!cfg.clerk?.enabled || !cfg.clerk.publishableKey) return false;
      const clerk = await GlowClerkPartner.createClerk(cfg.clerk.publishableKey);
      if (!clerk.session) {
        const next = encodeURIComponent(location.pathname + location.search);
        location.replace(`/partner/sign-in?next=${next}`);
        return false;
      }
      authToken = await GlowClerkPartner.sessionToken(clerk);
      const res = await fetch("/api/partner/me", {
        credentials: "same-origin",
        headers: apiHeaders(),
      });
      if (!res.ok) return false;
      const data = await res.json();
      const entitled = Boolean(data.operator || (data.access && data.access.ok));
      if (!entitled) {
        location.replace("/partner/");
        return false;
      }
      signedIn = true;
      const clerkEmail =
        clerk.user?.primaryEmailAddress?.emailAddress ||
        clerk.user?.emailAddresses?.[0]?.emailAddress ||
        "";
      const email =
        clerkEmail || data.partner?.email || data.partner?.name || "Signed in";
      setSignedInChrome(email);
      GlowClerkPartner.mountUserButton(clerk, $("userButton"));
      loadConsoleBrand();

      const roles = Array.isArray(data.roles) ? data.roles : [];
      const allowed = new Set(roles.map((r) => r.businessId).filter(Boolean));
      const roleEl = $("appRoleLabel");
      if (tenantParam === "demo" && (data.operator || allowed.has("demo"))) {
        const hit = roles.find((r) => r.businessId === "demo");
        tenantEl.value = "demo";
        setBizNameDisplay((hit && hit.businessName) || "Demo devices");
        if (roleEl) roleEl.textContent = (hit && hit.role) || "Demo";
      } else {
        let bizId = "";
        let bizName = "";
        let role = "";
        if (tenantParam && allowed.has(tenantParam)) {
          const hit = roles.find((r) => r.businessId === tenantParam);
          bizId = tenantParam;
          bizName = (hit && hit.businessName) || "";
          role = (hit && hit.role) || "";
        }
        if (roleEl) roleEl.textContent = role;
        if (bizId) {
          tenantEl.value = bizId;
          if (bizName) setBizNameDisplay(bizName);
        } else {
          tenantEl.value = "";
          setBizNameDisplay("");
        }
      }
      const openId = tenant();
      if (openId) {
        const people = $("custPeople");
        const back = document.querySelector(".qc-rail-back");
        const partnerHome = withConsole("/partner/");
        const partnerBase = consoleMode() === "demo" ? "/demo/?" : "/partner/?";
        if (people) people.href = `${partnerBase}view=people&tenant=${encodeURIComponent(openId)}`;
        if (back) back.setAttribute("href", partnerHome);
        const url = new URL(window.location.href);
        url.searchParams.set("from", "partner");
        url.searchParams.set("tenant", openId);
        if (!url.searchParams.get("view")) url.searchParams.set("view", "overview");
        if (consoleMode() === "demo") url.searchParams.set("console", "demo");
        history.replaceState(history.state, "", url.pathname + "?" + url.searchParams.toString());
      }
      return true;
    } catch (err) {
      console.warn("fleet auth", err);
      return false;
    }
  }

  function moveOverviewToOwnView() {
    const host = $("overviewHost");
    const ov = $("acctOverview");
    if (host && ov && ov.parentElement !== host) host.appendChild(ov);
    if (ov) ov.hidden = false;
  }

  moveOverviewToOwnView();
  setView("overview", { sync: false });

  initFleetAuth()
    .then(() => load())
    .then(() => {
      if (viewParam === "books") {
        window.location.replace("/app/books.html");
        return;
      }
      // Tabs bind before auth/load finishes. If the user already left Overview,
      // don't yank them back with the deep-link default.
      if (currentView !== "overview") return;

      // ?view=properties is an old link. It opens Agent and drops the device.
      if (viewParam === "properties" || viewParam === "agent") setView("agent", { sync: true });
      else if (viewParam === "assistant") setView("assistant", { sync: true });
      else if (viewParam === "docs") setView("docs", { sync: true });
      else if (deviceParam && (!viewParam || viewParam === "fleet")) openRecord(deviceParam, { push: false });
      else if (viewParam === "dashboard" || viewParam === "overview") setView("overview", { sync: true });
      else if (viewParam === "fleet") setView("fleet", { sync: true });
      else if (viewParam === "costs") setView("costs", { sync: true });
      else if (viewParam === "reporting" || (REPORT_CALLS.includes(callParam) && !viewParam))
        setView("reporting", { sync: true });
      else if (viewParam === "resources") setView("resources", { sync: true });
      else if (viewParam === "settings") setView("settings", { sync: true });
      else if (viewParam === "ingest") setView("resources", { sync: true });
      else setView("overview", { sync: true });
    });

  // ---- Quiet Command: scope pill + switcher (visual layer) ----
  const accountLogoUrls = new Map();
  let consoleBrandUrl = "";
  let consoleBrandFetch = null;

  function paintHomeBrand(src, name) {
    const word = $("homeWordmark");
    if (!word) return;
    const dot = $("homeBrandMark");
    const img = $("homeBrandLogo");
    const label = $("homeBrandName");
    const custom = String(name || "").trim();
    if (img) {
      if (src) {
        img.src = src;
        img.hidden = false;
      } else {
        img.hidden = true;
        img.removeAttribute("src");
      }
    }
    if (dot) dot.hidden = !!src;
    if (label) {
      label.hidden = false;
      label.textContent = custom || "GLOW Ops";
    }
    word.href = withConsole("/partner/");
    word.title = "Go Back";
    word.setAttribute("aria-label", "Go Back");
  }

  async function consoleBrandLogoUrl(hasGlobal) {
    if (!hasGlobal) {
      if (consoleBrandUrl.startsWith("blob:")) URL.revokeObjectURL(consoleBrandUrl);
      consoleBrandUrl = "";
      return "";
    }
    if (consoleBrandUrl) return consoleBrandUrl;
    if (!consoleBrandFetch) {
      consoleBrandFetch = (async () => {
        const headers = await freshHeaders();
        const res = await fetch("/api/partner/logo", { credentials: "same-origin", headers });
        if (!res.ok) return "";
        consoleBrandUrl = URL.createObjectURL(await res.blob());
        return consoleBrandUrl;
      })().finally(() => {
        consoleBrandFetch = null;
      });
    }
    return consoleBrandFetch;
  }

  async function paintHomeBrandFromIndex(index) {
    try {
      const src = await consoleBrandLogoUrl(!!(index && index.global));
      paintHomeBrand(src, index && index.brandName);
    } catch (_) {}
  }

  async function loadConsoleBrand() {
    if (!signedIn) {
      paintHomeBrand("", "");
      return;
    }
    try {
      const headers = await freshHeaders();
      const res = await fetch("/api/partner/logos", { credentials: "same-origin", headers });
      if (!res.ok) return;
      await paintHomeBrandFromIndex(await res.json());
    } catch (_) {}
  }

  async function accountLogoUrl(businessId) {
    if (!businessId) return "";
    if (accountLogoUrls.has(businessId)) return accountLogoUrls.get(businessId);
    const headers = await freshHeaders();
    const res = await fetch(`/api/partner/logo?businessId=${encodeURIComponent(businessId)}`, {
      credentials: "same-origin",
      headers,
    });
    if (!res.ok) {
      accountLogoUrls.set(businessId, "");
      return "";
    }
    const url = URL.createObjectURL(await res.blob());
    accountLogoUrls.set(businessId, url);
    return url;
  }

  async function attachAccountLogos(items) {
    let have = new Set();
    try {
      const headers = await freshHeaders();
      const res = await fetch("/api/partner/logos", { credentials: "same-origin", headers });
      if (res.ok) {
        const index = await res.json();
        have = new Set(index.businesses || []);
        paintHomeBrandFromIndex(index);
      }
    } catch (_) {}
    await Promise.all(
      items.map(async (it) => {
        if (it.scope === "account" && it.id && have.has(it.id)) it.logo = await accountLogoUrl(it.id);
      })
    );
    return items;
  }

  function qcSyncScope() {
    if (!window.GlowQC) return;
    const name = (bizNameLabel?.textContent || "").trim();
    GlowQC.setScope(
      name
        ? { scope: "account", name, kicker: "Customer level", logo: accountLogoUrls.get(tenant()) || "" }
        : { scope: "none", name: "No business open", kicker: "Customer level", logo: "" }
    );
  }

  let customerAssistant = null;

  function customerAssistantContext() {
    return {
      mode: "customer",
      businessName: bizNameSaved || (summary && summary.businessName) || "this business",
      summary: summary || {},
      devices: devices || [],
    };
  }

  function showCustomerDocTab(tab) {
    const key = String(tab || "intune");
    const tabs = document.querySelectorAll("#viewDocs [data-doc-tab]");
    let matched = false;
    tabs.forEach((btn) => {
      const on = btn.getAttribute("data-doc-tab") === key;
      if (on) matched = true;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.classList.toggle("is-active", on);
    });
    if (!matched) return;
    customerDocTab = key;
    document.querySelectorAll("#viewDocs [data-doc-pane]").forEach((pane) => {
      const on = pane.getAttribute("data-doc-pane") === key;
      pane.hidden = !on;
      pane.classList.toggle("is-active", on);
    });
  }

  function openCustomerAction(actions) {
    const list = Array.isArray(actions) ? actions : [actions || {}];
    let view = "";
    let doc = "";
    let href = "";
    let anchor = "";
    let deploy = "";
    list.forEach((a) => {
      if (a.view && !view) view = a.view;
      if (a.doc) doc = a.doc;
      if (a.deploy) deploy = a.deploy;
      if (a.href && !href) href = a.href;
      if (a.anchor && !anchor) anchor = a.anchor;
    });
    if (view) {
      const aliases = {
        accounts: "resources",
        mintkeys: "resources",
        deploy: "resources",
        analyze: "reporting",
        alerts: "reporting",
        billing: "settings",
        people: "settings",
        overview: "fleet",
        admin: "fleet",
        owner: "fleet",
        freeuse: "settings",
        ownerbill: "settings",
        ownerprice: "settings",
        coming: "coming",
      };
      let target = aliases[view] || view;
      if (target === "resources" && doc) target = "docs";
      if (!VIEWS.includes(target)) target = "resources";
      if (deploy) setDeployTab(deploy);
      setView(target, { push: true });
      if (target === "docs") {
        showCustomerDocTab(doc || customerDocTab || "intune");
        try {
          $("customerDocsTabs")?.scrollIntoView({ behavior: "smooth", block: "start" });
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
        window.location.href = href;
      } catch (_) {}
    }
  }

  function renderCustomerAssistant() {
    if (!customerAssistant && window.GlowAssistant && $("assistantLog")) {
      customerAssistant = window.GlowAssistant.createChat({
        badge: "GLOW Ops AI Assistant",
        welcomeTitle: "What would you like to know about this business?",
        welcomeText:
          "Ask how to read GLOW Score, repair risk, reports, alerts, deploy agents, or find documentation and screenshots.",
        getContext: customerAssistantContext,
        onAction: openCustomerAction,
        focusOnRender: true,
      });
    }
    if (customerAssistant) {
      customerAssistant.render();
      $("assistantInput")?.focus();
    }
  }

  if (window.GlowQC) {
    if (bizNameLabel) {
      new MutationObserver(qcSyncScope).observe(bizNameLabel, { childList: true, characterData: true, subtree: true });
    }
    qcSyncScope();
    GlowQC.init({
      load: async () => {
        const openId = tenant();
        const openName = (bizNameLabel?.textContent || "").trim();
        const demo = consoleMode() === "demo";
        const items = [
          {
            scope: "global",
            id: "",
            name: "Partner console",
            meta: demo ? "Demo environment" : "All accounts",
            current: !openId,
          },
        ];
        const seen = new Set();
        if (!signedIn) return items;
        let token = authToken;
        try {
          if (window.__glowClerk?.session) token = (await window.__glowClerk.session.getToken()) || token;
        } catch (_) {}
        const headers = { Accept: "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;
        if (demo) headers["X-Glow-Console"] = "demo";
        const res = await fetch("/api/partner/me", { credentials: "same-origin", headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const roles = Array.isArray(data.roles) ? data.roles : [];
        const stillLinked = !openId || roles.some((r) => r && r.businessId === openId);
        roles.forEach((r) => {
          if (!r.businessId || seen.has(r.businessId)) return;
          seen.add(r.businessId);
          items.push({
            scope: "account",
            id: r.businessId,
            name: r.businessName || "Business",
            meta: r.role ? `Customer level · ${r.role}` : "Customer level",
            current: r.businessId === openId,
          });
        });
        if (openId && openName && stillLinked && !seen.has(openId)) {
          items.push({
            scope: "account",
            id: openId,
            name: openName,
            meta: "Customer level · open",
            current: true,
          });
        }
        return attachAccountLogos(items);
      },
      onSelect: (it) => {
        if (it.scope === "global") {
          window.location.href = withConsole("/partner/");
          return;
        }
        if (it.id === tenant()) return;
        GlowQC.setScope({ scope: "account", name: it.name, kicker: "Opening customer level" });
        window.location.href = withConsole(
          `/app/?from=partner&tenant=${encodeURIComponent(it.id)}&view=fleet`
        );
      },
    });
  }
})();
