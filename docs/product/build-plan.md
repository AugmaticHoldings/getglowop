# GLOW Ops — Complete Build Plan

**Product:** GLOW Ops (`getglowop.com`) — Device Lifecycle Intelligence
**Owner:** Augmatic Holdings LLC
**Version:** 1.0 — 2026-12-21
**Architecture source of truth:** `docs/architecture/architecture-design.md` (wins on any conflict)
**Research basis:** `docs/logs/improvement-tracker.md` → *Research basis (peer-reviewed / standards)* and the public citations at `/resources/sources` and `/sources.html`
**Status:** build sequencing document; code facts verified against the repository on 2026-12-21

---

## 0. One paragraph

GLOW Ops is an MSP-native, multi-tenant SaaS that turns the endpoint data a business already has (Intune, RMM/SCCM, the GLOW Ops agent) into a per-device lifecycle call — **keep, repair, redeploy, refresh, recycle, or ghost** — with quantified dollars, CO₂e, and water, delivered as board-ready reports, forecasts, and statements. It runs as one Railway Python stdlib HTTP process on Supabase Postgres, with Clerk for humans, Stripe for billing, and an MCP surface for partner AI tools.

The product is already a working **generator**: score, calls, carbon/water math, cost model, deploy kits, offboarding, multi-tenant console, alerts, billing. This plan writes out the **entire build** and places the next six builds on one process rail so the product becomes a **utility** — a decision that arrives continuously with evidence, dollars, a forecast, and an outcome:

> **Sense → Remember → Score → Decide → Value → Deliver → Act → Learn**

---

## 1. What is locked (do not renegotiate in this build)

| Decision | Value | Source |
|---|---|---|
| Positioning | Device lifecycle intelligence: Intune/RMM/agent data → keep / repair / recycle (+ redeploy, refresh, ghost) with quantified water, carbon, e-waste, and financial upside | architecture §19.1 |
| Tiers | Core (MSP/SMB, multi-tenant, simple) · Enterprise (deeper integrations, compliance/ESG exports, volume pricing). Same scoring engine | architecture §19.1 |
| ICP | Primary: MSPs already on Intune/RMM. Secondary: SMBs on M365/Intune that care about cost/ESG | architecture §19.1 |
| Operating model | Zero-touch onboarding; self-serve Connect → Deploy → Score → Report; productized outputs; stay thin; leverage test (ship only work that reduces future human time more than it costs) | architecture §19.2 |
| Billing | $59/mo platform fee including 5 devices; graduated device overage $0.30 (1–100), $0.18 (101–1,000), $0.12 (1,001+); 14-day trial; watermarked reports on trial; 5-device trial cap; unlimited client businesses | architecture §10 |
| Non-goals | No SPA rewrite, no Supabase Auth for partners, no RMM parity, no arbitrary remote agent scripts (`/api/agent/jobs` returns **410**), no calendar-only refresh tool, no Railway volume as system of record | architecture §16, §19.3 |
| Schema rule | Migrations append-only under `supabase/migrations/`; RLS stays on; `business_id` is the isolation key; app must still check membership | architecture §2, §13, `supabase/AGENTS.md` |

---

## 2. The process — the lifecycle loop

Every feature in GLOW Ops belongs to exactly one of eight stages. New work is placed on this rail before it is scoped.

| Stage | Job (plain English) | Inputs | Output | Owning code today | New build |
|---|---|---|---|---|---|
| **P0 Identity & tenancy** | Who can see whose data | Clerk JWT, memberships, MCP key, join key | Partner/business scope on every request | `clerk_auth.py`, `partners.py`, `rbac.py`, `server.py` route gates, RLS | — |
| **P1 Sense** | Bring device facts in | Intune/Graph sync, agent join / heartbeat / inventory, `POST /api/ingest` (RMM/SCCM/CSV) | Normalized device rows | `intune_graph.py`, `agent_checkin.py`, `graph_map.py`, `db.upsert_device`, `pgstore.py` | **B1** |
| **P2 Remember** | Keep the truth over time and enrich it | History, purchase dates, OEM warranty, price assumptions | Device truth + trend | `devices` columns, `device_snapshots` (exists, unwritten), `cost_model` defaults | **B1, B2** |
| **P3 Score** | 0–100 fitness | Age, battery, check-in, warranty, compliance | GLOW Score + score note | `score.decide_device` | — |
| **P4 Decide** | Name the action and show the evidence | Facts + policy thresholds | Call + rationale + **evidence** | `score.decide_device` → `devices.call_label`, `rationale` | **B3** |
| **P5 Value** | Money, carbon, water, forecast | Calls, class, parts, prices, carbon factors | Cost structure, GLOW OP, **forecast** | `score.glow_op`, `score.fleet_impact`, `cost_model.py`, `executive.py` | **B2, B4** |
| **P6 Deliver** | Put the decision where people act | Scores, calls, dollars, reports, alerts | Console, reports, PDF, **email statement**, MCP | `server.py`, `partner.*`, `index.html`/`app.js`, `report.js`, `report-library.js`, `alerts.py`, `mail_settings.py`, `mcp_protocol.py` | **B4, B5** |
| **P7 Act** | Close the loop | Call + owner + action | Outcome recorded, proof attached | `deploy_kits.py`, `enrollment.py`, `offboarding.py` | **B6** |
| **P8 Learn** | Prove and improve | Outcomes, telemetry, statements | Realized savings ledger, calibration, regression | `saved_reports.py`, `alerts.py`, `improvement-tracker.md` | **B6** |

