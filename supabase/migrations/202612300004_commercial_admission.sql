-- LOCAL DEVELOPMENT. Preserve the campaign policy and daily-draw implementation;
-- route commercial requests through the new server-owned ledger from January.
do $rename$
begin
  if to_regprocedure('public.request_journey_report_before_commerce(text,text)') is null then
    alter function public.request_journey_report(text,text) rename to request_journey_report_before_commerce;
  end if;
  if to_regprocedure('public.create_reading_session_before_commerce(text,text)') is null then
    alter function public.create_reading_session(text,text) rename to create_reading_session_before_commerce;
  end if;
end; $rename$;
revoke all on function public.request_journey_report_before_commerce(text,text),
  public.create_reading_session_before_commerce(text,text) from public,anon,authenticated;

create or replace function public.commercial_journey_sources(
  p_user_id uuid,p_start timestamptz,p_end timestamptz,p_scope jsonb
) returns table(source_type text,source_id uuid,source_version integer,occurred_at timestamptz)
language sql stable security definer set search_path=public as $$
  select d.type,d.id,d.version,d.occurred_at from public.diary_entries d
    where d.user_id=p_user_id and d.type<>'journey_answer' and d.occurred_at>=p_start and d.occurred_at<=p_end
      and ((d.type='dream' and coalesce((p_scope->>'include_dreams')::boolean,false))
        or (d.type<>'dream' and coalesce((p_scope->>'include_diary')::boolean,true)))
  union all
  select 'reading',r.id,r.version,coalesce(r.completed_at,r.created_at) from public.reading_sessions r
    where r.user_id=p_user_id and r.status='completed' and r.is_saved
      and coalesce(r.completed_at,r.created_at)>=p_start and coalesce(r.completed_at,r.created_at)<=p_end
      and coalesce((p_scope->>'include_readings')::boolean,true);
$$;

create or replace function public.request_commercial_journey(p_product_code text)
returns table(report_id uuid,status text,source_count integer,distinct_days integer,window_start timestamptz,
  window_end timestamptz,campaign_card_count integer,next_available_at timestamptz)
language plpgsql security definer set search_path=public as $$
declare
  v_user uuid:=auth.uid(); v_now timestamptz:=public.commercial_now();
  v_rule public.commercial_benefit_rules%rowtype; v_consent public.consents%rowtype;
  v_previous public.journey_reports%rowtype; v_start timestamptz; v_end timestamptz;
  v_count integer; v_days integer; v_revision_input text; v_id uuid; v_access jsonb;
begin
  if v_user is null then raise exception 'unauthenticated' using errcode='P0001'; end if;
  if v_now<timestamptz '2027-01-01 00:00:00-03' then raise exception 'commercial_not_started' using errcode='P0018'; end if;
  select r.* into v_rule from public.commercial_benefit_rules r where r.product_code=p_product_code and r.kind='journey';
  if not found then raise exception 'invalid_benefit_product' using errcode='P0018'; end if;
  perform pg_advisory_xact_lock(hashtextextended('commercial:'||v_user::text||':'||p_product_code,0));
  select c.* into v_consent from public.consents c where c.user_id=v_user and c.purpose='journey_ai'
    and c.policy_version='journey-ai-v1' and c.granted_at is not null and c.revoked_at is null;
  if not found then raise exception 'consent_required' using errcode='P0008'; end if;
  select w.starts_at,w.ends_at into v_start,v_end from public.commercial_calendar_window(v_rule.calendar_period,v_now) w;
  select count(*)::integer,count(distinct (s.occurred_at at time zone 'America/Sao_Paulo')::date)::integer,
    coalesce(jsonb_agg(jsonb_build_object('type',s.source_type,'id',s.source_id,'version',s.source_version)
      order by s.occurred_at,s.source_id)::text,'[]')
    into v_count,v_days,v_revision_input
    from public.commercial_journey_sources(v_user,v_start,v_now,v_consent.scope) s;
  select r.* into v_previous from public.journey_reports r where r.user_id=v_user
    and r.commercial_product_code=p_product_code and r.window_start=v_start
    and r.status in ('pending','processing','completed','failed') order by r.created_at desc limit 1;
  if found then
    -- Repeated requests reopen the same result/job, including failed attempts.
    -- A separate, owned retry RPC requeues a technical failure without redrawing.
    return query select v_previous.id,v_previous.status,v_count,v_days,v_previous.window_start,
      v_previous.window_end,0,v_end;
    return;
  end if;
  if v_count<3 or v_days<2 then
    -- No report, job or usage is created. A month need not contain daily records,
    -- but must meet the existing minimum evidence requirement.
    return query select null::uuid,'insufficient_data'::text,v_count,v_days,v_start,v_now,0,v_end;
    return;
  end if;
  v_access:=public.resolve_commercial_benefit(v_user,p_product_code,null);
  if (v_access->>'allowed')::boolean is distinct from true then
    raise exception 'benefit_not_available' using errcode='P0018'; end if;
  insert into public.journey_reports(user_id,report_type,status,window_start,window_end,scope_version,source_revision,commercial_product_code)
    values(v_user,case when p_product_code='journey:weekly' then 'weekly' else 'deep' end,'pending',v_start,v_now,
      'commercial-v1:'||p_product_code,public.journey_report_revision_with_first_listening(v_user,v_revision_input),p_product_code)
    returning id into v_id;
  perform public.reserve_commercial_benefit(v_user,p_product_code,'journey-report:'||v_id::text,'journey_report',v_id);
  insert into public.journey_report_sources(report_id,source_type,source_id,source_version)
    select v_id,s.source_type,s.source_id,s.source_version
      from public.commercial_journey_sources(v_user,v_start,v_now,v_consent.scope) s on conflict do nothing;
  insert into public.jobs(job_type,subject_id,status,dedupe_key,snapshot)
    values('journey_report',v_id,'pending','journey-report:'||v_id::text,
      jsonb_build_object('report_id',v_id,'commercial_product_code',p_product_code));
  return query select v_id,'pending'::text,v_count,v_days,v_start,v_now,0,v_end;
