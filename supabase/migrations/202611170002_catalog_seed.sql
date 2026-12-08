-- Tarot Ori MVP catalog: symbolic names from the approved visual/catalog.
-- Run after 202611170001_initial_schema.sql.

do $$
declare
  catalog_id uuid;
begin
  insert into public.catalog_versions (version, status, published_at)
  values ('mvp-symbolic-2026-11-17', 'published', now())
  on conflict (version) do update
    set status = excluded.status,
        published_at = excluded.published_at
  returning id into catalog_id;

  insert into public.cards
    (catalog_version_id, card_id, number, official_name, cycle, editorial_title, keywords, force_text, reversed_text, art_path, editorial_status)
  values
    (catalog_id, 'major-1', 1, 'O Mensageiro', 'O Chamado', 'O Mensageiro', to_jsonb(array['Movimento','Escolha','Começo']), 'Um caminho começa quando você se permite dar o primeiro passo. Observe as possibilidades à sua volta sem exigir que todas as respostas estejam prontas.', null, '/assets/cards/major-1.webp', 'approved'),
    (catalog_id, 'major-2', 2, 'O Ferreiro', 'O Chamado', 'O Ferreiro', to_jsonb(array['Ação','Coragem','Construção']), 'A força também vive na constância. Olhe para o que você está construindo e para as ferramentas que já tem, antes de procurar outras.', null, '/assets/cards/major-2.webp', 'approved'),
    (catalog_id, 'major-3', 3, 'As Águas', 'O Chamado', 'As Águas', to_jsonb(array['Afeto','Valor','Sensibilidade']), 'Acolher o que você sente é uma forma de se conhecer. Seu valor não precisa ser medido pela aprovação que recebe.', null, '/assets/cards/major-3.webp', 'approved'),
    (catalog_id, 'major-4', 4, 'A Grande Mãe', 'O Chamado', 'A Grande Mãe', to_jsonb(array['Cuidado','Vínculo','Acolhimento']), 'Cuidar envolve presença e espaço. Perceba quais vínculos sustentam você e onde também precisa se deixar acolher.', null, '/assets/cards/major-4.webp', 'approved'),
    (catalog_id, 'major-5', 5, 'O Caçador', 'O Chamado', 'O Caçador', to_jsonb(array['Foco','Busca','Conhecimento']), 'Escolher um alvo também significa deixar outras possibilidades em repouso. O silêncio pode ajudar você a reconhecer o que importa agora.', null, '/assets/cards/major-5.webp', 'approved'),
    (catalog_id, 'major-6', 6, 'O Grande Pai', 'O Chamado', 'O Grande Pai', to_jsonb(array['Paciência','Integridade','Serenidade']), 'Sua integridade pode ser um ponto de apoio no meio do movimento. Sustentar o que importa nem sempre exige pressa ou rigidez.', null, '/assets/cards/major-6.webp', 'approved'),
    (catalog_id, 'major-7', 7, 'Os Gêmeos', 'O Chamado', 'Os Gêmeos', to_jsonb(array['Alegria','Escolha','Leveza']), 'Duas possibilidades podem ter valor ao mesmo tempo. Há espaço para curiosidade, para brincar e para não transformar cada escolha em uma prova.', null, '/assets/cards/major-7.webp', 'approved'),
    (catalog_id, 'major-8', 8, 'A Serpente', 'O Chamado', 'A Serpente', to_jsonb(array['Ciclos','Renovação','Movimento']), 'A vida muda de forma. Reconhecer um ciclo pode ajudar você a perceber o que deseja continuar e o que já pode deixar descansar.', null, '/assets/cards/major-8.webp', 'approved'),
    (catalog_id, 'major-9', 9, 'A Guerreira', 'A Travessia', 'A Guerreira', to_jsonb(array['Coragem','Dignidade','Limites']), 'Sua história não se resume às dificuldades que atravessou. Reconheça a firmeza que construiu e os limites que ajudam a preservar sua inteireza.', null, '/assets/cards/major-9.webp', 'approved'),
    (catalog_id, 'major-10', 10, 'A Tempestade', 'A Travessia', 'A Tempestade', to_jsonb(array['Mudança','Expressão','Libertação']), 'Nem todo movimento precisa ser controlado. Diferencie o que você pode transformar do que precisa atravessar com apoio e presença.', null, '/assets/cards/major-10.webp', 'approved'),
    (catalog_id, 'major-11', 11, 'O Trovão', 'A Travessia', 'O Trovão', to_jsonb(array['Justiça','Verdade','Responsabilidade']), 'Olhar com honestidade para uma situação inclui reconhecer tanto sua responsabilidade quanto o que não está nas suas mãos.', null, '/assets/cards/major-11.webp', 'approved'),
    (catalog_id, 'major-12', 12, 'O Véu', 'A Travessia', 'O Véu', to_jsonb(array['Intuição','Escuta','Mistério']), 'Nem tudo precisa ser compreendido de imediato. Escute suas impressões com curiosidade e dê tempo para que encontrem os fatos.', null, '/assets/cards/major-12.webp', 'approved'),
    (catalog_id, 'major-13', 13, 'A Lama', 'A Travessia', 'A Lama', to_jsonb(array['Raízes','Tempo','Transformação']), 'Há processos que acontecem devagar e fora do olhar. Respeitar seu tempo é permitir que uma nova forma se organize.', null, '/assets/cards/major-13.webp', 'approved'),
    (catalog_id, 'major-14', 14, 'A Cura', 'A Travessia', 'A Cura', to_jsonb(array['Cuidado','Renovação','Acolhimento']), 'Esta carta convida a reconhecer necessidades e buscar apoio. Cuidar de si pode começar por admitir que você não precisa dar conta de tudo.', null, '/assets/cards/major-14.webp', 'approved'),
    (catalog_id, 'major-15', 15, 'As Folhas', 'A Travessia', 'As Folhas', to_jsonb(array['Aprendizado','Natureza','Paciência']), 'Alguns saberes se aproximam pela atenção e pela prática. O que você já aprendeu pode ser cultivado com humildade e constância.', null, '/assets/cards/major-15.webp', 'approved'),
    (catalog_id, 'major-16', 16, 'Os Dois Mundos', 'O Retorno', 'Os Dois Mundos', to_jsonb(array['Integração','Fluidez','Pertencimento']), 'Você não precisa caber em uma única definição. Aspectos diferentes de si podem conversar e encontrar um ritmo próprio.', null, '/assets/cards/major-16.webp', 'approved'),
    (catalog_id, 'major-17', 17, 'A Ruptura', 'O Retorno', 'A Ruptura', to_jsonb(array['Revisão','Verdade','Desapego']), 'Rever uma estrutura pode revelar o que sustenta você. Esta é uma imagem para refletir sobre mudanças, não um anúncio de acontecimentos.', null, '/assets/cards/major-17.webp', 'approved'),
    (catalog_id, 'major-18', 18, 'A Estrela', 'O Retorno', 'A Estrela', to_jsonb(array['Esperança','Renovação','Orientação']), 'A esperança pode morar em sinais pequenos. Reconheça o que devolve fôlego e ajuda você a retomar seu próprio ritmo.', null, '/assets/cards/major-18.webp', 'approved'),
    (catalog_id, 'major-19', 19, 'O Orun', 'O Retorno', 'O Orun', to_jsonb(array['Memória','Raízes','Sonhos']), 'Suas memórias e histórias fazem parte do modo como você vê o mundo. Olhar para elas pode revelar tanto vínculos quanto novas possibilidades.', null, '/assets/cards/major-19.webp', 'approved'),
    (catalog_id, 'major-20', 20, 'O Ori', 'O Retorno', 'O Ori', to_jsonb(array['Presença','Consciência','Autoconhecimento']), 'Volte a atenção para a sua própria voz. Reconhecer o que faz sentido para você é uma prática que se renova a cada escolha.', null, '/assets/cards/major-20.webp', 'approved'),
    (catalog_id, 'major-21', 21, 'O Chamado', 'O Retorno', 'O Chamado', to_jsonb(array['Propósito','Escuta','Direção']), 'Um chamado pode ser uma pergunta que permanece. Observe o que desperta presença e vontade de participar da vida.', null, '/assets/cards/major-21.webp', 'approved'),
    (catalog_id, 'major-22', 22, 'O Axé', 'O Retorno', 'O Axé', to_jsonb(array['Vitalidade','Integração','Continuidade']), 'Reconheça a energia que circula entre suas experiências, vínculos e escolhas. Há valor em celebrar o percurso e cuidar do que o sustenta.', null, '/assets/cards/major-22.webp', 'approved')
  on conflict (catalog_version_id, card_id) do update set
    number = excluded.number,
    official_name = excluded.official_name,
    cycle = excluded.cycle,
    editorial_title = excluded.editorial_title,
    keywords = excluded.keywords,
    force_text = excluded.force_text,
    reversed_text = excluded.reversed_text,
    art_path = excluded.art_path,
    editorial_status = excluded.editorial_status;

  insert into public.spreads
    (catalog_version_id, spread_id, name, purpose, occasion, offer, example_question, practice, count, sequential)
  values
    (catalog_id, 'daily', 'Carta do dia', 'Presença no cotidiano', 'Quando quiser iniciar o dia ou fazer uma pausa de presença.', 'Uma carta para acompanhar o que seu Ori pede compreensão hoje.', 'O que meu Ori precisa compreender hoje?', 'Observe durante o dia onde essa reflexão encontra espaço.', 1, false),
    (catalog_id, 'quick-listening', 'Escuta rápida', 'Questão pontual', 'Quando uma pergunta precisa de um novo ângulo, sem uma tiragem longa.', 'Uma carta para aprofundar uma questão que está viva agora.', 'O que posso observar sobre esta situação?', 'Escolha uma pergunta da carta para levar ao seu dia.', 1, false),
    (catalog_id, 'past-present-path', 'Passado Presente Caminho', 'Contexto e direção', 'Quando quiser compreender como chegou até aqui e o que pode considerar a seguir.', 'Três cartas para reconhecer contexto, presença e direção possível.', 'O que este momento está me mostrando?', 'Anote a diferença entre uma direção possível e uma certeza.', 3, false),
    (catalog_id, 'ori-mirror', 'Espelho do Ori', 'Autoconhecimento', 'Quando quiser observar seu momento com honestidade e gentileza.', 'Um olhar cuidadoso para reconhecer o que está visível e o que pede acolhimento.', 'O que estou pronto para enxergar em mim?', 'Escolha uma percepção que possa ser acolhida sem julgamento.', 5, false),
    (catalog_id, 'ori-cross', 'Cruz do Ori', 'Compreender uma situação', 'Quando uma questão parece ter camadas e você deseja separar suas influências.', 'Cinco cartas para compreender uma situação por diferentes ângulos.', 'O que está no centro desta questão?', 'Separe o que está sob seu cuidado do que não está nas suas mãos.', 5, false),
    (catalog_id, 'ori-journey', 'Jornada do Ori', 'Mudanças e decisões', 'Quando estiver atravessando uma mudança e quiser organizar sua escuta.', 'Uma travessia em sete cartas para olhar mudanças e decisões.', 'O que esta travessia está me convidando a aprender?', 'Transforme o próximo passo em uma ação pequena e possível.', 7, false),
    (catalog_id, 'four-elements', 'Ciclo dos Quatro Elementos', 'Integração de necessidades', 'Quando quiser perceber quais dimensões da sua vida pedem atenção.', 'Uma leitura para integrar enraizamento, sentimento, transformação, compreensão e Ori.', 'Que dimensão da minha vida pede mais presença agora?', 'Escolha um elemento para cuidar de forma concreta hoje.', 5, false),
    (catalog_id, 'conversation-with-ori', 'Conversa com o Ori', 'Escuta profunda', 'Quando puder reservar tempo para uma conversa mais demorada consigo.', 'Uma escuta profunda em nove etapas, reveladas uma carta por vez.', 'O que meu Ori deseja me mostrar nesta conversa?', 'Registre o que continuar ressoando depois da última carta.', 9, true)
  on conflict (catalog_version_id, spread_id) do update set
    name = excluded.name,
    purpose = excluded.purpose,
    occasion = excluded.occasion,
    offer = excluded.offer,
    example_question = excluded.example_question,
    practice = excluded.practice,
    count = excluded.count,
    sequential = excluded.sequential;

  insert into public.spread_positions
    (catalog_version_id, spread_id, position_number, position_key, label)
  values
    (catalog_id, 'daily', 1, 'ori-comprehension', 'O que meu Ori precisa compreender hoje'),
    (catalog_id, 'quick-listening', 1, 'deep-listening', 'O que pede uma escuta mais profunda'),
    (catalog_id, 'past-present-path', 1, 'past', 'O que me trouxe até aqui'),
    (catalog_id, 'past-present-path', 2, 'present', 'Onde estou'),
    (catalog_id, 'past-present-path', 3, 'path', 'Qual caminho meu Ori está indicando'),
    (catalog_id, 'ori-mirror', 1, 'visible-self', 'O que vejo em mim'),
    (catalog_id, 'ori-mirror', 2, 'unseen-self', 'O que ainda não consigo ver'),
    (catalog_id, 'ori-mirror', 3, 'welcoming', 'O que pede acolhimento'),
    (catalog_id, 'ori-mirror', 4, 'transformation', 'O que precisa ser transformado'),
    (catalog_id, 'ori-mirror', 5, 'continuation', 'Como seguir'),
    (catalog_id, 'ori-cross', 1, 'center', 'Centro da questão'),
    (catalog_id, 'ori-cross', 2, 'influence', 'O que influencia'),
    (catalog_id, 'ori-cross', 3, 'movement', 'O movimento possível'),
    (catalog_id, 'ori-cross', 4, 'support', 'O que sustenta'),
    (catalog_id, 'ori-cross', 5, 'teaching', 'O ensinamento'),
    (catalog_id, 'ori-journey', 1, 'where-i-am', 'Onde estou'),
    (catalog_id, 'ori-journey', 2, 'leaving', 'O que preciso deixar'),
    (catalog_id, 'ori-journey', 3, 'learning', 'O que preciso aprender'),
    (catalog_id, 'ori-journey', 4, 'birth', 'O que precisa nascer'),
    (catalog_id, 'ori-journey', 5, 'strength', 'O que me fortalece'),
    (catalog_id, 'ori-journey', 6, 'next-step', 'Próximo passo'),
    (catalog_id, 'ori-journey', 7, 'purpose', 'O propósito dessa travessia'),
    (catalog_id, 'four-elements', 1, 'ile', 'Ilé e o que pede enraizamento'),
    (catalog_id, 'four-elements', 2, 'omi', 'Omi e o que precisa ser sentido'),
    (catalog_id, 'four-elements', 3, 'ina', 'Iná e o que precisa ser transformado'),
    (catalog_id, 'four-elements', 4, 'emi', 'Èmí e o que precisa ser compreendido'),
    (catalog_id, 'four-elements', 5, 'ori', 'Ori e a integração de tudo'),
    (catalog_id, 'conversation-with-ori', 1, 'moment', 'Meu momento'),
    (catalog_id, 'conversation-with-ori', 2, 'root', 'Minha raiz'),
    (catalog_id, 'conversation-with-ori', 3, 'emotion', 'Minha emoção'),
    (catalog_id, 'conversation-with-ori', 4, 'action', 'Minha ação'),
    (catalog_id, 'conversation-with-ori', 5, 'consciousness', 'Minha consciência'),
    (catalog_id, 'conversation-with-ori', 6, 'challenge', 'O desafio'),
    (catalog_id, 'conversation-with-ori', 7, 'learning', 'O aprendizado'),
    (catalog_id, 'conversation-with-ori', 8, 'calling', 'O chamado'),
    (catalog_id, 'conversation-with-ori', 9, 'integration', 'A integração')
  on conflict (catalog_version_id, spread_id, position_number) do update set
    position_key = excluded.position_key,
    label = excluded.label;
end $$;
