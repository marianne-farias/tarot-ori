-- Activate the reviewed Oraculo Ori deck without changing spread mechanics.
-- Saved readings keep their original catalog_version_id.

begin;

do $publish_oraculo$
declare
  target_catalog_id uuid;
  approved_card_count integer;
  spread_count integer;
  position_count integer;
begin
  select id into target_catalog_id
  from public.catalog_versions
  where version = 'oraculo-ori-2026-12-19'
    and status = 'review'
  for update;

  if target_catalog_id is null then
    raise exception 'Reviewed Oraculo Ori catalog was not found';
  end if;

  select count(*) into approved_card_count
  from public.cards
  where catalog_version_id = target_catalog_id
    and editorial_status = 'approved';

  select count(*) into spread_count
  from public.spreads
  where catalog_version_id = target_catalog_id;

  select count(*) into position_count
  from public.spread_positions
  where catalog_version_id = target_catalog_id;

  if approved_card_count <> 60 then
    raise exception 'Oraculo Ori catalog must have 60 approved cards; found %', approved_card_count;
  end if;

  if spread_count <> 8 or position_count <> 36 then
    raise exception 'Spread mechanics mismatch: expected 8 spreads and 36 positions; found % spreads and % positions', spread_count, position_count;
  end if;

  update public.catalog_versions
  set status = 'retired'
  where status = 'published';

  update public.catalog_versions
  set status = 'published', published_at = clock_timestamp()
  where id = target_catalog_id;
end
$publish_oraculo$;

commit;
