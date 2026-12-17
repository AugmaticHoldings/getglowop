# GLOW Ops — Console overhaul implementation prompt

Scope: partner console (`live/static/partner.html`, `partner.js`, `partner.css`, `sky-shell.css`) plus report/alerts modules. Customer console (`index.html`, `app.js`) is not changed.

## 1. Remove Feature Roadmap from Overview
- Delete the `<section class="sky-card coming-soon-card">` block inside `#pviewOverview` (partner.html). The roadmap stays as its own page under the "Feature Roadmap" nav item.

## 2. Deployments page — partner-level mint + enrollment methods
- **Fix bug:** the "Deploy" buttons in the "Deploy by business" table (`#enrollDeployBody`) have no click handler, so they do nothing. Add a delegated `data-deploy` handler that calls `openDeploy(id)` (same dialog used from Accounts).
- Relabel the deploy dialog to "Partner level · Deployments" (kicker + `setPartnerLevel`), and update the lede so it reads as a partner-level mint for that business. Mint key + Intune/RMM/Installer channels already live in that dialog.

## 3. Feature Roadmap — add IME log item
- Add roadmap card #16: tag "Deploy", title "IME log troubleshooting", description "The AI Agent reads IME logs to pinpoint what failed when deploying apps." Update "Planned · 15 features" → "16 features".

## 4. Analytics — modular + settings-nav clarity
- Add a portfolio aggregate strip at the top of `#pviewAnalyze` (accounts, devices, avg GLOW, ghosts, repair) computed from the per-business summaries already fetched.
- Add a search input to filter business cards (find one account quickly).
- Rename the per-card "Settings" button to "Account settings" — it intentionally links to the account-level (customer console) settings; the label now says so. Partner-level Settings stays on the sidebar.

## 5. Reporting — more data types
- Add "Water saved (gallons)" to the report summary line (report.js `kpiLine` + plain-text) using `summary.glowOpGallons`.
- Add a "Water saved" report template (report-library.js) alongside the existing "Carbon and water" template.

## 6. Alerts — more interfaces
- Add two channel kinds: `slack` and `teams` (incoming-webhook based).
- Backend (alerts.py): extend `KINDS`, `_check_config` (just an https URL), and `_send_psa` to POST a `{"text": ...}` payload.
- Frontend (partner.html): add Slack / Microsoft Teams options to the `#chanKind` select; (partner.js): add `slack` / `teams` field blocks (single "Webhook URL").

## Guardrails
- No backend schema changes beyond the new channel kinds (they reuse `alert_channels.config_json`).
- No changes to the customer console.
- Bump `partner.js?v=` / `partner.css?v=` / `sky-shell.css?v=` cache versions.
- Run `node --check` on changed JS and `python -m py_compile` on changed Python.
- Commit + push to `main`.
