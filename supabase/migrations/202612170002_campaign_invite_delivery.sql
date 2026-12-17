create table if not exists public.campaign_invite_deliveries (
  id uuid primary key default gen_random_uuid(),
  campaign_slug text not null references public.campaigns(slug) on delete cascade,
  lead_id uuid not null references public.waitlist_leads(id) on delete cascade,
  email_type text not null default 'launch_invite' check (email_type = 'launch_invite'),
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','unknown')),
  provider_id text,
  error_code text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (campaign_slug, lead_id, email_type)
);

alter table public.campaign_invite_deliveries enable row level security;
revoke all on public.campaign_invite_deliveries from anon, authenticated;
grant all on public.campaign_invite_deliveries to service_role;

create or replace function public.prepare_campaign_invites(p_campaign_slug text)
returns table (eligible bigint, pending bigint, sent bigint, failed bigint, uncertain bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  insert into public.campaign_invite_deliveries (campaign_slug, lead_id)
  select p_campaign_slug, lead.id
  from public.waitlist_leads lead
  where lead.consent_at is not null
  on conflict (campaign_slug, lead_id, email_type) do nothing;

  return query
  select
    count(*) filter (where lead.consent_at is not null),
    count(*) filter (where delivery.status = 'pending'),
    count(*) filter (where delivery.status = 'sent'),
    count(*) filter (where delivery.status = 'failed'),
    count(*) filter (where delivery.status in ('sending','unknown'))
  from public.campaign_invite_deliveries delivery
  join public.waitlist_leads lead on lead.id = delivery.lead_id
  where delivery.campaign_slug = p_campaign_slug;
end;
$$;

create or replace function public.claim_campaign_invite_batch(p_campaign_slug text, p_limit integer default 10)
returns table (delivery_id uuid, lead_id uuid, name text, email text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select delivery.id
    from public.campaign_invite_deliveries delivery
    join public.waitlist_leads lead on lead.id = delivery.lead_id
    where delivery.campaign_slug = p_campaign_slug
      and delivery.status = 'pending'
      and lead.consent_at is not null
    order by lead.created_at, lead.id
    for update of delivery skip locked
    limit greatest(1, least(coalesce(p_limit, 10), 20))
  ), claimed as (
    update public.campaign_invite_deliveries delivery
    set status = 'sending', attempt_count = delivery.attempt_count + 1, updated_at = now(), error_code = null
    from candidates
    where delivery.id = candidates.id
    returning delivery.id, delivery.lead_id
  )
  select claimed.id, lead.id, lead.name, lead.email
  from claimed
  join public.waitlist_leads lead on lead.id = claimed.lead_id;
end;
$$;

create or replace function public.finish_campaign_invite(
  p_delivery_id uuid,
  p_status text,
  p_provider_id text default null,
  p_error_code text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_status not in ('sent','failed','unknown') then
    raise exception 'invalid_delivery_status' using errcode = '22023';
  end if;

  update public.campaign_invite_deliveries
  set status = p_status,
      provider_id = coalesce(p_provider_id, provider_id),
      error_code = left(p_error_code, 120),
      sent_at = case when p_status = 'sent' then now() else sent_at end,
      updated_at = now()
  where id = p_delivery_id and status = 'sending';
  return found;
end;
$$;

revoke all on function public.prepare_campaign_invites(text) from public, anon, authenticated;
revoke all on function public.claim_campaign_invite_batch(text, integer) from public, anon, authenticated;
revoke all on function public.finish_campaign_invite(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.prepare_campaign_invites(text) to service_role;
grant execute on function public.claim_campaign_invite_batch(text, integer) to service_role;
grant execute on function public.finish_campaign_invite(uuid, text, text, text) to service_role;
