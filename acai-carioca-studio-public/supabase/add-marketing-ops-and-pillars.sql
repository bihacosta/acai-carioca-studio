-- Content Atelier: "Marketing ops" (fixed tasks + recurring meetings) and "Content pillars" (Dec 2026)
-- Two new tables, one row per client (workspace). RLS on.
-- Owners, admins and editors add and change; approvers and viewers only read; the Events role sees neither.

-- 1. Marketing ops: recurring meetings and fixed (routine) marketing tasks
create table if not exists public.marketing_routines (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  kind text not null default 'task' check (kind in ('meeting','task')),
  title text not null,
  notes text,
  frequency text not null default 'weekly' check (frequency in ('daily','weekly','biweekly','monthly','quarterly')),
  weekday smallint check (weekday between 0 and 6),          -- 0 = Sunday … 6 = Saturday
  month_day smallint check (month_day between 1 and 31),     -- "on the 5th"
  month_week smallint check (month_week between 1 and 5),    -- "first … fourth (5 = last) <weekday>"
  start_date date not null default current_date,
  time_of_day text,                                          -- "10:00"
  duration_min integer check (duration_min is null or duration_min between 5 and 600),
  people text,
  link text,
  done jsonb not null default '[]'::jsonb,                   -- dates (YYYY-MM-DD) already ticked off
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists marketing_routines_workspace_idx on public.marketing_routines(workspace_id);
alter table public.marketing_routines enable row level security;

drop policy if exists "members read routines" on public.marketing_routines;
create policy "members read routines" on public.marketing_routines for select to authenticated using (public.is_content_member(workspace_id));
drop policy if exists "editors add routines" on public.marketing_routines;
create policy "editors add routines" on public.marketing_routines for insert to authenticated with check (public.can_edit_workspace(workspace_id) and created_by = auth.uid());
drop policy if exists "editors change routines" on public.marketing_routines;
create policy "editors change routines" on public.marketing_routines for update to authenticated using (public.can_edit_workspace(workspace_id)) with check (public.can_edit_workspace(workspace_id));
drop policy if exists "editors remove routines" on public.marketing_routines;
create policy "editors remove routines" on public.marketing_routines for delete to authenticated using (public.can_edit_workspace(workspace_id));
grant select, insert, update, delete on public.marketing_routines to authenticated;

-- 2. Content pillars per client
create table if not exists public.content_pillars (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  name text not null,
  description text,
  share integer check (share is null or share between 0 and 100),  -- target % of the content mix
  color text,
  topics text[] not null default '{}',
  formats text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);
alter table public.content_pillars enable row level security;

drop policy if exists "members read pillars" on public.content_pillars;
create policy "members read pillars" on public.content_pillars for select to authenticated using (public.is_content_member(workspace_id));
drop policy if exists "editors add pillars" on public.content_pillars;
create policy "editors add pillars" on public.content_pillars for insert to authenticated with check (public.can_edit_workspace(workspace_id) and created_by = auth.uid());
drop policy if exists "editors change pillars" on public.content_pillars;
create policy "editors change pillars" on public.content_pillars for update to authenticated using (public.can_edit_workspace(workspace_id)) with check (public.can_edit_workspace(workspace_id));
drop policy if exists "editors remove pillars" on public.content_pillars;
create policy "editors remove pillars" on public.content_pillars for delete to authenticated using (public.can_edit_workspace(workspace_id));
grant select, insert, update, delete on public.content_pillars to authenticated;
