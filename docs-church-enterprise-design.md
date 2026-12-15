# Multi-tier church platform — design export

**Status:** Design proposal — not implemented
**Date:** 2026-12-15
**Reference architecture:** `docs-architecture-design.md` (GlowOps)
**Working name:** TBD (“the platform”)

This is a design brief you can hand to a product designer, engineer, or AI builder. It adapts the GlowOps architecture pattern (Clerk for identity, Supabase Postgres for data, one Python/Railway service, tenant-scoped access checks, RLS as defense in depth) to a new, separate product. **Do not reuse GlowOps Clerk, Supabase, Railway, Stripe, or domain keys.**

---

## 0. In plain English

One **organization** — the covering church, ministry network, or denominational body — sits at the top. Under it are many **vision** workspaces: local churches, campuses, church plants, or expressions. Each vision has its own church management platform and its own data.

**Organization providers** are trusted people who work at the organization level. They can enter and manage every vision account inside their own organization, and they can invite **guests** into a specific vision’s management platform.

A guest gets access only to the vision they were invited to, only to the modules they were granted, and only until their access expires or is revoked. No organization, vision, provider, or guest can see another organization’s or another vision’s data unless they have been explicitly granted access.

### Terms used in this document

| Term | Meaning | ID prefix |
|---|---|---|
| Platform operator | The SaaS vendor (us). Separate from customer roles. No default access to customer data. | — |
| Organization | One covering church / ministry network. Root tenant, billing boundary, identity boundary. | `org_` |
| Vision | A church, campus, plant, or expression under exactly one organization. Data isolation boundary and its own management workspace. | `vis_` |
| User | A human identity authenticated by Clerk. | `usr_` |
| Organization provider | A user with an organization-level role who can manage every vision in that organization. | Membership role |
| Guest | An invited user with vision-scoped, module-scoped, expiring access to one vision. | Membership role |

“Account” in the request maps to **Vision workspace** in the product and code. Avoid calling a vision an “account” in APIs because “account” is ambiguous with user or billing accounts.

> **Assumption to confirm:** “organization providers” means people employed or appointed by the organization, not SaaS platform support staff. Both models are covered below, but they stay separate roles.

---

## 1. Scope, hierarchy, and non-goals

### 1.1 V1 hierarchy

```text
Platform operator (SaaS; no default customer data access)
└── Organization A (org_…)
    ├── Vision A1 (vis_…)  → own management platform + own data
    ├── Vision A2 (vis_…)
    └── Vision A3 (vis_…)
└── Organization B (org_…)  → completely isolated from Organization A
    └── Vision B1 (vis_…)
```

- Exactly **two customer tenancy tiers** in v1: Organization → Vision.
- Do not build arbitrary recursive sub-organizations in v1. If deeper structure is needed later, add a `divisions` tier deliberately with its own design.
- A user may technically belong to multiple organizations and visions (many-to-many via memberships), but the UI always shows one active organization/vision context at a time.
- Every vision-scoped row has `vision_id NOT NULL`. Organization is derived through the vision, not stored inconsistently alongside it.
- Cross-vision reporting is an explicit organization-level feature with its own permissions; local users do not get cross-vision reads.

### 1.2 What “church management platform” covers

The exact module list is a product decision, but the tenancy design assumes every operational module is vision-scoped:

| Area | Examples | Notes |
|---|---|---|
| People | people, households, contact details, notes | PII; strongest care |
| Groups | ministries, teams, group memberships | |
| Events | events, registrations, attendance | |
| Giving | donations, pledges, statements | Financial data; restrict guest access |
| Communications | messages, email/SMS templates, sends | |
| Work | tasks, follow-ups | |
| Files | documents, media | Storage paths scoped by org/vision |
| Settings & integrations | vision branding, API keys, connected services | Admin-only |

If a module uses Supabase Storage, use paths such as `org/{org_id}/vision/{vision_id}/...` and enforce the same authorization in bucket policies. Never rely on unguessable paths for security.

### 1.3 Non-goals for this design

- Reusing GlowOps database, Clerk app, Supabase project, Stripe account, or secrets.
- Supabase Auth for human login (use Clerk).
- Clerk Organizations as the sole source of authorization (local membership tables remain authoritative for vision access).
- Per-vision separate databases in v1 (use one Postgres database with mandatory `vision_id` + RLS).
- Guests with organization-wide access.
- Guests who can invite other users, manage members, manage billing, or create API keys.
- Allowing local vision users to browse other visions in the same organization without an explicit grant.

---

## 2. Roles and permissions

### 2.1 Organization roles

Stored in `organization_memberships`, one active role per user per organization.

