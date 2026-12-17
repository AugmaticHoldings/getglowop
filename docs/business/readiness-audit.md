# GLOW Ops — business readiness audit

**Audit date:** 2026-12-16
**Scope:** website legal pages, billing/trial consistency, entity/name disclosures, email/DNS, tax, support, security headers, and off-site profiles.
**Disclaimer:** operational review, not legal or tax advice. Have a New York attorney and CPA review the Terms, Privacy Policy, sales-tax position, and assumed-name question before scaling paid sales.

## Verdict

GLOW Ops is **technically ready to take a first paying customer**, but **not fully clean on the business/legal side**. There are five things to close before or immediately after the first real paid subscriber:

1. **Stripe business profile points at the wrong domain and trial length** (setup log §9.1 still shows `getglowops.com` with an `s` and a 30-day trial description). Wrong URLs/email mean Stripe's receipts/checkout link to a non-resolving domain.
2. **NY sales tax is not being collected** — Stripe Tax is active but no registration exists, so the taxability reason is `not_collecting`. New York Certificate of Authority is still open per the setup log.
3. **Assumed-name (DBA) filing for "GLOW Ops" is not done**; the site uses the brand name while Terms/Privacy disclose Augmatic Holdings LLC. Fix the filing and/or confirm with counsel what the site must show.
4. **Support inbox and phone need a real test** — MX records exist for `getglowop.com` via Cloudflare Email Routing, but delivery of an actual test message was never recorded, and the phone number on `/support` should be verified as live.
5. **Terms/Privacy were too thin** — expanded in this pass (see below), but an attorney should review them once before the first contract.

## Status update — 2026-12-17

| Blocker | Status |
|---|---|
| 1 — Stripe business profile wrong domain/trial | **RESOLVED (verified in Stripe Dashboard paste 2026-12-17).** Legal business name `AUGMATIC HOLDINGS LLC`, public business name `GLOW Ops`, website `https://getglowop.com/`, support email `support@getglowop.com`, support phone `(631) 707-5433`, address `25 James Street, Apt 1, Babylon, NY 11702`, Terms `https://getglowop.com/terms`, Privacy `https://getglowop.com/privacy`, Support `https://getglowop.com/support`, statement descriptor `GLOWOPS`, account status Verified. Live payment link shows "Try GlowOps platform · 14 days free · $59/mo". Note: the hosted payment-link footer still links Stripe's own Terms/Privacy (see Blocker 7). |
| 2 — Stripe legal name | **RESOLVED** — Stripe shows legal name `AUGMATIC HOLDINGS LLC` (no sole-member line). |
| 3 — NY sales tax / Certificate of Authority | **STILL OPEN — TR-570 does NOT satisfy this.** TR-570 (LLC/LLP Request for Information) was returned 2026-12-16; the temporary TF number issued in response is a temporary NY Tax Dept correspondence/processing ID, **not** a Certificate of Authority or Sales Tax ID, and does not elect a tax classification. Tax class remains single-member LLC disregarded → Schedule C. Still needed: CPA confirmation whether NY SaaS is taxable, then Form DTF-17 / NY Business Express registration (Certificate of Authority) and add NY in Stripe Tax. If an S-corp election was intended, that is IRS Form 2553 + NY Form CT-6. |
| 4 — Assumed-name filing for GLOW Ops | Still open (Stripe public name `GLOW Ops` is set, but NY DOS assumed-name filing is separate). |
| 5 — Business bank account | **PROGRESS** — Relay Business Checking is open (ending 5589; reconciled in Frappe Books, balance $127.02). Mastercard 6358 LLC card active in books; **Wells Fargo + Chase business credit cards on the way**. Still to verify: Stripe payouts point to Relay. |
| 6 — Support email/phone | Still to test end-to-end. |
| 7 — Checkout recurring-billing consent / custom text | Still open (code + Payment Link settings). |
| 8 — `pay.getglowops.com` typo in setup log | Confirm Stripe `pay.getglowop.com` (singular) domain in Dashboard; fix setup-log references. |

Additional finding: Stripe **Management and ownership** shows **Brandon Sardelli — Incomplete**. Complete that section in Stripe Dashboard (Settings → Business → Management and ownership) so verification/ownership requirements are finished.

## What is already in place

