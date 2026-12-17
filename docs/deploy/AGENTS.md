# AGENTS.md — `docs/deploy/`

Deployment, auth, secrets, and vendor-operations docs. For a full rebuild start with `MASTER-deploy-playbook.md`; for architecture truth see `../architecture/architecture-design.md`.

| File | What it is |
|---|---|
| `MASTER-deploy-playbook.md` | End-to-end playbook to replicate GLOW Ops (or the next product) from zero: local app → GitHub → Railway → GoDaddy DNS → Clerk → Supabase → env vars → partner sign-in → dashboard. Includes the Phase F env checklist. |
| `saas-stack-bootstrap.md` | Reusable Clerk + Supabase + Railway click-path and filled checklist. Overlaps the master playbook — prefer the playbook. |
| `clerk-glowops-app.md` | Creating the dedicated GLOW Ops Clerk app (never reuse Cresculus/Clerk demo apps). |
| `clerk-production-cutover.md` | Repeatable Dev → Production cutover: custom domain DNS, live keys, owner paywall bypass, session email, branding. |
| `clerk-sso-google-microsoft.md` | Enabling Google / Microsoft social sign-in in Clerk. |
| `secrets-inventory.md` | Where every secret lives (Railway variables) and the rotation checklist. **Value-free on purpose** — rotate anything pasted into chat, then update Railway. |
| `required-costs.md` | Vendor cost stack for running GlowOps (Railway, Clerk, Supabase, Stripe, Entra/Intune, trademarks, etc.). Order-of-magnitude reference. |
| `defender-false-positives.md` | Microsoft Defender / SmartScreen false-positive checklist for agent builds and Microsoft submission steps. |
| `business-list-and-deploy.md` | Implementation notes for the partner Businesses page and one-click deploy kits. |

Related code/config: `Dockerfile`, `railway.toml`, `nixpacks.toml`, `.github/workflows/build-agent.yml`, `live/server.py`, `live/deploy_kits.py`, `live/intune_graph.py`, `supabase/README.md`.
