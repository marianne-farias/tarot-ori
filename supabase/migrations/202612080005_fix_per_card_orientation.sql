-- Apply the reversed-card probability independently to every drawn position.
-- Run after 202612080004_add_server_reversed_orientation.sql.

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
  v_session_id uuid;
  v_local_day date := (now() at time zone 'America/Sao_Paulo')::date;
  v_draw_state jsonb;
  v_created boolean := false;
  v_position integer;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  select cv.id into v_catalog_id
  from public.catalog_versions as cv
  where cv.status = 'published'
  order by cv.published_at desc nulls last, cv.created_at desc
  limit 1;

  if v_catalog_id is null then
    raise exception 'catalog_unavailable' using errcode = 'P0002';
  end if;

  select sp.count
  into v_count
  from public.spreads as sp
  where sp.catalog_version_id = v_catalog_id
    and sp.spread_id = p_spread_id;

  if v_count is null then
    raise exception 'invalid_spread' using errcode = 'P0003';
  end if;

  if p_spread_id = 'daily' then
    select rs.id into v_session_id
    from public.reading_sessions as rs
    where rs.user_id = v_user_id
      and rs.spread_id = 'daily'
      and rs.local_day = v_local_day
    limit 1;

    if v_session_id is not null then
      return query
        select rs.id,
          rs.spread_id,
          (rs.draw_state->>'total')::integer,
          sp.sequential,
          rs.status,
          (select count(*)::integer
           from public.reading_positions as rp
           where rp.reading_id = rs.id and rp.revealed_at is not null)
        from public.reading_sessions as rs
        join public.spreads as sp
          on sp.catalog_version_id = rs.catalog_version_id
         and sp.spread_id = rs.spread_id
        where rs.id = v_session_id;
      return;
    end if;
  end if;

  -- Select the cards first. Orientation is assigned below in a PL/pgSQL loop
  -- so random() is evaluated independently for every position.
  select coalesce(jsonb_agg(jsonb_build_object('card_id', drawn.card_id) order by drawn.ordinal), '[]'::jsonb)
  into v_draw_state
  from (
    select c.card_id,
      row_number() over () as ordinal
    from public.cards as c
    where c.catalog_version_id = v_catalog_id
      and c.editorial_status = 'approved'
    order by random()
    limit v_count
  ) as drawn;

  if jsonb_array_length(v_draw_state) <> v_count then
    raise exception 'catalog_insufficient' using errcode = 'P0004';
  end if;

  for v_position in 0..jsonb_array_length(v_draw_state) - 1 loop
    v_draw_state := jsonb_set(
      v_draw_state,
      array[v_position::text, 'orientation'],
      to_jsonb((case when random() < 0.2 then 'reversed' else 'upright' end)::text)
    );
  end loop;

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
    select rs.id into v_session_id
    from public.reading_sessions as rs
    where rs.user_id = v_user_id
      and rs.spread_id = 'daily'
      and rs.local_day = v_local_day
    limit 1;
  end;

  if v_created then
    insert into public.reading_positions (reading_id, position_number, card_id, orientation)
    select v_session_id, ordinal, item->>'card_id', item->>'orientation'
    from jsonb_array_elements(v_draw_state) with ordinality as items(item, ordinal);
  end if;

  return query
    select rs.id,
      rs.spread_id,
      (rs.draw_state->>'total')::integer,
      sp.sequential,
      rs.status,
      0
    from public.reading_sessions as rs
    join public.spreads as sp
      on sp.catalog_version_id = rs.catalog_version_id
     and sp.spread_id = rs.spread_id
    where rs.id = v_session_id;
end;
$$;

revoke all on function public.create_reading_session(text, text) from public;
grant execute on function public.create_reading_session(text, text) to authenticated;