| Area | Status |
|---|---|
| Legal entity | **Augmatic Holdings LLC** (NY LLC), EIN received, Articles filed, operating agreement signed 2026-12-16 |
| W-9 | Signed 2026-12-16 |
| Terms / Privacy / Support pages | Live at `/terms`, `/privacy`, `/support`; entity name + New York LLC status disclosed; street address removed 2026-12-16 (email-only contact) |
| Checkout | Stripe live subscription: $59/mo platform, 5 devices included, overage tiers, 14-day trial; customer portal configured |
| Authentication | Clerk production keys live (`/api/health` reports Clerk enabled) |
| Data | Supabase Postgres (`DATABASE_URL`), tenant isolation policies, `/api/health` returns `database: supabase` |
| Agent | v0.4.5 published; signed/unsigned build pipeline in GitHub Actions |
| Website SEO | Titles/descriptions, Open Graph/Twitter, Organization + WebPage + Breadcrumb schema, sitemap, robots.txt |
| LinkedIn | Company page `linkedin.com/company/getglowop` exists; copy guide in `docs/marketing/linkedin.md` |
| Email DNS | MX (Cloudflare Email Routing), SPF, DMARC (`p=quarantine`) exist for `getglowop.com` |
| Stripe tax settings | Tax behavior exclusive, SaaS tax code `txcd_10103101`, address on file |

## Blockers to fix before/at first sale

| # | Issue | Evidence | Fix |
|---|---|---|---|
| 1 | Stripe profile uses `getglowops.com` (plural, does not resolve) for Terms/Privacy/Support URLs and support email | `docs/logs/setup-log.md` §9.1; DNS check 2026-12-16: `getglowops.com` NXDOMAIN | In Stripe Dashboard → Settings → Business: set support email `support@getglowop.com`, Terms `https://getglowop.com/terms`, Privacy `https://getglowop.com/privacy`, Support `https://getglowop.com/support`. Also correct the "30-day trial" product description to **14 days** and DBA to **GLOW Ops** |
| 2 | Stripe legal name carries IRS EIN name (sole-member line) | setup log §9.1 | Call IRS 800-829-4933 for corrected Letter 147C, then update Stripe legal name. Until then, billing may show the long EIN name |
| 3 | Stripe Tax not collecting; NY Certificate of Authority open | setup log §9.2, §12; NY is physical-presence | Register with NY Tax Dept, add NY registration in Stripe Tax, confirm tax is added at checkout. Consult CPA on SaaS taxability and filing frequency |
| 4 | No assumed-name filing for "GLOW Ops" | setup log §12; NY LLC law expects assumed-name certificate when operating under a name other than legal name | File Certificate of Assumed Name (New York Department of State) for `GLOW Ops`, or confirm with counsel. Keep entity disclosure in Terms/Privacy |
| 5 | Business bank account not opened | `01-Legal/Formation/STATUS.md`: "Business bank: Do next" | Open Relay/Mercury account, connect Stripe payouts to it, move business spend to business card |
| 6 | Support email and phone unverified | setup log §12; `/support` shows support@getglowop.com and +1 (631) 707-5433 | Send a test email to support@getglowop.com from outside and confirm it arrives; confirm the phone number rings/voicemail is monitored |
| 7 | No explicit checkout consent to recurring billing/terms | `live/billing.py` checkout session has no `consent_collection` or custom text | In Stripe Payment Link settings and Checkout Session code, require terms acceptance and show recurring-charge/cancellation text. Relevant to state auto-renewal laws |
| 8 | `pay.getglowops.com` typo appears in setup note for portal/config | setup log §9.4 | Confirm Stripe portal/domain settings point to **`pay.getglowop.com`** (which resolves to Stripe hosted-checkout) not the plural |

## Legal pages — what changed in this pass

Expanded and published in this repo (pushed to `main`):

### Terms of Service (`/terms`)
Now covers: eligibility and authorized business use; trial terms (14 days, 5 devices, card required, auto-conversion, device expiry); subscription and overage fees; 30-day notice for price changes; cancellation and no partial-period refunds (except where required by law); acceptable use (including authorized devices only); Customer Data ownership and processor role; security; third-party integrations; intellectual-property ownership of GLOW Score / GLOW OP; disclaimers (decision-support estimates, not savings guarantee/tax/legal advice); limitation of liability cap (fees in prior 12 months or US$100); indemnification; suspension/termination and data export; changes to terms; New York governing law and venue; general provisions.

