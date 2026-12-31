-- Pending local validation. No client may create a financial grant.
create table public.unit_purchase_orders (
 id uuid primary key,
 user_id uuid not null references public.app_users(id) on delete cascade,
 billing_environment text not null check(billing_environment in ('sandbox','production')),
 product_code text not null references public.commercial_benefit_rules(product_code),
 price_id text not null,
 catalog_version text not null,
 amount_cents integer not null check(amount_cents>0),
 currency text not null default 'BRL' check(currency='BRL'),
 request_key uuid not null,
 external_reference text not null unique,
 provider_checkout_id text,
 provider_payment_id text,
 checkout_url text,
 checkout_expires_at timestamptz not null default(now()+interval '1 hour'),
 status text not null check(status in ('creating','pending','paid','failed','review','suspended','refunded','canceled','expired')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(user_id,billing_environment,request_key),
 unique(billing_environment,provider_checkout_id),
 unique(billing_environment,provider_payment_id)
);
alter table public.unit_purchase_orders enable row level security;
revoke all on public.unit_purchase_orders from public,anon,authenticated;
grant select,insert,update on public.unit_purchase_orders to service_role;

create function public.begin_unit_purchase(p_user_id uuid,p_environment text,p_product_code text,p_price_id text,
 p_amount_cents integer,p_catalog_version text,p_request_key uuid,p_order_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_order public.unit_purchase_orders%rowtype;v_access jsonb;
begin
 if p_environment is null or p_environment not in ('sandbox','production') or p_amount_cents is null or p_amount_cents<=0
   or p_product_code='spread:daily' or p_order_id is null or p_request_key is null
   or nullif(p_price_id,'') is null or nullif(p_catalog_version,'') is null then raise exception 'invalid_purchase_request';end if;
 perform pg_advisory_xact_lock(hashtextextended('commercial:'||p_user_id::text||':'||p_product_code,0));
 -- Reopening the same request or an unresolved checkout never creates a second charge.
 select o.* into v_order from public.unit_purchase_orders o where o.user_id=p_user_id and o.billing_environment=p_environment
   and (o.request_key=p_request_key or (o.product_code=p_product_code and
    (o.status in ('creating','review') or (o.status='pending' and o.checkout_expires_at>now()))))
   order by (o.request_key=p_request_key) desc,o.created_at desc limit 1 for update;
 if found then
  if v_order.product_code<>p_product_code then raise exception 'invalid_purchase_request';end if;
  if v_order.status='pending' and v_order.checkout_expires_at<=now() then
   update public.unit_purchase_orders set status='expired',updated_at=now() where id=v_order.id;
   v_order.status:='expired';end if;
  return jsonb_build_object('created',false,'orderId',v_order.id,'status',v_order.status,'checkoutUrl',v_order.checkout_url);
 end if;
 v_access:=public.resolve_commercial_benefit(p_user_id,p_product_code);
 if coalesce((v_access->>'allowed')::boolean,false) then raise exception 'benefit_already_available';end if;
 insert into public.unit_purchase_orders(id,user_id,billing_environment,product_code,price_id,catalog_version,amount_cents,request_key,external_reference,status)
 values(p_order_id,p_user_id,p_environment,p_product_code,p_price_id,p_catalog_version,p_amount_cents,p_request_key,
  'unit:'||p_environment||':'||p_order_id::text,'creating') returning * into v_order;
 return jsonb_build_object('created',true,'orderId',v_order.id,'reference',v_order.external_reference,'status',v_order.status);
end;$$;

create function public.finish_unit_checkout(p_order_id uuid,p_environment text,p_checkout_id text,p_checkout_url text,p_status text)
returns void language plpgsql security definer set search_path=public as $$
begin
 if p_status not in ('pending','failed','review') or (p_status='pending' and (p_checkout_id is null or p_checkout_url is null)) then
  raise exception 'invalid_checkout_state';end if;
 -- A webhook may have arrived before the provider response. Do not revert paid/refunded status.
 update public.unit_purchase_orders o set provider_checkout_id=coalesce(p_checkout_id,o.provider_checkout_id),
  checkout_url=coalesce(p_checkout_url,o.checkout_url),status=case when o.status='creating' then p_status else o.status end,updated_at=now()
 where o.id=p_order_id and o.billing_environment=p_environment;
end;$$;

create function public.apply_verified_unit_event(p_environment text,p_event_id text,p_fact jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_event public.payment_events%rowtype;v_order public.unit_purchase_orders%rowtype;
 v_matches uuid[];v_paid boolean;v_status text;v_source text;v_note text;
begin
 if p_environment is null or p_environment not in ('sandbox','production') then raise exception 'invalid_billing_environment';end if;
 select e.* into v_event from public.payment_events e where e.provider='asaas' and e.billing_environment=p_environment
  and e.provider_event_id=p_event_id for update;
 if not found then raise exception 'billing_event_not_recorded';end if;
 if v_event.processing_status='processed' then return jsonb_build_object('duplicate',true);end if;
 if v_event.processing_status='quarantined' then return jsonb_build_object('review',true);end if;
 if coalesce(p_fact->>'id','')!~'^pay_[A-Za-z0-9_-]+$' then raise exception 'invalid_payment_id';end if;
 perform pg_advisory_xact_lock(hashtextextended('unit-payment:'||p_environment||':'||(p_fact->>'id'),0));
 select array_agg(o.id) into v_matches from public.unit_purchase_orders o where o.billing_environment=p_environment
  and (o.provider_payment_id=p_fact->>'id' or o.provider_checkout_id=p_fact->>'checkoutId' or o.external_reference=p_fact->>'reference');
 if coalesce(cardinality(v_matches),0)<>1 then
  return jsonb_build_object('pending',true,'reason','awaiting_exact_unit_reference');end if;
 select o.* into v_order from public.unit_purchase_orders o where o.id=v_matches[1] for update;
 if (nullif(p_fact->>'reference','') is not null and p_fact->>'reference'<>v_order.external_reference)
  or (nullif(p_fact->>'checkoutId','') is not null and v_order.provider_checkout_id is not null and p_fact->>'checkoutId'<>v_order.provider_checkout_id)
  or (v_order.provider_payment_id is not null and v_order.provider_payment_id<>p_fact->>'id')
  or (p_fact->>'amountCents')::integer is distinct from v_order.amount_cents
  or p_fact->>'currency' is distinct from 'BRL' or p_fact->>'billingType' is distinct from 'CREDIT_CARD' then
  update public.payment_events set processing_status='quarantined',processing_note='unit_payment_mismatch' where id=v_event.id;
  return jsonb_build_object('review',true,'reason','unit_payment_mismatch');end if;
 v_paid:=p_fact->>'status' in ('CONFIRMED','RECEIVED') and coalesce((p_fact->>'deleted')::boolean,false)=false;
 v_status:=case when v_order.status='refunded' or p_fact->>'status'='REFUNDED' then 'refunded'
   when p_fact->>'status' in ('CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')
     or coalesce(p_fact->>'chargebackStatus','') in ('REQUESTED','IN_DISPUTE','DISPUTE_LOST','DONE') then 'suspended'
   when p_fact->>'status' in ('REFUND_REQUESTED','REFUND_IN_PROGRESS','PARTIALLY_REFUNDED')
     or coalesce((p_fact->>'refundPendingOrPartial')::boolean,false) then 'review'
   when v_paid then 'paid'
   when (p_fact->>'deleted')::boolean=true then 'canceled'
   else v_order.status end;
 update public.unit_purchase_orders set status=v_status,provider_payment_id=p_fact->>'id',
  provider_checkout_id=coalesce(provider_checkout_id,p_fact->>'checkoutId'),updated_at=now() where id=v_order.id;
 v_source:='unit-payment:'||(p_fact->>'id');
 -- No arbitrary expiry for an unused purchased reading. Refund/dispute can revoke it.
 if v_status='paid' then
  insert into public.commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,quantity,starts_at,ends_at)
  values(v_order.user_id,v_order.product_code,'one_time_purchase','asaas',p_environment,v_source,1,public.commercial_now(),'infinity')
  on conflict(user_id,product_code,provider,billing_environment,source_reference) do update set revoked_at=null;
 elsif v_status in ('refunded','suspended','review','canceled') then
  update public.commercial_benefit_grants g set revoked_at=now() where g.user_id=v_order.user_id and g.product_code=v_order.product_code
   and g.provider='asaas' and g.billing_environment=p_environment and g.source_reference=v_source;
 end if;
 update public.payment_events set processing_status='processed',processing_note='unit_'||v_status,processed_at=now() where id=v_event.id;
 return jsonb_build_object('processed',true,'status',v_status,'orderId',v_order.id,'granted',v_status='paid' and p_environment='production');
end;$$;

revoke all on function public.begin_unit_purchase(uuid,text,text,text,integer,text,uuid,uuid),
 public.finish_unit_checkout(uuid,text,text,text,text),public.apply_verified_unit_event(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.begin_unit_purchase(uuid,text,text,text,integer,text,uuid,uuid),
 public.finish_unit_checkout(uuid,text,text,text,text),public.apply_verified_unit_event(text,text,jsonb) to service_role;
