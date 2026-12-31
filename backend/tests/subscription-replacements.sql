insert into auth.users(id,email) values('91000000-0000-4000-8000-000000000001','replacement@example.test'),('91000000-0000-4000-8000-000000000002','other-replacement@example.test');
insert into app_users(id,email) select id,email from auth.users where id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002') on conflict do nothing;
do $test$
declare uid uuid:='91000000-0000-4000-8000-000000000001';oid uuid:='91000000-0000-4000-8000-000000000010';n integer;tasks jsonb;
begin
 if has_function_privilege('authenticated','public.pending_subscription_replacements(text)','execute') then raise exception 'Public replacement reader';end if;
 insert into subscriptions(user_id,provider,billing_environment,provider_subscription_id,plan_code,status,current_period_end)
 values(uid,'asaas','production','sub_replace_old','ori_plus_monthly','ACTIVE','2027-02-15T03:00Z'),
 ('91000000-0000-4000-8000-000000000002','asaas','production','sub_replace_foreign','ori_plus_monthly','ACTIVE','2027-02-15T03:00Z');
 insert into commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,plan_code,starts_at,ends_at)
 values(uid,'spread:ori-mirror','subscription','asaas','production','payment:old_replace','ori_plus_monthly','2027-01-15T03:00Z','2027-02-15T03:00Z');
 insert into billing_orders(id,user_id,provider,billing_environment,plan_code,amount_cents,status,external_reference,provider_subscription_id,contract_snapshot)
 values(oid,uid,'asaas','production','ori_plus_semiannual',10990,'pending','replacement:fixture','sub_replace_new',
 '{"replacesSubscriptions":["sub_replace_old","sub_replace_foreign","sub_replace_new"]}');
 if public.pending_subscription_replacements('production')::text like '%sub_replace_old%' then raise exception 'Canceled before payment';end if;
 update billing_orders set status='paid',paid_at='2027-01-20T12:00Z' where id=oid;
 if public.pending_subscription_replacements('production')::text like '%sub_replace_old%' then raise exception 'Canceled without verified payment';end if;
 insert into subscription_payments(order_id,user_id,billing_environment,provider_payment_id,provider_subscription_id,amount_cents,period_start,period_end,confirmed_at,status)
 values(oid,uid,'production','pay_replace','sub_replace_new',10990,'2027-01-20T03:00Z','2027-07-20T03:00Z','2027-01-20T12:00Z','paid');
 tasks:=public.pending_subscription_replacements('production');
 select count(*) into n from jsonb_array_elements(tasks) x where x->>'replacement_order_id'=oid::text;
 if n<>1 or tasks::text like '%sub_replace_foreign%' then raise exception 'Ownership or payment gate failure: %',tasks;end if;
 if public.pending_subscription_replacements('sandbox')::text like '%sub_replace_old%' then raise exception 'Cross environment cancellation';end if;
 perform public.mark_verified_subscription_canceled('production',uid,'sub_replace_old');
 if public.pending_subscription_replacements('production')::text like '%sub_replace_old%' then raise exception 'Cancellation not idempotent';end if;
 if not exists(select 1 from commercial_benefit_grants where user_id=uid and source_reference='payment:old_replace' and revoked_at is null and ends_at='2027-02-15T03:00Z') then raise exception 'Lost paid coverage';end if;
 if (select status from subscriptions where provider_subscription_id='sub_replace_foreign')<>'ACTIVE' then raise exception 'Other account changed';end if;
end $test$;

-- Regression: old cancellation arrives last, but the new paid plan is current.
create or replace function public.commercial_now() returns timestamptz language sql stable as $$select '2027-01-20T15:00Z'::timestamptz$$;
do $priority$
declare uid uuid:='91000000-0000-4000-8000-000000000001';oid uuid:='91000000-0000-4000-8000-000000000010';r jsonb;
begin
 insert into subscriptions(user_id,provider,billing_environment,provider_subscription_id,commercial_order_id,plan_code,status,current_period_start,current_period_end,updated_at)
 values(uid,'asaas','production','sub_replace_new',oid,'ori_plus_semiannual','ACTIVE','2027-01-20T03:00Z','2027-07-20T03:00Z','2027-01-20T12:00Z');
 update subscriptions set commercial_order_id=oid,updated_at='2027-01-20T13:00Z' where provider_subscription_id='sub_replace_old';
 insert into commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,plan_code,starts_at,ends_at)
 values(uid,'spread:ori-mirror','subscription','asaas','production','payment:pay_replace','ori_plus_semiannual','2027-01-20T03:00Z','2027-07-20T03:00Z');
 perform set_config('request.jwt.claim.sub',uid::text,true);
 r:=get_commercial_billing_status();
 if r->'subscription'->>'plan_code'<>'ori_plus_semiannual' or (r->'subscription'->>'cancel_at_period_end')::boolean then raise exception 'Old renewal masks paid upgrade: %',r;end if;
 -- Refunded higher plan must no longer mask remaining paid monthly coverage.
 update subscriptions set updated_at='2027-01-20T14:00Z',cancel_at_period_end=true where provider_subscription_id='sub_replace_new';
 update subscription_payments set status='refunded' where provider_payment_id='pay_replace';
 update commercial_benefit_grants set revoked_at=now() where source_reference='payment:pay_replace';
 insert into subscription_payments(order_id,user_id,billing_environment,provider_payment_id,provider_subscription_id,amount_cents,period_start,period_end,confirmed_at,status)
 values(oid,uid,'production','pay_old_priority','sub_replace_old',2027,'2027-01-15T03:00Z','2027-02-15T03:00Z','2027-01-15T12:00Z','paid');
 insert into commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,plan_code,starts_at,ends_at)
 values(uid,'spread:ori-mirror','subscription','asaas','production','payment:pay_old_priority','ori_plus_monthly','2027-01-15T03:00Z','2027-02-15T03:00Z');
 r:=get_commercial_billing_status();
 if r->'subscription'->>'plan_code'<>'ori_plus_monthly' then raise exception 'Refunded plan masks paid coverage: %',r;end if;
end $priority$;
