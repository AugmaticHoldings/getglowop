# GLOW Ops — Vendor Security Review Playbook

How GLOW Ops prepares for, tests against, and answers customer security reviews
(CAIQ-Lite, SOC 2 vendor questionnaires, penetration test requests, and policy
requests).

**Privacy rule for this document and every response:** no individual names,
personal emails, or personal accounts. Use role names and role mailboxes only
(for example: Security Lead, Engineering Lead, Operations Lead,
`support@getglowop.com`). Redact names from screenshots, reports, logs, and
sample data before sharing. The example that started this playbook mentioned a
third-party vendor by name; it has been generalized to `[Requesting customer]`
and `[Vendor]` so no names are carried into our process.

---

## 1. What the example review is actually asking for

The example is a typical annual vendor security review from a customer that is
working toward SOC 2 Type 2. Because `[Vendor]` did not have a SOC 2 or ISO
27001 report, the customer asked for compensating evidence. Every ask maps to a
standard security-review category:

| # | Customer ask | Category | What "good" looks like |
| --- | --- | --- | --- |
| 1 | Current CAIQ-Lite; if unchanged, written confirmation | Questionnaire | Dated CAIQ-Lite, reviewed annually, with an explicit "no material change" confirmation path |
| 2 | ISO 27001 status and target certification date | Certifications | Honest status ("not certified yet") + a real target date + roadmap |
| 3 | Most recent penetration test summary + remediation SLAs | Security testing | Summarized third-party test, date, scope, findings counts, remediation SLAs for critical/high |
| 4 | Confirm whether deployment data is stored/processed outside the customer's Azure tenant; where (country/region/provider) and backups | Data residency / subprocessors | Written data map: data type, processor, region, purpose, retention, backup location |
| 5 | Software development lifecycle (SDLC) policy | Policies | Written SDLC policy covering planning, coding standards, review, testing, release, change management, secure coding |
| 6 | Logging and monitoring policy; clarify a "No" that conflicts with an annual review answer | Logging / monitoring | Written logging & monitoring policy, consistent CAIQ answers, retention and review cadence stated |
| 7 | Confirm breach notification commitment (CAIQ says 24 hours); is it in the contract? | Incident response / legal | CAIQ answer, MSA/DPA, and incident response plan agree on one time window |
| 8 | Security awareness training program description, content, and frequency | People / training | Written awareness training policy: onboarding + annual, content list, tracking, completion evidence |

**Lesson from the example:** a "No" answer in a CAIQ-Lite that contradicts a
written policy is a common finding. Keep the questionnaire, policies, contract,
and actual practice aligned.

---

## 2. GLOW Ops readiness today

Status as of 2026-12-15. Marked honestly — do not claim certifications or tests
that have not happened.

| Area | Current state | Status |
| --- | --- | --- |
| Hosting / app runtime | Railway service (US — confirm region in Railway dashboard) | Have |
| Database | Supabase project `GLOWOpsDB`, Postgres in `us-east-2` (AWS) | Have |
| Human auth | Clerk (production instance); email MFA on password change | Have |
| Billing | Stripe (US account) | Have |
| Outbound email | Resend (`SMTP_*`), `support@getglowop.com` | Have |
| DNS / edge | Cloudflare | Have |
| Intune / Microsoft Graph | Per-customer Microsoft OAuth consent; tokens stored in Supabase | Have |
| Tenant isolation | `business_id` partitioning, `partner_businesses` allowlist, app-side membership checks, RLS enabled on Postgres Data API | Have, needs formal test evidence |
| Encryption in transit | HTTPS/TLS on `getglowop.com` and provider APIs | Have, needs verification evidence |
| Encryption at rest | Provider-managed encryption on Supabase, Railway volumes, Clerk, Stripe | Have, needs written confirmation from providers |
| Audit logging | `audit_events` table for privileged actions; Railway application logs; agent heartbeats | Partial — no formal policy/SIEM/alerting |
| Automated unit tests | `live/test_*.py` (billing, enrollment, MCP scopes, trial reminders, mail settings, agent guardrails, Intune, check-in, support inbox) | Have |
| RLS cross-tenant test | `supabase/tests/rls_cross_tenant.sql` | Have — run and archive result |
| SQL migrations | Versioned in `supabase/migrations/`, 01–18; migration 18 applied 2026-12-15 | Have |
| Secret management | Railway environment variables; rotation inventory in `docs/deploy/secrets-inventory.md` | Partial — rotation overdue after chat exposure |
| SDLC policy | Not yet written; current practice is GitHub-based development with versioned SQL migrations and CI agent build | Gap |
| Logging & monitoring policy | Not yet written | Gap |
| Security awareness training policy | Not yet written | Gap |
| Incident response / breach notification policy | Not yet written | Gap |
| CAIQ-Lite | Not yet produced | Gap |
| Penetration test | No third-party test yet | Gap |
| SOC 2 / ISO 27001 | Not certified | Gap — roadmap needed |
| Data map / subprocessor list | Architecture documented in `docs/architecture/production-architecture.md`; customer-facing data map not yet published | Partial |

