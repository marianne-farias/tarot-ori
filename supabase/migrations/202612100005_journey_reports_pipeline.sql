-- Relatórios profundos da Jornada, incluindo a análise gratuita da campanha.

create or replace function public.request_journey_report(
  p_report_type text default 'deep',
  p_campaign_slug text default null
)
returns table (
  report_id uuid,
  status text,
  source_count integer,
  distinct_days integer,
  window_start timestamptz,
  window_end timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_report_type text := lower(trim(coalesce(p_report_type, 'deep')));
  v_campaign_slug text := nullif(trim(coalesce(p_campaign_slug, '')), '');
  v_campaign campaigns%rowtype;
  v_consent consents%rowtype;
  v_window_days integer;
  v_window_start timestamptz;
  v_window_end timestamptz := now();
  v_source_count integer := 0;
  v_distinct_days integer := 0;
  v_source_revision text;
  v_revision_input text;
  v_report_id uuid;
  v_status text;
  v_minimum_sources integer := 3;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;
  if v_report_type not in ('weekly', 'deep') then
    raise exception 'invalid_report_type' using errcode = 'P0002';
  end if;

  if v_campaign_slug is not null then
    select * into v_campaign
    from public.campaigns c
    where c.slug = v_campaign_slug;
    if not found then
      raise exception 'campaign_not_found' using errcode = 'P0003';
    end if;
    if v_campaign.status <> 'active' or now() >= v_campaign.ends_at then
      raise exception 'campaign_not_active' using errcode = 'P0004';
    end if;
    if now() < v_campaign.analysis_at then
      raise exception 'report_not_released' using errcode = 'P0005';
    end if;
    if not exists (
      select 1 from public.campaign_participants cp
      where cp.user_id = v_user_id
        and cp.campaign_slug = v_campaign_slug
        and cp.status = 'active'
    ) then
      raise exception 'campaign_participant_required' using errcode = 'P0006';
    end if;
    if coalesce((v_campaign.config->>'journey_free')::boolean, false) is false
       and not exists (
         select 1 from public.entitlements e
         where e.user_id = v_user_id
           and e.feature = 'journey_ai'
           and e.status in ('active', 'trialing')
           and (e.paid_through_at is null or e.paid_through_at > now())
       ) then
      raise exception 'entitlement_required' using errcode = 'P0007';
    end if;
    v_window_days := greatest(1, least(30, coalesce((v_campaign.config->>'report_window_days')::integer, 30)));
  else
    if not exists (
      select 1 from public.entitlements e
      where e.user_id = v_user_id
        and e.feature = 'journey_ai'
        and e.status in ('active', 'trialing')
        and (e.paid_through_at is null or e.paid_through_at > now())
    ) then
      raise exception 'entitlement_required' using errcode = 'P0007';
    end if;
    v_window_days := case when v_report_type = 'weekly' then 7 else 30 end;
  end if;

  v_window_end := date_trunc('day', now()) + interval '1 day' - interval '1 microsecond';
  v_window_start := v_window_end - make_interval(days => v_window_days);

  select * into v_consent
  from public.consents c
  where c.user_id = v_user_id
    and c.purpose = 'journey_ai'
    and c.policy_version = 'journey-ai-v1'
    and c.granted_at is not null
    and c.revoked_at is null
  order by c.updated_at desc
  limit 1;
  if not found then
    raise exception 'consent_required' using errcode = 'P0008';
  end if;

  with sources as (
    select d.type as source_type, d.id as source_id, d.version as source_version, d.occurred_at
    from public.diary_entries d
    where d.user_id = v_user_id
      and d.occurred_at >= v_window_start
      and d.occurred_at <= v_window_end
      and (v_campaign_slug is null or d.campaign_slug = v_campaign_slug)
      and (
        (d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false))
        or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true))
      )
    union all
    select 'reading', r.id, r.version, coalesce(r.completed_at, r.created_at)
    from public.reading_sessions r
    where r.user_id = v_user_id
      and r.status = 'completed'
      and r.is_saved = true
      and coalesce(r.completed_at, r.created_at) >= v_window_start
      and coalesce(r.completed_at, r.created_at) <= v_window_end
      and (v_campaign_slug is null or r.campaign_slug = v_campaign_slug)
      and coalesce((v_consent.scope->>'include_readings')::boolean, true)
  )
  select count(*)::integer,
         count(distinct (occurred_at at time zone 'America/Sao_Paulo')::date)::integer,
         coalesce(jsonb_agg(jsonb_build_object('type', source_type, 'id', source_id, 'version', source_version) order by occurred_at, source_id)::text, '[]')
  into v_source_count, v_distinct_days, v_revision_input
  from sources;

  v_source_revision := encode(digest(v_revision_input, 'sha256'), 'hex');
  v_status := case when v_source_count >= v_minimum_sources and v_distinct_days >= 2 then 'pending' else 'insufficient_data' end;

  insert into public.journey_reports
    (user_id, report_type, status, window_start, window_end, scope_version, source_revision, campaign_slug)
  values
    (v_user_id, v_report_type, v_status, v_window_start, v_window_end, 'journey-scope-v1', v_source_revision, v_campaign_slug)
  on conflict (user_id, report_type, window_start, window_end, scope_version, source_revision)
  do nothing;

  select r.id, r.status into v_report_id, v_status
  from public.journey_reports r
  where r.user_id = v_user_id
    and r.report_type = v_report_type
    and r.window_start = v_window_start
    and r.window_end = v_window_end
    and r.scope_version = 'journey-scope-v1'
    and r.source_revision = v_source_revision;

  insert into public.journey_report_sources (report_id, source_type, source_id, source_version)
  with sources as (
    select d.type as source_type, d.id as source_id, d.version as source_version, d.occurred_at
    from public.diary_entries d
    where d.user_id = v_user_id
      and d.occurred_at >= v_window_start and d.occurred_at <= v_window_end
      and (v_campaign_slug is null or d.campaign_slug = v_campaign_slug)
      and ((d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false))
        or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true)))
    union all
    select 'reading', r.id, r.version, coalesce(r.completed_at, r.created_at)
    from public.reading_sessions r
    where r.user_id = v_user_id and r.status = 'completed' and r.is_saved = true
      and coalesce(r.completed_at, r.created_at) >= v_window_start
      and coalesce(r.completed_at, r.created_at) <= v_window_end
      and (v_campaign_slug is null or r.campaign_slug = v_campaign_slug)
      and coalesce((v_consent.scope->>'include_readings')::boolean, true)
  )
  select v_report_id, source_type, source_id, source_version from sources
  on conflict do nothing;

  if v_status = 'pending' then
    insert into public.jobs (job_type, subject_id, status, dedupe_key, snapshot)
    values (
      'journey_report', v_report_id, 'pending', 'journey-report:' || v_report_id::text,
      jsonb_build_object('report_id', v_report_id, 'campaign_slug', v_campaign_slug, 'scope_version', 'journey-scope-v1')
    )
    on conflict (dedupe_key) do nothing;
  end if;

  return query select v_report_id, v_status, v_source_count, v_distinct_days, v_window_start, v_window_end;
