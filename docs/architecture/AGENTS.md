# AGENTS.md — `docs/architecture/`

Design and runtime topology docs.

| File | What it is |
|---|---|
| `architecture-design.md` | **Complete architecture design — source of truth** for product, infra, tenancy, surfaces, scoring, integrations, environment catalog, and leverage backlog (§19). Verified against live `/api/health` and code on 2026-12-06. Prefer this file when any other doc disagrees, then fix the other doc. |
| `production-architecture.md` | Short "what runs where" reminder (Railway service, Clerk app, Supabase project, domain). Older/summary material; check against `architecture-design.md` and live `/api/health`. |

Related code: `live/server.py`, `live/pgstore.py`, `live/clerk_auth.py`, `live/billing.py`, `supabase/migrations/`, `Dockerfile`, `railway.toml`.
