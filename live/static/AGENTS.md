# AGENTS.md — `live/static/`

Front-end for the live app. `live/server.py` serves these files: customer console at `/app/` (and its assets under `/app/...`), partner console at `/partner/` (with sign-in/up/invite pages), report/books views, and related panels. No build step — plain HTML/CSS/JS, cache-busted with `?v=` query strings in the HTML.

## Customer console (`/app/`)

| File(s) | What it is |
|---|---|
| `index.html`, `app.js` | Customer devices dashboard shell and main app logic (Devices, Deployments, Agent, Settings; fleet summary, device groups, scoring). |
| `styles.css`, `tokens.css`, `quiet-command.css`, `sky-shell.css` | Shared design system / layout CSS for the customer console. |
| `kinetic-console.css`, `kinetic-console.js` | Kinetic × Scandinavian calm console skin, loaded last on `/app/`, `/partner/`, and the partner auth pages: warm paper canvas, hairline cards, lime/emerald/water accents, dark-mode pairing, scroll progress rail, view arrival stagger, soft metric count-ups, and bar fill-in (disabled under `prefers-reduced-motion`). |
| `theme.js` | Color theme handling (light/dark via `glowops-color-scheme`). |
| `report.js`, `report-library.js`, `report-library.css` | GLOW Op Report view and saved-report library UI. |
| `repair-map.js`, `repair-map.css` | Repair-shop map / lookup UI (backed by `/api/maps-config`, `/api/repair-shops`). |
| `help-panel.js`, `account-panel.js`, `glow-notify.js`, `glow-notify.css`, `eye.svg` | Help panel, account/security panel (MFA etc.), notification toasts, brand icon. |

## Partner console (`/partner/`)

| File(s) | What it is |
|---|---|
| `partner.html`, `partner.js`, `partner.css` | Partner dashboard: businesses/accounts, deployments, enrollment keys, MCP keys, billing, members/RBAC, admin/free-use, agent updates, mail settings, saved reports, alerts. |
| `partner-sign-in.html`, `partner-sign-up.html`, `partner-accept-invite.html`, `partner-sso-callback.html`, `partner-not-found.html` | Clerk-backed partner auth flow pages. |
| `clerk-partner.js` | Clerk client integration for partner sign-in/up/invite/SSO. |

## Other

| File(s) | What it is |
|---|---|
| `books.html`, `books.js` | "Augmatic Books" view (hosted bookkeeping UI shell). |
| `receipts/` | Hosted receipt PDFs (see `receipts/AGENTS.md`). |

Related backend: `live/server.py` (routes), `live/static` asset mapping, domain modules in `live/*.py`. Guidance for UI work: `docs/product/ui-styling-prompt.md` and `docs/product/improvement-regression-prompt.md`; design truth in `docs/architecture/architecture-design.md`.