```text
   ┌──────────┐   ┌────────┐   ┌────────┐   ┌────────┐   ┌────────┐   ┌─────────┐   ┌───────┐   ┌───────┐
   │ P0 Auth  │──▶│ P1     │──▶│ P2     │──▶│ P3     │──▶│ P4     │──▶│ P5      │──▶│ P6    │──▶│ P7    │──▶ P8
   │ & tenancy│   │ Sense  │   │Remember│   │ Score  │   │ Decide │   │ Value   │   │Deliver│   │ Act   │   │ Learn │
   └──────────┘   └────────┘   └────────┘   └────────┘   └────────┘   └─────────┘   └───────┘   └───────┘   └───────┘
                        ▲            ▲                                                    ▲            │
                        │            │                                                    │            │
                   B1 history   B2 warranty + prices                              B4 forecast   B6 outcomes
                   + true age   (P2 + P5)                                         B5 statement   + savings ledger
                                                B3 evidence (P4 → P6)              (P6)           + disposition proof
```

**The one-line rule for placement:** a fact enters at P1, is remembered and enriched at P2, scored at P3, decided and evidenced at P4, priced at P5, delivered at P6, acted on at P7, and measured at P8. If a proposal does not name its stage, it is not ready to scope.

---

## 3. The build as it exists today (P0–P8 baseline)

### 3.1 Platform & runtime

| Piece | Detail |
|---|---|
| Process | `python live/server.py` — stdlib `ThreadingHTTPServer`, Dockerfile → Railway, healthcheck `/api/health` (60s) |
| Marketing site | Repo-root static HTML + `site-*.js/css`; no build step |
| Consoles | `/partner/` (`live/static/partner.html`, `partner.js`, `partner.css`), `/app/` (`index.html`, `app.js`), shared `quiet-command.css`, `sky-shell.css`, `tokens.css`, `styles.css` |
| Data | Supabase Postgres (`GLOWOpsDB`, session-pooler `DATABASE_URL` via `live/pgstore.py`); local lab falls back to SQLite (`live/db.py`) |
| Auth | Clerk JWT (`clerk_auth.py`); legacy cookie path kept for lab |
| Billing | Stripe (`billing.py`, `billing_sync.py`); in-process background billing loop (`server.py` `_billing_loop`) |
| Agent | `live/agent/` — Windows EXE / Mac.sh / Linux.sh; join → heartbeat 15m → inventory 6h; auto-update |
| Email | `alerts._send_email` with platform SMTP env or per-partner SMTP (`mail_settings.py`) |
| MCP | `POST /mcp`, bearer `gow_mcp_…` scoped to partner businesses (`mcp_protocol.py`) |
| Tests | `cd live; python -m unittest discover -p "test_*.py"` (129 tests at time of writing) |

### 3.2 Data model (through migration `19_enrollment_key_limits`)

| Area | Tables |
|---|---|
| Identity | `partners`, `partner_businesses`, `business_memberships`, `business_invitations`, `partner_sessions` |
| Tenancy | `businesses`, `installs` |
| Fleet | `devices`, `device_snapshots`, `device_groups`, `device_group_members`, `device_tokens` |
| Enrollment / MCP | `enrollment_keys`, `mcp_keys` |
| Agent | `agent_policies`, `agent_jobs`, `agent_job_runs` |
| Intune | `connections_intune`, `intune_app_credentials`, `intune_setup_tokens` |
| Branding | `partner_logos`, `business_logos`, `partners.brand_name` |
| Alerts | `alert_rules`, `alert_channels`, `alert_deliveries` |
| Billing ops | `billing_device_counts`, `partners.billing_license`, `partners.platform_admin`, `free_use_requests` |
| Audit / ingest | `ingest_events`, `agent_heartbeats`, `audit_events` |
| Reports | saved report definitions (`saved_reports.py`, migration 15) |

Migrations live at `supabase/migrations/` and are append-only:

`01_init`, `02_memberships`, `03_rls`, `04_agent_policy_jobs`, `05_device_groups`, `06_intune_app`, `07_partner_logo` (+ alerts), `08_business_logos`, `09_partner_brand_name`, `10_device_checkin`, `11_agent_auto_update`, `12_auto_update_on`, `13_billing_license`, `14_platform_admin`, `12_free_use_requests` (sorts by timestamp), `15_saved_reports`, `16_trial_reminders`, `17_mcp_key_scopes`, `18_runtime_tables`, `19_enrollment_key_limits`.

### 3.3 What exists by stage