| Capability | `org_owner` | `org_provider` | `org_auditor` |
|---|---|---|---|
| Manage organization profile, plan, billing | Yes | No | No |
| Add/remove organization owners and providers | Yes | No | No |
| Configure SSO, SCIM, MFA and org security policy | Yes | No | No |
| Create, rename, archive visions | Yes | Yes | No |
| Enter and manage every vision in this organization | Yes | Yes | Read-only |
| Invite, change, or revoke members/guests in any vision | Yes | Yes | No |
| View organization and vision audit logs | Yes | Yes | Yes |
| Export organization/vision data | Yes | Yes | Yes (audit/config only; scope to confirm) |

Notes:
- `org_owner` is the only role that can grant `org_owner` or `org_provider`.
- The organization must always have at least one active `org_owner`. Block removing, demoting, or deactivating the last owner.
- Organization provider access comes from the org role and applies to all current and future active visions in that organization. It never crosses into another organization.
- Platform operator staff are **not** an organization role. Any support access to customer data must be a separate, time-bound, audited break-glass flow with customer consent.

### 2.2 Vision roles

Stored in `vision_memberships`, one active role per user per vision.

| Capability | `vision_owner` | `vision_admin` | `vision_staff` | `vision_viewer` | `vision_guest` |
|---|---|---|---|---|---|
| Access this vision only | Yes | Yes | Yes | Yes | Yes |
| Read operational data | Yes | Yes | Yes | Yes | Granted modules only |
| Create/edit operational data | Yes | Yes | Yes | No | Only where grant is `write` |
| Manage vision settings, integrations, API keys | Yes | Yes | No | No | No |
| Invite/remove staff, viewers, guests | Yes | Yes | No | No | No |
| Manage vision owners/admins | Yes | No | No | No | No |
| View vision audit log | Yes | Yes | No | No | No |
| Manage guest access (extend/revoke) | Yes | Yes | No | No | No |

- `vision_admin` can manage `vision_staff`, `vision_viewer`, and `vision_guest` records, but cannot grant or alter `vision_owner` or `vision_admin`.
- `vision_guest` is always time-bound and module-scoped. Guests never receive member-management, billing, security, API-key, or invitation permissions.
- Organization providers act as super-users for every vision in their organization. In the UI, show a persistent context banner such as “Managing Vision A2 as an Organization Provider.” Record the provider context in the audit log on entry, mutations, exports, and invitations.

### 2.3 Effective access rule

For any request touching a vision, allow only when the user is active and one of these is true:

1. They have an active `org_owner`, `org_provider`, or `org_auditor` membership on the vision’s parent organization (auditor read-only), **or**
2. They have an active, unexpired, unrevoked `vision_memberships` row on that vision whose role allows the requested action, **and** if they are a guest, a matching `guest_scope_grants` row allows the module and level.

No other path grants access. In particular, being logged into Clerk, knowing a `vision_id`, having a stale UI state, or belonging to another vision in the same organization grants nothing.

---

## 3. Guest access and invitations

### 3.1 Guest model

A guest can be a volunteer, contractor, visiting minister, coach, auditor, or partner who needs limited access to one church’s platform.

Every guest grant has:

- Exactly one `vision_id`
- `role = vision_guest`
- One or more module grants from `guest_scope_grants`, each `read` or `write`
- A required `expires_at`
- An `invited_by` user, invitation record, and audit trail
- No ability to invite others or administer the vision

Recommended defaults (confirm with product):

| Setting | Recommended default |
|---|---|
| Invitation acceptance window | 14 days after send |
| Guest access duration | 30 days |
| Maximum guest access duration | 90 days in standard plan; configurable for Enterprise |
| Invite delivery | Transactional email with single-use link |
| Expiry warning | Email to inviter and guest 3 days before guest access expires |
| Write access | Off unless explicitly selected per module |
| Giving module access | Off by default; explicit org policy if enabled for guests |
| Pending duplicate invite | New invite for the same vision + email revokes the previous pending invite |

### 3.2 Invitation rules

1. Any invitation created under this design is **vision-scoped**. Guest invitations can never be organization-wide.
2. An organization owner/provider or a vision owner/admin may create an invitation for a vision they can manage.
3. The inviter chooses: vision, email, and a role they are allowed to grant — `vision_admin` can grant staff, viewer, or guest; `vision_owner` and organization owners/providers can also grant `vision_admin` or `vision_owner`. For guests, the inviter also chooses module grants and access expiry. Member invitations may include an optional expiry.
4. The server verifies `invite.create` on that vision and the organization entitlement (for example, guest seat limit).
5. The server normalizes the email, checks for an existing active membership, creates the invitation and scope rows transactionally, and sends the email. Raw tokens are **never stored**, logged, or returned by list APIs.
6. Only one active pending invitation may exist for the same vision and email. Resending rotates the token and invalidates the previous link.
7. Acceptance must be by a signed-in Clerk user whose **verified email matches the invitation email**. A normalized string match alone is not enough; check Clerk’s verified primary email.
8. Acceptance is atomic and single-use: lock the invitation row, verify not revoked, not accepted, not expired, then create or reactivate the membership and guest scopes, mark `accepted_at` and `accepted_by_user_id`, and audit the event.
9. If the user already has an active membership in that vision, do not silently merge roles or scopes. Fail with a clear message and require an explicit role/scope change by an authorized admin.
10. Revoking a pending invitation blocks acceptance immediately; revoking a membership blocks API and RLS access immediately and does not wait for a background job.
11. Guest access expiry is enforced on every request (code and RLS), even if the cleanup job has not run yet.

