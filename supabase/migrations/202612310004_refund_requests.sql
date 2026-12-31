-- Commercial branch: validate locally before production publication.
create table if not exists public.billing_refund_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.app_users(id) on delete cascade,
 billing_environment text not null check(billing_environment in ('sandbox','production')),
 provider_payment_id text not null,
 provider_subscription_id text,
 amount_cents integer not null check(amount_cents>0),
 requested_at timestamptz not null default clock_timestamp(),
 withdrawal_deadline timestamptz not null,
 status text not null check(status in ('requested','submitted','completed','review')),
 reason text not null default '' check(length(reason)<=2000),
 dispatch_started_at timestamptz,
 renewal_stopped boolean not null default false,
 completed_at timestamptz,
 last_error_code text,
 lease_token uuid,
 lease_until timestamptz,
 next_attempt_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(billing_environment,provider_payment_id)
);
alter table public.billing_refund_requests enable row level security;
revoke all on public.billing_refund_requests from public,anon,authenticated;
grant select,insert,update on public.billing_refund_requests to service_role;
alter table public.billing_refund_requests
 add column if not exists notification_sent_at timestamptz,
 add column if not exists notification_provider_id text,
 add column if not exists notification_lease uuid,
 add column if not exists notification_lease_until timestamptz,
 add column if not exists notification_next_attempt_at timestamptz not null default now(),
 add column if not exists notification_error text;

