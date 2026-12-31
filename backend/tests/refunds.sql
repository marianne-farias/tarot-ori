insert into auth.users(id,email) values('92000000-0000-4000-8000-000000000001','refund@example.test'),('92000000-0000-4000-8000-000000000002','other-refund@example.test');
insert into app_users(id,email) select id,email from auth.users where id in ('92000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000002') on conflict do nothing;
do $test$
declare uid uuid:='92000000-0000-4000-8000-000000000001';oid uuid:='92000000-0000-4000-8000-000000000010';r jsonb;r2 jsonb;t jsonb;g uuid;unit_id uuid:='92000000-0000-4000-8000-000000000020';
begin
 if has_table_privilege('authenticated','public.billing_refund_requests','insert') or has_function_privilege('authenticated','public.request_billing_refund(uuid,text,text,text)','execute') then raise exception 'Refund privilege leak';end if;
 insert into billing_orders(id,user_id,provider,billing_environment,plan_code,amount_cents,status,external_reference,created_at)
 values(oid,uid,'asaas','sandbox','ori_plus_semiannual',10990,'paid','refund:fixture',now()-interval '1 day');
 insert into subscription_payments(order_id,user_id,billing_environment,provider_payment_id,provider_subscription_id,amount_cents,period_start,period_end,confirmed_at,status,created_at)
 values(oid,uid,'sandbox','pay_refund_fixture','sub_refund_fixture',10990,now()-interval '1 day',now()+interval '6 months',now()-interval '1 day','paid',now()-interval '1 day');
 begin
  perform request_billing_refund('92000000-0000-4000-8000-000000000002','sandbox','pay_refund_fixture','');raise exception 'Foreign refund accepted';
 exception when raise_exception then if sqlerrm<>'refund_payment_not_found' then raise;end if;end;
 begin
  perform request_billing_refund(uid,'production','pay_refund_fixture','');raise exception 'Environment crossed';
 exception when raise_exception then if sqlerrm<>'refund_payment_not_found' then raise;end if;end;
 r:=request_billing_refund(uid,'sandbox','pay_refund_fixture','');
 r2:=request_billing_refund(uid,'sandbox','pay_refund_fixture','duplicate');
 if r->>'id'<>r2->>'id' or r->>'status'<>'requested' then raise exception 'Receipt not idempotent: %',r;end if;
 if (select count(*) from customer_billing_emails where user_id=uid and kind='refund_received')<>1 then raise exception 'Duplicate receipt email';end if;
 if (select count(*) from customer_billing_emails where user_id=uid and kind='payment_confirmed')<>1 then raise exception 'Missing payment email';end if;
 -- No use counter or consumed reading is consulted to deny withdrawal.
 if jsonb_array_length(list_billing_refunds(uid,'sandbox'))<>1 then raise exception 'Payment list mismatch';end if;
 t:=claim_billing_refund('sandbox');
 if t->>'id'<>r->>'id' then raise exception 'Claim missing';end if;
 if claim_billing_refund('sandbox') is not null then raise exception 'Double lease';end if;
 if update_billing_refund('production',(r->>'id')::uuid,(t->>'lease_token')::uuid,'completed',true,true,null,true) then raise exception 'Lease crossed environment';end if;
 if not update_billing_refund('sandbox',(r->>'id')::uuid,(t->>'lease_token')::uuid,'submitted',true,true,null,true) then raise exception 'Lease update failed';end if;
 if (select status from subscription_payments where provider_payment_id='pay_refund_fixture')<>'paid' then raise exception 'Receipt falsely revoked payment';end if;
 -- A late request remains accepted for support, without automatic refund.
 delete from billing_refund_requests where id=(r->>'id')::uuid;
 update billing_orders set created_at=now()-interval '20 days' where id=oid;
 update subscription_payments set confirmed_at=now()-interval '20 days',created_at=now()-interval '20 days' where order_id=oid;
 r:=request_billing_refund(uid,'sandbox','pay_refund_fixture','Falha no serviço');
 if r->>'status'<>'review' then raise exception 'Late support request rejected or automatic';end if;
 -- Later delivery wins over old checkout/confirmation dates.
 delete from billing_refund_requests where id=(r->>'id')::uuid;
 update subscription_payments set created_at=now() where order_id=oid;
 r:=request_billing_refund(uid,'sandbox','pay_refund_fixture','');
 if r->>'status'<>'requested' then raise exception 'Delivery window incorrectly shortened';end if;
 if not exists(select 1 from billing_refund_requests where id=(r->>'id')::uuid
  and withdrawal_deadline=(((now() at time zone 'America/Sao_Paulo')::date+8)::timestamp at time zone 'America/Sao_Paulo')) then raise exception 'Calendar deadline mismatch';end if;
 -- Exact purchased benefit consumed: support, without automatic rejection.
 insert into unit_purchase_orders(id,user_id,billing_environment,product_code,price_id,catalog_version,amount_cents,request_key,external_reference,provider_payment_id,status)
 values(unit_id,uid,'sandbox','spread:ori-mirror','test','test',790,gen_random_uuid(),'refund-unit-test','pay_used_refund','paid');
 insert into commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,quantity,starts_at,ends_at)
 values(uid,'spread:ori-mirror','one_time_purchase','asaas','sandbox','unit-payment:pay_used_refund',1,now(),'infinity') returning id into g;
 insert into commercial_benefit_usage(user_id,product_code,grant_id,access_source,bucket,window_start,window_end,subject_kind,subject_id,request_key,status)
 values(uid,'spread:ori-mirror',g,'one_time_purchase','test',now(),'infinity','reading',gen_random_uuid(),'used-refund','consumed');
 r:=request_billing_refund(uid,'sandbox','pay_used_refund','Preciso de atendimento');
 if r->>'status'<>'review' then raise exception 'Consumed unit not routed to support';end if;
 if not exists(select 1 from jsonb_array_elements(list_billing_refunds(uid,'sandbox')) x where x->>'paymentId'='pay_used_refund' and (x->>'used')::boolean and not (x->>'automatic')::boolean) then raise exception 'Used view mismatch';end if;
 t:=claim_refund_notification('sandbox');
 if t->>'customer_email'<>'refund@example.test' or t->>'id'<>r->>'id' then raise exception 'Support email owner mismatch';end if;
 if claim_refund_notification('sandbox') is not null then raise exception 'Notification double lease';end if;
 if not finish_refund_notification('sandbox',(r->>'id')::uuid,(t->>'notification_lease')::uuid,'test-mail-id',null) then raise exception 'Notification completion failed';end if;
 if claim_refund_notification('sandbox') is not null then raise exception 'Duplicate support notification';end if;
 update subscription_payments set status='refunded' where order_id=oid;
 update subscription_payments set status='refunded' where order_id=oid;
 if (select count(*) from customer_billing_emails where user_id=uid and kind='refund_confirmed')<>1 then raise exception 'Refund email missing or duplicated';end if;
 insert into subscriptions(user_id,provider,billing_environment,provider_subscription_id,plan_code,status,current_period_end)
 values(uid,'asaas','sandbox','sub_refund_fixture','ori_plus_semiannual','ACTIVE',now()+interval '6 months');
 perform mark_verified_subscription_canceled('sandbox',uid,'sub_refund_fixture');
 perform mark_verified_subscription_canceled('sandbox',uid,'sub_refund_fixture');
 if (select count(*) from customer_billing_emails where user_id=uid and kind='renewal_canceled')<>1 then raise exception 'Renewal email missing or duplicated';end if;
 if has_table_privilege('authenticated','public.customer_billing_emails','select') then raise exception 'Customer email leak';end if;
 t:=claim_customer_billing_email('sandbox');
 if t->>'customer_email'<>'refund@example.test' then raise exception 'Customer recipient mismatch';end if;
 if not finish_customer_billing_email('sandbox',(t->>'id')::uuid,(t->>'lease_token')::uuid,'customer-mail-id',null) then raise exception 'Customer email completion failed';end if;
end $test$;
