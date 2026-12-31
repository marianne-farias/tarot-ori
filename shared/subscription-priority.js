// The most recently updated row can be a previous renewal being canceled.
// Rank only subscriptions with verified, current paid coverage.
export const subscriptionPrioritySql=`
 cross join lateral(select exists(select 1 from public.subscription_payments p
  where p.user_id=s.user_id and p.billing_environment=s.billing_environment
  and p.provider_subscription_id=s.provider_subscription_id and p.status='paid'
  and p.period_start<=public.commercial_now() and p.period_end>public.commercial_now()
  and exists(select 1 from public.commercial_benefit_grants g where g.user_id=p.user_id
   and g.billing_environment=p.billing_environment and g.provider='asaas' and g.source='subscription'
   and g.source_reference='payment:'||p.provider_payment_id and g.revoked_at is null)
 ) as covered)c`;
export const subscriptionPriorityOrderSql=`c.covered desc,
 case when c.covered then case s.plan_code when 'ori_plus_annual' then 3
 when 'ori_plus_semiannual' then 2 when 'ori_plus_monthly' then 1 else 0 end else 0 end desc,
 s.updated_at desc`;
