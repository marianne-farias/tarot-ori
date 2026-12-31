insert into auth.users(id,email) values('90000000-0000-4000-8000-000000000001','unit@example.test');
insert into public.app_users(id,email) values('90000000-0000-4000-8000-000000000001','unit@example.test') on conflict do nothing;
do $test$
declare uid uuid:='90000000-0000-4000-8000-000000000001';oid uuid:='90000000-0000-4000-8000-000000000002';
 key uuid:='90000000-0000-4000-8000-000000000003';r jsonb;fact jsonb;g uuid;report uuid;
begin
 if has_function_privilege('authenticated','public.apply_verified_unit_event(text,text,jsonb)','execute') then raise exception 'Public payment writer';end if;
 if has_table_privilege('authenticated','public.unit_purchase_orders','select') then raise exception 'Public order data';end if;
 r:=public.begin_unit_purchase(uid,'production','spread:ori-mirror','quote',790,'test',key,oid);
 if r->>'created'<>'true' then raise exception 'Not created';end if;
 perform public.finish_unit_checkout(oid,'production','ck_unit','https://asaas.com/test','pending');
 r:=public.begin_unit_purchase(uid,'production','spread:ori-mirror','quote',790,'test',gen_random_uuid(),gen_random_uuid());
 if r->>'created'<>'false' or (r->>'orderId')::uuid<>oid then raise exception 'Duplicated checkout';end if;
 if (public.resolve_commercial_benefit(uid,'spread:ori-mirror')->>'allowed')::boolean then raise exception 'Unpaid grant';end if;
 fact:=jsonb_build_object('id','pay_unit','reference','unit:production:'||oid::text,'checkoutId','ck_unit','status','CONFIRMED','billingType','CREDIT_CARD','currency','BRL','amountCents',790);
 perform public.record_asaas_event('production','evt_unit_wrong','PAYMENT_CONFIRMED','{"id":"evt_unit_wrong","event":"PAYMENT_CONFIRMED"}');
 r:=public.apply_verified_unit_event('production','evt_unit_wrong',fact||'{"amountCents":1}');
 if r->>'review'<>'true' then raise exception 'Wrong amount accepted';end if;
 perform public.record_asaas_event('production','evt_unit_paid','PAYMENT_CONFIRMED','{"id":"evt_unit_paid","event":"PAYMENT_CONFIRMED"}');
 r:=public.apply_verified_unit_event('production','evt_unit_paid',fact);
 if r->>'granted'<>'true' then raise exception 'No purchase grant: %',r;end if;
 perform public.apply_verified_unit_event('production','evt_unit_paid',fact);
 perform public.record_asaas_event('production','evt_unit_paid_again','PAYMENT_RECEIVED','{"id":"evt_unit_paid_again","event":"PAYMENT_RECEIVED"}');
 perform public.apply_verified_unit_event('production','evt_unit_paid_again',fact);
 if (select count(*) from public.commercial_benefit_grants where user_id=uid)<>1 then raise exception 'Duplicate grant';end if;
 if public.resolve_commercial_benefit(uid,'spread:ori-mirror')->>'source'<>'one_time_purchase' then raise exception 'Purchase unavailable';end if;
 begin
  perform public.begin_unit_purchase(uid,'production','spread:ori-mirror','quote',790,'test',gen_random_uuid(),gen_random_uuid());
  raise exception 'Purchased balance sold again';
 exception when others then if sqlerrm<>'benefit_already_available' then raise;end if;end;
 -- Reuse existing settlement/reservation semantics with a purchased Journey.
 insert into public.commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,quantity,starts_at,ends_at)
 values(uid,'journey:weekly','one_time_purchase','asaas','production','unit-retry',1,public.commercial_now(),'infinity') returning id into g;
 insert into public.journey_reports(user_id,report_type,status,window_start,window_end,scope_version,source_revision,commercial_product_code)
 values(uid,'weekly','pending','2027-01-01','2027-01-08','unit','unit','journey:weekly') returning id into report;
 perform public.reserve_commercial_benefit(uid,'journey:weekly','unit-retry','journey_report',report);
 update public.journey_reports set status='failed' where id=report;
 if (select status from public.commercial_benefit_usage where subject_id=report)<>'retryable' then raise exception 'Failure consumed purchase';end if;
 perform public.reserve_commercial_benefit(uid,'journey:weekly','unit-retry','journey_report',report);
 update public.journey_reports set status='completed',output='{}' where id=report;
 if (select count(*) from public.commercial_benefit_usage where grant_id=g)<>1 then raise exception 'Retry used twice';end if;
 if public.resolve_commercial_benefit(uid,'journey:weekly',report)->>'source'<>'existing_content' then raise exception 'Reread denied';end if;
 if (public.resolve_commercial_benefit(uid,'journey:weekly')->>'allowed')::boolean then raise exception 'Consumed purchase reused';end if;
 perform public.record_asaas_event('production','evt_unit_dispute','PAYMENT_CHARGEBACK_REQUESTED','{"id":"evt_unit_dispute","event":"PAYMENT_CHARGEBACK_REQUESTED"}');
 perform public.apply_verified_unit_event('production','evt_unit_dispute',fact||'{"status":"CHARGEBACK_REQUESTED"}');
 if (public.resolve_commercial_benefit(uid,'spread:ori-mirror')->>'allowed')::boolean then raise exception 'Dispute did not suspend';end if;
 perform public.record_asaas_event('production','evt_unit_restore','PAYMENT_RECEIVED','{"id":"evt_unit_restore","event":"PAYMENT_RECEIVED"}');
 perform public.apply_verified_unit_event('production','evt_unit_restore',fact);
 if not (public.resolve_commercial_benefit(uid,'spread:ori-mirror')->>'allowed')::boolean then raise exception 'Resolved dispute not restored';end if;
 perform public.record_asaas_event('production','evt_unit_refund','PAYMENT_REFUNDED','{"id":"evt_unit_refund","event":"PAYMENT_REFUNDED"}');
 perform public.apply_verified_unit_event('production','evt_unit_refund',fact||'{"status":"REFUNDED"}');
 perform public.record_asaas_event('production','evt_unit_old_paid','PAYMENT_CONFIRMED','{"id":"evt_unit_old_paid","event":"PAYMENT_CONFIRMED"}');
 perform public.apply_verified_unit_event('production','evt_unit_old_paid',fact);
 if (public.resolve_commercial_benefit(uid,'spread:ori-mirror')->>'allowed')::boolean then raise exception 'Refunded grant resurrected';end if;
 -- Sandbox payment records must not grant official access.
 r:=public.begin_unit_purchase(uid,'sandbox','spread:ori-cross','quote',790,'test',gen_random_uuid(),gen_random_uuid());
 perform public.finish_unit_checkout((r->>'orderId')::uuid,'sandbox','ck_sandbox','https://sandbox.asaas.com/test','pending');
 perform public.record_asaas_event('sandbox','evt_unit_sandbox','PAYMENT_CONFIRMED','{"id":"evt_unit_sandbox","event":"PAYMENT_CONFIRMED"}');
 perform public.apply_verified_unit_event('sandbox','evt_unit_sandbox',fact||jsonb_build_object('id','pay_sandbox','reference',r->>'reference','checkoutId','ck_sandbox'));
 if (public.resolve_commercial_benefit(uid,'spread:ori-cross')->>'allowed')::boolean then raise exception 'Sandbox granted official access';end if;
end;$test$;
