-- Keep Journey derivatives aligned with the sources and consent that created them.

alter table public.journey_questions
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.invalidate_journey_derivatives(
  p_user_id uuid,
  p_source_type text default null,
  p_source_id uuid default null,
  p_reason text default 'source_changed'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    return;
  end if;

  update public.journey_reports as jr
  set status = 'invalidated',
      output = null,
      updated_at = now()
  where jr.user_id = p_user_id
    and jr.status <> 'invalidated'
    and (
      p_source_type is null
      or exists (
        select 1
        from public.journey_report_sources as src
        where src.report_id = jr.id
          and src.source_type = p_source_type
          and (p_source_id is null or src.source_id = p_source_id)
      )
    );

  update public.journey_questions as jq
  set status = 'invalidated',
      answer = null,
      completed_at = null,
      updated_at = now()
  where jq.user_id = p_user_id
    and jq.status <> 'invalidated'
    and (
      p_source_type is null
      or exists (
        select 1
        from public.journey_question_sources as src
        where src.question_id = jq.id
          and src.source_type = p_source_type
          and (p_source_id is null or src.source_id = p_source_id)
      )
    );

  -- Pending/processing jobs are intentionally left for the worker to close
  -- through the fenced finish RPC. That preserves the execution lease and
  -- prevents a stale worker from publishing a derivative after invalidation.
end;
$$;

create or replace function public.invalidate_journey_on_source_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'diary_entries' then
    perform public.invalidate_journey_derivatives(
      case when tg_op = 'DELETE' then old.user_id else new.user_id end,
      'diary', case when tg_op = 'DELETE' then old.id else new.id end, 'diary_changed'
    );
  elsif tg_table_name = 'reading_sessions' then
    perform public.invalidate_journey_derivatives(
      case when tg_op = 'DELETE' then old.user_id else new.user_id end,
      'reading', case when tg_op = 'DELETE' then old.id else new.id end, 'reading_changed'
    );
  elsif tg_table_name = 'first_listening' then
    perform public.invalidate_journey_derivatives(
      case when tg_op = 'DELETE' then old.user_id else new.user_id end,
      'first_listening', case when tg_op = 'DELETE' then old.user_id else new.user_id end, 'first_listening_changed'
    );
  elsif tg_table_name = 'consents' and coalesce(new.purpose, old.purpose) = 'journey_ai' then
    perform public.invalidate_journey_derivatives(
      case when tg_op = 'DELETE' then old.user_id else new.user_id end, null, null, 'consent_changed'
    );
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists diary_entries_invalidate_journey on public.diary_entries;
create trigger diary_entries_invalidate_journey
after update of type, title, body, occurred_at, source_reading_id, source_question_id, campaign_slug, version
  or delete on public.diary_entries
for each row execute function public.invalidate_journey_on_source_change();

drop trigger if exists reading_sessions_invalidate_journey on public.reading_sessions;
create trigger reading_sessions_invalidate_journey
after update of status, intention, is_saved, version, completed_at, campaign_slug
  or delete on public.reading_sessions
for each row execute function public.invalidate_journey_on_source_change();

drop trigger if exists first_listening_invalidate_journey on public.first_listening;
create trigger first_listening_invalidate_journey
after update on public.first_listening
for each row execute function public.invalidate_journey_on_source_change();

drop trigger if exists consent_invalidate_journey on public.consents;
create trigger consent_invalidate_journey
after insert or update on public.consents
for each row execute function public.invalidate_journey_on_source_change();

-- A first-listening revision must participate in report deduplication even
-- though it is attached by the source trigger after the report is inserted.
create or replace function public.journey_report_revision_with_first_listening(
  p_user_id uuid,
  p_revision_input text
)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select encode(extensions.digest(
    coalesce(p_revision_input, '') || coalesce((
      select jsonb_agg(jsonb_build_object(
        'type', 'first_listening',
        'id', fl.user_id,
        'version', fl.questionnaire_version,
        'updated_at', fl.updated_at
      ) order by fl.user_id)::text
      from public.first_listening fl
      where fl.user_id = p_user_id and fl.status = 'completed'
    ), '[]'),
    'sha256'
  ), 'hex');
$$;

-- Recreate the report admission function only to include the first-listening
-- revision in its dedupe key. Its source attachment remains trigger-based.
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
  v_campaign public.campaigns%rowtype;
  v_consent public.consents%rowtype;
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
  if v_user_id is null then raise exception 'unauthenticated' using errcode = 'P0001'; end if;
  if v_report_type not in ('weekly', 'deep') then raise exception 'invalid_report_type' using errcode = 'P0002'; end if;

  if v_campaign_slug is not null then
    select * into v_campaign from public.campaigns c where c.slug = v_campaign_slug;
    if not found then raise exception 'campaign_not_found' using errcode = 'P0003'; end if;
    if v_campaign.status <> 'active' or now() >= v_campaign.ends_at then raise exception 'campaign_not_active' using errcode = 'P0004'; end if;
    if now() < v_campaign.analysis_at then raise exception 'report_not_released' using errcode = 'P0005'; end if;
    if not exists (select 1 from public.campaign_participants cp where cp.user_id = v_user_id and cp.campaign_slug = v_campaign_slug and cp.status = 'active') then raise exception 'campaign_participant_required' using errcode = 'P0006'; end if;
    if coalesce((v_campaign.config->>'journey_free')::boolean, false) is false
       and not exists (select 1 from public.entitlements e where e.user_id = v_user_id and e.feature = 'journey_ai' and e.status in ('active', 'trialing') and (e.paid_through_at is null or e.paid_through_at > now())) then
      raise exception 'entitlement_required' using errcode = 'P0007';
    end if;
    v_window_days := greatest(1, least(30, coalesce((v_campaign.config->>'report_window_days')::integer, 30)));
  else
    if not exists (select 1 from public.entitlements e where e.user_id = v_user_id and e.feature = 'journey_ai' and e.status in ('active', 'trialing') and (e.paid_through_at is null or e.paid_through_at > now())) then raise exception 'entitlement_required' using errcode = 'P0007'; end if;
    v_window_days := case when v_report_type = 'weekly' then 7 else 30 end;
  end if;

  v_window_end := date_trunc('day', now()) + interval '1 day' - interval '1 microsecond';
  v_window_start := v_window_end - make_interval(days => v_window_days);

  select * into v_consent
  from public.consents c
  where c.user_id = v_user_id and c.purpose = 'journey_ai' and c.policy_version = 'journey-ai-v1'
    and c.granted_at is not null and c.revoked_at is null
  order by c.updated_at desc limit 1;
  if not found then raise exception 'consent_required' using errcode = 'P0008'; end if;

  with sources as (
    select d.type as source_type, d.id as source_id, d.version as source_version, d.occurred_at
    from public.diary_entries d
    where d.user_id = v_user_id and d.occurred_at >= v_window_start and d.occurred_at <= v_window_end
      and (v_campaign_slug is null or d.campaign_slug = v_campaign_slug)
      and ((d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false))
        or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true)))
    union all
    select 'reading', r.id, r.version, coalesce(r.completed_at, r.created_at)
    from public.reading_sessions r
    where r.user_id = v_user_id and r.status = 'completed' and r.is_saved = true
      and coalesce(r.completed_at, r.created_at) >= v_window_start and coalesce(r.completed_at, r.created_at) <= v_window_end
      and (v_campaign_slug is null or r.campaign_slug = v_campaign_slug)
      and coalesce((v_consent.scope->>'include_readings')::boolean, true)
  )
  select count(*)::integer,
    count(distinct (occurred_at at time zone 'America/Sao_Paulo')::date)::integer,
    coalesce(jsonb_agg(jsonb_build_object('type', source_type, 'id', source_id, 'version', source_version) order by occurred_at, source_id)::text, '[]')
  into v_source_count, v_distinct_days, v_revision_input
  from sources;

  v_source_revision := public.journey_report_revision_with_first_listening(v_user_id, v_revision_input);
  v_status := case when v_source_count >= v_minimum_sources and v_distinct_days >= 2 then 'pending' else 'insufficient_data' end;

  insert into public.journey_reports (user_id, report_type, status, window_start, window_end, scope_version, source_revision, campaign_slug)
  values (v_user_id, v_report_type, v_status, v_window_start, v_window_end, 'journey-scope-v1', v_source_revision, v_campaign_slug)
  on conflict (user_id, report_type, window_start, window_end, scope_version, source_revision) do nothing;

  select r.id, r.status into v_report_id, v_status
  from public.journey_reports r
  where r.user_id = v_user_id and r.report_type = v_report_type and r.window_start = v_window_start and r.window_end = v_window_end
    and r.scope_version = 'journey-scope-v1' and r.source_revision = v_source_revision;

  insert into public.journey_report_sources (report_id, source_type, source_id, source_version)
  with sources as (
    select d.type as source_type, d.id as source_id, d.version as source_version, d.occurred_at
    from public.diary_entries d
    where d.user_id = v_user_id and d.occurred_at >= v_window_start and d.occurred_at <= v_window_end
      and (v_campaign_slug is null or d.campaign_slug = v_campaign_slug)
      and ((d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false)) or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true)))
    union all
    select 'reading', r.id, r.version, coalesce(r.completed_at, r.created_at)
    from public.reading_sessions r
    where r.user_id = v_user_id and r.status = 'completed' and r.is_saved = true
      and coalesce(r.completed_at, r.created_at) >= v_window_start and coalesce(r.completed_at, r.created_at) <= v_window_end
      and (v_campaign_slug is null or r.campaign_slug = v_campaign_slug)
      and coalesce((v_consent.scope->>'include_readings')::boolean, true)
  )
  select v_report_id, source_type, source_id, source_version from sources on conflict do nothing;

  if v_status = 'pending' then
    insert into public.jobs (job_type, subject_id, status, dedupe_key, snapshot)
    values ('journey_report', v_report_id, 'pending', 'journey-report:' || v_report_id::text, jsonb_build_object('report_id', v_report_id, 'campaign_slug', v_campaign_slug, 'scope_version', 'journey-scope-v1'))
    on conflict (dedupe_key) do nothing;
  end if;

  return query select v_report_id, v_status, v_source_count, v_distinct_days, v_window_start, v_window_end;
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
  v_effective_status text := p_status;
