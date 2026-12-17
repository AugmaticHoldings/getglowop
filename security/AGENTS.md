# AGENTS.md — `security/`

Public marketing pages about security.

- `tenant-isolation/index.html` — **Tenant isolation** page (`/security/tenant-isolation`): explains per-business isolation and encrypted inventory. Linked from the site nav "Product → Security".

Related docs/code: `docs/architecture/architecture-design.md` (security/tenancy design), `docs/security/security-review-playbook.md` (customer security reviews), `supabase/migrations/03_rls.sql` + `supabase/tests/rls_cross_tenant.sql` (RLS), root `security.html` (standalone/related page).
