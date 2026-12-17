# AGENTS.md — `supabase/tests/`

- `rls_cross_tenant.sql` — manual RLS isolation test. Run in the Supabase SQL editor as `postgres`; the transaction rolls back. Expects `biz_a` count = 1, `biz_b` count = 0, and selecting `secret_hash` to fail (proving one Clerk user cannot read another business's rows).
