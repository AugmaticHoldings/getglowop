# Entra ID go-live migration checklist (IMPORTANT)

> **Status: open — do before public go-live.** Today the GLOW Ops multi-tenant Entra app registration and partner dashboard bootstrap live outside the production `getglowop.com` tenant. Move them into the production Entra tenant before launch so customer consent, secret ownership, audit logs, and support sit with GLOW Ops.
>
> **Update 2026-12-17:** Brandon created an **Azure subscription (pay-as-you-go)** and a **Microsoft Entra ID tenant** under `brandon.sardelli@gmail.com`. Default domain `brandonsardelligmail.onmicrosoft.com`; custom domains **augmaticholdings.com** and **getglowop.com** verified (2026-12-17). One tenant serves all Augmatic brands.
>
> **In progress (2026-12-17):** Home tenant **Directory (tenant) ID `94dec3d2-e774-4057-a85f-9ecbdd6b1ad7`** (`brandonsardelligmail.onmicrosoft.com`, Microsoft Entra ID Free). The `GLOW Ops` multi-tenant app registration is created in that tenant via `scripts/bootstrap-glowops-intune-app.ps1`: **Application (client) ID `8646eebe-ee32-4b4b-aed2-4407ba57de3b`**, sign-in audience `AzureADMultipleOrgs`, redirect URIs `https://getglowop.com/partner/intune/callback` + `https://getglowop.com/partner/intune/setup-callback`, GLOW logo set. All 7 Graph permissions attached (4 application roles + 3 delegated scopes) and admin consent granted in the home tenant (verified via app-only token roles: `DeviceManagementApps.ReadWrite.All`, `DeviceManagementManagedDevices.PrivilegedOperations.All`, `DeviceManagementManagedDevices.Read.All`, `Group.Read.All`). Client secret minted as `GlowOps Railway` (2-year expiry, value stored only in Railway/host secret storage; never in this doc). Railway service `getglowop` variables updated (`GLOWOPS_INTUNE_CLIENT_ID` = new app ID, new `GLOWOPS_INTUNE_CLIENT_SECRET`; `GLOWOPS_PUBLIC_URL=https://getglowop.com` confirmed), redeployed and `/api/health` green. **Old registration removed (2026-12-17):** Brandon deleted the previous app registration (`761c8932-5f99-4055-82c8-b27d88130d28`) and its client secret; the new production app is the only one in use. **Next:** test Connect sync from a customer tenant against the new app (any customer still consented to the old app will need to re-consent). Secret `GlowOps Railway` expires **2028-12-17** — rotate before then.
>
> **Tenant hardening (2026-12-17, via Azure CLI GA):** verified domains in tenant now also include `cardseveryday.com` + `cresculus.com`; subscription `b877beb2-aae9-418c-a32e-aba0dfaf37f6` ("Azure subscription", Enabled). Created cloud-only admin **`admin@augmaticholdings.com`** (Global Administrator + subscription Owner; temp password in DPAPI vault, force change + MFA on first sign-in; owner MSA `brandon.sardelli@gmail.com` remains GA + Owner as emergency). Added `admin@augmaticholdings.com` as **owner of the GLOW Ops app registration** (service principal `afacfdc0-5460-4bb6-8275-9f41647fecd5`). Calendar reminder 2028-11-17 to rotate the secret. **Still open:** enable Security defaults in Entra portal (Identity → Overview → Properties → Manage security defaults), delete the vault temp-password entry after moving the password to the password manager, subscription budget guardrail, and the test-customer-tenant Connect check above.
>
> **Still open:** admin accounts + MFA (e.g. `admin@augmaticholdings.com` Global Administrator + break-glass admin) and spend guardrails.

**Never write secret values, client secret strings, or tokens in this file or any tracked file.** Record only names, IDs, owners, and expiry dates; values go in Railway/host secret storage and `docs/deploy/secrets-inventory.md` (locations only).

## Why this matters

