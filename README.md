# GLOW Ops (`getglowop`)

GLOW Ops is a device lifecycle intelligence SaaS: it scores Windows, macOS, Linux, and Intune-managed devices 0–100 (the **GLOW Score**) and turns fleet inventory into a **GLOW Op Report** (keep / repair / recycle).

This repo contains:

- the public marketing site (`*.html` at the repo root and the `features/`, `pricing/`, `why/`, `resources/`, `start/`, `security/`, `integrations/` page folders), and
- the live application service (`live/server.py`) that serves the customer console (`/app/`), the partner console (`/partner/`), the partner MCP endpoint (`/mcp`), JSON APIs (`/api/*`), and agent downloads.

**Production:** <https://getglowop.com> — Railway service `getglowop` (`Dockerfile` → `python live/server.py`).

| Piece | Where |
|---|---|
| Hosting | Railway (`railway.toml`, `Dockerfile`) |
| Database | Supabase Postgres project **GLOWOpsDB** (`DATABASE_URL`); migrations in `supabase/` |
| Human login | Clerk app **GLOW Ops** |
| Billing | Stripe subscriptions (`live/billing.py`) |
| Device agent | Python agent in `live/agent/`, built to EXE/MSI by GitHub Actions |
| Legal entity | Augmatic Holdings LLC |
| Repo | `AugmaticHoldings/getglowop` (branch `main`) |

## Run locally

```powershell
python live/server.py
```

Serves on <http://127.0.0.1:8787/> by default (`PORT` / `GLOWOPS_PORT` override it):

- `/app/` — customer dashboard console
- `/partner/` — partner console + MCP key management
- `/mcp` — partner MCP JSON-RPC endpoint
- `/api/health` — health/status check
- `/` — marketing site (served statically by the same process)

On Windows, `Start-GlowOps.bat` (mentioned in `live/README.md`) is the usual wrapper when present locally. Runtime Python dependencies are in `requirements.txt`; the backend is otherwise stdlib-first.

Run backend tests from the `live/` directory:

```powershell
cd live
python -m unittest discover -p "test_*.py"
```

## Documentation

All project documentation lives in [`docs/`](docs/AGENTS.md), organized by topic. Start with [`docs/architecture/architecture-design.md`](docs/architecture/architecture-design.md) — the design source of truth. The folder context files (`AGENTS.md` in each folder) explain what each directory contains.

## Repo map

| Path | What is here |
|---|---|
| `live/` | Python backend + APIs + agent + static console front-end |
| `live/static/` | Customer console (`/app/`) and partner console (`/partner/`) HTML/CSS/JS |
| `live/agent/` | Endpoint agent source, installers, release metadata |
| `supabase/` | Postgres migrations and RLS tests for GLOWOpsDB |
| `assets/` | Shared marketing-site images and animation scripts |
| `features/`, `pricing/`, `why/`, `resources/`, `start/`, `security/`, `integrations/`, `privacy/`, `terms/`, `support/` | Static marketing/policy pages, one folder per page |
| `scripts/` | Agent build helper, Entra/Intune bootstrap app script, WiX bitmap generator |
| `packaging/` | WiX MSI template and installer art for the Windows agent |
| `.github/workflows/` | CI release pipeline for the Windows agent |
| `docs/` | Architecture, deploy, product, security, business notes, and logs |
| `build/` | Local PyInstaller/WiX scratch output (not a source folder) |

See [`AGENTS.md`](AGENTS.md) for the agent-oriented guide and folder-by-folder context.
