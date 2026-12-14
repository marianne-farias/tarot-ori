-- Diary sources are stored with their concrete type (reflection, dream,
-- intuition or reading_note), so invalidation must match by source id.

create or replace function public.invalidate_journey_on_source_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'diary_entries' then
    perform public.invalidate_journey_derivatives(
      case when tg_op = 'DELETE' then old.user_id else new.user_id end,
      null,
      case when tg_op = 'DELETE' then old.id else new.id end,
      'diary_changed'
    );
  elsif tg_table_name = 'reading_sessions' then
    perform public.invalidate_journey_derivatives(
      case when tg_op = 'DELETE' then old.user_id else new.user_id end,
      'reading',
      case when tg_op = 'DELETE' then old.id else new.id end,
      'reading_changed'
    );
  elsif tg_table_name = 'first_listening' then
    perform public.invalidate_journey_derivatives(
      case when tg_op = 'DELETE' then old.user_id else new.user_id end,
      'first_listening',
      case when tg_op = 'DELETE' then old.user_id else new.user_id end,
      'first_listening_changed'
    );
  elsif tg_table_name = 'consents' and coalesce(new.purpose, old.purpose) = 'journey_ai' then
    perform public.invalidate_journey_derivatives(
      case when tg_op = 'DELETE' then old.user_id else new.user_id end,
      null,
      null,
      'consent_changed'
    );
  end if;
  return coalesce(new, old);
end;
$$;

revoke all on function public.invalidate_journey_on_source_change() from public;
