-- Allow a user to save or remove a completed reading from the remote journal.
-- Run after 202611170003_reading_rpc.sql.

create or replace function public.set_reading_saved(
  p_session_id uuid,
  p_saved boolean default true
)
returns table (
  session_id uuid,
  is_saved boolean,
  status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_status text;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  select s.status into v_status
  from public.reading_sessions s
  where s.id = p_session_id and s.user_id = v_user_id
  for update;

  if v_status is null then
    raise exception 'reading_not_found' using errcode = 'P0005';
  end if;

  if p_saved and v_status <> 'completed' then
    raise exception 'reading_not_completed' using errcode = 'P0008';
  end if;

  update public.reading_sessions
  set is_saved = p_saved,
      version = version + 1,
      updated_at = now()
  where id = p_session_id and user_id = v_user_id;

  return query
    select s.id, s.is_saved, s.status
    from public.reading_sessions s
    where s.id = p_session_id and s.user_id = v_user_id;
end;
$$;

revoke all on function public.set_reading_saved(uuid, boolean) from public;
grant execute on function public.set_reading_saved(uuid, boolean) to authenticated;
