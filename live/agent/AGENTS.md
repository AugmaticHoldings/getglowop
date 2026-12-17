# AGENTS.md — `live/agent/`

GLOW Ops endpoint agent: collects hardware/OS inventory and checks in to the server. Source of truth is `agent.py` (currently version in `VERSION`: `0.4.6`).

| File | What it is |
|---|---|
| `agent.py` | Python agent: joins once with a join key/device token, registers scheduled tasks (`GlowOpsHeartbeat`, `GlowOpsInventory`), reports inventory to `https://getglowop.com`, supports self-update. CLI subcommands include `join`, `heartbeat`, `inventory`, `install-tasks`, `uninstall-tasks`, `uninstall`. |
| `VERSION` | Release version read by the CI workflow, Docker fetch, and auto-update logic. **Must always be the newest published release** (matches `agent.py` `VERSION`, `.github` tag `v<version>`, `SHA256`, and production `/download/GlowOpsAgent.exe`) unless a pin is explicitly requested. |
| `SHA256` | SHA256 of the matching release EXE. Update it from the GitHub Release asset and verify the live download hash matches. |
| `glowops.agent.json` | Default agent configuration sidecar name. |
| `glowops.ico` | Agent icon used in builds. |
| `GlowOpsAgent.exe`, `GlowOpsAgent.msi` | **Gitignored build artifacts** (present locally from releases). The Dockerfile fetches the release matching `live/agent/VERSION` via `live/fetch_agent_release.py`. |
| `Install.ps1`, `Uninstall.ps1`, `Register-GlowOpsTasks.ps1` | Install/uninstall and scheduled-task registration scripts for Intune/RMM/SCCM pushes. |
| `GlowOps-Linux.sh`, `GlowOps-Mac.sh` | Non-Windows install/enrollment scripts; both accept `uninstall` to stop and remove the agent. |
| `Run-Hidden.vbs`, `Make-Tasks-Hidden.cmd`, `Open-GlowOpsAgent.cmd` | Windows helper launchers (hidden task execution, unblock/open). |
| `__pycache__/` | Ignored Python cache. |

Building/releasing: `.github/workflows/build-agent.yml` (tag `v<version>`) or `scripts/build-agent.ps1` locally; packaging template in `packaging/`. See `docs/product/device-join-keys.md` and `docs/deploy/defender-false-positives.md`.
