# AGENTS.md — `supabase/migrations/`

Append-only SQL migrations for GLOWOpsDB. Apply in filename (timestamp) order. **Never edit an already-applied migration** — add a new timestamped file: `YYYYMMDDHHMMSS_NN_short_name.sql`.

| File | Purpose |
|---|---|
| `20261124120000_01_init.sql` | Migration 1 — init tables, enrollment hashes, first RLS skeleton |
| `20261124230000_02_memberships.sql` | Migration 2 — memberships and invitations |
| `20261126140000_03_rls.sql` | Migration 3 — install id, Clerk membership RLS policies, hidden secrets |
| `20261128150000_04_agent_policy_jobs.sql` | Migration 4 — per-business agent policy & script jobs |
| `20261128180000_05_device_groups.sql` | Migration 5 — logical device groups for one business |
| `20261129020000_06_intune_app.sql` | Migration 6 — per-business Intune/Graph app registration |
| `20261129120000_07_partner_logo.sql` | Migration 7 — partner logo |
| `20261129180000_08_business_logos.sql` | Migration 8 — business/account logo |
| `20261201120000_09_partner_brand_name.sql` | Migration 9 — partner console brand name |
| `20261201133000_10_device_checkin.sql` | Migration 10 — device check-in row updates |
| `20261201140000_11_agent_auto_update.sql` | Migration 11 — agent auto-update switches |
| `20261201160000_12_auto_update_on.sql` | Migration 12 — auto updates stay on |
| `20261201170000_13_billing_license.sql` | Migration 13 — Stripe billing/license fields on partners |
| `20261201180000_14_platform_admin.sql` | Migration 14 — platform admin accounts |
| `20261203010000_12_free_use_requests.sql` | Free-use license survey applications (file prefix says 12 but timestamp sorts after 14) |
| `20261208090000_15_saved_reports.sql` | Migration 15 — saved GLOW reports |
| `20261212020000_16_trial_reminders.sql` | Migration 16 — day-10 and final-day trial reminder stamps |
| `20261215090000_17_mcp_key_scopes.sql` | Migration 17 — MCP key permission scope + account scope |
| `20261215120000_18_runtime_tables.sql` | Migration 18 — tables previously created lazily at runtime |
| `20261215150000_19_enrollment_key_limits.sql` | Migration 19 — join key device limits (0 = unlimited, 1 = one-time, N = max devices) |

Note: README rebuild order mentions only 01–05 because it predates the rest; verify the applied state in GLOWOpsDB before running anything.
