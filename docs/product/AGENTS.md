# AGENTS.md — `docs/product/`

Product-facing integration and workflow docs/prompts.

| File | What it is |
|---|---|
| `mcp-connect.md` | Customer-facing instructions for connecting an AI agent to the read-only partner MCP endpoint (`https://getglowop.com/mcp`, Bearer `gow_mcp_…`). |
| `partner-mcp.md` | Partner MCP design: isolation model, endpoints (`/partner/`, `/mcp`), tool list, security notes. Some auth-era details are older than current production (Clerk); trust `../architecture/architecture-design.md` for current auth. |
| `device-join-keys.md` | Agent enrollment / join-key behavior (scope, expiry, revocation) and install UX for one PC, Intune, SCCM/RMM. |
| `implementation-prompt.md` | Console overhaul implementation prompt (partner console, report/alerts modules). |
| `ui-styling-prompt.md` | UI styling QA prompt / tone baseline for the customer console. |
| `improvement-regression-prompt.md` | Repeatable prompt for improving layout + features with regression gates (references architecture §19 and the UI styling baseline). |
| `build-plan.md` | Complete GLOW Ops build plan: the lifecycle process rail (P0–P8), where the B1–B6 builds land, migration/surface maps, sequence, peer-reviewed/standards basis, and regression gates. |

The improvement program's status log lives in `../logs/improvement-tracker.md`.

Related code: `live/mcp_protocol.py`, `live/enrollment.py`, `live/agent/`, `live/static/partner.*`, `live/static/index.html`, `live/static/app.js`.
