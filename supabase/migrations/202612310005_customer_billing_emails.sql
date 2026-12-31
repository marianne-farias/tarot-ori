-- Pending local validation. Transactional notifications: no campaign content.
create table if not exists public.customer_billing_emails (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.app_users(id) on delete cascade,
 billing_environment text not null check(billing_environment in ('sandbox','production')),
 kind text not null check(kind in ('payment_confirmed','renewal_canceled','refund_received','refund_confirmed')),
 event_key text not null,
 details jsonb not null,
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 provider_id text,
 lease_token uuid,
 lease_until timestamptz,
 next_attempt_at timestamptz not null default now(),
 last_error_code text,
 unique(billing_environment,kind,event_key)
);
alter table public.customer_billing_emails enable row level security;
revoke all on public.customer_billing_emails from public,anon,authenticated;
grant select,insert,update on public.customer_billing_emails to service_role;

-- Separate branches avoid accessing fields that do not exist on another table.
create or replace function public.queue_customer_billing_email()
returns trigger language plpgsql security definer set search_path=public as $$
declare k text;ref text;info jsonb;eligible boolean:=false;row_data jsonb:=to_jsonb(new);prev jsonb;
begin
 if tg_op='UPDATE' then prev:=to_jsonb(old);end if;
 if tg_table_name in ('subscription_payments','unit_purchase_orders') then
  eligible:=new.status in ('paid','refunded') and new.provider_payment_id is not null
   and (tg_op='INSERT' or prev->>'status' is distinct from new.status);
  k:=case when new.status='paid' then 'payment_confirmed' else 'refund_confirmed' end;
  ref:=new.provider_payment_id;
  info:=jsonb_build_object('amountCents',new.amount_cents,'paymentId',ref,
   'periodEnd',row_data->>'period_end','productCode',row_data->>'product_code');
 elsif tg_table_name='subscriptions' then
  eligible:=new.provider='asaas' and new.cancel_at_period_end and (tg_op='INSERT' or not (prev->>'cancel_at_period_end')::boolean);
  k:='renewal_canceled';ref:=new.provider_subscription_id;
  info:=jsonb_build_object('planCode',new.plan_code,'periodEnd',new.current_period_end,'subscriptionId',ref);
 elsif tg_table_name='billing_refund_requests' then
  eligible:=tg_op='INSERT';k:='refund_received';ref:=new.id::text;
  info:=jsonb_build_object('protocol',new.id,'amountCents',new.amount_cents,'status',new.status,'paymentId',new.provider_payment_id);
 end if;
 if eligible then
  insert into public.customer_billing_emails(user_id,billing_environment,kind,event_key,details)
  values(new.user_id,new.billing_environment,k,ref,info) on conflict do nothing;
 end if;
 return new;
end;$$;
drop trigger if exists customer_subscription_payment_email on public.subscription_payments;
create trigger customer_subscription_payment_email after insert or update on public.subscription_payments for each row execute function public.queue_customer_billing_email();
drop trigger if exists customer_unit_payment_email on public.unit_purchase_orders;
create trigger customer_unit_payment_email after insert or update on public.unit_purchase_orders for each row execute function public.queue_customer_billing_email();
drop trigger if exists customer_renewal_email on public.subscriptions;
create trigger customer_renewal_email after insert or update on public.subscriptions for each row execute function public.queue_customer_billing_email();
drop trigger if exists customer_refund_receipt_email on public.billing_refund_requests;
create trigger customer_refund_receipt_email after insert on public.billing_refund_requests for each row execute function public.queue_customer_billing_email();
revoke all on function public.queue_customer_billing_email() from public,anon,authenticated;

create or replace function public.claim_customer_billing_email(p_environment text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r public.customer_billing_emails%rowtype;email text;name text;
begin
 select q.* into r from public.customer_billing_emails q where q.billing_environment=p_environment
 and q.sent_at is null and q.next_attempt_at<=now() and (q.lease_until is null or q.lease_until<now())
 order by q.created_at,q.id limit 1 for update skip locked;
 if not found then return null;end if;
 update public.customer_billing_emails set lease_token=gen_random_uuid(),lease_until=now()+interval '1 minute' where id=r.id returning * into r;
 select u.email,p.display_name into email,name from public.app_users u left join public.profiles p on p.user_id=u.id where u.id=r.user_id;
 return to_jsonb(r)||jsonb_build_object('customer_email',email,'customer_name',name);
end;$$;
create or replace function public.finish_customer_billing_email(p_environment text,p_id uuid,p_lease uuid,p_provider_id text,p_error text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 update public.customer_billing_emails q set sent_at=case when p_provider_id is not null then now() else q.sent_at end,
 provider_id=coalesce(p_provider_id,q.provider_id),last_error_code=p_error,lease_token=null,lease_until=null,
 next_attempt_at=now()+interval '5 minutes'
 where q.id=p_id and q.billing_environment=p_environment and q.lease_token=p_lease and q.lease_until>now();
 return found;
end;$$;
revoke all on function public.claim_customer_billing_email(text),public.finish_customer_billing_email(text,uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.claim_customer_billing_email(text),public.finish_customer_billing_email(text,uuid,uuid,text,text) to service_role;
