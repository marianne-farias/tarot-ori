-- One request per worker poll, preserving existing atomic claims and leases.
create or replace function public.claim_worker_jobs(
  p_interactive_limit integer default 0,
  p_background_limit integer default 0,
  p_shared_limit integer default 0,
  p_worker_id text default null
)
returns table(job_type text, lane text, payload jsonb)
language plpgsql security definer set search_path = public
as $$
declare
  v_lane text;
  v_limit integer;
  v_index integer;
  v_type text;
  v_payload jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service_role_required' using errcode = '42501';
  end if;
  if p_interactive_limit is null or p_background_limit is null or p_shared_limit is null
    or least(p_interactive_limit,p_background_limit,p_shared_limit) < 0
    or p_interactive_limit+p_background_limit+p_shared_limit > 10 then
    raise exception 'invalid_worker_capacity' using errcode = '22023';
  end if;
  foreach v_lane in array array['background','interactive','all'] loop
    v_limit := case v_lane when 'background' then p_background_limit when 'interactive' then p_interactive_limit else p_shared_limit end;
    for v_index in 1..v_limit loop
      v_payload := null;
      if v_lane <> 'interactive' then
        select to_jsonb(j)-'snapshot' into v_payload from public.claim_account_delete_job(p_worker_id) as j;
        v_type := 'account_delete';
      end if;
      if v_payload is null and v_lane <> 'background' then
        select to_jsonb(j)-'snapshot' into v_payload from public.claim_reading_interpretation_job(p_worker_id) as j;
        v_type := 'reading_interpretation';
      end if;
      if v_payload is null and v_lane <> 'background' then
        select to_jsonb(j)-'snapshot' into v_payload from public.claim_journey_question_job(p_worker_id) as j;
        v_type := 'journey_question';
      end if;
      if v_payload is null and v_lane <> 'interactive' then
        select to_jsonb(j)-'snapshot' into v_payload from public.claim_journey_report_job(p_worker_id) as j;
        v_type := 'journey_report';
      end if;
      exit when v_payload is null;
      return query select v_type, v_lane, v_payload;
    end loop;
  end loop;
end;
$$;
revoke all on function public.claim_worker_jobs(integer,integer,integer,text) from public, anon, authenticated;
grant execute on function public.claim_worker_jobs(integer,integer,integer,text) to service_role;
