-- Content Atelier: monthly marketing budget per client, split by area (Dec 2026)
-- Owners and admins edit; approvers and Events read; editors and viewers don't see it. RLS on.
create table if not exists public.marketing_budget (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  total numeric(12,2) not null default 0 check (total >= 0),
  split jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (workspace_id, month)
);
alter table public.marketing_budget enable row level security;

create or replace function public.can_see_budget(target_workspace uuid)
returns boolean language sql security definer stable set search_path=public
as $$ select exists(select 1 from public.workspace_members m
  where m.workspace_id=target_workspace and m.user_id=auth.uid() and m.role in ('owner','admin','approver','events')) $$;

drop policy if exists "budget readers" on public.marketing_budget;
create policy "budget readers" on public.marketing_budget for select to authenticated using (public.can_see_budget(workspace_id));
drop policy if exists "managers add budget" on public.marketing_budget;
create policy "managers add budget" on public.marketing_budget for insert to authenticated with check (public.managed_workspace(workspace_id) is not null);
drop policy if exists "managers change budget" on public.marketing_budget;
create policy "managers change budget" on public.marketing_budget for update to authenticated using (public.managed_workspace(workspace_id) is not null) with check (public.managed_workspace(workspace_id) is not null);
drop policy if exists "managers remove budget" on public.marketing_budget;
create policy "managers remove budget" on public.marketing_budget for delete to authenticated using (public.managed_workspace(workspace_id) is not null);
grant select, insert, update, delete on public.marketing_budget to authenticated;
