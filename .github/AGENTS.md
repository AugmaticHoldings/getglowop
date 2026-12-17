# AGENTS.md — `.github/`

GitHub automation for the repo.

- `workflows/build-agent.yml` — **Build GLOW Ops Agent (Windows EXE + MSI)**. Runs on `workflow_dispatch` or on pushed tags matching `v*`. On `windows-latest` it:
  1. reads the version from `live/agent/VERSION`;
  2. generates the PyInstaller version resource with `scripts/agent_version_info.py`;
  3. builds the onefile EXE (one-click/self-update) and the onedir EXE (MSI payload);
  4. optionally signs both if `WINDOWS_CERT_BASE64` / `WINDOWS_CERT_PASSWORD` repo secrets are configured;
  5. builds the MSI with WiX (`packaging/agent.wxs`, `WixUIExtension`) and optionally signs it;
  6. computes SHA256 and writes `Microsoft-Submission.txt`, then uploads `GlowOpsAgent-<version>.exe`, `GlowOpsAgent-<version>.msi`, `SHA256`, and `Microsoft-Submission.txt` to a GitHub Release.

To cut a release: bump `live/agent/VERSION` + `live/agent/SHA256` as needed, commit, push a tag `v<version>`. The Docker build pulls the matching release via `live/fetch_agent_release.py`. See `docs/deploy/defender-false-positives.md` and `live/agent/AGENTS.md`.
