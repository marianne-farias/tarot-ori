create or replace function public.commercial_now() returns timestamptz language sql stable as $$select '2027-01-20 12:00-03'::timestamptz$$;
insert into auth.users(id,email) values('10000000-0000-4000-8000-000000000001','subscriber@example.test'),('10000000-0000-4000-8000-000000000002','manual@example.test');
insert into public.entitlements(user_id,feature,status,paid_through_at,source) values('10000000-0000-4000-8000-000000000002','journey_ai','active',null,'trinca_lifetime');
insert into public.billing_orders(id,user_id,provider,billing_environment,plan_code,amount_cents,status,external_reference,provider_checkout_id,contract_snapshot)
select ('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 case when n=3 then '10000000-0000-4000-8000-000000000002'::uuid else '10000000-0000-4000-8000-000000000001'::uuid end,
 'asaas',case when n=2 then 'sandbox' else 'production' end,'ori_plus_monthly',2027,'pending','order:test-'||n,'checkout-'||n,
 '{"version":1,"planCode":"ori_plus_monthly","cycle":"MONTHLY","intervalMonths":1,"currency":"BRL","amountCents":2027,"regularAmountCents":2790,"promotionCode":"launch_2027","promotionEndsAt":"2027-02-01T03:00Z","monthlyProtectionEndsAt":"2028-01-01T03:00Z","confirmationPricePolicy":"confirmation_date"}'::jsonb
 from generate_series(1,4)n;
do $test$
declare fact jsonb; result jsonb; n integer; old_end timestamptz;
begin
 if has_function_privilege('authenticated','public.apply_verified_subscription_event(text,text,jsonb)','execute') then raise exception 'Public financial writer';end if;
 fact:='{"id":"pay_first","subscriptionId":"sub_one","cycle":"MONTHLY","status":"CONFIRMED","subscriptionStatus":"ACTIVE","billingType":"CREDIT_CARD","amountCents":2027,"checkoutId":"checkout-1","periodStart":"2027-01-15T03:00Z","periodEnd":"2027-02-15T03:00Z","confirmedAt":"2027-01-15T12:00Z"}';
 perform public.record_asaas_event('production','evt_first','PAYMENT_CONFIRMED','{"id":"evt_first","event":"PAYMENT_CONFIRMED","payment":{"id":"pay_first","checkoutSession":"checkout-1"}}');
 result:=public.apply_verified_subscription_event('production','evt_first',fact);
 if result->>'granted'<>'true' then raise exception 'No paid access: %',result;end if;
 if not (public.resolve_commercial_benefit('10000000-0000-4000-8000-000000000001','spread:ori-mirror')->>'allowed')::boolean then raise exception 'Paid subscriber denied';end if;
 select count(*) into n from public.commercial_benefit_grants;
 perform public.record_asaas_event('production','evt_received','PAYMENT_RECEIVED','{"id":"evt_received","event":"PAYMENT_RECEIVED","payment":{"id":"pay_first","subscription":"sub_one"}}');
 perform public.apply_verified_subscription_event('production','evt_received',fact||'{"status":"RECEIVED"}');
 if (select count(*) from public.commercial_benefit_grants)<>n or (select count(*) from public.subscription_payments)<>1 then raise exception 'Duplicate payment extended access';end if;
 perform public.record_asaas_event('production','evt_renew','PAYMENT_CONFIRMED','{"id":"evt_renew","event":"PAYMENT_CONFIRMED","payment":{"id":"pay_renew","subscription":"sub_one"}}');
 perform public.apply_verified_subscription_event('production','evt_renew',fact||'{"id":"pay_renew","periodStart":"2027-02-15T03:00Z","periodEnd":"2027-03-15T03:00Z","confirmedAt":"2027-02-15T12:00Z"}');
 if (select current_period_end from public.subscriptions where provider_subscription_id='sub_one')<>'2027-03-15T03:00Z'::timestamptz then raise exception 'Renewal failed';end if;
 perform public.record_asaas_event('production','evt_cancel','SUBSCRIPTION_DELETED','{"id":"evt_cancel","event":"SUBSCRIPTION_DELETED","subscription":{"id":"sub_one"}}');
 perform public.apply_verified_subscription_event('production','evt_cancel','{"subscriptionId":"sub_one","cycle":"MONTHLY","subscriptionStatus":"DELETED"}');
 if not (select cancel_at_period_end from public.subscriptions where provider_subscription_id='sub_one') then raise exception 'Not canceled';end if;
 if not (public.resolve_commercial_benefit('10000000-0000-4000-8000-000000000001','spread:ori-mirror')->>'allowed')::boolean then raise exception 'Cancel erased paid access';end if;
 -- Sandbox remains isolated even with valid payment facts.
 perform public.record_asaas_event('sandbox','evt_sandbox','PAYMENT_CONFIRMED','{"id":"evt_sandbox","event":"PAYMENT_CONFIRMED","payment":{"id":"pay_sandbox","checkoutSession":"checkout-2"}}');
 perform public.apply_verified_subscription_event('sandbox','evt_sandbox',fact||'{"id":"pay_sandbox","subscriptionId":"sub_sandbox","checkoutId":"checkout-2"}');
 if exists(select 1 from public.entitlements where billing_environment='sandbox') then raise exception 'Sandbox overwrote official entitlement';end if;
 perform public.record_asaas_event('production','evt_manual','PAYMENT_CONFIRMED','{"id":"evt_manual","event":"PAYMENT_CONFIRMED","payment":{"id":"pay_manual","checkoutSession":"checkout-3"}}');
 perform public.apply_verified_subscription_event('production','evt_manual',fact||'{"id":"pay_manual","subscriptionId":"sub_manual","checkoutId":"checkout-3"}');
 if (select source from public.entitlements where user_id='10000000-0000-4000-8000-000000000002')<>'trinca_lifetime' then raise exception 'Manual grant overwritten';end if;
 -- Confirmation after the offer expired is held, without silently charging a difference.
 perform public.record_asaas_event('production','evt_late','PAYMENT_CONFIRMED','{"id":"evt_late","event":"PAYMENT_CONFIRMED","payment":{"id":"pay_late","checkoutSession":"checkout-4"}}');
 result:=public.apply_verified_subscription_event('production','evt_late',fact||'{"id":"pay_late","subscriptionId":"sub_late","checkoutId":"checkout-4","confirmedAt":"2027-02-01T12:00Z"}');
 if result->>'reason'<>'promotion_expired_before_confirmation' then raise exception 'Late promo accepted: %',result;end if;
 -- Expired periods fall back to Free without deleting any records.
 execute $clock$create or replace function public.commercial_now() returns timestamptz language sql stable as $$select '2027-04-01 12:00-03'::timestamptz$$$clock$;
 if (public.resolve_commercial_benefit('10000000-0000-4000-8000-000000000001','spread:ori-mirror')->>'allowed')::boolean then raise exception 'Expired period authorized';end if;
 if (public.resolve_commercial_benefit('10000000-0000-4000-8000-000000000001','journey:monthly')->>'source')<>'free' then raise exception 'Free monthly lost';end if;
end;$test$;
select 'subscription lifecycle: all checks passed' as result;