begin
  if p_status not in ('completed', 'needs_context', 'failed', 'invalidated') then
    raise exception 'invalid_job_status' using errcode = 'P0001';
  end if;

  select subject_id into v_question_id
  from public.jobs
  where id = p_job_id and job_type = 'journey_question' and status = 'processing'
    and execution_token = p_execution_token and lease_expires_at > now()
  for update;
  if v_question_id is null then raise exception 'stale_worker' using errcode = 'P0002'; end if;

  update public.journey_questions
  set status = p_status,
      answer = case when p_status = 'completed' then p_answer else null end,
      completed_at = case when p_status in ('completed', 'needs_context') then now() else null end,
      updated_at = now()
  where id = v_question_id and status in ('pending', 'processing')
  returning status into v_effective_status;

  if not found then
    select status into v_effective_status from public.journey_questions where id = v_question_id;
    if v_effective_status <> 'invalidated' then
      raise exception 'question_not_writable' using errcode = 'P0003';
    end if;
  end if;

  update public.journey_quota_reservations
  set status = case when v_effective_status = 'completed' then 'consumed' else 'released' end,
      lease_expires_at = now()
  where question_id = v_question_id and status = 'reserved';

  update public.jobs
  set status = case
      when v_effective_status = 'failed' then 'failed'
      when v_effective_status = 'invalidated' then 'canceled'
      else 'completed'
    end,
    last_error_code = case when v_effective_status = 'invalidated' then coalesce(p_error_code, 'source_invalidated') else p_error_code end,
    lease_expires_at = null,
    finished_at = now(),
    updated_at = now()
  where id = p_job_id and execution_token = p_execution_token;
