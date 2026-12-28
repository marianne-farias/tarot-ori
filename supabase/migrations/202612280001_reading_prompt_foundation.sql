-- Establish the Oraculo Ori reading prompt contract.
-- Saved, completed readings always receive an interpretation job. Diary text
-- remains excluded from model context unless the user explicitly authorized it.

alter table public.reading_sessions
  add column if not exists interpretation_prompt_version text;

create or replace function public.set_reading_saved(
  p_session_id uuid,
  p_saved boolean default true
)
returns table (session_id uuid, is_saved boolean, status text, interpretation_status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_status text;
  v_interpretation_status text;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  select s.status, s.interpretation_status
    into v_status, v_interpretation_status
  from public.reading_sessions s
  where s.id = p_session_id and s.user_id = v_user_id
  for update;

  if v_status is null then
    raise exception 'reading_not_found' using errcode = 'P0005';
  end if;
  if p_saved and v_status <> 'completed' then
    raise exception 'reading_not_completed' using errcode = 'P0008';
  end if;

  update public.reading_sessions as session
  set is_saved = p_saved,
      interpretation_status = case
        when p_saved and session.interpretation_status in ('not_requested', 'failed') then 'pending'
        else session.interpretation_status
      end,
      version = version + 1,
      updated_at = now()
  where session.id = p_session_id and session.user_id = v_user_id
  returning session.interpretation_status into v_interpretation_status;

  if p_saved and v_interpretation_status = 'pending' then
    insert into public.jobs as existing_job (job_type, subject_id, status, dedupe_key, snapshot)
    values ('reading_interpretation', p_session_id, 'pending', 'reading-interpretation:' || p_session_id::text,
      jsonb_build_object('reading_id', p_session_id))
    on conflict (dedupe_key) do update
      set status = 'pending', attempt_count = 0, last_error_code = null,
          finished_at = null, updated_at = now()
      where existing_job.status = 'failed';
  end if;

  return query
    select s.id, s.is_saved, s.status, s.interpretation_status
    from public.reading_sessions s
    where s.id = p_session_id and s.user_id = v_user_id;
end;
$$;

drop function if exists public.finish_reading_interpretation_job(uuid, text, text, jsonb, text);
create function public.finish_reading_interpretation_job(
  p_job_id uuid,
  p_execution_token text,
  p_status text,
  p_interpretation jsonb default null,
  p_error_code text default null,
  p_prompt_version text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_reading_id uuid;
begin
  if p_status not in ('completed', 'failed') then
    raise exception 'invalid_job_status' using errcode = 'P0001';
  end if;
  select subject_id into v_reading_id from public.jobs
  where id = p_job_id and job_type = 'reading_interpretation' and status = 'processing'
    and execution_token = p_execution_token and lease_expires_at > now() for update;
  if v_reading_id is null then raise exception 'stale_worker' using errcode = 'P0002'; end if;

  update public.reading_sessions
  set interpretation_status = p_status,
      interpretation = case when p_status = 'completed' then p_interpretation else null end,
      interpretation_error_code = p_error_code,
      interpretation_prompt_version = p_prompt_version,
      updated_at = now()
  where id = v_reading_id and is_saved = true;
  update public.jobs
  set status = p_status, last_error_code = p_error_code, lease_expires_at = null,
      finished_at = now(), updated_at = now()
  where id = p_job_id and execution_token = p_execution_token;
end;
$$;

revoke all on function public.finish_reading_interpretation_job(uuid, text, text, jsonb, text, text) from public;
grant execute on function public.finish_reading_interpretation_job(uuid, text, text, jsonb, text, text) to service_role;
revoke all on function public.set_reading_saved(uuid, boolean) from public;
grant execute on function public.set_reading_saved(uuid, boolean) to authenticated;
