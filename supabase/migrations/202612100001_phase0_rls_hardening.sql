-- Tarot Ori: Phase 0 RLS hardening.
--
-- Reading sessions and positions are created/changed through RPCs, but the
-- web app also needs to read the user's saved sessions directly when it
-- hydrates the account. Journey questions are admitted and completed by
-- server-side functions, so the client must not be able to write their
-- status or answer directly.

drop policy if exists reading_sessions_owner on public.reading_sessions;
drop policy if exists reading_positions_owner on public.reading_positions;

create policy reading_sessions_select_owner
  on public.reading_sessions
  for select
  to authenticated
  using (user_id = auth.uid());

create policy reading_positions_select_owner
  on public.reading_positions
  for select
  to authenticated
  using (exists (
    select 1
    from public.reading_sessions as rs
    where rs.id = reading_id
      and rs.user_id = auth.uid()
  ));

drop policy if exists journey_questions_owner on public.journey_questions;

create policy journey_questions_select_owner
  on public.journey_questions
  for select
  to authenticated
  using (user_id = auth.uid());