### 3.3 Token handling

- Generate at least 256 bits of cryptographically secure randomness, prefixed for identification (for example `ginv_…`).
- Store only a SHA-256 hash (`token_hash`) with a unique index.
- Invite email link uses a URL fragment: `https://<app>/invite#t=<raw-token>`.
  - Fragments are not sent to servers, proxies, or access logs.
  - Email scanners that prefetch URLs cannot consume the invite.
- The accept page reads the fragment client-side and sends the token in the JSON body of `POST /api/invitations/accept` with the Clerk bearer token.
- Set `Referrer-Policy: no-referrer` on invite pages and redact any token-like values from logs.
- The invitation preview may show organization name, vision name, role/module summary, and expiry. Do not expose the invited email address or other PII to an unauthenticated caller.

### 3.4 Invitation state machine

```text
pending ──accept──► accepted
   │
   ├──revoke────────► revoked
   ├──expires_at────► expired
   └──resend────────► revoked (new pending invitation issued)
```

For guests, `accepted` does not mean “forever.” Access is active only while the membership is not revoked and `expires_at > now()`.

---

## 4. Data model

All tables live in the new product’s own Supabase project. IDs are opaque text with prefixes. Use timestamped migrations under `supabase/migrations/`; never edit applied migrations in place.

### 4.1 Identity and tenancy tables

```text
users
  id                    text primary key          -- usr_…
  clerk_user_id         text unique not null     -- Clerk JWT sub
  email_normalized      text not null
  display_name          text
  active                boolean not null default true
  created_at, updated_at

organizations
  id                    text primary key          -- org_…
  clerk_org_id          text unique              -- Clerk Organization, nullable until linked
  name                  text not null
  slug                  text unique not null
  status                text not null            -- trialing | active | suspended | canceled
  plan_code             text not null
  settings              jsonb not null default '{}'
  created_at, updated_at

visions
  id                    text primary key          -- vis_…
  org_id                text not null references organizations(id) on delete cascade
  name                  text not null
  slug                  text not null
  status                text not null            -- active | archived
  timezone, locale      text
  settings              jsonb not null default '{}'
  created_by            text references users(id)
  created_at, updated_at
  unique (org_id, slug)

organization_memberships
  id                    text primary key          -- omem_…
  org_id                text not null references organizations(id) on delete cascade
  user_id               text not null references users(id) on delete cascade
  role                  text not null            -- org_owner | org_provider | org_auditor
  invited_by            text references users(id)
  created_at, updated_at, revoked_at
  unique (org_id, user_id)

vision_memberships
  id                    text primary key          -- vmem_…
  vision_id             text not null references visions(id) on delete cascade
  user_id               text not null references users(id) on delete cascade
  role                  text not null            -- vision_owner | vision_admin | vision_staff | vision_viewer | vision_guest
  expires_at            timestamptz              -- required for guest; optional for other roles; null means no expiry
  granted_via_invitation_id text references invitations(id)
  invited_by            text references users(id)
  created_at, updated_at, revoked_at
  unique (vision_id, user_id)
  check (role <> 'vision_guest' or expires_at is not null)

guest_scope_grants
  membership_id         text not null references vision_memberships(id) on delete cascade
  module                text not null            -- validated against permission catalog
  level                 text not null            -- read | write
  primary key (membership_id, module)

invitations
  id                    text primary key          -- inv_…
  org_id                text not null references organizations(id) on delete cascade
  vision_id             text not null references visions(id) on delete cascade
  kind                  text not null            -- member | guest
  email_normalized      text not null
  role                  text not null            -- vision_owner | vision_admin | vision_staff | vision_viewer | vision_guest
  access_expires_at     timestamptz              -- required for guest; optional for member invites; null = no expiry
  token_hash            text unique not null
  invited_by            text not null references users(id)
  expires_at            timestamptz not null     -- acceptance deadline
  accepted_at           timestamptz
  accepted_by_user_id   text references users(id)
  revoked_at            timestamptz
  created_at
  check (kind <> 'guest' or (role = 'vision_guest' and access_expires_at is not null))
  check (kind <> 'member' or role in ('vision_owner', 'vision_admin', 'vision_staff', 'vision_viewer'))

invitation_scope_grants
  invitation_id         text not null references invitations(id) on delete cascade
  module                text not null
  level                 text not null            -- read | write
  primary key (invitation_id, module)

organization_invitations
  -- same token pattern, org-scoped instead of vision-scoped;
  -- roles limited to org_provider / org_auditor (or owner, granted only by an existing owner)
```

