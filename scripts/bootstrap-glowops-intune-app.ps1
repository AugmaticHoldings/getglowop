# One-time: create the GlowOps multi-tenant Intune app in YOUR Entra tenant.
# Customers still get their own app/consent later — this is only the OAuth doorway.
# Requires Azure CLI: https://learn.microsoft.com/cli/azure/install-azure-cli
# Run:  pwsh -File scripts/bootstrap-glowops-intune-app.ps1

$ErrorActionPreference = "Stop"
$PublicUrl = if ($env:GLOWOPS_PUBLIC_URL) { $env:GLOWOPS_PUBLIC_URL.TrimEnd("/") } else { "https://getglowop.com" }
$DisplayName = "GLOW Ops"
$Graph = "00000003-0000-0000-c000-000000000000"
$LogoPath = Join-Path $PSScriptRoot "..\glowops-app-logo.png"

# Application roles
$AppDeviceRead = "2f51be20-0bb4-4fed-bf7b-db946066c75e"
$AppDevicePriv = "5b07b0dd-2377-4e44-a38d-703f09a0dc3c"
$AppAppsRw = "78145de6-330d-4800-a6ce-494ff2d33d07"
$AppGroupRead = "5b567255-7703-4780-807c-7be8301ae99b"
# Delegated scopes
$DelAppRw = "bdfbf15f-ee85-4955-8675-146e8e5296b5"
$DelRoleAssign = "84bccea3-f856-4a8a-967b-dbe0a3d53a64"
$DelOrgRead = "4908d5b9-3fb2-4b1e-9336-1888b7937185"

if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
  Write-Error "Install Azure CLI first: https://aka.ms/installazurecliwindows"
  exit 1
}

Write-Host "Signing in to Azure (browser)…"
az login --only-show-errors | Out-Null

# Reuse the app if it already exists under either the new name or the old
# "GlowOps Intune" name, so re-running this upgrades branding in place instead
# of leaving an orphaned registration behind.
$existing = az ad app list --display-name $DisplayName --query "[0].appId" -o tsv 2>$null
if (-not $existing) {
  $existing = az ad app list --display-name "GlowOps Intune" --query "[0].appId" -o tsv 2>$null
}
if ($existing) {
  $appId = $existing.Trim()
  $objectId = (az ad app show --id $appId --query id -o tsv).Trim()
  $oldName = (az ad app show --id $appId --query displayName -o tsv 2>$null).Trim()
  if ($oldName -and $oldName -ne $DisplayName) {
    az ad app update --id $appId --display-name $DisplayName | Out-Null
    Write-Host "Renamed '$oldName' -> '$DisplayName'."
  }
  Write-Host "Reusing existing app $appId ($DisplayName)"
} else {
  Write-Host "Creating $DisplayName…"
  $created = az ad app create `
    --display-name $DisplayName `
    --sign-in-audience AzureADMultipleOrgs `
    --web-redirect-uris `
      "$PublicUrl/partner/intune/callback" `
      "$PublicUrl/partner/intune/setup-callback" `
    --enable-access-token-issuance false `
    --query "{appId:appId,id:id}" -o json | ConvertFrom-Json
  $appId = $created.appId
  $objectId = $created.id
}

az ad app update --id $appId --web-redirect-uris `
  "$PublicUrl/partner/intune/callback" `
  "$PublicUrl/partner/intune/setup-callback" | Out-Null

# Brand the consent screen: GLOW mark logo + proper name. Logo is set via Graph
# because `az ad app update` has no logo flag; PUT /applications/{id}/logo takes
# the raw image bytes (the JSON PATCH body can exceed the Windows command line).
if (Test-Path -LiteralPath $LogoPath) {
  $logoBytes = [IO.File]::ReadAllBytes((Resolve-Path $LogoPath))
  if ($logoBytes.Length -le 10KB) {
    $ErrorActionPreference = "Continue"
    $graphToken = (az account get-access-token --resource "https://graph.microsoft.com" --query accessToken -o tsv | Out-String).Trim()
    try {
      Invoke-RestMethod -Method Put `
        -Uri "https://graph.microsoft.com/v1.0/applications/$objectId/logo" `
        -Headers @{ Authorization = "Bearer $graphToken" } `
        -Body $logoBytes -ContentType "image/png" -TimeoutSec 30 | Out-Null
      Write-Host "Set GLOW Ops logo on the app registration."
    } catch {
      Write-Warning "Could not set the logo via Graph. Set it manually in the Entra app registration."
    }
    $ErrorActionPreference = "Stop"
  } else {
    Write-Warning "Logo is over 10 KB; skipped to keep Microsoft Graph happy."
  }
} else {
  Write-Warning "glowops-app-logo.png not found next to the script; skipping logo."
}

