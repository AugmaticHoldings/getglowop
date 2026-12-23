# AGENTS.md — `getglowop` repo context

Agent-facing map for this repository. Every folder with code or docs has its own `AGENTS.md` explaining what is inside; read the one for the folder you are changing.

## What this repo is

GLOW Ops (getglowop.com) — a device lifecycle intelligence SaaS. It scores managed devices 0–100 (GLOW Score) and produces a GLOW Op Report (keep / repair / recycle).

Two halves live in one repo:

1. **Marketing site** — static HTML pages at the repo root (`index.html`, `how.html`, `why.html`, `cases.html`, `report.html`, `dashboard.html`, `deploy.html`, `calculator.html`, `security.html`, `sources.html`, `tax.html`, `trial.html`, `demo.html`, `early.html`, `network.html`) plus folder-per-page routes under `features/`, `integrations/`, `pricing/`, `privacy/`, `resources/`, `security/`, `start/`, `support/`, `terms/`, `why/`. Shared chrome: `site.css`, `site-nav.css`, `site-nav.js`, `site-motion.js`, `site-foot.js`, plus the Kinetic × Scandinavian layer `kinetic.css` + `site-kinetic.js` (loaded last on every nav page: scroll reveals, counters, progress bar, page relay, journey "Next" strip, impact color accents). No build step.
2. **Live app** — `live/server.py` (stdlib Python HTTP server, Dockerfile → Railway). Serves `/app/` (customer console), `/partner/` (partner console), `/demo/`, `/admin/`, `/mcp` (partner MCP JSON-RPC), `/api/*`, `/download/*`, and the static marketing files.

Production data is Supabase Postgres (`GLOWOpsDB`, `DATABASE_URL`); the local lab falls back to SQLite (`live/bootstrap/glowops.db` → `live/data/glowops.db`, gitignored). Human auth is Clerk (dedicated GLOW Ops app); billing is Stripe. Runtime deps: `PyJWT[crypto]`, `psycopg[binary]` (`requirements.txt`).

## Documentation — read in this order

Docs live in `docs/` (see `docs/AGENTS.md` for the full index):

1. `docs/architecture/architecture-design.md` — **design source of truth** for product, infra, and feature work.
2. `docs/architecture/production-architecture.md` — short "what runs where" reminder.
3. `docs/deploy/MASTER-deploy-playbook.md` — full rebuild/deploy/env checklist.
4. `docs/deploy/secrets-inventory.md` — where secrets live and how to rotate (never contains values).
5. `docs/logs/setup-log.md` — chronological record of what was actually done.
6. `docs/product/build-plan.md` — complete build plan: process rail (P0–P8), the B1–B6 slices and where each lands, migrations, surfaces, peer-reviewed/standards basis, and regression gates.

If docs conflict, **`docs/architecture/architecture-design.md` wins** — update the stale doc rather than trusting it. The setup log and some older docs describe earlier states (e.g. local SQLite demo, pre-Clerk auth); verify against current code or the live `/api/health`.

## Folder map

| Folder | Context file | Contents |
|---|---|---|
| `.github/` | `.github/AGENTS.md` | GitHub Actions release workflow for the Windows agent |
| `assets/` | `assets/AGENTS.md` | Shared marketing images + eye animation scripts |
| `docs/` | `docs/AGENTS.md` | Organized documentation by category |
| `electric/` | `electric/AGENTS.md` | Standalone "electricity" concept marketing page — brand-new CSS, no shared chrome, served at `/electric/` |
| `features/` | `features/AGENTS.md` | Feature/demo marketing pages |
| `integrations/` | `integrations/AGENTS.md` | Deployment & integrations marketing page |
| `live/` | `live/AGENTS.md` | Backend service, database layer, domain modules, tests |
| `live/agent/` | `live/agent/AGENTS.md` | Endpoint agent source, installer scripts, release metadata |
| `live/bootstrap/` | `live/bootstrap/AGENTS.md` | Seed SQLite database for local lab |
| `live/static/` | `live/static/AGENTS.md` | Customer + partner console front-end files |
| `live/static/receipts/` | `live/static/receipts/AGENTS.md` | Hosted receipt PDFs |
| `packaging/` | `packaging/AGENTS.md` | WiX MSI template + installer bitmaps/license |
| `explore/` | `explore/AGENTS.md` | Consolidated Explore page — facts + sources, market, calculator, savings (`/explore`) |
| `pricing/`, `privacy/`, `terms/`, `support/`, `why/`, `resources/`, `start/`, `security/` | per-folder `AGENTS.md` | Static marketing / policy pages |
| `scripts/` | `scripts/AGENTS.md` | Build + Entra bootstrap + bitmap helper scripts |
| `supabase/` | `supabase/AGENTS.md` | Postgres schema migrations + RLS tests |
| `build/` | — | Local PyInstaller/WiX scratch output; do not commit |