Rules:
- Use partial unique indexes to enforce at most one pending invitation per `(vision_id, email_normalized)`.
- Validate `role`/`kind` consistency: `kind = 'guest'` requires `role = 'vision_guest'` and `access_expires_at`; `kind = 'member'` requires one of the four non-guest vision roles and allows optional `access_expires_at`.
- Invitation rows and memberships are never deleted during normal operation; revoke/expire instead so history remains auditable.
- `vision_memberships.user_id` is a platform user identity. Do not tie access to a mutable email address.

### 4.2 Vision-scoped domain tables

Every church-management table follows this pattern:

```text
people
  id                    text primary key          -- per_…
  vision_id             text not null references visions(id) on delete cascade
  ...domain fields...
  created_at, updated_at, created_by
  unique (vision_id, id)

groups
  id, vision_id, name, ...
  unique (vision_id, id)

group_memberships
  id, vision_id, group_id, person_id, ...
  -- enforce that group_id and person_id belong to the same vision
```

Apply the same rule to `households`, `events`, `event_attendance`, `giving`, `messages`, `tasks`, `files`, `integration_connections`, and future modules.

Hard invariants:

1. Every vision-scoped table has `vision_id NOT NULL` with an index beginning with `vision_id`.
2. Every foreign key between two vision-scoped tables includes `vision_id` (for example `foreign key (vision_id, group_id) references groups(vision_id, id)`). This prevents linking a person in Vision A to a group in Vision B even if application code has a bug.
3. Children of a vision (for example event attendance) cascade only within the same vision.
4. Organization-level rollups read from explicit aggregation queries/views; they do not grant local users raw cross-vision row access.
5. Never accept `org_id` from the client for vision routes. Load the vision, derive its organization from the database, and authorize against that.

### 4.3 Audit events

```text
audit_events
  id                    bigserial primary key
  org_id                text not null
  vision_id             text                      -- nullable for org-level events
  actor_user_id         text
  actor_type            text not null             -- user | provider | system | api_key | platform_support
  actor_role            text
  action                text not null             -- e.g. vision.created, invitation.sent, guest.access_revoked
  target_type           text
  target_id             text
  ip                    inet
  user_agent            text
  meta                  jsonb not null default '{}'  -- no secrets or invite tokens
  created_at            timestamptz not null default now()
```

- Append-only through the API. The application database role should not be granted `UPDATE` or `DELETE` on this table; use a separate retention job or partition drops.
- Record at minimum: org/vision creation and archive, provider/vision role changes, invitation create/resend/accept/revoke, guest scope/expiry changes, provider entry into a vision, all provider mutations, exports, sensitive reads (such as giving or bulk PII), login link failures, SSO/SCIM changes, and billing/plan changes.
- Audit queries are scoped: org roles see their org; vision owner/admin see their vision; nobody sees another org’s audit trail.

### 4.4 Billing and entitlements

Billing belongs to the **organization**, not to individual visions:

```text
plan_entitlements
  plan_code             text primary key        -- organization | enterprise (illustrative)
  max_visions           integer
  max_provider_seats    integer
  max_guests_per_vision integer
  max_guest_days        integer
  audit_retention_days  integer
  sso_enabled           boolean
  scim_enabled          boolean
  api_enabled           boolean
  custom_branding       boolean

organization_subscriptions
  org_id                text primary key references organizations(id)
  stripe_customer_id    text unique
  stripe_subscription_id text unique
  plan_code             text not null
  status                text not null           -- trialing | active | past_due | canceled | paused
  current_period_end    timestamptz
  updated_at
```

- Enforce entitlement limits server-side when creating a vision, granting a provider seat, or issuing a guest invitation.
- Downgrading never deletes existing data or immediately removes existing members. It blocks creating new resources above the new limit and shows an upgrade path.
- Feature flags and limits live in data/config, not only in UI hard-coding.

---

## 5. Authentication, authorization, and RLS

### 5.1 Identity

- **Clerk** (new application, not GlowOps) handles sign-up, sign-in, email verification, MFA, SSO (Google/Microsoft/SAML as enabled), and optionally SCIM.
- Verify the Clerk session JWT on every API request using the issuer/JWKS and allowed origins. Extract only stable claims such as `sub`.
- Map `users.clerk_user_id = sub`. Create/update the local user through verified webhooks or on first authenticated request.
- Subscribe to Clerk webhooks with signature verification: user updated/deleted, organization membership changes, organization deleted. Deprovisioning must revoke or deactivate local access; do not wait for a token to expire.
- `organizations.clerk_org_id` links a Clerk Organization to our organization when Clerk Organizations are used for SSO/SCIM. Local `organization_memberships` and `vision_memberships` are still the authority for product permissions. Do not infer vision access from Clerk org membership alone.