### Recommended target commitments (sign off before sending)

- **Pen test:** first third-party test within 60–90 days; then annually and
  after major architecture changes.
- **Remediation SLAs:** Critical 7 calendar days, High 30 days, Medium 90 days,
  Low next scheduled release or 180 days.
- **Breach notification:** notify affected customers without undue delay and no
  later than **72 hours** after confirmation of a security incident affecting
  their data. Whatever number is chosen, write the same number in the MSA/DPA,
  the CAIQ-Lite (SEF-07.2), and the incident response plan.
- **CAIQ-Lite review:** at least annually (every 12 months), with a dated
  "no material change" confirmation available on request.
- **Security awareness training:** at onboarding and annually for everyone,
  with completion tracking; engineers also get secure coding training.
- **Log retention:** security/audit logs retained at least 12 months where
  practical; application logs 90 days minimum.
- **Certification roadmap:** SOC 2 Type I readiness in ~6 months, SOC 2 Type II
  after a 6–12 month observation window, ISO 27001 within 12–18 months.
  Confirm dates with the Security Lead before committing them to customers.

---

## 3. Testing plan — what to run, how, and how often

This is the "do the testing" part. Every test produces evidence saved under
`security-review/evidence/YYYY-MM-DD-<test>/` (store outside git if it contains
sensitive data; keep only redacted summaries in the repo).

### 3.1 Automated regression tests (every release)

Run from `live/`:

```powershell
python -m unittest discover -s . -p "test_*.py"
```

Coverage already in the repo:

- `test_billing.py` — pricing, trial, device-license sync, coupon/portal logic
- `test_enrollment.py` — join-key strength, hashing, expiry, revoke/delete
- `test_mcp_scopes.py` — MCP read/full permissions and business scoping
- `test_trial_reminders.py` — day-10 / final reminder logic
- `test_mail_settings.py` — partner SMTP/from settings isolation
- `test_agent_guardrails.py` — agent policy / update guardrails
- `test_intune_graph.py` — Intune Graph helpers
- `test_checkin.py` — heartbeat / check-in behavior
- `test_support_inbox.py` — support message flow

Record the pass/fail output and date as release evidence.

### 3.2 Database isolation test (before every release and quarterly)

Run `supabase/tests/rls_cross_tenant.sql` in the Supabase SQL editor. It creates
two partners/businesses/devices in a transaction, switches to the
`authenticated` role for one user, and must return:

- `own_devices = 1`
- `other_devices = 0`

It rolls back. Save a screenshot/redacted output.

### 3.3 Application-level tenant-isolation tests (quarterly or after auth changes)

Using two test partner accounts and synthetic data (never real customer data):

1. Partner A requests Partner B's `business_id` on every read endpoint
   (businesses, devices, groups, reports, alerts, logs, exports) — expect 403/404
   and no data.
2. Partner A calls MCP tools with Partner B's `business_id` — expect refusal.
3. Partner A tries to mint/modify/revoke keys, Intune connections, or members
   for Partner B — expect refusal.
4. Unauthenticated request to every `/api/partner/*` endpoint — expect 401.
5. Revoked join key or expired key tries to join a device — expect refusal.
6. Agent heartbeat with another business's token or a forged token — expect refusal.
7. Admin-only endpoints with a normal partner — expect 403.
8. Cross-tenant ID enumeration on IDs returned in URLs/JSON — expect no leaks.

### 3.4 Authentication and session tests (quarterly)

- Clerk session expiry and sign-out behave correctly.
- Email MFA code required for password change; wrong/expired/reused codes fail;
  rate limits trigger.
- No open redirect / token leakage in query strings or logs.
- `CLERK_AUTHORIZED_PARTIES` matches production + local only.
- `GLOWOPS_REQUIRE_AUTH` status is intentional and documented.

