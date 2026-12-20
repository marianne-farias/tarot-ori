-- One-time migration of saved browser readings into the user's account.
-- The browser may submit only its own previously saved records; new draws still
-- use create_reading_session, which chooses cards on the server.

alter table public.reading_sessions
  add column if not exists legacy_local_id uuid;

create unique index if not exists reading_sessions_legacy_local_id
  on public.reading_sessions (user_id, legacy_local_id)
  where legacy_local_id is not null;

create or replace function public.import_legacy_reading(
  p_local_id uuid,
  p_spread_id text,
  p_intention text,
  p_card_ids text[],
  p_orientations text[],
  p_created_at timestamptz,
  p_campaign_slug text default null
)
returns table (session_id uuid, imported boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_catalog_id uuid;
  v_spread_count integer;
  v_session_id uuid;
  v_created_at timestamptz := coalesce(p_created_at, now());
  v_local_day date;
  v_campaign_slug text := nullif(trim(coalesce(p_campaign_slug, '')), '');
  v_cards jsonb;
  v_existing_cards jsonb;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;
  if p_local_id is null or p_spread_id is null or cardinality(p_card_ids) is null then
    raise exception 'invalid_legacy_reading' using errcode = 'P0001';
  end if;
  if cardinality(p_card_ids) < 1 or cardinality(p_orientations) is null or cardinality(p_card_ids) <> cardinality(p_orientations) then
    raise exception 'invalid_legacy_reading' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from unnest(p_orientations) as supplied(orientation)
    where supplied.orientation is null or supplied.orientation not in ('upright', 'reversed')
  ) then
    raise exception 'invalid_legacy_orientation' using errcode = 'P0001';
  end if;

  select rs.id into v_session_id
  from public.reading_sessions as rs
  where rs.user_id = v_user_id and rs.legacy_local_id = p_local_id;
  if v_session_id is not null then
    return query select v_session_id, false;
    return;
  end if;

  select cv.id into v_catalog_id
  from public.catalog_versions as cv
  where cv.status = 'published'
  order by cv.published_at desc nulls last, cv.created_at desc
  limit 1;
  if v_catalog_id is null then
    raise exception 'catalog_unavailable' using errcode = 'P0002';
  end if;

  select sp.count into v_spread_count
  from public.spreads as sp
  where sp.catalog_version_id = v_catalog_id and sp.spread_id = p_spread_id;
  if v_spread_count is null or cardinality(p_card_ids) <> v_spread_count then
    raise exception 'legacy_spread_unavailable' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from unnest(p_card_ids) as supplied(card_id)
    where not exists (
      select 1 from public.cards as c
      where c.catalog_version_id = v_catalog_id
        and c.card_id = supplied.card_id
        and c.editorial_status = 'approved'
    )
  ) then
    raise exception 'legacy_card_unavailable' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object('card_id', item.card_id, 'orientation', item.orientation) order by item.position)
  into v_cards
  from unnest(p_card_ids, p_orientations) with ordinality as item(card_id, orientation, position);

  v_local_day := (v_created_at at time zone 'America/Sao_Paulo')::date;
  if p_spread_id = 'daily' then
    select rs.id, rs.draw_state->'cards' into v_session_id, v_existing_cards
    from public.reading_sessions as rs
    where rs.user_id = v_user_id and rs.spread_id = 'daily' and rs.local_day = v_local_day
    limit 1;
    if v_session_id is not null then
      if v_existing_cards is distinct from v_cards then
        raise exception 'legacy_daily_conflict' using errcode = '23505';
      end if;
      update public.reading_sessions as rs
      set legacy_local_id = p_local_id
      where rs.id = v_session_id and rs.legacy_local_id is null;
      return query select v_session_id, false;
      return;
    end if;
  end if;

  if v_campaign_slug is not null and not exists (
    select 1 from public.campaign_participants as cp
    where cp.user_id = v_user_id and cp.campaign_slug = v_campaign_slug and cp.status = 'active'
  ) then
    v_campaign_slug := null;
  end if;

  insert into public.reading_sessions (
    user_id, catalog_version_id, spread_id, status, intention, local_day,
    timezone, is_saved, draw_state, created_at, updated_at, completed_at,
    campaign_slug, legacy_local_id
  ) values (
    v_user_id, v_catalog_id, p_spread_id, 'completed', nullif(trim(coalesce(p_intention, '')), ''),
    case when p_spread_id = 'daily' then v_local_day else null end,
    'America/Sao_Paulo', true, jsonb_build_object('total', v_spread_count, 'cards', v_cards),
    v_created_at, now(), v_created_at, v_campaign_slug, p_local_id
  ) returning id into v_session_id;

  insert into public.reading_positions (reading_id, position_number, card_id, orientation, revealed_at)
  select v_session_id, item.position::integer, item.card_id, item.orientation, v_created_at
  from unnest(p_card_ids, p_orientations) with ordinality as item(card_id, orientation, position);

  return query select v_session_id, true;
end;
$$;

revoke all on function public.import_legacy_reading(uuid, text, text, text[], text[], timestamptz, text) from public;
grant execute on function public.import_legacy_reading(uuid, text, text, text[], text[], timestamptz, text) to authenticated;