end;
$$;

create or replace function public.finish_journey_report_job(
  p_job_id uuid,
  p_execution_token text,
  p_status text,
  p_output jsonb default null,
  p_error_code text default null,
  p_model_version text default null,
  p_prompt_version text default null,
  p_input_versions jsonb default null,
  p_token_usage integer default null,
  p_latency_ms integer default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_report_id uuid;
  v_effective_status text := p_status;
begin
  if p_status not in ('completed', 'insufficient_data', 'failed', 'invalidated') then
    raise exception 'invalid_job_status' using errcode = 'P0011';
  end if;

  select subject_id into v_report_id
  from public.jobs
  where id = p_job_id and job_type = 'journey_report' and status = 'processing'
    and execution_token = p_execution_token and lease_expires_at > now()
  for update;
  if v_report_id is null then raise exception 'stale_worker' using errcode = 'P0012'; end if;

  update public.journey_reports
  set status = p_status,
      output = case when p_status = 'completed' then p_output else null end,
      model_version = case when p_status = 'completed' then p_model_version else null end,
      prompt_version = case when p_status = 'completed' then p_prompt_version else null end,
      input_versions = case when p_status = 'completed' then p_input_versions else null end,
      token_usage = case when p_status = 'completed' then p_token_usage else null end,
      latency_ms = case when p_status = 'completed' then p_latency_ms else null end,
      updated_at = now()
  where id = v_report_id and status in ('pending', 'processing')
  returning status into v_effective_status;

  if not found then
    select status into v_effective_status from public.journey_reports where id = v_report_id;
    if v_effective_status <> 'invalidated' then
      raise exception 'report_not_writable' using errcode = 'P0013';
    end if;
  end if;

  update public.jobs
  set status = case
      when v_effective_status = 'failed' then 'failed'
      when v_effective_status = 'invalidated' then 'canceled'
      else 'completed'
    end,
    last_error_code = case when v_effective_status = 'invalidated' then coalesce(p_error_code, 'source_invalidated') else p_error_code end,
    lease_expires_at = null,
    finished_at = now(),
    updated_at = now()
  where id = p_job_id and execution_token = p_execution_token;
end;
$$;

revoke all on function public.invalidate_journey_derivatives(uuid, text, uuid, text) from public;
revoke all on function public.invalidate_journey_on_source_change() from public;
revoke all on function public.journey_report_revision_with_first_listening(uuid, text) from public;
revoke all on function public.finish_journey_question_job(uuid, text, text, jsonb, text) from public;
revoke all on function public.finish_journey_report_job(uuid, text, text, jsonb, text, text, text, jsonb, integer, integer) from public;
grant execute on function public.finish_journey_question_job(uuid, text, text, jsonb, text) to service_role;
grant execute on function public.finish_journey_report_job(uuid, text, text, jsonb, text, text, text, jsonb, integer, integer) to service_role;
grant execute on function public.request_journey_report(text, text) to authenticated;

