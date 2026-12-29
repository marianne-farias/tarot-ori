-- Registered accounts awaiting confirmation; no app_users row is required.
create table if not exists public.confirmation_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  campaign_slug text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  email_type text not null default 'confirmation_reminder_20261229'
    check (email_type = 'confirmation_reminder_20261229'),
  recipient_email text not null,
  recipient_name text not null default '',
  status text not null default 'pending'
    check (status in ('pending','sending','sent','failed','unknown','skipped')),
  provider_id text,
  error_code text,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (campaign_slug, user_id, email_type)
);

alter table public.confirmation_reminder_deliveries enable row level security;
revoke all on public.confirmation_reminder_deliveries from anon, authenticated;
grant all on public.confirmation_reminder_deliveries to service_role;

create or replace function public.prepare_confirmation_reminders()
returns table (eligible bigint, pending bigint, sent bigint, failed bigint, uncertain bigint, skipped bigint)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  update public.confirmation_reminder_deliveries as delivery
  set status = 'skipped', error_code = 'account_no_longer_eligible', updated_at = now()
  where delivery.campaign_slug = 'jornada-2027'
    and delivery.email_type = 'confirmation_reminder_20261229'
    and delivery.status = 'pending'
    and not exists (
      select 1
      from auth.users as account
      where account.id = delivery.user_id
        and account.email_confirmed_at is null
        and account.deleted_at is null and (account.banned_until is null or account.banned_until <= now()) and account.created_at < timestamptz '2026-12-30T00:00:00-03:00'
    );

  insert into public.confirmation_reminder_deliveries (
    campaign_slug, user_id, email_type, recipient_email, recipient_name
  )
  select
    'jornada-2027', account.id, 'confirmation_reminder_20261229', lower(btrim(account.email)),
    coalesce(nullif(btrim(profile.display_name), ''), nullif(btrim(account.raw_user_meta_data->>'display_name'), ''), nullif(btrim(account.raw_user_meta_data->>'full_name'), ''), nullif(btrim(account.raw_user_meta_data->>'name'), ''), '')
  from auth.users as account
  left join public.profiles as profile on profile.user_id = account.id
  where account.email_confirmed_at is null
    and account.email is not null
    and account.deleted_at is null and (account.banned_until is null or account.banned_until <= now()) and account.created_at < timestamptz '2026-12-30T00:00:00-03:00'
  on conflict (campaign_slug, user_id, email_type) do nothing;

  return query
  select
    (select count(*) from auth.users as account
      where account.email_confirmed_at is null and account.email is not null and account.deleted_at is null and (account.banned_until is null or account.banned_until <= now()) and account.created_at < timestamptz '2026-12-30T00:00:00-03:00'),
    count(*) filter (where delivery.status = 'pending'),
    count(*) filter (where delivery.status = 'sent'),
    count(*) filter (where delivery.status = 'failed'),
    count(*) filter (where delivery.status in ('sending','unknown')),
    count(*) filter (where delivery.status = 'skipped')
  from public.confirmation_reminder_deliveries as delivery
  where delivery.campaign_slug = 'jornada-2027'
    and delivery.email_type = 'confirmation_reminder_20261229';
end;
$$;

create or replace function public.claim_confirmation_reminder_batch(p_limit integer default 10)
returns table (delivery_id uuid, user_id uuid, name text, email text)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('confirmation_reminder_20261229', 0));
  if exists (select 1 from public.confirmation_reminder_deliveries as d where d.status in ('sending','unknown')) then return; end if;

  return query
  with candidates as (
    select delivery.id
    from public.confirmation_reminder_deliveries as delivery
    join auth.users as account on account.id = delivery.user_id
    where delivery.campaign_slug = 'jornada-2027'
      and delivery.email_type = 'confirmation_reminder_20261229'
      and delivery.status = 'pending'
      and account.email_confirmed_at is null
      and account.deleted_at is null and (account.banned_until is null or account.banned_until <= now()) and account.created_at < timestamptz '2026-12-30T00:00:00-03:00'
    order by delivery.created_at, delivery.id
    for update of delivery skip locked
    limit greatest(1, least(coalesce(p_limit, 10), 10))
  ), claimed as (
    update public.confirmation_reminder_deliveries as delivery
    set status = 'sending', attempt_count = delivery.attempt_count + 1,
        updated_at = now(), error_code = null
    from candidates
    where delivery.id = candidates.id
    returning delivery.id, delivery.user_id, delivery.recipient_name, delivery.recipient_email
  )
  select claimed.id, claimed.user_id, claimed.recipient_name, claimed.recipient_email
  from claimed;
end;
$$;

create or replace function public.finish_confirmation_reminder_delivery(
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
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_status not in ('sent','failed','unknown','skipped') then
    raise exception 'invalid_delivery_status' using errcode = '22023';
  end if;

  update public.confirmation_reminder_deliveries as delivery
  set status = p_status,
      provider_id = coalesce(p_provider_id, delivery.provider_id),
      error_code = left(p_error_code, 120),
      sent_at = case when p_status = 'sent' then now() else delivery.sent_at end,
      updated_at = now()
  where delivery.id = p_delivery_id
    and delivery.email_type = 'confirmation_reminder_20261229'
    and delivery.status = 'sending';
  return found;
end;
$$;

revoke all on function public.prepare_confirmation_reminders() from public, anon, authenticated;
revoke all on function public.claim_confirmation_reminder_batch(integer) from public, anon, authenticated;
revoke all on function public.finish_confirmation_reminder_delivery(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.prepare_confirmation_reminders() to service_role;
grant execute on function public.claim_confirmation_reminder_batch(integer) to service_role;
grant execute on function public.finish_confirmation_reminder_delivery(uuid, text, text, text) to service_role;
