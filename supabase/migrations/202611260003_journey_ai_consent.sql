-- Tarot Ori: explicit consent and source scope for Jornada AI.
-- Run after 202611260002_inverted_draws.sql.

alter table public.consents
  add column if not exists scope jsonb not null default '{"include_diary": true, "include_dreams": false, "include_readings": true}'::jsonb;

alter table public.consents
  add column if not exists updated_at timestamptz not null default now();

create or replace function public.set_journey_ai_consent(
  p_granted boolean,
  p_include_diary boolean default true,
  p_include_dreams boolean default false,
  p_include_readings boolean default true
)
returns public.consents
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_consent public.consents;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  insert into public.consents
    (user_id, purpose, policy_version, scope, granted_at, revoked_at, updated_at)
  values
    (v_user_id, 'journey_ai', 'journey-ai-v1',
     jsonb_build_object(
       'include_diary', coalesce(p_include_diary, true),
       'include_dreams', coalesce(p_include_dreams, false),
       'include_readings', coalesce(p_include_readings, true)
     ),
     case when p_granted then now() else null end,
     case when p_granted then null else now() end,
     now())
  on conflict (user_id, purpose, policy_version) do update set
    scope = excluded.scope,
    granted_at = excluded.granted_at,
    revoked_at = excluded.revoked_at,
    updated_at = now()
  returning * into v_consent;

  return v_consent;
end;
$$;

revoke all on function public.set_journey_ai_consent(boolean, boolean, boolean, boolean) from public;
grant execute on function public.set_journey_ai_consent(boolean, boolean, boolean, boolean) to authenticated;

