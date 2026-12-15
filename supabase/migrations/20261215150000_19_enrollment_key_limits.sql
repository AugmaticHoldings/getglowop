-- Migration 19. Run after 18. Safe to run twice.
-- Join key device limits: 0 = unlimited, 1 = one-time use, N = max devices that key can enroll.

alter table public.enrollment_keys
  add column if not exists max_uses integer not null default 0;
