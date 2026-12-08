-- Campanhas são uma camada temporária sobre o Tarot Ori.
-- Os registros do usuário continuam nas tabelas permanentes do produto.

create table if not exists public.campaigns (
  slug text primary key check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  status text not null check (status in ('draft', 'active', 'paused', 'ended')),
  starts_at timestamptz not null,
  analysis_at timestamptz not null,
  closing_at timestamptz not null,
  ends_at timestamptz not null,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < analysis_at and analysis_at <= closing_at and closing_at < ends_at)
);

insert into public.campaigns (slug, status, starts_at, analysis_at, closing_at, ends_at, config)
values (
  'jornada-2027',
  'draft',
  '2026-12-20 00:00:00-03',
  '2026-12-26 00:00:00-03',
  '2026-12-30 00:00:00-03',
  '2027-01-07 23:59:59-03',
  '{"name":"Sua Jornada 2027","minimum_sources":1,"report_window_days":30}'::jsonb
)
on conflict (slug) do nothing;

alter table public.reading_sessions
  add column if not exists campaign_slug text references public.campaigns(slug) on delete set null;

alter table public.diary_entries
  add column if not exists campaign_slug text references public.campaigns(slug) on delete set null;

alter table public.journey_questions
  add column if not exists campaign_slug text references public.campaigns(slug) on delete set null;

alter table public.journey_reports
  add column if not exists campaign_slug text references public.campaigns(slug) on delete set null;

create index if not exists reading_sessions_campaign on public.reading_sessions (user_id, campaign_slug, created_at desc);
create index if not exists diary_entries_campaign on public.diary_entries (user_id, campaign_slug, occurred_at desc);
create index if not exists journey_questions_campaign on public.journey_questions (user_id, campaign_slug, created_at desc);
create index if not exists journey_reports_campaign on public.journey_reports (user_id, campaign_slug, created_at desc);

alter table public.campaigns enable row level security;

drop policy if exists campaigns_public_read on public.campaigns;
create policy campaigns_public_read on public.campaigns
  for select using (true);
