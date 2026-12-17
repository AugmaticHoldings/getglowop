#Requires -Version 5.1
<#
.SYNOPSIS
  Remove GLOW Ops Agent tasks and files from this PC.
#>
[CmdletBinding()]
param(
  [string]$InstallDir = "C:\ProgramData\GlowOps",
  [switch]$KeepData
)

$ErrorActionPreference = "Continue"

foreach ($name in @("GlowOpsHeartbeat", "GlowOpsInventory", "GlowOpsAgent")) {
  try { Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue } catch {}
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
}

# Stop the agent and any in-flight apply-update.cmd before deleting ProgramData.
Get-Process -Name "GlowOpsAgent" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name = 'cmd.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -match 'apply-update\.cmd|GlowOpsAgent\.new\.exe|ProgramData\\GlowOps' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

foreach ($staged in @(
    (Join-Path $InstallDir "apply-update.cmd"),
    (Join-Path $InstallDir "GlowOpsAgent.new.exe"),
    (Join-Path $InstallDir "update.attempt.json")
  )) {
  if (Test-Path -LiteralPath $staged) {
    Remove-Item -LiteralPath $staged -Force -ErrorAction SilentlyContinue
  }
}

if (-not $KeepData) {
  # Remove the Windows Installer (MSI) registration created by the Installer pack.
  $uninstallRoots = @(
    "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*"
  )
  $msiEntry = Get-ItemProperty -Path $uninstallRoots -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -match '^GLOW Ops Agent' } |
    Select-Object -First 1
  if ($msiEntry) {
    $productCode = $msiEntry.PSChildName
    $msiexec = Join-Path $env:WINDIR "System32\msiexec.exe"
    if ($productCode -and (Test-Path -LiteralPath $msiexec)) {
      Start-Process -FilePath $msiexec -ArgumentList @("/x", $productCode, "/qn", "/norestart") -Wait -ErrorAction SilentlyContinue
      Write-Host "Removed Windows Installer entry $productCode"
    }
  }
}

$local = Join-Path $env:LOCALAPPDATA "GlowOps"
if (Test-Path -LiteralPath $local) {
  Remove-Item -LiteralPath $local -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host "Removed $local"
}

if (-not $KeepData -and (Test-Path -LiteralPath $InstallDir)) {
  Remove-Item -LiteralPath $InstallDir -Recurse -Force -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $InstallDir) {
    Write-Warning "Could not fully remove $InstallDir (try elevated). Tasks are already gone."
  } else {
    Write-Host "Removed $InstallDir"
  }
} else {
  Write-Host "Tasks removed. Install dir kept: $InstallDir"
}

Write-Host "GLOW Ops agent uninstall complete."
exit 0