- **P0 Identity & tenancy.** Clerk partner session gates `/api/partner/*`; membership + `partner_can(...)` checks in Python; RLS on all tables; MCP keys scoped; join keys per business with expiry and device limits.
- **P1 Sense.** Intune: per-business OAuth, `managedDevices` sync mapped through `graph_map.map_managed_device`; Advanced Analytics battery/resource reports (`intune_graph.list_analytics`). Agent: join/heartbeat/inventory via `agent_checkin.py`; legacy `/api/ingest`. Deploy paths: keyed Windows installer pack, Intune Win32 push, RMM `.ps1`, join key, macOS/Linux scripts; offboarding kits and device retirement (`offboarding.py`).
- **P2 Remember — partial.** `devices` stores enrollment, last sync, battery, `warranty_end`, `user_upn`, `persona`, `device_class`, call, score, rationale, age, check-in days, `mfg_kg`, `raw_json`. **`device_snapshots` exists in migration 01 and nothing writes to it.** No `purchase_date` / `manufacture_date` / `first_seen_at`. No warranty enrichment.
- **P3 Score.** `score.decide_device`: weighted facts — age 34, battery health 28, check-in 20, warranty 9, compliance 9 — missing facts dropped and the rest reweighted; `PERSONA_KEEP_YEARS` = default 5, kiosk 6, clinical 4, finance 4, knowledge 5; ghost = 90 days without check-in (score capped at 39); `DEFAULT_REFRESH_POLICY_YEARS` = 3. Age today comes from `enrolledDateTime` (Intune MDM enroll, or OS install date for the agent) — **not true device age**.
- **P4 Decide.** Calls in `decide_device`: ghost → recycle (board failure / ≥8 years / OS blocked) → redeploy (disk failing with sound battery) → repair (battery <70%) → refresh (past persona window or calendar) → keep. Rationale is a sentence; `scoreNote` is prose. **No structured evidence object.**
- **P5 Value.** `score.glow_op` / `fleet_impact`: laptop 300 kg / 50,000 gal avoided, desktop 320 kg / 80,000 gal; stored manufacturing factors 219 kg laptop / 320 kg desktop; part-level repair spend; `avoidablePurchasesIfExtended` at ≥3 years for keep/repair. `cost_model.py`: transparent planning estimates with global defaults (laptop $1,200 / desktop $950 / tablet $650; parts battery $120, storage $160, screen $220, etc.); computes planned / avoided / replace-all; `aggregate` rolls up portfolio. **No per-business assumptions, no dated prices, no forecast** — `executive.py` says it plainly: *“It has no purchase-quarter calendar, so this is today's Refresh queue, not a forecast.”*
- **P6 Deliver.** Partner console: Overview, Executive, AI Assistant, Accounts, Deployments (Deploy agents / Minted Keys), Analytics, Reports (global portfolio report), Cost structure, Repair Map, Alerts, Billing, Settings, Documentation; customer console `/app/`: Devices, Deployments, Reporting, Agent Settings, Settings, Report library; print-to-PDF reports (`report.js`), copy QBR summary, saved reports, alerts with email/Slack/Teams/webhooks; MCP read tools. **No scheduled statement, no emailed report, no change feed.**
- **P7 Act.** Deploy kits, join keys, offboarding scripts and device retirement. **No outcome capture** (repaired / redeployed / retired / resold / wiped / ignored), no realized savings ledger, no disposition certificates.
- **P8 Learn.** Repeated re-score on read (`refresh_scores`), improvement tracker cadence, regression gates (`docs/product/improvement-regression-prompt.md` Part C). **No history-based calibration.**

---

## 4. The six new builds — where each one lands

Each build is a vertical slice on the process rail. Names are prefixed **B1–B6** for this doc; they map to tracker work packages **WP-20 → WP-25** when implemented.

### B1 — History & true age (the memory spine)

| | |
|---|---|
| **Placement** | **P1 Sense → P2 Remember** (feeds P3–P8) |
| **Ships in** | `supabase/migrations/…_20_device_lifecycle_facts.sql`, `graph_map.py`, `db.py`, `pgstore.py`, `score.py`, `agent_checkin.py`, `server.py`, device detail UI |
| **Depends on** | nothing — can start immediately |
| **Unlocks** | B3 trend evidence, B4 forecast inputs, B5 “what changed”, B6 calibration |

**Why.** Age is the largest score weight (34) and the Refresh trigger, yet `enrolledDateTime` comes from Intune enrollment or the agent’s `osInstallDate`. Reimage or re-enroll a 4-year-old laptop and it looks new. Every call is a single point in time; `device_snapshots` is unused. The 2026 price shock turned “should this device be kept?” into a P&L question that needs year-over-year evidence.

**Build.**

1. **Migration 20** — `devices`: add `purchase_date date`, `manufacture_date date`, `first_seen_at timestamptz`, `decision_evidence jsonb` (reserved for B3), `warranty_source text`, `warranty_checked_at timestamptz` (reserved for B2). Index `(business_id, purchase_date)`.
2. **True age** — `graph_map.py`: map `purchaseDate`, `manufactureDate`, `firstSeenAt` from raw/CSV/agent rows. `db.upsert_device`: set `first_seen_at` once on insert (never overwrite). `score.decide_device`: age = `now − purchase_date` (else `manufacture_date`, else `first_seen_at`, else `enrolledDateTime`), and emit `ageBasis` so the UI and evidence can say what the age is based on.
3. **Write history** — in every ingest path (`agent_checkin.inventory`, `server.py` Intune sync, `/api/ingest`), after `upsert_device`, insert a `device_snapshots` row `{business_id, device_id, payload: {facts, call, glow_score}, source}` whenever the facts fingerprint changes (or at most once per day). The table already exists and is RLS-protected by `business_id`; add snapshot read helper `db.device_history(conn, device_id, limit)`.
4. **Surface** — `/api/devices/{id}` returns `history` (recent snapshots) and `ageBasis`; device record shows a compact wear/score/call trend strip with “based on purchase date” or “based on first seen” caption.

**Acceptance.**
- Re-enrolling or reimaging a device does not reset its age once `purchase_date` or `first_seen_at` exists.
- Two identical ingests write one snapshot; a changed battery/score/call writes a second.
- New unit tests in `live/test_lifecycle_facts.py`; existing 129 tests stay green; no `business_id` leak in history reads.

---

### B2 — Warranty enrichment & dated price assumptions

| | |
|---|---|
| **Placement** | **P2 Remember** (facts) + **P5 Value** (prices) |
| **Ships in** | migration `…_21_business_assumptions.sql`, new `live/warranty.py`, `cost_model.py`, `server.py` routes, Settings UI |
| **Depends on** | B1 optional; can run in parallel |
| **Unlocks** | B4 forecast (pricing), B3 (warranty fact in evidence) |