### 5.2 Request authorization

Every HTTP handler that touches tenant data calls a single authorization helper before reading or writing.

```text
require_vision_access(actor, vision_id, module, level):
  1. actor.active must be true
  2. vision = load vision by vision_id; if missing -> 404
  3. if vision.status == 'archived' and request is not an allowed admin read/export -> deny
  4. org_role = active org membership for (vision.org_id, actor.id)
  5. if org_role == 'org_owner' or org_role == 'org_provider':
        allow (record provider context in audit meta on writes/exports/invites)
     if org_role == 'org_auditor':
        allow only read + audit actions
  6. vmem = active, unrevoked vision membership for (vision_id, actor.id)
     if none or (vmem.expires_at is not null and vmem.expires_at <= now()): deny
  7. if vmem.role allows (module, level) by role matrix:
        allow
     if vmem.role == 'vision_guest':
        require guest_scope_grants row for module with sufficient level (write >= read)
        allow only if present
  8. otherwise deny
```

Status codes:
- Resource outside the caller’s organization/vision scope: return `404` to avoid confirming that another tenant’s resource exists.
- In-scope but insufficient role/scope: return `403` with a safe error code.
- Never accept trusted `org_id`, `role`, or `scope` values from the request body. Derive them from the database.

### 5.3 Row Level Security (defense in depth)

Follow the GlowOps pattern: RLS is enabled and forced on every tenant table, policies use helper functions backed by `auth.jwt()->>'sub'`, and `anon` gets no privileges. The Python backend uses a privileged database connection that bypasses RLS, so **the application-level authorization check is mandatory**. RLS protects the Data API and any future user-scoped queries.

Proposed helper functions (all `security definer`, locked `search_path`, execute revoked from `anon`/`public`, granted only to `authenticated` and `service_role`):

| Helper | Purpose |
|---|---|
| `app_clerk_sub()` | Returns JWT `sub` |
| `app_org_role(org_id)` | Active org role for the current user, or null |
| `app_vision_role(vision_id)` | Active, unexpired vision role for the current user, or null |
| `app_is_org_provider(org_id)` | True for active `org_owner` / `org_provider` |
| `app_vision_can(vision_id, module, level)` | Full check: org provider, auditor read-only, vision role, guest scope grant, expiry |

Example policies:

```sql
create policy people_select on public.people
  for select to authenticated
  using (public.app_vision_can(vision_id, 'people', 'read'));

create policy people_insert on public.people
  for insert to authenticated
  with check (public.app_vision_can(vision_id, 'people', 'write'));

create policy people_update on public.people
  for update to authenticated
  using (public.app_vision_can(vision_id, 'people', 'write'))
  with check (public.app_vision_can(vision_id, 'people', 'write'));

create policy people_delete on public.people
  for delete to authenticated
  using (public.app_vision_can(vision_id, 'people', 'write'));
```

Additional policies:
- `visions` select: user can access the vision through `app_vision_can(...,'read')` or org role; writes only via backend.
- `vision_memberships`: users can select their own active membership; vision owners/admins and org owners/providers can select/manage within scope. Never allow self-escalation of role or guest expiry in a policy.
- `invitations`: never grant select on `token_hash` to `authenticated`; direct Data API writes disabled. Invitation operations go through the backend.
- `audit_events`: select only for org owner/provider/auditor and vision owner/admin within scope; no update/delete grants.
- Revoke all on tables from `anon`; grant only the columns and tables that authenticated clients truly need. If the browser only calls the backend API, keep Data API exposure minimal anyway.

RLS must have dedicated SQL tests that prove cross-org and cross-vision reads/writes return zero rows or fail, including guest scope and expiry cases.

---

## 6. Core flows

### 6.1 Organization provider opens and manages a vision

1. Provider signs in with Clerk and opens `/org/`.
2. `GET /api/org/visions` returns the organization’s visions; server confirms active `org_provider` or `org_owner`.
3. Provider chooses a vision and opens `/app/{vision-slug}/`. The UI displays a provider context banner.
4. Every API call carries the vision id; the server loads the vision, confirms the caller’s organization role on its parent org, and logs a `provider.entered_vision` event on entry plus audit events on mutations, exports, and invitations.
5. Provider can manage vision content, settings, local members, and guest invitations. Provider cannot touch another organization, cannot manage organization ownership/billing unless also `org_owner`, and cannot impersonate a user without an explicit support-access feature.
6. If the provider is removed from the organization, all vision access stops on the next request.

