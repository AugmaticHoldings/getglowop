# GLOW Ops — business readiness audit

**Audit date:** 2026-12-16 · **Status refreshed:** 2026-12-17
**Scope:** website legal pages, billing/trial consistency, entity/name disclosures, email/DNS, tax, support, security headers, and off-site profiles.
**Disclaimer:** operational review, not legal or tax advice. Have a New York attorney and CPA review the Terms, Privacy Policy, sales-tax position, and assumed-name question before scaling paid sales. Official source documents are saved in `D:\Augmatic Holdings LLC\01-Legal\Tax-Reference\` (see its `README.md`).

## Verdict (as of 2026-12-17)

GLOW Ops is **technically ready to take a first paying customer**, and the business plumbing is now mostly in place: the legal entity is formed, Relay business checking is open, the Stripe profile is verified under `AUGMATIC HOLDINGS LLC` / public name `GLOW Ops`, and the website legal pages are expanded and live.

**Still open before/at the first paid sale:**

1. **NY sales tax** — no Certificate of Authority yet; Stripe Tax is not collecting. TR-570 + the temporary TF number is **not** a sales-tax registration (see §Sales tax).
2. **Assumed-name (DBA) filings** for `GLOW Ops` and `Cards Everyday` — not yet filed. Bank/card applications have only used the legal name `Augmatic Holdings LLC`, so no mismatch there.
3. **Checkout consent / custom text** for recurring billing and Terms — still to add (code + Payment Link settings).
4. **Support email + phone** — end-to-end test not yet recorded.
5. **Stripe Management and ownership** shows `Brandon Sardelli — Incomplete` — finish it.

Do **not** split into separate LLCs yet: one LLC can cover all lines, and one NY Certificate of Authority can cover all lines the LLC sells. Split a subsidiary LLC only when revenue is going and risk justifies it (see `business-structure.md`).

## Current status by area

| Area | Status (2026-12-17) |
|---|---|
| Legal entity | **Augmatic Holdings LLC** (NY single-member LLC), EIN received, Articles filed, operating agreement signed 2026-12-16, W-9 signed |
| Entity structure | **One LLC for all lines (GLOW Ops, Cards Everyday, Augmatic Holdings consulting, other domain brands).** NY has no Series LLC. Subsidiary LLC trigger: revenue is going + distinct liability/risk — one at a time, owned by Holdings (`business-structure.md`) |
| Stripe business profile | **RESOLVED & verified in Dashboard** — legal name `AUGMATIC HOLDINGS LLC`, public business name `GLOW Ops`, website `https://getglowop.com/`, support email `support@getglowop.com`, support phone `(631) 707-5433`, support address `25 James Street, Apt 1, Babylon, NY 11702`, Terms `https://getglowop.com/terms`, Privacy `https://getglowop.com/privacy`, Support `https://getglowop.com/support`, statement descriptor `GLOWOPS`, account status **Verified**. Live payment link confirms "Try GlowOps platform · 14 days free · $59.00/month" |
| Stripe Management and ownership | **Open** — Brandon Sardelli shows **Incomplete**; complete in Stripe Dashboard → Settings → Business → Management and ownership |
| Stripe Tax / NY sales tax | **Open.** Stripe Tax active (`txcd_10103101`, exclusive) but no registration → NY `not_collecting`. Need CPA review then NY Certificate of Authority (DTF-17 / NY Business Express) ≥20 days before taxable sales, then add NY registration in Stripe Tax. **TR-570 and the temporary TF number are not a Certificate of Authority and do not elect a tax class** — tax class stays single-member LLC disregarded → Schedule C |
| Sales tax — one LLC covers all lines? | **Yes** — Certificate of Authority is issued to the legal entity (one EIN); all taxable sales by the LLC report on its return(s). DTF-17 asks for legal name + EIN + one DBA/trade name; file Certificate of Assumed Name first if using a DBA. Product taxability still differs per line (GLOW Ops hosted SaaS generally taxable; consulting/custom build and Cards Everyday need CPA review). Source docs in `01-Legal/Tax-Reference/` |
| Assumed-name (DBA) filing | **Open** — file Certificate of Assumed Name (DOS-1338-f, **$25 each**, no county fee for LLCs) for `GLOW Ops` and `Cards Everyday` before listing DBAs on bank/card apps, Stripe, or DTF-17 |
| Bank | **Relay Business Checking open** (ending 5589) — reconciled in Frappe Books, balance $127.02. Bank/card applications submitted under **legal name only** (no DBA) |
| Credit cards | **Mastercard 6358 (LLC Card)** active in books ($90.58); **Wells Fargo + Chase business credit cards on the way**. Add each as its own liability account in Frappe Books and post only from actual statements/receipts |
| Books | Frappe Books `GLOWOps.books.db`; brand tags added 2026-12-17 (PurchaseInvoice `terms` + `BILLS.md` Brand tags table); DeepSeek receipts tagged equal thirds across GLOW Ops / Cards Everyday / Augmatic Holdings (interim; use separate API keys per brand going forward); Amazon envelopes + USPS → Augmatic Holdings; Cursor (~$21.75 due 12-26) pending, split to confirm |
| Insurance | **Decided:** get **E&O + cyber insurance when the first cyber/tech sale is made** (before real customer data at scale) |
| Legal pages | Live at `/terms`, `/privacy`, `/support`; expanded Terms (17 sections) and Privacy (14 sections), Last updated December 16, 2026; street address removed from public pages 2026-12-16 (email-only contact) |
| Consumer product legal pages | Each consumer-facing product has its own terms, privacy, refund, and delivery terms: **GLOW Ops** (`/terms`, `/privacy`); **Cards Everyday** (`/terms`, `/privacy`, `/refunds`, delivery section in `src/legal.ts`); **Augmatic Holdings** site (holding-company Terms/Privacy) |
| Checkout / website | $59/mo live subscription, 5 devices included, overage tiers, 14-day trial; homepage hero states "card required · cancel anytime"; trial page links to Terms |
| Authentication / data | Clerk production keys live; Supabase Postgres (`DATABASE_URL`); `/api/health` returns database supabase |
| Website SEO / security | Titles/descriptions, OG/Twitter, Organization + WebPage + Breadcrumb schema, sitemap, robots.txt; security headers live (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) |
| LinkedIn | Company page `linkedin.com/company/getglowop` exists; copy guide in `docs/marketing/linkedin.md`; still to fix profile fields (Privately Held, 1–10 employees, Software Development) |
| Email DNS | MX (Cloudflare Email Routing), SPF, DMARC (`p=quarantine`) exist for `getglowop.com`. Delivery test still to do |
| Publication (NY LLC) | In progress via NYLLC in **Rockland County**; deadline **~2027-03-23** (120 days from 2026-11-23). File Certificate of Publication DOS-1708-f with affidavits + $50; missing it suspends authority to do business (late filing cures) |

