-- Fix the revealed_at PL/pgSQL output-column collision.
-- Run after 202612080002_fix_reading_random_order.sql.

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

  select rs.spread_id, rs.status, (rs.draw_state->>'total')::integer
  into v_spread_id, v_status, v_total
  from public.reading_sessions as rs
  where rs.id = p_session_id and rs.user_id = v_user_id
  for update;

  if v_spread_id is null then
    raise exception 'reading_not_found' using errcode = 'P0005';
  end if;

  select count(*)::integer
  into v_revealed
  from public.reading_positions as rp
  where rp.reading_id = p_session_id and rp.revealed_at is not null;

  if p_expected_position between 1 and v_revealed then
    return query
      select rs.id, rs.spread_id, rp.position_number, rp.card_id, rp.orientation, rp.revealed_at,
        rs.status, case when v_revealed < v_total then v_revealed + 1 else null end, v_total
      from public.reading_sessions as rs
      join public.reading_positions as rp
        on rp.reading_id = rs.id and rp.position_number = p_expected_position
      where rs.id = p_session_id and rp.revealed_at is not null;
    return;
  end if;

  if p_expected_position <> v_revealed + 1 then
    raise exception 'invalid_reveal_position' using errcode = 'P0006';
  end if;

  update public.reading_positions as rp
  set revealed_at = coalesce(rp.revealed_at, now())
  where rp.reading_id = p_session_id
    and rp.position_number = p_expected_position
  returning rp.revealed_at into v_revealed_at;

  if v_revealed_at is null then
    raise exception 'position_not_found' using errcode = 'P0007';
  end if;

  v_revealed := v_revealed + 1;
  v_status := case when v_revealed = v_total then 'completed' else 'in_progress' end;

  update public.reading_sessions as rs
  set status = v_status,
      version = rs.version + 1,
      completed_at = case when v_status = 'completed' then coalesce(rs.completed_at, now()) else rs.completed_at end,
      updated_at = now()
  where rs.id = p_session_id and rs.user_id = v_user_id;

  return query
    select rs.id, rs.spread_id, rp.position_number, rp.card_id, rp.orientation, rp.revealed_at,
      rs.status, case when v_revealed < v_total then v_revealed + 1 else null end, v_total
    from public.reading_sessions as rs
    join public.reading_positions as rp
      on rp.reading_id = rs.id and rp.position_number = p_expected_position
    where rs.id = p_session_id;
end;
$$;

revoke all on function public.reveal_reading_position(uuid, integer) from public;
grant execute on function public.reveal_reading_position(uuid, integer) to authenticated;
