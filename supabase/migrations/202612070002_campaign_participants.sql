-- Participação na campanha sem criar uma conta ou histórico separado.

create table if not exists public.campaign_participants (
  user_id uuid not null references auth.users(id) on delete cascade,
  campaign_slug text not null references public.campaigns(slug) on delete cascade,
  status text not null default 'active' check (status in ('active', 'archived')),
  intention text,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, campaign_slug),
  check (intention is null or char_length(intention) <= 500)
);

create index if not exists campaign_participants_feed
  on public.campaign_participants (campaign_slug, joined_at desc);

alter table public.campaign_participants enable row level security;

drop policy if exists campaign_participants_owner on public.campaign_participants;
create policy campaign_participants_owner on public.campaign_participants
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.join_campaign(
  p_campaign_slug text,
  p_intention text default null
)
returns table (
  campaign_slug text,
  status text,
  intention text,
  joined_at timestamptz,
  last_seen_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_campaign public.campaigns%rowtype;
  v_intention text := nullif(trim(coalesce(p_intention, '')), '');
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  select * into v_campaign
  from public.campaigns
  where slug = p_campaign_slug;

  if not found then
    raise exception 'campaign_not_found' using errcode = 'P0002';
  end if;
  if v_campaign.status <> 'active' then
    raise exception 'campaign_not_active' using errcode = 'P0003';
  end if;
  if now() < v_campaign.starts_at or now() >= v_campaign.ends_at then
    raise exception 'campaign_outside_window' using errcode = 'P0004';
  end if;

  insert into public.campaign_participants (user_id, campaign_slug, intention)
  values (v_user_id, p_campaign_slug, v_intention)
  on conflict (user_id, campaign_slug) do update
    set status = 'active',
        intention = coalesce(excluded.intention, campaign_participants.intention),
        last_seen_at = now();

  return query
    select cp.campaign_slug, cp.status, cp.intention, cp.joined_at, cp.last_seen_at
    from public.campaign_participants cp
    where cp.user_id = v_user_id and cp.campaign_slug = p_campaign_slug;
end;
$$;

revoke all on function public.join_campaign(text, text) from public;
grant execute on function public.join_campaign(text, text) to authenticated;

create or replace function public.touch_campaign_reading(
  p_session_id uuid,
  p_campaign_slug text
)
returns table (
  session_id uuid,
  campaign_slug text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.campaign_participants cp
    where cp.user_id = v_user_id and cp.campaign_slug = p_campaign_slug and cp.status = 'active'
  ) then
    raise exception 'campaign_participant_required' using errcode = 'P0005';
  end if;

  update public.reading_sessions
  set campaign_slug = p_campaign_slug,
      updated_at = now()
  where id = p_session_id and user_id = v_user_id;

  return query
    select r.id, r.campaign_slug
    from public.reading_sessions r
    where r.id = p_session_id and r.user_id = v_user_id;
end;
$$;

revoke all on function public.touch_campaign_reading(uuid, text) from public;
grant execute on function public.touch_campaign_reading(uuid, text) to authenticated;
