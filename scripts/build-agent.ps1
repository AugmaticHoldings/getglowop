# Build the GLOW Ops Windows agent: onefile EXE (one-click/update) + onedir MSI (fleet).
# Hardened for lower antivirus false positives: proper version resource + icon,
# no UPX, onedir payload for the MSI, unused modules excluded.
param(
  [string]$Version = "",
  [string]$CertPath = "",
  [string]$CertPassword = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$agent = Join-Path $root "live\agent"
$versionPath = Join-Path $agent "VERSION"

if (-not $Version) {
  $Version = (Get-Content -LiteralPath $versionPath -Raw).Trim()
}
if (-not $Version) {
  throw "live\agent\VERSION is empty — set a version first."
}

Push-Location $root
try {
  python -m PyInstaller --version 2>$null
  if ($LASTEXITCODE -ne 0) {
    throw "PyInstaller is not installed. Run: python -m pip install pyinstaller"
  }

  & python "scripts\agent_version_info.py" "build\version_info.txt"
  if ($LASTEXITCODE -ne 0) { throw "version resource generation failed" }

  $excludes = @(
    "--exclude-module", "tkinter", "--exclude-module", "unittest", "--exclude-module", "pydoc",
    "--exclude-module", "doctest", "--exclude-module", "lib2to3", "--exclude-module", "xmlrpc",
    "--exclude-module", "sqlite3", "--exclude-module", "test", "--exclude-module", "asyncio",
    "--exclude-module", "multiprocessing"
  )
  $versionFile = (Resolve-Path "build\version_info.txt").Path
  $iconFile = (Resolve-Path "live\agent\glowops.ico").Path
  $common = @(
    "--name", "GlowOpsAgent", "--clean", "--noupx",
    "--version-file", $versionFile,
    "--icon", $iconFile
  ) + $excludes

  # --- onefile EXE (one-click zip + signed self-update) ---
  & python -m PyInstaller --onefile @common `
    --distpath "dist" --workpath "build\onefile" --specpath "build\onefile" `
    "live\agent\agent.py"
  if ($LASTEXITCODE -ne 0) { throw "onefile build failed" }

  # --- onedir EXE (MSI payload) ---
  & python -m PyInstaller --onedir @common `
    --distpath "dist\onedir" --workpath "build\onedir" --specpath "build\onedir" `
    "live\agent\agent.py"
  if ($LASTEXITCODE -ne 0) { throw "onedir build failed" }

  $exe = Join-Path $root "dist\GlowOpsAgent.exe"
  $onedirExe = Join-Path $root "dist\onedir\GlowOpsAgent\GlowOpsAgent.exe"
  if (-not (Test-Path -LiteralPath $exe)) { throw "Build did not produce dist\GlowOpsAgent.exe" }
  if (-not (Test-Path -LiteralPath $onedirExe)) { throw "Build did not produce the onedir EXE" }

  # --- Code-sign before MSI packaging (optional) ---
  if ($CertPath -and (Test-Path -LiteralPath $CertPath)) {
    if (-not $CertPassword) { throw "CertPassword is required when CertPath is set." }
    foreach ($f in @($exe, $onedirExe)) {
      signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /f $CertPath /p $CertPassword $f
      if ($LASTEXITCODE -ne 0) { throw "signing failed for $f" }
    }
    Write-Host "Signed EXE artifacts."
  } elseif ($CertPath) {
    throw "CertPath was given but not found: $CertPath"
  } else {
    Write-Warning "No code-signing cert supplied — artifacts are unsigned. Self-update stays off until builds are signed."
  }

  # --- MSI (WiX) ---
  $wixBin = "C:\Program Files (x86)\WiX Toolset v3.11\bin"
  $heat = Join-Path $wixBin "heat.exe"
  if (-not (Test-Path $heat)) {
    Write-Warning "WiX Toolset not found at $wixBin — skipping MSI. Install via: choco install wixtoolset -y"
  } else {
    New-Item -ItemType Directory -Path "build\agent" -Force | Out-Null
    & $heat dir "dist\onedir\GlowOpsAgent" -cg AgentFiles -gg -scom -sreg -sfrag -srd `
      -dr INSTALLDIR -var var.AgentDir -out "build\agent\files.wxs"
    if ($LASTEXITCODE -ne 0) { throw "heat failed" }
    $wixVersion = if ($Version -match '^\d+\.\d+\.\d+$') { "$Version.0" } else { $Version }
    & (Join-Path $wixBin "candle.exe") -arch x64 -ext WixUIExtension "-dVersion=$wixVersion" "-dAgentDir=dist\onedir\GlowOpsAgent" `
      "packaging\agent.wxs" "build\agent\files.wxs" -o "build\agent\"
    if ($LASTEXITCODE -ne 0) { throw "candle failed" }
    & (Join-Path $wixBin "light.exe") -ext WixUIExtension "build\agent\agent.wixobj" "build\agent\files.wixobj" `
      -o "dist\GlowOpsAgent-$Version.msi"
    if ($LASTEXITCODE -ne 0) { throw "light failed" }
    if ($CertPath -and (Test-Path -LiteralPath $CertPath)) {
      signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 `
        /f $CertPath /p $CertPassword "dist\GlowOpsAgent-$Version.msi"
      if ($LASTEXITCODE -ne 0) { throw "signing failed for MSI" }
    }
  }

  # --- Release naming + hash + Microsoft submission notes ---
  $releaseName = "GlowOpsAgent-$Version.exe"
  Copy-Item -LiteralPath $exe -Destination (Join-Path "dist" $releaseName) -Force
  $hash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLower()
  Set-Content -LiteralPath "dist\SHA256" -Value $hash -Encoding ascii

  $msiPath = "dist\GlowOpsAgent-$Version.msi"
  $lines = @(
    "GLOW Ops Agent $Version - Microsoft false-positive submission",
    "",
    "Submit at https://www.microsoft.com/en-us/wdsi/filesubmission",
    "Choose: Software developer -> Incorrectly detected -> personal or enterprise.",
    "",
    "File: GlowOpsAgent-$Version.exe",
    "SHA256: $hash"
  )
  if (Test-Path -LiteralPath $msiPath) {
    $msiHash = (Get-FileHash -LiteralPath $msiPath -Algorithm SHA256).Hash.ToLower()
    $lines += @("", "File: GlowOpsAgent-$Version.msi", "SHA256: $msiHash")
  }
  $lines += @(
    "",
    "What it is: GLOW Ops device lifecycle agent. Installs to C:\ProgramData\GlowOps,",
    "registers scheduled check-ins (GlowOpsHeartbeat / GlowOpsInventory), and reports",
    "hardware inventory to https://getglowop.com. No file or keystroke access."
  )
  Set-Content -LiteralPath "dist\Microsoft-Submission.txt" -Value $lines -Encoding utf8

  Write-Host ""
  Write-Host "Built: dist\$releaseName"
  Write-Host "MSI:   $msiPath"
  Write-Host "SHA256: $hash"
  Write-Host "Submission notes: dist\Microsoft-Submission.txt"
}
finally {
  Pop-Location
}
