-- Viewers can only look: they can read comments but not write them.
-- Owners, admins, editors and approvers can still comment. RLS stays on.
drop policy if exists "members add comments" on public.post_comments;
create policy "members add comments" on public.post_comments for insert
  with check (
    (public.can_edit_workspace(workspace_id) or public.can_review_workspace(workspace_id))
    and author_id = auth.uid()
    and exists (select 1 from public.posts p where p.id = post_comments.post_id and p.workspace_id = post_comments.workspace_id)
  );
