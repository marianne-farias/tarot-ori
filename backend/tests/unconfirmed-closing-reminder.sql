insert into auth.users(id,email,email_confirmed_at,last_sign_in_at,deleted_at,banned_until,created_at)
select ('92000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'unconfirmed-closing'||n||'@example.test',
 case when n=2 then now() else null end,case when n=3 then now() else null end,
 case when n=4 then now() else null end,case when n=5 then now()+interval '1 day' else null end,
 case when n=6 then timestamptz '2027-01-01 00:00:00-03' else timestamptz '2026-12-30 10:00:00-03' end
from generate_series(1,9)n;
select set_config('request.jwt.claim.role','service_role',true);
do $test$
begin
 if has_function_privilege('authenticated','public.prepare_unconfirmed_closing_reminders()','execute')
  or has_table_privilege('anon','public.unconfirmed_closing_reminder_deliveries','select') then raise exception 'Public recipients';end if;
 if not public.unconfirmed_closing_recipient_eligible('92000000-0000-4000-8000-000000000001','unconfirmed-closing1@example.test') then raise exception 'Missing account without app_users';end if;
 if public.unconfirmed_closing_recipient_eligible('92000000-0000-4000-8000-000000000001','different@example.test') then raise exception 'Wrong email accepted';end if;
 if exists(select 1 from auth.users a where a.email in ('unconfirmed-closing2@example.test','unconfirmed-closing3@example.test',
  'unconfirmed-closing4@example.test','unconfirmed-closing5@example.test','unconfirmed-closing6@example.test')
  and public.unconfirmed_closing_recipient_eligible(a.id,a.email)) then raise exception 'Ineligible account selected';end if;
 perform public.prepare_unconfirmed_closing_reminders();perform public.prepare_unconfirmed_closing_reminders();
 if (select count(*) from public.unconfirmed_closing_reminder_deliveries where recipient_email like 'unconfirmed-closing%@example.test')<>4 then raise exception 'Wrong audience or duplicate';end if;
end;$test$;
create or replace function public.unconfirmed_closing_reminder_send_open() returns boolean language sql stable security definer as $$select false$$;
do $test$ begin
 begin perform public.claim_unconfirmed_closing_reminder_batch(1);raise exception 'Date gate bypassed';
 exception when others then if sqlerrm<>'unconfirmed_closing_reminder_outside_window' then raise;end if;end;
end;$test$;
create or replace function public.unconfirmed_closing_reminder_send_open() returns boolean language sql stable security definer as $$select true$$;
update public.unconfirmed_closing_reminder_deliveries set status='skipped' where recipient_email not like 'unconfirmed-closing%@example.test';
do $test$
declare d record;n integer;
begin
 select * into d from public.claim_unconfirmed_closing_reminder_batch(1);
 if d.delivery_id is null then raise exception 'Missing claim';end if;
 select count(*) into n from public.claim_unconfirmed_closing_reminder_batch(1);if n<>0 then raise exception 'Parallel claim bypass';end if;
 update auth.users set email_confirmed_at=now() where id=d.user_id;
 if public.unconfirmed_closing_delivery_eligible(d.delivery_id) then raise exception 'Confirmed during batch';end if;
 perform public.finish_unconfirmed_closing_reminder_delivery(d.delivery_id,'skipped',null,'account_no_longer_eligible');
 select * into d from public.claim_unconfirmed_closing_reminder_batch(1);
 update auth.users set email='changed@example.test' where id=d.user_id;
 if public.unconfirmed_closing_delivery_eligible(d.delivery_id) then raise exception 'Email changed during batch';end if;
 perform public.finish_unconfirmed_closing_reminder_delivery(d.delivery_id,'skipped',null,'account_no_longer_eligible');
 select * into d from public.claim_unconfirmed_closing_reminder_batch(1);
 perform public.finish_unconfirmed_closing_reminder_delivery(d.delivery_id,'unknown',null,'timeout');
 select count(*) into n from public.claim_unconfirmed_closing_reminder_batch(1);if n<>0 then raise exception 'Uncertain send did not pause';end if;
 perform set_config('request.jwt.claim.role','authenticated',true);
 begin perform public.prepare_unconfirmed_closing_reminders();raise exception 'Role guard missing';
 exception when insufficient_privilege then null;end;
end;$test$;