### Privacy Policy (`/privacy`)
Now covers: controller/processor roles; categories of data collected (account, device, billing, support, logs); what the agent does **not** collect; uses; EEA/UK/Swiss legal bases; cookies (essential only: Clerk, Stripe, local storage; no ad/analytics cookies currently); named subprocessors (Clerk, Stripe, Supabase, Railway, Cloudflare, email SMTP provider, Microsoft for Intune, Google Fonts/jsDelivr); retention (data deleted within 90 days after closure; invoice records up to 7 years); security; privacy rights (access, correction, deletion, portability, objection, no sale/share for ads); international transfers (US); children; changes; contact.

Both pages now carry a **Last updated December 16, 2026** date.

### Website consistency fixes
- Homepage hero note now says **card required · cancel anytime** next to "$0 today".
- Trial page links to Terms and mentions cancel-anytime.

### Security headers added to `live/server.py`
Every response now sends: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera/microphone/geolocation/payment disabled). A strict Content-Security-Policy is **not** set yet because the site uses inline scripts, Clerk, Google Fonts, Maps, and jsDelivr; add and test it separately.

## Operational gaps to close next (not blocking first sale, but buyers/security reviews will ask)

| Area | Gap | Suggested action |
|---|---|---|
| DPA / subprocessor notice | No standalone Data Processing Addendum or subprocessor notice process | Prepare a short DPA template and publish a subprocessor list (Privacy §07 is the starter) |
| Security reviews | Playbook exists (`docs/security/security-review-playbook.md`) but the site has no security page link in footer; `/security/tenant-isolation` exists | Add a trust/security page with data map, subprocessors, encryption, incident contact; keep CAIQ answers ready |
| Vulnerability disclosure | No `security.txt` or published reporting policy | Add `/.well-known/security.txt` with security contact and add a line in Terms/Privacy (Terms/Privacy now say report to support) |
| Uptime / status | No status page or SLA | Optional for early customers; add a simple status page if MSP buyers ask |
| Accessibility | No accessibility statement; custom UI controls exist | Run an accessibility pass (keyboard, focus states, contrast, labels) before enterprise procurement |
| Analytics | No privacy-friendly analytics installed | If adding, choose cookieless (e.g. Plausible) or add consent + update Privacy cookies section |
| Insurance | No record of cyber/general-liability coverage found | Confirm with broker/CPA; B2B contracts and MSP clients often require |
| Trademark | `GLOW Score™` / `GLOW OP™` are common-law marks; no federal filing yet | File with USPTO when ready; do **not** use ® until registered |
| LinkedIn profile | Company type shows "Public Company", size "1 employee", industry "Technology, Information and Internet" | Correct to Privately Held, 1–10 employees, Software Development; update bio from `docs/marketing/linkedin.md` |
| Email deliverability | `support@getglowop.com` delivery not test-proven; sending identity for app email not fully verified in DNS | Send test email; confirm SPF/DKIM/DMARC alignment for the sending domain used by the SMTP/Resend provider |
| Checkout wording | Single payment link may not show trial-end date or recurring charge text | Add custom text to Payment Link and Checkout Session: "$0 today, then $59/mo after 14 days, cancel anytime" |
| Data deletion | No self-serve account closure/export flow; Privacy promises support-assisted process | Define and document the support runbook for export/deletion requests (and test it) |
| Cookie banner | No banner (currently only essential cookies) | Only needed if non-essential cookies/analytics/marketing tags are added |
| Backups | Backup/restore runbook not documented in repo | Document Supabase backup/restore procedure for incident response |

## Practical checklist before taking a real paid customer

- [ ] Correct Stripe dashboard support email, Terms/Privacy/Support URLs, DBA, and 14-day trial description
- [ ] NY sales-tax registration + Stripe Tax registration (or documented decision with CPA)
- [ ] File assumed-name certificate for GLOW Ops (or attorney decision)
- [ ] Open business bank account; reconnect Stripe payouts
- [ ] Send and receive a test email at support@getglowop.com; test the phone number
- [ ] Add recurring-charge/cancellation text + terms consent on Stripe checkout
- [ ] Confirm `pay.getglowop.com` (singular) is the configured Stripe domain
- [ ] Attorney review of Terms, Privacy Policy, and DPA need; CPA review of tax
- [ ] Update LinkedIn profile fields and bio
