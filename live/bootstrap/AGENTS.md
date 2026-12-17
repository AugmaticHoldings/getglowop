# AGENTS.md — `live/bootstrap/`

- `glowops.db` — tracked seed SQLite database for the local lab/demo. When `DATABASE_URL` is unset, `live/server.py` chooses `live/bootstrap/glowops.db` (falling back to `live/data/glowops.db`, which is gitignored) as the local SQLite store.

Do not put real customer data here; production stores fleet data in Supabase Postgres. `pgstore.import_sqlite_if_present` is a separate one-time migration path that imports an old Railway volume SQLite file (`GLOWOPS_DATA` or `/data/glowops.db`) into Supabase, not this seed file.
