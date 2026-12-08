-- Uma resposta da Jornada pode ser guardada uma única vez para cada pergunta.
-- A trava no banco complementa a proteção do botão no frontend e cobre abas
-- duplicadas ou duas solicitações concorrentes.
create unique index if not exists diary_entries_one_journey_answer_per_question
  on public.diary_entries (source_question_id)
  where type = 'journey_answer' and source_question_id is not null;
