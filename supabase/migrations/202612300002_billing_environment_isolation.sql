-- Prepare environment isolation without deleting history or granting paid access.
-- Pending commercial phase: verified events are recorded for later processing.
alter table public.billing_orders
  add column if not exists billing_environment text not null default 'legacy'
    check (billing_environment in ('legacy', 'sandbox', 'production')),
  add column if not exists price_id text,
  add column if not exists catalog_version text;
alter table public.subscriptions
  add column if not exists billing_environment text not null default 'legacy'
    check (billing_environment in ('legacy', 'sandbox', 'production'));
alter table public.payment_events
  add column if not exists billing_environment text not null default 'legacy'
    check (billing_environment in ('legacy', 'sandbox', 'production')),
  add column if not exists processing_status text not null default 'legacy'
    check (processing_status in ('legacy', 'received', 'quarantined', 'processed')),
  add column if not exists processing_note text,
  add column if not exists matched_order_id uuid references public.billing_orders(id) on delete set null;
alter table public.entitlements
  add column if not exists billing_environment text
    check (billing_environment in ('legacy', 'sandbox', 'production'));

-- A historical production-looking URL is not proof: an old Sandbox checkout
-- fallback generated such URLs. Only explicit Sandbox evidence is classified.
update public.billing_orders as bo
set billing_environment = 'sandbox'
where bo.billing_environment = 'legacy'
  and bo.checkout_url ~ '^https://sandbox[.]asaas[.]com/';

update public.subscriptions as s
set billing_environment = 'sandbox'
where s.provider = 'asaas' and s.billing_environment = 'legacy'
  and exists (select 1 from public.billing_orders bo
    where bo.provider = s.provider and bo.provider_subscription_id = s.provider_subscription_id
      and bo.billing_environment = 'sandbox')
  and not exists (select 1 from public.billing_orders bo
    where bo.provider = s.provider and bo.provider_subscription_id = s.provider_subscription_id
      and bo.billing_environment <> 'sandbox');

update public.payment_events as pe
set billing_environment = 'sandbox'
where pe.provider = 'asaas' and pe.billing_environment = 'legacy'
  and exists (select 1 from public.billing_orders bo
    where bo.provider = 'asaas' and bo.billing_environment = 'sandbox'
      and (bo.external_reference = coalesce(pe.payload->'checkout'->>'externalReference', pe.payload->'payment'->>'externalReference', pe.payload->'subscription'->>'externalReference')
        or bo.provider_checkout_id = coalesce(pe.payload->'checkout'->>'id', pe.payload->'payment'->>'checkoutSession')
        or bo.provider_subscription_id = coalesce(pe.payload->'subscription'->>'id', pe.payload->'payment'->>'subscription')));

-- Preserve status, paid-through dates and manual/permanent grants. Only financial
-- provenance is classified; legacy/unknown financial grants do not authorize Ori+.
update public.entitlements as e
set billing_environment = case when
  exists (select 1 from public.billing_orders bo where bo.user_id = e.user_id and bo.billing_environment = 'sandbox')
  and not exists (select 1 from public.billing_orders bo where bo.user_id = e.user_id and bo.billing_environment <> 'sandbox')
  then 'sandbox' else 'legacy' end
where e.source = 'asaas' and e.billing_environment is null;

alter table public.billing_orders drop constraint if exists billing_orders_provider_checkout_id_key;
create unique index if not exists billing_orders_checkout_environment_key
  on public.billing_orders(provider, billing_environment, provider_checkout_id);
alter table public.subscriptions drop constraint if exists subscriptions_provider_subscription_id_key;
create unique index if not exists subscriptions_environment_provider_key
  on public.subscriptions(provider, billing_environment, provider_subscription_id);
alter table public.payment_events drop constraint if exists payment_events_provider_provider_event_id_key;
create unique index if not exists payment_events_environment_event_key
  on public.payment_events(provider, billing_environment, provider_event_id);
create index if not exists billing_orders_subscription_environment_idx
  on public.billing_orders(provider, billing_environment, provider_subscription_id);
create index if not exists payment_events_pending_environment_idx
  on public.payment_events(billing_environment, processing_status, created_at)
  where processing_status = 'received';

alter table public.billing_orders drop constraint if exists billing_orders_plan_code_check;
alter table public.billing_orders add constraint billing_orders_plan_code_check
  check (plan_code in ('ori_plus_monthly', 'ori_plus_semiannual', 'ori_plus_annual', 'ori_plus_launch'));

create or replace function public.is_official_billing_source(p_source text, p_environment text)
returns boolean language sql immutable set search_path = public
as $$ select coalesce(p_source <> 'asaas' or p_environment = 'production', false); $$;
grant execute on function public.is_official_billing_source(text, text) to anon, authenticated, service_role;

drop policy if exists entitlements_owner on public.entitlements;
create policy entitlements_owner on public.entitlements for select
  using (user_id = auth.uid() and public.is_official_billing_source(source, billing_environment));
drop policy if exists subscriptions_owner on public.subscriptions;
create policy subscriptions_owner on public.subscriptions for select
  using (user_id = auth.uid() and (provider <> 'asaas' or billing_environment = 'production'));
drop policy if exists billing_orders_owner_read on public.billing_orders;
create policy billing_orders_owner_read on public.billing_orders for select to authenticated
  using (user_id = auth.uid() and billing_environment = 'production');

