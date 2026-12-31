-- Trinca only: run in SQL Editor. Never expose this listing to app clients.
select r.id as protocol,r.billing_environment,u.email,r.amount_cents,r.status,
 r.requested_at,r.withdrawal_deadline,r.renewal_stopped,r.completed_at,
 r.last_error_code,r.reason,r.notification_sent_at,r.notification_error
from public.billing_refund_requests r
join public.app_users u on u.id=r.user_id
order by r.requested_at desc
limit 100;

-- Cases requiring Trinca follow-up. Processing flags never prove a refund:
-- verify the payment in the matching Asaas environment before any resolution.
select id as protocol,billing_environment,provider_payment_id,provider_subscription_id,
 status,last_error_code,requested_at,dispatch_started_at,reason
from public.billing_refund_requests
where status='review' or (status in ('requested','submitted') and requested_at<now()-interval '1 hour')
order by requested_at;