- Customer admins consent to a multi-tenant app whose publisher/home tenant is not yours. Procurement/security reviews flag that immediately.
- The bootstrap tenant owner controls client secrets, redirect URIs, permissions, and can break production.
- Audit logs, sign-in logs, and app ownership belong in the company's production Entra tenant for incident response and compliance.
- A personal/bootstrap Azure subscription or tenant can be lost, locked, or suspended independent of the business.

## Two app-registration layers (don't mix them up)

1. **GLOW Ops multi-tenant doorway app** — owned by the GLOW Ops tenant, read from Railway `GLOWOPS_INTUNE_CLIENT_ID` / `GLOWOPS_INTUNE_CLIENT_SECRET`, created by `scripts/bootstrap-glowops-intune-app.ps1`. This is the one currently outside the production tenant and the one to move.
2. **Per-customer tenant apps** — created by the "Create" flow (`provision_tenant_app` in `live/intune_graph.py`) inside each customer's own Entra tenant when their admin signs in with Microsoft. Those belong in the customer tenant by design and do not move.

## What the owner must provide / do

- [ ] Confirm the production Entra tenant ID/domain (with `getglowop.com` verified) and that the owner is **Global Administrator** or **Privileged Role Administrator + Application Administrator** there.
- [ ] Install Azure CLI and sign in to the production tenant (`az login --tenant <tenant-id>`), or run the bootstrap script manually from a machine that is signed in to that tenant.
- [ ] Run `scripts/bootstrap-glowops-intune-app.ps1` (do not paste the printed secret into chat). Set the two Railway variables directly in the Railway dashboard, then redeploy.
- [ ] Confirm whether any customer tenant is already consented to the old app (determines whether re-consent is needed).
- [ ] Confirm ownership/login for Clerk production, Stripe live, Supabase production, Railway project, and the DNS registrar.
- [ ] Confirm whether to delete the old app registration after cutover verification.

## Create the free production Entra tenant (step by step)

Microsoft Entra ID Free costs $0 and is enough for the GLOW Ops multi-tenant app (app registrations, Graph permissions, admin consent, service principals). Not needed on Free: Conditional Access / PIM (Entra ID P1, ~$6/user/mo) — irrelevant to this app.

1. Sign in at https://entra.microsoft.com with a Microsoft account you control (ideally business-owned, not the bootstrap tenant).
2. **Identity → Overview → Manage tenants → Create**. Choose **Microsoft Entra ID**, organization name (GLOW Ops / Augmatic Holdings LLC), initial domain `getglowop.onmicrosoft.com`, country United States. No Azure subscription or credit card required for this path.
3. Switch to the new tenant.
4. **Add custom domain `getglowop.com`**: Settings → Domain names → Add custom domain → copy the `MS=ms...` TXT record to DNS → Verify. Do **not** change MX/SPF/DKIM. If the domain is already verified in the old bootstrap tenant, remove it there first.
5. Create a dedicated cloud admin (e.g. `admin@getglowop.com`) and promote it to Global Administrator; create a second break-glass Global Administrator and store its credentials offline.
6. Enable **Security defaults** (free MFA) or require MFA on the admin accounts.
7. Install Azure CLI (`winget install -e --id Microsoft.AzureCLI`) and run `az login --tenant <new-tenant-id>`.
8. Run `scripts/bootstrap-glowops-intune-app.ps1` to create the `GLOW Ops` multi-tenant app, redirect URIs, Graph permissions, secret, and grant admin consent in the new home tenant.
9. Set the two Railway variables from the script output directly in Railway (never in chat/docs) and redeploy.
10. Verify with a separate test customer tenant through the Connect flow, then revoke the old tenant's secret.

Do **not** use a Microsoft 365 Developer Program sandbox tenant for production — it is a time-limited sandbox and can be reclaimed.

