-- Generate a question-aware synthesis for saved readings that include an intention.
-- The question is optional; readings without one continue with the editorial card texts.

alter table public.reading_sessions
  add column interpretation_status text not null default 'not_requested'
    check (interpretation_status in ('not_requested', 'pending', 'processing', 'completed', 'failed')),
  add column interpretation jsonb,
  add column interpretation_error_code text;

alter table public.jobs drop constraint if exists jobs_job_type_check;
alter table public.jobs
  add constraint jobs_job_type_check
  check (job_type in ('journey_report', 'journey_question', 'reading_interpretation', 'account_export', 'account_delete'));

drop function if exists public.set_reading_saved(uuid, boolean);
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
  v_intention text;
  v_interpretation_status text;
  v_reflections_allowed boolean := false;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  select s.status, s.intention, s.interpretation_status
    into v_status, v_intention, v_interpretation_status
  from public.reading_sessions s
  where s.id = p_session_id and s.user_id = v_user_id
  for update;

  if v_status is null then
    raise exception 'reading_not_found' using errcode = 'P0005';
  end if;
  if p_saved and v_status <> 'completed' then
    raise exception 'reading_not_completed' using errcode = 'P0008';
  end if;

  if p_saved and nullif(trim(coalesce(v_intention, '')), '') is null then
    select exists (
      select 1
      from public.consents c
      where c.user_id = v_user_id and c.purpose = 'journey_ai'
        and c.policy_version = 'journey-ai-v1' and c.granted_at is not null and c.revoked_at is null
        and coalesce((c.scope->>'include_diary')::boolean, true)
    ) into v_reflections_allowed;
  end if;

  update public.reading_sessions as session
  set is_saved = p_saved,
      interpretation_status = case
        when p_saved and (nullif(trim(coalesce(v_intention, '')), '') is not null or v_reflections_allowed)
          and session.interpretation_status in ('not_requested', 'failed') then 'pending'
        else session.interpretation_status
      end,
      version = version + 1,
      updated_at = now()
  where session.id = p_session_id and session.user_id = v_user_id
  returning session.interpretation_status into v_interpretation_status;

  if p_saved and (nullif(trim(coalesce(v_intention, '')), '') is not null or v_reflections_allowed)
     and v_interpretation_status = 'pending' then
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

drop function if exists public.get_reading_session(uuid);
create function public.get_reading_session(p_session_id uuid)
returns table (
  session_id uuid,
  spread_id text,
  total integer,
  sequential boolean,
  status text,
  intention text,
  reveal_index integer,
  revealed_positions jsonb,
  interpretation_status text,
  interpretation jsonb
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
    select s.id, s.spread_id, (s.draw_state->>'total')::integer, sp.sequential,
      s.status, s.intention,
      (select count(*)::integer from public.reading_positions rp where rp.reading_id = s.id and rp.revealed_at is not null),
      coalesce(jsonb_agg(jsonb_build_object(
        'position', rp.position_number, 'card_id', rp.card_id, 'orientation', rp.orientation,
        'revealed_at', rp.revealed_at
      ) order by rp.position_number) filter (where rp.revealed_at is not null), '[]'::jsonb),
      s.interpretation_status, s.interpretation
    from public.reading_sessions s
    join public.spreads sp on sp.catalog_version_id = s.catalog_version_id and sp.spread_id = s.spread_id
    left join public.reading_positions rp on rp.reading_id = s.id
    where s.id = p_session_id and s.user_id = v_user_id
    group by s.id, s.spread_id, s.draw_state, sp.sequential, s.status, s.intention,
      s.interpretation_status, s.interpretation;
end;
$$;

create or replace function public.claim_reading_interpretation_job(p_worker_id text default null)
returns table (job_id uuid, reading_id uuid, snapshot jsonb, execution_token text)
language plpgsql
security definer
set search_path = public
as $$
declare v_job_id uuid;
begin
  with candidate as (
    select j.id from public.jobs j
    where j.job_type = 'reading_interpretation'
      and (j.status = 'pending' or (j.status = 'processing' and j.lease_expires_at < now()))
    order by j.created_at asc for update skip locked limit 1
  )
  update public.jobs j
  set status = 'processing', attempt_count = j.attempt_count + 1,
      lease_expires_at = now() + interval '15 minutes',
      execution_token = gen_random_uuid()::text, updated_at = now()
  from candidate where j.id = candidate.id returning j.id into v_job_id;
  if v_job_id is null then return; end if;
  update public.reading_sessions s set interpretation_status = 'processing', updated_at = now()
  from public.jobs j where j.id = v_job_id and s.id = j.subject_id;
  return query select j.id, j.subject_id, j.snapshot, j.execution_token from public.jobs j where j.id = v_job_id;
end;
$$;

create or replace function public.finish_reading_interpretation_job(
  p_job_id uuid, p_execution_token text, p_status text,
  p_interpretation jsonb default null, p_error_code text default null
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
      updated_at = now()
  where id = v_reading_id and is_saved = true;
  update public.jobs
  set status = p_status, last_error_code = p_error_code, lease_expires_at = null,
      finished_at = now(), updated_at = now()
  where id = p_job_id and execution_token = p_execution_token;
end;
$$;

revoke all on function public.claim_reading_interpretation_job(text) from public;
revoke all on function public.finish_reading_interpretation_job(uuid, text, text, jsonb, text) from public;
grant execute on function public.claim_reading_interpretation_job(text) to service_role;
grant execute on function public.finish_reading_interpretation_job(uuid, text, text, jsonb, text) to service_role;
revoke all on function public.set_reading_saved(uuid, boolean) from public;
grant execute on function public.set_reading_saved(uuid, boolean) to authenticated;
revoke all on function public.get_reading_session(uuid) from public;
grant execute on function public.get_reading_session(uuid) to authenticated;
