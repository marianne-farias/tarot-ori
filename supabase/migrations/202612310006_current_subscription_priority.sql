-- Commercial branch; validate locally. Never select an old canceled row just
-- because its cancellation webhook arrived after the new payment confirmation.
create or replace function public.get_commercial_billing_status()
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_user uuid:=auth.uid();v_sub public.subscriptions%rowtype;v_ent jsonb;v_end timestamptz;
begin
 if v_user is null then raise exception 'unauthenticated' using errcode='P0001';end if;
 select to_jsonb(e) into v_ent from public.entitlements e where e.user_id=v_user and e.feature='journey_ai'
  and e.source<>'asaas' and e.status in ('active','trialing') and (e.paid_through_at is null or e.paid_through_at>public.commercial_now());
 select s.* into v_sub from public.subscriptions s
 cross join lateral(select exists(select 1 from public.subscription_payments p
  where p.user_id=s.user_id and p.billing_environment=s.billing_environment
  and p.provider_subscription_id=s.provider_subscription_id and p.status='paid'
  and p.period_start<=public.commercial_now() and p.period_end>public.commercial_now()
  and exists(select 1 from public.commercial_benefit_grants g where g.user_id=p.user_id
   and g.billing_environment=p.billing_environment and g.provider='asaas' and g.source='subscription'
   and g.source_reference='payment:'||p.provider_payment_id and g.revoked_at is null)
 ) as covered)c
 where s.user_id=v_user and s.provider='asaas' and s.billing_environment='production' and s.commercial_order_id is not null
 order by c.covered desc,case when c.covered then case s.plan_code when 'ori_plus_annual' then 3
  when 'ori_plus_semiannual' then 2 when 'ori_plus_monthly' then 1 else 0 end else 0 end desc,s.updated_at desc limit 1;
 v_end:=public.commercial_paid_through(v_user,'production');
 if v_ent is null and v_end is not null then v_ent:=jsonb_build_object('source','asaas','billing_environment','production',
  'status','active','paid_through_at',v_end);end if;
 return jsonb_build_object('entitlement',v_ent,'subscription',case when v_sub.id is null then null else
  jsonb_build_object('plan_code',v_sub.plan_code,'status',v_sub.status,'current_period_start',v_sub.current_period_start,
   'current_period_end',v_sub.current_period_end,'cancel_at_period_end',v_sub.cancel_at_period_end,'billing_environment',v_sub.billing_environment) end);
end;$$;
revoke all on function public.get_commercial_billing_status() from public,anon,authenticated;
grant execute on function public.get_commercial_billing_status() to authenticated;
