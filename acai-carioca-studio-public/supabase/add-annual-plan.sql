-- Content Atelier: Annual Plan (one yearly planning sheet per client)
-- Each row is one date in the year: a holiday, a commercial date or an editorial item,
-- with an A/B/C priority and campaign notes.
-- Everyone in the client's workspace can see it; owners, admins and editors can change it.
-- RLS stays on.
create table if not exists public.annual_plan (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  date date not null,
  name text not null default '',
  kind text not null default 'Editorial' check (kind in ('Holiday','Commercial','Editorial')),
  priority text check (priority in ('A','B','C')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists annual_plan_workspace_date on public.annual_plan (workspace_id, date);

alter table public.annual_plan enable row level security;

drop policy if exists "workspace members can read the annual plan" on public.annual_plan;
create policy "workspace members can read the annual plan" on public.annual_plan
  for select to authenticated using (public.is_workspace_member(workspace_id));

drop policy if exists "editors can add to the annual plan" on public.annual_plan;
create policy "editors can add to the annual plan" on public.annual_plan
  for insert to authenticated
  with check (public.can_edit_workspace(workspace_id) and created_by = auth.uid());

drop policy if exists "editors can change the annual plan" on public.annual_plan;
create policy "editors can change the annual plan" on public.annual_plan
  for update to authenticated
  using (public.can_edit_workspace(workspace_id))
  with check (public.can_edit_workspace(workspace_id));

drop policy if exists "editors can remove from the annual plan" on public.annual_plan;
create policy "editors can remove from the annual plan" on public.annual_plan
  for delete to authenticated using (public.can_edit_workspace(workspace_id));

grant select, insert, update, delete on public.annual_plan to authenticated;