## Open blockers / tasks (updated 2026-12-17)

| # | Item | Status | Next action |
|---|---|---|---|
| 1 | Stripe profile wrong domain/trial length | **RESOLVED** (Dashboard paste 2026-12-17) | Keep as is; hosted payment-link footer still links Stripe's own Terms/Privacy (see #4) |
| 2 | Stripe legal name | **RESOLVED** — shows `AUGMATIC HOLDINGS LLC` | — |
| 3 | NY sales tax / Certificate of Authority | **OPEN** | CPA review of taxability per line; register NY Certificate of Authority via DTF-17 / NY Business Express ≥20 days before first taxable sale; add NY in Stripe Tax; confirm tax appears at checkout |
| 4 | Checkout recurring-billing consent / custom text | **OPEN** | Implement `consent_collection` / `custom_text` in `live/billing.py` `start_trial_checkout` + Payment Link custom text: "14 days free, then $59/mo, cancel anytime"; link Terms/Privacy |
| 5 | Assumed-name filing for `GLOW Ops` + `Cards Everyday` | **OPEN** | File Certificate of Assumed Name (DOS-1338-f, $25 each) with NY DOS; save receipts in `01-Legal/Formation/` |
| 6 | Support email + phone verification | **OPEN** | Send test email to support@getglowop.com (Cloudflare Email Routing rule Enabled + destination Verified); call +1 (631) 707-5433; confirm voicemail/forwarding |
| 7 | Stripe Management and ownership | **OPEN** | Complete Brandon Sardelli's details in Stripe Dashboard → Settings → Business → Management and ownership |
| 8 | Confirm Stripe `pay.getglowop.com` (singular) | **OPEN** | Confirm Stripe hosted-checkout/payment domain is `pay.getglowop.com` (resolves to `hosted-checkout.stripecdn.com`), not the plural typo in the setup log |
| 9 | Insurance | **DECIDED** | Buy E&O + cyber when first cyber/tech sale happens |
| 10 | NY publication | **IN PROGRESS (NYLLC)** | Follow up Dec 18 2026; hard deadline ~2027-03-23 |
| 11 | Support inbox delivery proof | **OPEN** | Same as #6; also test in-app trial reminder email if SMTP is configured |

## Corrections made to earlier notes (2026-12-17)

- `docs/logs/setup-log.md` §9.1/§12 still contain the older **plural** `getglowops.com` domain, a 30-day trial description, and old open items. The Stripe Dashboard (verified 2026-12-17) uses **`getglowop.com`** everywhere, **14-day** trial, legal name **AUGMATIC HOLDINGS LLC**, public name **GLOW Ops**. A correction note is at the top of `setup-log.md`.
- Earlier readiness notes said "business bank: do next" / "Chase card in progress" — Relay checking is **open** and Mastercard 6358 is active; Wells Fargo + Chase business cards are on the way. Bank/card applications used the legal name only (no DBA).
- Earlier notes treated TR-570/temporary TF number as possible sales-tax progress — it is **not** a Certificate of Authority / Sales Tax ID and does not elect tax status.
- `docs/business/business-structure.md` rewritten to the current single-LLC decision, split triggers, banking facts, brand tags, and one-Certificate-of-Authority answer.

