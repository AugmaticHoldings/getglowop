# Business structure — Augmatic Holdings LLC (one LLC for now)

**Not legal, tax, or banking advice.** Confirm filings with a NY attorney / CPA before you form or transfer entities.
**Updated:** 2026-12-17 (supersedes the 2026-12-02 plan where it conflicts).

Related: `docs/logs/setup-log.md` (entity + Stripe notes), `docs/business/trademark-plan.md` (marks under Holdings), `docs/business/readiness-audit.md`, and the official source documents in `D:\Augmatic Holdings LLC\01-Legal\Tax-Reference\` (`README.md` there indexes the NY/IRS PDFs).

---

## 1. Decision (2026-12-17): stay one LLC; split subsidiaries when revenue is going

**Keep all business lines under Augmatic Holdings LLC for now.** Operate GLOW Ops (getglowop.com), Cards Everyday (cardseveryday.com), the Augmatic Holdings tech consulting/building line, and the other domain brands in the same single-member LLC until one line has real revenue **and** a distinct liability/risk profile.

**Why:**

- Separate LLCs do **not** change federal income tax. A single-member LLC is a disregarded entity (Schedule C). A subsidiary LLC wholly owned by a disregarded parent is also disregarded by default, so income flows to the same Schedule C. Forming LLCs is a legal/liability tool, not a tax-rate tool.
- Each new NY LLC adds filing and publication cost, annual fees, separate books/banking, and time — premature before income.
- The real trigger is **revenue + risk asymmetry**, not having three brands.

**Note to split subsidiary LLCs when revenue is going — triggers (form one at a time, owned 100% by Augmatic Holdings LLC):**

- The line has consistent, meaningful revenue and signed customer contracts; or
- It holds customer data or processes payments at volume (GLOW Ops SaaS, Cards Everyday); or
- It needs its own S-corporation election or payroll; or
- An investor, partner, or buyer wants that brand alone; or
- A liability event is threatened (data, IP, consumer, or contract dispute).

Expected order if triggers fire: **GLOW Ops first** (SaaS + customer data + live Stripe), then **Cards Everyday** (consumer payments), then consulting if larger client contracts/subcontractors. Do not split all at once.

**NY has no Series LLC.** New York's LLC Law has no domestic series-LLC statute; do not plan around series liability separation. If a split is needed, form a separate NY LLC.

---

## 2. What is true now (2026-12-17)

| Slot | Today |
|---|---|
| Legal entity | **Augmatic Holdings LLC** (NY single-member LLC), EIN on file |
| Tax class | Single-member LLC → disregarded entity → **Schedule C** on owner's 1040; year end December |
| Operating brands | **GLOW Ops** (getglowop.com), **Cards Everyday** (cardseveryday.com), **Augmatic Holdings** (consulting / building); other domain brands in ledger: Super Pars Golf, Brandonify, Lumen AI Music, Lumen Listening Rooms, Private AI Hardware, Solabox, Augmatic Network |
| DBA / assumed name | **Not filed yet.** Bank/card applications submitted under the legal name only (Augmatic Holdings LLC, no DBA). File the NY Certificate of Assumed Name ($25 each) for `GLOW Ops` and `Cards Everyday` before listing those DBAs on bank/card apps, Stripe, or the DTF-17 DBA line |
| Stripe | **Augmatic Holdings LLC** account for GLOW Ops (live subscription); **Cards Everyday** has its own Stripe account. Both under the LLC legal entity |
| Banking | **Relay Business Checking is open** (ending 5589) — reconciled in Frappe Books, balance $127.02 |
| Credit cards | **Mastercard 6358 (LLC Card)** active in books ($90.58); **Wells Fargo + Chase business credit cards on the way** |
| Books | Frappe Books `Frappe Books\GLOWOps.books.db`; brand tags on receipt terms + `BILLS.md` Brand tags section (2026-12-17) |
| Insurance | Decided: get **E&O + cyber insurance when the first cyber/tech sale is made** (before real customer data at scale) |
| Consumer legal pages | Each consumer-facing product has its own terms, privacy, refund, and delivery terms: GLOW Ops (`/terms`, `/privacy`), Cards Everyday (`/terms`, `/privacy`, `/refunds`, delivery section), Augmatic Holdings holding-company site (`/terms`, `/privacy`) |
| Assumed-name / address rule | Public pages show the legal entity name where required; street address removed from GLOW Ops public pages (email-only contact); no personal names on public pages |

**How it works in practice:** one LLC does everything. Revenue, liability, Stripe, cards, and contracts sit on Augmatic Holdings LLC. GLOW Ops and Cards Everyday are brands/product lines under Holdings.

```text
Augmatic Holdings LLC (NY, one EIN)
├── GLOW Ops (brand; getglowop.com; GLOW Ops Stripe profile under Holdings)
├── Cards Everyday (brand; cardseveryday.com; own Stripe account under Holdings)
├── Augmatic Holdings consulting / building (brand; augmaticholdings.com)
└── other domain brands (Solabox, Super Pars Golf, Lumen, …)
```

---

## 3. Sales tax — one LLC, one Certificate of Authority can cover all lines

- **Yes, one New York Certificate of Authority can cover all lines** operated by the LLC. The Certificate of Authority is issued to the **legal entity** (Augmatic Holdings LLC, one EIN), not to each brand. All taxable sales by the LLC are reported on the LLC's sales tax return(s) for its location.
- **Form DTF-17 / NY Business Express** — apply at least **20 days before** making taxable sales; do not make taxable sales until the Certificate of Authority is received. The DTF-17 asks for the LLC's legal name, EIN, and DBA/trade name (if any); to use a DBA/trade name you must first file the Certificate of Assumed Name with NYS DOS and enter the name exactly as on that certificate.
- **One physical location (Babylon)** = one certificate and one return. Multiple permanent business locations would require either separate certificates/returns or Form DTF-17-ATT consolidated filing.
- **Product taxability differs per line** — confirm all three with the CPA before collecting:
  - **GLOW Ops (hosted SaaS)** — NY treats prewritten software via **remote access / hosted** as taxable (Tax Bulletin ST-128; TSB-A-13(32)S). Add NY registration in Stripe Tax after registration.
  - **Augmatic Holdings consulting/custom building** — services generally exempt unless enumerated; custom software built to a client's specs is excluded from prewritten software; prewritten software modified for a customer stays taxable unless the custom change is separately stated. Mixed contracts need careful allocation.
  - **Cards Everyday (e-cards / gift cards)** — consumer card/gift-card treatment has its own rules; have the CPA review before collecting.
- **TR-570 is NOT a sales-tax registration.** It is the LLC/LLP Request for Information questionnaire. The temporary TF number is a temporary Tax Department processing ID, not a Sales Tax ID / Certificate of Authority. TR-570 does not elect a tax classification. Tax class remains single-member LLC → disregarded → Schedule C. (An S-corp election, if ever wanted, is IRS Form 2553 + NY Form CT-6.)
- **Annual NY LLC filing fee (IT-204-LL):** $25 for a disregarded-entity LLC with any NY-source income/gain/loss/deduction, due **March 15, 2027** for calendar-year 2026; no extension.
- **Official source documents:** `D:\Augmatic Holdings LLC\01-Legal\Tax-Reference\` (README indexes DTF-17, ST-128, ST-175, Publication 750, IT-204-LL, CT-6, Form 2553, DOS-1338-f, DOS-1708-f, etc.).

---

## 4. Banking, cards, and books

- Bank/card applications: **legal name only — Augmatic Holdings LLC, no DBA listed.** If a bank/card asks for a DBA later, file the assumed-name certificate first.
- Keep all business spend on business accounts/cards; no personal money mixed in. Personal → LLC funding = **Owner contribution** (record it).
- Brand tags in Frappe Books (since 2026-12-17): `[Brand: ...]` appended to PurchaseInvoice `terms` + Brand column in `02-Finance\Expenses\BILLS.md`. No ledger/balance changes. DeepSeek API receipts are tagged `GLOW Ops / Cards Everyday / Augmatic Holdings (equal thirds)` as an interim allocation; use separate DeepSeek API keys per brand going forward so future bills can be allocated to actual usage. Amazon envelopes and USPS → Augmatic Holdings. Cursor (~$21.75 due 2026-12-26) is not posted yet — confirm split across businesses when it arrives.
- Optional later: separate Relay accounts/sub-accounts per brand for cleaner cash visibility — not required for the liability shield.

---

## 5. When a line splits into a subsidiary LLC (process)

1. **Trigger met** (revenue + risk — see §1).
2. Form `[Brand] LLC` in NY (or as counsel advises); get its own EIN.
3. **Ownership:** 100% membership interest owned by **Augmatic Holdings LLC** (not you personally). Operating agreement/ledger says so.
4. **Bank/cards/books:** own bank account, own card, separate books/Stripe as appropriate.
5. **Move the line:** legal pages → contracting entity = new LLC; Stripe requires a new account in the new LLC's legal name/EIN (catalog/subscriptions/history do not transfer — rebuild, migrate customers carefully, cancel old at period end); vendors move to the new card/bank; trademarks/IP licensed or assigned with counsel.
6. **Housekeeping:** keep legal formalities, no commingled funds; intercompany arrangements documented.

**Costs per new NY LLC:** formation filing + **publication requirement** (two newspapers, six consecutive weeks; fees vary by county) + Certificate of Publication $50 + **$25/yr IT-204-LL** + **$9 biennial statement** + separate bookkeeping/banking. This is why waiting is reasonable.

---

## 6. Hard constraints

- **Stripe does not transfer** to a new LLC — new entity ⇒ new Stripe account; rebuild catalog, migrate customers, cancel old subs at period end.
- **EIN name** is the IRS legal name; brand/DBA names do not replace it on tax or many bank forms.
- **Assumed name (NY DOS):** $25 per name for an LLC, no county fee (form DOS-1338-f; legal name must match DOS records).
- **Publication deadline:** ~**2027-03-23** (formed 2026-11-23 + 120 days; Rockland County). Missing it suspends the LLC's authority to do business (contracts remain valid; late filing cures).
- **NY Biennial Statement:** November 2028 (first, $9); every two years in the formation anniversary month.
- **Keep secrets private:** never store API keys, passwords, SSNs, full card/bank numbers in notes or repos — last 4 only. Business/tax reference folders hold only public government documents.

---

## 7. Cheat sheet

| Question | Answer |
|---|---|
| Who is the legal business today? | Augmatic Holdings LLC (NY single-member LLC) |
| Are GLOW Ops / Cards Everyday separate companies? | No — brands/lines under Holdings |
| Have we filed a DBA yet? | No — bank/card applications stand in the legal name only |
| When to split? | When revenue is going on a line + distinct liability/risk — one at a time, owned by Holdings |
| Federal income tax now? | Disregarded LLC → Schedule C (same regardless of brand count) |
| One sales-tax Certificate of Authority for all lines? | Yes — issued to the LLC (one legal name/EIN); register with DTF-17 / NY Business Express ≥20 days before taxable sales; add NY in Stripe Tax |
| TR-570 / temporary TF number = sales tax registration? | No — it is only the LLC/LLP Request for Information / temporary processing ID |
| Insurance? | Get E&O + cyber when the first cyber/tech sale happens |
| NY Series LLC? | Does not exist in NY |
| Annual deadlines | IT-204-LL $25 due Mar 15; personal 1040 + IT-201 + Schedule C due Apr 15; biennial statement in Nov (every 2 yrs); publication deadline ~Mar 23, 2027 |
