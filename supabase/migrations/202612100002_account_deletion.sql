-- Tarot Ori: immediate account deletion request and worker jobs.
--
-- The browser can request deletion only for its own authenticated user. The
-- worker performs the Auth admin deletion with the service-role credential;
-- the app tables reference app_users/auth.users with ON DELETE CASCADE.

create or replace function public.request_account_deletion()
returns table (
  job_id uuid,
  status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_job public.jobs%rowtype;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  select * into v_job
  from public.jobs
  where job_type = 'account_delete'
    and dedupe_key = 'account-delete:' || v_user_id::text
  for update;

  if found then
    if v_job.status = 'failed' then
      update public.jobs
      set status = 'pending',
          last_error_code = null,
          finished_at = null,
          updated_at = now()
      where id = v_job.id
      returning * into v_job;
    end if;

    return query select v_job.id, v_job.status;
    return;
  end if;

  insert into public.jobs (job_type, subject_id, status, dedupe_key, snapshot)
  values (
    'account_delete',
    v_user_id,
    'pending',
    'account-delete:' || v_user_id::text,
    jsonb_build_object('user_id', v_user_id, 'operation', 'immediate_account_deletion')
  )
  returning * into v_job;

  return query select v_job.id, v_job.status;
end;
$$;

revoke all on function public.request_account_deletion() from public;
grant execute on function public.request_account_deletion() to authenticated;

create or replace function public.claim_account_delete_job(p_worker_id text default null)
returns table (
  job_id uuid,
  user_id uuid,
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
    where j.job_type = 'account_delete'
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

create or replace function public.finish_account_delete_job(
  p_job_id uuid,
  p_execution_token text,
  p_status text,
  p_error_code text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('completed', 'failed') then
    raise exception 'invalid_job_status' using errcode = 'P0001';
  end if;

  update public.jobs
  set status = p_status,
      last_error_code = p_error_code,
      lease_expires_at = null,
      finished_at = now(),
      updated_at = now()
  where id = p_job_id
    and job_type = 'account_delete'
    and status = 'processing'
    and execution_token = p_execution_token
    and lease_expires_at > now();

  if not found then
    raise exception 'stale_worker' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.claim_account_delete_job(text) from public;
revoke all on function public.finish_account_delete_job(uuid, text, text, text) from public;
grant execute on function public.claim_account_delete_job(text) to service_role;
grant execute on function public.finish_account_delete_job(uuid, text, text, text) to service_role;

