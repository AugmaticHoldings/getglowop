-- Migration 18. Run after 17. Safe to run twice.
-- Tables that were previously created lazily by the app at runtime:
--   - partner_mail_settings  (Settings -> Email Notifications)
--   - alert_rules / alert_channels / alert_deliveries (Alerts)
--   - account_mfa_codes      (email MFA for password changes)
--   - billing_trial_cards    (one-trial-per-card tracking)

create table if not exists public.partner_mail_settings (
  partner_id text primary key,
  from_email text not null default '',
  from_name text not null default '',
  reply_to text not null default '',
  smtp_host text not null default '',
  smtp_port integer not null default 587,
  smtp_user text not null default '',
  smtp_password text not null default '',
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.alert_rules (
  id text primary key,
  partner_id text not null,
  business_id text not null default '',
  name text not null,
  metric text not null,
  operator text not null,
  threshold text not null,
  send_alert boolean not null default true,
  send_report boolean not null default false,
  include_members boolean not null default false,
  extra_emails text not null default '',
  channel_ids text not null default '',
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.alert_channels (
  id text primary key,
  partner_id text not null,
  kind text not null,
  name text not null,
  config_json text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.alert_deliveries (
  id text primary key,
  rule_id text not null,
  partner_id text not null,
  business_id text not null default '',
  channel_kind text not null,
  target text not null,
  status text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists alert_rules_partner_idx
  on public.alert_rules (partner_id);

create index if not exists alert_channels_partner_idx
  on public.alert_channels (partner_id);

create index if not exists alert_deliveries_partner_idx
  on public.alert_deliveries (partner_id, created_at desc);

create table if not exists public.account_mfa_codes (
  id text primary key,
  partner_id text not null,
  email text not null,
  purpose text not null default 'password',
  code_hash text not null,
  expires_at bigint not null,
  consumed_at bigint,
  attempts integer not null default 0,
  created_at bigint not null
);

create index if not exists account_mfa_codes_partner_idx
  on public.account_mfa_codes (partner_id, purpose, created_at desc);

create table if not exists public.billing_trial_cards (
  fingerprint text primary key,
  customer_id text not null,
  created_at timestamptz not null default now()
);

alter table public.partner_mail_settings enable row level security;
alter table public.alert_rules enable row level security;
alter table public.alert_channels enable row level security;
alter table public.alert_deliveries enable row level security;
alter table public.account_mfa_codes enable row level security;
alter table public.billing_trial_cards enable row level security;
