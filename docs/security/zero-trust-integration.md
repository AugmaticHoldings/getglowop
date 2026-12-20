# GLOW Ops — Zero Trust integration plan (methodology + deferred roadmap)

**Created:** 2026-12-20 · **Status:** planned / deferred (backlog — return to when security work resumes)
**Scope:** how Zero Trust maps onto GLOW Ops in both directions, what already exists in code, and the phased work packages to pick up later.
**Related:** `security-review-playbook.md` (§9 action plan), `../logs/improvement-tracker.md` (deferred backlog), `../business/readiness-audit.md` (operational gaps), `../architecture/architecture-design.md` (§6 auth, §13 security & tenancy).

> Privacy rule for this doc: role names and role mailboxes only; never paste secret values, tenant secrets, or tokens here.

---

## 1. The Zero Trust model (methodology reference)

Source: Microsoft Learn training module *Explore Zero Trust with identity* (part of *Explore identity in Microsoft Entra ID*), plus the Microsoft Zero Trust architecture guidance it summarizes.

**Core premise:** assume breach. "Never trust, always verify" — every request is verified as if it originated from an uncontrolled network, regardless of where it comes from or what it accesses.

### Principles → architecture design guidance

| Principle | What it requires |
|---|---|
| **Verify explicitly** | Validate all available signals on every request: user identity and location, device health, service/workload context, data classification, anomalies |
| **Use least privilege access** | Just-in-time (JIT), just-enough-access (JEA), risk-based adaptive policies, protection against out-of-band data vectors |
| **Assume breach** | Minimize blast radius; segment access by network, user, device, and app awareness; encrypt sessions end to end; use analytics for threat detection, posture visibility, and improving defenses |

### Six pillars of Zero Trust

- **Identity** — people, services, and devices define the control plane. On every access attempt: verify identity with strong authentication, confirm access is compliant and typical for that identity, apply least privilege. This is the pillar focused on in the identity module.
- **Endpoints (devices)** — device health and compliance are signals to the policy engine.
- **Data** — classification and protection; encryption.
- **Apps** — per-app access decisions, session controls.
- **Infrastructure** — configuration, posture, and telemetry of hosts and workloads.
- **Network** — segmentation and real-time threat protection.

### Architecture pattern

1. **Policy engine** at the heart: makes dynamic access decisions at checkpoints (networks, apps, data).
2. **Identity and access management + endpoint management** verify users and devices explicitly using rich signal (device health, sign-in risk).
3. **Information protection and cloud security** enforce decisions and protect resources in real time.
4. **Networking** provides real-time threat protection and response.
5. **SIEM + XDR** stitch signal together for end-to-end prevention, detection, and response.

**GLOW Ops reading of this:** GLOW Ops already produces device-health and lifecycle signals (GLOW Score, BitLocker/TPM/pending-reboot/OS-build checks, compliance state, heartbeat freshness) and already connects to customer Entra ID / Intune. That makes it a natural **signal source for a customer's policy engine** (Direction B) as well as a system that must itself apply Zero Trust to its own control plane (Direction A).

---

## 2. Current state — what GLOW Ops already has

Grounded in code as of 2026-12-20. Verify against current code before implementing anything below.

