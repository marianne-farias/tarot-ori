-- Include completed Primeira Escuta answers in normal Journey AI snapshots.
-- Campaign snapshots remain restricted to campaign records.

create or replace function public.attach_first_listening_to_journey_sources()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_has_content boolean;
  v_consent_active boolean;
begin
  if new.status <> 'pending' then
    return new;
  end if;
  if nullif(trim(coalesce(new.campaign_slug, '')), '') is not null then
    return new;
  end if;

  select
    fl.status = 'completed'
    and (fl.answers <> '{}'::jsonb or nullif(trim(coalesce(fl.intention, '')), '') is not null)
  into v_has_content
  from public.first_listening fl
  where fl.user_id = new.user_id;

  select exists (
    select 1
    from public.consents c
    where c.user_id = new.user_id
      and c.purpose = 'journey_ai'
      and c.policy_version = 'journey-ai-v1'
      and c.granted_at is not null
      and c.revoked_at is null
  ) into v_consent_active;

  if coalesce(v_has_content, false) and v_consent_active then
    if tg_table_name = 'journey_questions' then
      insert into public.journey_question_sources (question_id, source_type, source_id, source_version)
      select new.id, 'first_listening', fl.user_id, fl.questionnaire_version
      from public.first_listening fl
      where fl.user_id = new.user_id
      on conflict do nothing;
    elsif tg_table_name = 'journey_reports' then
      insert into public.journey_report_sources (report_id, source_type, source_id, source_version)
      select new.id, 'first_listening', fl.user_id, fl.questionnaire_version
      from public.first_listening fl
      where fl.user_id = new.user_id
      on conflict do nothing;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists journey_questions_attach_first_listening on public.journey_questions;
create trigger journey_questions_attach_first_listening
after insert on public.journey_questions
for each row execute function public.attach_first_listening_to_journey_sources();

drop trigger if exists journey_reports_attach_first_listening on public.journey_reports;
create trigger journey_reports_attach_first_listening
after insert on public.journey_reports
for each row execute function public.attach_first_listening_to_journey_sources();

revoke all on function public.attach_first_listening_to_journey_sources() from public;
