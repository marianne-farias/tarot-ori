-- LOCAL DEVELOPMENT: permission rules and transactional usage, not payment grants.
-- No paid grant is inferred from old orders, prices, sandbox events or callbacks.
create table if not exists public.commercial_benefit_rules (
  product_code text primary key,
  feature text not null,
  kind text not null check (kind in ('spread', 'journey')),
  calendar_period text not null check (calendar_period in ('day','three_days','week','month','quarter','half_year','year')),
  included_limit integer not null check (included_limit > 0),
  free_limit integer not null check (free_limit >= 0),
  included_plans jsonb not null check (jsonb_typeof(included_plans) = 'array')
);

-- Same approved definitions as backend/src/billing-benefits.js; verified by tests.
insert into public.commercial_benefit_rules values
 ('spread:daily','daily','spread','day',1,1,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('spread:quick-listening','special_spreads','spread','month',2,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('spread:past-present-path','special_spreads','spread','month',2,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('spread:ori-mirror','special_spreads','spread','month',2,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('spread:ori-cross','special_spreads','spread','month',2,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('spread:four-elements','special_spreads','spread','month',2,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('spread:ori-journey','special_spreads','spread','month',2,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('spread:conversation-with-ori','special_spreads','spread','month',2,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('journey:three-days','journey_three_days','journey','three_days',1,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('journey:weekly','journey_weekly','journey','week',1,0,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('journey:monthly','journey_monthly','journey','month',1,1,'["ori_plus_monthly","ori_plus_semiannual","ori_plus_annual"]'),
 ('journey:quarterly','journey_quarterly','journey','quarter',1,0,'["ori_plus_semiannual","ori_plus_annual"]'),
 ('journey:semiannual','journey_semiannual','journey','half_year',1,0,'["ori_plus_semiannual","ori_plus_annual"]'),
 ('journey:annual','journey_annual','journey','year',1,0,'["ori_plus_annual"]')
on conflict (product_code) do update set feature=excluded.feature, kind=excluded.kind,
  calendar_period=excluded.calendar_period, included_limit=excluded.included_limit,
  free_limit=excluded.free_limit, included_plans=excluded.included_plans;

create table if not exists public.commercial_benefit_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  product_code text not null references public.commercial_benefit_rules(product_code),
  source text not null check (source in ('promotion','subscription','one_time_purchase')),
  provider text not null check (provider in ('asaas','manual')),
  billing_environment text check (billing_environment in ('sandbox','production')),
  source_reference text not null check (length(source_reference) between 1 and 200),
  plan_code text,
  quantity integer check (quantity > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check ((provider='asaas' and billing_environment is not null) or (provider='manual' and billing_environment is null)),
  check ((source='subscription' and plan_code is not null and plan_code in ('ori_plus_monthly','ori_plus_semiannual','ori_plus_annual') and quantity is null)
    or (source<>'subscription' and plan_code is null and quantity is not null)),
  unique nulls not distinct (user_id, product_code, provider, billing_environment, source_reference)
);
create index if not exists commercial_grants_lookup on public.commercial_benefit_grants(user_id,product_code,ends_at) where revoked_at is null;

create table if not exists public.commercial_benefit_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  product_code text not null references public.commercial_benefit_rules(product_code),
  grant_id uuid references public.commercial_benefit_grants(id),
  access_source text not null check (access_source in ('free','promotion','subscription','one_time_purchase')),
  bucket text not null,
  window_start timestamptz not null,
  window_end timestamptz not null,
  subject_kind text not null check (subject_kind in ('reading','journey_report')),
  subject_id uuid not null,
  request_key text not null check (length(request_key) between 1 and 200),
  status text not null check (status in ('reserved','retryable','consumed','released')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (window_end > window_start),
  unique (user_id,product_code,request_key),
  unique (user_id,subject_kind,subject_id)
);
create index if not exists commercial_usage_capacity on public.commercial_benefit_usage(user_id,product_code,bucket,window_start)
  where status in ('reserved','retryable','consumed');

alter table public.commercial_benefit_rules enable row level security;
alter table public.commercial_benefit_grants enable row level security;
alter table public.commercial_benefit_usage enable row level security;
revoke all on public.commercial_benefit_rules, public.commercial_benefit_grants, public.commercial_benefit_usage from public, anon, authenticated;
grant select,insert,update,delete on public.commercial_benefit_rules, public.commercial_benefit_grants, public.commercial_benefit_usage to service_role;

-- Small clock boundary permits deterministic tests in the no-network test DB.
-- Clients cannot set the clock, pass an effective date, create a grant or reserve.
create or replace function public.commercial_now() returns timestamptz
language sql stable set search_path=public as $$ select now(); $$;

create or replace function public.commercial_calendar_window(p_period text,p_at timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql immutable set search_path=public as $$
declare v_local timestamp := p_at at time zone 'America/Sao_Paulo'; v_start timestamp; v_span interval;
begin
  if p_at is null or not isfinite(p_at) then raise exception 'invalid_benefit_date'; end if;
  case p_period
    when 'day' then v_start:=date_trunc('day',v_local); v_span:=interval '1 day';
    when 'three_days' then v_start:=date '2027-01-01'+(floor((v_local::date-date '2027-01-01')::numeric/3)::integer*3); v_span:=interval '3 days';
    when 'week' then v_start:=date_trunc('week',v_local); v_span:=interval '1 week';
    when 'month' then v_start:=date_trunc('month',v_local); v_span:=interval '1 month';
    when 'quarter' then v_start:=date_trunc('quarter',v_local); v_span:=interval '3 months';
    when 'half_year' then v_start:=date_trunc('year',v_local)+make_interval(months=>case when extract(month from v_local)>6 then 6 else 0 end); v_span:=interval '6 months';
    when 'year' then v_start:=date_trunc('year',v_local); v_span:=interval '1 year';
    else raise exception 'invalid_benefit_period';
  end case;
  return query select v_start at time zone 'America/Sao_Paulo',(v_start+v_span) at time zone 'America/Sao_Paulo';
end; $$;

-- Internal resolver. Grant records must be provisioned by trusted payment/admin
-- code; a paid price, a client-supplied plan or an active legacy entitlement is
-- never enough to produce a new financial grant.
create or replace function public.resolve_commercial_benefit(p_user_id uuid,p_product_code text,p_subject_id uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_rule public.commercial_benefit_rules%rowtype; v_grant public.commercial_benefit_grants%rowtype;
  v_usage public.commercial_benefit_usage%rowtype; v_now timestamptz:=public.commercial_now();
  v_start timestamptz; v_end timestamptz; v_used integer; v_limit integer; v_bucket text; v_existing uuid;
begin
  if p_user_id is null then raise exception 'unauthenticated' using errcode='P0001'; end if;
  select r.* into v_rule from public.commercial_benefit_rules r where r.product_code=p_product_code;
  if not found then raise exception 'invalid_benefit_product' using errcode='P0018'; end if;
  if p_subject_id is not null then
    if not ((v_rule.kind='spread' and exists(select 1 from public.reading_sessions r where r.id=p_subject_id
        and r.user_id=p_user_id and 'spread:'||r.spread_id=p_product_code))
      or (v_rule.kind='journey' and exists(select 1 from public.journey_reports r where r.id=p_subject_id
        and r.user_id=p_user_id and r.commercial_product_code=p_product_code))) then
      return jsonb_build_object('allowed',false,'source',null,'feature',v_rule.feature,'remaining',0,
        'requiresPayment',false,'reason','subject_not_found');
    end if;
    if v_rule.kind='spread' then
      select r.id into v_existing from public.reading_sessions r where r.id=p_subject_id and r.user_id=p_user_id
        and 'spread:'||r.spread_id=p_product_code and r.status='completed';
    else
      select r.id into v_existing from public.journey_reports r where r.id=p_subject_id and r.user_id=p_user_id
        and r.commercial_product_code=p_product_code and r.status='completed' and r.output is not null;
    end if;
    if v_existing is not null then
      return jsonb_build_object('allowed',true,'source','existing_content','feature',v_rule.feature,'remaining',null,
        'requiresPayment',false,'reason','saved_result','subjectId',v_existing);
    end if;
    select u.* into v_usage from public.commercial_benefit_usage u where u.user_id=p_user_id
      and u.product_code=p_product_code and u.subject_id=p_subject_id and u.status in ('reserved','retryable');
    if found then
      return jsonb_build_object('allowed',true,'source',v_usage.access_source,'feature',v_rule.feature,'remaining',null,
        'requiresPayment',false,'reason','resume_existing','subjectId',v_usage.subject_id,'usageId',v_usage.id);
    end if;
  end if;
  if v_now < timestamptz '2027-01-01 00:00:00-03' then
    return jsonb_build_object('allowed',false,'source',null,'feature',v_rule.feature,'remaining',0,'requiresPayment',false,'reason','commercial_not_started');
  end if;
  select w.starts_at,w.ends_at into v_start,v_end from public.commercial_calendar_window(v_rule.calendar_period,v_now) w;
  if p_product_code='spread:daily' then
    select r.id into v_existing from public.reading_sessions r where r.user_id=p_user_id and r.spread_id='daily'
      and r.local_day=(v_now at time zone 'America/Sao_Paulo')::date limit 1;
    if v_existing is not null then
      return jsonb_build_object('allowed',true,'source','existing_content','feature',v_rule.feature,'remaining',0,
        'requiresPayment',false,'reason','daily_already_drawn','subjectId',v_existing);
    end if;
  end if;
  select count(*)::integer into v_used from public.commercial_benefit_usage u where u.user_id=p_user_id
    and u.product_code=p_product_code and u.bucket='included' and u.window_start=v_start and u.status<>'released';
  if v_used<v_rule.free_limit then
    return jsonb_build_object('allowed',true,'source','free','feature',v_rule.feature,'remaining',v_rule.free_limit-v_used,
      'requiresPayment',false,'reason','free_allowance','bucket','included','windowStart',v_start,'windowEnd',v_end);
  end if;
  -- Permanent, explicitly manual Ori+ grants predate commerce and remain valid.
  if exists(select 1 from public.entitlements e where e.user_id=p_user_id and e.feature='journey_ai'
      and nullif(trim(e.source),'') is not null and e.source<>'asaas'
      and e.status in ('active','trialing') and e.paid_through_at is null) then
    return jsonb_build_object('allowed',true,'source','promotion','feature',v_rule.feature,'remaining',null,
      'requiresPayment',false,'reason','manual_lifetime','bucket','manual_lifetime','windowStart',v_start,'windowEnd',v_end);
  end if;
  for v_grant in select g.* from public.commercial_benefit_grants g where g.user_id=p_user_id and g.product_code=p_product_code
      and g.revoked_at is null and g.starts_at<=v_now and g.ends_at>v_now
      and (g.provider='manual' or g.billing_environment='production')
      and (g.source<>'subscription' or v_rule.included_plans ? g.plan_code)
    order by case g.source when 'promotion' then 1 when 'subscription' then 2 else 3 end,g.ends_at,g.id
  loop
    if v_grant.source='subscription' then
      -- All subscriptions/renewals/plans share this calendar bucket. Switching
      -- plans or receiving a duplicate grant cannot refill an already used month.
      v_bucket:='included'; v_limit:=v_rule.included_limit;
    else
      v_bucket:='grant:'||v_grant.id::text; v_limit:=v_grant.quantity;
    end if;
    select count(*)::integer into v_used from public.commercial_benefit_usage u
      where u.user_id=p_user_id and u.product_code=p_product_code and u.bucket=v_bucket and u.status<>'released'
        and (v_grant.source<>'subscription' or u.window_start=v_start);
    if v_used<v_limit then
      return jsonb_build_object('allowed',true,'source',v_grant.source,'feature',v_rule.feature,'remaining',v_limit-v_used,
        'requiresPayment',false,'reason','available_grant','grantId',v_grant.id,'bucket',v_bucket,
        'windowStart',case when v_grant.source='subscription' then v_start else v_grant.starts_at end,
        'windowEnd',case when v_grant.source='subscription' then v_end else v_grant.ends_at end);
    end if;
  end loop;
  return jsonb_build_object('allowed',false,'source',null,'feature',v_rule.feature,'remaining',0,
    'requiresPayment',true,'reason','benefit_not_available','nextAvailableAt',v_end);
end; $$;

alter table public.journey_reports add column if not exists commercial_product_code text
  references public.commercial_benefit_rules(product_code);

create or replace function public.get_commercial_benefit(p_product_code text,p_subject_id uuid default null)
returns jsonb language sql security definer set search_path=public as $$
  select public.resolve_commercial_benefit(auth.uid(),p_product_code,p_subject_id)
    -'grantId'-'bucket';
$$;

create or replace function public.reserve_commercial_benefit(
  p_user_id uuid,p_product_code text,p_request_key text,p_subject_kind text,p_subject_id uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_access jsonb; v_usage public.commercial_benefit_usage%rowtype; v_owned boolean;
begin
  if p_user_id is null or nullif(trim(p_request_key),'') is null or length(p_request_key)>200 then
    raise exception 'invalid_benefit_request' using errcode='P0018'; end if;
  perform pg_advisory_xact_lock(hashtextextended('commercial:'||p_user_id::text||':'||p_product_code,0));
  if p_subject_kind='reading' then
    select exists(select 1 from public.reading_sessions r where r.id=p_subject_id and r.user_id=p_user_id
      and p_product_code='spread:'||r.spread_id) into v_owned;
  elsif p_subject_kind='journey_report' then
    select exists(select 1 from public.journey_reports r where r.id=p_subject_id and r.user_id=p_user_id
      and r.commercial_product_code=p_product_code) into v_owned;
  end if;
  if v_owned is distinct from true then raise exception 'benefit_subject_not_found' using errcode='P0018'; end if;
  select u.* into v_usage from public.commercial_benefit_usage u where u.user_id=p_user_id and u.product_code=p_product_code
    and (u.request_key=p_request_key or (u.subject_kind=p_subject_kind and u.subject_id=p_subject_id));
  if found then
    if v_usage.request_key<>p_request_key or v_usage.subject_id<>p_subject_id or v_usage.subject_kind<>p_subject_kind then
      raise exception 'benefit_idempotency_conflict' using errcode='P0018'; end if;
    if v_usage.status<>'released' then
      return jsonb_build_object('usageId',v_usage.id,'subjectId',v_usage.subject_id,'source',v_usage.access_source,'status',v_usage.status,'reused',true);
    end if;
  end if;
  v_access:=public.resolve_commercial_benefit(p_user_id,p_product_code,null);
  if (v_access->>'allowed')::boolean is distinct from true then
    raise exception 'benefit_not_available' using errcode='P0018'; end if;
  if v_access->>'source'='existing_content' then
    -- Especially daily: never attach the right to today's card to a new draw.
    if (v_access->>'subjectId')::uuid<>p_subject_id then raise exception 'daily_already_drawn' using errcode='P0018'; end if;
    return v_access;
  end if;
  insert into public.commercial_benefit_usage(user_id,product_code,grant_id,access_source,bucket,window_start,window_end,
      subject_kind,subject_id,request_key,status)
    values(p_user_id,p_product_code,(v_access->>'grantId')::uuid,v_access->>'source',v_access->>'bucket',
      (v_access->>'windowStart')::timestamptz,(v_access->>'windowEnd')::timestamptz,p_subject_kind,p_subject_id,p_request_key,'reserved')
    on conflict(user_id,product_code,request_key) do update set grant_id=excluded.grant_id, access_source=excluded.access_source,
      bucket=excluded.bucket,window_start=excluded.window_start,window_end=excluded.window_end,status='reserved',updated_at=now()
    returning * into v_usage;
  return jsonb_build_object('usageId',v_usage.id,'subjectId',v_usage.subject_id,'source',v_usage.access_source,'status',v_usage.status,'reused',false);
end; $$;

-- Settlement runs in the same transaction as the worker's fenced completion.
-- Failures retain a retry right to the SAME subject, even after a period ends.
-- Insufficient/invalidated pending inputs release capacity. Completed usage is
-- never refunded just by deleting/changing a source or rereading a result.
create or replace function public.settle_commercial_benefit() returns trigger
language plpgsql security definer set search_path=public as $$
declare v_state text; v_kind text;
begin
  if tg_op='DELETE' then
    update public.commercial_benefit_usage u set status='released',updated_at=now()
      where u.user_id=old.user_id and u.subject_id=old.id
        and u.subject_kind=case when tg_table_name='journey_reports' then 'journey_report' else 'reading' end
        and u.status in ('reserved','retryable');
    return old;
  end if;
  if tg_table_name='journey_reports' then v_state:=new.status; v_kind:='journey_report';
  else v_state:=new.interpretation_status; v_kind:='reading'; end if;
  if v_state='completed' and exists(select 1 from public.commercial_benefit_usage u where u.user_id=new.user_id
      and u.subject_kind=v_kind and u.subject_id=new.id and u.status<>'released') then
    if (v_kind='journey_report' and to_jsonb(new)->'output'='null'::jsonb)
      or (v_kind='reading' and to_jsonb(new)->'interpretation'='null'::jsonb) then
      raise exception 'benefit_result_required' using errcode='P0018'; end if;
  end if;
  update public.commercial_benefit_usage u set status=case
      when v_state='completed' then 'consumed'
      when v_state='failed' then 'retryable'
      when v_state in ('insufficient_data','invalidated') then 'released'
      else 'reserved' end,updated_at=now()
    where u.user_id=new.user_id and u.subject_kind=v_kind and u.subject_id=new.id and u.status in ('reserved','retryable');
  return new;
end; $$;
drop trigger if exists commercial_report_settlement on public.journey_reports;
create trigger commercial_report_settlement after update of status or delete on public.journey_reports
  for each row execute function public.settle_commercial_benefit();
drop trigger if exists commercial_reading_settlement on public.reading_sessions;
create trigger commercial_reading_settlement after update of interpretation_status or delete on public.reading_sessions
  for each row execute function public.settle_commercial_benefit();

revoke all on function public.commercial_now(),public.commercial_calendar_window(text,timestamptz),
  public.resolve_commercial_benefit(uuid,text,uuid),public.reserve_commercial_benefit(uuid,text,text,text,uuid),
  public.settle_commercial_benefit(),public.get_commercial_benefit(text,uuid) from public,anon,authenticated;
grant execute on function public.commercial_now(),public.commercial_calendar_window(text,timestamptz),
  public.resolve_commercial_benefit(uuid,text,uuid),public.reserve_commercial_benefit(uuid,text,text,text,uuid) to service_role;
grant execute on function public.get_commercial_benefit(text,uuid) to authenticated;