**If an Azure free subscription was accidentally created in the old/bootstrap tenant:** do **not** delete that tenant — it may still own the GLOW Ops app registration. Sign in to https://portal.azure.com with the accidental account, switch to the accidental directory (top-right account menu → Switch directory), then Cost Management + Billing → Subscriptions → select the subscription → **Cancel subscription**. After cancellation, Cost Management + Billing → Payment methods → select the card → **Remove** (disabled while a subscription is active or a balance is open). If the button stays disabled, open Help + support → New support request → Billing to have it detached. Also check https://account.microsoft.com → Payment & billing → Payment options to remove the card from the Microsoft account itself. Then remove the accidental user from the old tenant only if it is not the bootstrap owner.

**Troubleshooting — sign-up keeps landing in an old work tenant (e.g. `bsardelli@nerdiouniversity.icu`):** the browser is still signed into a work/school Microsoft session; the account picker silently reuses it and "sign up" routes into that tenant. Open an InPrivate/Incognito window (or a separate Chrome profile), sign out of https://myaccount.microsoft.com, and use https://azure.microsoft.com/free to create a fresh tenant for `brandon.sardelli@gmail.com`. Also check that the accidental subscription/payment method is cancelled in the old tenant.

**Troubleshooting — "Selected user account does not exist in tenant 'Microsoft Services'":** this appears when the Microsoft account being used has no Entra tenant yet and the portal falls back to the placeholder "Microsoft Services" tenant. It is not a broken account. Fixes: (a) sign in with the account that owns the existing bootstrap tenant, then Manage tenants → Create; or (b) sign up at https://azure.microsoft.com/free with the account (creates a default directory + subscription; card for identity check only), or hit https://portal.azure.com and create a directory there; or (c) try the direct create-tenant blade https://entra.microsoft.com/#view/Microsoft_AAD_IAM/CreateTenantBlade after signing in with an account that already has a tenant. A Gmail-based personal Microsoft account can own a tenant once one exists.

## Inventory to capture first (read-only audit)

- [ ] Current App Registration name, **Application (client) ID**, **Directory (tenant) ID**.
- [ ] Current redirect URIs (`/partner/intune/callback`, `/partner/intune/setup-callback`, any localhost/dev URIs).
- [ ] All Microsoft Graph **application** permissions and admin-consented grant state.
- [ ] All Graph **delegated** permissions and user-consent state.
- [ ] Client secret names, owners, and expiry dates (do **not** copy values).
- [ ] Certificates / federated credentials, if any.
- [ ] Enterprise application consent records in customer tenants.
- [ ] Railway environment variable **names** (`GLOWOPS_INTUNE_CLIENT_ID`, `GLOWOPS_INTUNE_CLIENT_SECRET`, any tenant/domain vars) and the services that use them.
- [ ] Clerk production instance + custom domain status (`getglowop.com`), Stripe live keys/webhook, Supabase project ownership/backups, DNS registrar ownership, Railway project ownership.
- [ ] Any bootstrap dashboard/admin access tied to the old tenant or personal account.

## Cutover steps

1. **Create/confirm production Entra tenant** for the business and verify custom domain `getglowop.com` is added and verified.
2. **Create a new multi-tenant App Registration** in the production tenant (use `scripts/bootstrap-glowops-intune-app.ps1` as the permission reference, not as a blind copy).
3. **Add redirect URIs**:
   - `https://getglowop.com/partner/intune/callback`
   - `https://getglowop.com/partner/intune/setup-callback`
   - Keep localhost dev URIs separate/disabled in production where possible.
4. **Configure Graph permissions** (matches `live/intune_graph.py` and `scripts/bootstrap-glowops-intune-app.ps1`):
   - Application permissions (admin consent per customer via Connect):
     - `DeviceManagementManagedDevices.Read.All`
     - `DeviceManagementManagedDevices.PrivilegedOperations.All`
     - `DeviceManagementApps.ReadWrite.All`
     - `Group.Read.All`
   - Delegated permissions (Create app registration via browser sign-in):
     - `Application.ReadWrite.All`
     - `AppRoleAssignment.ReadWrite.All`
     - `Organization.Read.All`