**Why.** `warranty_end` exists and score gives it 9 points, but no ingest path enriches it — Intune does not report warranty. The score silently drops the fact and users can’t see why. Meanwhile `cost_model.DEFAULT_ASSUMPTIONS` is one global static set with no date: a 25–134% 2026 price move cannot enter the model.

**Build.**

1. **Migration 21** — `business_price_assumptions` (`business_id` PK → businesses, `currency`, `replacement_json`, `repair_parts_json`, `redeploy_part`, `source`, `effective_date`, `updated_at`), RLS policy `business_id = any (public.glow_business_ids())`; `warranty_lookups` cache (`serial`, `manufacturer`, `warranty_start`, `warranty_end`, `source`, `checked_at`, `ok`) — or write onto `devices` with `warranty_source`/`warranty_checked_at` and keep the cache table for backoff.
2. **`live/warranty.py` (new)** — adapter interface `lookup(serial, manufacturer) → {start, end, source} | None`; Dell / HP / Lenovo adapters; no key configured → return `None` gracefully and leave “warranty not reported” honest. Called during Intune sync and agent inventory for devices missing a fresh warranty, and on demand via an admin/partner button. Never overwrite a richer manual value with `None`.
3. **`score.py`** — warranty fact stays as-is; once enriched it appears in `used` instead of `left`.
4. **`cost_model.py`** — accept per-business assumptions (`assumptions` loaded from DB, fallback `DEFAULT_ASSUMPTIONS`), carry `effectiveDate` and `source`; expose `replacement` and `repairParts` used on each row. Portfolio aggregate carries per-business assumptions and totals.
5. **Routes & UI** — `/api/cost-structure` and `/api/partner/cost-structure` load the business assumption row; new `/api/partner/assumptions` GET/POST gated by membership + `devices.write`/admin role; partner Settings → **Cost & price assumptions** editor (currency, replacement per class, repair parts, effective date, reset to defaults); device row shows a small “warranty verified by serial” marker vs “not reported”.

**Acceptance.**
- A device with an enriched warranty has it counted in the score and no longer listed as missing.
- Editing a replacement price changes planned / avoided / replace-all immediately and shows the effective date.
- No keys → feature degrades to “not reported”, never invents a date.
- Tests: `test_warranty.py` + cost model tests; RLS test includes the new table.

---

### B3 — Evidence payload & the “Why this call” card

| | |
|---|---|
| **Placement** | **P4 Decide** (structured output) → **P6 Deliver** (rendered explanation) |
| **Ships in** | `score.py`, `db.py`, `pgstore.py`, `server.py`, device record + partner row UI, report note |
| **Depends on** | B1 for trend deltas; works without B1 first |
| **Unlocks** | B4/B5 explanations, trust in the call |

**Why.** The loudest research blocker is disbelief: “my word isn’t good enough.” Today `decide_device` returns a rationale sentence and a prose `scoreNote`; the caller cannot inspect drivers, thresholds, weights, missing facts, or confidence. Evidence must be data, not prose.

**Build.**

1. **`score.decide_device` evidence object** — return under `decision["evidence"]` (keep `call`, `rationale`, `glowScore`, `scoreNote` unchanged for compatibility):
   - `drivers`: `[{fact: "age"|"health"|"check_in"|"warranty"|"compliance", value, unit, weight, points, thresholdNote}]`
   - `missing`: `[{fact, why}]`
   - `policy`: `{personaKey, personaKeepYears, refreshPolicyYears, ghostCheckInDays}`
   - `confidence`: `{level: "high"|"medium"|"low", why}` (e.g. facts present / ageBasis fallback)
   - `ageBasis`: `"purchase_date" | "manufacture_date" | "first_seen" | "enrolled" | "missing"`
   - `trend`: optional delta vs previous snapshot (score, battery, call) when history exists
   - `wouldChange`: short list generated from thresholds (e.g. “battery below 70% → Repair”, “check-in above 90 days → Ghost”)
   - `asOf`: ISO timestamp
2. **Persistence** — store `decision_evidence jsonb` on `devices` (column added in migration 20; write in `db.upsert_device` and `refresh_scores`; mirror the column in `pgstore` row mapping).
3. **API** — `/api/devices/{id}` returns `evidence`; list endpoints may include a compact subset.
4. **UI** — customer console device record: **“Why this call”** card rendering drivers (value, weight, points), missing facts in muted text, confidence, trend line, and `wouldChange`; partner console device/deploy table: evidence popover on the call pill; report footer notes the facts used and omitted; evidence card cites the carbon/water source line.

**Acceptance.**
- Every device with ≥1 fact has an evidence object returned by `/api/devices/{id}`.
- Changing battery or last check-in changes drivers and, where the threshold is crossed, `wouldChange`.
- A device with history shows a trend delta; a device without history shows none (no fake zero).
- No scoring change for existing inputs (regression: existing score tests unchanged).

---

### B4 — Refresh Forecast

| | |
|---|---|
| **Placement** | **P5 Value** → **P6 Deliver** |
| **Ships in** | new `live/forecast.py`, `server.py`, `executive.py`, partner console Analytics/Reports, customer Reporting, report library template, MCP tool |
| **Depends on** | B1 (true dates), B2 (dated prices) |
| **Unlocks** | B5 statement forecast block; the CFO/QBR artifact |

