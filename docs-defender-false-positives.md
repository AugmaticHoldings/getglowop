# Microsoft Defender / SmartScreen false positives — release checklist

No code signing yet, so we keep the agent's behavior and build as boring as possible
and submit each release to Microsoft for review.

## What the build now does (free hardening)

- **onedir payload for the MSI.** The MSI installs a normal folder
  (`C:\ProgramData\GlowOps`) instead of a onefile EXE that unpacks to `%TEMP%`.
- **No hidden VBS / PowerShell-bypass launcher.** The agent itself registers its
  scheduled tasks via `GlowOpsAgent.exe install-tasks`. Install commands are
  `GlowOpsAgent.exe install --no-elevate` (Intune/RMM) or double-clicking the EXE
  with `glowops.join.json` beside it (one-click).
- **No unsigned self-update.** The agent only applies an update announced on
  heartbeat when both the running EXE and the replacement carry an Authenticode
  certificate table. Unsigned builds are updated through MSI/Intune/RMM instead.
- **PyInstaller hygiene.** `--noupx`, latest PyInstaller, proper Windows version
  resource (CompanyName / ProductName / FileDescription / version), app icon, and
  unused stdlib modules excluded.
- **Release submission notes.** Every build writes `dist/Microsoft-Submission.txt`
  with the exact filenames and SHA256 hashes to paste into Microsoft's form.

## Per-release submission (free)

1. Build the release (`vX.Y.Z` tag or `scripts/build-agent.ps1`).
2. Open <https://www.microsoft.com/en-us/wdsi/filesubmission>.
3. Choose **Software developer** → **Incorrectly detected** (personal or enterprise).
4. Upload `GlowOpsAgent-X.Y.Z.exe` and `GlowOpsAgent-X.Y.Z.msi`.
5. Paste the SHA256 values and the "what it is" text from
   `dist/Microsoft-Submission.txt`.
6. Optionally check the release on VirusTotal (informational only; it does not
   clear Defender by itself).
7. Keep downloads on `https://getglowop.com/download/...` only (no mirrors).

## Distribution channels that skip SmartScreen prompts

- **Intune / RMM / SCCM / GPO** delivering the MSI or the keyed Intune/RMM package
  run as SYSTEM and do not show a browser download / SmartScreen prompt.
- For one-click downloads, the zip contains `GlowOpsAgent.exe` + `glowops.join.json`.
  If Windows shows "More info → Run anyway", users can also right-click the EXE →
  Properties → Unblock, or run `Unblock-File` in PowerShell.

## When signing becomes available

Add `WINDOWS_CERT_BASE64` and `WINDOWS_CERT_PASSWORD` secrets to the repo. The
workflow signs the onedir EXE before packaging the MSI, signs the release EXE,
signs the MSI, and signed builds automatically re-enable self-update.