### 6.2 Provider (or vision admin) invites a guest

1. In a vision workspace, open **Members → Invite**.
2. Select **Guest**, enter email, choose module grants (`read`/`write`), choose access expiry date within plan limit, optionally add a message, and send.
3. Server checks `invite.create` on the vision, plan entitlement, email format, and existing membership/pending invite rules.
4. Server stores the invitation + scope rows, hash-only token, and audit event; sends the email from the platform’s configured sending domain.
5. Invitee opens `/invite#t=…`, signs in or signs up with Clerk, and verifies their email.
6. Accept page calls `POST /api/invitations/accept` with the token and Clerk bearer. Server validates token hash, state, expiry, verified email match, and atomically creates the guest membership + guest scope grants.
7. Guest lands in the vision’s guest-appropriate view. Only granted modules appear; write actions are enabled only for `write` grants.

### 6.3 Guest expiry or revocation

- Every request checks `revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())`. Expired access is denied immediately.
- A scheduled job (in-process background loop or scheduled task) marks expired grants for reporting, sends expiry notices, and notifies the inviter. The job is cleanup/notification, never the security boundary.
- Owner/admin/provider can revoke a guest early from the Members list. Revocation is immediate and audited.
- If the same guest needs access again, a new invitation is issued; do not silently extend without an audit event.

### 6.4 Vision creation and archive

- `org_owner`/`org_provider` creates a vision; `slug` is unique within the org; entitlement limits are enforced; audit event recorded.
- Optionally invite the first local `vision_owner` at creation time.
- Archiving a vision makes it read-only and blocks new invitations and guest access. Org owners/providers/auditors can still read/export it per policy. Archive is reversible for a defined window; hard deletion is an `org_owner` action with confirmation, export, and a retention/grace period.

### 6.5 Organization onboarding and offboarding

- Onboarding creates the organization, first `org_owner`, and optional plan/trial. No users start with access to anything until a membership exists.
- Removing an organization provider revokes organization access (and therefore all vision access from that role) immediately.
- Removing a vision member revokes only that vision membership, not their account or other visions.
- Deprovisioning in Clerk (user deleted/disabled or removed from the Clerk org) triggers local deactivation/revocation via webhook plus request-time `active` check.

---

## 7. Surfaces and API

### 7.1 Surfaces

| Path | Audience | Purpose |
|---|---|---|
| `/` + marketing | Public | Product site, pricing, legal |
| `/sign-in`, `/sign-up`, `/sso-callback` | Clerk | Authentication |
| `/org/` | Org owners/providers/auditors | Organization portfolio: visions, providers, plan/billing, security, org audit log |
| `/app/{vision-slug}/` | Vision members, guests, org providers/owners/auditors | A single vision’s management platform |
| `/invite#t=…` | Invited user | Invitation landing and acceptance |
| `/api/*` | App backend | JSON API |
| `/api/health` | Ops | Health check (no secrets) |

UI rules:
- Show only visions the user can access in the switcher. Organization providers see all visions in their org; local users see only their own; guests usually see one.
- Make the active context obvious (org name, vision name, provider banner, guest badge).
- Hide actions the user cannot perform, but always enforce on the server.
- Guests see a restricted nav and a visible expiry date.

### 7.2 API outline

Organization routes:

- `GET /api/org/me`
- `GET /api/org/visions`, `POST /api/org/visions`, `PATCH /api/org/visions/{vision_id}`, `POST /api/org/visions/{vision_id}/archive`
- `GET /api/org/providers`, `POST /api/org/provider-invitations`, `PATCH /api/org/members/{membership_id}`, `DELETE /api/org/members/{membership_id}`
- `GET /api/org/audit`
- `GET /api/org/billing`, `POST /api/org/billing/checkout`, `POST /api/org/billing/portal`
- SSO/SCIM configuration routes (Enterprise)

Vision routes (all require vision authorization):

- `GET /api/visions/{vision_id}/summary`
- `/api/visions/{vision_id}/members` (list/invite/change/revoke)
- `/api/visions/{vision_id}/guests` (list, extend via new invite, revoke)
- `/api/visions/{vision_id}/invitations` (list pending, resend, revoke)
- `/api/visions/{vision_id}/audit`
- `/api/visions/{vision_id}/{module}/...` for people, groups, events, giving, etc.

Public/invite routes:

- `POST /api/invitations/accept` (authenticated Clerk user, token in body)
- `GET /api/invitations/preview` (minimal non-PII info; optional, token in body via POST is safer)