create or replace function public.claim_refund_notification(p_environment text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.billing_refund_requests%rowtype;email text;
begin
 select q.* into r from public.billing_refund_requests q where q.billing_environment=p_environment
 and q.status='review' and q.notification_sent_at is null and q.notification_next_attempt_at<=now()
 and (q.notification_lease_until is null or q.notification_lease_until<now())
 order by q.requested_at limit 1 for update skip locked;
 if not found then return null;end if;
 update public.billing_refund_requests set notification_lease=gen_random_uuid(),notification_lease_until=now()+interval '1 minute'
 where id=r.id returning * into r;
 select u.email into email from public.app_users u where u.id=r.user_id;
 return to_jsonb(r)||jsonb_build_object('customer_email',email);
end;$$;

create or replace function public.finish_refund_notification(p_environment text,p_id uuid,p_lease uuid,p_provider_id text,p_error text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 update public.billing_refund_requests q set notification_sent_at=case when p_provider_id is not null then now() else q.notification_sent_at end,
 notification_provider_id=coalesce(p_provider_id,q.notification_provider_id),notification_error=p_error,
 notification_lease=null,notification_lease_until=null,notification_next_attempt_at=now()+interval '5 minutes'
 where q.id=p_id and q.billing_environment=p_environment and q.notification_lease=p_lease and q.notification_lease_until>now();
 return found;
end;$$;
revoke all on function public.claim_refund_notification(text),public.finish_refund_notification(text,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.claim_refund_notification(text),public.finish_refund_notification(text,uuid,uuid,text,text) to service_role;

-- Only verified ledger payments, never checkout callbacks. The later record of
-- payment/access prevents a slow payment or delayed delivery shortening the window.
create or replace view public.billing_refund_payment_sources with (security_invoker=true) as
 select p.user_id,p.billing_environment,p.provider_payment_id,p.provider_subscription_id,
 p.amount_cents,o.plan_code as product_code,p.status as payment_status,
 greatest(o.created_at,p.confirmed_at,p.created_at) as available_at,false as used
 from public.subscription_payments p join public.billing_orders o on o.id=p.order_id
 where o.user_id=p.user_id and o.billing_environment=p.billing_environment
 union all
 select o.user_id,o.billing_environment,o.provider_payment_id,null::text,o.amount_cents,
 o.product_code,o.status,greatest(o.created_at,g.available_at),
 exists(select 1 from public.commercial_benefit_grants b
  join public.commercial_benefit_usage u on u.grant_id=b.id
  where b.user_id=o.user_id and u.user_id=o.user_id and b.billing_environment=o.billing_environment
  and b.source_reference='unit-payment:'||o.provider_payment_id and u.status='consumed')
 from public.unit_purchase_orders o
 join lateral (select min(b.created_at) as available_at from public.commercial_benefit_grants b
   where b.user_id=o.user_id and b.billing_environment=o.billing_environment
   and b.source_reference='unit-payment:'||o.provider_payment_id) g on g.available_at is not null
 where o.provider_payment_id is not null and o.status in ('paid','review','suspended','refunded');
revoke all on public.billing_refund_payment_sources from public,anon,authenticated;
grant select on public.billing_refund_payment_sources to service_role;

create or replace function public.list_billing_refunds(p_user_id uuid,p_environment text)
returns jsonb language sql security definer set search_path=public as $$
 select coalesce(jsonb_agg(jsonb_build_object(
 'paymentId',p.provider_payment_id,'productCode',p.product_code,'amountCents',p.amount_cents,
 'availableAt',p.available_at,'deadline',d.deadline,'automatic',clock_timestamp()<d.deadline and not p.used,'used',p.used,
 'request',case when r.id is null then null else jsonb_build_object(
 'id',r.id,'status',r.status,'requestedAt',r.requested_at,'completedAt',r.completed_at,
 'renewalStopped',r.renewal_stopped) end) order by p.available_at desc),'[]')
 from public.billing_refund_payment_sources p
 cross join lateral(select (((p.available_at at time zone 'America/Sao_Paulo')::date+8)::timestamp
   at time zone 'America/Sao_Paulo') as deadline)d
 left join public.billing_refund_requests r on r.billing_environment=p.billing_environment
  and r.provider_payment_id=p.provider_payment_id and r.user_id=p.user_id
 where p.user_id=p_user_id and p.billing_environment=p_environment
 and (p.payment_status in ('paid','review','suspended') or r.id is not null);
$$;

create or replace function public.request_billing_refund(p_user_id uuid,p_environment text,p_payment_id text,p_reason text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s record;r public.billing_refund_requests%rowtype;deadline timestamptz;
begin
 if p_environment not in ('sandbox','production') or p_environment is null
  or p_payment_id !~ '^pay_[A-Za-z0-9_-]+$' or p_payment_id is null
  or length(coalesce(p_reason,''))>2000 then raise exception 'invalid_refund_request';end if;
 select p.* into s from public.billing_refund_payment_sources p where p.user_id=p_user_id
  and p.billing_environment=p_environment and p.provider_payment_id=p_payment_id;
 if not found then raise exception 'refund_payment_not_found';end if;
 deadline:=(((s.available_at at time zone 'America/Sao_Paulo')::date+8)::timestamp at time zone 'America/Sao_Paulo');
 insert into public.billing_refund_requests(user_id,billing_environment,provider_payment_id,
  provider_subscription_id,amount_cents,withdrawal_deadline,status,reason,last_error_code)
 values(p_user_id,p_environment,p_payment_id,s.provider_subscription_id,s.amount_cents,deadline,
  case when s.payment_status='refunded' then 'completed'
    when clock_timestamp()<deadline and s.payment_status='paid' and not s.used then 'requested' else 'review' end,
  coalesce(p_reason,''),case when s.used then 'used_reading_support'
    when clock_timestamp()>=deadline then 'outside_automatic_window' else null end)
 on conflict(billing_environment,provider_payment_id) do nothing;
 select q.* into r from public.billing_refund_requests q where q.billing_environment=p_environment
  and q.provider_payment_id=p_payment_id and q.user_id=p_user_id;
 if not found then raise exception 'refund_payment_not_found';end if;
 return jsonb_build_object('id',r.id,'status',r.status,'requestedAt',r.requested_at);
end;$$;

create or replace function public.claim_billing_refund(p_environment text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.billing_refund_requests%rowtype;
begin
 select q.* into r from public.billing_refund_requests q where q.billing_environment=p_environment
 and q.status in ('requested','submitted') and q.next_attempt_at<=now()
 and (q.lease_until is null or q.lease_until<now()) order by q.requested_at
 limit 1 for update skip locked;
 if not found then return null;end if;
 update public.billing_refund_requests set lease_token=gen_random_uuid(),lease_until=now()+interval '2 minutes'
 where id=r.id returning * into r;
 return to_jsonb(r);
end;$$;

create or replace function public.update_billing_refund(p_environment text,p_id uuid,p_lease uuid,
 p_status text,p_dispatched boolean,p_renewal_stopped boolean,p_error text,p_release boolean)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 if p_status not in ('requested','submitted','completed','review') or p_status is null then raise exception 'invalid_refund_status';end if;
 update public.billing_refund_requests q set status=p_status,
 dispatch_started_at=case when p_dispatched then coalesce(q.dispatch_started_at,clock_timestamp()) else q.dispatch_started_at end,
 renewal_stopped=q.renewal_stopped or p_renewal_stopped,
 completed_at=case when p_status='completed' then coalesce(q.completed_at,clock_timestamp()) else q.completed_at end,
 last_error_code=p_error,updated_at=now(),next_attempt_at=now()+interval '1 minute',
 lease_token=case when p_release then null else q.lease_token end,
 lease_until=case when p_release then null else q.lease_until end
 where q.id=p_id and q.billing_environment=p_environment and q.lease_token=p_lease and q.lease_until>now();
 return found;
end;$$;

revoke all on function public.list_billing_refunds(uuid,text),public.request_billing_refund(uuid,text,text,text),
 public.claim_billing_refund(text),public.update_billing_refund(text,uuid,uuid,text,boolean,boolean,text,boolean) from public,anon,authenticated;
grant execute on function public.list_billing_refunds(uuid,text),public.request_billing_refund(uuid,text,text,text),
 public.claim_billing_refund(text),public.update_billing_refund(text,uuid,uuid,text,boolean,boolean,text,boolean) to service_role;