**Why.** Finance asks for a four-quarter hardware budget and forecast; the product returns today’s Refresh queue. MSPs want a report clients act on — the loved workflow was a monthly aging-asset email with order links. In 2026 the price shock made “wait vs buy now” a board-level question.

**Build.**

1. **`live/forecast.py` (new)** — per business, next 4 quarters:
   - **Eligible refresh set per quarter** from real facts: devices whose persona keep window ends, warranty ends, or age crosses the refresh policy in that quarter (not only today’s `refresh` call); count + list of serials.
   - **Cost at today’s price**: replacement cost per class from the business assumptions, with a low/high band (e.g. ±15% configurable) and an optional `waitVsBuyNow` sensitivity given a price-change assumption input.
   - **Scenario rows**: Replace all now · Planned (refresh calls only) · Keep/repair first (repair + avoided spend) · Defer; per scenario: devices, spend, avoided CapEx, avoided CO₂e / water (`score.glow_op`), warranty-in-force count.
   - **Inputs echoed**: effective price date, class prices, policy years, assumptions source.
   - Portfolio rollup across the partner’s businesses.
2. **Routes** — `/api/partner/forecast` (gated membership + `devices.read`), `/api/forecast?tenant=` for the business console; both return the same shape.
3. **MCP** — `glowops_refresh_forecast` read tool scoped by the existing key allowlist.
4. **UI** — Partner console: **Analytics → Refresh Forecast** panel + printable **Refresh forecast** report template in `report-library.js` (quarter table, scenario comparison, assumptions footer). Customer console: Reporting tab adds Forecast section. `executive.py::_answer_refresh` rewritten to use the forecast (remove “not a forecast” caveat).
5. **Number hygiene** — every dollar line shows its price assumption and effective date; every carbon/water line shows the cited factor.

**Acceptance.**
- Current-quarter forecast totals reconcile with `cost_model` planned/avoided for the same device set.
- Quarter counts sum to eligible devices without double-counting.
- Scenario toggle changes totals coherently; assumptions visible on screen and in print.
- Empty state points to Connect Intune / Deploy agent; tests for `forecast.py`.

---

### B5 — Scheduled Lifecycle Statement

| | |
|---|---|
| **Placement** | **P6 Deliver** (plus return path into P7 action links) |
| **Ships in** | migration `…_22_lifecycle_statements.sql`, new `live/statements.py`, background job loop in `server.py`, `alerts._send_email`, partner console Reports → Statements, hosted statement page |
| **Depends on** | B1 (change feed), B4 (forecast block; can ship text-only first) |
| **Unlocks** | Utility cadence — the product arrives monthly |

**Why.** Nothing is scheduled today: the only timer is billing sync; Intune sync is a button; reports open a print dialog or copy a QBR summary. SMTP plumbing exists but is not wired to reports. The workflow MSPs said they loved was a monthly automated aging-asset email with order links.

**Build.**

1. **Migration 22** — `lifecycle_statements` (`id`, `business_id`, `partner_id`, `period_start`, `period_end`, `status` draft/queued/sent/failed, `payload jsonb`, `sent_at`, `channel`, `recipient`, `error`, `created_at`, unique `(business_id, period_start)` for idempotency), RLS policy; `partners.statement_day` / business-level statement opt-in on settings.
2. **`live/statements.py` (new)** — `build_statement(conn, business_id, period)` from P2/P4/P5 data:
   - since prior period: devices added / removed / ghosted, calls changed (table of deltas), warranty expiries, battery/score shifts;
   - forecast block (next quarter spend, scenario) from `forecast.py`;
   - **saved / avoided**: dollars + CO₂e + gallons (with source footnote);
   - **needs a decision** list with action links (`/partner/?view=…&device=…`, order/approve/repair/return links);
   - brand: partner brand name + logo (`partner_logo.get_brand_name`) and business name; watermark respected from `reportWatermark` (trial).
3. **Scheduler** — generalize `_billing_loop` into a daily `_job_loop` (same in-process daemon thread pattern, runs on startup then every 6–24h): for each business whose statement day is today and not yet sent for the period, build → email via partner SMTP if configured else platform SMTP (`alerts._send_email`, sender from `mail_settings`) → record status. Respect `reportWatermark` and free/trial state. Manual **Send now** and **Preview** actions.
4. **Delivery & UI** — HTML email + hosted permalink view (authenticated `/partner/?view=statements`); archive list with status; statement PDF via existing report print template; partner Settings toggle + cadence.
5. **Observability** — `audit_events` row on send; statement failures visible in console, never silent.

**Acceptance.**
- Re-running the job for the same period does not double-send (unique key + status check).
- A partner without SMTP falls back to platform SMTP or fails visibly with a retryable status.
- Trial watermark appears on trial accounts; paid accounts unwatermarked.
- Deltas are calculated from `device_snapshots` (or first statement clearly says “no prior period”).
- Tests: `test_statements.py`; no cross-tenant reads/writes.

---

### B6 — Outcomes, realized savings & disposition proof

| | |
|---|---|
| **Placement** | **P7 Act** → **P8 Learn** |
| **Ships in** | migration `…_23_device_outcomes.sql`, new `live/outcomes.py`, `server.py` routes, device record actions, partner console Outcomes/Savings ledger, statement proof block, RLS test |
| **Depends on** | B1 (device identity/history), B3 (call at decision) |
| **Unlocks** | Realized ROI, calibration, credible carbon/water claims, disposition proof |

**Why.** Nothing records what happened after the call — repaired, redeployed, retired, resold, wiped, or ignored. So there is no realized savings ledger (only modeled avoided spend), no calibration of the score, no disposition proof (wipe / ITAD certificates), and no action loop.

