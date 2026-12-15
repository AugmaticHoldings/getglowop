# Build the GLOW Ops Windows agent: onefile EXE + MSI, optionally code-signed.
# Run on Windows. Produces dist/GlowOpsAgent.exe and dist/GlowOpsAgent-<version>.msi.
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

  # --- EXE ---
  python -m PyInstaller `
    --onefile `
    --name "GlowOpsAgent" `
    --noupx `
    --clean `
    --distpath "dist" `
    --workpath "build\agent" `
    --specpath "build\agent" `
    "live\agent\agent.py"

  $exe = Join-Path $root "dist\GlowOpsAgent.exe"
  if (-not (Test-Path -LiteralPath $exe)) {
    throw "Build did not produce dist\GlowOpsAgent.exe"
  }

  # --- MSI ---
  $wixBin = "C:\Program Files (x86)\WiX Toolset v3.11\bin"
  if (-not (Test-Path (Join-Path $wixBin "candle.exe"))) {
    Write-Warning "WiX Toolset not found at $wixBin — skipping MSI. Install via: choco install wixtoolset -y"
  } else {
    New-Item -ItemType Directory -Path "build\agent" -Force | Out-Null
    & (Join-Path $wixBin "candle.exe") -dVersion=$Version -arch x64 "packaging\agent.wxs" -o "build\agent\"
    if ($LASTEXITCODE -ne 0) { throw "candle failed" }
    & (Join-Path $wixBin "light.exe") "build\agent\agent.wixobj" -ext WixUtilExtension -o "dist\GlowOpsAgent-$Version.msi"
    if ($LASTEXITCODE -ne 0) { throw "light failed" }
  }

  # --- Code-sign (optional) ---
  $toSign = @("dist\GlowOpsAgent.exe", "dist\GlowOpsAgent-$Version.msi")
  if ($CertPath -and (Test-Path -LiteralPath $CertPath)) {
    if (-not $CertPassword) { throw "CertPassword is required when CertPath is set." }
    foreach ($f in $toSign) {
      if (Test-Path -LiteralPath $f) {
        signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 `
          /f $CertPath /p $CertPassword $f
      }
    }
    Write-Host "Signed artifacts with $CertPath"
  } else {
    Write-Warning "No code-signing cert supplied — artifacts are unsigned (SmartScreen will warn)."
  }

  # --- Release naming + hash ---
  $releaseName = "GlowOpsAgent-$Version.exe"
  Copy-Item -LiteralPath $exe -Destination (Join-Path "dist" $releaseName) -Force
  $hash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLower()
  Set-Content -LiteralPath "dist\SHA256" -Value $hash -Encoding ascii

  Write-Host ""
  Write-Host "Built: dist\$releaseName"
  Write-Host "MSI:   dist\GlowOpsAgent-$Version.msi"
  Write-Host "SHA256: $hash"
  Write-Host "To publish: tag v$Version and let the workflow build+release, or attach these assets manually."
}
finally {
  Pop-Location
}