end;
$$;

create or replace function public.claim_journey_report_job(p_worker_id text default null)
returns table (job_id uuid, report_id uuid, snapshot jsonb, execution_token text)
language plpgsql
security definer
set search_path = public
as $$
declare v_job_id uuid;
begin
  with candidate as (
    select j.id from public.jobs j
    where j.job_type = 'journey_report'
      and (j.status = 'pending' or (j.status = 'processing' and j.lease_expires_at < now()))
    order by j.created_at asc for update skip locked limit 1
  )
  update public.jobs j
  set status = 'processing', attempt_count = j.attempt_count + 1,
      lease_expires_at = now() + interval '15 minutes', execution_token = gen_random_uuid()::text, updated_at = now()
  from candidate where j.id = candidate.id returning j.id into v_job_id;
  if v_job_id is null then return; end if;
  return query select j.id, j.subject_id, j.snapshot, j.execution_token from public.jobs j where j.id = v_job_id;
end;
$$;

create or replace function public.finish_journey_report_job(
  p_job_id uuid, p_execution_token text, p_status text, p_output jsonb default null,
  p_error_code text default null, p_model_version text default null, p_prompt_version text default null,
  p_input_versions jsonb default null, p_token_usage integer default null, p_latency_ms integer default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_report_id uuid;
begin
  if p_status not in ('completed', 'insufficient_data', 'failed') then raise exception 'invalid_job_status' using errcode = 'P0011'; end if;
  select subject_id into v_report_id from public.jobs
  where id = p_job_id and job_type = 'journey_report' and status = 'processing'
    and execution_token = p_execution_token and lease_expires_at > now() for update;
  if v_report_id is null then raise exception 'stale_worker' using errcode = 'P0012'; end if;
  update public.journey_reports
  set status = p_status, output = case when p_status = 'completed' then p_output else null end,
      model_version = p_model_version, prompt_version = p_prompt_version,
      input_versions = p_input_versions, token_usage = p_token_usage, latency_ms = p_latency_ms, updated_at = now()
  where id = v_report_id and status in ('pending', 'processing');
  update public.jobs set status = case when p_status = 'failed' then 'failed' else 'completed' end, last_error_code = p_error_code,
      lease_expires_at = null, finished_at = now(), updated_at = now()
  where id = p_job_id and execution_token = p_execution_token;
end;
$$;

revoke all on function public.request_journey_report(text, text) from public;
grant execute on function public.request_journey_report(text, text) to authenticated;
revoke all on function public.claim_journey_report_job(text) from public;
grant execute on function public.claim_journey_report_job(text) to service_role;
revoke all on function public.finish_journey_report_job(uuid, text, text, jsonb, text, text, text, jsonb, integer, integer) from public;
grant execute on function public.finish_journey_report_job(uuid, text, text, jsonb, text, text, text, jsonb, integer, integer) to service_role;
