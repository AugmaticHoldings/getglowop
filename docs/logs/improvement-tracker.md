# GlowOps improvement tracker & log

**Program:** Layout + leverage features from `docs/product/improvement-regression-prompt.md`  
**Architecture:** `docs/architecture/architecture-design.md` §19  
**Method:** Iterative delivery (small vertical slices → regression gate → log). Inspired by iterative/incremental delivery practice (Boehm spiral / agile feedback loops); each slice must leave critical paths green.

**Status legend:** `todo` · `doing` · `done` · `blocked` · `wont` (non-goal)

---

## Research basis (peer-reviewed / standards)

| Domain | Source | How we apply it |
|---|---|---|
| HCI / layout | Nielsen & Molich, CHI ’90 (heuristic evaluation); Nielsen, CHI ’94 (heuristic set from 249 usability problems) — [ACM](https://dl.acm.org/doi/10.1145/191666.191729); NN/g 10 heuristics | Visibility of status; recognition over recall (nested nav labels); aesthetic & minimalist design (one job per section); error prevention & recovery (empty states, actionable Intune errors); consistency |
| Accessibility | W3C WCAG 2.2 SC 2.5.8 Target Size (Minimum) — 24×24 CSS px | Table/rail actions min-height ≥ 24px (aim 36–44px for primary); spacing between adjacent row actions |
| Security / tenancy | [OWASP Multi-Tenant Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multi_Tenant_Security_Cheat_Sheet.html); OWASP ASVS V8 Authorization | Tenant/`business_id` is a selector only; membership verified server-side; no client-only tenancy; regression gates on partner APIs |
| Session | OWASP ASVS V7 Session Management; Session Management Cheat Sheet | Keep Clerk JWT verification; do not weaken auth for UX |
| PM | Slice → verify → log; prioritize leverage (architecture §19.2 leverage test: ship work that reduces future human time) | Tracker below; no big-bang rewrite |

Non-goals remain locked (§19.3 / prompt Part B.5): no RMM parity, no arbitrary remote scripts, no Supabase Auth, no React rewrite.

---

## Scorecard (living)

| Area | Status | Improved | Regressions | Follow-ups |
|---|---|---|---|---|
| Partner Accounts | done | Next-step panel + 0-device meta | none observed | — |
| Global Deployments | done | Auto columns (prior); action targets | — | Visual QA after deploy |
| Deploy dialog | done | Channel tabs Join/Intune/RMM/Installer; short copy | — | — |
| Business Devices | done | Inline KPIs; filter bar (call/GLOW/age/sync/class/mfr/source/compliance); peek dialog | — | — |
| Business Reporting | done | New Reporting tab + call picks + Print/Send | — | — |
| Deployments Agent/Intune/RMM | done | Nested rail; RMM copy; telemetry; Windows rows | — | Live EXE when Railway finishes |
| Agent Settings | done | Renamed (prior) | — | Optional density polish later |
| Reporting / Analytics | done | Copy QBR summary | — | — |
| Connectors / downloads | done | Live `/api/downloads` windowsReady=true | — | — |
| Instrumentation hooks | done | `data-telemetry` on key CTAs | — | Wire collector later |
| Security / tenancy gates | done | `partner_can(..., enroll.manage)` on deploy-kit + enrollment-keys | — | — |

---

## Work packages

| ID | Slice | Part | Status | Owner notes |
|---|---|---|---|---|
| WP-00 | Tracker + research log | PM | done | This file |
| WP-01 | Shared table action targets (WCAG 2.5.8) | A | done | quiet-command.css |
| WP-02 | Accounts next-step strip (0 devices / stale) | B.3 | done | partner.js + CSS |
| WP-03 | Devices decision strip + empty RMM | A+B.2 | done | index/app |
| WP-04 | Analytics QBR copy | B.2 | done | partner Analytics |
| WP-05 | Deployments RMM path clarity | A+B.1 | done | |
| WP-06 | Agent Settings rename | A | done | prior slice |
| WP-07 | `data-telemetry` on connect/sync/deploy/report | B.4 | done | |
| WP-08 | Browser regression pass + health | C | done | health ok; downloads windowsReady |
| WP-09 | Commit / push | PM | done | `da328f4` |
| WP-10 | Deploy dialog ceremony polish | A | done | Channel tabs + short Intune copy |
| WP-11 | Partner Billing/People/Settings panel pass | A | done | bill-actions; settings copy trim |
| WP-12 | Tenancy spot-check deploy APIs | C | done | partner_can enroll.manage |

---

## Deferred backlog — Zero Trust integration (created 2026-12-20)

Methodology, current-state gap analysis, and full checklists live in `docs/security/zero-trust-integration.md`. Status: **todo / deferred** — return when security hardening work resumes. Principles from the Microsoft Learn module *Explore Zero Trust with identity*: verify explicitly, least privilege (JIT/JEA), assume breach.

| ID | Slice | Direction | Status | Owner notes |
|---|---|---|---|---|
| ZT-1a | Enforce MFA/SSO on every console sign-in; disable legacy cookie/password path in production | For GLOWOps | todo | Clerk MFA or Entra SSO + CA; `live/clerk_auth.py` |
| ZT-1b | Entra enterprise SSO into Clerk; validate `amr`/`acrs`/`auth_time`/device claims | For GLOWOps | todo | Let customer Conditional Access govern console access |
| ZT-1c | Step-up auth + JIT/JEA with expiry + `audit_events` on sensitive endpoints | For GLOWOps | todo | MCP key mint/revoke, Intune connect/deploy/uninstall, offboard, role changes |
| ZT-1d | Rate limiting + anomaly logging on `/api/agent/*`, partner auth, `/mcp` | For GLOWOps | todo | |
| ZT-1e | Rotate overdue Railway + Intune secrets; enable branch protection, secret scanning, `pip-audit` in CI | For GLOWOps | todo | See `docs/deploy/secrets-inventory.md`; add `/.well-known/security.txt` |
| ZT-2a | Device token rotation + expiry; request signing (HMAC nonce/timestamp or DPoP/mTLS) + binary attestation on heartbeat | For GLOWOps | todo | `live/agent_checkin.py`, `live/agent/agent.py`; one-time join keys for push |
| ZT-2b | Narrow Intune Graph permissions; split sync-only vs privileged; avoid tenant-wide delegated `Application.ReadWrite.All` by default | For GLOWOps | todo | `live/intune_graph.py`, `scripts/bootstrap-glowops-intune-app.ps1` |
| ZT-2c | Workload identity for `/mcp` and partner API (short-lived Entra tokens mapped to scopes); retire static `gow_mcp_` keys over time | For GLOWOps | todo | `live/mcp_protocol.py`, `live/partners.py` |
| ZT-2d | Negative regression tests: token replay, step-up enforcement, rate limits | For GLOWOps | todo | `live/test_*.py` |
| ZT-2e | SIEM export (Sentinel Logs Ingestion/DCR or customer webhook) + alert rules; tamper-evident audit trail | For GLOWOps | todo | failed-auth spikes, role changes, key mint/revoke, Intune privileged ops, new agent joins |
| ZT-2f | Field-level PII redaction, data classification, retention/deletion evidence, Cloudflare WAF on `/api/*` + `/mcp`, home-tenant enterprise-app hardening (PIM, break-glass, security defaults) | For GLOWOps | todo | |
| ZT-P1 | Entra SSO enterprise app for the console + customer Conditional Access experience | With GLOWOps | todo | Multi-tenant OIDC/SAML app |
| ZT-P2 | Zero Trust compliance pack in Intune: custom compliance policy (PowerShell detect + JSON rules) from GLOW Score checks (BitLocker, TPM, patch age, reboot) → CA "Require compliant device" | With GLOWOps | todo | `live/deploy_kits.py`, `live/graph_map.py` |
| ZT-P3 | Write GLOWOps risk tier to Entra device extension attributes → dynamic security groups / CA targets | With GLOWOps | todo | Needs `Device.ReadWrite.All` |
| ZT-P4 | Alert-driven Intune remediation actions behind JIT approval + audit | With GLOWOps | todo | |
| ZT-P5 | Zero Trust signal export (webhook/Sentinel) + "Zero Trust signals" MCP tool/API under workload identity | With GLOWOps | todo | |
| ZT-P6 | Zero Trust posture report in the console (enrolled/compliant %, encrypted %, TPM %, unsupported OS, stale check-ins) | With GLOWOps | todo | Reuses existing score data |

---

## Change log

| When (UTC-5) | Slice | Change | Evidence / standard |
|---|---|---|---|
| 2026-12-06 19:56 | WP-00 | Created tracker + research citations | Nielsen CHI’94; WCAG 2.2; OWASP MT; ASVS |
| 2026-12-06 20:00 | WP-01–07 | Accounts next-step; decision strip; QBR copy; WCAG targets; RMM empty path; telemetry attrs | Nielsen H1/H6/H9; WCAG 2.5.8; §19.1–19.3 |
| 2026-12-06 20:05 | WP-08–09 | Confirmed live downloads + health; pushed `da328f4` | `/api/downloads` windowsReady; `/api/health` ok |
| 2026-12-06 20:10 | WP-10–12 | Deploy channel tabs; Billing/Settings cleanup; tenancy gate verified | Nielsen H4/H8; OWASP MT; ASVS V8 |
| 2026-12-06 20:20 | WP-13 | Devices: inline KPIs, remove call chips, device peek popup; new Reporting tab with builder | Nielsen H8/H4; recognition on Reporting |
| 2026-12-06 20:25 | WP-14 | Devices filter bar with Call, GLOW, Age, Sync, Class, Manufacturer, Source, Compliance + search | Nielsen H6 recognition; WCAG select targets |
| 2026-12-06 20:30 | WP-15 | Dark-mode tokens for report call picks, deploy channels, fleet filters/stats (no #fff mixes) | WCAG contrast; theme tokens |
| 2026-12-06 20:40 | WP-15b | Dark-mode: chips/actionbar/badges/lime hover; Intune ceremony; error/warn surfaces | WCAG contrast; theme tokens |
| 2026-12-06 20:45 | WP-16 | Devices nested rail (Groups/OS) + collapsible Devices/Deployments submenus | Nielsen H3/H4; progressive disclosure |
| 2026-12-06 20:50 | WP-16b | Deployments subnav = Windows/macOS/Linux agents + Intune/RMM; Devices keeps Groups only | Correct agent IA |
| 2026-12-06 21:00 | WP-17 | Rename Devices→Lifecycle; Device groups page; group filter in bar; CO₂ label | Clear IA; reduce clutter |
| 2026-12-06 21:20 | WP-18 | Partner Overview + global nav; at-risk portfolio panel; Deploy by business | Partner IA; cross-tenant risk |
| 2026-12-21 00:00 | WP-19 | Complete build plan — process rail P0–P8, B1–B6 placement (history, warranty/prices, evidence, forecast, statement, outcomes), migrations, surfaces, peer-reviewed/standards basis, regression gates (`docs/product/build-plan.md`) | Nielsen H3/H4/H8; WCAG 2.5.8; OWASP MT/ASVS V7–V8; Ferreira et al. 2025; iterative delivery |
| 2026-12-20 11:24 | ZT backlog | Added deferred Zero Trust work packages (ZT-1a…ZT-2f, ZT-P1…ZT-P6) and methodology doc `docs/security/zero-trust-integration.md`; no code changes | Microsoft Learn *Explore Zero Trust with identity* (verify explicitly, least privilege, assume breach) |

---

## Blockers

| ID | Blocker | Impact | Next step |
|---|---|---|---|
| BL-01 | ~~Railway agent EXE~~ | Resolved 2026-12-06 — `/api/downloads` reports windowsReady=true | — |
