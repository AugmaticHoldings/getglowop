/* Shared cost-structure view + branded cost report doc builder.
   Used by the customer console (/app/) and partner console (/partner/). */
(function () {
  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function usd(v) {
    var n = Math.round(Number(v) || 0);
    return (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US");
  }

  function cap(s) {
    var t = String(s || "");
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
  }

  function render(container, cost, opts) {
    if (!container) return;
    opts = opts || {};
    var c = cost || {};
    if (!c.deviceCount) {
      var who = opts.scope === "account" ? "this business" : "an account";
      container.innerHTML =
        '<section class="sky-card cost-empty"><div class="sky-card-head"><h2>No devices in scope yet</h2></div>' +
        '<p class="hint">Deploy an agent or connect Intune for ' + who + ', then come back. Cost structure turns each device\'s lifecycle call into a planning estimate: what\'s planned, what\'s avoided, and what replacing everything would cost.</p>' +
        '<div class="cost-empty-actions"><button type="button" class="btn lime" data-cost-go="deploy">Open Deployments</button>' +
        (opts.scope === "account" ? '<button type="button" class="btn ghost" data-cost-go="reporting">Open Reporting</button>' : "") +
        "</div></section>";
      return;
    }
    var kpis = [
      { label: "Planned spend", value: usd(c.plannedSpend), sub: "Refresh + repair, next cycle", cls: "warn" },
      { label: "Avoided spend", value: usd(c.avoidedSpend), sub: "Keep or repair vs replace now", cls: "ok" },
      { label: "Replace-all baseline", value: usd(c.replaceAllBaseline), sub: "Every device replaced now", cls: "" },
      { label: "Savings vs replace-all", value: usd(c.savingsVsReplaceAll), sub: "Planning estimate", cls: "accent" },
      { label: "Cost per device", value: usd(c.costPerDevice), sub: c.deviceCount + " device" + (c.deviceCount === 1 ? "" : "s"), cls: "" },
    ];
    var kpiHtml =
      '<div class="cost-kpis" aria-label="Cost summary">' +
      kpis
        .map(function (k) {
          return (
            '<article class="cost-kpi ' + k.cls + '"><span>' + esc(k.label) + "</span><strong>" +
            esc(k.value) + "</strong><em>" + esc(k.sub) + "</em></article>"
          );
        })
        .join("") +
      "</div>";

    var calls = (c.byCall || []).filter(function (r) { return Number(r.count) || Number(r.planned); });
    var callRows = calls
      .map(function (r) {
        var share = c.deviceCount ? Math.round((Number(r.count || 0) / Number(c.deviceCount)) * 100) : 0;
        var bar = c.plannedSpend ? Math.round((Number(r.planned || 0) / Number(c.plannedSpend)) * 100) : 0;
        return (
          '<tr><td><span class="cost-call-dot" data-call="' + esc(r.call || "") + '"></span>' + esc(r.label || cap(r.call)) +
          '</td><td class="num">' + esc(String(r.count || 0)) +
          '</td><td class="num">' + esc(share + "%") +
          '</td><td class="num">' + esc(usd(r.planned)) +
          '</td><td class="num">' + esc(usd(r.avoided)) +
          '</td><td class="cost-spark"><i><b style="width:' + Math.max(0, Math.min(100, bar)) + '%"></b></i></td></tr>'
        );
      })
      .join("");
    var callCard =
      '<section class="sky-card cost-card" aria-labelledby="costCallTitle">' +
      '<div class="sky-card-head"><div><h2 id="costCallTitle">Cost by lifecycle call</h2>' +
      '<p>Where the planned spend lands, and what each call avoids.</p></div></div>' +
      '<div class="table-fit"><table class="acct-table cost-table"><thead><tr><th>Call</th><th class="num">Devices</th><th class="num">Share</th>' +
      '<th class="num">Planned</th><th class="num">Avoided</th><th>Share of planned spend</th></tr></thead><tbody>' +
      callRows +
      '<tr class="total-row"><td>Total</td><td class="num">' + esc(String(c.deviceCount)) + '</td><td class="num">100%</td>' +
      '<td class="num">' + esc(usd(c.plannedSpend)) + '</td><td class="num">' + esc(usd(c.avoidedSpend)) + "</td><td></td></tr>" +
      "</tbody></table></div></section>";

    var classes = c.byClass || [];
    var classCard =
      '<section class="sky-card cost-card" aria-labelledby="costClassTitle">' +
      '<div class="sky-card-head"><div><h2 id="costClassTitle">Cost by device class</h2>' +
      '<p>Replacement unit cost and spend by form factor.</p></div></div>' +
      (classes.length
        ? '<div class="table-fit"><table class="acct-table cost-table"><thead><tr><th>Class</th><th class="num">Devices</th><th class="num">Replacement / unit</th>' +
          '<th class="num">Planned</th><th class="num">Avoided</th><th class="num">Replace-all</th></tr></thead><tbody>' +
          classes
            .map(function (r) {
              return (
                "<tr><td>" + esc(cap(r.deviceClass)) + '</td><td class="num">' + esc(String(r.count || 0)) +
                '</td><td class="num">' + esc(usd(r.replacementUnit)) + '</td><td class="num">' + esc(usd(r.planned)) +
                '</td><td class="num">' + esc(usd(r.avoided)) + '</td><td class="num">' + esc(usd(r.replaceAll)) + "</td></tr>"
              );
            })
            .join("") +
          "</tbody></table></div>"
        : '<p class="hint">No device classes reported.</p>') +
      "</section>";

    var businesses = Array.isArray(c.businesses) ? c.businesses : [];
    var bizCard = businesses.length
      ? '<section class="sky-card cost-card" aria-labelledby="costBizTitle">' +
        '<div class="sky-card-head"><div><h2 id="costBizTitle">Cost by business</h2>' +
        '<p>Compare planned and avoided spend across the book.</p></div></div>' +
        '<div class="table-fit"><table class="acct-table cost-table"><thead><tr><th>Business</th><th class="num">Devices</th>' +
        '<th class="num">Planned</th><th class="num">Avoided</th><th class="num">Savings vs replace-all</th><th class="num">Cost / device</th></tr></thead><tbody>' +
        businesses
          .map(function (r) {
            return (
              "<tr><td><strong>" + esc(r.businessName || r.businessId || "Business") + "</strong></td>" +
              '<td class="num">' + esc(String(r.deviceCount || 0)) + "</td>" +
              '<td class="num">' + esc(usd(r.plannedSpend)) + "</td>" +
              '<td class="num">' + esc(usd(r.avoidedSpend)) + "</td>" +
              '<td class="num">' + esc(usd(r.savingsVsReplaceAll)) + "</td>" +
              '<td class="num">' + esc(usd(r.costPerDevice)) + "</td></tr>"
            );
          })
          .join("") +
        "</tbody></table></div></section>"
      : "";

    var refresh = Array.isArray(c.topRefresh) ? c.topRefresh : [];
    var refreshCard = refresh.length
      ? '<section class="sky-card cost-card" aria-labelledby="costRefreshTitle">' +
        '<div class="sky-card-head"><div><h2 id="costRefreshTitle">Refresh budget — largest replacement items</h2>' +
        '<p>Devices on Refresh and their estimated replacement cost.</p></div></div>' +
        '<div class="table-fit"><table class="acct-table cost-table"><thead><tr><th>Device</th><th>Model</th><th>Class</th>' +
        '<th class="num">Age</th><th class="num">GLOW</th><th class="num">Est. replacement</th></tr></thead><tbody>' +
        refresh
          .map(function (r) {
            return (
              "<tr><td><strong>" + esc(r.deviceName || "Device") + "</strong></td><td>" + esc(r.model || "—") +
              "</td><td>" + esc(r.deviceClass || "laptop") +
              '</td><td class="num">' + esc(r.ageYears != null ? r.ageYears + "y" : "—") +
              '</td><td class="num">' + esc(r.glowScore != null ? r.glowScore : "—") +
              '</td><td class="num">' + esc(usd(r.replacementCost)) + "</td></tr>"
            );
          })
          .join("") +
        "</tbody></table></div></section>"
      : "";

    var a = c.assumptions || {};
    var rep = a.replacement || {};
    var parts = a.repairParts || {};
    var assumptions = [
      ["Laptop replacement", usd(rep.laptop)],
      ["Desktop replacement", usd(rep.desktop)],
      ["Tablet replacement", usd(rep.tablet)],
      ["Battery repair", usd(parts.battery)],
      ["RAM upgrade", usd(parts.ram)],
      ["Storage / SSD repair", usd(parts.storage)],
      ["Screen repair", usd(parts.screen)],
      ["Keyboard repair", usd(parts.keyboard)],
      ["Trackpad repair", usd(parts.trackpad)],
      ["Charger repair", usd(parts.charger)],
      ["Case / chassis repair", usd(parts.case)],
      ["CPU repair", usd(parts.cpu)],
      ["Mainboard repair", usd(parts.motherboard)],
      ["Other repair", usd(parts.other)],
    ];
    var assumptionsCard =
      '<section class="sky-card cost-card cost-assumptions-card" aria-labelledby="costAssumeTitle">' +
      '<div class="sky-card-head"><div><h2 id="costAssumeTitle">Planning assumptions</h2>' +
      '<p>Transparent defaults — update these before quoting finance if your vendor pricing differs.</p></div></div>' +
      '<ul class="cost-assumptions">' +
      assumptions
        .map(function (pair) {
          return "<li><span>" + esc(pair[0]) + "</span><strong>" + esc(pair[1]) + "</strong></li>";
        })
        .join("") +
      "</ul>" +
      '<p class="hint cost-note">' + esc(c.note || "Planning estimates, not vendor quotes.") + "</p></section>";

    container.innerHTML =
      kpiHtml +
      '<div class="cost-grid">' + callCard + classCard + "</div>" +
      bizCard +
      '<div class="cost-grid">' + refreshCard + assumptionsCard + "</div>";
  }

  function doc(cost, opts) {
    opts = opts || {};
    var c = cost || {};
    var name = opts.businessName || opts.title || "Fleet";
    var sections = [];
    if (Array.isArray(c.businesses) && c.businesses.length) {
      sections = c.businesses.map(function (b) {
        var by = b.byCall || {};
        return {
          name: b.businessName || b.businessId || "Business",
          summary: {
            deviceCount: b.deviceCount || 0,
            byCall: by,
            ghostCount: Number(by.ghost || 0),
            repairBeforeReplaceCount: Number(by.repair || 0),
            manufacturingKgOnBooks: 0,
            glowOpKg: 0,
            glowOpGallons: 0,
            avoidablePurchasesIfExtended: 0,
          },
        };
      });
    } else if (opts.summary) {
      sections = [{ name: name, summary: opts.summary }];
    } else {
      sections = [{ name: name, summary: { deviceCount: c.deviceCount || 0 } }];
    }
    return {
      title: opts.title || ((opts.brandName || "GLOW Ops") + " cost structure & budget"),
      watermark: !!opts.watermark,
      brandName: opts.brandName || "",
      brandLogo: opts.brandLogo || "",
      parts: ["costs"],
      cost: c,
      sections: sections,
      kpis: { devices: c.deviceCount || 0, glow: null, keep: 0, repair: 0, ghosts: 0, kg: 0, water: 0 },
    };
  }

  window.GlowCost = { render: render, doc: doc, usd: usd };
})();
