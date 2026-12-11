-- Link Asaas subscriptions to billing orders through payment.checkoutSession.
-- Checkout and subscription webhooks do not always share externalReference.

with confirmed_payments as (
  select
    p.payload->'payment'->>'checkoutSession' as checkout_id,
    p.payload->'payment'->>'subscription' as subscription_id,
    p.payload->'payment'->>'customer' as customer_id
  from public.payment_events p
  where p.provider = 'asaas'
    and p.payload->>'event' = 'PAYMENT_CONFIRMED'
)
update public.billing_orders bo
set provider_subscription_id = cp.subscription_id,
    provider_customer_id = cp.customer_id,
    updated_at = now()
from confirmed_payments cp
where bo.provider = 'asaas'
  and bo.provider_checkout_id = cp.checkout_id
  and cp.subscription_id like 'sub_%';

with confirmed_payments as (
  select
    p.payload->'payment'->>'checkoutSession' as checkout_id,
    p.payload->'payment'->>'subscription' as subscription_id
  from public.payment_events p
  where p.provider = 'asaas'
    and p.payload->>'event' = 'PAYMENT_CONFIRMED'
)
insert into public.subscriptions (
  user_id, provider, provider_subscription_id, status, current_period_end, created_at, updated_at
)
select
  bo.user_id,
  'asaas',
  cp.subscription_id,
  'CONFIRMED',
  e.paid_through_at,
  now(),
  now()
from confirmed_payments cp
join public.billing_orders bo
  on bo.provider = 'asaas'
 and bo.provider_checkout_id = cp.checkout_id
left join public.entitlements e
  on e.user_id = bo.user_id
 and e.feature = 'journey_ai'
where cp.subscription_id like 'sub_%'
on conflict (provider_subscription_id) do update
set status = excluded.status,
    current_period_end = coalesce(excluded.current_period_end, public.subscriptions.current_period_end),
    updated_at = now();

