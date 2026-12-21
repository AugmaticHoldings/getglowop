# AGENTS.md — `electric/`

Standalone concept marketing page for GLOW Ops ("the electricity" positioning: a monthly device decision that arrives with proof, dollars, and a next step).

- `index.html` — single-page marketing site (hero, problem, how it works, tenant & global visibility, six calls, impact, pricing, CTA, footer). Hero/how copy uses the owner's plain-spoken voice: lightweight agent sends data to the customer's dedicated tenant, global visibility across all customers, no hours reading logs and CPU charts.
- `electric.css` — brand-new standalone stylesheet (paper + ink + lime, Fraunces/Inter/IBM Plex Mono). Does not load `site.css`, `site-nav.js`, or `site-foot.js`.

No build step, no JavaScript. Self-contained; links point at existing routes (`/partner/sign-up`, `/start/demo`, `/resources/sources`, `/security/tenant-isolation`, `/privacy/`, `/terms/`, `/support/`).

It is served by `live/server.py` from the repo-root `MARKETING_ROOT` at `/electric/` once deployed. Keep public-web rules: no street address, city, ZIP, phone, owner name, or internal vendor stack.
