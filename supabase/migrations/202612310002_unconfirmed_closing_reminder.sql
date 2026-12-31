-- Manual 31/12 reminder for registered, unconfirmed accounts only.
-- Independent of the 29/12 reminder, the confirmed closing audience and commerce.
create table public.unconfirmed_closing_reminder_deliveries (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 campaign_slug text not null default 'jornada-2027' check(campaign_slug='jornada-2027'),
 email_type text not null default 'unconfirmed_closing_reminder_20261231' check(email_type='unconfirmed_closing_reminder_20261231'),
 recipient_email text not null,
 recipient_name text not null default '',
 status text not null default 'pending' check(status in ('pending','sending','sent','failed','unknown','skipped')),
 provider_id text,error_code text,
 attempt_count integer not null default 0 check(attempt_count>=0),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),sent_at timestamptz,
 unique(campaign_slug,user_id,email_type)
);
alter table public.unconfirmed_closing_reminder_deliveries enable row level security;
revoke all on public.unconfirmed_closing_reminder_deliveries from public,anon,authenticated;
grant select,insert,update,delete on public.unconfirmed_closing_reminder_deliveries to service_role;

create function public.unconfirmed_closing_recipient_eligible(p_user_id uuid,p_email text)
returns boolean language sql stable security definer set search_path=public,auth as $$
 select exists(
  select 1 from auth.users a
  where a.id=p_user_id and a.email is not null and btrim(a.email)<>''
   and lower(btrim(a.email))=lower(btrim(p_email))
   and a.email_confirmed_at is null and a.last_sign_in_at is null
   and a.created_at<timestamptz '2027-01-01 00:00:00-03'
   and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now())
 );
$$;

create function public.unconfirmed_closing_reminder_send_open()
returns boolean language sql stable security definer set search_path=public as $$
 select now()>=timestamptz '2026-12-31 00:00:00-03' and now()<timestamptz '2027-01-01 00:00:00-03'
  and exists(select 1 from public.campaigns c where c.slug='jornada-2027' and c.status='active'
   and now()>=c.closing_at and now()<c.ends_at);
$$;

create function public.prepare_unconfirmed_closing_reminders()
returns table(eligible bigint,pending bigint,sent bigint,failed bigint,uncertain bigint,skipped bigint,send_open boolean)
language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 update public.unconfirmed_closing_reminder_deliveries d set status='skipped',error_code='account_no_longer_eligible',updated_at=now()
  where d.status='pending' and not public.unconfirmed_closing_recipient_eligible(d.user_id,d.recipient_email);
 insert into public.unconfirmed_closing_reminder_deliveries(user_id,recipient_email,recipient_name)
 select a.id,lower(btrim(a.email)),coalesce(nullif(btrim(p.display_name),''),nullif(btrim(a.raw_user_meta_data->>'display_name'),''),
  nullif(btrim(a.raw_user_meta_data->>'full_name'),''),nullif(btrim(a.raw_user_meta_data->>'name'),''),'')
 from auth.users a left join public.profiles p on p.user_id=a.id
 where public.unconfirmed_closing_recipient_eligible(a.id,a.email)
 on conflict(campaign_slug,user_id,email_type) do nothing;
 return query select
  (select count(*) from auth.users a where public.unconfirmed_closing_recipient_eligible(a.id,a.email)),
  count(*) filter(where d.status='pending'),count(*) filter(where d.status='sent'),count(*) filter(where d.status='failed'),
  count(*) filter(where d.status in ('sending','unknown')),count(*) filter(where d.status='skipped'),public.unconfirmed_closing_reminder_send_open()
 from public.unconfirmed_closing_reminder_deliveries d;
end;$$;

create function public.claim_unconfirmed_closing_reminder_batch(p_limit integer default 10)
returns table(delivery_id uuid,user_id uuid,name text,email text)
language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 if not public.unconfirmed_closing_reminder_send_open() then raise exception 'unconfirmed_closing_reminder_outside_window';end if;
 perform pg_advisory_xact_lock(hashtextextended('unconfirmed_closing_reminder_20261231',0));
 if exists(select 1 from public.unconfirmed_closing_reminder_deliveries d where d.status in ('sending','unknown')) then return;end if;
 return query with candidates as (
  select d.id from public.unconfirmed_closing_reminder_deliveries d where d.status='pending'
   and public.unconfirmed_closing_recipient_eligible(d.user_id,d.recipient_email)
  order by d.created_at,d.id for update of d skip locked limit greatest(1,least(coalesce(p_limit,10),10))
 ),claimed as (
  update public.unconfirmed_closing_reminder_deliveries d set status='sending',attempt_count=d.attempt_count+1,updated_at=now(),error_code=null
  from candidates c where d.id=c.id returning d.id,d.user_id,d.recipient_name,d.recipient_email
 ) select c.id,c.user_id,c.recipient_name,c.recipient_email from claimed c;
end;$$;

create function public.unconfirmed_closing_delivery_eligible(p_delivery_id uuid)
returns boolean language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 return public.unconfirmed_closing_reminder_send_open() and exists(
  select 1 from public.unconfirmed_closing_reminder_deliveries d where d.id=p_delivery_id and d.status='sending'
   and public.unconfirmed_closing_recipient_eligible(d.user_id,d.recipient_email));
end;$$;

create function public.finish_unconfirmed_closing_reminder_delivery(p_delivery_id uuid,p_status text,p_provider_id text default null,p_error_code text default null)
returns boolean language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 if p_status not in ('sent','failed','unknown','skipped') then raise exception 'invalid_delivery_status';end if;
 update public.unconfirmed_closing_reminder_deliveries d set status=p_status,provider_id=p_provider_id,error_code=left(p_error_code,120),
  updated_at=now(),sent_at=case when p_status='sent' then now() else d.sent_at end
 where d.id=p_delivery_id and d.status='sending';
 return found;
end;$$;

revoke all on function public.unconfirmed_closing_recipient_eligible(uuid,text),public.unconfirmed_closing_reminder_send_open(),
 public.prepare_unconfirmed_closing_reminders(),public.claim_unconfirmed_closing_reminder_batch(integer),
 public.unconfirmed_closing_delivery_eligible(uuid),public.finish_unconfirmed_closing_reminder_delivery(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.unconfirmed_closing_recipient_eligible(uuid,text),public.unconfirmed_closing_reminder_send_open(),
 public.prepare_unconfirmed_closing_reminders(),public.claim_unconfirmed_closing_reminder_batch(integer),
 public.unconfirmed_closing_delivery_eligible(uuid),public.finish_unconfirmed_closing_reminder_delivery(uuid,text,text,text) to service_role;
