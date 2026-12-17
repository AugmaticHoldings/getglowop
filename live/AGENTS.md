# AGENTS.md — `live/`

The live GLOW Ops application — a stdlib Python HTTP server plus domain modules, endpoint agent, and console front-end. Entry point: `python live/server.py` (default port `8787`; env `PORT` / `GLOWOPS_PORT`).

## Layout

| Path | What is here |
|---|---|
| `server.py` | Main HTTP handler + router. Serves `/app/` (customer console), `/partner/` (partner console), `/demo/`, `/admin/`, `/mcp` (partner MCP JSON-RPC), `/api/*`, `/download/*`, agent installers, and the static marketing site from the repo root (`MARKETING_ROOT`). |
| `db.py` | SQLite inventory/scoring data layer used for the local/lab database (`live/data/glowops.db`, gitignored). |
| `pgstore.py` | Postgres connection for GLOWOpsDB (`DATABASE_URL`); also imports SQLite bootstrap data when present. Production does not store fleet data on disk. |
| `clerk_auth.py` | Clerk JWT verification for the dedicated GLOW Ops Clerk app. |
| `partners.py` | Partner accounts, sessions, MCP API keys, per-partner isolation. |
| `rbac.py` | Tenant RBAC: memberships, invitations, permission checks. |
| `billing.py`, `billing_sync.py`, `trial_reminders.py`, `free_use_requests.py` | Stripe partner billing, device quantity sync, trial reminder emails, free-use survey/licensing. |
| `enrollment.py`, `agent_checkin.py`, `agent_policy.py`, `agent_release.py`, `fetch_agent_release.py` | Device join/enrollment keys, device check-ins, per-business agent policy & jobs, Windows agent release/auto-update helpers. |
| `intune_graph.py`, `graph_map.py`, `deploy_kits.py` | Intune/Graph integration (one GLOW Ops app registration), mapping Graph/collector shapes to inventory rows, per-business deploy packages (Intune `.intunewin`, RMM script, one-click installer) and offboarding kits (`Uninstall.ps1`, macOS/Linux offboarders). |
| `offboarding.py` | Per-business onboarding visibility (device channel/source + join key) and device retirement (`offboarding_view`, `offboard_devices`) backing Deployments → Active devices / Offboarding. |
| `score.py`, `graph_map.py`, `repair_map.py`, `saved_reports.py`, `alerts.py` | GLOW Score scoring (ported from Go Live Device Lifecycle Advisor), inventory mapping, repair-shop lookup, saved report definitions, fleet alert conditions. |
| `mcp_protocol.py` | Partner MCP tool surface and JSON-RPC handling, scoped by partner MCP key. |
| `device_groups.py`, `mail_settings.py`, `support_inbox.py`, `account_mfa.py`, `partner_logo.py` | Logical device groups, partner outgoing mail settings, support inbox → `support@getglowop.com`, email MFA for password changes, partner/account logo bytes. |
| `static/` | Console HTML/CSS/JS (see `static/AGENTS.md`). |
| `agent/` | Windows/macOS/Linux endpoint agent (see `agent/AGENTS.md`). |
| `bootstrap/` | Seed SQLite database for local lab (see `bootstrap/AGENTS.md`). |
| `data/` | Gitignored local runtime SQLite data directory. |
| `test_*.py` | Unit/regression tests (unittest). |
| `requirements.txt` | Runtime dependencies (`PyJWT[crypto]`, `psycopg[binary]`). |
| `README.md` | Older local-demo run/API notes — route details in `server.py` are authoritative. |

## Run and test

```powershell
python live/server.py                 # from repo root, serves http://127.0.0.1:8787/
cd live; python -m unittest discover -p "test_*.py"
```

## Conventions and gotchas

- Keep the server stdlib-first; new third-party deps must be added to `requirements.txt`.
- Marketing pages and console pages are served as-is — no bundler.
- Production requires `DATABASE_URL`; local lab falls back to SQLite bootstrap. `GLOWOPS_SEED_DEMO` is ignored when `DATABASE_URL` is set.
- Never commit secrets or `.env*`; values live in Railway variables.
- `live/server.py` serves static HTML with `no-store` and cache-busts assets with `?v=` query strings in HTML.
- Non-ASCII/marketing routes are read from the repo root (`ROOT.parent`) when available.
