-- Tarot Ori: authenticated account export.
-- The export is generated server-side from the current user's own records.

create or replace function public.export_account_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'unauthenticated' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'export_version', 'tarot-ori-account-v1',
    'exported_at', now(),
    'user_id', v_user_id,
    'profile', (
      select to_jsonb(p)
      from public.profiles p
      where p.user_id = v_user_id
    ),
    'first_listening', (
      select to_jsonb(fl)
      from public.first_listening fl
      where fl.user_id = v_user_id
    ),
    'consents', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.updated_at desc)
      from public.consents c
      where c.user_id = v_user_id
    ), '[]'::jsonb),
    'entitlements', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.feature)
      from public.entitlements e
      where e.user_id = v_user_id
    ), '[]'::jsonb),
    'subscriptions', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.created_at desc)
      from public.subscriptions s
      where s.user_id = v_user_id
    ), '[]'::jsonb),
    'campaign_participants', coalesce((
      select jsonb_agg(to_jsonb(cp) order by cp.joined_at desc)
      from public.campaign_participants cp
      where cp.user_id = v_user_id
    ), '[]'::jsonb),
    'diary_entries', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.occurred_at desc, d.id desc)
      from public.diary_entries d
      where d.user_id = v_user_id
    ), '[]'::jsonb),
    'reading_sessions', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at desc, r.id desc)
      from public.reading_sessions r
      where r.user_id = v_user_id
    ), '[]'::jsonb),
    'reading_positions', coalesce((
      select jsonb_agg(to_jsonb(rp) order by rp.reading_id, rp.position_number)
      from public.reading_positions rp
      join public.reading_sessions r on r.id = rp.reading_id
      where r.user_id = v_user_id
    ), '[]'::jsonb),
    'journey_questions', coalesce((
      select jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id desc)
      from public.journey_questions q
      where q.user_id = v_user_id
    ), '[]'::jsonb),
    'journey_question_sources', coalesce((
      select jsonb_agg(to_jsonb(qs) order by qs.question_id, qs.source_type, qs.source_id)
      from public.journey_question_sources qs
      join public.journey_questions q on q.id = qs.question_id
      where q.user_id = v_user_id
    ), '[]'::jsonb),
    'journey_reports', coalesce((
      select jsonb_agg(to_jsonb(jr) order by jr.created_at desc, jr.id desc)
      from public.journey_reports jr
      where jr.user_id = v_user_id
    ), '[]'::jsonb),
    'journey_report_sources', coalesce((
      select jsonb_agg(to_jsonb(jrs) order by jrs.report_id, jrs.source_type, jrs.source_id)
      from public.journey_report_sources jrs
      join public.journey_reports jr on jr.id = jrs.report_id
      where jr.user_id = v_user_id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.export_account_data() from public;
grant execute on function public.export_account_data() to authenticated;