## Legal pages — what was shipped 2026-12-16

Expanded and published in the getglowop repo (pushed to `main`):

### Terms of Service (`/terms`)
Eligibility; trial (14 days, 5 devices, card required, auto-conversion, device expiry); subscription/overage fees; 30-day notice for price changes; cancellation + no partial-period refunds (except where required by law); acceptable use; Customer Data ownership/processor role; security; third-party integrations; IP (GLOW Score / GLOW OP); disclaimers (decision-support estimates, not a savings guarantee/tax/legal advice); limitation of liability (12-month fees or $100 cap); indemnification; suspension/termination + export; changes; New York governing law/venue; general.

### Privacy Policy (`/privacy`)
Controller/processor roles; data categories; **what the agent does not collect**; uses; EEA/UK legal bases; cookies (essential only: Clerk, Stripe, local storage — no ad/analytics cookies currently); named subprocessors (Clerk, Stripe, Supabase, Railway, Cloudflare, SMTP email provider, Microsoft for Intune, Google Fonts/jsDelivr); retention (90 days after closure; tax records up to 7 years); security; privacy rights; US transfers; children; changes; contact.

Both pages carry a **Last updated December 16, 2026** date. Address removed from public legal/support pages (2026-12-16) per public privacy rule; entity name disclosed where required (`Augmatic Holdings LLC`).

## Operational gaps to close next (not blocking first sale, but buyers/security reviews will ask)

| Area | Gap | Suggested action |
|---|---|---|
| DPA / subprocessor notice | No standalone Data Processing Addendum or subprocessor notice process | Prepare a short DPA template and publish a subprocessor list (Privacy §07 is the starter); `01-Legal/Company-Documents/08-Security-and-Subprocessor-Schedule` exists for customer edition |
| Security reviews | Playbook exists (`docs/security/security-review-playbook.md`); `/security/tenant-isolation` exists | Keep CAIQ answers ready; add a trust/security page if buyers ask |
| Zero Trust | Methodology + gap analysis + phased roadmap written (`docs/security/zero-trust-integration.md`, 2026-12-20) but deferred — no changes implemented yet | When security work resumes: start ZT-1 (enforce MFA/SSO on every sign-in, disable legacy password path in prod, step-up + audit on privileged endpoints, rate limits, rotate secrets, CI guardrails); then ZT-2/ZT-3 backlog in `docs/logs/improvement-tracker.md` |
| Vulnerability disclosure | No `security.txt` | Add `/.well-known/security.txt` with contact (Terms/Privacy now say report to support) |
| Uptime / status | No status page or SLA | Optional for early customers |
| Accessibility | No accessibility statement | Run an accessibility pass before enterprise procurement |
| Analytics | No analytics installed | If adding, choose cookieless or add consent + update Privacy cookies section |
| Trademark | `GLOW Score™` / `GLOW OP™` common-law marks; no federal filing yet | File with USPTO when ready; do **not** use ® until registered |
| LinkedIn profile | Company type shows "Public Company", size "1 employee", industry "Technology, Information and Internet" | Correct to Privately Held, 1–10 employees, Software Development; update bio from `docs/marketing/linkedin.md` |
| Email deliverability | Delivery of support@getglowop.com not test-proven | Send test email; confirm SPF/DKIM/DMARC alignment for the sending provider |
| Data deletion | No self-serve account closure/export flow | Define/test support runbook for export/deletion |
| Backups | Supabase backup/restore runbook not documented in repo | Document procedure for incident response |

## Practical checklist before taking a real paid customer

- [ ] **Stripe profile** — done (verified 2026-12-17)
- [ ] **Relay business checking open** — done; confirm Stripe payouts point to Relay
- [ ] **Stripe Management and ownership** — complete Brandon Sardelli's section
- [ ] **CPA review** of taxability (GLOW Ops SaaS, Cards Everyday, consulting) and filing frequency
- [ ] **NY Certificate of Authority** via DTF-17 / NY Business Express ≥20 days before taxable sales; add NY registration in Stripe Tax; confirm tax at checkout
- [ ] **Assumed-name certificates** for GLOW Ops and Cards Everyday ($25 each, NY DOS)
- [ ] **Add checkout consent/custom text** (recurring-billing disclosure + Terms/Privacy links)
- [ ] **Support email + phone test** end-to-end
- [ ] **Confirm `pay.getglowop.com`** (singular) is the Stripe domain
- [ ] **Attorney review** of Terms, Privacy, DPA need
- [ ] **Insurance** — E&O + cyber at first cyber/tech sale
- [ ] **Update LinkedIn profile** fields + bio
- [ ] **Keep deadlines on calendar** — IT-204-LL Mar 15; 1040/IT-201/Schedule C Apr 15; publication ~Mar 23, 2027; biennial statement Nov 2028 (see `01-Legal/Formation/STATUS.md`)
- [ ] **Split subsidiary LLCs when revenue is going** — watch triggers in `business-structure.md` §1; one at a time, owned by Holdings
