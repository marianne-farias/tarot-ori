-- Align the published Oráculo Ori card title and description with its artwork.
begin;

update public.cards as c
set official_name = 'O Amparo',
    editorial_title = 'O Amparo',
    force_text = 'Descobrimos que existir também é estabelecer vínculos. O amparo guarda a experiência de ser acolhido, nutrido e cuidado. É onde podemos baixar a guarda, descansar e reconhecer que a vulnerabilidade encontra lugar nas relações que nos sustentam. A experiência de pertencer pode nos dar coragem para explorar o mundo sem perder de vista o lugar de onde partimos.

O Amparo fala das relações nas quais podemos existir sem precisar demonstrar força o tempo inteiro. A experiência de receber cuidado é tão importante quanto a de oferecê-lo. Em uma leitura, a carta ajuda a distinguir o amparo que respeita nossa autonomia de um cuidado que acaba restringindo nossos movimentos. Também convida a reconhecer os lugares onde é possível pedir ajuda.'
from public.catalog_versions as cv
where c.catalog_version_id = cv.id
  and cv.version = 'oraculo-ori-2026-12-19'
  and c.card_id = 'jornada-04';

commit;