**Build.**

1. **Migration 23** — 
   - `device_outcomes` (`id`, `business_id`, `device_id`, `call_at_decision`, `outcome` enum text: `repaired | redeployed | retired | resold | wiped | replaced | ignored`, `outcome_at`, `cost_actual numeric`, `salvage_value numeric`, `notes`, `actor_partner_id`, `source`, `meta jsonb`, `created_at`);
   - `disposition_records` (`id`, `business_id`, `device_id`, `outcome_id`, `method` e.g. `NIST 800-88 purge/clear`, `certificate_ref`, `certificate_url`, `vendor`, `date`, `reuse_rate`, `created_at`);
   - optional device state columns: `assignment_state` (`assigned | spare | in_repair | missing | retired`), `location`, `assigned_at`;
   - RLS `business_id = any (public.glow_business_ids())`; extend `supabase/tests/rls_cross_tenant.sql`.
2. **`live/outcomes.py` (new)** — record outcome (validates business membership + role; writes `audit_events`), update device state, compute realized delta: `modeled_replacement_cost − actual_cost` and recovered `salvage_value`; realized CO₂e/water from `score.glow_op` only when the outcome matches the call (e.g. `keep`/`repaired`); list outcomes; ledger aggregation by business/portfolio (`realized savings`, reuse rate, time-to-redeploy, disposition count, proof completeness).
3. **Routes** — `/api/partner/outcomes` GET/POST, `/api/partner/outcomes/ledger`, `/api/partner/disposition` GET/POST; membership + RBAC; no fleet-UI mode that bypasses partner scope (see architecture §6.4).
4. **Surfaces** — device record gets **Record outcome** (“Repaired · $110 actual” / “Redeployed to spare” / “Retired & wiped”) and **Attach disposition proof**; partner console **Reports → Outcomes & Savings ledger** with modeled vs realized; **statement** proof block; MCP read tool `glowops_outcomes_summary` optional.
5. **Action links** — statement/report lines deep-link into prefilled outcome/repair/return actions.

**Acceptance.**
- Outcome POST fails for a foreign `business_id`, missing membership, or insufficient role.
- Ledger totals reconcile with stored outcomes; realized savings is clearly separate from modeled avoided spend and never double-counts.
- Retired device with disposition record shows method + certificate ref; missing proof is flagged.
- Tests `test_outcomes.py` + RLS test updated; all existing tests green.

---

## 5. Build sequence (release train)

```text
Now ───────────────────────────────────────────────────────────────────────────────────────▶
Phase 0 · Foundation            Phase 1 · Money        Phase 2 · Cadence      Phase 3 · Proof
B1 History & true age  ──▶  B2 Warranty + prices  ──▶  B4 Refresh Forecast ──▶ B5 Statement ──▶ B6 Outcomes
     (P1→P2)                    (P2+P5)                    (P5→P6)               (P6)             (P7→P8)
                                 │
B3 Evidence  ◀── needs B1 ───────┘  (P4→P6; can start right after B1)
```

| WP | Build | Stage placement | Ships first (thin slice) | Exit gate |
|---|---|---|---|---|
| WP-20 | B1 History & true age | P1 → P2 | Migration 20 + true age + snapshot writer | Reimage doesn’t reset age; idempotent snapshots; tests |
| WP-21 | B2 Warranty & prices | P2 + P5 | Assumptions table/editor + warranty adapter (one vendor first) | Warranty enters score; dated prices drive cost structure |
| WP-22 | B3 Evidence | P4 → P6 | Evidence object + API + device “Why this call” card | Evidence on every scored device; drivers change with facts |
| WP-23 | B4 Refresh Forecast | P5 → P6 | `forecast.py` + `/api/partner/forecast` + console quarter table | Reconciles with cost model; scenarios + assumptions visible |
| WP-24 | B5 Lifecycle Statement | P6 | `statements.py` + migration 22 + daily job + email | Idempotent monthly send; watermark rules honored |
| WP-25 | B6 Outcomes & proof | P7 → P8 | Migration 23 + outcome POST + ledger | Tenancy/RBAC gates; realized ledger reconciles; proof recorded |

**Cadence rule (from `docs/product/improvement-regression-prompt.md` and the tracker):** one vertical slice → regression check → log in `docs/logs/improvement-tracker.md` (append a dated row; do not rewrite history) → commit + push. Each slice must leave the critical paths green.

**Why this order.** B1 cannot be backfilled later — every month without snapshots is evidence permanently lost. B2 makes the two biggest hidden facts (warranty, price) real. B3 turns the call into something a CFO believes. B4 and B5 are the two artifacts finance and MSPs act on. B6 closes the loop so savings are realized, not modeled, and the score can be calibrated.

---

## 6. Migration plan (append-only)

| File (proposed) | Tables / columns | Build | RLS |
|---|---|---|---|
| `20261221010000_20_device_lifecycle_facts.sql` | `devices` + `purchase_date`, `manufacture_date`, `first_seen_at`, `decision_evidence jsonb`, `warranty_source`, `warranty_checked_at`; index `(business_id, purchase_date)`; snapshot read indexes already exist | B1 (evidence column used by B3) | existing `devices` RLS applies |
| `20261221020000_21_business_assumptions.sql` | `business_price_assumptions`, `warranty_lookups` | B2 | enable RLS + `business_id = any (public.glow_business_ids())` |
| `20261221030000_22_lifecycle_statements.sql` | `lifecycle_statements` (+ unique `(business_id, period_start)`), `partners.statement_day`/`statement_enabled` if not on a settings table | B5 | enable RLS + business policy |
| `20261221040000_23_device_outcomes.sql` | `device_outcomes`, `disposition_records`, optional device state columns | B6 | enable RLS + business policy |

