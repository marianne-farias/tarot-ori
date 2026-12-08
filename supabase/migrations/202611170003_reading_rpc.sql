-- Server-side reading primitives for the Tarot Ori MVP.
-- Run after 202611170002_catalog_seed.sql.

drop policy if exists reading_sessions_owner on public.reading_sessions;
drop policy if exists reading_positions_owner on public.reading_positions;

create or replace function public.create_reading_session(
  p_spread_id text,
  p_intention text default null
)
returns table (
  session_id uuid,
  spread_id text,
  total integer,
  sequential boolean,
  status text,
  reveal_index integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_catalog_id uuid;
  v_count integer;
  v_sequential boolean;
  v_session_id uuid;
  v_local_day date := (now() at time zone 'America/Sao_Paulo')::date;
  v_draw_state jsonb;
  v_created boolean := false;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  select id into v_catalog_id
  from public.catalog_versions
  where status = 'published'
  order by published_at desc nulls last, created_at desc
  limit 1;

  if v_catalog_id is null then
    raise exception 'catalog_unavailable' using errcode = 'P0002';
  end if;

  select count, sequential into v_count, v_sequential
  from public.spreads
  where catalog_version_id = v_catalog_id and spread_id = p_spread_id;

  if v_count is null then
    raise exception 'invalid_spread' using errcode = 'P0003';
  end if;

  if p_spread_id = 'daily' then
    select id into v_session_id
    from public.reading_sessions
    where user_id = v_user_id and spread_id = 'daily' and local_day = v_local_day
    limit 1;

    if v_session_id is not null then
      return query
        select s.id, s.spread_id, (s.draw_state->>'total')::integer, sp.sequential, s.status,
          (select count(*)::integer from public.reading_positions rp where rp.reading_id = s.id and rp.revealed_at is not null)
        from public.reading_sessions s
        join public.spreads sp on sp.catalog_version_id = s.catalog_version_id and sp.spread_id = s.spread_id
        where s.id = v_session_id;
      return;
    end if;
  end if;

  select coalesce(jsonb_agg(card order by ordinal), '[]'::jsonb)
  into v_draw_state
  from (
    select jsonb_build_object(
      'card_id', c.card_id,
      'orientation', 'upright'
    ) as card,
    row_number() over () as ordinal
    from public.cards c
    where c.catalog_version_id = v_catalog_id
      and c.editorial_status = 'approved'
    order by gen_random_bytes(16)
    limit v_count
  ) drawn;

  if jsonb_array_length(v_draw_state) <> v_count then
    raise exception 'catalog_insufficient' using errcode = 'P0004';
  end if;

  begin
    insert into public.reading_sessions
      (user_id, catalog_version_id, spread_id, status, intention, local_day, timezone, draw_state)
    values
      (v_user_id, v_catalog_id, p_spread_id, 'created', nullif(trim(p_intention), ''),
       case when p_spread_id = 'daily' then v_local_day else null end,
       'America/Sao_Paulo', jsonb_build_object('total', v_count, 'cards', v_draw_state))
    returning id into v_session_id;
    v_created := true;
  exception when unique_violation then
    if p_spread_id <> 'daily' then raise; end if;
    select id into v_session_id
    from public.reading_sessions
    where user_id = v_user_id and spread_id = 'daily' and local_day = v_local_day
    limit 1;
  end;

  if v_created then
    insert into public.reading_positions (reading_id, position_number, card_id, orientation)
    select v_session_id, ordinal, item->>'card_id', item->>'orientation'
    from jsonb_array_elements(v_draw_state) with ordinality as items(item, ordinal);
  end if;

  return query
    select s.id, s.spread_id, (s.draw_state->>'total')::integer, sp.sequential, s.status,
      0
    from public.reading_sessions s
    join public.spreads sp on sp.catalog_version_id = s.catalog_version_id and sp.spread_id = s.spread_id
    where s.id = v_session_id;
end;
$$;

create or replace function public.get_reading_session(p_session_id uuid)
returns table (
  session_id uuid,
  spread_id text,
  total integer,
  sequential boolean,
  status text,
  intention text,
  reveal_index integer,
  revealed_positions jsonb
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

  return query
    select s.id,
      s.spread_id,
      (s.draw_state->>'total')::integer,
      sp.sequential,
      s.status,
      s.intention,
      (select count(*)::integer from public.reading_positions rp where rp.reading_id = s.id and rp.revealed_at is not null),
      coalesce(jsonb_agg(jsonb_build_object(
        'position', rp.position_number,
        'card_id', rp.card_id,
        'orientation', rp.orientation,
        'revealed_at', rp.revealed_at
      ) order by rp.position_number) filter (where rp.revealed_at is not null), '[]'::jsonb)
    from public.reading_sessions s
    join public.spreads sp on sp.catalog_version_id = s.catalog_version_id and sp.spread_id = s.spread_id
    left join public.reading_positions rp on rp.reading_id = s.id
    where s.id = p_session_id and s.user_id = v_user_id
    group by s.id, s.spread_id, s.draw_state, sp.sequential, s.status, s.intention;
end;
$$;

create or replace function public.reveal_reading_position(
  p_session_id uuid,
  p_expected_position integer
)
returns table (
  session_id uuid,
  spread_id text,
  position_number integer,
  card_id text,
  orientation text,
  revealed_at timestamptz,
  status text,
  next_position integer,
  total integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_spread_id text;
  v_status text;
  v_total integer;
  v_revealed integer;
  v_revealed_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  select s.spread_id, s.status, (s.draw_state->>'total')::integer
  into v_spread_id, v_status, v_total
  from public.reading_sessions s
  where s.id = p_session_id and s.user_id = v_user_id
  for update;

  if v_spread_id is null then
    raise exception 'reading_not_found' using errcode = 'P0005';
  end if;

  select count(*)::integer into v_revealed
  from public.reading_positions
  where reading_id = p_session_id and revealed_at is not null;

  if p_expected_position between 1 and v_revealed then
    return query
      select s.id, s.spread_id, rp.position_number, rp.card_id, rp.orientation, rp.revealed_at,
        s.status, case when v_revealed < v_total then v_revealed + 1 else null end, v_total
      from public.reading_sessions s
      join public.reading_positions rp on rp.reading_id = s.id and rp.position_number = p_expected_position
      where s.id = p_session_id and rp.revealed_at is not null;
    return;
  end if;

  if p_expected_position <> v_revealed + 1 then
    raise exception 'invalid_reveal_position' using errcode = 'P0006';
  end if;

  update public.reading_positions
  set revealed_at = coalesce(revealed_at, now())
  where reading_id = p_session_id and position_number = p_expected_position
  returning reading_positions.revealed_at into v_revealed_at;

  if v_revealed_at is null then
    raise exception 'position_not_found' using errcode = 'P0007';
  end if;

  v_revealed := v_revealed + 1;
  v_status := case when v_revealed = v_total then 'completed' else 'in_progress' end;

  update public.reading_sessions
  set status = v_status,
      version = version + 1,
      completed_at = case when v_status = 'completed' then coalesce(completed_at, now()) else completed_at end,
      updated_at = now()
  where id = p_session_id;

  return query
    select s.id, s.spread_id, rp.position_number, rp.card_id, rp.orientation, rp.revealed_at,
      s.status, case when v_revealed < v_total then v_revealed + 1 else null end, v_total
    from public.reading_sessions s
    join public.reading_positions rp on rp.reading_id = s.id and rp.position_number = p_expected_position
    where s.id = p_session_id;
end;
$$;

revoke all on function public.create_reading_session(text, text) from public;
revoke all on function public.get_reading_session(uuid) from public;
revoke all on function public.reveal_reading_position(uuid, integer) from public;
grant execute on function public.create_reading_session(text, text) to authenticated;
grant execute on function public.get_reading_session(uuid) to authenticated;
grant execute on function public.reveal_reading_position(uuid, integer) to authenticated;
