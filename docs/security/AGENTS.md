# AGENTS.md — `docs/security/`

| File | What it is |
|---|---|
| `security-review-playbook.md` | How GLOW Ops prepares for and answers customer/vendor security reviews (CAIQ-Lite, SOC 2-style questionnaires, penetration-test requests, policy requests): data map, testing plan, policies, response templates. |
| `zero-trust-integration.md` | Zero Trust methodology (Microsoft Entra identity module) mapped to GLOW Ops in two directions — hardening our own control plane and becoming a device-health signal inside customer Entra Conditional Access. Current-state table, phased roadmap (ZT-1…ZT-3), deferred backlog reference. Created 2026-12-20, status planned/deferred. |
| `isolation-diagram-prompt.md` | Ready-to-paste master prompt + negative prompt + short/vector variants for generating the Business isolation architecture infographic (devices → HTTPS/TLS → request gate → RLS datastore → dashboards). Referenced by the inline SVG on `/security/tenant-isolation`. |

Privacy rule for this doc and any response built from it: use role names and role mailboxes only (`support@getglowop.com`), no individual names or personal accounts; redact names from screenshots/logs before sharing.

Related: `../architecture/architecture-design.md` (security/tenancy model), `../deploy/secrets-inventory.md`, `supabase/tests/rls_cross_tenant.sql`, root `security.html`, `security/tenant-isolation/index.html`.
