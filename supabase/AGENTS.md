# AGENTS.md — `supabase/`

Postgres schema for **GLOWOpsDB** (Supabase project ref `goxottatihejvzakhdho`, region `us-east-2`), used by the live app through `DATABASE_URL` (`live/pgstore.py`). Clerk is the human auth provider; Supabase Auth stays off for partners.

| Path | What is here |
|---|---|
| `migrations/` | Append-only SQL migrations (20 files, numbered 01–19 plus an extra `12_free_use_requests`). See `migrations/AGENTS.md` for the per-file list. |
| `tests/rls_cross_tenant.sql` | Manual RLS isolation test (runs in SQL editor as postgres, rolls back). See `tests/AGENTS.md`. |
| `README.md` | Project connection/rebuild notes. **Older than the current migration set** — its rebuild table was written when migrations 01–05 existed; see `migrations/AGENTS.md` for the current list and add a note here if you refresh it. |

## Rules

- One GLOW Ops schema — never import Cresculus tables; never connect the Cresculus production Supabase project.
- Migrations are append-only: never edit a file after it has been applied. Add the next timestamped file under `migrations/` (`YYYYMMDDHHMMSS_NN_short.sql`).
- RLS stays on. Isolation key is `business_id` (`biz_`); `partners.clerk_user_id` holds the Clerk `sub` that policies trust.
- Don't run rebuild SQL blindly — check what is already applied in GLOWOpsDB first. The Railway Python role currently bypasses RLS, so Python-side membership checks remain mandatory.
- Secrets stay in Railway env vars; never commit `.env` values.
