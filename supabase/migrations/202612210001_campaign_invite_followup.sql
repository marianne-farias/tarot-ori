alter table public.campaign_invite_deliveries
  drop constraint if exists campaign_invite_deliveries_email_type_check;

alter table public.campaign_invite_deliveries
  add constraint campaign_invite_deliveries_email_type_check
  check (email_type in ('launch_invite', 'launch_followup_20261222'));

alter table public.campaign_invite_deliveries
  drop constraint if exists campaign_invite_deliveries_status_check;

alter table public.campaign_invite_deliveries
  add constraint campaign_invite_deliveries_status_check
  check (status in ('pending','sending','sent','failed','unknown','skipped'));

create or replace function public.prepare_campaign_followup(p_campaign_slug text)
returns table (eligible bigint, pending bigint, sent bigint, failed bigint, uncertain bigint, skipped bigint)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  update public.campaign_invite_deliveries as followup
  set status = 'skipped', error_code = 'account_created_before_followup', updated_at = now()
  from public.waitlist_leads as lead
  where followup.lead_id = lead.id
    and followup.campaign_slug = p_campaign_slug
    and followup.email_type = 'launch_followup_20261222'
    and followup.status = 'pending'
    and exists (
      select 1 from auth.users as account
      where lower(btrim(account.email)) = lower(btrim(lead.email))
    );

  insert into public.campaign_invite_deliveries (campaign_slug, lead_id, email_type)
  select p_campaign_slug, lead.id, 'launch_followup_20261222'
  from public.waitlist_leads as lead
  join public.campaign_invite_deliveries as original_invite
    on original_invite.lead_id = lead.id
   and original_invite.campaign_slug = p_campaign_slug
   and original_invite.email_type = 'launch_invite'
   and original_invite.status = 'sent'
  where lead.consent_at is not null
    and not exists (
      select 1 from auth.users as account
      where lower(btrim(account.email)) = lower(btrim(lead.email))
    )
  on conflict (campaign_slug, lead_id, email_type) do nothing;

  return query
  select
    count(*) filter (where lead.consent_at is not null
      and original_invite.status = 'sent'
      and not exists (select 1 from auth.users as account where lower(btrim(account.email)) = lower(btrim(lead.email)))),
    count(followup.id) filter (where followup.status = 'pending'),
    count(followup.id) filter (where followup.status = 'sent'),
    count(followup.id) filter (where followup.status = 'failed'),
    count(followup.id) filter (where followup.status in ('sending','unknown')),
    count(followup.id) filter (where followup.status = 'skipped')
  from public.waitlist_leads as lead
  join public.campaign_invite_deliveries as original_invite
    on original_invite.lead_id = lead.id
   and original_invite.campaign_slug = p_campaign_slug
   and original_invite.email_type = 'launch_invite'
   and original_invite.status = 'sent'
  left join public.campaign_invite_deliveries as followup
    on followup.lead_id = lead.id
   and followup.campaign_slug = p_campaign_slug
   and followup.email_type = 'launch_followup_20261222'
  where lead.consent_at is not null;
end;
$$;

create or replace function public.claim_campaign_followup_batch(p_campaign_slug text, p_limit integer default 10)
returns table (delivery_id uuid, lead_id uuid, name text, email text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;

  update public.campaign_invite_deliveries as followup
  set status = 'skipped', error_code = 'account_created_before_followup', updated_at = now()
  from public.waitlist_leads as lead
  where followup.lead_id = lead.id
    and followup.campaign_slug = p_campaign_slug
    and followup.email_type = 'launch_followup_20261222'
    and followup.status = 'pending'
    and exists (
      select 1 from auth.users as account
      where lower(btrim(account.email)) = lower(btrim(lead.email))
    );

  return query
  with candidates as (
    select followup.id
    from public.campaign_invite_deliveries as followup
    join public.waitlist_leads as lead on lead.id = followup.lead_id
    join public.campaign_invite_deliveries as original_invite
      on original_invite.lead_id = lead.id
     and original_invite.campaign_slug = p_campaign_slug
     and original_invite.email_type = 'launch_invite'
     and original_invite.status = 'sent'
    where followup.campaign_slug = p_campaign_slug
      and followup.email_type = 'launch_followup_20261222'
      and followup.status = 'pending'
      and lead.consent_at is not null
      and not exists (
        select 1 from auth.users as account
        where lower(btrim(account.email)) = lower(btrim(lead.email))
      )
    order by lead.created_at, lead.id
    for update of followup skip locked
    limit greatest(1, least(coalesce(p_limit, 10), 10))
  ), claimed as (
    update public.campaign_invite_deliveries as followup
    set status = 'sending', attempt_count = followup.attempt_count + 1,
        updated_at = now(), error_code = null
    from candidates
    where followup.id = candidates.id
    returning followup.id, followup.lead_id
  )
  select claimed.id, lead.id, lead.name, lead.email
  from claimed
  join public.waitlist_leads as lead on lead.id = claimed.lead_id;
end;
$$;

create or replace function public.finish_campaign_followup(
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

  update public.campaign_invite_deliveries as followup
  set status = p_status,
      provider_id = coalesce(p_provider_id, followup.provider_id),
      error_code = left(p_error_code, 120),
      sent_at = case when p_status = 'sent' then now() else followup.sent_at end,
      updated_at = now()
  where followup.id = p_delivery_id
    and followup.email_type = 'launch_followup_20261222'
    and followup.status = 'sending';
  return found;
end;
$$;

revoke all on function public.prepare_campaign_followup(text) from public, anon, authenticated;
revoke all on function public.claim_campaign_followup_batch(text, integer) from public, anon, authenticated;
revoke all on function public.finish_campaign_followup(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.prepare_campaign_followup(text) to service_role;
grant execute on function public.claim_campaign_followup_batch(text, integer) to service_role;
grant execute on function public.finish_campaign_followup(uuid, text, text, text) to service_role;
