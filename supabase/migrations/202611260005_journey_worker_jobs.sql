-- Tarot Ori: atomic job claims and fenced completion for the Journey worker.
-- Run after 202611260004_journey_question_admission.sql.

alter table public.jobs
  add column if not exists lease_expires_at timestamptz,
  add column if not exists execution_token text;

create or replace function public.claim_journey_question_job(p_worker_id text default null)
returns table (
  job_id uuid,
  question_id uuid,
  snapshot jsonb,
  execution_token text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_id uuid;
begin
  with candidate as (
    select j.id
    from public.jobs j
    where j.job_type = 'journey_question'
      and (
        j.status = 'pending'
        or (j.status = 'processing' and j.lease_expires_at < now())
      )
    order by j.created_at asc
    for update skip locked
    limit 1
  )
  update public.jobs j
  set status = 'processing',
      attempt_count = j.attempt_count + 1,
      lease_expires_at = now() + interval '15 minutes',
      execution_token = gen_random_uuid()::text,
      updated_at = now()
  from candidate
  where j.id = candidate.id
  returning j.id into v_job_id;

  if v_job_id is null then
    return;
  end if;

  return query
    select j.id, j.subject_id, j.snapshot, j.execution_token
    from public.jobs j
    where j.id = v_job_id;
end;
$$;

create or replace function public.finish_journey_question_job(
  p_job_id uuid,
  p_execution_token text,
  p_status text,
  p_answer jsonb default null,
  p_error_code text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_question_id uuid;
begin
  if p_status not in ('completed', 'needs_context', 'failed') then
    raise exception 'invalid_job_status' using errcode = 'P0001';
  end if;

  select subject_id into v_question_id
  from public.jobs
  where id = p_job_id
    and job_type = 'journey_question'
    and status = 'processing'
    and execution_token = p_execution_token
    and lease_expires_at > now()
  for update;

  if v_question_id is null then
    raise exception 'stale_worker' using errcode = 'P0002';
  end if;

  update public.journey_questions
  set status = p_status,
      answer = case when p_status = 'completed' then p_answer else null end,
      completed_at = case when p_status in ('completed', 'needs_context') then now() else null end
  where id = v_question_id
    and status in ('pending', 'processing');

  update public.journey_quota_reservations
  set status = case when p_status = 'completed' then 'consumed' else 'released' end,
      lease_expires_at = now()
  where question_id = v_question_id
    and status = 'reserved';

  update public.jobs
  set status = case when p_status = 'failed' then 'failed' else 'completed' end,
      last_error_code = p_error_code,
      lease_expires_at = null,
      finished_at = now(),
      updated_at = now()
  where id = p_job_id
    and execution_token = p_execution_token;
end;
$$;

revoke all on function public.claim_journey_question_job(text) from public;
revoke all on function public.finish_journey_question_job(uuid, text, text, jsonb, text) from public;
grant execute on function public.claim_journey_question_job(text) to service_role;
grant execute on function public.finish_journey_question_job(uuid, text, text, jsonb, text) to service_role;

