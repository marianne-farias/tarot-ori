-- Local-only until approved. Financial facts are passed exclusively by the billing
-- service AFTER retrieving current payment/subscription data from the chosen API.
alter table public.billing_orders add column if not exists contract_snapshot jsonb;
alter table public.subscriptions
 add column if not exists commercial_order_id uuid references public.billing_orders(id),
 add column if not exists plan_code text,
 add column if not exists current_period_start timestamptz,
 add column if not exists cancel_at_period_end boolean not null default false,
 add column if not exists canceled_at timestamptz;
create table if not exists public.subscription_payments (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.billing_orders(id),
 user_id uuid not null references public.app_users(id) on delete cascade,
 billing_environment text not null check(billing_environment in ('sandbox','production')),
 provider_payment_id text not null,
 provider_subscription_id text not null,
 amount_cents integer not null check(amount_cents>0),
 period_start timestamptz not null,
 period_end timestamptz not null,
 confirmed_at timestamptz,
 status text not null check(status in ('paid','review','suspended','refunded')),
 review_reason text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(period_end>period_start),
 unique(billing_environment,provider_payment_id)
);
create table if not exists public.subscription_price_changes (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.billing_orders(id),
 billing_environment text not null check(billing_environment in ('sandbox','production')),
 provider_subscription_id text not null,
 effective_at timestamptz not null,
 amount_cents integer not null,
 status text not null default 'pending' check(status in ('pending','applied','review','canceled')),
 updated_at timestamptz not null default now(),
 unique(order_id,effective_at)
);
alter table public.subscription_payments drop constraint if exists subscription_payments_status_check;
alter table public.subscription_payments add constraint subscription_payments_status_check check(status in ('paid','review','suspended','refunded'));
alter table public.subscription_payments enable row level security;
alter table public.subscription_price_changes enable row level security;
revoke all on public.subscription_payments,public.subscription_price_changes from public,anon,authenticated;
grant select,insert,update on public.subscription_payments,public.subscription_price_changes to service_role;

