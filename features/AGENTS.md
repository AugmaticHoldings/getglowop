# AGENTS.md — `features/`

Public marketing pages about the product, one static folder per page (`<slug>/index.html`, route `/features/<slug>`). Shared chrome/styles come from the repo root (`site.css`, `site-nav.css`, `site-nav.js`, `site-motion.js`, `site-foot.js`, favicons).

| Folder | Page |
|---|---|
| `glow-op-report/` | **GLOW Op Report** — product page for the device lifecycle report. |
| `how-reports-are-made/` | **The Solution / How a GLOW Op Report is made** — how reports are produced. |
| `repair-pile/` | **Ship the repair pile** — repair/recycling angle. |
| `harbor-clinic/` | **Harbor Clinic sample devices** — demo/sample dashboard page (Harbor Clinic, 148 devices). |

Root-level `how.html`, `cases.html`, `report.html`, `dashboard.html` are related standalone pages; check which one is linked before editing duplicates.