Rules: never edit an applied migration; every new table gets RLS on and a cross-tenant test row in `supabase/tests/rls_cross_tenant.sql`; Python still re-checks membership (app role bypasses RLS).

---

## 7. Surface placement map

| Build | Partner console (`/partner/`) | Customer console (`/app/`) | Reports / email | MCP / API |
|---|---|---|---|---|
| B1 | device/deploy table age caption; nothing else visible | device record trend strip + “based on …” | report footnote on age basis | `/api/devices/{id}` → `history`, `ageBasis` |
| B2 | Settings → Cost & price assumptions; row warranty badge | device record warranty fact | cost structure + report assumptions footer | `/api/partner/assumptions`, `/api/cost-structure` |
| B3 | call pill evidence popover | device record **Why this call** card | facts-used footnote on reports | `/api/devices/{id}` → `evidence` |
| B4 | Analytics → **Refresh Forecast**; Reports template | Reporting tab → Forecast | “Refresh forecast” printable report; statement forecast block | `/api/partner/forecast`, `/api/forecast`, `glowops_refresh_forecast` |
| B5 | Reports → **Statements** (preview/send/history); Settings cadence | — (business receives the statement via partner) | monthly HTML email + hosted permalink + PDF | `audit_events`, internal job |
| B6 | Reports → **Outcomes & Savings ledger**; device outcome action | device record → Record outcome / disposition proof | statement proof block; realized vs modeled | `/api/partner/outcomes*`, `/api/partner/disposition` |

Navigation stays within the existing console frame: no new top-level nav item is needed; B4/B5/B6 live inside **Reports** (partner) and **Reporting** (customer).

---

## 8. Peer-reviewed research & standards basis

The improvement tracker records the research basis used to keep design decisions grounded; the public citing pages list the product evidence. Each item below translates into a concrete build consequence.

### 8.1 Product / lifecycle evidence (what the numbers stand on)

| Source | What it establishes | Build consequence |
|---|---|---|
| Ferreira et al., *Sustainability* 2025 (desktop vs laptop LCA) | Manufacturing = 218.7 kg of a 286.1 kg four-year laptop footprint (76%); headline ~300 kg CO₂e | Keeps 219 kg stored factor and 300 kg avoided factor; B3/B4/B5 cite the source on the line; evidence card shows factor provenance |
| German Environment Agency (Öko-Institut / Fraunhofer IZM) — timely replacement of a notebook | Replacing on a calendar wastes embedded impact; life extension is the lever | Justifies keep/repair-first call logic, persona keep windows, and the forecast replacing the calendar reflex |
| André, Ljunggren Söderman & Nordelöf, *Waste Management* 2019 — second-hand laptops | Resource/environmental impact of using second-hand machines | Supports redeploy and reuse-first ordering over early recycle |
| ADEME 2022 (via Fraunhofer IZM) — refurbished equipment | Refurbishment value | Supports repair/redeploy economics and harvest-parts hint |
| Circular & Fair ICT Pact 2025 — carbon-conscious ICT procurement | Procurement should weigh lifecycle carbon | Supports B4 forecast as a procurement artifact and the board-ready report |
| ITU & UNITAR, *Global E-waste Monitor 2024* | Scale of e-waste | Supports recycle call and B6 disposition proof / reuse-rate metric |
| Gartner ITAD Market Guide & device sustainability note (Mar 2024) | Reusing a whole device avoids ~20× more GHG than best recycling; laptop life 4–5 years (was 3) | Reuse-before-recycle order in the call; default keep windows; forecast horizon |
| McGovern 2022 | ~50,000 US gallons water per laptop, full supply chain | Water math and per-row water citation; B3/B4/B5 water footnotes |

### 8.2 Interaction, accessibility, security & process standards

| Standard / research | What it requires | Where the build applies it |
|---|---|---|
| Nielsen & Molich, CHI ’90; Nielsen, CHI ’94; NN/g 10 heuristics | Visibility of system status; match to the real world; recognition over recall; error prevention; aesthetic/minimalist design (one job per section); help users recover from errors | “Why this call” evidence card (status + real-world facts); guided empty states (Connect Intune / Deploy agent / Add business); forecast assumptions always visible; statement deltas |
| W3C WCAG 2.2 SC 2.5.8 Target Size (Minimum) | Interactive targets ≥ 24×24 CSS px (aim 36–44 px for primary) | Every new control — evidence popover, outcome buttons, statement actions, assumptions inputs — meets the existing tracker standard in `quiet-command.css` |
| OWASP Multi-Tenant Security Cheat Sheet; OWASP ASVS V8 Authorization | `business_id` is a selector, not a trust boundary; authorize server-side on every request | Every new route in B2/B4/B5/B6 checks membership + `partner_can(...)` before touching a business; MCP tool reuses the same allowlist |
| OWASP ASVS V7 Session Management | Do not weaken auth for UX | Statements/outcomes stay behind Clerk session (or MCP key); no public unauthenticated statement links |
| Supabase/RLS tests (`supabase/tests/rls_cross_tenant.sql`) | RLS on; cross-tenant reads stay at 0 | Each new table (assumptions, statements, outcomes, records) is added to the RLS test |
| Iterative delivery (Boehm spiral / agile feedback loops; tracker WP-00…WP-18) | Slice → verify → log; regression gate after each slice | Each B-build is a tracker work package with an explicit exit gate (§5) and an appended change-log row |

