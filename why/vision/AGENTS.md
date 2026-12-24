# AGENTS.md — `why/vision/`

Single static page: `index.html` — **Our Vision** (`https://getglowop.com/why/vision`). Combines the Problem, the Solution, and the Team in one page (replaces the separate Problem / Solution / Team pages in the top nav). Shares root site chrome (`site.css`, `site-nav.js`, `site-foot.js`); no build step.

Layout: three condensed bordered sections (`#problem` = hero + problem cards, `#solution` = steps + facts, `#team` = team cards + `#next` CTA tile), each a `.vision-panel` card inside `.wrap`. Styled by the "three condensed sections" block at the end of root `kinetic.css` (page loads `kinetic.css?v=kin-9`). Keep all copy intact when editing.

Linked from the primary nav ("Our Vision"), the footer, and the `/why.html` + `/how.html` server redirects in `live/server.py`.