-- Security-definer admissions bypass RLS, so patch both existing gates as well.
-- Preserve their current complete implementations rather than reverting campaign,
-- consent, date or quota fixes by copying an old body. Fail on an unexpected body.
do $patch$
declare
  v_signature text;
  v_oid regprocedure;
  v_definition text;
  v_old text := 'e.status in (''active'', ''trialing'')';
  v_new text := 'public.is_official_billing_source(e.source, e.billing_environment) and e.status in (''active'', ''trialing'')';
begin
  foreach v_signature in array array[
    'public.admit_journey_question(text,uuid[],text,text)',
    'public.request_journey_report(text,text)'
  ] loop
    v_oid := to_regprocedure(v_signature);
    if v_oid is null then raise exception 'billing_environment_missing_admission: %', v_signature; end if;
    v_definition := pg_get_functiondef(v_oid);
    if strpos(v_definition, 'is_official_billing_source') > 0 then continue; end if;
    if strpos(v_definition, v_old) = 0 then raise exception 'billing_environment_unexpected_admission: %', v_signature; end if;
    execute replace(v_definition, v_old, v_new);
  end loop;
end;
$patch$;

-- Retire the old unscoped RPC. An old deployment must not grant official benefits
-- from an event that carries no trusted server-side environment.
create or replace function public.process_asaas_event(p_event_id text, p_event_type text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = public
as $$ begin raise exception 'billing_environment_required' using errcode = 'P0017'; end; $$;
revoke all on function public.process_asaas_event(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.process_asaas_event(text, text, jsonb) to service_role;

create or replace function public.record_asaas_event(
  p_environment text, p_event_id text, p_event_type text, p_payload jsonb
)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
  v_order public.billing_orders%rowtype;
  v_matches uuid[];
  v_reference text := coalesce(p_payload->'checkout'->>'externalReference', p_payload->'payment'->>'externalReference', p_payload->'subscription'->>'externalReference', p_payload->>'externalReference');
  v_checkout text := coalesce(p_payload->'checkout'->>'id', p_payload->'payment'->>'checkoutSession');
  v_subscription text := coalesce(p_payload->'subscription'->>'id', p_payload->'payment'->>'subscription');
  v_status text := 'received';
  v_note text := 'awaiting_reference';
begin
  if p_environment is null or p_environment not in ('sandbox', 'production') then
    raise exception 'invalid_billing_environment' using errcode = 'P0017';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object'
    or nullif(trim(p_event_id), '') is null or length(p_event_id) > 200
    or nullif(trim(p_event_type), '') is null or length(p_event_type) > 100
    or (p_payload->>'id') is distinct from p_event_id
    or (p_payload->>'event') is distinct from p_event_type then
    raise exception 'invalid_asaas_event' using errcode = 'P0017';
  end if;

  insert into public.payment_events(provider, billing_environment, provider_event_id, payload, processing_status)
    values ('asaas', p_environment, p_event_id, p_payload, 'received')
    on conflict (provider, billing_environment, provider_event_id) do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('duplicate', true, 'environment', p_environment); end if;

  select array_agg(bo.id) into v_matches from public.billing_orders bo
  where bo.provider = 'asaas' and bo.billing_environment = p_environment
    and (bo.external_reference = v_reference or bo.provider_checkout_id = v_checkout or bo.provider_subscription_id = v_subscription);
  if coalesce(cardinality(v_matches), 0) > 1 then
    v_status := 'quarantined'; v_note := 'conflicting_order_references';
  elsif cardinality(v_matches) = 1 then
    select bo.* into v_order from public.billing_orders bo where bo.id = v_matches[1];
    if (v_reference is not null and v_reference <> v_order.external_reference)
      or (v_checkout is not null and v_order.provider_checkout_id is not null and v_checkout <> v_order.provider_checkout_id)
      or (v_subscription is not null and v_order.provider_subscription_id is not null and v_subscription <> v_order.provider_subscription_id) then
      v_status := 'quarantined'; v_note := 'conflicting_order_references';
    else v_note := 'awaiting_commercial_processing'; end if;
  elsif exists (select 1 from public.billing_orders bo
    where bo.provider = 'asaas' and bo.billing_environment <> p_environment
      and (bo.external_reference = v_reference or bo.provider_checkout_id = v_checkout or bo.provider_subscription_id = v_subscription)) then
    v_status := 'quarantined'; v_note := 'environment_mismatch';
  end if;

  update public.payment_events pe set processing_status = v_status, processing_note = v_note,
    matched_order_id = case when v_status <> 'quarantined' then v_order.id else null end
    where pe.id = v_id;
  -- No grant/renewal side effects here: commercial processing is phase 3.
  return jsonb_build_object('recorded', true, 'event_id', v_id, 'environment', p_environment,
    'processing_status', v_status, 'matched', v_order.id is not null and v_status <> 'quarantined');
end;
$$;
revoke all on function public.record_asaas_event(text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.record_asaas_event(text, text, text, jsonb) to service_role;

create or replace view public.billing_environment_inventory as
select 'orders'::text as record_type, bo.billing_environment, count(*) as total from public.billing_orders bo group by bo.billing_environment
union all select 'subscriptions', s.billing_environment, count(*) from public.subscriptions s where s.provider = 'asaas' group by s.billing_environment
union all select 'events', pe.billing_environment, count(*) from public.payment_events pe where pe.provider = 'asaas' group by pe.billing_environment
union all select 'grants', coalesce(e.billing_environment, 'manual'), count(*) from public.entitlements e group by coalesce(e.billing_environment, 'manual');
revoke all on public.billing_environment_inventory from public, anon, authenticated;
grant select on public.billing_environment_inventory to service_role;
