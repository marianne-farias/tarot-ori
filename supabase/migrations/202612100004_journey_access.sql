-- Jornada: acesso gratuito e contextualizado para campanhas.
-- A campanha pode ser desligada sem apagar perguntas, respostas ou fontes já salvas.

update public.campaigns
set config = coalesce(config, '{}'::jsonb) || jsonb_build_object('journey_free', true),
    updated_at = now()
where slug = 'jornada-2027';

drop function if exists public.admit_journey_question(text, uuid[], text);

create or replace function public.admit_journey_question(
  p_prompt text,
  p_source_ids uuid[] default '{}'::uuid[],
  p_idempotency_key text default null,
  p_campaign_slug text default null
)
returns table (
  question_id uuid,
  status text,
  quota_status text,
  local_day date,
  resets_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_local_day date := (now() at time zone 'America/Sao_Paulo')::date;
  v_resets_at timestamptz := ((v_local_day + 1)::timestamp at time zone 'America/Sao_Paulo');
  v_prompt text := trim(coalesce(p_prompt, ''));
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_campaign_slug text := nullif(trim(coalesce(p_campaign_slug, '')), '');
  v_source_ids uuid[] := coalesce(p_source_ids, '{}'::uuid[]);
  v_requested_count integer;
  v_eligible_count integer;
  v_question_id uuid;
  v_hash text;
  v_existing idempotency_keys%rowtype;
  v_consent consents%rowtype;
  v_reservation journey_quota_reservations%rowtype;
  v_response jsonb;
  v_campaign campaigns%rowtype;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;
  if char_length(v_prompt) < 3 or char_length(v_prompt) > 1000 then
    raise exception 'invalid_input' using errcode = 'P0002';
  end if;
  if char_length(v_key) < 8 or char_length(v_key) > 200 then
    raise exception 'invalid_input' using errcode = 'P0002';
  end if;
  if coalesce(array_length(v_source_ids, 1), 0) > 4 then
    raise exception 'invalid_input' using errcode = 'P0002';
  end if;

  if v_campaign_slug is not null then
    select * into v_campaign
    from public.campaigns c
    where c.slug = v_campaign_slug;

    if not found then
      raise exception 'campaign_not_found' using errcode = 'P0007';
    end if;
    if v_campaign.status <> 'active'
       or now() < v_campaign.starts_at
       or now() >= v_campaign.ends_at then
      raise exception 'campaign_not_active' using errcode = 'P0008';
    end if;
    if not exists (
      select 1
      from public.campaign_participants cp
      where cp.user_id = v_user_id
        and cp.campaign_slug = v_campaign_slug
        and cp.status = 'active'
    ) then
      raise exception 'campaign_participant_required' using errcode = 'P0009';
    end if;
    if coalesce((v_campaign.config->>'journey_free')::boolean, false) is false
       and not exists (
         select 1
         from public.entitlements e
         where e.user_id = v_user_id
           and e.feature = 'journey_ai'
           and e.status in ('active', 'trialing')
           and (e.paid_through_at is null or e.paid_through_at > now())
       ) then
      raise exception 'entitlement_required' using errcode = 'P0010';
    end if;
  elsif not exists (
    select 1
    from public.entitlements e
    where e.user_id = v_user_id
      and e.feature = 'journey_ai'
      and e.status in ('active', 'trialing')
      and (e.paid_through_at is null or e.paid_through_at > now())
  ) then
    raise exception 'entitlement_required' using errcode = 'P0010';
  end if;

  v_hash := encode(digest(jsonb_build_object(
    'prompt', v_prompt,
    'source_ids', v_source_ids,
    'campaign_slug', v_campaign_slug
  )::text, 'sha256'), 'hex');

  select * into v_existing
  from public.idempotency_keys ik
  where ik.user_id = v_user_id and ik.route = 'journey.questions' and ik.key = v_key
  for update;

  if found then
    if v_existing.request_hash <> v_hash then
      raise exception 'idempotency_conflict' using errcode = 'P0003';
    end if;
    if v_existing.response_body is not null then
      return query select
        (v_existing.response_body->>'question_id')::uuid,
        v_existing.response_body->>'status',
        v_existing.response_body->>'quota_status',
        (v_existing.response_body->>'local_day')::date,
        (v_existing.response_body->>'resets_at')::timestamptz;
      return;
    end if;
  end if;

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
    raise exception 'consent_required' using errcode = 'P0004';
  end if;

  select count(distinct source_id)::integer into v_requested_count
  from unnest(v_source_ids) as source_id;

  select count(*)::integer into v_eligible_count
  from (
    select d.id
    from public.diary_entries d
    where d.user_id = v_user_id
      and d.id = any(v_source_ids)
      and (v_campaign_slug is null or d.campaign_slug = v_campaign_slug)
      and (
        (d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false))
        or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true))
      )
    union
    select r.id
    from public.reading_sessions r
    where r.user_id = v_user_id
      and r.id = any(v_source_ids)
      and r.status = 'completed'
      and r.is_saved = true
      and (v_campaign_slug is null or r.campaign_slug = v_campaign_slug)
      and coalesce((v_consent.scope->>'include_readings')::boolean, true)
  ) eligible;

  if v_requested_count > 0 and v_eligible_count <> v_requested_count then
    raise exception 'source_not_allowed' using errcode = 'P0005';
  end if;

  if v_requested_count = 0 then
    insert into public.journey_questions
      (user_id, status, prompt, consent_version, local_day, idempotency_key, campaign_slug)
    values
      (v_user_id, 'needs_context', v_prompt, 'journey-ai-v1', v_local_day, v_key, v_campaign_slug)
    returning id into v_question_id;

    v_response := jsonb_build_object(
      'question_id', v_question_id,
      'status', 'needs_context',
      'quota_status', 'not_reserved',
      'local_day', v_local_day,
      'resets_at', v_resets_at
    );
    insert into public.idempotency_keys (user_id, route, key, request_hash, response_status, response_body)
    values (v_user_id, 'journey.questions', v_key, v_hash, 422, v_response);
    return query select v_question_id, 'needs_context', 'not_reserved', v_local_day, v_resets_at;
    return;
  end if;

  select * into v_reservation
  from public.journey_quota_reservations r
  where r.user_id = v_user_id and r.local_day = v_local_day
  for update;

  if found and v_reservation.status in ('reserved', 'consumed') then
    raise exception 'quota_reserved' using errcode = 'P0006';
  end if;

  insert into public.journey_questions
    (user_id, status, prompt, consent_version, local_day, idempotency_key, campaign_slug)
  values
    (v_user_id, 'pending', v_prompt, 'journey-ai-v1', v_local_day, v_key, v_campaign_slug)
  returning id into v_question_id;

  insert into public.journey_question_sources (question_id, source_type, source_id, source_version)
  select v_question_id, eligible.source_type, eligible.source_id, eligible.source_version
  from (
    select d.type as source_type, d.id as source_id, d.version as source_version
    from public.diary_entries d
    where d.user_id = v_user_id and d.id = any(v_source_ids)
      and (v_campaign_slug is null or d.campaign_slug = v_campaign_slug)
      and ((d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false))
        or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true)))
    union all
    select 'reading', r.id, r.version
    from public.reading_sessions r
    where r.user_id = v_user_id and r.id = any(v_source_ids)
      and r.status = 'completed' and r.is_saved = true
      and (v_campaign_slug is null or r.campaign_slug = v_campaign_slug)
      and coalesce((v_consent.scope->>'include_readings')::boolean, true)
  ) eligible;

  if found and v_reservation.status = 'released' then
    update public.journey_quota_reservations
    set question_id = v_question_id,
        status = 'reserved',
        lease_expires_at = now() + interval '15 minutes',
        execution_token = gen_random_uuid()::text
    where user_id = v_user_id and local_day = v_local_day;
  else
    insert into public.journey_quota_reservations
      (user_id, local_day, question_id, status, lease_expires_at, execution_token)
    values
      (v_user_id, v_local_day, v_question_id, 'reserved', now() + interval '15 minutes', gen_random_uuid()::text);
  end if;

  insert into public.jobs (job_type, subject_id, status, dedupe_key, snapshot)
  values (
    'journey_question',
    v_question_id,
    'pending',
    'journey-question:' || v_question_id::text,
    jsonb_build_object(
      'question_id', v_question_id,
      'campaign_slug', v_campaign_slug,
      'scope_version', 'journey-scope-v1',
      'consent_version', 'journey-ai-v1'
    )
  );

  v_response := jsonb_build_object(
    'question_id', v_question_id,
    'status', 'pending',
    'quota_status', 'reserved',
    'local_day', v_local_day,
    'resets_at', v_resets_at
  );
  insert into public.idempotency_keys (user_id, route, key, request_hash, response_status, response_body)
  values (v_user_id, 'journey.questions', v_key, v_hash, 202, v_response);

  return query select v_question_id, 'pending', 'reserved', v_local_day, v_resets_at;
end;
$$;

revoke all on function public.admit_journey_question(text, uuid[], text, text) from public;
grant execute on function public.admit_journey_question(text, uuid[], text, text) to authenticated;