create or replace function public.apply_verified_subscription_event(p_environment text,p_event_id text,p_fact jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_event public.payment_events%rowtype;v_order public.billing_orders%rowtype;
 v_existing public.subscription_payments%rowtype; v_contract jsonb;v_matches uuid[];
 v_sub text:=p_fact->>'subscriptionId';v_pay text:=p_fact->>'id';v_note text;
 v_start timestamptz;v_end timestamptz;v_confirm timestamptz;v_expected integer;v_paid boolean;v_remove boolean;
 v_source_ref text;v_product public.commercial_benefit_rules%rowtype;
begin
 if p_environment not in ('sandbox','production') or p_environment is null then raise exception 'invalid_billing_environment';end if;
 select e.* into v_event from public.payment_events e where e.provider='asaas' and e.billing_environment=p_environment
   and e.provider_event_id=p_event_id for update;
 if not found then raise exception 'billing_event_not_recorded';end if;
 if v_event.processing_status='processed' then return jsonb_build_object('duplicate',true);end if;
 if v_event.processing_status='quarantined' then return jsonb_build_object('review',true,'reason',v_event.processing_note);end if;
 if v_sub is null or v_sub !~ '^sub_[A-Za-z0-9_-]+$' then raise exception 'invalid_subscription_id';end if;
 perform pg_advisory_xact_lock(hashtextextended('subscription:'||p_environment||':'||v_sub,0));
 select array_agg(o.id) into v_matches from public.billing_orders o where o.billing_environment=p_environment and o.provider='asaas'
   and (o.provider_subscription_id=v_sub or o.provider_checkout_id=p_fact->>'checkoutId' or o.external_reference=p_fact->>'reference');
 if coalesce(cardinality(v_matches),0)<>1 then
   update public.payment_events set processing_note='awaiting_exact_order_reference' where id=v_event.id;
   return jsonb_build_object('pending',true,'reason','awaiting_exact_order_reference');
 end if;
 select o.* into v_order from public.billing_orders o where o.id=v_matches[1] for update;
 v_contract:=v_order.contract_snapshot;
 if v_contract is null or v_contract->>'planCode'<>v_order.plan_code or v_contract->>'currency'<>'BRL'
   or v_contract->>'confirmationPricePolicy'<>'confirmation_date' then v_note:='contract_snapshot_required';
 elsif v_order.provider_subscription_id is not null and v_order.provider_subscription_id<>v_sub then v_note:='subscription_reference_conflict';
 elsif nullif(p_fact->>'reference','') is not null and p_fact->>'reference'<>v_order.external_reference then v_note:='order_reference_conflict';
 elsif nullif(p_fact->>'checkoutId','') is not null and v_order.provider_checkout_id is distinct from p_fact->>'checkoutId' then v_note:='checkout_reference_conflict';
 elsif p_fact->>'cycle' is distinct from v_contract->>'cycle' then v_note:='subscription_cycle_conflict';
 elsif p_fact->>'customer' is not null and p_fact->>'subscriptionCustomer' is not null
   and p_fact->>'customer'<>p_fact->>'subscriptionCustomer' then v_note:='customer_conflict';
 end if;
 if v_note is not null then
   update public.payment_events set processing_status='quarantined',processing_note=v_note where id=v_event.id;
   return jsonb_build_object('review',true,'reason',v_note);
 end if;
 -- Creation/activation/checkout success alone never grants a paid period.
 if v_event.payload->>'event' like 'SUBSCRIPTION_%' then
   if p_fact->>'subscriptionStatus' in ('INACTIVE','DELETED') or v_event.payload->>'event'='SUBSCRIPTION_DELETED' then
     update public.subscriptions s set cancel_at_period_end=true,canceled_at=coalesce(s.canceled_at,now()),status='INACTIVE',updated_at=now()
       where s.provider='asaas' and s.billing_environment=p_environment and s.provider_subscription_id=v_sub and s.user_id=v_order.user_id;
     update public.subscription_price_changes set status='canceled',updated_at=now() where order_id=v_order.id and status='pending';
   end if;
   update public.payment_events set processing_status='processed',processed_at=now(),processing_note='subscription_state_only',matched_order_id=v_order.id where id=v_event.id;
   return jsonb_build_object('processed',true,'granted',false);
 end if;
 if v_pay is null or v_pay !~ '^pay_[A-Za-z0-9_-]+$' then raise exception 'invalid_payment_id';end if;
 v_start:=(p_fact->>'periodStart')::timestamptz;v_end:=(p_fact->>'periodEnd')::timestamptz;
 v_confirm:=(p_fact->>'confirmedAt')::timestamptz;
 if v_start is null or v_end is null or v_end<=v_start or not isfinite(v_start) or not isfinite(v_end) then raise exception 'invalid_payment_period';end if;
 select p.* into v_existing from public.subscription_payments p where p.billing_environment=p_environment and p.provider_payment_id=v_pay for update;
 v_remove:=coalesce(p_fact->>'status' in ('REFUNDED','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')
    or (nullif(p_fact->>'chargebackStatus','') is not null and p_fact->>'chargebackStatus' not in ('REVERSED','CANCELED')),false);
 if found and (v_existing.order_id<>v_order.id or v_existing.provider_subscription_id<>v_sub
     or v_existing.amount_cents<>(p_fact->>'amountCents')::integer or v_existing.period_start<>v_start or v_existing.period_end<>v_end) then
   v_note:='payment_identity_conflict';
 elsif found and (v_existing.status='refunded' or (v_existing.status='review' and not v_remove)) then v_note:=coalesce(v_existing.review_reason,'payment_requires_review');
 elsif not v_remove and (p_fact->>'status' in ('REFUND_REQUESTED','REFUND_IN_PROGRESS')
   or v_event.payload->>'event' in ('PAYMENT_PARTIALLY_REFUNDED','PAYMENT_REFUND_IN_PROGRESS')) then
   v_note:='partial_or_pending_refund_review';
 end if;
 if v_note is null and v_remove then
   insert into public.subscription_payments(order_id,user_id,billing_environment,provider_payment_id,provider_subscription_id,amount_cents,period_start,period_end,confirmed_at,status,review_reason)
   values(v_order.id,v_order.user_id,p_environment,v_pay,v_sub,(p_fact->>'amountCents')::integer,v_start,v_end,v_confirm,
     case when p_fact->>'status'='REFUNDED' then 'refunded' else 'suspended' end,
     case when p_fact->>'status'='REFUNDED' then 'full_refund' else 'chargeback_pending_resolution' end)
   on conflict(billing_environment,provider_payment_id) do update set status=excluded.status,review_reason=excluded.review_reason,updated_at=now();
   update public.commercial_benefit_grants g set revoked_at=coalesce(g.revoked_at,now())
    where g.user_id=v_order.user_id and g.provider='asaas' and g.billing_environment=p_environment and g.source_reference='payment:'||v_pay;
   if p_environment='production' and public.commercial_paid_through(v_order.user_id,'production') is null then
    update public.entitlements set status='expired',paid_through_at=least(paid_through_at,now()),updated_at=now()
     where user_id=v_order.user_id and source='asaas' and billing_environment='production';
   end if;
   update public.payment_events set processing_status='processed',processed_at=now(),processing_note='payment_coverage_removed',matched_order_id=v_order.id where id=v_event.id;
   return jsonb_build_object('processed',true,'granted',false,'coverageRemoved',true);
 end if;
 v_paid:=p_fact->>'status' in ('CONFIRMED','RECEIVED');
 if v_paid and (v_confirm is null or not isfinite(v_confirm) or (p_fact->>'billingType') is distinct from 'CREDIT_CARD') then v_note:='unverified_payment_confirmation';end if;
 v_expected:=(v_contract->>'regularAmountCents')::integer;
 if v_existing.status in ('paid','suspended') then
   v_expected:=v_existing.amount_cents;
 elsif v_contract->>'promotionCode' is not null then
   if not exists(select 1 from public.subscription_payments p where p.order_id=v_order.id and p.status='paid' and p.provider_payment_id<>v_pay) then
     if v_confirm>=(v_contract->>'promotionEndsAt')::timestamptz then v_note:='promotion_expired_before_confirmation';
     else v_expected:=(v_contract->>'amountCents')::integer;end if;
   elsif v_order.plan_code='ori_plus_monthly' and v_start<(v_contract->>'monthlyProtectionEndsAt')::timestamptz then
     v_expected:=(v_contract->>'amountCents')::integer;
   end if;
 end if;
 if v_paid and (p_fact->>'amountCents')::integer is distinct from v_expected then v_note:=coalesce(v_note,'payment_amount_conflict');end if;
 if v_note is not null then
   update public.payment_events set processing_status='quarantined',processing_note=v_note,matched_order_id=v_order.id where id=v_event.id;
   if v_existing.id is not null then update public.subscription_payments set status='review',review_reason=v_note,updated_at=now() where id=v_existing.id and status<>'refunded';end if;
   return jsonb_build_object('review',true,'reason',v_note);
 end if;
 if not v_paid then
   update public.payment_events set processing_status='processed',processed_at=now(),processing_note='no_new_paid_period',matched_order_id=v_order.id where id=v_event.id;
   return jsonb_build_object('processed',true,'granted',false);
 end if;
 insert into public.subscription_payments(order_id,user_id,billing_environment,provider_payment_id,provider_subscription_id,amount_cents,period_start,period_end,confirmed_at,status)
 values(v_order.id,v_order.user_id,p_environment,v_pay,v_sub,v_expected,v_start,v_end,v_confirm,'paid')
 on conflict(billing_environment,provider_payment_id) do nothing;
 if v_existing.status='suspended' then
  update public.subscription_payments set status='paid',review_reason=null,updated_at=now() where id=v_existing.id;
  update public.commercial_benefit_grants g set revoked_at=null where g.user_id=v_order.user_id and g.provider='asaas'
   and g.billing_environment=p_environment and g.source_reference='payment:'||v_pay;
 end if;
 update public.billing_orders set provider_subscription_id=v_sub,provider_customer_id=coalesce(provider_customer_id,p_fact->>'customer'),
   status=case when status='canceled' then status else 'paid' end,paid_at=coalesce(paid_at,v_confirm),updated_at=now() where id=v_order.id;
 insert into public.subscriptions(user_id,provider,provider_subscription_id,billing_environment,commercial_order_id,plan_code,status,current_period_start,current_period_end,cancel_at_period_end,canceled_at)
 values(v_order.user_id,'asaas',v_sub,p_environment,v_order.id,v_order.plan_code,
   case when p_fact->>'subscriptionStatus' in ('INACTIVE','DELETED') then 'INACTIVE' else 'ACTIVE' end,v_start,v_end,
   p_fact->>'subscriptionStatus' in ('INACTIVE','DELETED'),case when p_fact->>'subscriptionStatus' in ('INACTIVE','DELETED') then now() end)
 on conflict(provider,billing_environment,provider_subscription_id) do update set
   current_period_start=least(subscriptions.current_period_start,excluded.current_period_start),
   current_period_end=greatest(subscriptions.current_period_end,excluded.current_period_end),
   cancel_at_period_end=subscriptions.cancel_at_period_end or excluded.cancel_at_period_end,
   canceled_at=coalesce(subscriptions.canceled_at,excluded.canceled_at),updated_at=now();
 -- Grant one valid paid coverage window per payment/product, never an unlimited
 -- quantity. Calendar usage buckets continue across duplicate invoices/renewals.
 for v_product in select * from public.commercial_benefit_rules r where r.included_plans ? v_order.plan_code loop
   v_source_ref:='payment:'||v_pay;
   insert into public.commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,plan_code,starts_at,ends_at)
   values(v_order.user_id,v_product.product_code,'subscription','asaas',p_environment,v_source_ref,v_order.plan_code,v_start,v_end)
   on conflict do nothing;
 end loop;
 if p_environment='production' and v_start<=public.commercial_now() and v_end>public.commercial_now() then
   insert into public.entitlements(user_id,feature,status,paid_through_at,source,billing_environment)
   values(v_order.user_id,'journey_ai','active',v_end,'asaas','production')
   on conflict(user_id,feature) do update set status='active',paid_through_at=greatest(entitlements.paid_through_at,excluded.paid_through_at),
     billing_environment='production',updated_at=now() where entitlements.source='asaas';
 end if;
 if v_contract->>'promotionCode' is not null and not exists(select 1 from public.subscriptions s where s.provider='asaas'
     and s.billing_environment=p_environment and s.provider_subscription_id=v_sub and s.cancel_at_period_end) then
   insert into public.subscription_price_changes(order_id,billing_environment,provider_subscription_id,effective_at,amount_cents)
   values(v_order.id,p_environment,v_sub,case when v_order.plan_code='ori_plus_monthly' then (v_contract->>'monthlyProtectionEndsAt')::timestamptz
     else (select min(p.period_end) from public.subscription_payments p where p.order_id=v_order.id and p.status='paid') end,
     (v_contract->>'regularAmountCents')::integer) on conflict do nothing;
 end if;
 update public.payment_events set processing_status='processed',processed_at=now(),processing_note='verified_paid_period',matched_order_id=v_order.id where id=v_event.id;
 return jsonb_build_object('processed',true,'granted',true,'environment',p_environment,'paidThroughAt',v_end);
