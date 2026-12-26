-- KAIZEN v3.6: Track autonomous nightly ML verification status on public.foods
-- Safe & idempotent: never uses ON CONFLICT on name

alter table public.foods
  add column if not exists ml_verified boolean default false;

create index if not exists idx_foods_ml_verified
  on public.foods (ml_verified);

-- Existing core/seeded catalog entries can be marked ml_verified = true
update public.foods
set ml_verified = true
where ml_verified is distinct from true
  and coalesce(source, '') not in ('Community Verified', 'My Food', 'AI Estimated');