| Pillar / principle | Already in place | Gap |
|---|---|---|
| Verify explicitly — humans | Clerk session JWT verified against JWKS (`live/clerk_auth.py`); Google/Microsoft SSO; RBAC with 4 roles (`live/rbac.py`: owner, admin, operator, viewer) and per-business permission map | MFA only on password change (`live/account_mfa.py`); no enforced MFA on every sign-in; no device/session-risk signal; legacy cookie/password path still supported |
| Verify explicitly — devices | Join keys `sk_` (1h–30d, PBKDF2-hashed, `device-join` scope, revocable, `live/enrollment.py`); hashed device tokens (`live/agent_checkin.py`); 15-minute heartbeat, 6-hour inventory; auto-update only for Authenticode-signed builds with SHA256 check (`live/agent/agent.py`) | Bearer device tokens replayable if stolen; no token rotation/expiry; no per-request signing or attestation; token lifetime rides the enrollment key |
| Verify explicitly — Microsoft | Multi-tenant Entra app, admin consent (`live/intune_graph.py`); HMAC-signed OAuth state; hashed one-time setup tokens (`intune_setup_tokens`) | Broad Graph footprint: `DeviceManagementManagedDevices.PrivilegedOperations.All`, `DeviceManagementApps.ReadWrite.All`, `Group.Read.All`, delegated `Application.ReadWrite.All` |
| Least privilege | Permission map per role (`live/rbac.py`); MCP keys scoped `read`/`full` + business allowlist (`live/mcp_protocol.py`); remote agent scripts forced off server-side in `heartbeat_reply` (`live/agent_policy.py`); per-business collector policy | No JIT elevation/approval for sensitive actions (offboard, key mint/revoke, Intune connect/deploy, MCP key mint); coarse role granularity |
| Assume breach | `audit_events` writes for privileged actions (`live/server.py` `_audit`); `business_id` partitioning + RLS (`supabase/migrations/20261126140000_03_rls.sql`); secrets only in Railway (`docs/deploy/secrets-inventory.md`); data map (`security-review-playbook.md` §5) | No SIEM export or detection/alerting on audit events; audit trail not tamper-evident; long-lived static secrets (Intune secret expires 2028-12-17); no visible rate limiting on auth/agent endpoints |
| Endpoints / device signal | Agent + Intune collectors map BitLocker, TPM present, pending reboot, OS build/version, compliance state, battery, storage (`live/graph_map.py`, `live/score.py`) | Signals are not exposed to a customer policy engine (no Entra compliance integration, no risk tags, no SIEM export) |

---

## 3. Direction A — Zero Trust *for* GLOW Ops (control-plane hardening)

### Phase ZT-1: Immediate controls (no architectural change)

- [ ] Enforce MFA/SSO on every console sign-in (Clerk MFA requirement or Entra SSO with Conditional Access); disable legacy password/cookie path in production.
- [ ] Add Microsoft Entra as a Clerk enterprise SSO connection; validate `amr`, `acrs`, `auth_time`, and device claims in `live/clerk_auth.py` so customer Conditional Access policies govern GLOWOps access.
- [ ] Add step-up auth + JIT/JEA for sensitive endpoints: MCP key mint/revoke, Intune connect/deploy/uninstall, offboarding, member role changes, remote device actions. Short-lived elevation with expiry and an `audit_events` row.
- [ ] Add rate limiting and anomaly detection on `/api/agent/*`, partner auth, and `/mcp`; log failed-auth spikes.
- [ ] Rotate the overdue Railway secrets and the Intune client secret per `docs/deploy/secrets-inventory.md`; enable branch protection + secret scanning + `pip-audit` in CI.
- [ ] Add `/.well-known/security.txt` (already listed as a readiness gap).

### Phase ZT-2: Agent identity and least privilege (30–60 days)

- [ ] Rotate device tokens on heartbeat with their own expiry; add request signing (HMAC nonce/timestamp or DPoP/mTLS) and binary attestation hash on heartbeat so a stolen token cannot be replayed elsewhere.
- [ ] Make join keys one-time-use where possible for push channels; keep 24h / 7d / 30d caps.
- [ ] Narrow Intune Graph permissions: split sync-only vs privileged operations; avoid tenant-wide delegated `Application.ReadWrite.All` by default (pre-created tenant-app or template consent flow).
- [ ] Move `/mcp` and partner APIs toward workload identity: accept short-lived Entra-issued tokens mapped to GLOWOps scopes; retire static `gow_mcp_` keys over time.
- [ ] Add negative regression tests: token replay, step-up enforcement, rate limits.