### 3.5 Dependency, secret, and code scanning (every release / monthly)

- `pip-audit` (or `safety`) on Python dependencies; triage Critical/High within
  the remediation SLAs.
- Secret scan (`gitleaks` or GitHub secret scanning) on the repo and history.
- Confirm no secrets are committed; rotate anything exposed per
  `docs/deploy/secrets-inventory.md`.
- Static checks / lint on `live/*.py` and `live/static/*.js` (`node --check`
  for JS as used in recent changes).
- Review GitHub branch protection: require pull request review for `main`,
  disallow force pushes, require status checks before merge.

### 3.6 Infrastructure and configuration tests (quarterly)

- TLS check on `getglowop.com` and `www.getglowop.com` (SSL Labs or similar);
  record grade and expiry.
- Verify security headers and HTTPS redirect with `curl -I`/browser devtools.
- Confirm Supabase backups/PITR are enabled and in-region; perform a restore
  test into a non-production project at least annually.
- Confirm Railway logs are enabled and retained; no customer secrets in logs.
- Confirm provider encryption-at-rest statements (Supabase, Railway, Clerk,
  Stripe, Resend, Cloudflare) from their documentation; archive links/dates.
- Review subprocessor list and data map against the actual code (anything new
  sending data out).
- Run a restore/export test and a device-delete verification test ("delete means
  gone" claim on `security.html`).

### 3.7 Logging and monitoring test (quarterly)

- Trigger an admin/privileged action and confirm an `audit_events` row is
  written with partner, business, action, metadata, timestamp.
- Confirm failed authentication / MFA failures / rate limits are observable in
  logs.
- Confirm alert delivery logging (`alert_deliveries`) records success/failure.
- Define what triggers a security alert (e.g., repeated 401/403 spikes, admin
  changes, secret rotation, deploy failures) and where it goes (role mailbox).
- Verify log access is limited to operator accounts with MFA.

### 3.8 Incident response tabletop (annually, or when a policy changes)

90-minute exercise with role holders: breach of a DB credential, leaked join
key, Stripe webhook abuse, malicious agent update, lost laptop with an operator
session. Outputs: timeline, who does what, customer notification draft, lessons
learned, policy updates. Keep attendance names out of shared evidence — record
roles only.

### 3.9 Third-party penetration test (annually + after major changes)

**Scope**

- Web app (`getglowop.com`, `/partner/`, `/app/`), partner/admin APIs
- Authentication and session handling (Clerk integration), MFA flow
- Tenant isolation across businesses and partners
- Agent join/heartbeat/inventory endpoints and join-key security
- MCP endpoint (`/mcp`) and scoped keys
- Intune OAuth flow and token storage
- Webhooks / public endpoints that mutate data

**Out of scope**

- Third-party SaaS infrastructure (Supabase, Railway, Clerk, Stripe, Resend,
  Cloudflare, Microsoft) — covered by their own attestations
- Denial-of-service / stress testing
- Social engineering / phishing unless separately contracted
- Customer production data; testing uses dedicated accounts and synthetic data

**Engagement steps**

1. Choose a qualified independent tester; sign an MSA + statement of work with
   safe-harbor language and confidentiality.
2. Provide staging/production test accounts with synthetic data; define
   emergency contact (role mailbox + phone) and testing window.
3. Share architecture and the data map; agree on rules of engagement.
4. Receive draft report, validate findings, remediate by SLA, obtain retest
   confirmation.
5. Produce a **pen test summary letter** (1–2 pages, no tester/employee names)
   containing: test date, tester firm, scope, methodology summary, finding
   counts by severity, remediation status, retest date.
6. Archive report and evidence access-controlled; share only the summary under
   NDA unless a full report is required.

---

## 4. Policies to write and maintain

Store drafts in a private compliance folder (not in the public repo). Publish
public-safe versions or summaries if desired. Each policy needs an effective
date, review cadence (annual), and role-based owner (no personal names in the
document body — list owner by role).

1. **Information Security Policy** — top-level commitments, scope, roles
   (Security Lead, Engineering Lead, Operations Lead), review cycle.
2. **Software Development Lifecycle (SDLC) Policy** — planning, coding
   standards, peer review, testing, security testing, release/change management,
   rollback, dependency management, secure coding, environments (production vs
   test), no customer data in dev/test, versioned migrations, CI build process
   for the agent.
3. **Logging & Monitoring Policy** — what is logged (auth, admin actions, API
   errors, agent check-ins, alert deliveries), where (Railway logs,
   `audit_events`, alert tables), retention (e.g., 90 days app / 12 months
   security), access restrictions, review cadence (monthly), alert conditions,
   clock/timezone standard (UTC).
4. **Incident Response & Breach Notification Policy** — severity levels,
   detection, triage, containment, eradication, recovery, customer
   notification window (must match contract and CAIQ), regulator notification,
   post-incident review, evidence handling.
5. **Security Awareness Training Policy** — onboarding + annual, content
   (phishing, MFA/password hygiene, secret handling, data handling, incident
   reporting, acceptable use, secure coding for engineers), tracking and
   consequences, refresher after incidents.
6. **Access Control Policy** — least privilege, MFA on operator accounts, role
   approvals, quarterly access reviews, offboarding within 24 hours, unique
   accounts, no shared credentials.
7. **Vendor / Subprocessor Management Policy** — inventory, security review
   before onboarding, contract terms, annual review, data map updates.
8. **Data Classification, Retention & Deletion Policy** — what device data is
   collected (hardware/health only, no keystrokes/files/screens/mail), retention
   period, deletion on device/business removal, backup retention.
9. **Cryptography / Encryption Policy** — TLS 1.2+ in transit, provider-managed
   encryption at rest, hashing for secrets (PBKDF2 for join-key passwords),
   no custom crypto.
10. **Change Management Policy** — code review, tests, migrations applied in
    order, release notes, rollback plan.
11. **Business Continuity / Backup Policy** — provider backups, restore test
    cadence, RTO/RPO targets.
12. **Acceptable Use & Asset Management Policy** — company devices/accounts,
    endpoint security, inventory of systems.

---

## 5. Data map and subprocessors (customer-facing answer)

Use this table to answer residency and "outside our tenant" questions. Verify
each entry before sending and update when architecture changes.

| Data type | Where it lives | Provider / region | Purpose | Notes |
| --- | --- | --- | --- | --- |
| Partner account, business names, memberships, roles | Supabase Postgres | Supabase / AWS `us-east-2` | App data, tenancy, RBAC | App uses privileged DB connection; RLS enabled on Data API |
| Device inventory, hardware/health snapshots, check-in history, GLOW scores | Supabase Postgres | Supabase / AWS `us-east-2` | Fleet management and reporting | No keystrokes, files, mail, or screens collected |
| Join keys / enrollment secrets | Supabase Postgres | Supabase / AWS `us-east-2` | Device enrollment | Stored hashed (PBKDF2) with salt; key masked in UI |
| Audit events, alert rules/channels/deliveries, saved reports | Supabase Postgres | Supabase / AWS `us-east-2` | Audit trail, alerts, reporting | Retention per policy |
| Microsoft Intune OAuth tokens / app credentials | Supabase Postgres | Supabase / AWS `us-east-2` | Customer-consented Intune sync/deploy | Data is pulled from the customer's Microsoft tenant via Graph API; GLOW Ops does not host the customer's Intune data outside its own database fields |
| MFA codes | Supabase Postgres | Supabase / AWS `us-east-2` | Password-change verification | Hashed with `GLOWOPS_MFA_PEPPER`; 10-minute expiry |
| Authentication identity/session | Clerk | Clerk (confirm region in Clerk dashboard) | Human sign-in | Session JWT verified server-side |
| Billing / subscription / payment method | Stripe | Stripe (US) | Subscription billing | No card data stored by GLOW Ops |
| Transactional email (support, alerts, trial reminders, MFA, free-use) | Resend | Resend (US; confirm in Resend) | Outbound email delivery | Sender address `support@getglowop.com` |
| DNS / edge routing | Cloudflare | Cloudflare global network | DNS, proxy, email routing | No application data stored |
| Application logs / runtime | Railway | Railway (confirm region in Railway dashboard) | Hosting and diagnostics | Logs contain operational metadata; no intentional customer payload logging |
| Repair Map requests | Google Maps APIs | Google | Map rendering/geocoding only | No fleet data intentionally sent to Google |
| Source code | GitHub | GitHub (US) | Version control and CI | No customer data in repo or CI artifacts |
| Customer Microsoft 365 / Intune tenant | Customer's own tenant | Customer-controlled | Source of Intune device data | GLOW Ops accesses via customer-consented app registration and only stores what the app needs for sync/deploy |

**Standard answer to "is data processed outside our Azure tenant?"**

> Yes. GLOW Ops is a multi-tenant SaaS hosted outside your Microsoft tenant.
> Customer fleet data is stored in our Supabase Postgres database in AWS
> `us-east-2` (United States). Application runtime and logs are hosted on
> Railway (confirm region) and outbound email is sent through Resend. Intune
> data is read from your Microsoft tenant using the app registration you
> consent to, and the tokens/configuration needed for that connection are stored
> in the same Supabase database. We do not store data in another Azure region or
> with another cloud provider beyond the subprocessors listed above. Backups
> are provider-managed by Supabase in the same region (confirm plan details).
> A current subprocessor list and data map are available on request.

---

## 6. CAIQ-Lite completion process

1. **Use the latest official CAIQ-Lite template** from the Cloud Security
   Alliance; keep a master copy in the private compliance folder.
2. **Answer each control honestly** with one of Yes / Partial / No / N/A and
   put details in the comments column. Never answer Yes if there is no evidence.
3. **Cross-check consistency** between answers and policies:
   - LOG-01.1 / LOG-01.2 (logging exists vs annual review)
   - SEF-07.2 (breach notification window vs contract)
   - HRS-11.1 (awareness training frequency)
   - TVM (vulnerability/pen testing cadence)
   - AIS / DCS / STA (data residency and secure development)
4. **Evidence links:** keep a private index mapping control ID → policy section
   or test evidence. Do not embed customer names or individual names.
5. **Review and approval by roles:** Engineering Lead verifies technical
   answers; Operations Lead verifies HR/training/incident answers; Security
   Lead signs the dated response.
6. **Publish a response date.** Next review due 12 months later. If a customer
   asks about an older copy and nothing changed, issue a written "no material
   change as of <date>" confirmation signed by role.
7. **Version control:** `CAIQ-Lite-YYYY-MM-DD.pdf` + internal answer workbook.

### Suggested baseline answers where GLOW Ops has gaps today

Do not send these until the policy/evidence exists. Until then, answer honestly
with a remediation note.

| Typical control | Current honest answer | What unlocks "Yes" |
| --- | --- | --- |
| SOC 2 / ISO 27001 certification | No | Complete SOC 2 audit / ISO 27001 certification |
| Independent penetration test | No (planned) | First third-party pen test completed + summary |
| Formal SDLC policy | Partial / No | Write and adopt SDLC policy; enforce PR review |
| Logging & monitoring policy | Partial | Write policy; enable review cadence and alerts |
| Security awareness training program | Partial | Written program + completion records |
| Breach notification commitment | Aligned only after policy/contract match | Make contract, IR policy, and CAIQ state the same window |
| Data map / subprocessors | Yes, on request | Publish/refresh table in §5 |

---

## 7. Response workflow for an incoming security review

1. **Intake:** route requests to `support@getglowop.com` (role mailbox). Log
   request date, customer, due date, requested artifacts in the tracker.
2. **Acknowledge within 2 business days** with an expected timeline. Offer the
   public security page (`/security.html`) for immediate answers.
3. **Classify sensitivity:** questionnaires/policies/reports go out under NDA
   via a secure link or encrypted attachment; never put customer names in
   shared evidence.
4. **Assign by role** (never by person): Engineering Lead → technical controls,
   architecture, pen test scope, test evidence; Operations Lead → policies,
   training, incident response, subprocessors; Security Lead → final review,
   signature, commitments and dates.
5. **Redact:** remove individual names, personal emails, internal IPs/hostnames,
   secret identifiers, customer identifiers, and anything not requested.
6. **Deliver and record:** save date, artifacts sent, commitments made.
7. **Close the loop:** if we made a commitment (e.g., "pen test by Q2"), add it
   to the roadmap tracker and meet it.

---

## 8. Ready-to-use answer templates (no individual names)

Replace bracketed items with verified facts. Keep role signatures only.

### 8.1 CAIQ-Lite status / no-change confirmation

> **Subject:** GLOW Ops CAIQ-Lite response — [Date]
>
> GLOW Ops has attached/completed our current CAIQ-Lite response dated
> [YYYY-MM-DD]. It is reviewed at least annually. [If applicable: There have
> been no material changes to our responses since the version dated
> [YYYY-MM-DD]; this email confirms the answers remain current as of
> [YYYY-MM-DD].]
>
> Role signature: Security Lead, GLOW Ops
> Contact: support@getglowop.com

### 8.2 ISO 27001 / SOC 2 status

> GLOW Ops does not yet hold a SOC 2 or ISO 27001 certification. Our current
> plan targets [SOC 2 Type I readiness by Q_ YYYY / SOC 2 Type II audit after
> the observation window / ISO 27001 certification by Q_ YYYY]. In the interim
> we provide our CAIQ-Lite, architecture and data map, policy set, test
> results, and pen test summary under NDA on request.
>
> Role signature: Security Lead, GLOW Ops

### 8.3 Penetration test summary + remediation SLAs

> **Penetration test summary — [YYYY-MM-DD]**
>
> - Tester: [independent firm name] (summary contains no tester or employee names)
> - Scope: web application, partner/admin APIs, authentication and MFA flows,
>   tenant isolation, agent enrollment/heartbeat endpoints, MCP endpoint, Intune
>   OAuth flow
> - Method: [black-box / grey-box] using synthetic test data; no production
>   customer data used
> - Findings: [X critical, Y high, Z medium, W low]
> - Remediation status: [all critical/high remediated; retest completed on
>   YYYY-MM-DD]
> - Remediation SLAs: Critical 7 days, High 30 days, Medium 90 days, Low next
>   release or 180 days
>
> A full report is available under NDA. Role signature: Security Lead, GLOW Ops

### 8.4 Data residency / outside customer tenant

Use the answer in §5. Attach or link the subprocessor table.

### 8.5 Logging & monitoring clarification

> GLOW Ops maintains application logs on its hosting platform and an
> `audit_events` audit trail in its database for privileged actions (deploys,
> key minting/revocation, Intune connections, policy changes, admin actions).
> Security logs are reviewed [monthly] by the Operations Lead and retained for
> at least [12 months] where practical. Our Logging & Monitoring Policy is
> reviewed at least annually and is available under NDA. The earlier response
> marked logging policy as "No" because the formal policy was not yet
> documented; the technical logging and quarterly/monthly review process is in
> place and the policy has been/will be updated to match.

### 8.6 Breach notification commitment

> GLOW Ops will notify affected customers without undue delay and in any event
> within [72] hours after confirming a security incident that affects their
> data, and will provide information reasonably requested to meet their own
> notification obligations. This commitment is [reflected in / will be added
> to] our contract terms and matches our Incident Response & Breach Notification
> Policy and CAIQ-Lite response (SEF-07.2). If your contract states a different
> window, the contract governs.

### 8.7 Security awareness training program

> All GLOW Ops personnel complete security awareness training at onboarding
> and annually thereafter. Content covers phishing and social engineering,
> password/MFA hygiene, secure handling of secrets and API keys, data handling
> and privacy, incident reporting, acceptable use, and remote-work security.
> Engineers additionally complete secure coding training covering OWASP Top 10
> risks, code review, dependency hygiene, and secrets management. Completion
> is tracked by the Operations Lead and reviewed annually. Records are available
> as evidence under NDA.

### 8.8 SDLC policy summary

> GLOW Ops follows a documented SDLC: version-controlled development in GitHub,
> peer review and required checks before merge to `main`, automated unit tests
> and tenant-isolation tests before release, versioned database migrations,
> separate production and test environments, no customer data in test/dev,
> dependency vulnerability scanning, and a reproducible CI build for the Windows
> agent with optional code signing. Changes to production are deployed through
> the hosting pipeline and logged. The full SDLC Policy is available under NDA.

---

## 9. 30 / 60 / 90 day action plan

### Next 30 days
- [ ] Finish rotating all secrets exposed in chat per `docs/deploy/secrets-inventory.md`; redeploy; verify.
- [ ] Write SDLC, Logging & Monitoring, Incident Response & Breach Notification, and Security Awareness Training policies (role owners, effective date).
- [ ] Align breach notification window across policy, CAIQ, and contract/DPA.
- [ ] Run `python -m unittest discover` and `supabase/tests/rls_cross_tenant.sql`; archive redacted evidence.
- [ ] Run manual tenant-isolation checklist (§3.3) with two synthetic accounts; fix anything found.
- [ ] Enable GitHub branch protection and secret scanning; run `pip-audit` and a secret scan.
- [ ] Confirm and document exact regions/backups for Railway, Supabase, Clerk, Stripe, Resend (screenshots/links, dated).

### Next 60 days
- [ ] Request quotes and select an independent penetration-test firm; sign SOW with safe harbor; schedule test window.
- [ ] Complete baseline CAIQ-Lite with cross-checked answers and evidence index; get role sign-off.
- [ ] Publish/refresh subprocessor and data-map summary; add security review request path on `/security.html` if desired.
- [ ] Add backup restore test and record RTO/RPO results.
- [ ] Add log review calendar + alert conditions (failed auth spikes, admin changes, deploy failures).

### Next 90 days
- [ ] Complete first third-party penetration test, remediate by SLA, retest Critical/High, produce summary letter.
- [ ] Run incident response tabletop; update policy from lessons learned.
- [ ] Decide SOC 2 / ISO 27001 timeline and budget; engage auditor/consultant if approved.
- [ ] Institute annual review calendar: CAIQ-Lite (12 months), pen test (12 months), policies (12 months), access review (quarterly), training (annual + onboarding), key rotation (quarterly; next target 2027-03-15).

### Zero Trust track (deferred backlog — created 2026-12-20)

Full methodology, current-state gap analysis, and per-item checklists: `zero-trust-integration.md`. Tracker IDs: `../logs/improvement-tracker.md` (ZT-1a…ZT-2f, ZT-P1…ZT-P6). Principles: verify explicitly, least privilege (JIT/JEA), assume breach.

**Phase ZT-1 (start here when security work resumes):**
- [ ] Enforce MFA/SSO on every console sign-in; disable legacy cookie/password path in production
- [ ] Entra enterprise SSO into Clerk; validate `amr`/`acrs`/`auth_time`/device claims
- [ ] Step-up + JIT/JEA elevation (with expiry and `audit_events`) on sensitive endpoints
- [ ] Rate limits + anomaly logging on agent, partner-auth, and `/mcp` endpoints
- [ ] Rotate overdue secrets; enable branch protection, secret scanning, `pip-audit` in CI; add `/.well-known/security.txt`

**Phase ZT-2 (30–60 days):**
- [ ] Agent device-token rotation/expiry, request signing, one-time join keys for push channels
- [ ] Narrow Intune Graph permissions; split sync-only vs privileged operations
- [ ] Workload identity (short-lived Entra tokens) for `/mcp` and partner API
- [ ] Negative tests: token replay, step-up enforcement, rate limits
- [ ] SIEM export (Sentinel / customer webhook) + alert rules; tamper-evident audit trail
- [ ] PII redaction, data classification, WAF, home-tenant enterprise-app hardening (PIM, break-glass, security defaults)

**Phase ZT-P (customer-facing — "Zero Trust with GLOW Ops"):**
- [ ] Entra SSO enterprise app + customer Conditional Access experience
- [ ] Intune custom compliance pack from GLOW Score checks → Conditional Access "Require compliant device"
- [ ] Risk tier written to Entra device extension attributes → dynamic groups / CA targeting
- [ ] Alert-driven Intune remediation behind JIT approval + audit
- [ ] Zero Trust signal export + "Zero Trust signals" MCP tool/API
- [ ] Zero Trust posture report in the console

---

## 10. Tracker template

Use this table (in the private compliance folder) for every incoming review.

| Date received | Requesting customer | Due date | Artifacts requested | Status | Sent date | Commitments made | Follow-up |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |

**Evidence folder layout (private, access-controlled):**

```text
security-review/
  questionnaires/     CAIQ-Lite-YYYY-MM-DD.pdf, answer workbooks
  policies/           signed PDFs with effective dates
  pen-tests/          full reports + summary letters (restricted)
  test-evidence/      redacted outputs from §3, dated
  data-map/           subprocessor table, provider confirmation links
  contracts/          DPA/MSA security terms and breach notification clauses
```

---

## 11. Cross-references

- `docs/architecture/production-architecture.md` — hosts, regions, database topology, tenancy enforcement
- `docs/architecture/architecture-design.md` — security and tenancy design, integrations, environment catalog
- `docs/deploy/secrets-inventory.md` — secret locations, rotation process and cadence
- `docs/deploy/MASTER-deploy-playbook.md` — environment variables and deployment
- `security.html` — public security and tenant-isolation promises
- `supabase/tests/rls_cross_tenant.sql` — database isolation proof
- `live/test_*.py` — automated test suite
