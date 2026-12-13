-- Keep device-local personal state available across authenticated devices.
-- Collections are merged on the server; values with the same key use the latest sync.

create table if not exists public.personal_state (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  favorites text[] not null default '{}'::text[],
  daily jsonb not null default '{}'::jsonb,
  checkins jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(daily) = 'object'),
  check (jsonb_typeof(checkins) = 'object')
);

alter table public.personal_state enable row level security;

drop policy if exists personal_state_owner on public.personal_state;
create policy personal_state_owner on public.personal_state
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.sync_personal_state(
  p_favorites text[] default '{}'::text[],
  p_daily jsonb default '{}'::jsonb,
  p_checkins jsonb default '{}'::jsonb
)
returns table (
  favorites text[],
  daily jsonb,
  checkins jsonb,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_favorites text[];
  v_daily jsonb;
  v_checkins jsonb;
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  insert into public.personal_state (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;

  select ps.favorites, ps.daily, ps.checkins
    into v_favorites, v_daily, v_checkins
  from public.personal_state as ps
  where ps.user_id = v_user_id
  for update;

  if not found then
    v_favorites := '{}'::text[];
    v_daily := '{}'::jsonb;
    v_checkins := '{}'::jsonb;
  end if;

  select coalesce(array_agg(merged.value order by merged.value), '{}'::text[])
    into v_favorites
  from (
    select distinct value
    from unnest(coalesce(v_favorites, '{}'::text[]) || coalesce(p_favorites, '{}'::text[])) as values(value)
    where value is not null and length(value) between 1 and 80
  ) as merged;

  v_daily := coalesce(v_daily, '{}'::jsonb) ||
    case when jsonb_typeof(coalesce(p_daily, '{}'::jsonb)) = 'object' then p_daily else '{}'::jsonb end;
  v_checkins := coalesce(v_checkins, '{}'::jsonb) ||
    case when jsonb_typeof(coalesce(p_checkins, '{}'::jsonb)) = 'object' then p_checkins else '{}'::jsonb end;

  insert into public.personal_state (user_id, favorites, daily, checkins, updated_at)
  values (v_user_id, v_favorites, v_daily, v_checkins, now())
  on conflict (user_id) do update set
    favorites = excluded.favorites,
    daily = excluded.daily,
    checkins = excluded.checkins,
    updated_at = excluded.updated_at;

  return query
    select ps.favorites, ps.daily, ps.checkins, ps.updated_at
    from public.personal_state as ps
    where ps.user_id = v_user_id;
end;
$$;

revoke all on function public.sync_personal_state(text[], jsonb, jsonb) from public;
grant execute on function public.sync_personal_state(text[], jsonb, jsonb) to authenticated;
