/* GLOW Ops branded report packet. Print saves a PDF. Send opens the mail client.
   Structure and polish follow the Cresculus report generator: branded cover,
   numbered sections, stat cards, clean data tables, callouts, and paged footers. */
(function () {
  var CALL_ORDER = ["keep", "repair", "redeploy", "refresh", "recycle", "ghost"];
  var CALL_BADGE = {
    keep: { label: "Keep", ink: "#1f6b3f", tint: "#e3f1e8", bar: "#3d9a62" },
    repair: { label: "Repair", ink: "#8a5a00", tint: "#fbf0d8", bar: "#e0a106" },
    redeploy: { label: "Redeploy", ink: "#44378c", tint: "#eeeaff", bar: "#5b8def" },
    refresh: { label: "Refresh", ink: "#0f6078", tint: "#e6f3f7", bar: "#8b6ccf" },
    recycle: { label: "Recycle", ink: "#6b5135", tint: "#f4ebe3", bar: "#d64545" },
    ghost: { label: "Ghost", ink: "#9c2f24", tint: "#fbe3df", bar: "#8b919a" },
  };
  var PART_ORDER = ["summary", "costs", "calls", "devices", "glowop", "next"];
  var AVOID_MIN_AGE_YEARS = 3;
  var AVOID_CALLS = ["keep", "repair"];

  // Same part prices and GLOW OP math as live/score.py and app.js.
  var PART_SPEND = {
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

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function num(v) {
    return v == null || v === "" ? "—" : String(v);
  }

  function isDesktop(deviceClass, deviceKg) {
    var kind = String(deviceClass || "").toLowerCase();
    if (kind === "desktop") return true;
    if (kind === "laptop" || kind === "tablet") return false;
    return (Number(deviceKg) || 0) >= 300;
  }

  function partFor(call, rationale, deviceClass) {
    var text = " " + String(rationale || "").toLowerCase();
    var words = [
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
    for (var i = 0; i < words.length; i += 1) {
      var part = words[i][0];
      var list = words[i][1];
      for (var j = 0; j < list.length; j += 1) {
        if (text.indexOf(list[j]) !== -1) return part;
      }
    }
    if (call === "repair") return isDesktop(deviceClass) ? "storage" : "battery";
    if (call === "redeploy") return "storage";
    return "";
  }

  function partSpend(call, rationale, deviceClass, deviceKg) {
    var part = partFor(call, rationale, deviceClass);
    if (!part) return [0, 0];
    var family = isDesktop(deviceClass, deviceKg) ? "desktop" : "laptop";
    return PART_SPEND[family][part] || [0, 0];
  }

  function glowOpSave(call, deviceKg, rationale, deviceClass) {
    var kg = Math.max(0, Number(deviceKg) || 0);
    var name = String(call || "keep").toLowerCase();
    if (!kg || name === "ghost") return { kg: 0, gallons: 0 };
    var desktop = isDesktop(deviceClass, kg);
    var baseline = desktop ? 320 : 300;
    var fullGal = desktop ? 80000 : 50000;
    if (name === "keep") return { kg: baseline, gallons: fullGal };
    if (name === "refresh" || name === "recycle") return { kg: 0, gallons: 0 };
    var spend = partSpend(name, rationale, deviceClass, kg);
    return {
      kg: Math.max(0, baseline - Math.min(baseline, spend[0])),
      gallons: Math.max(0, fullGal - Math.min(fullGal, spend[1])),
    };
  }

  function row(d) {
    var maker = [d.manufacturer, d.model].filter(Boolean).join(" ");
    var glow = d.glow_score != null ? d.glow_score : d.glow;
    var age = d.age_years != null && d.age_years !== "" ? Number(d.age_years) : null;
    return {
      name: d.device_name || d.name || "—",
      serial: d.serial_number || d.serial || "",
      model: maker || d.modelLine || "",
      deviceClass: d.device_class || d.deviceClass || "",
      call: String(d.call_label || d.call || "keep").toLowerCase(),
      glow: glow == null || glow === "" ? null : glow,
      age: age != null && !isNaN(age) ? age + "y" : d.age || "—",
      ageYears: age,
      sync: d.check_in_days != null ? d.check_in_days + "d" : d.sync || "—",
      battery: d.battery_health != null ? d.battery_health + "%" : d.battery || "—",
      kg: d.mfg_kg != null ? Number(d.mfg_kg) : d.kg != null ? Number(d.kg) : null,
      why: d.rationale || d.why || d.score_note || "",
    };
  }

  function statsOf(summary, rows, hasRows) {
    var s = summary || {};
    var byCall = {};
    CALL_ORDER.forEach(function (key) {
      byCall[key] = 0;
    });
    rows.forEach(function (d) {
      byCall[d.call] = (byCall[d.call] || 0) + 1;
    });
    var glowValues = rows
      .map(function (d) {
        return d.glow == null || d.glow === "" || isNaN(Number(d.glow)) ? null : Number(d.glow);
      })
      .filter(function (v) {
        return v != null;
      });
    var avgFromRows = glowValues.length
      ? Math.round(glowValues.reduce(function (sum, v) { return sum + v; }, 0) / glowValues.length)
      : null;
    var summaryGlow =
      s.avgGlowScore != null && s.avgGlowScore !== "" && !isNaN(Number(s.avgGlowScore))
        ? Math.round(Number(s.avgGlowScore))
        : null;
    var devices = hasRows ? rows.length : Number(s.deviceCount || 0);
    if (!Number.isFinite(devices)) devices = rows.length;

    var kg = 0;
    var opKg = 0;
    var water = 0;
    var avoid = 0;
    if (hasRows) {
      rows.forEach(function (d) {
        kg += Number(d.kg) || 0;
        var saved = glowOpSave(d.call, d.kg, d.why, d.deviceClass);
        opKg += saved.kg;
        water += saved.gallons;
        if (
          d.ageYears != null &&
          !isNaN(d.ageYears) &&
          d.ageYears >= AVOID_MIN_AGE_YEARS &&
          AVOID_CALLS.indexOf(d.call) !== -1
        ) {
          avoid += 1;
        }
      });
    } else {
      kg = Number(s.manufacturingKgOnBooks) || 0;
      opKg = Number(s.glowOpKg != null ? s.glowOpKg : s.glowNextKg) || 0;
      water = Number(s.glowOpGallons) || 0;
      avoid = Number(s.avoidablePurchasesIfExtended) || 0;
    }

    if (!hasRows && s.byCall && typeof s.byCall === "object") {
      CALL_ORDER.forEach(function (key) {
        byCall[key] = Number(s.byCall[key]) || 0;
      });
      if (!byCall.keep && Number(s.healthyCount) > 0) byCall.keep = Number(s.healthyCount);
    }
    var atRisk =
      (byCall.repair || 0) +
      (byCall.redeploy || 0) +
      (byCall.refresh || 0) +
      (byCall.recycle || 0) +
      (byCall.ghost || 0);

    return {
      devices: devices,
      glow: hasRows ? avgFromRows : summaryGlow,
      keep: byCall.keep || 0,
      repair: byCall.repair || 0,
      ghosts: byCall.ghost || 0,
      atRisk: atRisk,
      kg: Math.round(kg),
      opKg: Math.round(opKg),
      water: Math.round(water),
      avoid: avoid,
      byCall: byCall,
    };
  }

  function partsOf(doc) {
    var raw = Array.isArray(doc.parts) ? doc.parts : null;
    if (!raw || !raw.length) return PART_ORDER.slice();
    var picked = PART_ORDER.filter(function (p) {
      return raw.indexOf(p) !== -1;
    });
    return picked.length ? picked : PART_ORDER.slice();
  }

  function build(doc) {
    doc = doc || {};
    var sections = (Array.isArray(doc.sections) ? doc.sections : []).map(function (s) {
      s = s || {};
      var hasRows = Array.isArray(s.devices);
      var rows = hasRows ? s.devices.map(row) : [];
      var kpis = statsOf(s.summary || {}, rows, hasRows);
      return {
        name: s.name || (s.summary && s.summary.businessName) || "Business",
        kpis: kpis,
        devices: rows,
      };
    });

    var kpis = {
      devices: 0,
      glow: null,
      keep: 0,
      repair: 0,
      ghosts: 0,
      atRisk: 0,
      kg: 0,
      opKg: 0,
      water: 0,
      avoid: 0,
      byCall: {},
    };
    CALL_ORDER.forEach(function (key) {
      kpis.byCall[key] = 0;
    });
    var glowWeighted = 0;
    var glowWeight = 0;
    sections.forEach(function (sec) {
      var k = sec.kpis;
      kpis.devices += k.devices;
      kpis.keep += k.keep;
      kpis.repair += k.repair;
      kpis.ghosts += k.ghosts;
      kpis.atRisk += k.atRisk;
      kpis.kg += k.kg;
      kpis.opKg += k.opKg;
      kpis.water += k.water;
      kpis.avoid += k.avoid;
      CALL_ORDER.forEach(function (key) {
        kpis.byCall[key] += k.byCall[key] || 0;
      });
      if (k.glow != null && k.devices > 0) {
        glowWeighted += k.glow * k.devices;
        glowWeight += k.devices;
      }
    });
    if (glowWeight > 0) {
      kpis.glow = Math.round(glowWeighted / glowWeight);
    } else if (doc.kpis && doc.kpis.glow != null && doc.kpis.glow !== "") {
      kpis.glow = doc.kpis.glow;
    }
    if (!sections.length && doc.kpis) {
      kpis.devices = Number(doc.kpis.devices || 0);
      kpis.ghosts = Number(doc.kpis.ghosts || 0);
      kpis.repair = Number(doc.kpis.repair || 0);
      kpis.kg = Number(doc.kpis.kg || 0);
      kpis.water = Number(doc.kpis.water || 0);
    }

    var now = new Date();
    var dateLabel = now.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    var when = now.toLocaleString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });

    var brandName = String((doc.brand && doc.brand.name) || doc.brandName || "").trim() || "GLOW Ops";
    var brandLogo = String((doc.brand && doc.brand.logo) || doc.brandLogo || "").trim();

    return {
      title: doc.title || brandName + " report",
      watermark: !!doc.watermark,
      parts: partsOf(doc),
      brandName: brandName,
      brandLogo: brandLogo,
      cost: doc.cost || null,
      when: when,
      dateLabel: dateLabel,
      scopeLabel:
        sections.length > 1
          ? sections.length + " businesses"
          : sections.length === 1
            ? sections[0].name
            : "No devices in scope",
      kpis: kpis,
      sections: sections,
    };
  }

  function brandMark(built, suffix) {
    if (built && built.brandLogo) {
      return '<img class="brand-logo-img" src="' + esc(built.brandLogo) + '" alt="" />';
    }
    return eyeSvg(suffix || "brand");
  }

  function usd(value) {
    var n = Math.round(Number(value) || 0);
    return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US");
  }

  function costStructureHtml(built) {
    var c = built.cost;
    if (!c || !c.deviceCount) {
      return '<div class="card"><p class="muted">No devices are in scope yet, so there is no cost structure to estimate. Deploy an agent or sync Intune, then run this report again.</p></div>';
    }
    var cards = [
      { label: "Planned spend", value: usd(c.plannedSpend), sub: "Refresh + repair for the next cycle", cls: c.plannedSpend ? "warn" : "" },
      { label: "Avoided spend", value: usd(c.avoidedSpend), sub: "Keeping or repairing vs replacing now", cls: "ok" },
      { label: "Replace-all baseline", value: usd(c.replaceAllBaseline), sub: "Every device replaced now", cls: "" },
      { label: "Savings vs replace-all", value: usd(c.savingsVsReplaceAll), sub: "Planning estimate", cls: "accent" },
      { label: "Cost per device", value: usd(c.costPerDevice), sub: "Planned spend / devices", cls: "" },
    ];
    var stats =
      '<div class="stats impact-stats cost-stats">' +
      cards
        .map(function (st) {
          return (
            '<div class="stat ' + st.cls + '"><div class="v">' + esc(st.value) +
            '</div><div class="l">' + esc(st.label) +
            '</div><div class="s">' + esc(st.sub) + "</div></div>"
          );
        })
        .join("") +
      "</div>";

    var calls = (c.byCall || []).filter(function (row) { return Number(row.count) > 0 || Number(row.planned) > 0; });
    var callRows = calls
      .map(function (row) {
        var share = c.deviceCount ? Math.round((Number(row.count || 0) / Number(c.deviceCount)) * 100) : 0;
        return (
          "<tr><td>" + esc(row.label || row.call || "") +
          '</td><td class="num">' + esc(String(row.count || 0)) +
          '</td><td class="num">' + esc(share + "%") +
          '</td><td class="num">' + esc(usd(row.planned)) +
          '</td><td class="num">' + esc(usd(row.avoided)) + "</td></tr>"
        );
      })
      .join("");
    var callTable = calls.length
      ? '<div class="table-wrap"><table class="data"><thead><tr><th>Lifecycle call</th><th class="num">Devices</th><th class="num">Share</th><th class="num">Planned spend</th><th class="num">Avoided spend</th></tr></thead><tbody>' +
        callRows +
        '<tr class="total-row"><td>Total</td><td class="num">' + esc(String(c.deviceCount)) +
        '</td><td class="num">100%</td><td class="num">' + esc(usd(c.plannedSpend)) +
        '</td><td class="num">' + esc(usd(c.avoidedSpend)) + "</td></tr></tbody></table></div>"
      : "";

    var classes = c.byClass || [];
    var classTable = classes.length
      ? '<div class="table-wrap"><table class="data"><thead><tr><th>Device class</th><th class="num">Devices</th><th class="num">Replacement / unit</th><th class="num">Planned spend</th><th class="num">Avoided spend</th><th class="num">Replace-all</th></tr></thead><tbody>' +
        classes
          .map(function (row) {
            return (
              "<tr><td>" + esc(String(row.deviceClass || "laptop").replace(/^./, function (m) { return m.toUpperCase(); })) +
              '</td><td class="num">' + esc(String(row.count || 0)) +
              '</td><td class="num">' + esc(usd(row.replacementUnit)) +
              '</td><td class="num">' + esc(usd(row.planned)) +
              '</td><td class="num">' + esc(usd(row.avoided)) +
              '</td><td class="num">' + esc(usd(row.replaceAll)) + "</td></tr>"
            );
          })
          .join("") +
        "</tbody></table></div>"
      : "";

    var businesses = Array.isArray(c.businesses) ? c.businesses : [];
    var bizTable = businesses.length
      ? '<h3 class="sub-head">Cost by business</h3><div class="table-wrap"><table class="data"><thead><tr><th>Business</th><th class="num">Devices</th><th class="num">Planned spend</th><th class="num">Avoided spend</th><th class="num">Savings vs replace-all</th></tr></thead><tbody>' +
        businesses
          .map(function (row) {
            return (
              "<tr><td><strong>" + esc(row.businessName || row.businessId || "Business") +
              '</strong></td><td class="num">' + esc(String(row.deviceCount || 0)) +
              '</td><td class="num">' + esc(usd(row.plannedSpend)) +
              '</td><td class="num">' + esc(usd(row.avoidedSpend)) +
              '</td><td class="num">' + esc(usd(row.savingsVsReplaceAll)) + "</td></tr>"
            );
          })
          .join("") +
        "</tbody></table></div>"
      : "";

    var refresh = Array.isArray(c.topRefresh) ? c.topRefresh : [];
    var refreshTable = refresh.length
      ? '<h3 class="sub-head">Refresh budget — largest replacement items</h3><div class="table-wrap"><table class="data"><thead><tr><th>Device</th><th>Model</th><th>Class</th><th class="num">Age</th><th class="num">GLOW</th><th class="num">Est. replacement</th></tr></thead><tbody>' +
        refresh
          .map(function (row) {
            return (
              "<tr><td><strong>" + esc(row.deviceName || "Device") + "</strong></td><td>" +
              esc(row.model || "—") + "</td><td>" + esc(row.deviceClass || "laptop") +
              '</td><td class="num">' + esc(row.ageYears != null ? row.ageYears + "y" : "—") +
              '</td><td class="num">' + esc(row.glowScore != null ? row.glowScore : "—") +
              '</td><td class="num">' + esc(usd(row.replacementCost)) + "</td></tr>"
            );
          })
          .join("") +
        "</tbody></table></div>"
      : "";

    var a = c.assumptions || {};
    var rep = a.replacement || {};
    var parts = a.repairParts || {};
    var assumptionRows = [
      ["Laptop replacement", usd(rep.laptop)],
      ["Desktop replacement", usd(rep.desktop)],
      ["Tablet replacement", usd(rep.tablet)],
      ["Battery repair", usd(parts.battery)],
      ["Storage / SSD repair", usd(parts.storage)],
      ["Screen repair", usd(parts.screen)],
      ["Mainboard repair", usd(parts.motherboard)],
      ["Other repair", usd(parts.other)],
    ]
      .map(function (pair) {
        return '<tr><td>' + esc(pair[0]) + '</td><td class="num">' + esc(pair[1]) + "</td></tr>";
      })
      .join("");
    var assumptionsTable =
      '<div class="table-wrap"><table class="data"><thead><tr><th>Planning assumption</th><th class="num">Amount</th></tr></thead><tbody>' +
      assumptionRows +
      "</tbody></table></div>";

    return (
      stats +
      '<div class="card methodology"><p><strong>Method.</strong> ' + esc(c.note || "Planning estimates based on lifecycle calls and published assumptions, not vendor quotes.") + "</p></div>" +
      '<h3 class="sub-head">Cost by lifecycle call</h3>' + callTable +
      classTable +
      bizTable +
      refreshTable +
      '<h3 class="sub-head">Assumptions</h3>' +
      '<div class="cost-assumptions">' + assumptionsTable + "</div>" +
      '<div class="card callout"><p><strong>How to read this.</strong> Planned spend is the estimated cash outlay for Refresh (new device) and Repair / Redeploy (part) calls. Avoided spend is the replacement cost not paid now because a device is kept or repaired. Savings vs replace-all is the baseline of replacing every device minus planned spend. Amounts are planning estimates — confirm actual quotes with your vendor.</p></div>'
    );
  }

  function eyeSvg(suffix) {
    var orb = "glow-orb-" + suffix;
    var iris = "glow-iris-" + suffix;
    return (
      '<svg class="eye-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      "<defs>" +
      '<radialGradient id="' +
      orb +
      '" cx="38%" cy="32%" r="68%">' +
      '<stop offset="0" stop-color="#f7ffd8"/><stop offset=".28" stop-color="#d6ff6a"/>' +
      '<stop offset=".52" stop-color="#bff747"/><stop offset="1" stop-color="#7eb516"/>' +
      "</radialGradient>" +
      '<radialGradient id="' +
      iris +
      '" cx="40%" cy="36%" r="64%">' +
      '<stop offset="0" stop-color="#e8ff9a"/><stop offset=".5" stop-color="#9ad428"/>' +
      '<stop offset="1" stop-color="#4e7a0c"/>' +
      "</radialGradient>" +
      "</defs>" +
      '<circle cx="32" cy="32" r="31" fill="url(#' +
      orb +
      ')"/>' +
      '<circle cx="32" cy="32" r="16.2" fill="#fff"/>' +
      '<circle cx="32" cy="32" r="12.6" fill="url(#' +
      iris +
      ')"/>' +
      '<circle cx="32" cy="32" r="6.3" fill="#071820"/>' +
      '<circle cx="29.3" cy="29.1" r="2.05" fill="#fff"/>' +
      "</svg>"
    );
  }

  function callLabel(call) {
    var meta = CALL_BADGE[call];
    return meta ? meta.label : call ? call.charAt(0).toUpperCase() + call.slice(1) : "Keep";
  }

  function callBadge(call) {
    var key = CALL_BADGE[call] ? call : "keep";
    return '<span class="call-badge ' + key + '">' + esc(callLabel(key)) + "</span>";
  }

  function glowChip(score) {
    if (score == null || score === "") return '<span class="glow-chip">—</span>';
    var n = Number(score);
    var cls = isNaN(n) ? "" : n >= 60 ? "high" : n >= 40 ? "mid" : "low";
    return '<span class="glow-chip ' + cls + '">' + esc(String(score)) + "</span>";
  }

  function sectionTitle(n, title, extra) {
    return (
      '<div class="section-head"><span class="sec-num">' +
      n +
      "</span><h2>" +
      esc(title) +
      (extra ? ' <span class="count">' + esc(extra) + "</span>" : "") +
      "</h2></div>"
    );
  }

  function heroStats(kpis) {
    var stats = [
      { label: "Devices", value: kpis.devices, cls: "" },
      { label: "Avg GLOW Score", value: kpis.glow != null ? kpis.glow : "—", cls: "accent" },
      { label: "Keep", value: kpis.keep, cls: "ok" },
      { label: "Repair", value: kpis.repair, cls: kpis.repair ? "warn" : "" },
      { label: "Ghosts", value: kpis.ghosts, cls: kpis.ghosts ? "bad" : "" },
      {
        label: "GLOW OP",
        value: Number(kpis.opKg || 0).toLocaleString("en-US") + " kg",
        cls: "accent",
      },
    ];
    return (
      '<div class="stats">' +
      stats
        .map(function (st) {
          return (
            '<div class="stat ' +
            st.cls +
            '"><div class="v">' +
            esc(String(st.value)) +
            '</div><div class="l">' +
            esc(st.label) +
            "</div></div>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function lifecycleBars(kpis) {
    var total = kpis.devices || 0;
    var max = 1;
    CALL_ORDER.forEach(function (key) {
      if ((kpis.byCall[key] || 0) > max) max = kpis.byCall[key];
    });
    return (
      '<div class="hbars">' +
      CALL_ORDER.map(function (key) {
        var meta = CALL_BADGE[key];
        var n = kpis.byCall[key] || 0;
        var share = total ? Math.round((n / total) * 100) : 0;
        var width = n ? Math.max(4, Math.round((n / max) * 100)) : 0;
        return (
          '<div class="hbar-row">' +
          callBadge(key) +
          '<div class="hbar-track"><span class="hbar-fill" style="width:' +
          width +
          "%;background:" +
          meta.bar +
          '"></span></div>' +
          '<strong class="hbar-count">' +
          esc(String(n)) +
          "</strong>" +
          '<span class="hbar-pct">' +
          share +
          "%</span></div>"
        );
      }).join("") +
      "</div>"
    );
  }

  function callMixChips(kpis) {
    return (
      '<div class="call-mix">' +
      CALL_ORDER.map(function (key) {
        return (
          '<span class="mix-chip">' +
          callBadge(key) +
          "<strong>" +
          esc(String(kpis.byCall[key] || 0)) +
          "</strong></span>"
        );
      }).join("") +
      "</div>"
    );
  }

  function summaryNarrative(built) {
    var k = built.kpis;
    var scope =
      built.sections.length > 1
        ? "Across " + built.sections.length + " businesses"
        : built.sections.length
          ? "At " + built.sections[0].name
          : "In this report";
    if (!k.devices) {
      return (
        "<p><strong>" +
        esc(scope) +
        "</strong>, no devices are in scope for this report yet. Deploy the GLOW Ops agent or connect Microsoft Intune, then run the report again.</p>"
      );
    }
    var glowSentence = k.glow != null ? " Average GLOW Score is " + k.glow + " out of 100." : "";
    var riskSentence =
      k.atRisk > 0
        ? " " +
          k.atRisk +
          " device" +
          (k.atRisk === 1 ? "" : "s") +
          " need attention (" +
          Math.round((k.atRisk / k.devices) * 100) +
          "% of the fleet)."
        : " No devices need repair, refresh, recycle, redeploy, or ghost recovery right now.";
    return (
      "<p><strong>" +
      esc(scope) +
      "</strong>, " +
      esc(
        k.devices +
          " enrolled device" +
          (k.devices === 1 ? " was" : "s were") +
          " scored." +
          glowSentence +
          riskSentence
      ) +
      "</p>"
    );
  }

  function deviceTable(sec) {
    if (!sec.devices.length) {
      return '<div class="table-wrap empty-wrap"><p class="empty">No devices in this scope.</p></div>';
    }
    var body = sec.devices
      .map(function (d) {
        var meta = [d.serial, d.model].filter(Boolean).join(" · ");
        return (
          '<tr><td class="device"><strong>' +
          esc(d.name) +
          "</strong>" +
          (meta ? '<span class="meta-line">' + esc(meta) + "</span>" : "") +
          "</td><td>" +
          callBadge(d.call) +
          '</td><td class="num">' +
          glowChip(d.glow) +
          '</td><td class="num">' +
          esc(d.age) +
          '</td><td class="num">' +
          esc(d.sync) +
          '</td><td class="num">' +
          esc(d.battery) +
          '</td><td class="num">' +
          (d.kg != null ? esc(String(d.kg)) : "—") +
          '</td><td class="why">' +
          esc(d.why || "—") +
          "</td></tr>"
        );
      })
      .join("");
    return (
      '<div class="table-wrap"><table class="data device-table">' +
      "<thead><tr><th>Device</th><th>Call</th><th class=\"num\">GLOW</th><th class=\"num\">Age</th>" +
      '<th class="num">Sync</th><th class="num">Battery</th><th class="num">Mfg kg</th><th>Why</th></tr></thead>' +
      "<tbody>" +
      body +
      "</tbody></table></div>"
    );
  }

  function callsByBusinessTable(built) {
    var body = built.sections
      .map(function (sec) {
        return (
          "<tr><td><strong>" +
          esc(sec.name) +
          '</strong></td><td class="num">' +
          esc(String(sec.kpis.devices)) +
          "</td>" +
          CALL_ORDER.map(function (key) {
            return '<td class="num">' + esc(String(sec.kpis.byCall[key] || 0)) + "</td>";
          }).join("") +
          "</tr>"
        );
      })
      .join("");
    var totalRow =
      '<tr class="total-row"><td>Total</td><td class="num">' +
      esc(String(built.kpis.devices)) +
      "</td>" +
      CALL_ORDER.map(function (key) {
        return '<td class="num">' + esc(String(built.kpis.byCall[key] || 0)) + "</td>";
      }).join("") +
      "</tr>";
    return (
      '<div class="table-wrap"><table class="data">' +
      '<thead><tr><th>Business</th><th class="num">Devices</th>' +
      CALL_ORDER.map(function (key) {
        return '<th class="num">' + esc(CALL_BADGE[key].label) + "</th>";
      }).join("") +
      "</tr></thead><tbody>" +
      body +
      totalRow +
      "</tbody></table></div>"
    );
  }

  function impactByBusinessTable(built) {
    var body = built.sections
      .map(function (sec) {
        var k = sec.kpis;
        return (
          "<tr><td><strong>" +
          esc(sec.name) +
          '</strong></td><td class="num">' +
          esc(k.kg.toLocaleString("en-US")) +
          '</td><td class="num">' +
          esc(k.opKg.toLocaleString("en-US")) +
          '</td><td class="num">' +
          esc(k.water.toLocaleString("en-US")) +
          '</td><td class="num">' +
          esc(String(k.avoid)) +
          "</td></tr>"
        );
      })
      .join("");
    var k = built.kpis;
    var totalRow =
      '<tr class="total-row"><td>Total</td><td class="num">' +
      esc(k.kg.toLocaleString("en-US")) +
      '</td><td class="num">' +
      esc(k.opKg.toLocaleString("en-US")) +
      '</td><td class="num">' +
      esc(k.water.toLocaleString("en-US")) +
      '</td><td class="num">' +
      esc(String(k.avoid)) +
      "</td></tr>";
    return (
      '<div class="table-wrap"><table class="data">' +
      '<thead><tr><th>Business</th><th class="num">Mfg CO₂ kg</th><th class="num">GLOW OP kg</th>' +
      '<th class="num">Water gal</th><th class="num">Avoided purchases</th></tr></thead><tbody>' +
      body +
      totalRow +
      "</tbody></table></div>"
    );
  }

  function impactCards(kpis) {
    var cards = [
      {
        label: "CO₂ on books",
        value: kpis.kg.toLocaleString("en-US") + " kg",
        sub: "Already spent to make this fleet",
        cls: "",
      },
      {
        label: "GLOW OP™",
        value: kpis.opKg.toLocaleString("en-US") + " kg",
        sub: "CO₂e avoided by the calls",
        cls: "accent",
      },
      {
        label: "Water saved",
        value: kpis.water.toLocaleString("en-US") + " gal",
        sub: "Avoided by the decisions",
        cls: "accent",
      },
      {
        label: "Avoided purchases",
        value: kpis.avoid.toLocaleString("en-US"),
        sub: "3+ years old, still Keep or Repair",
        cls: kpis.avoid ? "ok" : "",
      },
    ];
    return (
      '<div class="stats impact-stats">' +
      cards
        .map(function (st) {
          return (
            '<div class="stat ' +
            st.cls +
            '"><div class="v">' +
            esc(st.value) +
            '</div><div class="l">' +
            esc(st.label) +
            '</div><div class="s">' +
            esc(st.sub) +
            "</div></div>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function nextActions(built) {
    var k = built.kpis;
    var out = [];
    if (!k.devices) {
      out.push("Deploy the GLOW Ops agent or connect Microsoft Intune to start scoring devices for this business.");
      return out;
    }
    if (k.repair > 0) {
      out.push(
        k.repair +
          " repair call" +
          (k.repair === 1 ? "" : "s") +
          ": fix the worn part instead of replacing the chassis."
      );
    }
    var replace = (k.byCall.refresh || 0) + (k.byCall.recycle || 0);
    if (replace > 0) {
      out.push(
        replace +
          " refresh or recycle call" +
          (replace === 1 ? "" : "s") +
          ": plan replacements and retire the devices that should not stay in service."
      );
    }
    if ((k.byCall.redeploy || 0) > 0) {
      out.push(
        k.byCall.redeploy +
          " redeploy call" +
          (k.byCall.redeploy === 1 ? "" : "s") +
          ": return the device to service or to the spare pool."
      );
    }
    if (k.ghosts > 0) {
      out.push(
        k.ghosts +
          " ghost device" +
          (k.ghosts === 1 ? "" : "s") +
          ": recover, reassign, or write off. A missing device avoids nothing until it is found."
      );
    }
    if (k.keep > 0) {
      out.push(
        k.keep +
          " keep call" +
          (k.keep === 1 ? "" : "s") +
          ": leave in service. Keeping a laptop avoids 300 kg CO₂e and 50,000 gallons; keeping a desktop with a monitor avoids 320 kg and 80,000 gallons."
      );
    }
    if (k.avoid > 0) {
      out.push(
        k.avoid +
          " avoided purchase" +
          (k.avoid === 1 ? "" : "s") +
          ": devices 3+ years old that are still on Keep or Repair."
      );
    }
    return out;
  }

  function reportCss() {
    return `
    :root {
      --bg: #eef2e8;
      --surface: #ffffff;
      --surface-2: #f6f8f2;
      --ink: #0d130b;
      --ink-2: #39422f;
      --muted: #5a6650;
      --line: #c9d2c0;
      --line-soft: #e2e8dc;
      --accent: #bff747;
      --accent-deep: #4c7a06;
      --accent-soft: #f4f8c8;
      --ok: #2e7d4f;
      --ok-bg: #e3f1e8;
      --warn: #c98404;
      --warn-bg: #fbf0d8;
      --red: #c03a2c;
      --red-bg: #fbe3df;
      --mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      --ui: "Archivo", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      --shadow: 0 1px 2px rgba(13, 19, 11, 0.04), 0 8px 24px rgba(13, 19, 11, 0.05);
    }
    @page {
      size: A4;
      margin: 13mm 12mm 16mm;
      @bottom-left {
        content: "GLOW Ops · Confidential";
        font-family: Archivo, system-ui, sans-serif;
        font-size: 7.5pt;
        color: #6b7565;
      }
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: Archivo, system-ui, sans-serif;
        font-size: 7.5pt;
        color: #6b7565;
      }
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: var(--ui);
      font-size: 14.5px;
      line-height: 1.55;
      background: var(--bg);
      color: var(--ink);
      position: relative;
    }
    a { color: var(--accent-deep); }
    .eye-mark { width: 26px; height: 26px; flex: none; display: block; }
    .top {
      position: sticky;
      top: 0;
      z-index: 40;
      background: rgba(255, 255, 255, 0.93);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border-bottom: 1px solid var(--line-soft);
      box-shadow: 0 1px 0 rgba(76, 122, 6, 0.12);
    }
    .top-inner {
      max-width: 1040px;
      margin: 0 auto;
      padding: 0.6rem 1.25rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.6rem 1rem;
    }
    .brand-lockup {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      text-decoration: none;
      color: var(--ink);
      flex: none;
    }
    .brand-lockup .eye-mark { width: 30px; height: 30px; filter: drop-shadow(0 0 6px rgba(191, 247, 71, 0.45)); }
    .brand-logo-img { height: 30px; width: auto; max-width: 170px; object-fit: contain; display: block; }
    .hero-brand .brand-logo-img { height: 20px; max-width: 140px; }
    .foot-brand .brand-logo-img { height: 18px; max-width: 120px; }
    .brand-word { font: 800 1.05rem/1 var(--ui); letter-spacing: -0.03em; }
    .brand-sep { color: var(--line); }
    .brand-sub {
      font: 600 0.7rem/1 var(--ui);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .nav { display: flex; flex-wrap: wrap; gap: 0.25rem 0.35rem; font-size: 0.76rem; }
    .nav a {
      color: var(--muted);
      text-decoration: none;
      padding: 0.32rem 0.55rem;
      border-radius: 0.5rem;
      border: 1px solid transparent;
      transition: color 0.15s, background 0.15s, border-color 0.15s;
    }
    .nav a:hover {
      color: var(--accent-deep);
      background: var(--accent-soft);
      border-color: rgba(76, 122, 6, 0.2);
    }
    .top-actions { margin-left: auto; display: flex; gap: 0.45rem; align-items: center; }
    .top-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 34px;
      padding: 0 0.85rem;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: #fff;
      color: var(--ink);
      font: 600 0.78rem/1 var(--ui);
      cursor: pointer;
    }
    .top-btn:hover { background: var(--surface-2); }
    .top-btn.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--ink);
    }
    .top-btn.primary:hover { filter: brightness(0.96); }
    .doc { max-width: 1040px; margin: 0 auto; padding: 1.25rem 1.25rem 2.5rem; }
    .hero {
      position: relative;
      background: linear-gradient(145deg, rgba(191, 247, 71, 0.24) 0%, rgba(255, 255, 255, 0.97) 44%, rgba(237, 241, 232, 0.72) 100%);
      border: 1px solid #dfe6d5;
      border-radius: 16px;
      padding: 1.45rem 1.5rem 1.35rem;
      margin-bottom: 1.5rem;
      box-shadow: 0 0 0 1px rgba(76, 122, 6, 0.08), var(--shadow);
      overflow: hidden;
    }
    .hero::before {
      content: "";
      position: absolute;
      inset: 0;
      background: radial-gradient(ellipse 70% 55% at 100% 0%, rgba(191, 247, 71, 0.28), transparent 60%);
      pointer-events: none;
    }
    .hero > * { position: relative; z-index: 1; }
    .hero-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 0.95rem; }
    .hero-brand { display: inline-flex; align-items: center; gap: 8px; font: 650 0.74rem/1 var(--ui); letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-2); }
    .hero-chip {
      display: inline-flex;
      align-items: center;
      padding: 0.25rem 0.6rem;
      border: 1px solid rgba(13, 19, 11, 0.12);
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.85);
      font: 600 0.64rem/1.2 var(--ui);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .hero-chip.trial { background: var(--warn-bg); border-color: rgba(201, 132, 4, 0.35); color: #8a5a00; }
    .hero h1 {
      margin: 0 0 0.35rem;
      font: 800 clamp(1.5rem, 3vw, 2rem)/1.15 var(--ui);
      letter-spacing: -0.035em;
      color: var(--ink);
    }
    .hero .sub { margin: 0 0 1rem; color: var(--muted); font-size: 0.95rem; max-width: 60ch; }
    .meta-row { display: flex; flex-wrap: wrap; gap: 0.55rem 1.4rem; font-size: 0.82rem; color: var(--muted); }
    .meta-row strong { color: var(--ink); font-weight: 600; margin-right: 0.3rem; }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
      gap: 10px;
      margin-top: 1.2rem;
    }
    .stat {
      background: #fff;
      border: 1px solid #e0e6d8;
      border-radius: 12px;
      padding: 0.8rem 0.7rem 0.72rem;
      text-align: center;
      box-shadow: 0 1px 2px rgba(13, 19, 11, 0.04);
      break-inside: avoid;
    }
    .stat .v {
      font: 750 1.5rem/1.1 var(--ui);
      letter-spacing: -0.03em;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }
    .stat .l {
      margin-top: 0.3rem;
      font: 650 0.63rem/1.25 var(--ui);
      letter-spacing: 0.07em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .stat .s { margin-top: 0.25rem; font-size: 0.68rem; line-height: 1.3; color: var(--muted); }
    .stat.accent { background: linear-gradient(160deg, #f5fae6 0%, #fff 72%); border-color: #d8e6a8; }
    .stat.accent .v { color: var(--accent-deep); }
    .stat.ok .v { color: var(--ok); }
    .stat.warn .v { color: var(--warn); }
    .stat.bad .v { color: var(--red); }
    .section { margin-bottom: 1.55rem; }
    .section-head {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      margin: 0 0 0.7rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px solid var(--line-soft);
      break-after: avoid;
    }
    .sec-num {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 1.45rem;
      height: 1.45rem;
      flex: none;
      border-radius: 7px;
      background: var(--accent);
      color: var(--ink);
      font: 700 0.72rem/1 var(--mono);
      box-shadow: inset 0 0 0 1px rgba(13, 19, 11, 0.12);
    }
    .section h2 {
      margin: 0;
      font: 750 1.05rem/1.25 var(--ui);
      letter-spacing: -0.02em;
      color: var(--ink);
    }
    .section h2 .count { color: var(--muted); font-weight: 550; font-size: 0.8rem; margin-left: 0.2rem; }
    .section-sub { margin: -0.15rem 0 0.6rem; color: var(--muted); font-size: 0.8rem; }
    .sub-head { margin: 0.95rem 0 0.5rem; font: 700 0.82rem/1.2 var(--ui); color: var(--ink-2); break-after: avoid; }
    .card {
      background: #fff;
      border: 1px solid #e0e6d8;
      border-radius: 14px;
      padding: 1rem 1.15rem;
      margin-bottom: 0.85rem;
      box-shadow: var(--shadow);
      break-inside: avoid;
    }
    .card p { margin: 0 0 0.6rem; color: var(--ink-2); }
    .card p:last-child { margin-bottom: 0; }
    .muted { color: var(--muted); font-size: 0.84rem; }
    .call-mix { display: flex; flex-wrap: wrap; gap: 0.45rem 0.6rem; margin: 0.75rem 0; }
    .mix-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 8px 2px 3px;
      border: 1px solid var(--line-soft);
      border-radius: 999px;
      background: var(--surface-2);
    }
    .mix-chip strong { font: 700 0.74rem/1.2 var(--mono); color: var(--ink); }
    .call-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 2px 8px;
      border-radius: 999px;
      font: 650 0.72rem/1.45 var(--ui);
      white-space: nowrap;
    }
    .call-badge::before {
      content: "";
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
      flex: none;
    }
    .call-badge.keep { color: #1f6b3f; background: #e3f1e8; }
    .call-badge.repair { color: #8a5a00; background: #fbf0d8; }
    .call-badge.redeploy { color: #44378c; background: #eeeaff; }
    .call-badge.refresh { color: #0f6078; background: #e6f3f7; }
    .call-badge.recycle { color: #6b5135; background: #f4ebe3; }
    .call-badge.ghost { color: #9c2f24; background: #fbe3df; }
    .hbars { display: grid; gap: 9px; }
    .hbar-row {
      display: grid;
      grid-template-columns: 6rem minmax(0, 1fr) 2.2rem 2.6rem;
      align-items: center;
      gap: 10px;
    }
    .hbar-track { height: 9px; border-radius: 999px; background: #eef1ea; overflow: hidden; }
    .hbar-fill { display: block; height: 100%; border-radius: 999px; }
    .hbar-count { font: 700 0.84rem/1 var(--mono); text-align: right; color: var(--ink); font-variant-numeric: tabular-nums; }
    .hbar-pct { font-size: 0.72rem; color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
    .lifecycle-note { margin-top: 0.8rem !important; }
    .table-wrap {
      border: 1px solid #e0e6d8;
      border-radius: 12px;
      overflow-x: auto;
      background: #fff;
      margin-bottom: 0.85rem;
      box-shadow: 0 1px 2px rgba(13, 19, 11, 0.03);
    }
    table.data { width: 100%; border-collapse: collapse; font-size: 0.77rem; }
    table.data th, table.data td {
      padding: 0.52rem 0.55rem;
      text-align: left;
      border-bottom: 1px solid #edf0e8;
      vertical-align: top;
    }
    table.data th {
      background: var(--surface-2);
      color: var(--muted);
      font: 650 0.63rem/1.2 var(--ui);
      letter-spacing: 0.06em;
      text-transform: uppercase;
      white-space: nowrap;
    }
    table.data tbody tr:last-child td { border-bottom: 0; }
    table.data tbody tr:hover td { background: rgba(191, 247, 71, 0.08); }
    table.data tr.total-row td {
      font-weight: 700;
      color: var(--ink);
      background: var(--surface-2);
      border-top: 1px solid #dde4d6;
      border-bottom: 0;
    }
    td.num, th.num { text-align: right !important; font-variant-numeric: tabular-nums; white-space: nowrap; }
    td.device strong { display: block; color: var(--ink); font-weight: 650; font-size: 0.79rem; }
    td.device .meta-line { display: block; color: var(--muted); font-size: 0.67rem; margin-top: 1px; }
    .glow-chip {
      display: inline-flex;
      min-width: 2rem;
      justify-content: center;
      padding: 1px 5px;
      border-radius: 6px;
      font: 700 0.72rem/1.5 var(--mono);
      background: var(--surface-2);
      color: var(--ink-2);
    }
    .glow-chip.high { background: var(--ok-bg); color: #1f6b3f; }
    .glow-chip.mid { background: var(--warn-bg); color: #8a5a00; }
    .glow-chip.low { background: var(--red-bg); color: #9c2f24; }
    .why { color: var(--muted); font-size: 0.72rem; line-height: 1.4; min-width: 8rem; }
    .biz-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 4px 12px;
      margin: 0.9rem 0 0.45rem;
      break-after: avoid;
    }
    .biz-head:first-of-type { margin-top: 0.2rem; }
    .biz-head h3 { margin: 0; font: 700 0.92rem/1.25 var(--ui); letter-spacing: -0.01em; color: var(--ink); }
    .biz-meta { font-size: 0.72rem; color: var(--muted); }
    .empty-wrap { border-style: dashed; box-shadow: none; background: var(--surface-2); }
    .empty { margin: 0; padding: 1rem; color: var(--muted); font-size: 0.84rem; text-align: center; }
    .impact-stats { margin-top: 0; margin-bottom: 0.85rem; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
    .impact-stats .stat { padding: 0.95rem 0.85rem; }
    .methodology { background: linear-gradient(140deg, #f7fbe9 0%, #fff 60%); border-color: #dbe7b6; }
    .methodology p { font-size: 0.8rem; color: var(--muted); }
    .methodology strong { color: var(--ink-2); }
    .callout { background: linear-gradient(140deg, #f7fbe9 0%, #fff 55%); border-color: #dbe7b6; }
    ul.actions { margin: 0 0 0.7rem; padding: 0; list-style: none; display: grid; gap: 0.5rem; }
    ul.actions li { position: relative; padding-left: 1.05rem; color: var(--ink-2); font-size: 0.86rem; line-height: 1.45; }
    ul.actions li::before {
      content: "";
      position: absolute;
      left: 0.15rem;
      top: 0.48em;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--accent-deep);
    }
    .doc-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 14px;
      margin-top: 1.5rem;
      padding-top: 0.9rem;
      border-top: 1px solid var(--line-soft);
      color: var(--muted);
      font-size: 0.74rem;
    }
    .foot-brand { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: var(--ink-2); }
    .foot-brand .eye-mark { width: 18px; height: 18px; }
    .trial-note {
      margin: 1rem 0 0 !important;
      padding: 0.55rem 0.75rem;
      border: 1px solid rgba(201, 132, 4, 0.35);
      border-radius: 10px;
      background: var(--warn-bg);
      color: #8a5a00 !important;
      font-size: 0.8rem;
      font-weight: 600;
    }
    .wm {
      pointer-events: none;
      position: fixed;
      inset: 12% 6%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transform: rotate(-28deg);
      opacity: 0.1;
      z-index: 0;
    }
    .wm span {
      font: 900 clamp(28px, 7vw, 64px)/1 var(--ui);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      white-space: nowrap;
      color: var(--ink);
    }
    .wm span + span { font-size: clamp(16px, 3vw, 28px); letter-spacing: 0.16em; }
    body > *:not(.wm):not(.top) { position: relative; z-index: 1; }
    @media (max-width: 720px) {
      .doc { padding: 0.9rem 0.75rem 2rem; }
      .hero { padding: 1.1rem 1rem; }
      .nav { display: none; }
      .top-actions { margin-left: 0; width: 100%; }
      .top-actions .top-btn { flex: 1 1 auto; }
      .stats { grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); }
    }
    @media print {
      * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      html, body { background: #fff !important; }
      body { font-size: 9.6pt; }
      .top, .top-actions { display: none !important; }
      .doc { max-width: none; padding: 0; }
      a { color: inherit; text-decoration: none; }
      .hero { margin-bottom: 11px; padding: 12px 14px 11px; box-shadow: none; border-radius: 10px; break-inside: avoid; }
      .hero-top { margin-bottom: 7px; }
      .hero h1 { font-size: 21pt; margin-bottom: 2px; }
      .hero .sub { margin-bottom: 8px; font-size: 9pt; }
      .meta-row { font-size: 8pt; gap: 4px 14px; }
      .stats { gap: 6px; margin-top: 9px; grid-template-columns: repeat(6, minmax(0, 1fr)); }
      .impact-stats { grid-template-columns: repeat(4, minmax(0, 1fr)); }
      .stat { padding: 6px 4px 5px; border-radius: 8px; box-shadow: none; }
      .stat .v { font-size: 13pt; }
      .stat .l { font-size: 5.9pt; margin-top: 2px; }
      .stat .s { font-size: 6.1pt; }
      .section { margin-bottom: 11px; }
      .section-head { margin-bottom: 5px; padding-bottom: 4px; }
      .sec-num { width: 16px; height: 16px; font-size: 7pt; border-radius: 4px; }
      .section h2 { font-size: 11.5pt; }
      .section h2 .count, .section-sub, .biz-meta { font-size: 7.5pt; }
      .sub-head { font-size: 8.5pt; margin: 7px 0 4px; }
      .card { padding: 8px 10px; margin-bottom: 7px; border-radius: 8px; box-shadow: none; }
      .card p { margin-bottom: 4px; }
      .muted { font-size: 7.6pt; }
      .hbars { gap: 5px; }
      .hbar-row { grid-template-columns: 4.6rem minmax(0, 1fr) 1.8rem 2.1rem; gap: 6px; }
      .hbar-track { height: 6px; }
      .hbar-count { font-size: 7.8pt; }
      .hbar-pct { font-size: 6.9pt; }
      .call-badge { font-size: 6.9pt; padding: 1px 6px; }
      .mix-chip strong { font-size: 7pt; }
      .table-wrap { border-radius: 7px; margin-bottom: 7px; box-shadow: none; overflow: visible; }
      table.data { font-size: 7.1pt; }
      table.data thead { display: table-header-group; }
      table.data th, table.data td { padding: 3px 4px; }
      table.data th { font-size: 5.8pt; }
      table.data tr { break-inside: avoid; }
      td.device strong { font-size: 7.3pt; }
      td.device .meta-line { font-size: 6.2pt; }
      .glow-chip { font-size: 6.8pt; min-width: 1.5rem; padding: 0 3px; }
      .why { font-size: 6.6pt; min-width: 0; }
      .biz-head { margin: 6px 0 3px; }
      .biz-head h3 { font-size: 8.6pt; }
      ul.actions { gap: 3px; margin-bottom: 4px; }
      ul.actions li { font-size: 7.8pt; padding-left: 0.9rem; }
      .doc-foot { margin-top: 8px; padding-top: 5px; font-size: 6.8pt; }
      .wm { opacity: 0.12; }
    }`;
  }

  function html(built) {
    var k = built.kpis;
    var bn = built.brandName || "GLOW Ops";
    var isMulti = built.sections.length > 1;
    var scopeText = isMulti
      ? "Portfolio lifecycle report across " + built.sections.length + " businesses"
      : built.sections.length
        ? "Device lifecycle assessment — keep, repair, recycle."
        : "GLOW Ops fleet report";
    var wm = built.watermark
      ? '<div class="wm" aria-hidden="true"><span>GLOW OPS TRIAL</span><span>Not a paid report</span></div>'
      : "";

    var nav = [];
    var blocks = [];
    var secNo = 0;

    if (built.parts.indexOf("summary") !== -1) {
      secNo += 1;
      nav.push('<a href="#part-summary">Summary</a>');
      blocks.push(
        '<section class="section" id="part-summary">' +
          sectionTitle(secNo, "Executive Summary") +
          '<div class="card summary-card">' +
          summaryNarrative(built) +
          callMixChips(k) +
          '<p class="muted">GLOW Score (0–100) uses facts each device reported: age against its keep window, battery health when reported, how recently it checked in, warranty, and compliance when known. The call turns the score into an action: Keep, Repair, Redeploy, Refresh, Recycle, or Ghost.</p>' +
          "</div></section>"
      );
    }

    if (built.parts.indexOf("costs") !== -1) {
      secNo += 1;
      nav.push('<a href="#part-costs">Costs</a>');
      var costScope = built.cost && built.cost.deviceCount
        ? built.cost.deviceCount + " device" + (built.cost.deviceCount === 1 ? "" : "s")
        : "";
      blocks.push(
        '<section class="section" id="part-costs">' +
          sectionTitle(secNo, "Cost Structure & Budget", costScope) +
          costStructureHtml(built) +
          "</section>"
      );
    }

    if (built.parts.indexOf("calls") !== -1) {
      secNo += 1;
      nav.push('<a href="#part-calls">Lifecycle</a>');
      var lifecycleNote = k.devices
        ? k.atRisk > 0
          ? k.atRisk +
            " of " +
            k.devices +
            " device" +
            (k.devices === 1 ? " is" : "s are") +
            " on an action call (Repair, Redeploy, Refresh, Recycle, or Ghost)."
          : "All enrolled devices are on Keep."
        : "No devices are in scope yet.";
      blocks.push(
        '<section class="section" id="part-calls">' +
          sectionTitle(secNo, "Lifecycle Management", k.devices + " device" + (k.devices === 1 ? "" : "s")) +
          '<div class="card">' +
          lifecycleBars(k) +
          '<p class="muted lifecycle-note">' +
          esc(lifecycleNote) +
          "</p></div>" +
          (isMulti
            ? '<h3 class="sub-head">Call breakdown by business</h3>' + callsByBusinessTable(built)
            : "") +
          "</section>"
      );
    }

    if (built.parts.indexOf("devices") !== -1) {
      secNo += 1;
      nav.push('<a href="#part-devices">Devices (' + k.devices + ")</a>");
      var singleMeta = "";
      if (!isMulti && built.sections.length) {
        var only = built.sections[0];
        singleMeta =
          '<p class="section-sub">' +
          esc(
            only.name +
              " · " +
              only.kpis.devices +
              " device" +
              (only.kpis.devices === 1 ? "" : "s") +
              " · Avg GLOW " +
              (only.kpis.glow != null ? only.kpis.glow : "—") +
              " · Keep " +
              only.kpis.keep +
              " · Repair " +
              only.kpis.repair +
              " · Ghost " +
              only.kpis.ghosts
          ) +
          "</p>";
      }
      var deviceBlocks;
      if (!built.sections.length) {
        deviceBlocks = '<div class="table-wrap empty-wrap"><p class="empty">No devices in this report.</p></div>';
      } else if (isMulti) {
        deviceBlocks = built.sections
          .map(function (sec) {
            var sm = sec.kpis;
            var head =
              '<div class="biz-head"><h3>' +
              esc(sec.name) +
              '</h3><span class="biz-meta">' +
              esc(
                sm.devices +
                  " device" +
                  (sm.devices === 1 ? "" : "s") +
                  " · Avg GLOW " +
                  (sm.glow != null ? sm.glow : "—") +
                  " · Keep " +
                  sm.keep +
                  " · Repair " +
                  sm.repair +
                  " · Ghost " +
                  sm.ghosts
              ) +
              "</span></div>";
            return head + deviceTable(sec);
          })
          .join("");
      } else {
        deviceBlocks = deviceTable(built.sections[0]);
      }
      blocks.push(
        '<section class="section" id="part-devices">' +
          sectionTitle(secNo, "Device Inventory", k.devices + " device" + (k.devices === 1 ? "" : "s")) +
          singleMeta +
          deviceBlocks +
          "</section>"
      );
    }

    if (built.parts.indexOf("glowop") !== -1) {
      secNo += 1;
      nav.push('<a href="#part-glowop">GLOW OP</a>');
      blocks.push(
        '<section class="section" id="part-glowop">' +
          sectionTitle(secNo, "GLOW OP — Carbon & Water") +
          impactCards(k) +
          '<div class="card methodology"><p><strong>How GLOW OP works.</strong> Keeping a laptop avoids 300 kg CO₂e and 50,000 gallons. Keeping a desktop with a monitor avoids 320 kg and 80,000 gallons. A repair still buys one part; the rest of that machine is what you keep. Manufacturing CO₂ is carbon already spent to make the devices in scope.</p></div>' +
          (isMulti
            ? '<h3 class="sub-head">Impact by business</h3>' + impactByBusinessTable(built)
            : "") +
          "</section>"
      );
    }

    if (built.parts.indexOf("next") !== -1) {
      secNo += 1;
      nav.push('<a href="#part-next">Next steps</a>');
      var actions = nextActions(built);
      blocks.push(
        '<section class="section" id="part-next">' +
          sectionTitle(secNo, "Recommended Actions") +
          '<div class="card callout">' +
          '<ul class="actions">' +
          actions
            .map(function (a) {
              return "<li>" + esc(a) + "</li>";
            })
            .join("") +
          "</ul>" +
          '<p class="muted">Repair rows are the machines to ship or drop off. Replace rows are the ones to buy.</p>' +
          "</div></section>"
      );
    }

    return (
      "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"/>" +
      '<meta name="viewport" content="width=device-width, initial-scale=1"/>' +
      '<meta name="color-scheme" content="light"/>' +
      "<title>" +
      esc(built.title) +
      " · " +
      esc(bn) +
      "</title>" +
      '<link rel="preconnect" href="https://fonts.googleapis.com"/>' +
      '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>' +
      '<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet"/>' +
      "<style>" +
      reportCss() +
      "</style></head><body>" +
      wm +
      '<header class="top"><div class="top-inner">' +
      '<span class="brand-lockup">' +
      brandMark(built, "top") +
      '<span class="brand-word">' +
      esc(bn) +
      "</span>" +
      '<span class="brand-sep">·</span>' +
      '<span class="brand-sub">Fleet report</span>' +
      "</span>" +
      '<nav class="nav" aria-label="Report sections">' +
      nav.join("") +
      "</nav>" +
      '<div class="top-actions">' +
      '<button type="button" class="top-btn" onclick="window.close()">Close</button>' +
      '<button type="button" class="top-btn primary" onclick="window.print()">Print / Save PDF</button>' +
      "</div></div></header>" +
      '<main class="doc">' +
      '<section class="hero" id="summary">' +
      '<div class="hero-top">' +
      '<span class="hero-brand">' +
      brandMark(built, "hero") +
      "<span>" +
      esc(bn) +
      " fleet report</span></span>" +
      '<span class="hero-chip' +
      (built.watermark ? " trial" : "") +
      '">' +
      (built.watermark ? "Trial preview" : "Confidential") +
      "</span></div>" +
      "<h1>" +
      esc(built.title) +
      "</h1>" +
      '<p class="sub">' +
      esc(scopeText) +
      "</p>" +
      '<div class="meta-row">' +
      "<span><strong>Scope</strong>" +
      esc(built.scopeLabel) +
      "</span>" +
      "<span><strong>Report date</strong>" +
      esc(built.dateLabel) +
      "</span>" +
      "<span><strong>Devices</strong>" +
      esc(String(k.devices)) +
      "</span>" +
      "</div>" +
      heroStats(k) +
      (built.watermark
        ? '<p class="trial-note">GLOW OPS TRIAL · This is a trial report preview, not a paid report.</p>'
        : "") +
      "</section>" +
      blocks.join("") +
      '<footer class="doc-foot">' +
      '<span class="foot-brand">' +
      brandMark(built, "foot") +
      " " +
      esc(bn) +
      " · Confidential</span>" +
      "<span>Point-in-time assessment from device-reported facts · getglowop.com</span>" +
      "</footer>" +
      "</main></body></html>"
    );
  }

  function plain(built) {
    var k = built.kpis;
    var bn = built.brandName || "GLOW Ops";
    var lines = [];
    lines.push(bn + " fleet report — " + built.title);
    lines.push(built.when + " · " + built.scopeLabel);
    lines.push("Confidential · Point-in-time assessment");
    if (built.watermark) lines.push("GLOW OPS TRIAL — Not a paid report");
    lines.push("");
    lines.push("EXECUTIVE SUMMARY");
    lines.push("Devices: " + k.devices);
    lines.push("Average GLOW Score: " + (k.glow != null ? k.glow : "n/a"));
    lines.push("Keep: " + k.keep + " · Repair: " + k.repair + " · At risk: " + k.atRisk + " · Ghosts: " + k.ghosts);
    lines.push("GLOW OP: " + k.opKg + " kg CO2e avoided · Water saved: " + k.water + " gal · Avoided purchases: " + k.avoid);
    lines.push("Manufacturing CO2 on books: " + k.kg + " kg");
    lines.push("");
    if (built.parts.indexOf("costs") !== -1 && built.cost && built.cost.deviceCount) {
      var c = built.cost;
      lines.push("COST STRUCTURE & BUDGET (planning estimate)");
      lines.push("Planned spend: " + usd(c.plannedSpend) + " · Avoided spend: " + usd(c.avoidedSpend) + " · Replace-all baseline: " + usd(c.replaceAllBaseline));
      lines.push("Savings vs replace-all: " + usd(c.savingsVsReplaceAll) + " · Cost per device: " + usd(c.costPerDevice));
      (c.byCall || []).forEach(function (row) {
        if (Number(row.count) || Number(row.planned)) {
          lines.push("  " + (row.label || row.call) + ": " + row.count + " devices · planned " + usd(row.planned) + " · avoided " + usd(row.avoided));
        }
      });
      if (c.note) lines.push("  " + c.note);
      lines.push("");
    }
    lines.push("LIFECYCLE MANAGEMENT");
    CALL_ORDER.forEach(function (key) {
      lines.push("  " + CALL_BADGE[key].label + ": " + (k.byCall[key] || 0));
    });
    lines.push("");
    lines.push("DEVICE INVENTORY");
    built.sections.forEach(function (sec) {
      var sk = sec.kpis;
      lines.push(
        sec.name +
          " — " +
          sk.devices +
          " device(s) · Avg GLOW " +
          (sk.glow != null ? sk.glow : "n/a") +
          " · Keep " +
          sk.keep +
          " · Repair " +
          sk.repair +
          " · Ghosts " +
          sk.ghosts
      );
      sec.devices.forEach(function (d) {
        lines.push(
          "- " +
            [
              d.name,
              d.serial,
              d.model,
              callLabel(d.call),
              "GLOW " + num(d.glow),
              "age " + d.age,
              "sync " + d.sync,
              "battery " + d.battery,
              d.kg != null ? d.kg + " kg" : "",
              d.why,
            ]
              .filter(Boolean)
              .join(" | ")
        );
      });
      if (!sec.devices.length) lines.push("- No devices");
      lines.push("");
    });
    lines.push("RECOMMENDED ACTIONS");
    nextActions(built).forEach(function (a) {
      lines.push("- " + a);
    });
    lines.push("Repair rows are the machines to ship or drop off. Replace rows are the ones to buy.");
    lines.push("");
    lines.push(bn + " · Confidential · getglowop.com");
    return lines.join("\n");
  }

  function openPrint(doc) {
    var built = build(doc);
    var w = window.open("", "_blank");
    if (!w) {
      if (window.GlowNotify) GlowNotify.toast("Allow pop-ups to print the report.", "error");
      else alert("Allow pop-ups to print the report.");
      return;
    }
    w.document.open();
    w.document.write(html(built));
    w.document.close();
    w.focus();
    setTimeout(function () {
      try {
        w.print();
      } catch (_) {}
    }, 300);
  }

  async function send(doc) {
    var built = build(doc);
    var to = window.GlowNotify
      ? await GlowNotify.prompt("Send this report to", "")
      : window.prompt("Send this report to", "");
    if (!to) return;
    var full = plain(built);
    var body = full;
    if (full.length > 6000) {
      try {
        await navigator.clipboard.writeText(full);
      } catch (_) {}
      body = built.title + "\n" + built.when + "\n\n" + built.kpis.devices + " devices across " + built.sections.length + " business(es).\n\nThe full report text was copied to the clipboard. Paste it into this email, or use Print PDF and attach the file.";
    }
    window.location.href =
      "mailto:" +
      encodeURIComponent(to.trim()) +
      "?subject=" +
      encodeURIComponent((built.brandName || "GLOW Ops") + " report — " + built.title) +
      "&body=" +
      encodeURIComponent(body);
  }

  window.GlowReport = { build: build, html: function (doc) { return html(build(doc)); }, openPrint: openPrint, send: send };
})();