end; $$;

create or replace function public.request_journey_report(p_report_type text default 'deep',p_campaign_slug text default null)
returns table(report_id uuid,status text,source_count integer,distinct_days integer,window_start timestamptz,
  window_end timestamptz,campaign_card_count integer,next_available_at timestamptz)
language plpgsql security definer set search_path=public as $$
declare v_type text:=lower(trim(coalesce(p_report_type,'deep'))); v_product text;
begin
  if nullif(trim(p_campaign_slug),'') is not null or v_type='campaign'
    or public.commercial_now()<timestamptz '2027-01-01 00:00:00-03' then
    return query select * from public.request_journey_report_before_commerce(p_report_type,p_campaign_slug);
    return;
  end if;
  v_product:=case v_type when 'deep' then 'journey:monthly' when 'monthly' then 'journey:monthly'
    when 'three_days' then 'journey:three-days' when 'weekly' then 'journey:weekly'
    when 'quarterly' then 'journey:quarterly' when 'semiannual' then 'journey:semiannual' when 'annual' then 'journey:annual' end;
  if v_product is null then raise exception 'invalid_report_type' using errcode='P0002'; end if;
  return query select * from public.request_commercial_journey(v_product);
end; $$;

create or replace function public.retry_commercial_journey(p_report_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_report public.journey_reports%rowtype; v_user uuid:=auth.uid(); v_job uuid;
begin
  if v_user is null then raise exception 'unauthenticated' using errcode='P0001'; end if;
  select r.* into v_report from public.journey_reports r where r.id=p_report_id and r.user_id=v_user;
  if not found or v_report.commercial_product_code is null then raise exception 'report_not_found' using errcode='P0018'; end if;
  if not exists(select 1 from public.consents c where c.user_id=v_user and c.purpose='journey_ai'
    and c.policy_version='journey-ai-v1' and c.granted_at is not null and c.revoked_at is null) then
    raise exception 'consent_required' using errcode='P0008'; end if;
  perform pg_advisory_xact_lock(hashtextextended('commercial:'||v_user::text||':'||v_report.commercial_product_code,0));
  if v_report.status in ('pending','processing','completed') then
    return jsonb_build_object('reportId',v_report.id,'status',v_report.status,'reused',true); end if;
  if v_report.status<>'failed' or not exists(select 1 from public.commercial_benefit_usage u where u.user_id=v_user
    and u.subject_kind='journey_report' and u.subject_id=v_report.id and u.status='retryable') then
    raise exception 'report_not_retryable' using errcode='P0018'; end if;
  update public.jobs j set status='pending',last_error_code=null,attempt_count=0,finished_at=null,updated_at=now()
    where j.job_type='journey_report' and j.subject_id=v_report.id and j.status='failed' returning j.id into v_job;
  if v_job is null then raise exception 'report_not_retryable' using errcode='P0018'; end if;
  update public.journey_reports r set status='pending',updated_at=now() where r.id=v_report.id and r.status='failed';
  return jsonb_build_object('reportId',v_report.id,'status','pending','reused',true);
end; $$;

create or replace function public.create_reading_session(p_spread_id text,p_intention text default null)
returns table(session_id uuid,spread_id text,total integer,sequential boolean,status text,reveal_index integer)
language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid(); v_product text:='spread:'||p_spread_id; v_existing uuid; v_new record;
begin
  if v_user is null then raise exception 'unauthenticated' using errcode='P0001'; end if;
  if p_spread_id='daily' or public.commercial_now()<timestamptz '2027-01-01 00:00:00-03' then
    return query select * from public.create_reading_session_before_commerce(p_spread_id,p_intention);
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('commercial:'||v_user::text||':'||v_product,0));
  select r.id into v_existing from public.commercial_benefit_usage u join public.reading_sessions r on r.id=u.subject_id
    where u.user_id=v_user and u.product_code=v_product and u.subject_kind='reading'
      and u.status in ('reserved','retryable') order by u.created_at desc limit 1;
  if v_existing is not null then
    return query select r.id,r.spread_id,(r.draw_state->>'total')::integer,s.sequential,r.status,
      (select count(*)::integer from public.reading_positions rp where rp.reading_id=r.id and rp.revealed_at is not null)
      from public.reading_sessions r join public.spreads s on s.catalog_version_id=r.catalog_version_id and s.spread_id=r.spread_id
      where r.id=v_existing;
    return;
  end if;
  select * into v_new from public.create_reading_session_before_commerce(p_spread_id,p_intention);
  perform public.reserve_commercial_benefit(v_user,v_product,'reading:'||v_new.session_id::text,'reading',v_new.session_id);
  return query select v_new.session_id::uuid,v_new.spread_id::text,v_new.total::integer,v_new.sequential::boolean,
    v_new.status::text,v_new.reveal_index::integer;
end; $$;

revoke all on function public.commercial_journey_sources(uuid,timestamptz,timestamptz,jsonb),
  public.request_commercial_journey(text), public.request_journey_report(text,text),
  public.retry_commercial_journey(uuid), public.create_reading_session(text,text) from public,anon,authenticated;
grant execute on function public.request_journey_report(text,text),public.retry_commercial_journey(uuid),
  public.create_reading_session(text,text) to authenticated;
