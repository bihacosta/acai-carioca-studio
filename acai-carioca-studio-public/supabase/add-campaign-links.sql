-- Content Atelier: link posts, emails and tasks to an Annual plan campaign (stage 2)
-- Deleting a plan date keeps the posts, emails and tasks; they only lose the link.
-- RLS unchanged.
alter table public.posts add column if not exists campaign_id uuid references public.annual_plan(id) on delete set null;
alter table public.email_campaigns add column if not exists campaign_id uuid references public.annual_plan(id) on delete set null;
alter table public.tasks add column if not exists campaign_id uuid references public.annual_plan(id) on delete set null;
create index if not exists posts_campaign_id on public.posts (campaign_id);
create index if not exists email_campaigns_campaign_id on public.email_campaigns (campaign_id);
create index if not exists tasks_campaign_id on public.tasks (campaign_id);
