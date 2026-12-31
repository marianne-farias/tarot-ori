do $test$
declare v_result jsonb; v_payload jsonb; v_count integer;
begin
  if exists (select 1 from original_grants g where not exists
    (select 1 from public.entitlements e where to_jsonb(e)-'billing_environment'=g.snapshot)) then
    raise exception 'Legacy or manual grant content changed';
  end if;
  if (select count(*) from public.billing_orders where amount_cents=2490)<>2 then raise exception 'Legacy prices changed'; end if;
  if (select billing_environment from public.billing_orders where external_reference='order:legacy-sandbox')<>'sandbox' then raise exception 'Sandbox not classified'; end if;
  if (select billing_environment from public.billing_orders where external_reference='order:legacy-unknown')<>'legacy' then raise exception 'Unknown data treated as official'; end if;
  if public.is_official_billing_source('asaas','sandbox') or public.is_official_billing_source('asaas','legacy') then raise exception 'Test grant authorized'; end if;
  if not public.is_official_billing_source('trinca_lifetime',null) or not public.is_official_billing_source('asaas','production') then raise exception 'Official/manual blocked'; end if;
  if has_function_privilege('authenticated','public.record_asaas_event(text,text,text,jsonb)','execute') then raise exception 'Client can record financial event'; end if;
  if has_table_privilege('authenticated','public.billing_environment_inventory','select') then raise exception 'Inventory exposed to client'; end if;
  if strpos(pg_get_functiondef('public.admit_journey_question(text,uuid[],text,text)'::regprocedure),'is_official_billing_source')=0 then raise exception 'Question gate not protected'; end if;
  if strpos(pg_get_functiondef('public.request_journey_report(text,text)'::regprocedure),'is_official_billing_source')=0 then raise exception 'Report gate not protected'; end if;
  begin
    perform public.process_asaas_event('old','PAYMENT_CONFIRMED','{}');
    raise exception 'Unscoped RPC was accepted';
  exception when sqlstate 'P0017' then null; end;

  -- Identical provider IDs can exist independently in the two environments.
  insert into public.billing_orders(id,user_id,provider,billing_environment,plan_code,amount_cents,status,external_reference,provider_checkout_id,provider_subscription_id)
    values ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002','asaas','production','ori_plus_semiannual',10990,'pending','order:production:test','same-checkout','sub_same');
  insert into public.subscriptions(user_id,provider,billing_environment,provider_subscription_id,status)
    values ('10000000-0000-4000-8000-000000000002','asaas','production','sub_same','ACTIVE');
  v_payload := '{"id":"evt_same","event":"CHECKOUT_PAID","checkout":{"id":"same-checkout"},"environment":"production"}';
  v_result := public.record_asaas_event('sandbox','evt_same','CHECKOUT_PAID',v_payload);
  if v_result->>'environment'<>'sandbox' or (v_result->>'matched')::boolean is not true then raise exception 'Payload spoofed environment'; end if;
  v_result := public.record_asaas_event('production','evt_same','CHECKOUT_PAID',v_payload);
  if v_result->>'environment'<>'production' then raise exception 'Official event namespace broken'; end if;
  v_result := public.record_asaas_event('sandbox','evt_same','CHECKOUT_PAID',v_payload);
  if (v_result->>'duplicate')::boolean is not true then raise exception 'Duplicate was not suppressed'; end if;
  if (select count(*) from public.payment_events where provider_event_id='evt_same')<>2 then raise exception 'Environment event collision'; end if;
  if (select status from public.billing_orders where external_reference='order:production:test')<>'pending' then raise exception 'Ingestion performed commercial processing'; end if;

  v_payload := '{"id":"evt_cross","event":"CHECKOUT_PAID","checkout":{"id":"unknown-checkout"}}';
  v_result := public.record_asaas_event('production','evt_cross','CHECKOUT_PAID',v_payload);
  if v_result->>'processing_status'<>'quarantined' then raise exception 'Cross environment not quarantined'; end if;
  v_payload := '{"id":"evt_customer","event":"PAYMENT_CONFIRMED","payment":{"customer":"cus_same"}}';
  v_result := public.record_asaas_event('production','evt_customer','PAYMENT_CONFIRMED',v_payload);
  if (v_result->>'matched')::boolean is not false then raise exception 'Customer fallback still exists'; end if;
  v_payload := '{"id":"evt_conflict","event":"CHECKOUT_PAID","checkout":{"id":"same-checkout","externalReference":"order:someone-else"}}';
  v_result := public.record_asaas_event('production','evt_conflict','CHECKOUT_PAID',v_payload);
  if v_result->>'processing_status'<>'quarantined' then raise exception 'Conflicting identity not quarantined'; end if;
  begin
    perform public.record_asaas_event('legacy','bad','CHECKOUT_PAID','{"id":"bad","event":"CHECKOUT_PAID"}');
    raise exception 'Untrusted environment accepted';
  exception when sqlstate 'P0017' then null; end;
  begin
    perform public.record_asaas_event('production','mismatch','CHECKOUT_PAID','{"id":"different","event":"CHECKOUT_PAID"}');
    raise exception 'Contradictory payload accepted';
  exception when sqlstate 'P0017' then null; end;
  if exists(select 1 from public.entitlements where user_id='10000000-0000-4000-8000-000000000002' and billing_environment='production') then
    raise exception 'Sandbox released official access';
  end if;
end;
$test$;

grant select on public.entitlements, public.subscriptions, public.billing_orders to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $rls$
begin
  if exists(select 1 from public.entitlements) then raise exception 'Sandbox grant visible as official'; end if;
  if (select count(*) from public.subscriptions)<>1 then raise exception 'Subscription environment RLS failed'; end if;
  if (select count(*) from public.billing_orders)<>1 then raise exception 'Order environment RLS failed'; end if;
  begin
    perform public.admit_journey_question('Pergunta de teste','{}','test-environment-key',null);
    raise exception 'Sandbox passed question admission';
  exception when sqlstate 'P0010' then null; end;
end;
$rls$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $manual$
begin
  if (select count(*) from public.entitlements)<>1 then raise exception 'Manual grant not preserved'; end if;
  if exists(select 1 from public.subscriptions) then raise exception 'Cross user subscription leaked'; end if;
end;
$manual$;
reset role;
select 'billing environment isolation: all database checks passed' as result;
