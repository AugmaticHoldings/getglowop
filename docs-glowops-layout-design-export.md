# GLOW Ops — Layout, Design & Architecture Export

**Status:** Reference export of the existing GLOW Ops application (read-only design/architecture notes)
**Date:** 2026-12-15
**Sources verified in repo:** `live/static/index.html`, `live/static/partner.html`, `live/static/tokens.css`, `live/static/styles.css`, `live/static/quiet-command.css`, `live/static/sky-shell.css`, `live/static/partner.css`, `site.css`, `site-nav.css`, `docs-architecture-design.md`, `docs-production-architecture.md`

> **Nothing in the existing GLOW Ops app was modified.** This file is a new design/architecture reference that documents how GLOW Ops is laid out and how its centralized multi-account dashboard is structured, so the same patterns can inform a new multi-tier product. GLOW Ops keys, Clerk app, Supabase project, Railway service, Stripe account, and domain are **not** to be reused.

---

## 1. Product at a glance

GLOW Ops is an MSP / partner SaaS for device lifecycle intelligence:

- Enroll customer device fleets with an agent or Microsoft Intune.
- Score each device 0–100 (**GLOW Score**) and assign a lifecycle call: **Keep, Repair, Redeploy, Refresh, Recycle, Ghost**.
- Quantify impact (**GLOW OP™**): avoided CO₂, water, and purchases.
- Manage many client businesses from a single centralized **Partner console**.
- Drill into any business for its own **Customer-level** console.
- Expose fleet data to partner AI tools over MCP.

### Centralized multi-account model

```text
GLOW Ops Partner (Clerk user, partner_id = clerk_{sub})
│
├── Business A (biz_…)  ──→  Customer console for A  (Devices, Groups, Reporting, Deployments, Agent, Settings)
├── Business B (biz_…)  ──→  Customer console for B
├── Business C (biz_…)  ──→  Customer console for C
└── … unlimited businesses under one partner/platform subscription
```

- The **partner** is the tenant/owner of a portfolio of `biz_…` businesses.
- Every business is an isolation boundary (`business_id`) and has its own fleet, groups, keys, settings, reports, and members.
- A partner can **switch scope** into any business they are allowed to see.
- Partners can invite **people** (Owner / Admin / Operator / Viewer) to a business.
- Platform **owners/admins** get an additional admin rail (all accounts, billing, free use, pricing, platform overview).

---

## 2. Information architecture & surfaces

### 2.1 Route / surface map

| Surface | Path | Audience | Purpose |
|---|---|---|---|
| Marketing site | `/`, `/features/*`, `/pricing/`, `/how.html`, `/resources/*`, `/why/*`, `/security/*`, `/support/`, `/privacy/`, `/terms/` | Public | Positioning, evidence, ROI calculator, conversion |
| Auth | `/partner/sign-in`, `/partner/sign-up`, `/partner/sso-callback`, `/partner/accept-invite` | Public / invited | Clerk sign-in/up, SSO callback, invite acceptance |
| Partner console (account level) | `/partner/` | Signed-in partner | Portfolio Overview, AI Assistant, Accounts, Deployments, Analytics, Reports, Repair Map, Alerts, Billing, Settings |
| Partner console (platform admin) | `/partner/` (admin rail) | Platform owners | Owner overview, all accounts, billing, free-use review, pricing |
| Business workspace | `/partner/?view=biz&business=biz_…` (rendered `pviewBiz`) | Partner + business members | Full management view for one account |
| Customer console | `/app/` | Business users / partner scope | Devices, Device groups, Reporting, Repair Map, Deployments, Agent Settings, Feature Roadmap, Settings |
| API | `/api/*` | App | JSON API for partner, fleet, agent, admin |
| MCP | `POST /mcp` | Partner AI tools | JSON-RPC tools (Bearer `gow_mcp_…`) |
| Agent downloads | `/download/*` | Devices / IT | EXE, MSI, scripts, Intune/ZIP packs |
| Health | `/api/health` | Ops | Deployment/readiness check |

### 2.2 Two consoles, one design language

| Aspect | Partner console | Customer console |
|---|---|---|
| DOM root | `#dashView.partner-dash.qc-shell.sky-app` | `body.shell.app-shell.qc-shell.qc-app.sky-app` |
| Left rail | `.side-nav.qc-rail` | `.app-side.qc-rail` |
| Main area | `.qc-main` → `.pane.main-pane` → `.pview` views | `.qc-main` → `.workspace` → `.view` sections |
| Scope | `data-console="account"` (partner rail) or `"admin"` (admin rail) | Single open business; `Switch account` control in rail |
| Context | "Partner level" + page title in context bar (mostly hidden on desktop; rail holds search) | "Account level" + page title; user bar, account, sign out, refresh |
| Navigation | Rail buttons with `data-pview` | Rail buttons with `data-view`; bottom nav on mobile |
| Shared shell | Clerk auth, light default + optional dark, scope switcher dialog, help panel, toasts, GLOW info modal | Same |

The **customer console is also embedded inside the partner experience** as the business workspace (`pviewBiz`), so a partner can manage an account without changing design systems. Both use the same CSS token set and shell components.

---

## 3. Visual design system

### 3.1 Brand feel

Friendly, smart, competent MSP/IT product. Calm, paper-like light canvas with high-contrast ink text and a single lime accent. Dense operational UI inside soft white cards. Direct professional copy. No playful gradients, no heavy shadows, no purple SaaS styling.

Tone cues from the UI:
- Kicker labels in mono uppercase (`.qc-level-kicker`, `.nav-kicker`, `.report-kicker`).
- Panel/card headings in tight bold sans.
- Short helper copy (`hint`) and status lines with `role="status"`.
- Explainers behind `i` info controls and a modal (`GLOW Score`, `GLOW OP`, CO₂, avoided purchases).

### 3.2 Color tokens (`live/static/tokens.css`)

**Light (default):**