API conventions:
- Validate all input schemas; return safe error codes.
- Rate-limit authentication, invitation acceptance/preview, and mutation endpoints.
- CORS restricted to the app’s origins; CSRF protection if cookies are used (bearer tokens are preferred for APIs).
- Don’t leak tenant existence or emails in errors. Return `404` for out-of-scope resources, `403` for in-scope insufficient permission.
- API keys (if offered) are hashed at rest, scoped to one org or vision, read/write-limited, revocable, and subject to the same authorization rules. Never let a vision API key read another vision.

---

## 8. Enterprise controls

### 8.1 Security baseline

- Clerk for identity with MFA available; SSO/SCIM for Enterprise.
- TLS everywhere; encryption at rest via Supabase; secrets only in Railway/host environment, never committed.
- Separate environments (local/staging/production) with separate Clerk/Supabase/Stripe credentials.
- Database connections use the Supabase session pooler URI (IPv4-compatible), never the direct IPv6-only host, matching the GlowOps deployment lesson.
- Invite tokens hashed, single-use, expiring, not logged.
- Webhook signature verification for Clerk and Stripe.
- Audit log append-only, with org/vision scope.
- Regular automated backups and tested restore; define RPO/RTO targets before launch.
- Dependency and secret scanning in CI; least-privilege database roles.
- File access via short-lived signed URLs scoped to vision paths.
- No remote arbitrary script execution features unless separately designed and reviewed.

### 8.2 Privacy and data lifecycle

- Collect only necessary PII; giving and pastoral notes are especially sensitive. Document retention per data category.
- Exports and deletions must work per vision and per organization and be auditable.
- Guest/member revocation does not delete their operational records; data retention is a separate policy.
- Clarify data processing roles in the customer agreement/DPA; if health or financial data is stored, review applicable privacy obligations with counsel.
- Consider regional hosting/data residency as an Enterprise option, not an ad-hoc per-tenant deployment in v1.

### 8.3 Compliance and operational readiness

For an enterprise-grade posture, prepare evidence for: access control matrix, RLS/API isolation tests, audit log coverage, incident response runbook, vendor/subprocessor list, backup/restore test, vulnerability management, and change management. Do not claim SOC 2 or similar certification until an audit is actually completed.

### 8.4 Platform support access (break-glass)

Keep a separate platform-operator mechanism for our own support staff:

- No default access to customer data.
- Time-bound elevation (for example 1 hour), tied to a support ticket, requiring approval/consent where policy requires.
- Strong MFA and least privilege.
- Every action logged as `actor_type = platform_support` in the customer’s audit log.
- Automatic expiry and review.

---

## 9. Commercial tiers and entitlements (illustrative)

Pricing and exact limits are product decisions; the architecture needs them to be configurable per organization.

| Entitlement | Organization (proposed) | Enterprise (proposed) |
|---|---|---|
| Billing unit | One subscription per organization | One contract/subscription per organization |
| Visions | Included limit, extra add-on optional | Custom/high limit |
| Organization provider seats | Included limit | Custom |
| Vision user seats | Per-vision limits or unlimited staff/viewers | Custom |
| Guests | Per-vision cap; default 30d, max 90d | Higher caps/configurable durations |
| SSO/SCIM | Optional add-on | Included |
| Audit retention/export | 12 months | Extended, exportable |
| API/MCP access | Optional | Included |
| Support | Standard | Priority/named |

- Stripe customer/subscription lives on the organization. Never create a separate subscription per vision unless a future add-on requires it.
- Every limit is enforced in backend code and reflected in UI messaging.
- Trials can be org-level; when a trial expires, define read-only vs locked behavior explicitly. Existing data must not be deleted automatically.

---

## 10. Stack and deployment

Replicate the GlowOps pattern with brand-new resources:

| Piece | Choice |
|---|---|
| Human auth | New Clerk application |
| Database | New Supabase Postgres project (session pooler for backend) |
| Compute | One Railway service running the Python HTTP server |
| Frontend | Same process serving static app/marketing assets (or a separate SPA later; not required for v1) |
| Billing | New Stripe account/products, org-level subscriptions |
| Email | Resend/SMTP from a verified sending domain |
| DNS/CDN | Cloudflare |
| Migrations | SQL files in `supabase/migrations/` applied in timestamp order |

Environment variables (names illustrative, values never committed):