end; $$;
revoke all on function public.apply_verified_subscription_event(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.apply_verified_subscription_event(text,text,jsonb) to service_role;

create or replace function public.mark_verified_subscription_canceled(p_environment text,p_user_id uuid,p_subscription_id text)
returns void language plpgsql security definer set search_path=public as $$
begin
 if p_environment not in ('sandbox','production') or p_environment is null then raise exception 'invalid_billing_environment';end if;
 perform pg_advisory_xact_lock(hashtextextended('subscription:'||p_environment||':'||p_subscription_id,0));
 update public.subscriptions s set cancel_at_period_end=true,canceled_at=coalesce(s.canceled_at,now()),status='INACTIVE',updated_at=now()
  where s.provider='asaas' and s.billing_environment=p_environment and s.user_id=p_user_id and s.provider_subscription_id=p_subscription_id;
 if not found then raise exception 'billing_subscription_not_found';end if;
 update public.subscription_price_changes pc set status='canceled',updated_at=now() where pc.billing_environment=p_environment
  and pc.provider_subscription_id=p_subscription_id and pc.status='pending';
 -- Never touch the paid coverage grants, entitlements, readings or diary.
end; $$;
revoke all on function public.mark_verified_subscription_canceled(text,uuid,text) from public,anon,authenticated;
grant execute on function public.mark_verified_subscription_canceled(text,uuid,text) to service_role;

create or replace function public.commercial_paid_through(p_user_id uuid,p_environment text)
returns timestamptz language sql stable security definer set search_path=public as $$
 with recursive windows as (
  select distinct g.starts_at,g.ends_at from public.commercial_benefit_grants g where g.user_id=p_user_id
   and g.provider='asaas' and g.billing_environment=p_environment and g.source='subscription' and g.revoked_at is null
 ), coverage(ends_at) as (
  select w.ends_at from windows w where w.starts_at<=public.commercial_now() and w.ends_at>public.commercial_now()
  union
  select w.ends_at from windows w join coverage c on w.starts_at<=c.ends_at and w.ends_at>c.ends_at
 ) select max(ends_at) from coverage;
$$;
revoke all on function public.commercial_paid_through(uuid,text) from public,anon,authenticated;
grant execute on function public.commercial_paid_through(uuid,text) to service_role;

create or replace function public.get_commercial_billing_status()
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();v_sub public.subscriptions%rowtype;v_ent jsonb;v_end timestamptz;
begin
 if v_user is null then raise exception 'unauthenticated' using errcode='P0001';end if;
 select to_jsonb(e) into v_ent from public.entitlements e where e.user_id=v_user and e.feature='journey_ai'
  and e.source<>'asaas' and e.status in ('active','trialing') and (e.paid_through_at is null or e.paid_through_at>public.commercial_now());
 select s.* into v_sub from public.subscriptions s where s.user_id=v_user and s.provider='asaas' and s.billing_environment='production'
  and s.commercial_order_id is not null order by (s.current_period_end>public.commercial_now()) desc,s.updated_at desc limit 1;
 v_end:=public.commercial_paid_through(v_user,'production');
 if v_ent is null and v_end is not null then v_ent:=jsonb_build_object('source','asaas','billing_environment','production',
  'status','active','paid_through_at',v_end);end if;
 return jsonb_build_object('entitlement',v_ent,'subscription',case when v_sub.id is null then null else
  jsonb_build_object('plan_code',v_sub.plan_code,'status',v_sub.status,'current_period_start',v_sub.current_period_start,
   'current_period_end',v_sub.current_period_end,'cancel_at_period_end',v_sub.cancel_at_period_end,'billing_environment',v_sub.billing_environment) end);
end; $$;
revoke all on function public.get_commercial_billing_status() from public,anon,authenticated;
grant execute on function public.get_commercial_billing_status() to authenticated;

create or replace function public.ready_subscription_price_changes(p_environment text)
returns jsonb language sql security definer set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(task)),'[]') from (
  select pc.id,pc.provider_subscription_id,pc.effective_at,pc.amount_cents,o.contract_snapshot->>'amountCents' as previous_amount_cents
  from public.subscription_price_changes pc join public.billing_orders o on o.id=pc.order_id
  where pc.billing_environment=p_environment and pc.status='pending'
   and exists(select 1 from public.subscription_payments p where p.order_id=o.id and p.status='paid' and p.period_end>=pc.effective_at)
   and not exists(select 1 from public.subscriptions s where s.commercial_order_id=o.id and s.cancel_at_period_end)
  order by pc.effective_at,pc.id limit 10
 ) task;
$$;
create or replace function public.finish_subscription_price_change(p_environment text,p_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public as $$
begin
 if p_status not in ('applied','review') then raise exception 'invalid_price_change_status';end if;
 update public.subscription_price_changes pc set status=p_status,updated_at=now()
  where pc.id=p_id and pc.billing_environment=p_environment and pc.status='pending';
end;$$;
revoke all on function public.ready_subscription_price_changes(text),public.finish_subscription_price_change(text,uuid,text) from public,anon,authenticated;
grant execute on function public.ready_subscription_price_changes(text),public.finish_subscription_price_change(text,uuid,text) to service_role;
