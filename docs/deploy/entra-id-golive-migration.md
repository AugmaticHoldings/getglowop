# Entra ID go-live migration checklist (IMPORTANT)

> **Status: open — do before public go-live.** Today the GLOW Ops multi-tenant Entra app registration and partner dashboard bootstrap live outside the production `getglowop.com` tenant. Move them into the production Entra tenant before launch so customer consent, secret ownership, audit logs, and support sit with GLOW Ops.

**Never write secret values, client secret strings, or tokens in this file or any tracked file.** Record only names, IDs, owners, and expiry dates; values go in Railway/host secret storage and `docs/deploy/secrets-inventory.md` (locations only).

## Why this matters

- Customer admins consent to a multi-tenant app whose publisher/home tenant is not yours. Procurement/security reviews flag that immediately.
- The bootstrap tenant owner controls client secrets, redirect URIs, permissions, and can break production.
- Audit logs, sign-in logs, and app ownership belong in the company's production Entra tenant for incident response and compliance.
- A personal/bootstrap Azure subscription or tenant can be lost, locked, or suspended independent of the business.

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
4. **Configure Graph application permissions** (re-verify against current code before requesting):
   - `DeviceManagementManagedDevices.Read.All`
   - `DeviceManagementManagedDevices.PrivilegedOperations.All`
   - `DeviceManagementApps.ReadWrite.All`
   - `Group.Read.All`
   - `Application.ReadWrite.All`
   - `RoleAssignmentSchedule.ReadWrite.Directory`
   - `Organization.Read.All`
   - Add Graph delegated permissions only where the flow truly needs delegated consent.
5. **Mint a new client secret** with an owner + expiry reminder; store it only in Railway secret storage.
6. **Update Railway** (`GLOWOPS_INTUNE_CLIENT_ID`, `GLOWOPS_INTUNE_CLIENT_SECRET`) and redeploy the service.
7. **Grant admin consent** from a controlled test customer tenant against the new app and run end-to-end checks:
   - Connect Intune from `/partner/`
   - Sync devices and verify GLOW Score fields populate
   - Run a read action and a privileged action (e.g. sync/retire/offboard flow) in the test tenant
   - Verify callback lands on `https://getglowop.com/...`
8. **Revoke/delete the old client secret** and archive/disable the old registration once no customer tenant is still consented to it. Track customers who must re-consent.
9. **Update ownership records**: `docs/deploy/secrets-inventory.md` (locations/rotation only), `docs/logs/setup-log.md`, and the owning Azure/Railway/DNS records.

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

Import `docs/deploy/entra-id-migration-reminders.ics` into Outlook/Google Calendar. It contains four all-day reminders: audit (Dec 18, 2026), create production app (Dec 21, 2026), cutover (Jan 4, 2027), and pre-go-live checklist (Jan 15, 2027).
