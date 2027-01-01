-- Move the existing campaign to 12h30 Sao Paulo. Preserve every delivery record.
create or replace function public.launch_announcement_send_open()
returns boolean language sql stable set search_path=public as $$
 select now()>=timestamptz '2027-01-01 12:30:00-03' and now()<timestamptz '2027-01-02 00:00:00-03';
$$;

create or replace function public.launch_announcement_status()
returns jsonb language plpgsql security definer set search_path=public,auth as $$
begin
 if coalesce(auth.role(),'')<>'service_role' then raise exception 'service_role_required' using errcode='42501';end if;
 return jsonb_build_object('startsAt','2027-01-01T15:30:00Z','endsAt','2027-01-02T03:00:00Z',
  'prepared',exists(select 1 from public.launch_announcement_runs),
  'eligible',(select count(*) from public.launch_announcement_candidates()),
  'pending',(select count(*) from public.launch_announcement_deliveries where status='pending'),
  'sent',(select count(*) from public.launch_announcement_deliveries where status='sent'),
  'review',(select count(*) from public.launch_announcement_deliveries where status in ('sending','failed','unknown')));
end;$$;

revoke all on function public.launch_announcement_send_open(),public.launch_announcement_status() from public,anon,authenticated;
grant execute on function public.launch_announcement_send_open(),public.launch_announcement_status() to service_role;