### 8.3 Reading the peer review correctly

- The public carbon/water numbers describe **manufacturing** embedded impact, not use-phase electricity — the site says so explicitly; the build must keep that footnote on every factor line.
- Ferreira et al. and the German Environment Agency support *life extension*, not “never replace”: the forecast must still show a replace scenario and a expiry-driven refresh queue.
- Nielsen/WCAG/OWASP are accepted heuristics and standards, not experiments proving business outcomes — they are guardrails for usability and tenancy, not marketing claims.

---

## 9. Regression & verification gates

Carried from `docs/product/improvement-regression-prompt.md` Part C (must stay green), plus new gates for B1–B6.

**Existing gates**
- Clerk partner session gates `/api/partner/*`; business switch keeps `business_id` isolation; no cross-tenant device bleed; seed/sample devices never appear in real fleets.
- Accounts list, open business → `/app/`, deploy dialog mint / kits / Intune entry; global Deployments list / Open / Revoke; billing copy and portal intact; People / Settings / Alerts / Analytics load.
- Customer console: filter by call, select row, open record; Deployments tabs; Intune Connect + Sync; Agent Settings save; Settings / Switch Account / Go back.
- `/api/downloads` reflects Windows EXE / zip; `/download/*` respond; Dockerfile fetch still uses `live/agent/VERSION`.
- `/api/health` ok with clerk + supabase; no secrets committed; no RLS bypass without membership checks.

**New gates per build**
- WP-20: snapshot idempotency test; age basis precedence test; existing score output unchanged for identical inputs.
- WP-21: assumption CRUD authorization; warranty `None` degrades; effective date visible in `/api/cost-structure`.
- WP-22: evidence shape contract test; missing-fact reporting; no store of secrets in evidence.
- WP-23: forecast arithmetic reconciles with cost model; quarter membership non-overlapping; MCP scope test.
- WP-24: statement idempotency; watermark rules; SMTP failure recorded (not swallowed); no cross-business statement build.
- WP-25: outcome RBAC/tenancy tests; ledger reconciliation; disposition record validation; RLS cross-tenant test includes new tables.

**Commands**

```powershell
cd live; python -m unittest discover -p "test_*.py"     # backend tests (129 today)
node --check live/static/partner.js                       # syntax check on static JS when touched
# after deploy: GET https://getglowop.com/api/health      # clerk + supabase ok
```

---

## 10. Guardrails & non-goals

- **Stay thin:** GLOW Ops is the decision + evidence + delivery layer over Intune/RMM/agent — not an ITAM (no full custody logistics), not an RMM, not an ITAD marketplace, not procurement. Custody flags and disposition proof are integrated, not owned end-to-end.
- **Do not** scrape or store vendor pricing per device — `cost_model.py` states “No vendor pricing is scraped or stored per device”; price assumptions are transparent, editable, dated planning inputs.
- **Do not** build calendar-only refresh rules, remote arbitrary agent scripts (`/api/agent/jobs` remains 410), a new SPA framework, or Supabase Auth for partners.
- **Do not** weaken tenancy or store secrets; `business_id` is verified in Python even though the app role bypasses RLS.
- **Do not** break the public-web rules (no street address/phone/owner name; product legal pages name “Augmatic Holdings LLC, a New York limited liability company”; no named vendor stack on public pages).
- **Always ship the newest version** of the Windows agent per the release checklist in root `AGENTS.md`.
- **Marketing site** is not redesigned in this build; public page copy only changes if a console CTA or factual claim becomes false.

---

## 11. What this plan is not (and what it accelerates)

The feature roadmap cards already shown in the consoles (01–16) describe related work. This build does **not** absorb them wholesale, but several become thin slices once the spine exists:

| Roadmap card | Accelerated by |
|---|---|
| 01 Device record; 13 Device timeline | B1 (history) + B3 (evidence) |
| 02 Known-state board; 04 Repair pile; 05 Redeploy queue; 06 Ghost recovery | B6 (outcome states) |
| 07 Retirement and wipe; 11 Offboarding | B6 (disposition proof) |
| 08 Refresh budget; 09 Calendar comparison; 10 Compliance reasons; 14 Lifecycle packet | B4 (forecast) + B3 (evidence) |
| 03 Assignment and onboarding; 15 Spare pool | Later custody slice (not in B1–B6) |
| 12 Utilization; 16 IME log troubleshooting | Separate slices — outside this build |

---

## 12. Definition of done for this build program

A partner can connect a client's Intune or deploy the agent, and within one cycle:

1. every device carries a true age, a verified-or-honestly-missing warranty, history, a scored call, and a structured evidence card;
2. the call is priced with dated assumptions, and a four-quarter forecast shows keep / repair / replace scenarios with dollars, CO₂e, and water;
3. a monthly Lifecycle Statement arrives by email, archived and idempotent, showing what changed and what needs a decision;
4. every action can be recorded as an outcome; a realized-savings ledger and disposition proof are visible per business and across the portfolio;
5. all existing regression gates remain green, and each slice is logged in `docs/logs/improvement-tracker.md`.

That is the electricity: many small facts and steps, wired together, delivered as one current decision at the socket.

---

*Related docs: `docs/architecture/architecture-design.md` · `docs/product/improvement-regression-prompt.md` · `docs/product/ui-styling-prompt.md` · `docs/logs/improvement-tracker.md` · `docs/deploy/MASTER-deploy-playbook.md` · `resources/sources/index.html` (public citations).*
