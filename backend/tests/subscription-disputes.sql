begin;
do $test$
declare f jsonb:='{"id":"pay_first","subscriptionId":"sub_one","cycle":"MONTHLY","status":"CONFIRMED","subscriptionStatus":"ACTIVE","billingType":"CREDIT_CARD","amountCents":2027,"checkoutId":"checkout-1","periodStart":"2027-01-15T03:00Z","periodEnd":"2027-02-15T03:00Z","confirmedAt":"2027-01-15T12:00Z"}';r jsonb;
begin
 -- A duplicate original confirmation arriving after renewal cannot reset its price or period.
 perform public.record_asaas_event('production','evt_old_after_renew','PAYMENT_CONFIRMED','{"id":"evt_old_after_renew","event":"PAYMENT_CONFIRMED","payment":{"id":"pay_first","subscription":"sub_one"}}');
 r:=public.apply_verified_subscription_event('production','evt_old_after_renew',f);
 if r->>'granted'<>'true' then raise exception 'Out of order original invoice rejected: %',r;end if;
 perform public.record_asaas_event('production','evt_dispute','PAYMENT_CHARGEBACK_REQUESTED','{"id":"evt_dispute","event":"PAYMENT_CHARGEBACK_REQUESTED","payment":{"id":"pay_first","subscription":"sub_one"}}');
 r:=public.apply_verified_subscription_event('production','evt_dispute',f||'{"status":"CHARGEBACK_REQUESTED","chargebackStatus":"REQUESTED"}');
 if r->>'coverageRemoved'<>'true' then raise exception 'Dispute did not suspend';end if;
 if exists(select 1 from public.commercial_benefit_grants where source_reference='payment:pay_first' and revoked_at is null) then raise exception 'Disputed payment still active';end if;
 if exists(select 1 from public.commercial_benefit_grants where source_reference='payment:pay_renew' and revoked_at is not null) then raise exception 'Other paid period revoked';end if;
 perform public.record_asaas_event('production','evt_restored','PAYMENT_RECEIVED','{"id":"evt_restored","event":"PAYMENT_RECEIVED","payment":{"id":"pay_first","subscription":"sub_one"}}');
 r:=public.apply_verified_subscription_event('production','evt_restored',f||'{"status":"RECEIVED","chargebackStatus":null}');
 if (select status from public.subscription_payments where provider_payment_id='pay_first')<>'paid' then raise exception 'Resolved dispute not restored';end if;
 perform public.record_asaas_event('production','evt_refund_pending','PAYMENT_REFUND_IN_PROGRESS','{"id":"evt_refund_pending","event":"PAYMENT_REFUND_IN_PROGRESS","payment":{"id":"pay_first","subscription":"sub_one"}}');
 perform public.apply_verified_subscription_event('production','evt_refund_pending',f||'{"status":"REFUND_IN_PROGRESS"}');
 perform public.record_asaas_event('production','evt_refunded','PAYMENT_REFUNDED','{"id":"evt_refunded","event":"PAYMENT_REFUNDED","payment":{"id":"pay_first","subscription":"sub_one"}}');
 r:=public.apply_verified_subscription_event('production','evt_refunded',f||'{"status":"REFUNDED"}');
 if r->>'coverageRemoved'<>'true' then raise exception 'Refund still active';end if;
 perform public.record_asaas_event('production','evt_stale_after_refund','PAYMENT_RECEIVED','{"id":"evt_stale_after_refund","event":"PAYMENT_RECEIVED","payment":{"id":"pay_first","subscription":"sub_one"}}');
 r:=public.apply_verified_subscription_event('production','evt_stale_after_refund',f);
 if (select status from public.subscription_payments where provider_payment_id='pay_first')<>'refunded' then raise exception 'Refund resurrected by stale notification';end if;
 if (select source from public.entitlements where user_id='10000000-0000-4000-8000-000000000002')<>'trinca_lifetime' then raise exception 'Manual access changed';end if;
end;$test$;
select 'refund, dispute, restoration and event ordering: all checks passed' as result;
rollback;