- `APP_PUBLIC_URL`, `PORT`
- `DATABASE_URL` (session pooler), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_AUTHORIZED_PARTIES`, `CLERK_WEBHOOK_SIGNING_SECRET`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `INVITE_FROM_EMAIL`
- Platform operator controls only: `PLATFORM_OWNER_EMAILS` / `PLATFORM_OWNER_CLERK_IDS`

Deployment rules:
- One health endpoint `/api/health` reporting database/auth/migration readiness without secrets.
- Schema changes are migration files, not runtime DDL on boot.
- Run migrations in staging first and test cross-tenant isolation before production.
- Background work (expiry notifications, billing sync) runs idempotently; use database constraints/advisory locks so restarts or multiple instances do not duplicate side effects.

---

## 11. Build sequence and acceptance criteria

### 11.1 Suggested sequence

1. **Foundation:** users, organizations, visions, organization_memberships, vision_memberships, invitation tables, audit_events; ID prefixes; migrations; Clerk verification and webhook sync.
2. **Authorization core:** `require_vision_access` and equivalent SQL helpers/RLS; tests for every role and guest state.
3. **Org console:** create org/vision, list visions, provider management, provider context banner.
4. **Vision console shell:** active context, members list, roles.
5. **Invitations:** create/resend/revoke, email delivery, fragment-token accept page, atomic acceptance, guest scopes and expiry.
6. **One ChMS module end-to-end:** people or events, fully vision-scoped with RLS and audit, proving the pattern.
7. **Billing/entitlements:** org-level Stripe subscription, webhooks, limits.
8. **Hardening:** rate limits, exports, retention, break-glass support access, staging tests, backup/restore.

### 11.2 Acceptance tests (must pass before launch)

- [ ] Local `vision_owner`, `vision_admin`, `vision_staff`, or `vision_viewer` in Vision A cannot read or write Vision B, even in the same organization.
- [ ] An `org_provider` in Organization A can read/manage every vision in A and cannot access any vision in Organization B.
- [ ] An `org_auditor` can read/audit within their org and receives `403` on every mutation and invitation attempt.
- [ ] A guest invited to Vision A sees only granted modules; a read-only grant rejects writes; ungranted module access is denied.
- [ ] A guest (or any member with an `expires_at`) loses access immediately at expiry and after revocation, in both API and RLS tests.
- [ ] An invitation cannot be accepted by a different email, an unverified email, an expired/revoked/already-accepted token, or a second time.
- [ ] A vision admin cannot grant `vision_owner`; only owner or org provider can.
- [ ] Removing a provider from the organization revokes all vision access on the next request.
- [ ] Re-adding/removing organization members cannot leave an org without an active `org_owner`.
- [ ] Foreign keys between vision-scoped tables reject cross-vision relationships.
- [ ] Archiving a vision blocks writes and new guest access while preserving read/export for authorized org roles.
- [ ] Plan limits block new visions, provider seats, or guest invitations above entitlement, and downgrading does not delete data.
- [ ] Audit log records provider entry, invitation lifecycle, role changes, revocation, exports, and sensitive reads with correct org/vision scope.
- [ ] No tenant data is returned by `anon` Data API calls; RLS tests pass with zero cross-tenant rows.

---

## 12. Open decisions

| Decision | Why it matters | Default in this design |
|---|---|---|
| Product name and UI term for “vision” (`Vision`, `Campus`, `Church`) | UX and copy | Internal model and API use `vision`; label is configurable |
| Exact ChMS module list and permissions per role | Scope and schema | Illustrative module list above; confirm before build |
| Are guests volunteers/contractors only, or also external auditors? | Scope catalog and expiry | Limited module-scoped guest with required expiry |
| Guest maximum duration per plan | Security/commercial | 30 days default, 90 max standard |
| Can org providers read giving/pastoral notes, or require step-up/consent? | Privacy and trust | Allowed by org provider role unless a sensitive-module restriction is added |
| Platform support break-glass in v1? | Operational overhead | Separate audited flow, can follow after core launch |
| Single active org per user in UI vs multi-org switcher | UX complexity | Data model supports many; UI may show one active at a time |
| SSO/SCIM availability by plan | Enterprise pricing | Enterprise |
| Pricing and vision/provider/guest seat limits | Commercial model | TBD; configurable entitlements table |
| Data residency, backup RPO/RTO, retention periods | Compliance and infrastructure | Confirm with legal/ops before launch |

---

## 13. How this relates to the GlowOps design

| GlowOps pattern | Reuse in the church platform |
|---|---|
| Clerk verifies humans; local membership tables authorize access | Yes — new Clerk app, local org/vision memberships |
| Privileged Python backend checks membership before using `business_id` | Yes — check `vision_id` / org access on every request |
| Supabase RLS with `auth.jwt()->>'sub'` helper functions as defense in depth | Yes — new helper functions for org/vision/guest scopes |
| One Railway service, one Supabase project, one domain; no key reuse | Yes — provision new resources |
| Migrations as SQL files; never edit applied migrations | Yes |
| Session pooler URI for Railway (not direct IPv6 host) | Yes |
| Static/monolithic app served by Python (no separate microservices) | Yes for v1 |
| `business_id` isolation key | Becomes `vision_id`; add parent `org_id` only on org-level tables |
| Flat partner → many businesses | Becomes Organization → many Visions, with org providers and vision-scoped guests |

This is a proposed design only. No church-platform code, migrations, or vendor resources have been created in this repo.