create or replace function public.process_asaas_event(
  p_event_id text,
  p_event_type text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted_id uuid;
  v_resource jsonb := coalesce(p_payload->'payment', p_payload->'subscription', p_payload->'checkout', '{}'::jsonb);
  v_external_reference text := coalesce(
    v_resource->>'externalReference',
    p_payload->>'externalReference'
  );
  v_checkout_id text := coalesce(
    nullif(p_payload->'payment'->>'checkoutSession', ''),
    nullif(p_payload->'checkout'->>'id', '')
  );
  v_customer_id text := coalesce(
    nullif(p_payload->'payment'->>'customer', ''),
    nullif(p_payload->'subscription'->>'customer', ''),
    nullif(p_payload->'checkout'->>'customer', '')
  );
  v_order public.billing_orders%rowtype;
  v_subscription_id text := coalesce(
    nullif(p_payload->'subscription'->>'id', ''),
    nullif(p_payload->'payment'->>'subscription', ''),
    case
      when jsonb_typeof(v_resource->'subscription') = 'object'
        then nullif(v_resource->'subscription'->>'id', '')
      else nullif(v_resource->>'subscription', '')
    end
  );
  v_subscription_status text := nullif(v_resource->>'status', '');
  v_period_end timestamptz;
  v_order_status text;
begin
  if v_subscription_id is not null and v_subscription_id not like 'sub_%' then
    v_subscription_id := null;
  end if;

  if nullif(trim(p_event_id), '') is null or nullif(trim(p_event_type), '') is null then
    raise exception 'invalid_asaas_event' using errcode = 'P0017';
  end if;

  insert into public.payment_events (provider, provider_event_id, payload)
  values ('asaas', p_event_id, p_payload)
  on conflict (provider, provider_event_id) do nothing
  returning id into v_inserted_id;

  if v_inserted_id is null then
    return jsonb_build_object('duplicate', true);
  end if;

  if v_external_reference is not null then
    select * into v_order
    from public.billing_orders
    where external_reference = v_external_reference
    for update;
  end if;

  if v_order.id is null and v_checkout_id is not null then
    select * into v_order
    from public.billing_orders
    where provider_checkout_id = v_checkout_id
    for update;
  end if;

  if v_order.id is null and v_customer_id is not null then
    select * into v_order
    from public.billing_orders
    where provider_customer_id = v_customer_id
    order by created_at desc
    limit 1
    for update;
  end if;

  if v_order.id is null then
    update public.payment_events
    set processed_at = now()
    where id = v_inserted_id;
    return jsonb_build_object('processed', true, 'matched', false);
  end if;

  if p_event_type in ('CHECKOUT_PAID', 'PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED') then
    v_period_end := case
      when v_order.plan_code = 'ori_plus_annual' then now() + interval '1 year'
      else now() + interval '1 month'
    end;

    update public.billing_orders
    set status = 'paid',
        provider_customer_id = coalesce(v_customer_id, provider_customer_id),
        provider_subscription_id = coalesce(v_subscription_id, provider_subscription_id),
        paid_at = coalesce(paid_at, now()),
        updated_at = now()
    where id = v_order.id;

    insert into public.entitlements (user_id, feature, status, paid_through_at, source, updated_at)
    values (v_order.user_id, 'journey_ai', 'active', v_period_end, 'asaas', now())
    on conflict (user_id, feature) do update
    set status = excluded.status,
        paid_through_at = greatest(coalesce(public.entitlements.paid_through_at, now()), excluded.paid_through_at),
        source = excluded.source,
        updated_at = now();

  elsif p_event_type in ('CHECKOUT_CANCELED', 'CHECKOUT_EXPIRED', 'PAYMENT_REFUNDED', 'PAYMENT_DELETED', 'PAYMENT_CHARGEBACK_CONFIRMED') then
    v_order_status := case
      when p_event_type = 'CHECKOUT_CANCELED' then 'canceled'
      when p_event_type = 'CHECKOUT_EXPIRED' then 'expired'
      when p_event_type = 'PAYMENT_REFUNDED' then 'refunded'
      else 'failed'
    end;

    update public.billing_orders
    set status = v_order_status,
        provider_customer_id = coalesce(v_customer_id, provider_customer_id),
        provider_subscription_id = coalesce(v_subscription_id, provider_subscription_id),
        updated_at = now()
    where id = v_order.id;

    update public.entitlements
    set status = case when p_event_type = 'PAYMENT_REFUNDED' then 'canceled' else 'unpaid' end,
        updated_at = now()
    where user_id = v_order.user_id
      and feature = 'journey_ai'
      and source = 'asaas';

  elsif p_event_type in ('PAYMENT_OVERDUE', 'SUBSCRIPTION_INACTIVATED', 'SUBSCRIPTION_DELETED') then
    update public.billing_orders
    set status = case when p_event_type like 'SUBSCRIPTION_%' then 'canceled' else 'failed' end,
        provider_customer_id = coalesce(v_customer_id, provider_customer_id),
        provider_subscription_id = coalesce(v_subscription_id, provider_subscription_id),
        updated_at = now()
    where id = v_order.id;

    update public.entitlements
    set status = 'unpaid',
        updated_at = now()
    where user_id = v_order.user_id
      and feature = 'journey_ai'
      and source = 'asaas';
  end if;

  if v_subscription_id is not null then
    insert into public.subscriptions (
      user_id, provider, provider_subscription_id, status, current_period_end, created_at, updated_at
    )
    values (
      v_order.user_id,
      'asaas',
      v_subscription_id,
      coalesce(v_subscription_status, 'active'),
      v_period_end,
      now(),
      now()
    )
    on conflict (provider_subscription_id) do update
    set status = excluded.status,
        current_period_end = coalesce(excluded.current_period_end, public.subscriptions.current_period_end),
        updated_at = now();
  end if;

  update public.payment_events
  set processed_at = now()
  where id = v_inserted_id;

  return jsonb_build_object('processed', true, 'matched', true, 'order_id', v_order.id);
end;
$$;

revoke all on function public.process_asaas_event(text, text, jsonb) from public;
grant execute on function public.process_asaas_event(text, text, jsonb) to service_role;
