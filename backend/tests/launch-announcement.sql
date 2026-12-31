-- Isolated Docker fixture only; the runner rolls everything back.
alter table auth.users add column if not exists deleted_at timestamptz;
alter table auth.users add column if not exists banned_until timestamptz;
alter table auth.users add column if not exists raw_user_meta_data jsonb default '{}';
create table if not exists public.waitlist_leads(id uuid primary key default gen_random_uuid(),name text not null,email text not null unique,consent_at timestamptz);
delete from public.waitlist_leads;
insert into auth.users(id,email,email_confirmed_at) values
 ('92000000-0000-4000-8000-000000000001','launch-person@example.test',now()),
 ('92000000-0000-4000-8000-000000000002','launch-unconfirmed@example.test',null),
 ('92000000-0000-4000-8000-000000000003','launch-banned@example.test',null);
update auth.users set banned_until=now()+interval '1 year' where email='launch-banned@example.test';
insert into public.waitlist_leads(name,email,consent_at) values
 ('Pessoa',' LAUNCH-PERSON@example.test ',now()),('Lead','launch-lead@example.test',now()),
 ('Bloqueado','launch-banned@example.test',now());
select set_config('request.jwt.claim.role','service_role',true);

do $$begin
 if public.prepare_launch_announcement() then raise exception 'Prepared outside the real send window';end if;
 if exists(select 1 from public.launch_announcement_runs) then raise exception 'Early snapshot';end if;
 if has_table_privilege('authenticated','public.launch_announcement_deliveries','select') then raise exception 'Public recipient list';end if;
 if has_function_privilege('anon','public.claim_launch_announcement()','execute') then raise exception 'Public send RPC';end if;
end;$$;
create or replace function public.launch_announcement_send_open() returns boolean language sql stable as $$select true;$$;
do $test$
declare n integer;task jsonb;task2 jsonb;
begin
 if not public.prepare_launch_announcement() then raise exception 'Failed to prepare';end if;
 select count(*) into n from public.launch_announcement_deliveries where recipient_email='launch-person@example.test';
 if n<>1 then raise exception 'Duplicate lead/account';end if;
 if not exists(select 1 from public.launch_announcement_deliveries where recipient_email='launch-unconfirmed@example.test') then raise exception 'Unconfirmed account excluded';end if;
 if exists(select 1 from public.launch_announcement_deliveries where recipient_email='launch-banned@example.test') then raise exception 'Banned recipient';end if;
 select count(*) into n from public.launch_announcement_deliveries;
 perform public.prepare_launch_announcement();
 if (select count(*) from public.launch_announcement_deliveries)<>n then raise exception 'Rebuilt queue';end if;
 insert into public.waitlist_leads(name,email,consent_at) values('Late','launch-late@example.test',now());
 perform public.prepare_launch_announcement();
 if exists(select 1 from public.launch_announcement_deliveries where recipient_email='launch-late@example.test') then raise exception 'Audience not frozen';end if;
 task:=public.claim_launch_announcement();
 if task is null then raise exception 'Missing task';end if;
 if public.claim_launch_announcement() is not null then raise exception 'Concurrent worker duplicated claim';end if;
 if not public.finish_launch_announcement((task->>'id')::uuid,'sent','provider-fixture',null) then raise exception 'Failed to finish';end if;
 if public.finish_launch_announcement((task->>'id')::uuid,'sent','duplicate',null) then raise exception 'Double finish';end if;
 task2:=public.claim_launch_announcement();
 if task2 is null or task2->>'id'=task->>'id' then raise exception 'Sent task reclaimed';end if;
 perform public.finish_launch_announcement((task2->>'id')::uuid,'unknown',null,'timeout');
 if public.claim_launch_announcement() is not null then raise exception 'Uncertain delivery did not stop queue';end if;
end;$test$;
