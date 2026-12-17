# AGENTS.md — `integrations/`

Public marketing pages for deployment and integrations.

- `deploy/index.html` — **Deployment & Integrations** page (`/integrations/deploy`): deployment channels (Intune, agent-based, PowerShell, RMM, SCCM) and supported devices (Windows, Server, macOS, Linux; iOS/Android via Intune). Linked from the site nav "Product" menu.

Related app code: `live/deploy_kits.py` (per-business deploy packages), `live/intune_graph.py` (Intune app registration/Graph), `docs/deploy/business-list-and-deploy.md`. Root `deploy.html` is a standalone/related page — check nav links before editing.
