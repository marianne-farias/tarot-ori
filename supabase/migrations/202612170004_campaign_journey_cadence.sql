-- Campaign Journey analyses are user paced: three campaign cards for the
-- first report, then one new campaign source and a 72-hour interval per rerun.
-- Late joiners (29-31 Dec, Sao Paulo time) may start with today's daily card.

alter table public.journey_reports
  drop constraint if exists journey_reports_report_type_check;

alter table public.journey_reports
  add constraint journey_reports_report_type_check
  check (report_type in ('weekly', 'deep', 'campaign'));

update public.campaigns
set config = config || '{"entry_closes_at":"2027-01-01T00:00:00-03:00"}'::jsonb,
    updated_at = now()
where slug = 'jornada-2027';

create or replace function public.join_campaign(
  p_campaign_slug text,
  p_intention text default null
)
returns table (
  campaign_slug text,
  status text,
  intention text,
  joined_at timestamptz,
  last_seen_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_campaign public.campaigns%rowtype;
  v_intention text := nullif(trim(coalesce(p_intention, '')), '');
  v_entry_closes_at timestamptz;
begin
  if v_user_id is null then raise exception 'unauthenticated' using errcode = 'P0001'; end if;
  select * into v_campaign from public.campaigns where slug = p_campaign_slug;
  if not found then raise exception 'campaign_not_found' using errcode = 'P0002'; end if;
  if v_campaign.status <> 'active' then raise exception 'campaign_not_active' using errcode = 'P0003'; end if;
  if now() < v_campaign.starts_at or now() >= v_campaign.ends_at then
    raise exception 'campaign_outside_window' using errcode = 'P0004';
  end if;
  v_entry_closes_at := nullif(v_campaign.config->>'entry_closes_at', '')::timestamptz;
  if v_entry_closes_at is not null and now() >= v_entry_closes_at
     and not exists (select 1 from public.campaign_participants cp
       where cp.user_id = v_user_id and cp.campaign_slug = p_campaign_slug and cp.status = 'active') then
    raise exception 'campaign_entry_closed' using errcode = 'P0005';
  end if;

  insert into public.campaign_participants (user_id, campaign_slug, intention)
  values (v_user_id, p_campaign_slug, v_intention)
  on conflict (user_id, campaign_slug) do update
    set status = 'active', intention = coalesce(excluded.intention, campaign_participants.intention), last_seen_at = now();

  return query select cp.campaign_slug, cp.status, cp.intention, cp.joined_at, cp.last_seen_at
    from public.campaign_participants cp
    where cp.user_id = v_user_id and cp.campaign_slug = p_campaign_slug;
end;
$$;

revoke all on function public.join_campaign(text, text) from public;
grant execute on function public.join_campaign(text, text) to authenticated;

drop function if exists public.request_journey_report(text, text);

create function public.request_journey_report(
  p_report_type text default 'deep',
  p_campaign_slug text default null
)
returns table (
  report_id uuid,
  status text,
  source_count integer,
  distinct_days integer,
  window_start timestamptz,
  window_end timestamptz,
  campaign_card_count integer,
  next_available_at timestamptz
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
  v_participant public.campaign_participants%rowtype;
  v_consent public.consents%rowtype;
  v_last_report public.journey_reports%rowtype;
  v_window_start timestamptz;
  v_window_end timestamptz;
  v_source_count integer := 0;
  v_distinct_days integer := 0;
  v_card_count integer := 0;
  v_revision_input text;
  v_source_revision text;
  v_report_id uuid;
  v_status text;
  v_next_available_at timestamptz;
  v_late_join boolean := false;
  v_has_today_card boolean := false;
  v_has_new_source boolean := false;
  v_minimum_sources integer := 3;
  v_scope_version text;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  if v_report_type not in ('weekly', 'deep', 'campaign') then
    raise exception 'invalid_report_type' using errcode = 'P0002';
  end if;
  if v_campaign_slug is not null and v_report_type in ('deep', 'campaign') then
    -- Keep older web clients working during a rolling deploy. Campaign slug
    -- always selects the campaign policy and report type.
    v_report_type := 'campaign';
  elsif (v_report_type = 'campaign') or (v_report_type = 'weekly' and v_campaign_slug is not null) then
    raise exception 'invalid_campaign_report_scope' using errcode = 'P0002';
  end if;
  v_scope_version := case when v_report_type = 'campaign' then 'journey-campaign-scope-v2' else 'journey-scope-v1' end;

  if v_report_type = 'campaign' then
    select * into v_campaign
    from public.campaigns c
    where c.slug = v_campaign_slug;
    if not found then raise exception 'campaign_not_found' using errcode = 'P0003'; end if;
    if v_campaign.status not in ('active', 'ended') or now() < v_campaign.starts_at or now() >= v_campaign.ends_at then
      raise exception 'campaign_not_active' using errcode = 'P0004';
    end if;

    select * into v_participant
    from public.campaign_participants cp
    where cp.user_id = v_user_id
      and cp.campaign_slug = v_campaign_slug
      and cp.status = 'active';
    if not found then raise exception 'campaign_participant_required' using errcode = 'P0006'; end if;

    perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || v_campaign_slug, 0));

    if (coalesce((v_campaign.config->>'journey_free')::boolean, false) is false
       or (coalesce((v_campaign.config->>'internal_preview')::boolean, false) is false
         and (now() at time zone 'America/Sao_Paulo')::date >= date '2027-01-01'))
       and not exists (
         select 1 from public.entitlements e
         where e.user_id = v_user_id and e.feature = 'journey_ai'
           and e.status in ('active', 'trialing')
           and (e.paid_through_at is null or e.paid_through_at > now())
       ) then
      raise exception 'entitlement_required' using errcode = 'P0007';
    end if;

    v_window_start := greatest(v_campaign.starts_at, v_participant.joined_at);
    v_window_end := now();
    v_late_join := (v_participant.joined_at at time zone 'America/Sao_Paulo')::date >= date '2026-12-29';

    select count(*)::integer
    into v_card_count
    from public.reading_sessions r
    join public.reading_positions rp on rp.reading_id = r.id
    where r.user_id = v_user_id
      and r.campaign_slug = v_campaign_slug
      and r.status = 'completed'
      and r.is_saved = true
      and coalesce(r.completed_at, r.created_at) >= v_window_start
      and coalesce(r.completed_at, r.created_at) <= now();

    select exists (
      select 1 from public.reading_sessions r
      where r.user_id = v_user_id
        and r.campaign_slug = v_campaign_slug
        and r.spread_id = 'daily'
        and r.status = 'completed'
        and r.is_saved = true
        and r.local_day = (now() at time zone 'America/Sao_Paulo')::date
    ) into v_has_today_card;
  else
    if not exists (
      select 1 from public.entitlements e
      where e.user_id = v_user_id and e.feature = 'journey_ai'
        and e.status in ('active', 'trialing')
        and (e.paid_through_at is null or e.paid_through_at > now())
    ) then raise exception 'entitlement_required' using errcode = 'P0007'; end if;
    v_window_end := now();
    v_window_start := v_window_end - make_interval(days => case when v_report_type = 'weekly' then 7 else 30 end);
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
  if not found then raise exception 'consent_required' using errcode = 'P0008'; end if;

  if v_campaign_slug is not null and coalesce((v_consent.scope->>'include_readings')::boolean, true) is false then
    v_card_count := 0;
    v_has_today_card := false;
  end if;

  with sources as (
    select d.type as source_type, d.id as source_id, d.version as source_version, d.occurred_at
    from public.diary_entries d
    where d.user_id = v_user_id
      and d.type <> 'journey_answer'
      and d.occurred_at >= v_window_start
      and d.occurred_at <= least(now(), v_window_end)
      and (v_campaign_slug is null or d.campaign_slug = v_campaign_slug)
      and ((d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false))
        or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true)))
    union all
    select 'reading', r.id, r.version, coalesce(r.completed_at, r.created_at)
    from public.reading_sessions r
    where r.user_id = v_user_id
      and r.status = 'completed'
      and r.is_saved = true
      and coalesce(r.completed_at, r.created_at) >= v_window_start
      and coalesce(r.completed_at, r.created_at) <= least(now(), v_window_end)
      and (v_campaign_slug is null or r.campaign_slug = v_campaign_slug)
      and coalesce((v_consent.scope->>'include_readings')::boolean, true)
  )
  select count(*)::integer,
    count(distinct (occurred_at at time zone 'America/Sao_Paulo')::date)::integer,
    coalesce(jsonb_agg(jsonb_build_object('type', source_type, 'id', source_id, 'version', source_version)
      order by occurred_at, source_id)::text, '[]')
  into v_source_count, v_distinct_days, v_revision_input
  from sources;

  if v_campaign_slug is not null then
    v_source_revision := encode(extensions.digest(v_revision_input, 'sha256'), 'hex');
  else
    v_source_revision := public.journey_report_revision_with_first_listening(v_user_id, v_revision_input);
  end if;

  if v_campaign_slug is not null then
    select * into v_last_report
    from public.journey_reports r
    where r.user_id = v_user_id and r.report_type = 'campaign' and r.campaign_slug = v_campaign_slug
    order by r.created_at desc
    limit 1;

    if found and v_last_report.status in ('pending', 'processing') then
      return query select v_last_report.id, v_last_report.status, v_source_count, v_distinct_days,
        v_last_report.window_start, v_last_report.window_end, v_card_count,
        v_last_report.created_at + interval '72 hours';
      return;
    end if;

    if found and v_last_report.status = 'completed' then
      v_next_available_at := v_last_report.created_at + interval '72 hours';
      if now() < v_next_available_at then
        return query select v_last_report.id, 'cooldown'::text, v_source_count, v_distinct_days,
          v_last_report.window_start, v_last_report.window_end, v_card_count, v_next_available_at;
        return;
      end if;

      with sources as (
        select d.id, d.created_at as new_at
        from public.diary_entries d
        where d.user_id = v_user_id and d.campaign_slug = v_campaign_slug
          and d.type <> 'journey_answer'
          and d.created_at > v_last_report.created_at
          and d.occurred_at >= v_window_start and d.occurred_at <= now()
          and ((d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false))
            or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true)))
        union all
        select r.id, r.updated_at
        from public.reading_sessions r
        where r.user_id = v_user_id and r.campaign_slug = v_campaign_slug
          and r.status = 'completed' and r.is_saved = true
          and r.updated_at > v_last_report.created_at
          and coalesce(r.completed_at, r.created_at) >= v_window_start
          and coalesce(r.completed_at, r.created_at) <= now()
          and coalesce((v_consent.scope->>'include_readings')::boolean, true)
      )
      select exists(select 1 from sources) into v_has_new_source;

      if not v_has_new_source then
        return query select v_last_report.id, 'no_new_data'::text, v_source_count, v_distinct_days,
          v_last_report.window_start, v_last_report.window_end, v_card_count, v_next_available_at;
        return;
      end if;
    end if;
  end if;

  if v_campaign_slug is not null then
    v_status := case
      when v_card_count >= 3 or (v_late_join and v_has_today_card) then 'pending'
      else 'insufficient_data'
    end;
  else
    v_status := case when v_source_count >= v_minimum_sources and v_distinct_days >= 2 then 'pending' else 'insufficient_data' end;
  end if;

  insert into public.journey_reports
    (user_id, report_type, status, window_start, window_end, scope_version, source_revision, campaign_slug)
  values
    (v_user_id, v_report_type, v_status, v_window_start, v_window_end, v_scope_version, v_source_revision, v_campaign_slug)
  returning id into v_report_id;

  insert into public.journey_report_sources (report_id, source_type, source_id, source_version)
  with sources as (
    select d.type as source_type, d.id as source_id, d.version as source_version
    from public.diary_entries d
    where d.user_id = v_user_id and d.occurred_at >= v_window_start
      and d.type <> 'journey_answer'
      and d.occurred_at <= least(now(), v_window_end)
      and (v_campaign_slug is null or d.campaign_slug = v_campaign_slug)
      and ((d.type = 'dream' and coalesce((v_consent.scope->>'include_dreams')::boolean, false))
        or (d.type <> 'dream' and coalesce((v_consent.scope->>'include_diary')::boolean, true)))
    union all
    select 'reading', r.id, r.version
    from public.reading_sessions r
    where r.user_id = v_user_id and r.status = 'completed' and r.is_saved = true
      and coalesce(r.completed_at, r.created_at) >= v_window_start
      and coalesce(r.completed_at, r.created_at) <= least(now(), v_window_end)
      and (v_campaign_slug is null or r.campaign_slug = v_campaign_slug)
      and coalesce((v_consent.scope->>'include_readings')::boolean, true)
  )
  select v_report_id, source_type, source_id, source_version from sources on conflict do nothing;

  if v_status = 'pending' then
    insert into public.jobs (job_type, subject_id, status, dedupe_key, snapshot)
    values ('journey_report', v_report_id, 'pending', 'journey-report:' || v_report_id::text,
      jsonb_build_object('report_id', v_report_id, 'campaign_slug', v_campaign_slug, 'scope_version', v_scope_version))
    on conflict (dedupe_key) do nothing;
  end if;

  return query select v_report_id, v_status, v_source_count, v_distinct_days, v_window_start,
    v_window_end, v_card_count, null::timestamptz;
end;
$$;

revoke all on function public.request_journey_report(text, text) from public;
grant execute on function public.request_journey_report(text, text) to authenticated;
