# AGENTS.md — `scripts/`

Build and maintenance helper scripts (not runtime app code).

| File | What it does |
|---|---|
| `agent_version_info.py` | Generates the PyInstaller Windows version-info resource (`build/version_info.txt`) from `live/agent/VERSION`. Called by CI and `build-agent.ps1`. |
| `build-agent.ps1` | Local Windows build of the GLOW Ops agent: onefile EXE (one-click/self-update) + onedir EXE for the MSI. Supports optional code signing (`-CertPath` / `-CertPassword`). |
| `bootstrap-glowops-intune-app.ps1` | One-time setup of the multi-tenant GLOW Ops app registration in the owner's Entra tenant for Intune/Graph OAuth (`live/intune_graph.py` roles match). Requires Azure CLI (`az`). |
| `make-wix-bitmaps.py` | Generates branded WiX UI bitmaps into `packaging/wix-banner.bmp` and `packaging/wix-dialog.bmp`. |

See `.github/workflows/build-agent.yml` for the CI equivalent of the agent build, and `docs/deploy/defender-false-positives.md` for the hardening constraints these scripts follow.
