-- Read-only review, AFTER the environment migration is eventually applied.
-- No email addresses, provider payloads or personal reading text are returned.
select record_type, billing_environment, total
from public.billing_environment_inventory
order by record_type, billing_environment;

select bo.id, bo.user_id, bo.plan_code, bo.status, bo.created_at,
  bo.provider_checkout_id is not null as has_checkout,
  bo.provider_subscription_id is not null as has_subscription
from public.billing_orders bo
where bo.billing_environment = 'legacy'
order by bo.created_at;

select pe.billing_environment, pe.processing_status, pe.processing_note, count(*) as total
from public.payment_events pe
where pe.provider = 'asaas'
group by pe.billing_environment, pe.processing_status, pe.processing_note
order by pe.billing_environment, pe.processing_status;

select e.user_id, e.feature, e.status, e.source, e.paid_through_at
from public.entitlements e
where e.source <> 'asaas'
order by e.user_id, e.feature;