| Token | Value | Use |
|---|---|---|
| `--bg` | `#edf1e8` | Page canvas (soft sage-gray) |
| `--bg-wash` | `#e3e9dc` | Wash/secondary background |
| `--surface` | `#ffffff` | Rail, cards, panels |
| `--surface-2` | `#e3e9dc` | Hover/inset |
| `--surface-sel` | `#f4f8c8` | Selected/hover accent surface |
| `--ink` | `#0d130b` | Primary text, strong borders, focus ring |
| `--ink-2` | `#39422f` | Secondary text |
| `--muted` | `#5a6650` | Hints, labels |
| `--line` | `#c9d2c0` | Hairlines |
| `--line-strong` | `#0d130b` | Strong rules/borders |
| `--accent` / `--lime` | `#bff747` | Lime action / brand accent |
| `--accent-ink` | `#0d130b` | Text on lime |
| `--accent-text` | `#4c7a06` | Accent text |
| `--accent-soft` | `#f4f8c8` | Selected nav background |
| `--amber` / `--amber-bg` | `#c98404` / `#fbf0d8` | Attention |
| `--red` / `--red-bg` | `#c03a2c` / `#fbe3df` | Risk/error |
| `--teal` / `--teal-bg` | `#0d7a72` / `#dcefed` | Informational |
| `--violet` / `--violet-bg` | `#5647a8` / `#eeeaff` | Secondary accent |
| `--recycle` / `--recycle-bg` | `#866748` / `#f4ebe3` | Recycle/decommission |
| Status | `--status-ok #2e7d4f`, `--status-warn #b86b00`, `--status-critical #b3261e` + tinted backgrounds | Health/status |
| Scope | `--scope-global #266677`, `--scope-account var(--sage)`, `--scope-customer #d6d2c4` | Scope cues |

**Dark (`html[data-theme="dark"]`):**

| Token | Value |
|---|---|
| `--bg` / `--bg-wash` | `#0e171b` / `#121e23` |
| `--surface` / `--surface-2` | `#17262c` / `#1e3038` |
| `--surface-sel` | `#234049` |
| `--ink` / `--ink-2` / `--muted` | `#e7f1f4` / `#b7c9d0` / `#8aa0a8` |
| `--line` / `--line-strong` | `#2a4048` / `#3d5a64` |
| `--accent` / `--accent-text` / `--accent-soft` | `#3d8ea3` / `#9ad4e3` / `#1c3a44` |
| Status ok/warn/critical | `#7dcea0` / `#e0a84a` / `#f0a097` + dark tinted backgrounds |

**Sky-shell card layer (current dashboard cards):** white `#fff` cards with `border-radius: 16px` and soft shadow `0 1px 2px rgba(16,24,40,.04), 0 8px 24px rgba(16,24,40,.045)`; KPI cards 118px tall; headings `#1c1f26`; labels `#8b919a`; green `#1f8a4c`; red `#d64545`; neutral delta pill `#eef1f4`. In sky-app, `.btn.lime` becomes a black pill (`border-radius: 999px; background:#111; color:#fff`) and `.btn.ghost` becomes a white pill with `1px solid #e4e6ea`.

**Marketing tokens (`site.css`):** paper `#EDF1E8`, ink `#0D130B`, lime `#BFF747`, lime-bright `#CFF95E`, lime-deep `#4C7A06`, amber `#D98E04`, red `#C93A32`, teal `#0E7C74`, plus hard offset border shadow `--shadow: 8px 8px 0 var(--ink)` (brutalist-receipt style on marketing panels, promo cards, dropdowns).

### 3.3 Typography

| Role | Family | Notes |
|---|---|---|
| UI / brand | **Archivo** (400–800) | Main headings and UI text; tight letter-spacing for titles |
| Mono / labels | **IBM Plex Mono** (or `--mono: "Roboto Mono"` in tokens) | Kickers, codes, timestamps, nav labels |
| Serif (legacy) | Newsreader | Token exists (`--serif`), not central to app chrome |
| Sky shell | `Inter, Archivo, sans-serif` stack | Current dashboard cards/KPIs |

Scale (`:root`):
`--text-xs .75rem`, `--text-s .8125rem`, `--text-m .9rem`, `--text-l 1.2rem`, `--text-xl 1.65rem`; `--lh 1.5`. KPI numbers are ~`1.7rem/1.05` weight 650, tight tracking. Page titles are `.page-title`. Card headings ~`0.98rem` weight 650. Hints ~`0.75–0.8rem`.

### 3.4 Spacing, radius, elevation, motion

- Space scale: `4, 8, 12, 16, 20, 24, 32px` (`--space-1..8`).
- Base control height: `--tap: 36px`; coarse pointer: `44px`.
- Radii: `--radius-s 8px`, `--radius-m 14px`, `--radius-l 18px`, `--radius-pill 999px`, `--card-radius 10px`; sky shell cards `16px`.
- Shadows: `--shadow-soft` tiny; `--shadow-float` large soft; `--lift` command-card lift; marketing `--shadow` hard 8px offset.
- Shell dimensions: `--topbar-h / --context-h 56px` (`--top 52px` legacy), `--rail-w 256px`, `--canvas-max 1200px`, `--qc-pad 24px`.
- Motion: `--ease cubic-bezier(0.2, 0, 0, 1)`, `--fast 140ms`, `--med 220ms`; disabled under `prefers-reduced-motion: reduce`.

### 3.5 Accessibility conventions

