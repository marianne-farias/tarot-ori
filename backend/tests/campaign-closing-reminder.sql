-- Fixture auth schema is deliberately smaller than Supabase. These columns and
-- all fixtures below live only inside this test transaction, then roll back.
alter table auth.users add column if not exists last_sign_in_at timestamptz;
alter table auth.users add column if not exists deleted_at timestamptz;
alter table auth.users add column if not exists banned_until timestamptz;
alter table auth.users add column if not exists raw_user_meta_data jsonb default '{}';
insert into auth.users(id,email,email_confirmed_at,last_sign_in_at,banned_until)
select ('91000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'closing'||n||'@example.test',
 case when n=2 then null else now() end,case when n=3 then null else now() end,
 case when n=7 then now()+interval '1 day' else null end from generate_series(1,8)n;
insert into public.app_users(id,email,deleted_at)
select id,email,case when email='closing8@example.test' then now() else null end from auth.users where email like 'closing%@example.test'
on conflict(id) do update set deleted_at=excluded.deleted_at;
insert into public.catalog_versions(id,version,status) values('91000000-0000-4000-8000-000000000020','closing-reminder-test','draft');
insert into public.spreads(catalog_version_id,spread_id,name,purpose,occasion,offer,example_question,practice,count)
values('91000000-0000-4000-8000-000000000020','ori-journey','test','','','','','',7);
insert into public.campaigns(slug,status,starts_at,analysis_at,closing_at,ends_at)
values('jornada-2027','active','2026-12-20','2026-12-26','2026-12-30','2027-01-02') on conflict(slug) do nothing;
insert into public.reading_sessions(user_id,catalog_version_id,spread_id,status,draw_state,campaign_slug)
select ('91000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'91000000-0000-4000-8000-000000000020','ori-journey',
 case when n=5 then 'in_progress' else 'completed' end,'{}',case when n=6 then null else 'jornada-2027' end
from generate_series(4,6)n;
select set_config('request.jwt.claim.role','service_role',true);
do $test$
declare r record;d record;total integer;
begin
 if has_function_privilege('authenticated','public.prepare_campaign_closing_reminders()','execute')
  or has_table_privilege('anon','public.campaign_closing_reminder_deliveries','select') then raise exception 'Public access to recipients';end if;
 if not public.campaign_closing_recipient_eligible('91000000-0000-4000-8000-000000000001','closing1@example.test') then raise exception 'New recipient missing';end if;
 if public.campaign_closing_recipient_eligible('91000000-0000-4000-8000-000000000004','closing4@example.test') then raise exception 'Completed closing included';end if;
 if not public.campaign_closing_recipient_eligible('91000000-0000-4000-8000-000000000005','closing5@example.test') then raise exception 'Unfinished closing excluded';end if;
 if not public.campaign_closing_recipient_eligible('91000000-0000-4000-8000-000000000006','closing6@example.test') then raise exception 'Original-app reading excluded recipient';end if;
 if exists(select 1 from auth.users a where a.email in ('closing2@example.test','closing3@example.test','closing7@example.test','closing8@example.test')
  and public.campaign_closing_recipient_eligible(a.id,a.email)) then raise exception 'Unconfirmed, never logged in, banned or deleted included';end if;
 perform public.prepare_campaign_closing_reminders();perform public.prepare_campaign_closing_reminders();
 if (select count(*) from public.campaign_closing_reminder_deliveries where recipient_email like 'closing%@example.test')<>3 then raise exception 'Duplicates or wrong selection';end if;
end;$test$;
-- A closed sending window must reject claims independently of the web panel.
create or replace function public.campaign_closing_reminder_send_open() returns boolean language sql stable security definer as $$select false$$;
do $test$ begin
 begin perform public.claim_campaign_closing_reminder_batch(1);raise exception 'Date restriction bypassed';
 exception when others then if sqlerrm<>'closing_reminder_outside_window' then raise;end if;end;
end;$test$;
create or replace function public.campaign_closing_reminder_send_open() returns boolean language sql stable security definer as $$select true$$;
-- Ignore existing local accounts; only claim the test fixture recipients.
update public.campaign_closing_reminder_deliveries set status='skipped' where recipient_email not like 'closing%@example.test';
do $test$
declare d record;n integer;
begin
 select * into d from public.claim_campaign_closing_reminder_batch(1);
 if d.delivery_id is null then raise exception 'No claim';end if;
 select count(*) into n from public.claim_campaign_closing_reminder_batch(1);if n<>0 then raise exception 'Parallel delivery allowed';end if;
 -- Completion after claim is caught immediately before delivery.
 insert into public.reading_sessions(user_id,catalog_version_id,spread_id,status,draw_state,campaign_slug)
 values(d.user_id,'91000000-0000-4000-8000-000000000020','ori-journey','completed','{}','jornada-2027');
 if public.campaign_closing_delivery_eligible(d.delivery_id) then raise exception 'Finished after claim still eligible';end if;
 if not public.finish_campaign_closing_reminder_delivery(d.delivery_id,'skipped',null,'account_no_longer_eligible') then raise exception 'Could not finish';end if;
 select * into d from public.claim_campaign_closing_reminder_batch(1);
 perform public.finish_campaign_closing_reminder_delivery(d.delivery_id,'unknown',null,'timeout');
 select count(*) into n from public.claim_campaign_closing_reminder_batch(1);if n<>0 then raise exception 'Unknown did not pause';end if;
 perform set_config('request.jwt.claim.role','authenticated',true);
 begin perform public.prepare_campaign_closing_reminders();raise exception 'Role check missing';
 exception when insufficient_privilege then null;end;
end;$test$;
