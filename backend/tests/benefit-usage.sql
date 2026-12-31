-- Deterministic clock exists only inside this disposable test database.
create or replace function public.commercial_now() returns timestamptz language sql stable as $$
 select current_setting('test.commercial_now')::timestamptz; $$;
set test.commercial_now='2027-01-15 12:00:00-03';
create schema if not exists extensions;
alter extension pgcrypto set schema extensions;
insert into auth.users(id,email) values('10000000-0000-4000-8000-000000000001','benefits@example.test');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
insert into public.consents(user_id,purpose,policy_version,granted_at) values(auth.uid(),'journey_ai','journey-ai-v1',now());
insert into public.diary_entries(user_id,type,title,body,occurred_at) values
 (auth.uid(),'reflection','One','A reflection','2027-01-02 12:00-03'),
 (auth.uid(),'reflection','Two','Another reflection','2027-01-03 12:00-03'),
 (auth.uid(),'reflection','Three','Third reflection','2027-01-04 12:00-03');
do $test$
declare a jsonb; r record; again record; n integer; g uuid; x uuid; uid uuid:=auth.uid();
begin
 if (select count(*) from public.commercial_benefit_rules)<>14 then raise exception 'Missing rules'; end if;
 if has_function_privilege('authenticated','public.reserve_commercial_benefit(uuid,text,text,text,uuid)','execute') then raise exception 'Client can reserve'; end if;
 if has_table_privilege('authenticated','public.commercial_benefit_grants','insert') then raise exception 'Client can grant'; end if;
 if has_function_privilege('anon','public.get_account_commercial_benefits()','execute') then raise exception 'Anonymous benefits access'; end if;
 if jsonb_array_length(public.get_account_commercial_benefits())<>14 then raise exception 'Incomplete snapshot'; end if;
 if public.get_account_commercial_benefits()::text like '%grantId%' then raise exception 'Internal grant identifiers exposed'; end if;
 if (select starts_at from public.commercial_calendar_window('month','2027-02-01 02:59Z'))<>'2027-01-01 03:00Z'::timestamptz then raise exception 'Wrong timezone'; end if;
 if (select ends_at from public.commercial_calendar_window('month','2027-02-28 12:00Z'))<>'2027-03-01 03:00Z'::timestamptz then raise exception 'Wrong short month'; end if;
 if (select starts_at from public.commercial_calendar_window('week','2027-01-17 12:00Z'))<>'2027-01-11 03:00Z'::timestamptz then raise exception 'Wrong week'; end if;
 a:=public.get_commercial_benefit('journey:monthly');
 if a->>'source'<>'free' then raise exception 'Monthly not free'; end if;
 select * into r from public.request_journey_report('monthly');
 select * into again from public.request_journey_report('monthly');
 if r.report_id is null or r.report_id<>again.report_id then raise exception 'Duplicated report'; end if;
 if (select count(*) from public.commercial_benefit_usage)<>1 then raise exception 'Duplicated usage'; end if;
 update public.journey_reports set status='failed' where id=r.report_id;
 if (select status from public.commercial_benefit_usage where subject_id=r.report_id)<>'retryable' then raise exception 'Failure consumed'; end if;
 update public.jobs set status='failed' where subject_id=r.report_id;
 perform public.retry_commercial_journey(r.report_id);
 update public.journey_reports set status='completed',output='{"summary":"test"}' where id=r.report_id;
 if (select status from public.commercial_benefit_usage where subject_id=r.report_id)<>'consumed' then raise exception 'Not consumed on success'; end if;
 if public.get_commercial_benefit('journey:monthly',r.report_id)->>'source'<>'existing_content' then raise exception 'Reread blocked'; end if;
 if (public.get_commercial_benefit('journey:monthly')->>'allowed')::boolean then raise exception 'Free used twice'; end if;
 -- Test grants are not official; a purchased balance is untouched by free use.
 insert into public.commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,quantity,starts_at,ends_at)
 values(uid,'journey:monthly','one_time_purchase','asaas','production','purchase',1,'2027-01-01','2028-01-01') returning id into g;
 if public.get_commercial_benefit('journey:monthly')->>'source'<>'one_time_purchase' then raise exception 'Paid fallback missing'; end if;
 perform set_config('test.commercial_now','2027-02-15 12:00-03',false);
 if public.get_commercial_benefit('journey:monthly')->>'source'<>'free' then raise exception 'Monthly not renewed'; end if;
 select count(*) into n from public.commercial_benefit_usage;
 select * into again from public.request_journey_report('monthly');
 if again.status<>'insufficient_data' or (select count(*) from public.commercial_benefit_usage)<>n then raise exception 'Insufficient data charged'; end if;
 if exists(select 1 from public.commercial_benefit_usage where grant_id=g) then raise exception 'Purchased balance consumed before free'; end if;
 insert into public.commercial_benefit_grants(user_id,product_code,source,provider,billing_environment,source_reference,plan_code,starts_at,ends_at)
 values(uid,'spread:ori-mirror','subscription','asaas','sandbox','test-contract','ori_plus_annual','2027-01-01','2028-01-01');
 if (public.get_commercial_benefit('spread:ori-mirror')->>'allowed')::boolean then raise exception 'Sandbox authorized'; end if;
end; $test$;
select 'benefit usage: all checks passed' as result;
