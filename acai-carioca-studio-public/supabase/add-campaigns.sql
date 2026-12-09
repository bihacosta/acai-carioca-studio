-- Content Atelier: campaigns on the Annual plan (stage 1)
-- A priority A date becomes a campaign: owner, one-page brief, channel matrix and retro.
-- Stored on the same annual_plan row, so the existing RLS rules apply unchanged
-- (workspace members read; owners, admins and editors change).
alter table public.annual_plan add column if not exists owner text;
alter table public.annual_plan add column if not exists brief jsonb not null default '{}'::jsonb;
alter table public.annual_plan add column if not exists channels jsonb not null default '[]'::jsonb;
alter table public.annual_plan add column if not exists retro jsonb not null default '{}'::jsonb;
