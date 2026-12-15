# Build the GLOW Ops Windows agent as a onefile EXE with PyInstaller.
# Run on Windows. Produces dist/GlowOpsAgent.exe and prints its SHA256.
# The release asset must be named GlowOpsAgent-<version>.exe (see live/fetch_agent_release.py).
param(
  [string]$Version = ""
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

  python -m PyInstaller `
    --onefile `
    --name "GlowOpsAgent" `
    --clean `
    --distpath "dist" `
    --workpath "build\agent" `
    --specpath "build\agent" `
    "live\agent\agent.py"

  $exe = Join-Path $root "dist\GlowOpsAgent.exe"
  if (-not (Test-Path -LiteralPath $exe)) {
    throw "Build did not produce dist\GlowOpsAgent.exe"
  }

  $releaseName = "GlowOpsAgent-$Version.exe"
  $releasePath = Join-Path $root "dist\$releaseName"
  Copy-Item -LiteralPath $exe -Destination $releasePath -Force

  $hash = (Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash.ToLower()
  $shaOut = Join-Path $root "dist\SHA256"
  Set-Content -LiteralPath $shaOut -Value $hash -Encoding ascii

  Write-Host ""
  Write-Host "Built: dist\$releaseName"
  Write-Host "SHA256: $hash"
  Write-Host "To publish: create a GitHub release tag v$Version and attach $releaseName,"
  Write-Host "then commit the hash into live\agent\SHA256 (and VERSION stays $Version)."
}
finally {
  Pop-Location
}
