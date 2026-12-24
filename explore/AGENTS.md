# AGENTS.md — `explore/`

Single static page: `index.html` — **Explore** (`https://getglowop.com/explore`). Consolidates the former Facts and Resources, Market Analysis, GLOW Ops Calculator, and Save Money and the Environment pages into one simple page. Shared root site chrome; no build step.

Sections (anchor links): `#facts`, `#sources`, `#market`, `#calculator` (the interactive calculator script is inline at the bottom of the file), `#savings` (part-by-part repair cost / CO₂e / water comparison table; numbers mirror `live/cost_model.py` `DEFAULT_ASSUMPTIONS` and `live/score.py` `PART_SPEND`).

The next step in the journey (`site-kinetic.js` → `JOURNEY`) is `/security/tenant-isolation`. Old routes (`/resources/facts`, `/resources/screening-calculator`, `/why/market`, `/why/leverage`, `/resources/sources`) redirect here via `live/server.py` `marketing_redirects` and the redirect stubs left in those folders.
