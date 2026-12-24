# AGENTS.md — `security/`

Public marketing pages about security.

- `tenant-isolation/index.html` — **Security & tenant isolation** page (`/security/tenant-isolation`): the end-to-end security explainer with two infographics (device-to-dashboard journey, and the Business isolation architecture diagram rendered as an inline vector SVG with `business_id` / RLS boundary / blocked-request flow), what the agent reads vs. never reads, the six promises, the security review CTA, and a **Compliance & providers** section (honest not-yet-certified status + provider attestations last verified 2026-12-24). Linked from the top site nav "Security" (`site-nav.js`). Standalone copies of the diagram live at `/assets/security-isolation-infographic.svg` and `.png`; the generation prompt is `docs/security/isolation-diagram-prompt.md`.

Related docs/code: `docs/architecture/architecture-design.md` (security/tenancy design), `docs/security/security-review-playbook.md` (customer security reviews), `supabase/migrations/03_rls.sql` + `supabase/tests/rls_cross_tenant.sql` (RLS), root `security.html` (standalone/related page).