Write-Host "Adding Graph permissions…"
# Azure CLI expects one permission per call (a space-joined list fails with a
# usage error), and re-adding an existing permission also returns non-zero, so
# ignore failures here and verify the resulting list afterwards.
$permList = @(
  "$AppDeviceRead=Role", "$AppDevicePriv=Role", "$AppAppsRw=Role", "$AppGroupRead=Role",
  "$DelAppRw=Scope", "$DelRoleAssign=Scope", "$DelOrgRead=Scope"
)
foreach ($p in $permList) {
  $ErrorActionPreference = "Continue"
  az ad app permission add --id $appId --api $Graph --api-permissions $p --only-show-errors 2>$null | Out-Null
  $ErrorActionPreference = "Stop"
}
$appPerms = az ad app show --id $appId --query "requiredResourceAccess[].resourceAccess[].id" -o tsv
$missing = $permList | ForEach-Object { $_.Split("=")[0] } | Where-Object { $_ -notin $appPerms }
if ($missing) {
  Write-Warning "Some Graph permissions are missing: $($missing -join ', ')"
} else {
  Write-Host "All 7 Graph permissions attached."
}

Write-Host "Creating client secret…"
$ErrorActionPreference = "Continue"
$cred = az ad app credential reset --id $appId --display-name "GlowOps Railway" --years 2 --query password -o tsv 2>$null
$ErrorActionPreference = "Stop"
$secret = $cred.Trim()

Write-Host "Creating service principal (if needed)…"
$ErrorActionPreference = "Continue"
az ad sp create --id $appId --only-show-errors 2>$null | Out-Null
$ErrorActionPreference = "Stop"

Write-Host "Granting admin consent in YOUR tenant (customers consent when they Connect)…"
$ErrorActionPreference = "Continue"
az ad app permission admin-consent --id $appId --only-show-errors 2>$null | Out-Null
$consentExit = $LASTEXITCODE
$ErrorActionPreference = "Stop"
if ($consentExit -ne 0) {
  # `az ... admin-consent` fails with "service principal name is already present"
  # when the SP was just created; fall back to direct Graph grants.
  Write-Host "CLI admin-consent returned non-zero; granting consent via Microsoft Graph…"
  $spId = (az ad sp show --id $appId --query id -o tsv).Trim()
  $graphSp = (az ad sp show --id $Graph --query id -o tsv).Trim()
  $existingRoles = az rest --method GET `
    --uri "https://graph.microsoft.com/v1.0/servicePrincipals/$spId/appRoleAssignments" `
    --query "value[].appRoleId" -o json | ConvertFrom-Json
  foreach ($role in @($AppDeviceRead, $AppDevicePriv, $AppAppsRw, $AppGroupRead)) {
    if ($role -notin $existingRoles) {
      $body = @{ principalId = $spId; resourceId = $graphSp; appRoleId = $role } | ConvertTo-Json -Compress
      az rest --method POST --uri "https://graph.microsoft.com/v1.0/servicePrincipals/$spId/appRoleAssignments" --body $body 2>$null | Out-Null
    }
  }
  $existingGrant = az rest --method GET `
    --uri "https://graph.microsoft.com/v1.0/oauth2PermissionGrants?`$filter=clientId eq '$spId'" `
    --query "value[?resourceId=='$graphSp'] | [0].scope" -o tsv 2>$null
  if (-not $existingGrant) {
    $body = @{
      clientId    = $spId
      consentType = "AllPrincipals"
      resourceId  = $graphSp
      scope       = "Application.ReadWrite.All AppRoleAssignment.ReadWrite.All Organization.Read.All"
    } | ConvertTo-Json -Compress
    az rest --method POST --uri "https://graph.microsoft.com/v1.0/oauth2PermissionGrants" --body $body 2>$null | Out-Null
  }
  Write-Host "Admin consent granted via Graph."
}

Write-Host ""
Write-Host "Paste these into Railway → getglowop → Variables, then Redeploy:"
Write-Host ""
Write-Host "GLOWOPS_INTUNE_CLIENT_ID=$appId"
Write-Host "GLOWOPS_INTUNE_CLIENT_SECRET=$secret"
Write-Host ""
Write-Host "Object id: $objectId"
Write-Host "Done. Then use Deployments → Sign in with Microsoft on a customer business."
