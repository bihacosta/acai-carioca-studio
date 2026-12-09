-- Content Atelier: the "Events" access level (Dec 2026)
-- People with role 'events' see only the Annual plan, the Calendar (plan dates only) and the Brand kit (read only).
-- They add dates to the Annual plan and change or remove only the dates they created.
-- Posts, emails, tasks, comments, snippets and Instagram data are not readable for them.
-- RLS stays on everywhere; nothing changes for the other roles.

-- 1. Accept the new role
alter table public.workspace_members drop constraint if exists workspace_members_role_check;
alter table public.workspace_members add constraint workspace_members_role_check check (role in ('owner','admin','editor','viewer','approver','events'));
alter table public.workspace_invites drop constraint if exists workspace_invites_role_check;
alter table public.workspace_invites add constraint workspace_invites_role_check check (role in ('admin','editor','approver','viewer','events'));

create or replace function public.set_member_role(target_user uuid, new_role text, target_workspace uuid default null::uuid)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare ws uuid := public.managed_workspace(target_workspace);
begin
  if ws is null then raise exception 'Only the client owner can manage the team.'; end if;
  if new_role not in ('admin','editor','approver','viewer','events') then raise exception 'Invalid role.'; end if;
  if target_user = auth.uid() then raise exception 'You cannot change your own access.'; end if;
  if exists(select 1 from public.workspace_members where user_id=target_user and workspace_id=ws and role='owner') then
    raise exception 'The owner''s access cannot be changed.';
  end if;
  if not exists(select 1 from public.workspace_members where user_id=target_user and workspace_id=ws)
     and not public.is_platform_admin() then
    raise exception 'Invite this person by email instead.';
  end if;
  insert into public.workspace_members(workspace_id,user_id,role) values (ws,target_user,new_role)
  on conflict (workspace_id,user_id) do update set role=excluded.role;
  delete from public.access_requests where user_id=target_user;
end $function$;

-- 2. Helpers
create or replace function public.is_content_member(target_workspace uuid)
returns boolean language sql security definer stable set search_path=public
as $$ select exists(select 1 from public.workspace_members m
  where m.workspace_id=target_workspace and m.user_id=auth.uid() and m.role <> 'events') $$;

create or replace function public.is_events_member(target_workspace uuid)
returns boolean language sql security definer stable set search_path=public
as $$ select exists(select 1 from public.workspace_members m
  where m.workspace_id=target_workspace and m.user_id=auth.uid() and m.role = 'events') $$;

-- 3. Annual plan: Events can add dates and change or remove their own
alter table public.annual_plan drop constraint if exists annual_plan_kind_check;
alter table public.annual_plan add constraint annual_plan_kind_check check (kind in ('Holiday','Commercial','Editorial','Event'));

drop policy if exists "editors can add to the annual plan" on public.annual_plan;
create policy "editors can add to the annual plan" on public.annual_plan
  for insert to authenticated
  with check ((public.can_edit_workspace(workspace_id) or public.is_events_member(workspace_id)) and created_by = auth.uid());

drop policy if exists "editors can change the annual plan" on public.annual_plan;
create policy "editors can change the annual plan" on public.annual_plan
  for update to authenticated
  using (public.can_edit_workspace(workspace_id) or (public.is_events_member(workspace_id) and created_by = auth.uid()))
  with check (public.can_edit_workspace(workspace_id) or (public.is_events_member(workspace_id) and created_by = auth.uid()));

drop policy if exists "editors can remove from the annual plan" on public.annual_plan;
create policy "editors can remove from the annual plan" on public.annual_plan
  for delete to authenticated
  using (public.can_edit_workspace(workspace_id) or (public.is_events_member(workspace_id) and created_by = auth.uid()));

-- 4. Content the Events role must not read
drop policy if exists "members can read posts" on public.posts;
create policy "members can read posts" on public.posts for select using (public.is_content_member(workspace_id));
drop policy if exists "members read emails" on public.email_campaigns;
create policy "members read emails" on public.email_campaigns for select using (public.is_content_member(workspace_id));
drop policy if exists "workspace members can read tasks" on public.tasks;
create policy "workspace members can read tasks" on public.tasks for select using (public.is_content_member(workspace_id));
drop policy if exists "members read comments" on public.post_comments;
create policy "members read comments" on public.post_comments for select using (public.is_content_member(workspace_id));
drop policy if exists "members add comments" on public.post_comments;
create policy "members add comments" on public.post_comments for insert with check (public.is_content_member(workspace_id) and author_id = auth.uid()
  and exists (select 1 from public.posts p where p.id = post_comments.post_id and p.workspace_id = post_comments.workspace_id));
drop policy if exists "members read snippets" on public.post_snippets;
create policy "members read snippets" on public.post_snippets for select using (public.is_content_member(workspace_id));
drop policy if exists "members see instagram posts" on public.instagram_media;
create policy "members see instagram posts" on public.instagram_media for select using (public.is_content_member(workspace_id));
drop policy if exists "members see instagram connection" on public.instagram_connections;
create policy "members see instagram connection" on public.instagram_connections for select using (public.is_content_member(workspace_id));
drop policy if exists "public reads published bio links" on public.bio_links;
create policy "public reads published bio links" on public.bio_links for select using ((exists (select 1 from public.bio_pages b where b.workspace_id = bio_links.workspace_id and b.published)) or public.is_content_member(workspace_id));
drop policy if exists "public reads published bio page" on public.bio_pages;
create policy "public reads published bio page" on public.bio_pages for select using (published or public.is_content_member(workspace_id));
