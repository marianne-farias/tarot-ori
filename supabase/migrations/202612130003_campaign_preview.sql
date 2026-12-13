-- Campanha interna para validar o fluxo completo dentro de /trinca.
-- Os registros continuam nas tabelas permanentes e permanecem acessíveis no Ori.

insert into public.campaigns (slug, status, starts_at, analysis_at, closing_at, ends_at, config)
values (
  'jornada-2027-preview',
  'active',
  '2026-11-20 00:00:00-03',
  '2026-12-01 00:00:00-03',
  '2027-01-20 00:00:00-03',
  '2027-02-01 23:59:59-03',
  '{"name":"Sua Jornada 2027 · Prévia interna","journey_free":true,"minimum_sources":3,"report_window_days":30,"internal_preview":true}'::jsonb
)
on conflict (slug) do update
set status = excluded.status,
    starts_at = excluded.starts_at,
    analysis_at = excluded.analysis_at,
    closing_at = excluded.closing_at,
    ends_at = excluded.ends_at,
    config = excluded.config,
    updated_at = now();

update public.campaigns
set config = config || '{"journey_free":true}'::jsonb,
    updated_at = now()
where slug = 'jornada-2027';
