insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','manual@example.test'),
 ('10000000-0000-4000-8000-000000000002','sandbox@example.test'),
 ('10000000-0000-4000-8000-000000000003','legacy@example.test'),
 ('10000000-0000-4000-8000-000000000004','official@example.test');
insert into public.billing_orders(id,user_id,provider,plan_code,amount_cents,status,external_reference,provider_checkout_id,provider_subscription_id,provider_customer_id,checkout_url) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','asaas','ori_plus_monthly',2490,'paid','order:legacy-sandbox','same-checkout','sub_same','cus_same','https://sandbox.asaas.com/checkout/test'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','asaas','ori_plus_monthly',2490,'paid','order:legacy-unknown','unknown-checkout','sub_unknown','cus_same','https://asaas.com/checkout/legacy');
insert into public.subscriptions(user_id,provider,provider_subscription_id,status,current_period_end) values
 ('10000000-0000-4000-8000-000000000002','asaas','sub_same','ACTIVE',now()+interval '1 month'),
 ('10000000-0000-4000-8000-000000000003','asaas','sub_unknown','ACTIVE',now()+interval '1 month');
insert into public.entitlements(user_id,feature,status,paid_through_at,source) values
 ('10000000-0000-4000-8000-000000000001','journey_ai','active',null,'trinca_lifetime'),
 ('10000000-0000-4000-8000-000000000002','journey_ai','active',now()+interval '1 month','asaas'),
 ('10000000-0000-4000-8000-000000000003','journey_ai','active',now()+interval '1 month','asaas');
create temporary table original_grants as select to_jsonb(e) as snapshot from public.entitlements e;