5. **Mint a new client secret** with an owner + expiry reminder; store it only in Railway secret storage.
6. **Update Railway variables** and redeploy:
   - `GLOWOPS_INTUNE_CLIENT_ID` = new Application (client) ID
   - `GLOWOPS_INTUNE_CLIENT_SECRET` = new secret value (set directly in Railway; never in chat/docs)
   - `GLOWOPS_PUBLIC_URL` = `https://getglowop.com` (used to build the two redirect URIs)
   - Verify `GLOWOPS_REQUIRE_AUTH=1` and `GLOWOPS_SEED_DEMO` unset/`0` in production.
7. **Grant admin consent** from a controlled test customer tenant against the new app and run end-to-end checks:
   - Connect Intune from `/partner/`
   - Sync devices and verify GLOW Score fields populate
   - Run a read action and a privileged action (e.g. sync/retire/offboard flow) in the test tenant
   - Verify callback lands on `https://getglowop.com/...`
8. **Revoke/delete the old client secret** and archive/disable the old registration once no customer tenant is still consented to it. Track customers who must re-consent.
9. **Update ownership records**: `docs/deploy/secrets-inventory.md` (locations/rotation only), `docs/logs/setup-log.md`, and the owning Azure/Railway/DNS records.

## Railway variable inventory (names only)

**Change at Entra cutover:** `GLOWOPS_INTUNE_CLIENT_ID`, `GLOWOPS_INTUNE_CLIENT_SECRET` (plus confirm `GLOWOPS_PUBLIC_URL`).

**Already in the local `.env.railway-snapshot` (verify live):** `CLERK_AUTHORIZED_PARTIES`, `GLOWOPS_PUBLIC_URL`, `CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `STRIPE_SECRET_KEY`.

**Referenced by code but not in that snapshot — verify they are set in Railway:** `GLOWOPS_INTUNE_CLIENT_ID`, `GLOWOPS_INTUNE_CLIENT_SECRET`, `GLOWOPS_REQUIRE_AUTH`, `GLOWOPS_SEED_DEMO`, `CLERK_ISSUER`, `GLOWOPS_OWNER_EMAILS`, `GLOWOPS_OWNER_CLERK_IDS`, `GLOWOPS_FREE_LICENSE_EMAILS`, `GLOWOPS_STRIPE_PAYMENT_LINK`, `GLOWOPS_MFA_PEPPER`, `TRIAL_REMINDER_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `SUPPORT_EMAIL`, `GLOWOPS_GOOGLE_MAPS_KEY`, `GLOWOPS_MARKETING_ROOT`, `GLOWOPS_DATA`, `GLOWOPS_HOST`, `GLOWOPS_PORT`/`PORT`.

## Other pre-go-live gaps to close

- [ ] Production DNS for `getglowop.com` (and Clerk CNAMEs) owned by the business account, not a personal registrar login.
- [ ] Clerk production instance with `getglowop.com` custom domain; dev keys not used in production.
- [ ] Stripe live mode: webhook endpoint, signing secret, customer portal, tax/receipt settings.
- [ ] Supabase production project ownership, RLS verified, automated backup + one restore drill.
- [ ] Railway project owned by the business; health check `/api/health` green; rollback image noted.
- [ ] Secret rotation log updated; any secret ever pasted in chat rotated.
- [ ] Privacy/Terms pages name `Augmatic Holdings LLC, a New York limited liability company` and contain no street address/phone/personal name.
- [ ] Support mailbox + incident contact documented.

## Calendar reminders

Four all-day reminders: audit (Dec 18, 2026), create production app (Dec 21, 2026), cutover (Jan 4, 2027), and pre-go-live checklist (Jan 15, 2027). `docs/deploy/entra-id-migration-reminders.ics` is the fallback if no Google Calendar connector is available in the session; the assistant should create the events directly in Google Calendar when the connector is attached.
