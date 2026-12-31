-- One announcement per normalized address. Queue is frozen once, after opening.
create table public.launch_announcement_runs (
 campaign text primary key check(campaign='subscriptions-launch-20270101'),
 prepared_at timestamptz not null default now()
);
create table public.launch_announcement_deliveries (
 id uuid primary key default gen_random_uuid(),
 campaign text not null references public.launch_announcement_runs(campaign),
 recipient_email text not null check(recipient_email=lower(btrim(recipient_email))),
 recipient_name text not null default '',
 status text not null default 'pending' check(status in ('pending','sending','sent','failed','unknown','skipped')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 sent_at timestamptz,provider_id text,error_code text,
 unique(campaign,recipient_email)
);
alter table public.launch_announcement_runs enable row level security;
alter table public.launch_announcement_deliveries enable row level security;
revoke all on public.launch_announcement_runs,public.launch_announcement_deliveries from public,anon,authenticated;
grant select,insert,update on public.launch_announcement_runs,public.launch_announcement_deliveries to service_role;

create function public.launch_announcement_candidates()
returns table(email text,name text) language sql stable security definer set search_path=public,auth as $$
 with candidates as (
  select lower(btrim(a.email)) as email,coalesce(nullif(btrim(p.display_name),''),
    nullif(btrim(a.raw_user_meta_data->>'full_name'),''),nullif(btrim(a.raw_user_meta_data->>'name'),''),'') as name,0 as priority
  from auth.users a left join public.profiles p on p.user_id=a.id
  where a.email is not null and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now())
    and not exists(select 1 from public.app_users u where u.id=a.id and u.deleted_at is not null)
  union all
  select lower(btrim(l.email)),l.name,1 from public.waitlist_leads l where l.consent_at is not null
    and not exists(select 1 from public.app_users u where lower(btrim(u.email))=lower(btrim(l.email)) and u.deleted_at is not null)
    and not exists(select 1 from auth.users a where lower(btrim(a.email))=lower(btrim(l.email))
      and (a.deleted_at is not null or a.banned_until>now()))
 ) select distinct on(c.email) c.email,c.name from candidates c
 where c.email~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
 order by c.email,(c.name=''),c.priority,c.name;
$$;

create function public.launch_announcement_send_open()
returns boolean language sql stable set search_path=public as $$
 select now()>=timestamptz '2027-01-01 01:00:00-03' and now()<timestamptz '2027-01-02 00:00:00-03';
$$;

create function public.prepare_launch_announcement()
returns boolean language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 if not public.launch_announcement_send_open() then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended('subscriptions-launch-20270101',0));
 if exists(select 1 from public.launch_announcement_runs) then return true;end if;
 insert into public.launch_announcement_runs(campaign) values('subscriptions-launch-20270101');
 insert into public.launch_announcement_deliveries(campaign,recipient_email,recipient_name)
 select 'subscriptions-launch-20270101',c.email,c.name from public.launch_announcement_candidates() c;
 return true;
end;$$;

create function public.claim_launch_announcement()
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare r public.launch_announcement_deliveries%rowtype;
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 if not public.launch_announcement_send_open() then return null;end if;
 perform pg_advisory_xact_lock(hashtextextended('subscriptions-launch-20270101',0));
 -- An uncertain delivery or crashed sender requires review; never blindly resend.
 if exists(select 1 from public.launch_announcement_deliveries d where d.status in ('sending','failed','unknown')) then return null;end if;
 select d.* into r from public.launch_announcement_deliveries d where d.status='pending'
 order by d.created_at,d.id limit 1 for update skip locked;
 if not found then return null;end if;
 update public.launch_announcement_deliveries d set status='sending',updated_at=now() where d.id=r.id;
 return to_jsonb(r);
end;$$;

create function public.launch_announcement_delivery_eligible(p_id uuid)
returns boolean language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 return public.launch_announcement_send_open() and exists(select 1 from public.launch_announcement_deliveries d
 where d.id=p_id and d.status='sending' and exists(select 1 from public.launch_announcement_candidates() c where c.email=d.recipient_email));
end;$$;

create function public.finish_launch_announcement(p_id uuid,p_status text,p_provider_id text default null,p_error text default null)
returns boolean language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 if p_status not in ('sent','failed','unknown','skipped') then raise exception 'invalid_delivery_status';end if;
 if p_status='sent' and nullif(p_provider_id,'') is null then raise exception 'provider_id_required';end if;
 update public.launch_announcement_deliveries d set status=p_status,provider_id=p_provider_id,error_code=left(p_error,120),
 updated_at=now(),sent_at=case when p_status='sent' then now() else d.sent_at end where d.id=p_id and d.status='sending';
 return found;
end;$$;

revoke all on function public.launch_announcement_candidates(),public.launch_announcement_send_open(),
 public.prepare_launch_announcement(),public.claim_launch_announcement(),public.launch_announcement_delivery_eligible(uuid),
 public.finish_launch_announcement(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.launch_announcement_candidates(),public.launch_announcement_send_open(),
 public.prepare_launch_announcement(),public.claim_launch_announcement(),public.launch_announcement_delivery_eligible(uuid),
 public.finish_launch_announcement(uuid,text,text,text) to service_role;

create function public.launch_announcement_status()
returns jsonb language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 return jsonb_build_object('startsAt','2027-01-01T04:00:00Z','endsAt','2027-01-02T03:00:00Z',
  'prepared',exists(select 1 from public.launch_announcement_runs),
  'eligible',(select count(*) from public.launch_announcement_candidates()),
  'pending',(select count(*) from public.launch_announcement_deliveries where status='pending'),
  'sent',(select count(*) from public.launch_announcement_deliveries where status='sent'),
  'review',(select count(*) from public.launch_announcement_deliveries where status in ('sending','failed','unknown')));
end;$$;
revoke all on function public.launch_announcement_status() from public,anon,authenticated;
grant execute on function public.launch_announcement_status() to service_role;