### Phase ZT-3: Detection, response, and data protection

- [ ] Ship `audit_events`, application logs, and security events to Microsoft Sentinel (Logs Ingestion API/DCR) or a customer webhook; alert on failed-auth spikes, role changes, key mint/revoke, Intune privileged ops, and new agent joins.
- [ ] Make audit records tamper-evident (hash chain or append-only export) with retention aligned to `security-review-playbook.md`.
- [ ] Field-level redaction of UPN/serials in UI and reports; data classification on `devices` fields; define retention/deletion evidence for the "delete means gone" claim.
- [ ] Cloudflare WAF rules for `/api/*` and `/mcp`; enterprise-app hardening in the home Entra tenant (PIM for admin roles, break-glass accounts, security defaults enabled).
- [ ] Add a Zero Trust posture section to the security review playbook / CAIQ answers once evidence exists.

---

## 4. Direction B — Zero Trust *with* GLOW Ops (customer-facing product integration)

GLOW Ops becomes a device-health signal and enforcement aid inside the customer's Entra ID + Intune policy engine. This matches the module's "policy engine + signals" architecture and is the bigger commercial differentiator.

- [ ] **Entra SSO / enterprise app for the console.** Publish a multi-tenant GLOW Ops app (OIDC/SAML) so a customer admin consents once and can apply Conditional Access (require MFA, require compliant device, block legacy auth, named locations, sign-in risk) to GLOW Ops access.
- [ ] **Zero Trust compliance pack** in `live/deploy_kits.py`: an Intune custom compliance policy (PowerShell detection script + JSON rules) evaluating the same checks GLOW Score uses (BitLocker, TPM, OS build/patch age, pending reboot). Devices failing GLOWOps checks lose access to M365/Entra apps under "Require compliant device."
- [ ] **Risk tags to Entra.** Write a GLOWOps risk tier to Entra device extension attributes (needs `Device.ReadWrite.All`) so dynamic security groups and CA can target/block low-trust devices.
- [ ] **Alert-driven remediation via Intune.** Wire GLOWOps alerts to Intune actions (compliance sync, remediation script, retire/wipe) behind JIT approval and audit.
- [ ] **Signal export for SIEM and AI agents.** Webhook/Sentinel export of device trust state, compliance changes, and alerts; a "Zero Trust signals" MCP tool/API secured by Entra workload identity.
- [ ] **Zero Trust report in the console.** Per-business posture view against the pillars: enrolled/compliant %, encrypted %, TPM %, unsupported OS, stale check-ins. Reuses existing data.

---

## 5. Suggested sequence (summary for the tracker)

| Phase | Items | Direction | Tracker IDs |
|---|---|---|---|
| Now | Enforce MFA/SSO, disable legacy password path, step-up + audit on privileged endpoints, rate limits, rotate secrets, CI guardrails | A | ZT-1a…ZT-1f |
| 30–60 days | Agent token rotation + request signing + one-time join keys, JIT elevation, SIEM export + alert rules, narrow Intune permissions, Zero Trust report | A + B | ZT-2a…ZT-2e |
| Then | Entra SSO enterprise app + CA experience, Intune custom compliance pack → CA "compliant device", risk tags/dynamic groups, workload identity for `/mcp`/API, Shared Signals Framework/CAEP continuous evaluation | B | ZT-3a…ZT-3e |

**Non-goals / guardrails:** no RMM parity, no arbitrary remote agent scripts (still forced off server-side), no Supabase Auth, no React rewrite. Keep the agent free of keystroke/file/screen/mail collection.

---

## 6. How to return to this later

1. Pick the first open checkbox in §3 or §4.
2. Check current code before relying on §2 (auth, enrollment, agent policy evolve).
3. Record each completed slice in `../logs/improvement-tracker.md` (backlog table + change log) with date and evidence.
4. Update this doc's status line and `security-review-playbook.md` §9 checkboxes.
