-- A Tarot Ori account gains access to the campaign automatically while it is open.
-- Keep campaign_participants as the server-side link used by readings and reports.

update public.campaigns
set config = config - 'entry_closes_at',
    updated_at = now()
where slug = 'jornada-2027';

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