- Global focus ring: `outline: 2px solid var(--ink); outline-offset: -2px` (inset so scroll panes don't clip it). Dark: `--focus-ring: inset 0 0 0 2px #9ad4e3`.
- Pointer targets: desktop table/row actions ≥36px; coarse pointer ≥44px. Nav rows `min-height: 36px`; WCAG ≤24px minimum respected.
- `.sr-only` utility for screen-reader labels.
- Extensive ARIA: `aria-selected`, `aria-current`, `aria-pressed`, `aria-controls`, `aria-expanded`, `aria-live="polite"`, `role="status"`, `role="dialog"`, `aria-modal`, `role="listbox"/"option"`, accessible dialogs/close buttons, `title` and `aria-label` on icon buttons.
- `prefers-reduced-motion` shortens durations to 0.
- Light theme is locked for auth/setup/paywall (`data-setup-light="1"`); saved theme preference in `localStorage` key `glowops-color-scheme`.

---

## 4. Application shell layout

### 4.1 Desktop shell (both consoles)

```text
┌───────────────────────── 100dvh ─────────────────────────────────────────────┐
│ ┌─ Rail (256px, sticky) ─┐ ┌─ Main (1fr) ────────────────────────────────┐   │
│ │ Brand logo + theme btn  │ │ (optional dev strip)                         │   │
│ │ ─────────────────────── │ │ Context bar (56px, sticky)                  │   │
│ │ Search / Find account   │ │  [menu (mobile)] [kicker + page title]      │   │
│ │ Nav sections            │ │  [user / refresh / sign in]                 │   │
│ │  • Overview             │ │ ─────────────────────────────────────────── │   │
│ │  • Accounts             │ │ Scrollable canvas (16px padding, 6px inset) │   │
│ │  • Deployments (subnav) │ │  Page head: title + subtitle                │   │
│ │  • Analytics / Reports  │ │  KPI strip                                  │   │
│ │  • …                    │ │  Cards / tables / charts                    │   │
│ │ Nav foot (counts, health│ │                                             │   │
│ └─────────────────────────┘ └─────────────────────────────────────────────┘   │
└───────────────────────────────────────────────────────────────────────────────┘
```

CSS mechanics (`quiet-command.css`):

- `.qc-shell.partner-dash:not([hidden])`: `display: grid; grid-template-columns: var(--rail-w) minmax(0, 1fr); height: 100%; overflow: hidden; background: var(--canvas);`
- `.qc-app .app-frame`: same 2-column grid on a customer page, `height: 100dvh`.
- `.qc-main`: `display: grid; grid-template-rows: auto auto minmax(0, 1fr);` — dev strip row, context header row, flexible scroll row (prevents hidden header from stealing 1fr).
- `.qc-rail`: white surface, right hairline, vertical flex, `overflow-y: auto` nav list; brand block with eye logo (glowing lime halo), 1.35rem bold wordmark, theme toggle (32px square).
- Rail nav link states: transparent → hover `--surface-2` → selected `--accent-soft` with `inset 3px 0 0 var(--ink)` and bold text. Nested groups use `.rail-nav-group` with chevron (`rail-nav-parent::after`) and `.rail-nav-sub` / sublinks.
- Context bar `.qc-context`: sticky, 56px, `backdrop-filter: blur(8px)`, bottom hairline, kicker + page title on the left, user bar on the right. In the partner console, the desktop context header is hidden and the page title lives in each `pview`; the rail holds account search. In the customer app the context bar is visible (`Account level` kicker, page title, updated-ago, user, account, sign out, refresh, sign in link when signed out).
- Main canvas: `background: var(--canvas)`, 16px padding. Partner `.pview` stack: `display: grid` (or block per rules), `gap: 12px`, max width full, `overflow-y: auto`, 6px inset and 96px bottom padding to avoid clipping focus rings and bottom controls. Customer `.workspace`: `height: 100%; overflow: hidden; padding: 16px`, `.view` 6px padding.
- Scrollbars inside app panes are hidden (`scrollbar-width: none` + WebKit `display:none`) for a clean dashboard feel.
- Mobile: rail hidden below breakpoint (around 980/900px depending on CSS section); `.qc-menu` hamburger appears in context bar and opens the rail as drawer with `.qc-backdrop`; customer app switches to a **fixed bottom nav** (`bottom-nav`) with 7 items: Devices, Reporting, Repair Map, Feature Roadmap, Deployments, Agent Settings, Settings. Partner console rail becomes a drawer via `#qcMenu` (`aria-controls="partnerNav"`).

### 4.2 Console modes

| Mode | Root attribute | Rail shown |
|---|---|---|
| Partner account level | `#dashView[data-console="account"]` | `.account-rail` items |
| Platform admin | `#dashView[data-console="admin"]` | `.admin-rail` items, `.account-rail` hidden |
| Customer app | `body.qc-app` | `.app-side` rail (or bottom nav) |

CSS: `.partner-dash[data-console="admin"] .qc-rail-nav > .account-rail { display:none; }` and admin rail items reveal in admin mode.

---

## 5. Screen blueprints — Partner console (`/partner/`)

### 5.1 Rail navigation

**Account rail (partner level):**
Find account (scope switcher trigger) → Overview → AI Assistant → Accounts → Deployments (parent) with subnav Deploy, Minted Keys (with count badge) → Analytics → Reports → Repair Map → Alerts → Billing → Settings → rail foot: Feature Roadmap, Submit a feature request, Help & support. Rail foot also shows Accounts count and API keys count plus service status (`Checking service…` / health indicator).

**Admin rail (platform owners):**
Overview → Accounts (all) → Billing → Settings → Free use → Pricing (+ shared rail foot).

Every item is an icon (16px inline SVG stroke 1.8, round caps) + label. Icons are simple outline glyphs.

### 5.2 Overview (portfolio dashboard)

Purpose: one glance across every business — score, risk, next action.

Layout:
1. **Page header** (`.page-head.sky-metrics-head`): title "Overview", subtitle "One glance at every business — score, risk, and what to do next."
2. **KPI strip** (`.overview-metrics`, 5 metric cards in a row):
   - **Accounts** (button → Accounts view; "Client businesses")
   - **Devices** ("Enrolled")
   - **Average GLOW** (`.overview-glow`, info tooltip explaining GLOW Score)
   - **At risk** (`.is-warn`, red number; button scrolls to risk)
   - **Healthy** (`.is-ok`, green; "Keep")
   Each card: top row label + delta chip (`.sky-delta`), big number, bottom helper. 118px tall sky cards.
3. **Next-step callout** (`.accounts-next.overview-next`, hidden until needed): title, body, action buttons.
4. **Middle row** (`.sky-overview-mid`, grid `1.65fr / 0.9fr`):
   - **Lifecycle Management card** (`.sky-card`): head with "Keep / Repair" stat pair on the right; horizontal bar breakdown (`.sky-hbars`) of calls.
   - (second column reserved/used by paired cards where present).
5. **Bottom row** (`.sky-overview-bot`, grid `0.7fr / 1.15fr / 1.05fr`):
   - **Deployment Types** card with "Deploy" text link, list of deployment rows, footer "Total enrolled".
   - **At risk** card with risk list (body max-height 220px, scrolls).
   - **Accounts** card with "View all" link, a mini list with header `Account | Devices | GLOW` (`.sky-region-head`, `.sky-region-row`), rows link to accounts.

Responsive: below 1100px, KPI strip and overview rows collapse to 2 columns; header stacks.

### 5.3 AI Assistant

Page header with "New chat" ghost button; history strip; chat page (`.sky-assist-page`): chat log + composer form (`.sky-composer` with input "How can I help you?", "AI Assistant" mark, send ↑ button).

### 5.4 Accounts (portfolio table)

Page header: "Accounts" — "Manage your client businesses. Click any row to open its fleet lifecycle, or deploy the agent to start collecting."

Toolbar (`.biz-toolbar.accounts-tools`, role="toolbar"):
- Search input (`Search accounts…`)
- Total accounts chip ("Total Account: N")
- Status filter: All statuses / Not deployed / Collecting / Report ready / Stale
- Sort: Name / Recent check-in / Devices / GLOW (low first) / Ghosts
- Group: No grouping / Group by status
- Shown hint

Body:
- `.biz-grid.biz-grid-table` — account table/grid; rows open the business workspace; row actions menu includes People, Deploy account, etc.
- Footer: `+ Add business` primary `.btn.lime.sky-acct-add-btn` (opens `#bizOnboard` dialog).
- Banner status strip (`#addBizBanner`) with optional "Go to Billing →" CTA when plan limits need attention.

**Add business dialog (`#bizOnboard.biz-onboard-dialog`)** — 3-step ceremony:
1. "Name the business"
2. "Deploy the agent"
3. "Ready when devices check in"

### 5.5 Business workspace (`pviewBiz`)

Container injected dynamically when a partner opens an account. It presents the account's own console (mirrors customer-level layout: account KPIs, lifecycle management, devices ledger, etc.) inside the partner shell with business context. Back navigation returns to Accounts.

### 5.6 Deployments → Deploy

Page header: "Deploy" — "Deploy agents per business. Mint a join key, then push Windows, macOS, Linux, Intune, or RMM."

- KPI summary strip (`.deploy-kpis.sky-acct-summary`) — deployment coverage counts.
- **Deploy by business** card (`.sky-card.sky-deploy-panel`):
  - Header with title, lede, and shown-count hint.
  - Toolbar: search accounts, status filter, sort ("Needs deploy first", Name, Most devices, Recent check-in).
  - Table (`.deploy-table`): columns Business | Devices | Status | Last check-in | Actions; pager (`.sky-pager`).
  - Row action opens **Deploy dialog** (`#deployDialog`).

**Deploy dialog** — channel nav (`.deploy-channels`): Windows, macOS, Linux, Intune, RMM, Device. Panels (`.deploy-card`) per channel:
- Join key minting (`#deployMintCard`) — expiry / one-time / device-limit policy, mint key, copy script.
- Intune (`#deployIntune`) — connect/sync/deploy.
- RMM.
- Device (`#deployMintCard` / `data-deploy-pane="device"`): "Join keys for this business".
- Plus dedicated ceremony/confirmation dialogs (`#intuneCeremony`, deploy confirmations).

### 5.7 Deployments → Minted Keys

Page header: "Minted Keys" — "Join keys minted from Deploy. Verify status, expiry, and uses across every business, then revoke a key to stop new joins."

- KPI summary strip (minted key metrics).
- **Join-key ledger** card: minted keys table with Limit column and visible Actions header; supports bulk select, revoke selected, remove selected (per recent commits).

### 5.8 Analytics

Page header "Global Analytics"; portfolio totals summary (`.sky-acct-summary.analyze-summary`), charts/metrics across all accounts.

### 5.9 Reports

Page header "Global Reports"; **Portfolio board pack** hero (`.report-hero`) with stats and actions, report library, report builder.

### 5.10 Repair Map

Injected mount host (`#pviewRepairMap`) rendering repair map workspace (`repair-map.css` / `repair-map.js`) scoped to the partner/portfolio.

### 5.11 Alerts

Page header "Global Alerts":
- **Condition** card (props-card): rule builder controls (metric, threshold, channel, etc.).
- **Ticket system** card: integration settings.
- **Saved conditions** card: list of saved rules.
- **Recent sends** card: delivery history.

### 5.12 Billing

Page header "Billing". Panels (`.bill-panel.qc-panel`):
- **Account snapshot** (`.bill-snapshot`)
- **Device licenses** (`#billLicensesPanel`): license counts / states
- **Pricing** (`.bill-pricing`): plan tiers, device bands
- **Card & invoices** (`#billManagePanel`): Stripe portal / checkout buttons
- **One-time keep offer** block (`.bill-keep-title`)

### 5.13 People (`?view=people` or from account → People)

Page header "People". Four numbered cards (`.people-card.qc-panel`):
1. Invite — email + role + send
2. Members — current members with role/revoke actions
3. Pending invites — outstanding invitations with revoke
4. Permission matrix — role → permissions readout

### 5.14 Settings

Page header "Settings". Stack of `.settings-section.props-card.qc-panel` cards:
- **Documentation** — links, agent packages, Intune docs panels (`partnerDocsAgentsTitle`, `partnerDocsIntuneTitle`).
- **Support ID** — partner ID to quote in support.
- **Global Agent Settings** — policy toggles.
- **Custom branding** — logo upload, brand name (rendered in rail logo/wordmark).
- **Connect to MCP** — MCP key management / config.
- **Email Notifications** — mail settings integration.
- **Service status** — health status links.

### 5.15 Platform admin views (`data-console="admin"`)

- **Overview**: Revenue mix, Device bands, Largest accounts (`.owner-card` / `.owner-card-wide`).
- **Billing**: How this is calculated; Accounts by billing state; Billable accounts table.
- **Pricing**: Plan at a glance; Quote; Device tiers.
- **Free use**: How free use works intro + requests board (`owner-card`) to approve/deny.
- **Accounts (admin)**: all accounts table with admin actions.

---

## 6. Screen blueprints — Customer console (`/app/`)

Open to one business at a time. Rail includes a **Switch account** control at the top (`#qcScope`, `aria-haspopup="dialog"`, `aria-controls="qcScopeDialog"`) showing "Switch account" + current business name, and a `Partner console` back link at the bottom. Top context bar shows kicker `Account level`, page title, updated-ago, user/account/sign out/refresh; health status in rail foot.

Rail sections: Devices → Device groups → Reporting → Repair Map → Deployments → Agent Settings → People (link to partner people view) → Feature Roadmap → Submit a feature request → Help & support → Settings → Partner console.

### 6.1 Devices (default view)

Layout:
1. **Account overview** (`#acctOverview.overview-page`):
   - KPI strip (`.overview-metrics`, 5 cards): **Devices** (Enrolled), **Average GLOW** (info popover, "Across enrolled devices"), **At risk** (Need attention, warn), **Healthy** (Keep, ok), **Repair** (Repair calls). Cards mirror the partner Overview.
   - Next-step callout (`#acctNext`).
   - `.sky-overview-mid`: **Lifecycle Management** card with Keep/Repair stat pair and horizontal call bars.
   - `.sky-overview-bot` (3 cards): **Deployment Types** (with "Deploy" link, types list, Total enrolled footer); **At risk** list; **Fleet impact** list (CO₂ on books, GLOW OP™, Water saved, Avoided purchases; each has info button opening explainer modal).
2. **All devices ledger** (`#fleetDevicesPane.pane.ledger.fleet-ledger`):
   - Head: title "All devices", live status dot + status text, pager (‹ 1 / N ›).
   - **Filters panel** (`.fleet-filters.qc-panel`): grid of labeled selects — Device group, Call (Keep/Repair/Redeploy/Refresh/Recycle/Ghost), GLOW (60–100 good / 40–59 attention / 0–39 act / No score), Age (<1, 1–3, 3–5, 5+, Unknown), Sync (<7d, 7–14d, 14–30d, 30+d, Never), Class, Manufacturer, Source, Compliance, Search. Actions: Clear filters + count hint.
   - **Device table** (`.table-fit` table, colgroup): Device | Call | GLOW Score (info button) | Age | Sync. Rows open device peek.
   - **Empty states** (`#empty`): filter-empty message, or empty-fleet guided connect cards grid: Microsoft Intune (Primary), Enroll agent (Windows), RMM script (RMM), Win32 pack (Bulk) — each a `.connect-card` with kicker, title, description, action label.
3. **Device peek dialog** (`#devicePeek.device-peek`): close button; device name, serial mono, model; detail rows Call, GLOW Score, Battery, Compliance, User, Groups; group add/remove controls; "why" rationale paragraph; action "Device record".
4. **Device record** (`#deviceRecord.pane.device-record`, hidden until opened): back "← Devices" button, pane label "Device record", title `#p-title`, and `.props-body` full property sheet (not a nav view).

### 6.2 Device groups

- Separate ledger view `#fleetGroupsPane` hidden until selected.
- Head: title "Device groups", live status, "+ New device group" `.btn.lime`.
- Inline creation form (`#groupNameForm`): name input + Create / Cancel.
- Group list (`.group-list`, `#groupCards`).
- **Group dialog** (`dialog#groupDialog.group-dialog`): header with Close; hint + Rename / Delete group actions; inline rename form; status line; body with devices in group (remove/rename/delete).

### 6.3 Reporting

- `.resources-fit` → `.resources-body`: page head "Reporting" + "Reports saved here belong to this account only."
- **Report hero** (`.report-hero`): kicker "GLOW Ops · Account report", title "Fleet lifecycle report", lede; stats grid (`.report-hero-stats`): Devices, Avg GLOW, Keep, Repair, Ghosts, GLOW OP.
- `#accountReportLibrary` (saved reports).
- **Report builder** (`.qc-panel.report-builder`): checkboxes for calls to include (Keep, Repair, Redeploy, Refresh, Recycle, Ghost); scope hint; actions Print PDF (`btn.lime`), Send (`btn.ghost`).
- **Fleet signal** panel (`.fleet-trend.qc-panel`): "Keep · repair · recycle and check-ins, last 30 days."; decision strip (4-col); trend chart (`#fleetTrendChart`).
- Bottom `.action-dock` with "← Devices".

### 6.4 Deployments

- Page head "Deployments" + subtitle.
- Subnav tabs (`.deploy-subnav`, mobile visible/used): Windows, macOS, Linux, Intune, RMM.
- Stat strip (`#deployStatStrip`).
- **Windows agent** panel (`.deploy-panel.qc-panel`): download table Name | Kind | Notes | action for `GlowOpsAgent.msi`, `GlowOpsAgent.exe`, `Open-GlowOpsAgent.cmd`, `GlowOpsAgent-Win32.zip`, `GlowOps-Mac.sh`, `GlowOps-Linux.sh` (filtered by OS tab).
- **Intune** panel: lede; actions Sign in with Microsoft / Connect / Sync devices / Collect logs.
- **RMM** panel: lede; CTA link "Get RMM script from Deploy"; hint about Partner Accounts → row menu → Deploy account → RMM script.
- Bottom action dock "← Devices".

### 6.5 Agent Settings

Page head "Agent Settings" + "What this business's agent collects and which policies are on."
- Policy panel (`.agent-section.qc-panel`): table Item | What it is | State | On, Save policy button, note status.
- Action dock "← Devices".

### 6.6 Repair Map

Mount host (`#customerRepairMapHost`) rendering the repair map module for this business.

### 6.7 Feature Roadmap

- Roadmap hero: kicker "Planned · 16 features", title "What this release adds", copy, CTA "Submit a feature request".
- Grid of 16 `.roadmap-card` items numbered 01–16, each with tag (Records/Repair/Retire/Refresh/Reports/Deploy), title, description.

### 6.8 Settings

Page head "Settings" + "Business name, time zone, export, and sign-in."
Cards (`.props-card.qc-panel`):
- **Business name** — hint, rename form (input + Save name, status hint).
- **Display time zone** — TZ select.
- **Export** — Download CSV, Download agent, People link.
- **Account** — sign-in hint, Sign in button, Partner console link.
- Action dock "← Devices".

---

## 7. Shared components & overlay inventory

### 7.1 Scope switcher (`#qcScopeDialog`)

- Trigger: rail "Switch account" button (customer) / "Find account" search in partner rail. Opens dialog (`qc-dialog`).
- Layout: header "Switch scope" + `Esc` kbd hint; search field (combobox, `aria-controls="qcScopeList"`); listbox of scopes/accounts with keyboard hints footer (`↑ ↓ move · Enter open · Esc close`).
- Purpose: central navigation across the partner's accounts or between portfolio and a business.

### 7.2 Deploy dialog (`#deployDialog`)

- Title "Business" contextual header, channel nav (`.deploy-channels`), per-channel cards (`deployMintCard` join key, `deployIntune`, `rmm`, `device` join-keys list). Includes minted key policy controls (expiry / one-time / device limit), copy/instructions, and existing join keys table.

### 7.3 Ceremony / onboarding dialogs

- **Add a client business** (`#bizOnboard`): 3 steps (name → deploy agent → ready when devices check in) with dialog header/submit footer.
- **Connecting Intune** (`#intuneCeremony`): step-by-step OAuth consent ceremony header/title/body.

### 7.4 Help & support panel (`#glowHelp`)

- Slide-over panel with header (back button optional, kicker "GLOW Ops", title "Help & support", close ×).
- Home: lede + 3 choices (Browse guides, Contact support, Request a feature).
- Guides/FAQ: `<details>` items (add account, deploy agent, agent security, trial, billing, Partner ID, invite people).
- Contact form: topic select, reply email, message, send button, status.
- Feature request form: reply email, feature request textarea, send.

### 7.5 GLOW info modal (`#glowInfoModal`)

- Backdrop button + modal card with header title and Close; panels for `score`, `op`, `co2`, `avoid` with detailed explainer copy and dynamic math lines.

### 7.6 Toast / notification system (`glow-notify.css/js`)

- Lightweight notifications for actions/status; consistent style with app tokens.

### 7.7 Component pattern catalog

| Pattern | Class / example | Structure |
|---|---|---|
| Page header | `.page-head` with `.page-title` + `.page-sub` | Left-aligned title/subtitle, optional right actions |
| KPI card | `.overview-metric` / `.sky-card` | Label row + delta chip, large number, helper; `.is-warn` red, `.is-ok` green, `.overview-glow` |
| Card / panel | `.sky-card`, `.qc-panel`, `.deploy-panel`, `.props-card`, `.people-card`, `.owner-card` | White surface, 16px radius (sky) / bordered card (qc), head + body |
| Metric strip | `.overview-metrics`, `.deploy-kpis`, `.sky-acct-summary` | Responsive grid of KPI cards/tiles |
| Table / ledger | `.table-fit table`, `.deploy-table`, `.res-dir`, `.biz-grid-table` | Table inside rounded card; horizontal fit wrapper; empty state |
| Filter toolbar | `.fleet-filters`, `.biz-toolbar`, `.deploy-tools` | Input + selects + clear + count hint |
| Buttons | `.btn.lime` (primary), `.btn.ghost` (secondary) | Pill in sky shell; lime/outline legacy; min 36px (44px coarse) |
| Text link action | `.overview-text-link` | Small inline action in card head |
| Stat pair | `.sky-stat-pair` | Label + large number, inline in card head |
| Horizontal bars | `.sky-hbars` / `.sky-hbar` | Label / bar / count grid |
| Bar/donut charts | `.sky-vbars`, `.sky-donut` | SVG + labels used in portfolio/metrics |
| List rows | `.sky-region-head` / `.sky-region-row` (3 cols), `.overview-biz-list` | Mini account/risk list |
| Empty state | `.fleet-empty`, `.connect-cards` | Guidance copy + connect/action cards |
| Dialog | `.qc-dialog`, `.group-dialog`, `.device-peek`, `.deploy-dialog` | Native `<dialog>` + custom card; focus + ARIA |
| Form field | `.settings-row`, label with hint, `.mono-label` | Label/input/save inline or stacked |
| Callout | `.accounts-next`, `.dev-strip` ("In development" note), `.sky-trial-banner` | Status strip/banner with message + actions |
| Info tooltip | `.sky-info-tip` / `.sky-info-pop`, `.glow-info` | Accessible info `i` control + popover/modal |
| Status dot | `.live`, `.qc-health[data-state]` | Small dot + status text |
| Roadmap card | `.roadmap-card` | Number, tag, title, description |

---

## 8. Marketing site layout (same brand, different mode)

- **Top navigation** (`site-nav.css`, sticky): dark ink `#0D130B` bar with 2px bottom border, wordmark with glowing eye dot, "In development" info disclosure, mono uppercase nav items with mega-menu dropdowns (01/02/03 column layout + promo card), right-side "Sign in" link and lime CTA button. Mobile ≤980px: brand left, "Menu" burger right, drawer nav with expandable mega sections.
- **Homepage**: full-bleed hero (`eye-stage`) with 3D eye visual, headline ("Keep an eye on device lifecycle. Reduce carbon spend."), CTA buttons, live device card; then sections: `#deploy` "Connect the tools you already run", `#evidence` "Factual Evidence", `#supply-chain` "Where the water and CO₂ come from", `#what-is-dli` "What is Device Lifecycle Intelligence?", `#score` "What is the GLOW Score and GLOW OP™?", `#doors` "How GLOW Ops works" (3 door cards), FAQ accordion.
- **Visual character**: paper background, ink outlines, hard offset shadows, lime highlights, mono uppercase kickers, flat receipt-like cards. Interactive cards translate (-2px,-2px) with 4px hard shadow on hover.
- **Landing/marketing subpages**: same `site.css` base with `.page-pad`, `.wrap`, sub-hero, `.doors` grids, pricing/trial/early-access start pages under `/start/*`, resources/facts, calculator, tax-and-spend, security/tenant-isolation, support, terms, privacy.

---

## 9. Auth & onboarding layout

- `partner-sign-in.html` / `partner-sign-up.html` / `partner-sso-callback.html`: light-locked (`data-setup-light="1"`), simplified top bar with wordmark + "Start free trial"; centered `.auth-stage` → `.auth-panel`: kicker "Partner console", title, lede (trial terms), Clerk mount with skeleton loader, error hint. Separate pages keep auth setup light even if dashboard is dark.
- `partner.html` pre-dashboard states: `#loginView` (login card with Clerk mount/legacy fallback), `#paywallView` (14-day trial checkout), `#unauthView` ("You're unauthorized", free-use application form with title/business survey).
- `partner-accept-invite.html` handles invite token acceptance; `partner-not-found.html` fallback.
- Clerk JS integration via `/app/clerk-partner.js`: public config from `/api/config/public`, mounts Clerk components into `#clerkMount`, redirects to `AFTER` (`/partner/` or next allowed path); handles SSO callback.

---

## 10. Information architecture & data architecture (how the dashboard works behind the UI)

### 10.1 Tenancy & identity model

| ID | Meaning | Role in UI |
|---|---|---|
| Clerk `sub` | Human identity; `partners.clerk_user_id` | Auth via Clerk JWT on `/api/partner/*` |
| `clerk_{sub}` | Partner primary key (`partners.id`) | Owner of portfolio in partner console |
| `biz_…` | Customer business/fleet ID | Isolation key on every device/business-scoped row; powers account switcher, business workspace, customer console |
| `ins_…` | Commercial install/organization quote unit (`installs`) | Billing/quote timeline, not the device partition |
| `gow_mcp_…` | Partner MCP API key | Hash stored at rest; scoped to assigned businesses |
| `partners.platform_admin` / owner emails | Platform operators | Enables `data-console="admin"` admin rail |

### 10.2 Core tables (Migrations 01+)

- **Identity & tenancy:** `partners`, `partner_businesses`, `business_memberships` (role: owner/admin/operator/viewer; revoked_at), `business_invitations` (email, role, token_hash, expires, accepted), `partner_sessions` (legacy), `installs`, `businesses`.
- **Fleet:** `devices`, `device_snapshots`, `device_groups`, `device_group_members`, `device_tokens`, `enrollment_keys` (join keys: key_prefix, secret hash, expiry, one-time/limit policy, uses), `mcp_keys`.
- **Agent:** `agent_policies`, `agent_jobs` / `agent_job_runs` (remote jobs disabled — `/api/agent/jobs` returns **410**).
- **Integrations:** `connections_intune`, `intune_app_credentials`, `intune_setup_tokens`.
- **Branding:** `partner_logos`, `business_logos`, `partners.brand_name`.
- **Alerts:** `alert_rules`, `alert_channels`, `alert_deliveries`.
- **Billing/admin:** `billing_device_counts`, `partners.billing_license`, `partners.platform_admin`, `free_use_requests`, saved reports, trial reminders.
- **Audit/ingest:** `ingest_events`, `agent_heartbeats`, `audit_events`.

### 10.3 Request flows

**Partner signs in and opens console:**
`/partner/sign-in` → Clerk session JWT → `Authorization: Bearer <jwt>` on `/api/partner/*` → `clerk_auth.verify_bearer_token` (JWKS) → `partners.ensure_clerk_partner` → `partner.id = clerk_{sub}` → memberships/business allowlist gate each `business_id`.

**Switching account:**
Scope dialog lists assigned businesses (partner allowlist / memberships) → selecting a business opens `/app/` or `pviewBiz` with `business_id` context → all API calls carry that business.

**Device enrollment:**
Join key + password → `POST /api/agent/join` → device token stored in `device_tokens` → heartbeat every 15m (`/api/agent/heartbeat`) + inventory every 6h (`/api/agent/inventory`) → policy pull; snapshots and devices updated; billing sync may adjust device quantity.

**Intune connect:**
Partner starts Intune setup → Microsoft Graph OAuth callback → `connections_intune` / credentials stored → sync maps Graph devices into business devices (phones/tablets via Intune only; no mobile agent).

**MCP read:**
AI tool → `POST /mcp` with `gow_mcp_…` bearer → `partner_from_mcp_key` → tool allowlist by assigned businesses → JSON-RPC result.

### 10.4 API surface (representative)

- **Partner:** `/api/partner/me`, `/login`, `/logout`, `/businesses`, `/portfolio`, `/billing`, `/billing/checkout`, `/billing/portal`, `/seats`, `/license`, `/keep-offer`, `/mcp-keys`, `/enrollment-keys`, `/members`, invitations, RBAC catalog, `/intune/*`, branding (logo/brand name), alerts, support, free-use, admin billing/free-use decide.
- **Fleet:** `/api/summary`, `/api/devices`, `/api/devices/{id}`, `/api/business`, `/api/device-groups`, `/api/export.csv`, `/api/trend`, `/api/logs`, `/api/ingest`, `/api/score`.
- **Agent:** `/api/agent/join`, `/heartbeat`, `/inventory`, `/policy` active; `/api/agent/jobs` 410.
- **MCP tools:** `glowops_list_businesses`, `glowops_fleet_summary`, `glowops_list_groups`, `glowops_list_devices`, `glowops_get_device`, `glowops_score_device`.

### 10.5 Security & isolation architecture

1. All fleet rows partitioned by `business_id`.
2. App-level allowlist: `partner_businesses` / `business_memberships`; `rbac.py` permission map:
   - `business.read` — all roles
   - `business.write` — owner/admin
   - `devices.read` — all
   - `devices.write` — owner/admin/operator
   - `enroll.manage` — owner/admin/operator
   - `members.read` — all
   - `members.manage` — owner/admin
   - `settings.mcp` / `connections.manage` / `invite.create` / `agent.manage` — owner/admin
3. MCP keys use the same business allowlist; foreign `business_id` refused.
4. Supabase RLS enabled and forced on tenant tables; helper functions read Clerk JWT `sub` (`glow_clerk_sub`, `glow_role_on`, `glow_is_member`); `anon` revoked. The Python backend connects with privileged `DATABASE_URL` session pooler and **must still check membership in code**.
5. Invitations: hashed tokens, expiry (14 days), accept matches email, role-based (cannot invite as owner — promoted later), viewers can read only, member revoke removes `partner_businesses` row + revokes membership, last-owner protection.
6. Secrets only in Railway env; never commit; `.env.railway-snapshot` treated as historical.
7. Agent remote script execution intentionally disabled (410).
8. Compliance narrative SOC 2-oriented access controls (see `partner-mcp.md`).

### 10.6 Runtime topology

| Piece | Where |
|---|---|
| Marketing + partner console + fleet UI + JSON API + MCP | One Railway service, `python live/server.py` (ThreadingHTTPServer) |
| Human auth | Clerk app **GLOW Ops** (JWKS, authorized parties) |
| Database | Supabase project **GLOWOpsDB** (`goxottatihejvzakhdho`, us-east-2), via session pooler URI (`aws-0-us-east-2.pooler.supabase.com:5432`) |
| Billing | Stripe (platform fee $59/mo incl. first 5 devices; graduated overage $0.30 / $0.18 / $0.12; 14-day trial with device cap 5; unlimited client businesses) |
| Integrations | Microsoft Graph / Intune, Resend SMTP for mail, Cloudflare DNS |
| Migrations | SQL files `supabase/migrations/` applied in timestamp order; app does not create production DDL on boot |
| Deploy | Dockerfile (Python 3.11-slim), `railway.toml` healthcheck `/api/health` |

Backend modules (design contracts): `server.py` router, `clerk_auth.py`, `partners.py`, `rbac.py`, `pgstore.py`/`db.py`, `enrollment.py`, `agent_checkin.py`, `agent_policy.py`, `agent_release.py`, `device_groups.py`, `score.py`, `billing.py`/`billing_sync.py`, `intune_graph.py`/`graph_map.py`, `mcp_protocol.py`, `alerts.py`, `support_inbox.py`, `free_use_requests.py`, `deploy_kits.py`, `partner_logo.py`, `saved_reports.py`, `repair_map.py`, `trial_reminders.py`.

---

## 11. File map for the UI

| File | Role |
|---|---|
| `live/static/index.html` | Customer console shell + all views + dialogs (Devices, Device groups, Reporting, Deployments, Agent, Roadmap, Settings, Help, Scope dialog, Info modal) |
| `live/static/partner.html` | Partner console shell + all `pview` views + deploy/onboard/Intune dialogs + Settings panels |
| `live/static/tokens.css` | Design tokens, light/dark themes, legacy aliases, spacing/radii/shadows/type |
| `live/static/styles.css` | Base shell (legacy topbar/app-side/workspace), bottom nav, responsive rules |
| `live/static/quiet-command.css` | Quiet Command shell for partner + customer consoles: rail, context bar, canvas, nav states, focus, scope dialog styles, component overrides, responsive |
| `live/static/sky-shell.css` | Sky dashboard cards/KPIs, overview grids, metrics, charts, deploy types, dark mode card styles, responsive |
| `live/static/partner.css` | Partner console styles, auth/paywall, login, people, billing, admin, older layout pieces |
| `live/static/partner.js` | Partner console behavior: views, account table, scope dialog, deploy dialog, billing, invites, settings, etc. |
| `live/static/app.js` | Customer console behavior: device overview, filters, table, groups, reporting, deployments, agent policy, settings, scope switch |
| `live/static/clerk-partner.js` | Clerk init, public config, sign-in/up mounts, redirect handling |
| `live/static/theme.js` | Light/dark toggle, `localStorage` key `glowops-color-scheme`, setup-light lock |
| `live/static/account-panel.js`, `report.js`, `report-library.js`, `repair-map.js`, `help-panel.js`, `quiet-command.js`, `glow-notify.js`, `theme.js` | Feature modules for account panel, reports, report library, repair map, help, shell interactions, notifications |
| `live/static/books.html` / `books.js` | Standalone embedded books/report view |
| `live/static/partner-sign-in.html`, `partner-sign-up.html`, `partner-sso-callback.html`, `partner-accept-invite.html`, `partner-not-found.html` | Auth & invite pages (light-locked) |
| `live/static/glow-notify.css`, `report-library.css`, `repair-map.css` | Notifications, report library, repair map styling |
| `site.css`, `site-nav.css`, `site-nav.js`, `site-motion.js`, `site-foot.js` | Marketing site design system, sticky dark nav, mega menus, hero/motion |
| `index.html`, `how.html`, `features/*`, `pricing/*`, `resources/*`, `start/*`, `why/*`, `security/*`, `support/*`, `privacy/*`, `terms/*` | Marketing pages |
| `assets/eye-brand-glow.png`, `assets/eye-3d.js`, `assets/eye-companion.js`, `eye.svg`, `glowops-app-logo.png`, `glowops-mark.png` | Eye brand mark, 3D hero visual, companion, icons |

---

## 12. Reusable layout lessons for a multi-tier church platform

The GlowOps pattern maps cleanly to **Organization → Vision(s)**:

| GLOW Ops pattern | Church platform equivalent |
|---|---|
| Partner console (portfolio of `biz_…`) | Organization console (portfolio of `vis_…` visions) |
| Accounts table + Add business ceremony | Visions table + Add vision wizard |
| Partner → Account drill-down (`pviewBiz`) | Organization provider → Vision workspace drill-down |
| Scope switcher ("Switch account" / "Find account") | Scope switcher ("Switch vision" / "Find vision") |
| Partner-level providers | `org_owner` / `org_provider` / `org_auditor` |
| Business members (Owner/Admin/Operator/Viewer) + invitations | Vision members + **Guest** role with module scope grants & expiry |
| Business console `/app/` | Vision workspace `/app/{vision-slug}/` |
| Shared shell: 256px rail, 56px sticky context bar, 16px canvas, white cards, lime accent, light+dark | Reuse the same layout system |
| Two-tier domain (partner → business) | Two-tier customer tenancy (organization → vision) plus platform operator layer |

What changes for the church platform (per `docs-church-enterprise-design.md`):

- Add `organizations` (root tenant) and make `visions` children with `org_id`.
- Organization provider is a first-class org role (not a membership on each child) and must see a provider context banner when managing a vision.
- Guest access is always vision-scoped, module-scoped (`read`/`write`), and expiring; invitations require verified email match and hashed single-use tokens.
- RLS helpers expand to `app_org_role`, `app_vision_role`, `app_is_org_provider`, and `app_vision_can(vision_id, module, level)`.
- Billing stays on the organization; provider seats, vision limits, guest caps, and audit retention are plan entitlements.
- No reuse of GlowOps Clerk/Supabase/Railway/Stripe/domain.

---

## 13. Design QA checklist (from existing UI conventions)

- [ ] Rail/topbar/canvas follow the 256px + 56px + 16px shell grid; mobile switches to drawer + bottom nav where applicable.
- [ ] Every major block reads as a white rounded card on the canvas (`16px` radius sky style) with clear title hierarchy (page title → card title → content → hint).
- [ ] KPI strip uses consistent card anatomy: label + delta + big number + helper; warn red, ok green.
- [ ] Tables sit inside cards with `table-fit` overflow handling; empty states guide the next action (not blank).
- [ ] Buttons: primary = `.btn.lime` (pill in sky), secondary = `.btn.ghost`; ≥36px desktop, ≥44px coarse pointer.
- [ ] Focus states visible via inset 2px ink ring; no clipped outlines in scroll panes.
- [ ] Light and dark themes both pass contrast; auth/setup pages remain light.
- [ ] Dialogs use native `<dialog>`/ARIA modal with close controls and Escape; info explainers accessible from `i` controls.
- [ ] Status/feedback uses `role="status"` / `aria-live` without layout shift.
- [ ] Copy stays direct, professional, sentence case, no filler.
