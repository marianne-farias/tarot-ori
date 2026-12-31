-- Cancel previous renewals only after a verified paid replacement. No coverage
-- grants or saved content are removed. Outstanding work is inferred for retry.
create or replace function public.pending_subscription_replacements(p_environment text)
returns jsonb language sql stable security definer set search_path=public as $$
 with candidates as (
  select distinct on (previous.provider_subscription_id)
   previous.user_id,previous.provider_subscription_id,
   o.provider_subscription_id as replacement_subscription_id,o.id as replacement_order_id
  from public.billing_orders o
  cross join lateral jsonb_array_elements_text(
   case when jsonb_typeof(o.contract_snapshot->'replacesSubscriptions')='array'
    then o.contract_snapshot->'replacesSubscriptions' else '[]'::jsonb end) wanted(id)
  join public.subscriptions previous on previous.provider_subscription_id=wanted.id
   and previous.user_id=o.user_id and previous.provider='asaas'
   and previous.billing_environment=o.billing_environment
  where p_environment in ('sandbox','production') and o.billing_environment=p_environment
   and o.provider='asaas' and o.status='paid' and o.provider_subscription_id is not null
   and previous.provider_subscription_id<>o.provider_subscription_id
   and not previous.cancel_at_period_end and previous.status not in ('INACTIVE','DELETED','CANCELED')
   and exists(select 1 from public.subscription_payments p where p.order_id=o.id
    and p.user_id=o.user_id and p.billing_environment=o.billing_environment
    and p.provider_subscription_id=o.provider_subscription_id and p.status='paid')
  order by previous.provider_subscription_id,o.paid_at desc nulls last,o.created_at desc
  limit 20
 ) select coalesce(jsonb_agg(to_jsonb(candidates)),'[]'::jsonb) from candidates;
$$;
revoke all on function public.pending_subscription_replacements(text) from public,anon,authenticated;
grant execute on function public.pending_subscription_replacements(text) to service_role;
