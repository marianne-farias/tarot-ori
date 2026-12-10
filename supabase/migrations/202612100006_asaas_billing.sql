-- Ori+ billing foundation for Asaas.
-- The browser never writes billing state and never receives the Asaas API key.

create table if not exists public.billing_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  provider text not null check (provider = 'asaas'),
  plan_code text not null check (plan_code in ('ori_plus_monthly', 'ori_plus_annual', 'ori_plus_launch')),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'BRL' check (currency = 'BRL'),
  status text not null check (status in ('pending', 'paid', 'canceled', 'expired', 'refunded', 'failed')),
  external_reference text not null unique,
  provider_checkout_id text unique,
  provider_customer_id text,
  provider_subscription_id text,
  checkout_url text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists billing_orders_user_status_idx
  on public.billing_orders (user_id, status, created_at desc);

alter table public.billing_orders enable row level security;

drop policy if exists billing_orders_owner_read on public.billing_orders;
create policy billing_orders_owner_read on public.billing_orders
  for select to authenticated
  using (user_id = auth.uid());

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
  v_order public.billing_orders%rowtype;
  v_subscription_id text := nullif(v_resource->>'subscription', '');
  v_subscription_status text := nullif(v_resource->>'status', '');
  v_period_end timestamptz;
  v_entitlement_status text;
  v_order_status text;
begin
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

  if not found or v_order.id is null then
    update public.payment_events
    set processed_at = now()
    where id = v_inserted_id;
    return jsonb_build_object('processed', true, 'matched', false);
  end if;

  if p_event_type in ('CHECKOUT_PAID', 'PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED') then
    v_order_status := 'paid';
    v_entitlement_status := 'active';
    v_period_end := case
      when v_order.plan_code = 'ori_plus_annual' then now() + interval '1 year'
      else now() + interval '1 month'
    end;

    update public.billing_orders
    set status = 'paid',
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

  elsif p_event_type in ('CHECKOUT_CANCELED', 'PAYMENT_REFUNDED', 'PAYMENT_DELETED', 'PAYMENT_CHARGEBACK_CONFIRMED') then
    v_order_status := case
      when p_event_type = 'CHECKOUT_CANCELED' then 'canceled'
      when p_event_type = 'PAYMENT_REFUNDED' then 'refunded'
      else 'failed'
    end;

    update public.billing_orders
    set status = v_order_status,
        updated_at = now()
    where id = v_order.id;

    update public.entitlements
    set status = case when p_event_type = 'PAYMENT_REFUNDED' then 'canceled' else 'unpaid' end,
        updated_at = now()
    where user_id = v_order.user_id
      and feature = 'journey_ai'
      and source = 'asaas';

  elsif p_event_type in ('PAYMENT_OVERDUE', 'SUBSCRIPTION_INACTIVATED', 'SUBSCRIPTION_DELETED', 'SUBSCRIPTION_CANCELLED') then
    update public.billing_orders
    set status = case when p_event_type like 'SUBSCRIPTION_%' then 'canceled' else 'failed' end,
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
    values (v_order.user_id, 'asaas', v_subscription_id, coalesce(v_subscription_status, 'active'), v_period_end, now(), now())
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
