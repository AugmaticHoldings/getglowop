# Device join keys (agent enrollment)

Partners mint a **join key** in `/partner/` → **Deploy** (or **Minted Keys** ledger).

## Properties

| Control | Behavior |
|---|---|
| Unique | `sk_` + 36 mixed-case chars. The join key is the credential; shown once at mint time |
| Scope | `device-join` only — agent heartbeat/ingest/join |
| Expiry | 1h / 24h / 7d / **30d max** — fails closed after |
| Revocation | Immediate; agent uploads rejected |

Existing packages also carry a generated join password. If a client sends one it is still checked, but a blank password is accepted so the join key alone works.

## Agent UX (one PC)

1. In **Accounts → Deploy → Installer**, download the keyed Installer zip for the business.
2. Unzip it and double-click **`GlowOpsAgent.exe`**. It elevates, copies itself to `C:\ProgramData\GlowOps`, registers the check-in tasks, and joins automatically from `glowops.join.json`.
3. If Windows blocks the file: run **`Open-GlowOpsAgent.cmd`** (Unblock-File), or right-click EXE → Properties → Unblock → Apply.
4. Successful join uploads this host into the bound business.

Manual install (no sidecar):

```text
GlowOpsAgent.exe install --url https://getglowop.com --join-key sk_…
```

## Silent / fleet (Intune · SCCM · RMM)

Mint a **7-day or 30-day** join key for the push window, then revoke when done.

RMM script and Intune push download a fresh package per business. For a manual Win32 build:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Package-GlowOpsAgentIntune.ps1 `
  -JoinKey 'sk_…' `
  -BuildIntuneWin
```

Output: `dist\GlowOpsAgent-Win32\` (EXE + `Install.ps1` / `Uninstall.ps1` / `Detect.ps1` + `glowops.join.json`).

| Channel | How |
|---|---|
| **Intune** | Wrap folder with IntuneWinAppUtil → Win32 app, install as **System**, detection = `Detect.ps1`. No extra dependencies (self-contained win-x64). |
| **SCCM / MECM** | Script installer, same `Install.ps1` / `Uninstall.ps1`, detect `C:\ProgramData\GlowOps\GlowOpsAgent.exe`. |
| **RMM** | Run `Install.ps1` as SYSTEM once per device (or paste script + drop EXE + `glowops.join.json`). |

Install command:

```text
powershell.exe -NoProfile -ExecutionPolicy Bypass -File Install.ps1
```

Credentials can also come from env `GLOWOPS_URL` / `GLOWOPS_JOIN_KEY` instead of a sidecar file.

CLI (lab / script):

```text
GlowOpsAgent.exe join --url https://getglowop.com --join-key sk_… --quiet
```

After expiry the same credentials cannot join or upload.