Root-level configs: `Dockerfile` (production image; fetches the matching agent release at build time), `railway.toml` (Docker builder + `/api/health` check), `nixpacks.toml` (alternate build config), `package.json` (static-serve helper only), `Collect-GlowOpsInventory.ps1` (one-shot Windows inventory collector CLI that writes `glowops-inventory.json`, no service installed), `.gitignore`, `.env.railway-snapshot` (local-only key-name snapshot, gitignored — never commit or paste values).

## Commands

| Task | Command |
|---|---|
| Run app locally | `python live/server.py` → `http://127.0.0.1:8787/` |
| Run backend tests | `cd live; python -m unittest discover -p "test_*.py"` |
| Build agent locally (Windows) | `pwsh -File scripts/build-agent.ps1 [-Version x.y.z] [-CertPath ... -CertPassword ...]` |
| Release agent via CI | tag `v<live/agent/VERSION>` and push; see `.github/workflows/build-agent.yml` |
| Generate installer bitmaps | `python scripts/make-wix-bitmaps.py` → `packaging/wix-banner.bmp`, `wix-dialog.bmp` |
| Bootstrap Entra Intune app | `pwsh -File scripts/bootstrap-glowops-intune-app.ps1` (one-time, owner tenant) |

## Rules and gotchas

- **Secrets:** never put secret values, keys, SSNs, or full card/bank numbers in any tracked file or doc. `.env*` files are local-only; rotate anything exposed in chat (`docs/deploy/secrets-inventory.md`). `docs/product/partner-mcp.md` documents a demo partner credential — it is a local/demo value, do not treat it as production.
- **Migrations are append-only:** add a new timestamped file under `supabase/migrations/` (`YYYYMMDDHHMMSS_NN_short.sql`). Never edit an applied migration. RLS stays on; Clerk `sub` is the tenant identity claim.
- **Agent binaries are gitignored:** `live/agent/GlowOpsAgent.exe` and `.msi` are build artifacts. `live/agent/VERSION` + `SHA256` identify the release; the Dockerfile pulls the matching GitHub Release via `live/fetch_agent_release.py`.
- **No front-end build step:** HTML/CSS/JS are served as-is; static assets use `?v=` query strings for cache-busting. Match the existing styling system (`quiet-command.css`, `sky-shell.css`, `site.css`) rather than adding frameworks.
- **Marketing pages have two shapes:** root-level `*.html` files and folder pages (`<name>/index.html`). Some cover the same topic (e.g. `trial.html` vs `start/trial/index.html`, `calculator.html` vs `resources/screening-calculator/`); check which one is linked before editing.
- **Untracked local scratch:** `in` and `Recording 2026-12-10 212929.txt` at the repo root are untracked local files, not part of the site.
- **Always ship the newest version:** unless the user explicitly says to pin an older version, keep deployed apps and every download link, installer script, package, and doc pointer on the **newest release**. For the Windows agent the release checklist is: bump `live/agent/VERSION` + `VERSION` in `live/agent/agent.py` together, commit/push and tag `v<version>` (CI builds EXE + MSI), copy the release `SHA256` into `live/agent/SHA256` and download the matching `GlowOpsAgent.exe` + `.msi` into `live/agent/` (gitignored), push `main` so Railway rebuilds and fetches that release, then verify production `/download/GlowOpsAgent.exe` hash equals `live/agent/SHA256` and the new UI/API is live. Never leave a hardcoded old version in scripts, UI, or docs.
- **After finishing a repo-changing task:** commit the relevant files and push to `origin` on the current branch (workspace rule `.cursor/rules/push-after-each-task.mdc`). No force pushes to `main`, no secrets in commits.
- **Calendar reminders — use the existing API tool, don't forget:** to add/check events on Brandon's Google Calendar (`brandon.sardelli@gmail.com`), run `python gcal.py add --title "..." --date YYYY-MM-DD --reminder 540 --notes "..."` from `D:\Augmatic Holdings LLC\Tools\google-calendar` (service-account auth, no browser, no `.ics`, no Outlook). Verify with `python gcal.py list --days 14 --max 100`. Full doc: `D:\Augmatic Holdings LLC\Processes\01-google-calendar.md`; rule: `.cursor/rules/google-calendar-reminders.mdc`.
