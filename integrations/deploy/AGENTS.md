# AGENTS.md — `integrations/deploy/`

Single static marketing page: `index.html` — **Deployment & Integrations** (`https://getglowop.com/integrations/deploy`). Covers Intune, agent-based, PowerShell, RMM, and SCCM deployment plus supported platforms. Uses shared root site chrome; no build step or backend code.

Layout: condensed into one `<section>` (`#deploy`) of `.deploy-card` cards (`body.deploy-page` styles are inline in the page's `<style>` block) — hero, the four enrollment channels, supported devices, "Verified today" / "Still limited", and the trial CTA card. Card surfaces/accents follow the same Kinetic × Scandinavian card language as `pricing/index.html` and `why/vision/index.html`. Keep copy intact when editing; all deployment and verification facts live in that single section.
