import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const cards = JSON.parse(await readFile(resolve(root, 'shared/oraculo-catalog.json'), 'utf8'));

if (cards.length !== 60) throw new Error(`Expected 60 cards; found ${cards.length}.`);
const ids = new Set(cards.map(({ id }) => id));
if (ids.size !== 60) throw new Error('Card IDs must be unique.');

const rows = cards.map((card) => ({
  id: card.id,
  number: card.number,
  official_name: card.officialName,
  editorial_title: card.editorialTitle,
  cycle: card.cycle,
  keywords: card.keywords,
  force_text: card.forceText,
  reversed_text: card.reversedText,
  cultural_attributes: {
    group: card.group,
    group_name: card.groupName,
    theme: card.theme,
    associated_orixa: card.associatedOrixa,
    reflection_question: card.reflectionQuestion,
    source_number: card.sourceNumber,
    source_document: card.sourceDocument,
    source_asset: card.sourceAsset,
  },
  art_path: card.image,
  editorial_status: 'approved',
}));

const appCards = cards.map((card) => ({
  id: card.id,
  number: card.number,
  name: card.officialName,
  group: card.group,
  groupName: card.groupName,
  cycle: card.cycle,
  keywords: card.keywords.join(' · '),
  text: card.forceText,
  reversed: card.reversedText,
  question: card.reflectionQuestion,
  practice: 'Leve esta pergunta para o seu dia, sem pressa de encontrar uma resposta.',
  image: card.image,
}));

const json = JSON.stringify(rows, null, 2);
const migration = `-- Prepare the Oráculo Ori catalog for editorial review.
-- This migration does not publish or activate the new catalog.
-- Existing catalog versions, saved readings, spreads, and spread positions remain intact.

begin;

alter table public.cards
  drop constraint if exists cards_catalog_version_id_number_key;

alter table public.cards
  add constraint cards_version_cycle_number_unique
  unique (catalog_version_id, cycle, number);

do $oraculo_migration$
declare
  new_catalog_id uuid;
  source_catalog_id uuid;
  source_spread_count integer;
  source_position_count integer;
begin
  select id into source_catalog_id
  from public.catalog_versions
  where version = 'mvp-editorial-2026-11-26';

  if source_catalog_id is null then
    raise exception 'Source catalog mvp-editorial-2026-11-26 was not found';
  end if;

  select count(*) into source_spread_count
  from public.spreads where catalog_version_id = source_catalog_id;
  select count(*) into source_position_count
  from public.spread_positions where catalog_version_id = source_catalog_id;

  insert into public.catalog_versions (version, status, published_at)
  values ('oraculo-ori-2026-12-19', 'review', null)
  on conflict (version) do update
    set status = 'review', published_at = null
  returning id into new_catalog_id;

  insert into public.cards (
    catalog_version_id, card_id, number, official_name, cycle,
    editorial_title, keywords, force_text, reversed_text,
    cultural_attributes, art_path, editorial_status
  )
  select
    new_catalog_id, c.id, c.number, c.official_name, c.cycle,
    c.editorial_title, c.keywords, c.force_text, c.reversed_text,
    c.cultural_attributes, c.art_path, c.editorial_status
  from jsonb_to_recordset($oraculo_cards$${json}$oraculo_cards$::jsonb) as c(
    id text,
    number integer,
    official_name text,
    editorial_title text,
    cycle text,
    keywords jsonb,
    force_text text,
    reversed_text text,
    cultural_attributes jsonb,
    art_path text,
    editorial_status text
  )
  on conflict (catalog_version_id, card_id) do update set
    number = excluded.number,
    official_name = excluded.official_name,
    cycle = excluded.cycle,
    editorial_title = excluded.editorial_title,
    keywords = excluded.keywords,
    force_text = excluded.force_text,
    reversed_text = excluded.reversed_text,
    cultural_attributes = excluded.cultural_attributes,
    art_path = excluded.art_path,
    editorial_status = excluded.editorial_status;

  insert into public.spreads (
    catalog_version_id, spread_id, name, purpose, occasion, offer,
    example_question, practice, count, sequential
  )
  select
    new_catalog_id, spread_id, name, purpose, occasion, offer,
    example_question, practice, count, sequential
  from public.spreads
  where catalog_version_id = source_catalog_id
  on conflict (catalog_version_id, spread_id) do update set
    name = excluded.name,
    purpose = excluded.purpose,
    occasion = excluded.occasion,
    offer = excluded.offer,
    example_question = excluded.example_question,
    practice = excluded.practice,
    count = excluded.count,
    sequential = excluded.sequential;

  insert into public.spread_positions (
    catalog_version_id, spread_id, position_number, position_key, label
  )
  select
    new_catalog_id, spread_id, position_number, position_key, label
  from public.spread_positions
  where catalog_version_id = source_catalog_id
  on conflict (catalog_version_id, spread_id, position_number) do update set
    position_key = excluded.position_key,
    label = excluded.label;

  if (select count(*) from public.cards where catalog_version_id = new_catalog_id) <> 60 then
    raise exception 'Oráculo Ori review catalog must contain exactly 60 cards';
  end if;

  if (select count(*) from public.spreads where catalog_version_id = new_catalog_id) <> source_spread_count
     or (select count(*) from public.spread_positions where catalog_version_id = new_catalog_id) <> source_position_count then
    raise exception 'Spread definitions or positions differ from the source catalog';
  end if;
end
$oraculo_migration$;

commit;
`;

const target = resolve(root, 'supabase/migrations/202612190001_oraculo_ori_catalog_review.sql');
await writeFile(target, migration, 'utf8');
const appCatalog = resolve(root, 'shared/oraculo-editorial-cards.js');
await writeFile(appCatalog, `// Generated from shared/oraculo-catalog.json.\nexport const oraculoEditorialCards = ${JSON.stringify(appCards, null, 2)};\n`, 'utf8');
process.stdout.write(`Generated ${target} with ${cards.length} cards.\n`);
