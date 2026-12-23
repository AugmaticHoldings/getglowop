# AGENTS.md — `resources/`

Public resource/education pages, one static folder per page (`<slug>/index.html`, route `/resources/<slug>`). Shared root site chrome (`site.css`, `site-nav.js`, favicons).

| Folder | Page |
|---|---|
| `tax-and-spend/` | **Tax & Spend** — potential tax and savings detail. |
| `facts/`, `screening-calculator/`, `sources/` | Redirect stubs — content consolidated into `/explore` (`explore/index.html`) at `#facts`, `#calculator`, and `#sources`. |

Root-level `calculator.html`, `sources.html`, `tax.html` are standalone versions of related topics (each redirects; see `live/server.py` `marketing_redirects`) — check which page is linked before editing.
