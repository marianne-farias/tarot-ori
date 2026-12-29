-- Prepared locally. Apply only after reviewing the local closing flow.
-- One closing session per participant, available only on 30 and 31 December
-- in America/Sao_Paulo. Existing readings and intentions remain untouched.
create or replace function public.create_campaign_closing_session(
  p_campaign_slug text,
  p_include_intention boolean default true
)
returns table (session_id uuid, spread_id text, total integer, sequential boolean, status text, reveal_index integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_campaign public.campaigns%rowtype;
  v_intention text;
  v_existing uuid;
  v_new record;
  v_question text := 'Fechamento de 2026: o que esta travessia me convida a reconhecer, deixar, aprender e cultivar na passagem para 2027?';
begin
  if v_user_id is null then raise exception 'unauthenticated' using errcode = 'P0001'; end if;
  select c.* into v_campaign from public.campaigns as c where c.slug = p_campaign_slug;
  if not found or v_campaign.status <> 'active' then
    raise exception 'campaign_not_active' using errcode = 'P0003';
  end if;
  if p_campaign_slug <> 'jornada-2027'
     or (now() at time zone 'America/Sao_Paulo')::date not between date '2026-12-30' and date '2026-12-31'
     or now() < v_campaign.closing_at or now() >= v_campaign.ends_at then
    raise exception 'campaign_closing_outside_window' using errcode = 'P0004';
  end if;
  select cp.intention into v_intention from public.campaign_participants as cp
    where cp.user_id = v_user_id and cp.campaign_slug = p_campaign_slug and cp.status = 'active';
  if not found then raise exception 'campaign_participant_required' using errcode = 'P0005'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':campaign-closing:' || p_campaign_slug, 0));
  select rs.id into v_existing from public.reading_sessions as rs
    where rs.user_id = v_user_id and rs.campaign_slug = p_campaign_slug
      and rs.spread_id = 'ori-journey'
    order by rs.created_at desc limit 1;
  if v_existing is not null then
    return query select gr.session_id, gr.spread_id, gr.total, gr.sequential, gr.status, gr.reveal_index
      from public.get_reading_session(v_existing) as gr;
    return;
  end if;
  if p_include_intention and nullif(trim(v_intention), '') is not null then
    v_question := v_question || ' Minha intenção para 2027: ' || trim(v_intention);
  end if;
  select cr.* into v_new from public.create_reading_session('ori-journey', v_question) as cr;
  update public.reading_sessions as rs set campaign_slug = p_campaign_slug, updated_at = now()
    where rs.id = v_new.session_id and rs.user_id = v_user_id;
  return query select v_new.session_id::uuid, v_new.spread_id::text, v_new.total::integer,
    v_new.sequential::boolean, v_new.status::text, v_new.reveal_index::integer;
end;
$$;
revoke all on function public.create_campaign_closing_session(text, boolean) from public, anon;
grant execute on function public.create_campaign_closing_session(text, boolean) to authenticated;
