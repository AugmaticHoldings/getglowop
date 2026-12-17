# AGENTS.md — `start/`

Signup / conversion pages, one static folder per route (`<slug>/index.html`, route `/start/<slug>`). Shared root site chrome.

| Folder | Page |
|---|---|
| `demo/` | **Book a devices demo** — demo request page. |
| `early-access/` | **Early access** — early-access signup/info. |
| `free-license/` | **Free-use license** — free-use license application info (tied to paywall survey in `live/free_use_requests.py`). |
| `trial/` | **Try GLOW Ops free** — trial signup page (Stripe checkout $0 through day 14, then paid plan). |

Root-level `demo.html`, `early.html`, `trial.html` are standalone versions with their own canonicals — check which route is linked before editing.
