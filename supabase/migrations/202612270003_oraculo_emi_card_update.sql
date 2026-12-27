-- Prepare the December 27 Oráculo Ori catalog revision for editorial review.
-- This migration does not publish or activate the new catalog.
-- Existing catalog versions, saved readings, spreads, and spread positions remain intact.

begin;

do $oraculo_migration$
declare
  new_catalog_id uuid;
  source_catalog_id uuid;
  source_spread_count integer;
  source_position_count integer;
begin
  select id into source_catalog_id
  from public.catalog_versions
  where version = 'oraculo-ori-2026-12-19';

  if source_catalog_id is null then
    raise exception 'Source catalog oraculo-ori-2026-12-19 was not found';
  end if;

  select count(*) into source_spread_count
  from public.spreads where catalog_version_id = source_catalog_id;
  select count(*) into source_position_count
  from public.spread_positions where catalog_version_id = source_catalog_id;

  insert into public.catalog_versions (version, status, published_at)
  values ('oraculo-ori-2026-12-27', 'review', null)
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
  from jsonb_to_recordset($oraculo_cards$[
  {
    "id": "jornada-01",
    "number": 1,
    "official_name": "A Encruzilhada",
    "editorial_title": "A Encruzilhada",
    "cycle": "O Chamado",
    "keywords": [
      "Possibilidade",
      "Escolha",
      "Caminhos",
      "Comunicação",
      "Início"
    ],
    "force_text": "Toda caminhada começa diante de uma possibilidade. Antes do primeiro passo, há o instante em que os caminhos se apresentam e percebemos que podemos escolher. Cada direção inaugura uma experiência e nos coloca diante da responsabilidade de atravessá-la. Na narrativa do oráculo, Exu abre a jornada: o caminho existe, mas ainda precisamos percorrê-lo. É dessa escolha que nasce a necessidade de agir.\n\nA Encruzilhada pode aparecer quando há mais de uma possibilidade de trabalho, relacionamento ou modo de conduzir uma situação. Nem sempre é possível conhecer as consequências antes de escolher. Nesta carta, o importante é reconhecer as alternativas que realmente existem, distinguir a própria vontade das expectativas alheias e assumir o primeiro passo possível.",
    "reversed_text": "Indecisão prolongada, dispersão, fuga das escolhas, precipitação ou tentativa de controlar todas as consequências.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A possibilidade",
      "associated_orixa": "Exu",
      "reflection_question": "Que possibilidade tenho diante de mim e o que preciso considerar antes de escolher?",
      "source_number": "01",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Exú.pdf"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-01.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-02",
    "number": 2,
    "official_name": "A Forja",
    "editorial_title": "A Forja",
    "cycle": "O Chamado",
    "keywords": [
      "Ação",
      "Domínio",
      "Coragem",
      "Esforço",
      "Instrumentos"
    ],
    "force_text": "Depois de reconhecer o caminho, é preciso construir os meios para atravessá-lo. A vontade encontra a matéria; o que desejamos começa a exigir esforço, prática e disposição para aprender. Descobrimos que podemos interferir no mundo e transformar parte daquilo que encontramos. Quando nossas ações começam a produzir mudanças, surge outra pergunta: quem somos dentro desse mundo que ajudamos a construir?\n\nA Forja fala dos recursos que precisamos desenvolver para sustentar aquilo que desejamos. Aprender um ofício, estabelecer uma fronteira ou tornar concreta uma decisão são experiências que exigem prática. Há diferença entre empregar a força para abrir caminho e empregá-la para vencer qualquer resistência. O valor da ação está também em saber a que ela serve.",
    "reversed_text": "Agressividade, inquietação, imposição, trabalho sem direção ou dificuldade de passar da intenção à prática.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A ação",
      "associated_orixa": "Ogum",
      "reflection_question": "Que instrumentos preciso desenvolver para tornar possível a mudança que desejo?",
      "source_number": "02",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Ogum.pdf"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-02.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-03",
    "number": 3,
    "official_name": "O Espelho",
    "editorial_title": "O Espelho",
    "cycle": "O Chamado",
    "keywords": [
      "Identidade",
      "Autoestima",
      "Sensibilidade",
      "Desejo",
      "Reconhecimento"
    ],
    "force_text": "O olhar se volta para dentro. Começamos a distinguir os próprios desejos, perceber nossas sensibilidades e reconhecer o que valorizamos, inclusive longe do olhar das outras pessoas. O espelho permite observar tanto as qualidades que acolhemos quanto aquilo que ainda temos dificuldade de aceitar. O reconhecimento de si abre espaço para uma necessidade igualmente humana: receber cuidado.\n\nO Espelho pode iluminar a relação com a própria imagem, os desejos que escondemos para agradar a alguém e a tendência de medir nossa importância pelo reconhecimento externo. Ao se olhar com atenção, o Ori pode descobrir preferências que deixou de cultivar e necessidades que nunca chegou a nomear. Conhecer-se inclui ser capaz de reconhecer o que ainda não gosta de ver.",
    "reversed_text": "Dependência de aprovação, comparação, idealização da imagem ou dificuldade de perceber o próprio valor.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "O reconhecimento",
      "associated_orixa": "Oxum",
      "reflection_question": "O que reconheço em mim quando não preciso corresponder às expectativas de ninguém?",
      "source_number": "03",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Oxum_.pdf"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-03.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-04",
    "number": 4,
    "official_name": "O Amparo",
    "editorial_title": "O Amparo",
    "cycle": "O Chamado",
    "keywords": [
      "Acolhimento",
      "Vínculo",
      "Amparo",
      "Pertencimento",
      "Confiança"
    ],
    "force_text": "Descobrimos que existir também é estabelecer vínculos. O amparo guarda a experiência de ser acolhido, nutrido e cuidado. É onde podemos baixar a guarda, descansar e reconhecer que a vulnerabilidade encontra lugar nas relações que nos sustentam. A experiência de pertencer pode nos dar coragem para explorar o mundo sem perder de vista o lugar de onde partimos.\n\nO Amparo fala das relações nas quais podemos existir sem precisar demonstrar força o tempo inteiro. A experiência de receber cuidado é tão importante quanto a de oferecê-lo. Em uma leitura, a carta ajuda a distinguir o amparo que respeita nossa autonomia de um cuidado que acaba restringindo nossos movimentos. Também convida a reconhecer os lugares onde é possível pedir ajuda.",
    "reversed_text": "Medo de depender, proteção sufocante, abandono das próprias necessidades ou necessidade constante de amparo.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "O pertencimento",
      "associated_orixa": "Iemanjá",
      "reflection_question": "Onde posso receber cuidado sem abrir mão de quem sou?",
      "source_number": "04",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Iemanjá.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-04.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-05",
    "number": 5,
    "official_name": "A Flecha",
    "editorial_title": "A Flecha",
    "cycle": "O Chamado",
    "keywords": [
      "Foco",
      "Busca",
      "Atenção",
      "Escolha",
      "Propósito"
    ],
    "force_text": "O mundo se amplia diante de nós. Já experimentamos nossa capacidade de agir, de reconhecer o próprio valor e de criar vínculos. Agora, entre tantos caminhos possíveis, precisamos perceber aquilo que realmente desejamos buscar. A flecha concentra a atenção em uma direção. Escolher aonde ir também exige compreender o que desejamos preservar pelo percurso.\n\nNem todo objeto de interesse merece o mesmo investimento de energia. A Flecha aproxima o Ori da pergunta sobre o que está buscando e por quê. Pode representar a escolha de uma meta, o aprofundamento de um estudo ou a decisão de recusar caminhos que desviam nossa atenção. Uma direção clara pode admitir mudanças de percurso sem perder de vista aquilo que importa.",
    "reversed_text": "Dispersão, obsessão por resultados, rigidez diante dos imprevistos ou objetivos definidos por outras pessoas.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A direção",
      "associated_orixa": "Oxóssi",
      "reflection_question": "O que merece a minha atenção neste momento, e o que posso deixar de perseguir?",
      "source_number": "05",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Oxóssi.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-05.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-06",
    "number": 6,
    "official_name": "O Princípio",
    "editorial_title": "O Princípio",
    "cycle": "O Chamado",
    "keywords": [
      "Valores",
      "Coerência",
      "Convicção",
      "Responsabilidade",
      "Ética"
    ],
    "force_text": "Ao escolher uma direção, encontramos nossos valores. Aos poucos, construímos referências interiores para orientar as decisões que tomamos. Há princípios que permanecem importantes mesmo quando sustentá-los exige renúncias ou nos coloca diante de escolhas difíceis. Conhecer o que nos orienta não elimina a complexidade da vida. Ainda podemos encontrar respostas que nunca havíamos imaginado.\n\nO Princípio pode surgir diante de uma negociação difícil, de uma promessa feita ou de uma situação em que seria mais cômodo agir contra o que acreditamos. Coerência exige examinar as próprias atitudes, inclusive quando ninguém mais conhece nossas escolhas. Há valores que amadurecem quando encontramos outras experiências, e rever uma crença com honestidade também pode ser um exercício de integridade.",
    "reversed_text": "Rigidez moral, julgamento constante, contradição entre discurso e ação ou abandono dos próprios valores por conveniência.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A coerência",
      "associated_orixa": "Oxalá",
      "reflection_question": "Que valor quero preservar na decisão que estou prestes a tomar?",
      "source_number": "06",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Oxalá.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-06.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-07",
    "number": 7,
    "official_name": "O Brincar",
    "editorial_title": "O Brincar",
    "cycle": "O Chamado",
    "keywords": [
      "Curiosidade",
      "Leveza",
      "Experimentação",
      "Criatividade",
      "Espontaneidade"
    ],
    "force_text": "A vida nos convida a experimentar. O brincar devolve movimento àquilo que começou a endurecer, permitindo rever certezas, imaginar outras respostas e encontrar alternativas onde antes parecia haver apenas uma saída. A descoberta pode acontecer com curiosidade, leveza e prazer. Ao experimentar diferentes maneiras de existir, percebemos que somos capazes de mudar, assim como muda tudo o que nos cerca.\n\nO Brincar fala da liberdade de testar uma possibilidade antes de saber se ela dará certo. A carta encontra lugar nos momentos de criação, na recuperação de interesses esquecidos e nas relações em que a seriedade tomou todo o espaço. O direito ao prazer, à descoberta e ao erro permite aprender sem transformar cada experiência em prova de competência.",
    "reversed_text": "Fuga das responsabilidades, necessidade de aprovação, medo de errar ou perda da espontaneidade.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A reinvenção",
      "associated_orixa": "Ibeji",
      "reflection_question": "Em que parte da minha vida posso voltar a experimentar sem exigir um resultado imediato?",
      "source_number": "07",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Ibeji.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-07.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-08",
    "number": 8,
    "official_name": "A Transmutação",
    "editorial_title": "A Transmutação",
    "cycle": "O Chamado",
    "keywords": [
      "Ciclos",
      "Transformação",
      "Continuidade",
      "Renovação",
      "Impermanência"
    ],
    "force_text": "Aquilo que começa se transforma. O que termina pode retornar sob outra forma. Mesmo quando revisitamos um lugar conhecido, carregamos experiências que antes não possuíamos. A espiral nos oferece uma imagem para compreender esse movimento da vida. Assim se encerra O Chamado. Reconhecer a impermanência nos prepara para a próxima experiência: aceitar que nós também precisaremos mudar.\n\nA Transmutação ilumina mudanças que ultrapassam uma simples troca de direção. Uma experiência pode retornar sob outra forma porque também mudou a pessoa que a atravessa. Em uma leitura, a espiral é a imagem que permite observar repetições, reconhecer o que aprendemos e distinguir os padrões que merecem continuidade daqueles que pedem outra resposta. A renovação não apaga a história anterior; incorpora o que ela deixou.",
    "reversed_text": "Repetição inconsciente, resistência aos ciclos, apego a uma versão anterior de si ou busca incessante por mudanças.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A natureza dos ciclos",
      "associated_orixa": "Oxumaré",
      "reflection_question": "O que retornou à minha vida de uma maneira diferente, e como posso me relacionar com isso agora?",
      "source_number": "08",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Oxumaré.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-08.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-09",
    "number": 9,
    "official_name": "A Ferida",
    "editorial_title": "A Ferida",
    "cycle": "A Travessia",
    "keywords": [
      "Dignidade",
      "Limites",
      "Integridade",
      "Respeito",
      "Reparação"
    ],
    "force_text": "Nem tudo o que encontramos pelo caminho nos acolhe. Há experiências que atravessam nossos limites e nos fazem questionar o que acreditávamos merecer. A ferida torna visível o lugar que precisa de cuidado, mas não resume a história de quem a carrega. A integridade está na possibilidade de recuperar aquilo que nos pertence e estabelecer limites. Reconhecer o que nos feriu pode exigir deixar alguma coisa para trás.\n\nA experiência representada por Obá nesta carta é a recuperação da própria dignidade, e não a obrigação de aceitar sofrimento. A Ferida permite reconhecer situações em que o desejo de ser amado, aceito ou leal levou alguém a abrir mão de si. A reparação pode começar com um limite, com a procura de apoio ou com a decisão de não permanecer em um lugar onde o respeito deixou de existir.",
    "reversed_text": "Autonegação, tolerância a desrespeito, vergonha, ressentimento alimentado ou dificuldade de reconhecer os próprios limites.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A integridade",
      "associated_orixa": "Obá",
      "reflection_question": "Que parte de mim precisa ser protegida para que eu possa recuperar minha inteireza?",
      "source_number": "09",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Obá.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-09.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-10",
    "number": 10,
    "official_name": "A Tempestade",
    "editorial_title": "A Tempestade",
    "cycle": "A Travessia",
    "keywords": [
      "Mudança",
      "Movimento",
      "Desprendimento",
      "Coragem",
      "Travessia"
    ],
    "force_text": "O vento modifica a paisagem. Aquilo que parecia permanente se movimenta e algumas estruturas deixam de fazer sentido. A tempestade nos apresenta a força necessária para atravessar mudanças, sobretudo quando já não podemos conservar tudo como antes. Quando o vento passa, chega o momento de observar aquilo que permaneceu e reconhecer as consequências das escolhas que fizemos.\n\nA Tempestade pode aparecer quando uma mudança já está em curso e insistir nas condições anteriores exige um esforço crescente. Ela ajuda a reconhecer o que pode ser preservado, o que precisa ser revisto e o que não está sob nosso controle. Atravessar uma mudança com coragem inclui procurar abrigo, respeitar o próprio ritmo e não confundir impulso com necessidade.",
    "reversed_text": "Desorganização, reação impulsiva, resistência a mudanças inevitáveis ou destruição de vínculos e estruturas por precipitação.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "O desprendimento",
      "associated_orixa": "Iansã",
      "reflection_question": "O que posso deixar partir sem abandonar aquilo que ainda merece meu cuidado?",
      "source_number": "10",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/iansã.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-10.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-11",
    "number": 11,
    "official_name": "A Balança",
    "editorial_title": "A Balança",
    "cycle": "A Travessia",
    "keywords": [
      "Justiça",
      "Responsabilidade",
      "Reparação",
      "Discernimento",
      "Proporção"
    ],
    "force_text": "Depois da mudança, precisamos avaliar nossas ações com honestidade. Reconhecer o impacto das próprias escolhas permite distinguir aquilo que nos cabe reparar das responsabilidades que pertencem a outras pessoas. A balança representa esse exercício de discernimento. Nem todas as respostas, porém, estão disponíveis quando desejamos encontrá-las. Há situações que ainda precisamos aprender a compreender.\n\nA Balança propõe olhar para os fatos e considerar as consequências de cada escolha. Pode falar de acordos, conflitos, promessas e responsabilidades compartilhadas. Há decisões que exigem reconhecer um erro; outras exigem que paremos de assumir a culpa pelo que não nos pertence. A avaliação justa de uma situação precisa incluir o contexto, os limites e o impacto sobre as pessoas envolvidas.",
    "reversed_text": "Autocondenação, parcialidade, rigidez, transferência de culpa ou exigência de que os outros respondam por nossas escolhas.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A responsabilidade",
      "associated_orixa": "Xangô",
      "reflection_question": "O que me cabe reconhecer ou reparar nesta situação, e o que não é minha responsabilidade?",
      "source_number": "11",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Xangô.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-11.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-12",
    "number": 12,
    "official_name": "O Véu",
    "editorial_title": "O Véu",
    "cycle": "A Travessia",
    "keywords": [
      "Mistério",
      "Intimidade",
      "Limites",
      "Observação",
      "Incerteza"
    ],
    "force_text": "Encontramos os limites do que podemos compreender. Há sentimentos que ainda não têm nome, experiências que precisam de proteção e respostas que permanecem encobertas. O véu nos aproxima do desconhecido e daquilo que merece permanecer resguardado em nossa intimidade. O que ainda não conseguimos compreender precisa de tempo.\n\nO Véu fala daquilo que não precisa ser revelado antes que exista segurança para fazê-lo. Uma conversa pode pedir tempo, uma decisão pode depender de informações ainda ausentes e um sentimento pode amadurecer longe do julgamento externo. Respeitar a intimidade de si e dos outros faz parte da experiência desta carta. O desconhecido merece investigação cuidadosa, sem conclusões tiradas apenas daquilo que imaginamos.",
    "reversed_text": "Suposições, invasão da intimidade, segredo usado para manipular, evasão ou necessidade de certezas imediatas.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "O mistério",
      "associated_orixa": "Ewá",
      "reflection_question": "O que ainda não consigo saber, e de que modo posso respeitar esse intervalo?",
      "source_number": "12",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Ewá.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-12.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-13",
    "number": 13,
    "official_name": "O Tempo",
    "editorial_title": "O Tempo",
    "cycle": "A Travessia",
    "keywords": [
      "Paciência",
      "Maturação",
      "Memória",
      "Ciclos",
      "Aceitação"
    ],
    "force_text": "Cada transformação possui seu próprio ritmo. Algumas experiências precisam terminar; outras precisam repousar antes que possamos descobrir o que produziram em nós. O tempo ensina a reconhecer os processos que não podemos apressar. Quando deixamos de lutar contra o ritmo de uma experiência, podemos perceber com mais clareza o que ainda precisa de atenção e cuidado.\n\nO Tempo aproxima o Ori dos processos que não respondem à urgência. Uma perda, um aprendizado ou uma reconstrução podem exigir mais tempo do que gostaríamos. A carta permite distinguir aquilo que amadurece durante a espera das situações em que esperar se tornou uma forma de evitar uma decisão. Há uma sabedoria em acompanhar o momento presente sem exigir que ele pareça com o passado ou com o futuro imaginado.",
    "reversed_text": "Impaciência, imobilidade, apego ao passado, pressa por superar experiências ou adiamento de escolhas necessárias.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A maturação",
      "associated_orixa": "Nanã",
      "reflection_question": "O que precisa de tempo e o que estou adiando por medo de agir?",
      "source_number": "13",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Nanã.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-13.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-14",
    "number": 14,
    "official_name": "A Pele",
    "editorial_title": "A Pele",
    "cycle": "A Travessia",
    "keywords": [
      "Cuidado",
      "Corpo",
      "Exposição",
      "Fragilidade",
      "Respeito"
    ],
    "force_text": "A pele marca a fronteira entre nossa intimidade e o mundo. Nela encontramos sinais daquilo que atravessamos, inclusive marcas que tentamos esconder. Ao reconhecer as próprias fragilidades, podemos permitir que elas recebam cuidado sem que isso diminua nosso valor. A experiência do cuidado também nos ensina. Começamos a descobrir o conhecimento que ficou depois de cada travessia.\n\nA Pele aproxima a leitura dos limites do corpo, da intimidade e das marcas que a vida deixa. Reconhecer a vulnerabilidade não exige expor tudo: é possível escolher com quem compartilhar uma experiência e que proteção oferecer a si. A carta pode convidar a buscar companhia ou cuidado apropriado, especialmente quando a necessidade de parecer forte impede que se reconheça um sofrimento.",
    "reversed_text": "Negligência do próprio cuidado, vergonha das marcas, exposição sem consentimento ou isolamento diante da necessidade de apoio.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A vulnerabilidade",
      "associated_orixa": "Omolú",
      "reflection_question": "Que fragilidade tenho tentado esconder quando poderia lhe oferecer cuidado?",
      "source_number": "14",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Omolú.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-14.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-15",
    "number": 15,
    "official_name": "A Folha",
    "editorial_title": "A Folha",
    "cycle": "A Travessia",
    "keywords": [
      "Conhecimento",
      "Observação",
      "Prática",
      "Sabedoria",
      "Atenção"
    ],
    "force_text": "Aquilo que vivemos começa a produzir sabedoria. Aprendemos a observar diferenças, reconhecer circunstâncias e compreender que cada experiência exige uma forma particular de atenção. O aprendizado se revela também na capacidade de escolher como agir diante daquilo que conhecemos. A folha encerra a Travessia: a experiência se transforma em conhecimento. Podemos retornar, já diferentes de quem partiu.\n\nA Folha fala da inteligência que nasce da convivência prolongada com uma realidade. Aprender envolve perceber particularidades, reconhecer limites do próprio conhecimento e aceitar a orientação de quem possui experiência. Em uma leitura, pode representar o momento de investigar melhor uma situação, experimentar formas mais cuidadosas de conduzi-la ou transformar um aprendizado em prática cotidiana.",
    "reversed_text": "Aplicação de respostas prontas, excesso de confiança, recusa em aprender ou acúmulo de conhecimento sem uso consciente.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "O aprendizado",
      "associated_orixa": "Ossain",
      "reflection_question": "O que a experiência recente me ensinou e como posso levar esse aprendizado para a vida?",
      "source_number": "15",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/Ossain.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-15.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-16",
    "number": 16,
    "official_name": "As Duas Margens",
    "editorial_title": "As Duas Margens",
    "cycle": "O Retorno",
    "keywords": [
      "Pluralidade",
      "Integração",
      "Aceitação",
      "Flexibilidade",
      "Inteireza"
    ],
    "force_text": "Depois de tantas experiências, percebemos que diferentes maneiras de existir podem conviver em nós. A força e a delicadeza, a autonomia e a necessidade de cuidado, aquilo que fomos e aquilo que estamos nos tornando. As duas margens pertencem ao mesmo rio. Aceitar essas dimensões pode devolver parte da energia que antes gastávamos tentando mantê-las separadas.\n\nAs Duas Margens iluminam conflitos nos quais sentimos que escolher uma parte de nós significa abandonar outra. Podemos desejar independência e continuar valorizando a companhia; podemos estabelecer limites sem renunciar à delicadeza. Essa integração exige descobrir em quais circunstâncias cada aspecto encontra lugar, sem transformar a própria identidade numa escolha definitiva entre extremos.",
    "reversed_text": "Divisão interna, negação de necessidades, rigidez identitária ou tentativa de se adaptar a expectativas incompatíveis.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A integração",
      "associated_orixa": "Logunedê",
      "reflection_question": "Que partes de mim tenho tratado como opostas, embora possam conviver?",
      "source_number": "16",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/LOGUNEDÉ.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-16.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-17",
    "number": 17,
    "official_name": "O Axé",
    "editorial_title": "O Axé",
    "cycle": "O Retorno",
    "keywords": [
      "Vitalidade",
      "Reciprocidade",
      "Potência",
      "Presença",
      "Renovação"
    ],
    "force_text": "Voltamos a reconhecer aquilo que nos alimenta: os encontros, os vínculos, os ambientes, os gestos e as experiências que renovam nossa disposição para viver. Na linguagem autoral desta carta, a vitalidade e a circulação da força ajudam a pensar a potência de existir, sem esgotar o sentido religioso do axé. Quando a vida volta a encontrar espaço dentro de nós, conseguimos imaginar o amanhã.\n\nNa leitura, O Axé convida a observar como a força circula na vida cotidiana: o que nos anima, os vínculos que nos fortalecem e o que oferecemos em troca. Há ambientes em que recuperamos disposição simplesmente por nos sentirmos pertencentes. A vitalidade também precisa de condições, limites e cuidado. Esse sentido pertence à proposta simbólica do oráculo e não pretende definir ou medir o axé religioso.",
    "reversed_text": "Esgotamento, relações sem reciprocidade, exigência de disponibilidade permanente ou afastamento das fontes de cuidado.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A potência de existir",
      "associated_orixa": null,
      "reflection_question": "Quais experiências renovam minha disposição para viver e como posso cuidar delas?",
      "source_number": "17",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/O Chamado.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-17.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-18",
    "number": 18,
    "official_name": "A Aurora",
    "editorial_title": "A Aurora",
    "cycle": "O Retorno",
    "keywords": [
      "Esperança",
      "Abertura",
      "Confiança",
      "Possibilidade",
      "Recomeço"
    ],
    "force_text": "Depois de tudo o que atravessamos, voltamos a enxergar possibilidades. A aurora é o instante em que a luz retorna: o dia ainda está se formando, mas já conseguimos perceber alguns de seus contornos. A esperança permite imaginar um futuro mesmo sem conhecer sua forma. Antes de seguir adiante, voltamos o olhar para aquilo que nos trouxe até aqui.\n\nA Aurora fala dos momentos em que uma pequena possibilidade se torna visível após um período de incerteza. Pode ser um interesse que retorna, um plano que começa a adquirir contorno ou a vontade de participar novamente de algo. O futuro ainda não está pronto. A esperança amadurece quando conseguimos reconhecer os primeiros sinais de mudança e cuidar das condições necessárias para que cresçam.",
    "reversed_text": "Expectativa idealizada, esperança usada para adiar decisões, desesperança ou exigência de garantias antes de recomeçar.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A esperança",
      "associated_orixa": null,
      "reflection_question": "Qual possibilidade começa a ganhar forma e que cuidado posso oferecer a ela agora?",
      "source_number": "18",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/A Estrela.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-18.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-19",
    "number": 19,
    "official_name": "O Orun",
    "editorial_title": "O Orun",
    "cycle": "O Retorno",
    "keywords": [
      "Origem",
      "Memória",
      "Herança",
      "Ancestralidade",
      "Continuidade"
    ],
    "force_text": "Reconhecemos que nossa história começou antes de nós. Carregamos memórias, conhecimentos, vínculos, ausências e marcas das pessoas que participaram da construção da nossa existência. Podemos reconhecer aquilo que nos foi transmitido e escolher o que desejamos continuar transmitindo. Depois de olhar para as histórias que chegaram até nós, resta uma pergunta: qual caminho escolhemos chamar de nosso?\n\nNa construção autoral desta carta, a ancestralidade aproxima o Ori das histórias, das pessoas e dos conhecimentos que precedem sua existência. Alguns legados encontram lugar nas práticas da família ou da comunidade; outros sobrevivem em lembranças e gestos que aprendemos sem perceber. Honrar o que recebemos também pode envolver reconhecer aquilo que não desejamos repetir. Essa interpretação não esgota o significado cosmológico de Orun.",
    "reversed_text": "Idealização das origens, repetição de padrões por obrigação, apagamento da própria história ou imposição de um legado sobre outras pessoas.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A ancestralidade",
      "associated_orixa": null,
      "reflection_question": "O que recebi de quem veio antes e o que desejo continuar transmitindo?",
      "source_number": "19",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/O Orun.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-19.webp",
    "editorial_status": "approved"
  },
  {
    "id": "jornada-20",
    "number": 20,
    "official_name": "O Ori",
    "editorial_title": "O Ori",
    "cycle": "O Retorno",
    "keywords": [
      "Autoconhecimento",
      "Alinhamento",
      "Autonomia",
      "Presença",
      "Escolha"
    ],
    "force_text": "Você chegou até aqui. Conheceu caminhos, construiu ferramentas, encontrou vínculos, atravessou perdas, reconheceu suas marcas e descobriu as histórias que habitam em você. Em todas essas experiências, uma presença caminhava ao seu lado: você. O Ori encerra a jornada no reconhecimento da própria capacidade de orientar a existência. Aquilo que procurávamos também caminhava conosco. Diante desse encontro, uma nova escolha se apresenta. Uma nova encruzilhada.\n\nO Ori é o reconhecimento de uma história que permanece em construção. A última carta convida a olhar para as escolhas, os afetos, os valores e os conhecimentos que atravessaram a jornada e perceber como se relacionam com a vida que desejamos levar. Não representa a chegada a uma versão perfeita de si, tampouco o controle sobre o destino. A consciência de si pode tornar mais honesta a próxima escolha.",
    "reversed_text": "Afastamento das próprias necessidades, dependência de validação externa, rigidez diante das mudanças ou expectativa de ter todas as respostas.",
    "cultural_attributes": {
      "group": "jornada",
      "group_name": "Jornada",
      "theme": "A consciência de si",
      "associated_orixa": null,
      "reflection_question": "Que escolha posso fazer hoje que esteja em consonância com quem estou me tornando?",
      "source_number": "20",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /I - Jornada/O Ori.png"
    },
    "art_path": "/assets/cards/oraculo-ori/jornada-20.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-01",
    "number": 1,
    "official_name": "A Semente",
    "editorial_title": "A Semente",
    "cycle": "Ilé",
    "keywords": [
      "Potencial",
      "Início",
      "Oportunidade",
      "Recurso",
      "Intenção"
    ],
    "force_text": "Uma semente pode permanecer guardada durante muito tempo. Dentro dela, existe a possibilidade de uma nova vida, mas seu desenvolvimento depende de condições favoráveis de terra, umidade e temperatura.\n\nA Semente fala das possibilidades que já estão ao nosso alcance. Uma habilidade pouco explorada, uma pequena economia, uma oportunidade de trabalho ou uma ideia que começa a encontrar condições para existir.\n\nÀs vezes, passamos tanto tempo calculando o que ainda falta que não percebemos o valor daquilo que temos em mãos. Começar na medida do possível é a experiência que esta carta propõe.",
    "reversed_text": "Medo de começar, desperdício de oportunidades ou expectativa de resultados imediatos.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Origem",
      "associated_orixa": null,
      "reflection_question": "O que já tenho em mãos que poderia começar a cultivar?",
      "source_number": "01",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/A semente.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-01.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-02",
    "number": 2,
    "official_name": "O Barro",
    "editorial_title": "O Barro",
    "cycle": "Ilé",
    "keywords": [
      "Complementaridade",
      "Adaptação",
      "Disponibilidade",
      "Cooperação",
      "Maleabilidade"
    ],
    "force_text": "A terra seca se desfaz entre os dedos. Quando recebe água na medida certa, adquire uma consistência que permite às mãos trabalhar.\n\nO Barro nasce desse encontro.\n\nO Barro fala do que se torna possível quando recursos, habilidades ou circunstâncias se encontram. Alguém possui o conhecimento, outra pessoa dispõe das ferramentas; uma tem uma ideia, outra conhece um caminho para realizá-la.\n\nExiste também uma questão de medida. Água demais impede que o barro sustente sua forma. Água de menos faz com que ele se parta.\n\nTrabalhar com o barro exige perceber o que pode ser combinado e quanto de cada coisa precisamos oferecer.",
    "reversed_text": "Dependência, dificuldade de adaptação, incompatibilidade ou concessões excessivas.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Encontro",
      "associated_orixa": null,
      "reflection_question": "O que poderia ganhar outra consistência se eu aproximasse os recursos certos?",
      "source_number": "02",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/O barro.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-02.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-03",
    "number": 3,
    "official_name": "A Obra",
    "editorial_title": "A Obra",
    "cycle": "Ilé",
    "keywords": [
      "Realização",
      "Trabalho",
      "Habilidade",
      "Dedicação",
      "Materialização"
    ],
    "force_text": "Há um momento em que o barro deixa de ser apenas matéria nas mãos de quem o trabalha. Surge a primeira curva de um recipiente, a superfície de uma telha, a forma de um tijolo.\n\nAquilo que antes existia na imaginação começa a ocupar espaço no mundo.\n\nA Obra fala do prazer de fazer, da habilidade que nasce da prática e da passagem entre desejar algo e dedicar parte da vida à sua realização.\n\nToda obra carrega as marcas de quem a fez. Há escolhas, tentativas, correções e pequenas imperfeições que contam a história do processo.\n\nA carta reconhece o valor daquilo que já ganhou forma, ainda que não esteja concluído.",
    "reversed_text": "Perfeccionismo, dificuldade de execução, excesso de projetos iniciados ou desvalorização do próprio trabalho.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Criação",
      "associated_orixa": null,
      "reflection_question": "O que já consigo mostrar daquilo que venho construindo?",
      "source_number": "03",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/A obra.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-03.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-04",
    "number": 4,
    "official_name": "O Abrigo",
    "editorial_title": "O Abrigo",
    "cycle": "Ilé",
    "keywords": [
      "Segurança",
      "Estabilidade",
      "Proteção",
      "Morada",
      "Estrutura"
    ],
    "force_text": "Erguer um abrigo é criar um lugar onde o corpo possa baixar a guarda. Um espaço para dormir, guardar o alimento, proteger-se da chuva e receber aqueles que fazem parte da nossa vida.\n\nO Abrigo representa as condições que nos permitem permanecer.\n\nPode representar uma casa, uma reserva financeira, uma rotina organizada, um trabalho estável ou uma rede de pessoas com quem podemos contar.\n\nNossa ideia de segurança interfere nas escolhas que fazemos. Há momentos em que tudo o que queremos é ter um lugar seguro para voltar; em outros, o medo de perder esse lugar nos impede de sair pela porta.",
    "reversed_text": "Apego à estabilidade, acomodação, medo da perda ou necessidade excessiva de proteção.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Assentamento",
      "associated_orixa": null,
      "reflection_question": "De que condições preciso para sentir segurança na vida que estou levando?",
      "source_number": "04",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/O abrigo.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-04.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-05",
    "number": 5,
    "official_name": "A Fenda",
    "editorial_title": "A Fenda",
    "cycle": "Ilé",
    "keywords": [
      "Desgaste",
      "Instabilidade",
      "Pressão",
      "Alerta",
      "Deslocamento"
    ],
    "force_text": "Uma fenda pode surgir devagar. Começa como uma linha fina, quase imperceptível, e pode se alargar quando a estrutura recebe mais peso do que consegue suportar.\n\nA Fenda aparece quando alguma parte da vida começa a dar sinais de desgaste.\n\nÉ a conta que já não fecha, a rotina que exige mais horas do que o dia oferece, o trabalho que consome o descanso ou a responsabilidade que ficou concentrada nas mãos de uma única pessoa.\n\nToda fissura conta algo sobre a estrutura em que surgiu. Antes de cobri-la, vale investigar o que está acontecendo por baixo.",
    "reversed_text": "Negligência, resistência às mudanças, sobrecarga ou tentativa de esconder problemas recorrentes.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Movimento",
      "associated_orixa": null,
      "reflection_question": "Onde tenho percebido sinais de desgaste que ainda não quis investigar?",
      "source_number": "05",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/A fenda.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-05.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-06",
    "number": 6,
    "official_name": "A Raiz",
    "editorial_title": "A Raiz",
    "cycle": "Ilé",
    "keywords": [
      "Origem",
      "Herança",
      "Pertencimento",
      "Memória",
      "Ancestralidade"
    ],
    "force_text": "Muito antes de uma árvore oferecer sombra, suas raízes já percorrem a terra em busca de água e nutrientes.\n\nTambém existem partes da nossa história que nos sustentam em silêncio.\n\nA Raiz fala das heranças materiais e dos modos de viver que recebemos de quem veio antes. A maneira como aprendemos a economizar, a preparar o alimento, a cuidar da casa, a entender o trabalho e a reagir diante da escassez.\n\nAlgumas dessas heranças nos sustentam até hoje. Outras nasceram de circunstâncias que pertenciam a um tempo diferente do nosso.\n\nConhecer as próprias raízes permite escolher com mais consciência o que desejamos preservar.",
    "reversed_text": "Repetição de padrões familiares, medo herdado da escassez, dificuldade de pertencimento ou fidelidade a hábitos que perderam o sentido.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Ancestralidade",
      "associated_orixa": null,
      "reflection_question": "Quanto da maneira como vivo hoje vem da história de quem me criou?",
      "source_number": "06",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/A raiz.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-06.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-07",
    "number": 7,
    "official_name": "O Repouso",
    "editorial_title": "O Repouso",
    "cycle": "Ilé",
    "keywords": [
      "Descanso",
      "Corpo",
      "Recuperação",
      "Ritmo",
      "Limite"
    ],
    "force_text": "Há períodos em que a terra cultivada precisa repousar. Durante esse intervalo, a matéria orgânica continua se decompondo, pequenos organismos trabalham e o solo pode recuperar condições favoráveis a um novo plantio.\n\nO corpo também possui seus próprios tempos.\n\nO Repouso aparece quando precisamos prestar atenção ao cansaço, à qualidade do sono, ao prazer que desapareceu da rotina ou à dificuldade de estar presente até nos momentos de descanso.\n\nPara quem aprendeu a medir o próprio valor pela quantidade de coisas que produz, interromper uma tarefa pode ser especialmente difícil.\n\nO descanso faz parte das condições que tornam o trabalho possível.",
    "reversed_text": "Esgotamento, culpa ao descansar, dificuldade de reconhecer limites ou afastamento prolongado das próprias responsabilidades.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Escuta",
      "associated_orixa": null,
      "reflection_question": "O que meu corpo vem tentando me dizer sobre o ritmo que escolhi manter?",
      "source_number": "07",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/O repouso.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-07.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-08",
    "number": 8,
    "official_name": "O Reparo",
    "editorial_title": "O Reparo",
    "cycle": "Ilé",
    "keywords": [
      "Restauração",
      "Reorganização",
      "Aproveitamento",
      "Escolha",
      "Mudança"
    ],
    "force_text": "Quem conhece uma casa antiga sabe que cada reparo exige uma decisão. Há madeiras que ainda podem ser aproveitadas, paredes que precisam ser reforçadas e partes que já cumpriram seu tempo.\n\nO Reparo fala da capacidade de intervir naquilo que construímos.\n\nPode ser necessário reorganizar as finanças, renegociar responsabilidades, mudar uma rotina ou encontrar outra utilidade para um recurso que parecia perdido.\n\nÉ preciso discernimento para perceber quando algo merece investimento e quando sua manutenção consome mais do que podemos oferecer.\n\nO aprendizado desta carta está em saber o que conservar, o que modificar e o que já cumpriu seu tempo.",
    "reversed_text": "Insistência em estruturas inviáveis, desperdício de recursos, soluções superficiais ou dificuldade de abandonar antigos modelos.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Transformação",
      "associated_orixa": null,
      "reflection_question": "O que ainda merece ser recuperado e o que já posso deixar de sustentar?",
      "source_number": "08",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/O reparo.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-08.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-09",
    "number": 9,
    "official_name": "A Colheita",
    "editorial_title": "A Colheita",
    "cycle": "Ilé",
    "keywords": [
      "Prosperidade",
      "Resultado",
      "Abundância",
      "Reconhecimento",
      "Usufruto"
    ],
    "force_text": "Depois de preparar a terra, acompanhar as estações e cuidar do plantio, chega o momento de recolher os frutos.\n\nA Colheita fala da relação que temos com os resultados do nosso trabalho.\n\nHá quem trabalhe durante anos por uma conquista e encontre dificuldade em desfrutar dela quando finalmente chega. Há também quem passe de uma realização à próxima sem reconhecer o caminho percorrido.\n\nA Colheita convida a observar o que amadureceu, o que está disponível agora e como desejamos administrar aquilo que recebemos.\n\nUma colheita também oferece informações sobre o cultivo. Seus resultados podem nos ensinar muito sobre as escolhas feitas ao longo do caminho e sobre as condições que encontramos.",
    "reversed_text": "Dificuldade de receber, acúmulo, insatisfação constante, exploração ou expectativa de retorno desproporcional.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Maturidade",
      "associated_orixa": null,
      "reflection_question": "O que já amadureceu na minha vida e ainda não me permiti aproveitar?",
      "source_number": "09",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/A colheita.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-09.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ile-10",
    "number": 10,
    "official_name": "O Húmus",
    "editorial_title": "O Húmus",
    "cycle": "Ilé",
    "keywords": [
      "Legado",
      "Fertilidade",
      "Transmissão",
      "Regeneração",
      "Continuidade"
    ],
    "force_text": "No chão de uma mata repousam folhas de muitas estações. Galhos, frutos e pequenos fragmentos de vida se misturam à terra e, ao longo do tempo, passam a fazer parte dela.\n\nUma árvore pode desaparecer e continuar alimentando a floresta.\n\nO Húmus fala do que permanece disponível depois que encerramos uma etapa da vida: o conhecimento que ensinamos, os recursos que compartilhamos, os espaços que cuidamos e as condições que ajudamos a construir para outras pessoas.\n\nNem sempre conheceremos quem será beneficiado pelo nosso trabalho.\n\nA carta amplia o sentido de prosperidade. Parte daquilo que conquistamos pode tornar-se terreno fértil para uma história que continuará depois de nós.",
    "reversed_text": "Dificuldade de compartilhar, apego ao que já terminou, esgotamento dos recursos ou preocupação excessiva com o próprio legado.",
    "cultural_attributes": {
      "group": "ile",
      "group_name": "Ilé · Terra",
      "theme": "Continuidade",
      "associated_orixa": null,
      "reflection_question": "Que condições estou deixando para quem vier depois de mim?",
      "source_number": "10",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/I - Ilé _ Terra/O húmus.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ile-10.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-01",
    "number": 1,
    "official_name": "A Nascente",
    "editorial_title": "A Nascente",
    "cycle": "Omí",
    "keywords": [
      "Sensibilidade",
      "Descoberta",
      "Desejo",
      "Abertura",
      "Reconhecimento"
    ],
    "force_text": "A água que encontra uma abertura na terra começa a correr. É possível perceber seu movimento antes de saber até onde chegará.\n\nAssim também acontece com certos sentimentos. Uma aproximação que desperta interesse, o desconforto diante de uma convivência ou a alegria inesperada de um reencontro podem indicar que algo começa a ganhar lugar em nós. A Nascente pede atenção ao que sentimos antes de tentar explicar, classificar ou decidir o que faremos com isso. Nem toda emoção exige uma resposta imediata; algumas precisam apenas encontrar espaço para existir.",
    "reversed_text": "Negação de sentimentos, idealização, pressa para definir um vínculo ou repressão da própria sensibilidade.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "O surgimento",
      "associated_orixa": null,
      "reflection_question": "Que sentimento começa a surgir em mim e ainda não recebeu minha atenção?",
      "source_number": "01",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/A nascente.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-01.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-02",
    "number": 2,
    "official_name": "A Confluência",
    "editorial_title": "A Confluência",
    "cycle": "Omí",
    "keywords": [
      "Reciprocidade",
      "Afeto",
      "Vínculo",
      "Aproximação",
      "Troca"
    ],
    "force_text": "Dois cursos de água se encontram e passam a compartilhar parte do caminho. Cada um trouxe consigo a história dos lugares por onde passou.\n\nA Confluência fala dos encontros que alteram a maneira como percebemos o mundo. Uma amizade, uma parceria ou uma relação amorosa pode ampliar nossa experiência sem exigir que deixemos de ser quem somos. Construir um vínculo envolve conhecer o que o outro traz, oferecer o que podemos e perceber se existe disposição para a troca dos dois lados. Há diferenças que enriquecem o encontro e outras que precisam ser respeitadas.",
    "reversed_text": "Dependência afetiva, entrega unilateral, fusão de identidades ou expectativa de que o outro resolva necessidades que não lhe cabem.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "O encontro",
      "associated_orixa": null,
      "reflection_question": "Como posso me aproximar de alguém sem perder contato com aquilo que sou?",
      "source_number": "02",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/A confluencia.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-02.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-03",
    "number": 3,
    "official_name": "A Correnteza",
    "editorial_title": "A Correnteza",
    "cycle": "Omí",
    "keywords": [
      "Movimento",
      "Entrega",
      "Expressão",
      "Abertura",
      "Comunicação afetiva"
    ],
    "force_text": "Um rio mantém seu movimento mesmo quando encontra pedras, desníveis e obstáculos. Seu percurso varia conforme o terreno.\n\nA Correnteza representa a passagem entre sentir alguma coisa e permitir que ela encontre expressão. Pode ser uma alegria compartilhada, uma tristeza que finalmente encontra palavras ou um afeto demonstrado em pequenos gestos. Aprender a dar passagem a um sentimento inclui perceber quando e com quem podemos compartilhá-lo. Deixá-lo circular não significa agir sempre de acordo com o primeiro impulso; significa reconhecer sua existência e encontrar uma forma cuidadosa de expressá-lo.",
    "reversed_text": "Repressão afetiva, descarga emocional sobre outras pessoas, impulsividade ou dificuldade de comunicar necessidades.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "A expressão",
      "associated_orixa": null,
      "reflection_question": "Que sentimento precisa encontrar uma maneira segura de se expressar?",
      "source_number": "03",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/A correnteza.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-03.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-04",
    "number": 4,
    "official_name": "O Remanso",
    "editorial_title": "O Remanso",
    "cycle": "Omí",
    "keywords": [
      "Tranquilidade",
      "Confiança",
      "Intimidade",
      "Segurança emocional",
      "Pausa"
    ],
    "force_text": "Em certos trechos de um rio, a água desacelera. Mesmo enquanto o curso segue, encontramos um lugar onde é possível permanecer por algum tempo.\n\nO Remanso fala da tranquilidade que nasce em relações nas quais não precisamos estar sempre em alerta. São os momentos em que podemos compartilhar uma preocupação sem recear julgamento ou descansar na companhia de alguém. A carta aproxima a leitura das condições emocionais que favorecem a confiança. Também convida a perceber se a paz que buscamos nasce de uma convivência segura ou da tentativa de evitar qualquer conversa difícil.",
    "reversed_text": "Acomodação afetiva, silêncio por medo de conflito, isolamento ou permanência em vínculos somente por familiaridade.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "O acolhimento",
      "associated_orixa": null,
      "reflection_question": "Onde encontro tranquilidade para ser quem sou, sem precisar esconder o que sinto?",
      "source_number": "04",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/O remanso.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-04.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-05",
    "number": 5,
    "official_name": "A Enchente",
    "editorial_title": "A Enchente",
    "cycle": "Omí",
    "keywords": [
      "Intensidade",
      "Sobrecarga",
      "Limite",
      "Pressão",
      "Expressão"
    ],
    "force_text": "Quando um rio recebe mais água do que seu leito pode comportar, ela transborda. O que antes permanecia dentro de certos limites passa a alcançar toda a paisagem.\n\nA Enchente representa experiências emocionais que se acumulam até ocupar mais espaço do que conseguimos elaborar. Uma sequência de preocupações, um conflito ou sentimentos guardados durante muito tempo podem dificultar até as decisões mais simples. A carta convida a reconhecer a sobrecarga, interromper cobranças que podem esperar e procurar apoio quando necessário. O objetivo é criar condições para que os sentimentos possam ser acolhidos sem invadir todos os aspectos da vida.",
    "reversed_text": "Reações impulsivas, excesso de exigências emocionais, repressão até o limite ou abandono das próprias necessidades.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "O transbordamento",
      "associated_orixa": null,
      "reflection_question": "O que venho acumulando e que tipo de apoio poderia me ajudar a lidar com isso?",
      "source_number": "05",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/A enchente.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-05.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-06",
    "number": 6,
    "official_name": "O Leito",
    "editorial_title": "O Leito",
    "cycle": "Omí",
    "keywords": [
      "Memória afetiva",
      "Saudade",
      "Herança",
      "Marcas",
      "Aprendizado"
    ],
    "force_text": "O leito de um rio guarda marcas da água que percorreu aquele caminho durante muito tempo. Mesmo quando o volume diminui, é possível reconhecer parte de sua passagem.\n\nO Leito fala das marcas que os afetos deixam na maneira como nos relacionamos. Um gesto de cuidado recebido na infância, uma despedida, uma amizade que mudou nossa história ou uma lembrança dolorosa podem influenciar o que esperamos de novos encontros. Reconhecer esse passado ajuda a distinguir o que uma situação desperta em nós daquilo que realmente está acontecendo agora. A memória pode orientar escolhas sem ocupar todo o presente.",
    "reversed_text": "Nostalgia que impede novos vínculos, idealização do passado, repetição de feridas antigas ou julgamento do presente a partir de experiências anteriores.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "A memória",
      "associated_orixa": null,
      "reflection_question": "Que lembrança tem influenciado a maneira como vivo meus afetos hoje?",
      "source_number": "06",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/O leito.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-06.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-07",
    "number": 7,
    "official_name": "A Profundidade",
    "editorial_title": "A Profundidade",
    "cycle": "Omí",
    "keywords": [
      "Introspecção",
      "Complexidade",
      "Escuta",
      "Vulnerabilidade",
      "Sinceridade"
    ],
    "force_text": "A superfície da água revela apenas parte do que existe abaixo dela. À medida que nos aproximamos das profundezas, novas camadas se tornam perceptíveis.\n\nA Profundidade convida a observar sentimentos que costumamos esconder, inclusive de nós mesmos. Uma irritação pode estar acompanhada de tristeza; a saudade pode conviver com alívio. Conhecer essas nuances permite compreender melhor uma experiência sem exigir uma explicação única. A investigação íntima pode acontecer devagar, com atenção ao próprio limite e, quando necessário, com o apoio de alguém de confiança.",
    "reversed_text": "Ruminação, invasão da intimidade, recusa em reconhecer emoções ou exposição de si antes de haver segurança.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "A intimidade",
      "associated_orixa": null,
      "reflection_question": "Que sentimento existe por trás daquele que tenho conseguido mostrar?",
      "source_number": "07",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/A profundidade.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-07.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-08",
    "number": 8,
    "official_name": "A Vazante",
    "editorial_title": "A Vazante",
    "cycle": "Omí",
    "keywords": [
      "Ausência",
      "Despedida",
      "Limite",
      "Aceitação",
      "Reorganização"
    ],
    "force_text": "Quando as águas baixam, surgem lugares que antes estavam cobertos. A paisagem muda e precisará encontrar outra maneira de sustentar a vida que permanece.\n\nA Vazante fala das ausências e dos vínculos que mudaram de forma. Uma amizade pode deixar de ocupar o mesmo espaço, um amor pode terminar e uma fase da vida pode chegar ao fim. O vazio deixado por essas mudanças não precisa ser preenchido de imediato. A carta permite reconhecer o que foi importante e descobrir, aos poucos, como organizar a vida diante do que já não está presente.",
    "reversed_text": "Tentativa de recuperar a qualquer custo o que terminou, recusa de despedidas, isolamento ou pressa para substituir um vínculo.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "O desapego",
      "associated_orixa": null,
      "reflection_question": "Que ausência preciso aprender a acolher sem apagar o valor do que vivi?",
      "source_number": "08",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/A vazante.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-08.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-09",
    "number": 9,
    "official_name": "O Mar",
    "editorial_title": "O Mar",
    "cycle": "Omí",
    "keywords": [
      "Amplitude",
      "Diversidade",
      "Integração",
      "Aceitação",
      "Profundidade"
    ],
    "force_text": "O mar recebe águas que chegam de muitos lugares. Sua superfície pode parecer tranquila enquanto suas profundezas guardam movimentos que não conseguimos acompanhar de uma só vez.\n\nO Mar fala da capacidade de acolher a complexidade da própria vida emocional. Podemos sentir amor e frustração pela mesma pessoa, alegria e saudade diante de uma mudança, confiança e receio diante de uma escolha. Reconhecer essas diferentes experiências permite decidir com mais cuidado, sem exigir coerência absoluta dos sentimentos. A maturidade afetiva está em considerar aquilo que sentimos e as consequências do que fazemos com isso.",
    "reversed_text": "Melancolia que ocupa toda a experiência, dificuldade de estabelecer limites, confusão entre intensidade e profundidade ou absorção dos problemas alheios.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "A maturidade afetiva",
      "associated_orixa": null,
      "reflection_question": "Quais sentimentos consigo reconhecer juntos, sem exigir que um anule o outro?",
      "source_number": "09",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/O mar.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-09.webp",
    "editorial_status": "approved"
  },
  {
    "id": "omi-10",
    "number": 10,
    "official_name": "A Chuva",
    "editorial_title": "A Chuva",
    "cycle": "Omí",
    "keywords": [
      "Renovação",
      "Frescor",
      "Disponibilidade",
      "Esperança",
      "Circulação"
    ],
    "force_text": "A água que retorna em forma de chuva encontra terras, jardins, rios e cidades. Ela pode oferecer condições para que a vida volte a crescer.\n\nA Chuva representa a abertura que se torna possível quando já tivemos tempo de elaborar aquilo que vivemos. A disposição para conhecer alguém, retomar um interesse ou perceber pequenos prazeres pode surgir de maneiras quase imperceptíveis. A carta fala de disponibilidade afetiva, respeitando o ritmo de cada pessoa. A experiência anterior não precisa desaparecer para que novos vínculos encontrem lugar. Assim, a água volta a oferecer à terra uma condição para germinar.",
    "reversed_text": "Pressa de recomeçar, expectativa de que um novo vínculo apague o passado, recusa de novas experiências ou medo de voltar a sentir.",
    "cultural_attributes": {
      "group": "omi",
      "group_name": "Omí · Água",
      "theme": "A renovação",
      "associated_orixa": null,
      "reflection_question": "Que experiência nova poderia receber um pouco da minha disponibilidade hoje?",
      "source_number": "10",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/II - Omí _ Água/A chuva.png"
    },
    "art_path": "/assets/cards/oraculo-ori/omi-10.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-01",
    "number": 1,
    "official_name": "A Faísca",
    "editorial_title": "A Faísca",
    "cycle": "Iná",
    "keywords": [
      "Inspiração",
      "Curiosidade",
      "Desejo",
      "Iniciativa",
      "Potencial"
    ],
    "force_text": "Uma faísca pode durar apenas um instante. Se encontrar condições favoráveis, haverá uma chama onde antes não existia fogo.\n\nA Faísca fala daquele desejo que surge durante uma conversa, da curiosidade despertada por um assunto ou da vontade de transformar uma situação que já não nos satisfaz. A carta reconhece o impulso inicial sem exigir que ele se transforme imediatamente em uma decisão. Podemos experimentar, investigar e conhecer melhor o que nos mobiliza antes de comprometer nossos recursos. Alguns interesses se aprofundam; outros cumprem seu papel ao nos mostrar um caminho diferente.",
    "reversed_text": "Entusiasmo passageiro, impulsividade, descrença na própria capacidade ou abandono de iniciativas antes de explorá-las.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "O despertar",
      "associated_orixa": null,
      "reflection_question": "O que despertou minha vontade de criar ou agir, e como posso explorá-lo?",
      "source_number": "01",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/A faísca.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-01.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-02",
    "number": 2,
    "official_name": "A Lenha",
    "editorial_title": "A Lenha",
    "cycle": "Iná",
    "keywords": [
      "Compromisso",
      "Atenção",
      "Recurso",
      "Escolha",
      "Prioridade"
    ],
    "force_text": "Para manter uma chama acesa, é preciso decidir o que será colocado no fogo e em que quantidade. O combustível disponível interfere na duração e na intensidade dessa chama.\n\nA Lenha fala das escolhas que sustentam nossos desejos. Uma ideia ganha força quando recebe atenção, estudo e tempo; um conflito cresce quando continuamos a alimentar determinadas reações. A carta permite observar onde investimos parte da nossa energia e se esse investimento corresponde ao que consideramos importante. A força de um projeto depende também da disposição para reconhecer os próprios recursos e seus limites.",
    "reversed_text": "Desperdício de energia, compromissos sem intenção, alimentação de conflitos ou investimento de esforço em algo que já perdeu o sentido.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "A intenção",
      "associated_orixa": null,
      "reflection_question": "O que minhas escolhas cotidianas vêm alimentando?",
      "source_number": "02",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/A lenha.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-02.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-03",
    "number": 3,
    "official_name": "A Chama",
    "editorial_title": "A Chama",
    "cycle": "Iná",
    "keywords": [
      "Coragem",
      "Movimento",
      "Iniciativa",
      "Realização",
      "Expressão"
    ],
    "force_text": "Quando o fogo se estabelece, sua presença modifica o espaço ao redor. Passa a oferecer luz e calor e exige atenção para que permaneça no lugar escolhido.\n\nA Chama aproxima a leitura da passagem entre querer e fazer. É o primeiro gesto de quem começa um trabalho, defende uma ideia ou toma uma atitude que vinha adiando. O movimento torna visível aquilo que antes existia apenas na intenção. A carta convida a agir de acordo com os recursos e as circunstâncias, sem confundir coragem com a obrigação de enfrentar tudo sozinho.",
    "reversed_text": "Paralisia, precipitação, necessidade de demonstrar força ou ação motivada apenas pela aprovação dos outros.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "A ação",
      "associated_orixa": null,
      "reflection_question": "Qual atitude concreta expressaria a vontade que venho cultivando?",
      "source_number": "03",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/A chama.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-03.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-04",
    "number": 4,
    "official_name": "A Fogueira",
    "editorial_title": "A Fogueira",
    "cycle": "Iná",
    "keywords": [
      "Encontro",
      "Cooperação",
      "Entusiasmo",
      "Propósito",
      "Participação"
    ],
    "force_text": "Ao redor de uma fogueira, várias pessoas encontram calor e luz. Cada uma pode contribuir para mantê-la acesa, embora nem todas precisem contribuir da mesma maneira.\n\nA Fogueira fala das realizações que se tornam possíveis quando vontades individuais se reúnem em torno de algo que merece atenção. Um trabalho coletivo, um projeto comunitário ou a organização de uma celebração são exemplos de forças que se encontram. A carta também pede que observemos como esse esforço é distribuído e reconhecido. O entusiasmo de um grupo pode ser fértil quando respeita os limites e a contribuição de cada pessoa.",
    "reversed_text": "Competição por reconhecimento, adesão sem convicção, concentração do esforço em uma pessoa ou entusiasmo coletivo usado para pressionar.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "A realização compartilhada",
      "associated_orixa": null,
      "reflection_question": "Que propósito compartilhado merece a minha contribuição e o que posso oferecer de maneira sustentável?",
      "source_number": "04",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/A fogueira.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-04.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-05",
    "number": 5,
    "official_name": "O Incêndio",
    "editorial_title": "O Incêndio",
    "cycle": "Iná",
    "keywords": [
      "Intensidade",
      "Impulso",
      "Conflito",
      "Risco",
      "Limite"
    ],
    "force_text": "Quando o fogo se espalha para uma área maior do que aquela que conseguimos cuidar, sua intensidade passa a ameaçar aquilo que existe ao redor.\n\nO Incêndio fala das situações em que uma vontade, uma paixão ou uma disputa começa a consumir recursos e relações que também merecem existir. Pode iluminar o trabalho que tomou todo o tempo, a necessidade de vencer uma discussão ou a dedicação a um objetivo que ultrapassou os próprios limites. A carta convida a interromper a escalada e reconhecer as consequências, sem tratar a intensidade como prova de comprometimento ou valor.",
    "reversed_text": "Agressividade, impulsividade, obsessão por resultados, sobrecarga ou dificuldade de interromper um conflito.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "O excesso",
      "associated_orixa": null,
      "reflection_question": "O que tenho alimentado além da medida e que limite preciso estabelecer?",
      "source_number": "05",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/O incêncio.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-05.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-06",
    "number": 6,
    "official_name": "A Brasa",
    "editorial_title": "A Brasa",
    "cycle": "Iná",
    "keywords": [
      "Continuidade",
      "Resistência",
      "Energia",
      "Paciência",
      "Recuperação"
    ],
    "force_text": "Depois que as grandes chamas desaparecem, as brasas podem continuar oferecendo calor. Sua presença é discreta, mas ainda existe ali uma força disponível.\n\nA Brasa representa o interesse que permanece mesmo quando o entusiasmo inicial diminui. Há trabalhos que avançam devagar e desejos que sobrevivem a uma interrupção. A carta aproxima a leitura da continuidade possível: reconhecer o que ainda importa e encontrar um ritmo compatível com os recursos que temos. Também pode indicar a necessidade de recuperar forças antes de assumir novos compromissos. Persistir envolve escolher o que merece continuar, não insistir em qualquer situação.",
    "reversed_text": "Teimosia, insistência em objetivos inviáveis, culpa ao reduzir o ritmo ou abandono de algo importante por não sentir o entusiasmo inicial.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "A persistência",
      "associated_orixa": null,
      "reflection_question": "O que continua vivo em mim e de que ritmo precisa para permanecer?",
      "source_number": "06",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/A brasa.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-06.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-07",
    "number": 7,
    "official_name": "O Fogo Manso",
    "editorial_title": "O Fogo Manso",
    "cycle": "Iná",
    "keywords": [
      "Medida",
      "Controle",
      "Paciência",
      "Disciplina",
      "Consciência"
    ],
    "force_text": "Há trabalhos que exigem calor constante, mantido durante um período suficiente para que a matéria se transforme. A intensidade precisa corresponder ao que estamos fazendo.\n\nO Fogo Manso fala da administração consciente da própria energia. Uma conversa delicada pode pedir calma; um aprendizado pode exigir constância; uma iniciativa pode avançar quando diminuímos a ansiedade por resultados. A carta permite perceber quando agir com mais firmeza, quando reduzir a pressão e quando interromper o esforço. Aprender a regular a intensidade abre espaço para que a vontade se torne uma força com a qual podemos contar.",
    "reversed_text": "Rigidez, controle excessivo, passividade, oscilação entre esforço extremo e desistência ou exigência permanente de produtividade.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "O discernimento",
      "associated_orixa": null,
      "reflection_question": "Em que situação preciso ajustar a intensidade daquilo que estou oferecendo?",
      "source_number": "07",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/O fogo manso.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-07.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-08",
    "number": 8,
    "official_name": "O Forno",
    "editorial_title": "O Forno",
    "cycle": "Iná",
    "keywords": [
      "Maturação",
      "Preparo",
      "Transformação",
      "Intenção",
      "Criação"
    ],
    "force_text": "O barro que atravessa o forno adquire propriedades que antes não possuía. Na preparação de um alimento, também observamos como o calor transforma os ingredientes e modifica o que recebemos da matéria.\n\nO Forno fala das mudanças que acontecem quando reunimos condições e aplicamos nossa força de maneira consciente. Uma habilidade se desenvolve pela prática; uma ideia ganha forma quando encontra instrumentos, tempo e atenção. A carta convida a reconhecer o tipo de transformação que podemos promover e quais condições ela exige. Alguns processos são irreversíveis, por isso convém observar a matéria antes de submetê-la ao calor. A transformação aqui pertence ao trabalho sobre as circunstâncias, sem ocupar o lugar de Oxumaré na Jornada.",
    "reversed_text": "Pressa, controle rígido do processo, aplicação de força desproporcional ou mudança realizada sem considerar suas consequências.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "A transformação consciente",
      "associated_orixa": null,
      "reflection_question": "Que transformação desejo realizar e que condições preciso preparar para ela?",
      "source_number": "08",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/O forno.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-08.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-09",
    "number": 9,
    "official_name": "A Cinza",
    "editorial_title": "A Cinza",
    "cycle": "Iná",
    "keywords": [
      "Consequência",
      "Fim",
      "Aceitação",
      "Desapego",
      "Aprendizado"
    ],
    "force_text": "Quando o fogo termina, a matéria que o alimentava já não possui a mesma forma. As cinzas guardam os sinais daquilo que aconteceu ali.\n\nA Cinza aproxima a leitura das consequências de nossas iniciativas. Um projeto concluído, uma relação que mudou ou uma decisão definitiva pode deixar aprendizados, perdas e recursos que precisam ser reconhecidos. A carta permite avaliar o que foi consumido durante um processo e o que ainda merece cuidado. Encerrar uma experiência inclui aceitar seu resultado, sem exigir que tudo possa voltar ao estado anterior.",
    "reversed_text": "Remorso que impede avançar, recusa das consequências, tentativa de recuperar condições que acabaram ou desprezo pelo que restou.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "O encerramento",
      "associated_orixa": null,
      "reflection_question": "O que terminou e o que posso reconhecer como aprendizado dessa experiência?",
      "source_number": "09",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/A cinza.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-09.webp",
    "editorial_status": "approved"
  },
  {
    "id": "ina-10",
    "number": 10,
    "official_name": "A Tocha",
    "editorial_title": "A Tocha",
    "cycle": "Iná",
    "keywords": [
      "Potência",
      "Inspiração",
      "Coragem",
      "Generosidade",
      "Continuidade"
    ],
    "force_text": "Uma chama pode acender outra. Quem já aprendeu a conservá-la pode iluminar um percurso e ajudar outras pessoas a encontrar sua própria direção.\n\nA Tocha fala da força que conseguimos compartilhar por meio da iniciativa, do exemplo, do incentivo e dos conhecimentos que adquirimos. A experiência de realizar algo pode abrir espaço para que outra pessoa encontre coragem de começar. A carta convida a oferecer aquilo que temos sem desejar controlar o caminho de quem recebe. A chama que acompanhou nossa trajetória encontra continuidade quando deixa de servir apenas às nossas conquistas.",
    "reversed_text": "Necessidade de reconhecimento, imposição de ideais, responsabilidade excessiva pelo caminho alheio ou dificuldade de compartilhar oportunidades.",
    "cultural_attributes": {
      "group": "ina",
      "group_name": "Iná · Fogo",
      "theme": "A transmissão",
      "associated_orixa": null,
      "reflection_question": "Que experiência minha poderia encorajar outra pessoa a encontrar seu próprio caminho?",
      "source_number": "10",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/III - Iná _ Fogo/A tocha.png"
    },
    "art_path": "/assets/cards/oraculo-ori/ina-10.webp",
    "editorial_status": "approved"
  },
  {
    "id": "emi-01",
    "number": 1,
    "official_name": "O Sopro",
    "editorial_title": "O Sopro",
    "cycle": "Èmí",
    "keywords": [
      "Presença",
      "Vida",
      "Respiração",
      "Atenção",
      "Despertar"
    ],
    "force_text": "Antes de aprender a atribuir nomes ao mundo, já respirávamos e percebíamos que existíamos nele. O sopro oferece uma imagem para esse encontro inicial com a vida.\n\nO Sopro convida a perceber o instante presente, sobretudo quando os pensamentos estão ocupados com o que já aconteceu ou com aquilo que ainda pode acontecer. Podemos reconhecer o corpo, o lugar em que estamos e o que pede nossa atenção agora. Dessa experiência nasce a possibilidade de observar os pensamentos sem sermos conduzidos automaticamente por cada um deles. No oráculo, essa é uma leitura simbólica do sopro, não uma definição religiosa de Èmí.",
    "reversed_text": "Distração constante, desligamento da experiência presente, inquietação ou necessidade de controle sobre acontecimentos futuros.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A presença",
      "associated_orixa": null,
      "reflection_question": "O que consigo perceber quando volto a atenção para a vida que acontece agora?",
      "source_number": "01",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/O sopro.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-01.webp",
    "editorial_status": "approved"
  },
  {
    "id": "emi-02",
    "number": 2,
    "official_name": "A Escuta",
    "editorial_title": "A Escuta",
    "cycle": "Èmí",
    "keywords": [
      "Atenção",
      "Disponibilidade",
      "Curiosidade",
      "Receptividade",
      "Observação"
    ],
    "force_text": "Ao perceber o vento, reconhecemos sua presença pelo movimento das folhas ou pelo som que produz ao atravessar os lugares. Há coisas que só conseguimos conhecer quando prestamos atenção às suas manifestações.\n\nA Escuta fala da disposição de observar antes de concluir. Em uma conversa, pode significar ouvir até o fim, fazer uma pergunta ou reconhecer algo que nossa experiência anterior não havia permitido perceber. Também inclui a capacidade de observar o próprio pensamento e identificar o que nos chama a atenção. Abrir espaço para o que ouvimos não exige concordar com tudo nem abandonar nosso julgamento.",
    "reversed_text": "Interrupção constante, escuta seletiva, conclusões precipitadas, submissão a opiniões alheias ou desatenção.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A percepção",
      "associated_orixa": null,
      "reflection_question": "O que ainda não escutei de verdade porque já acreditava conhecer a resposta?",
      "source_number": "02",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/A escuta.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-02.webp",
    "editorial_status": "approved"
  },
  {
    "id": "emi-03",
    "number": 3,
    "official_name": "A Palavra",
    "editorial_title": "A Palavra",
    "cycle": "Èmí",
    "keywords": [
      "Linguagem",
      "Clareza",
      "Expressão",
      "Precisão",
      "Significado"
    ],
    "force_text": "Quando encontramos palavras para uma experiência, passamos a ter outras maneiras de pensar sobre ela e compartilhá-la. Escolher o nome de algo também influencia o modo como o percebemos.\n\nA Palavra aproxima a leitura da necessidade de comunicar com clareza aquilo que sabemos, sentimos ou desejamos compreender. Pode representar uma conversa adiada, a formulação de uma pergunta ou a descoberta de uma expressão que esclarece uma situação. A carta nos permite perceber como certas palavras aproximam pessoas, enquanto outras podem fixar julgamentos que simplificam o que aconteceu.",
    "reversed_text": "Comunicação imprecisa, rótulos, promessas vazias, fala usada para ferir ou dificuldade de nomear necessidades.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A nomeação",
      "associated_orixa": null,
      "reflection_question": "Como posso dizer o que preciso com mais clareza e honestidade?",
      "source_number": "03",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/A palavra.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-03.webp",
    "editorial_status": "approved"
  },
  {
    "id": "emi-04",
    "number": 4,
    "official_name": "O Diálogo",
    "editorial_title": "O Diálogo",
    "cycle": "Èmí",
    "keywords": [
      "Comunicação",
      "Perspectiva",
      "Escuta mútua",
      "Argumentação",
      "Entendimento"
    ],
    "force_text": "Uma conversa se modifica a cada resposta. O que uma pessoa apresenta pode ajudar a outra a perceber algo que ainda não havia considerado.\n\nO Diálogo fala da construção de entendimento entre pessoas que possuem experiências diferentes. Uma divergência pode revelar necessidades, informações ou interpretações que não estavam visíveis no início da conversa. A carta convida a buscar clareza, respeitar o direito à discordância e distinguir entendimento de concordância. Algumas conversas podem chegar a um acordo; outras ajudam a reconhecer diferenças que continuarão existindo.",
    "reversed_text": "Disputa para vencer uma conversa, interrupção, manipulação pela fala, recusa de outras perspectivas ou concessão apenas para evitar conflitos.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A troca",
      "associated_orixa": null,
      "reflection_question": "Que pergunta poderia tornar uma conversa difícil mais compreensível para todas as pessoas envolvidas?",
      "source_number": "04",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/O diálogo.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-04.webp",
    "editorial_status": "approved"
  },
  {
    "id": "emi-05",
    "number": 5,
    "official_name": "O Ruído",
    "editorial_title": "O Ruído",
    "cycle": "Èmí",
    "keywords": [
      "Sobrecarga",
      "Dispersão",
      "Interferência",
      "Dúvida",
      "Desorientação"
    ],
    "force_text": "Quando muitos sons chegam ao mesmo tempo, torna-se difícil distinguir aquele que desejamos acompanhar. Nem todos possuem a mesma intensidade ou importância.\n\nO Ruído fala das informações, interpretações e cobranças que disputam nossa atenção. Pode surgir diante de opiniões contraditórias, de uma rotina cheia de interrupções ou do excesso de hipóteses sobre o comportamento de outras pessoas. A carta oferece uma oportunidade de separar fatos, suposições e expectativas, reduzindo aquilo que dificulta compreender uma situação. Nem tudo o que chega até nós precisa receber uma resposta.",
    "reversed_text": "Ruminação, desinformação, distração persistente, certeza baseada em suposições ou dificuldade de estabelecer prioridades de atenção.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A confusão",
      "associated_orixa": null,
      "reflection_question": "Quais informações preciso verificar, e quais interferências posso diminuir?",
      "source_number": "05",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/O ruído.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-05.webp",
    "editorial_status": "approved"
  },
  {
    "id": "emi-06",
    "number": 6,
    "official_name": "O Silêncio",
    "editorial_title": "O Silêncio",
    "cycle": "Èmí",
    "keywords": [
      "Pausa",
      "Introspecção",
      "Cuidado",
      "Escuta interior",
      "Discernimento"
    ],
    "force_text": "Quando os sons ao redor diminuem, podemos reconhecer percepções que antes passavam despercebidas. O intervalo entre uma palavra e outra também pode fazer parte de uma conversa.\n\nO Silêncio oferece espaço para elaborar aquilo que ouvimos, rever uma reação e perceber o que pensamos antes de responder. A carta pode falar de um momento de recolhimento escolhido para recuperar clareza. Existe diferença entre o silêncio que protege a intimidade e aquele que usamos para evitar responsabilidades ou impedir uma pessoa de se expressar. O valor dessa pausa depende do que ela torna possível.",
    "reversed_text": "Isolamento, omissão, silêncio usado para punir ou dificuldade de suportar momentos sem estímulo.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "O recolhimento interior",
      "associated_orixa": null,
      "reflection_question": "De que intervalo preciso para compreender melhor o que estou vivendo?",
      "source_number": "06",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/O silêncio.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-06.webp",
    "editorial_status": "approved"
  },
  {
    "id": "emi-07",
    "number": 7,
    "official_name": "O Vento",
    "editorial_title": "O Vento",
    "cycle": "Èmí",
    "keywords": [
      "Flexibilidade",
      "Curiosidade",
      "Abertura",
      "Revisão",
      "Movimento"
    ],
    "force_text": "Percebemos o vento pela maneira como movimenta aquilo que encontra. Sua direção varia, modifica percursos e oferece novas imagens da mesma paisagem.\n\nO Vento fala da liberdade de rever uma ideia quando novas experiências ou informações chegam até nós. Uma opinião que já pareceu suficiente pode precisar de ajustes, assim como um caminho que considerávamos definitivo pode oferecer alternativas. A carta reconhece o movimento do pensamento e a curiosidade que permite aprender novamente. Mudar de perspectiva com consciência exige atenção ao que se descobriu, e não simplesmente seguir a opinião mais recente.",
    "reversed_text": "Instabilidade, mudança de opinião para agradar, resistência a novas evidências ou interesse que salta de um assunto a outro sem aprofundar.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A liberdade",
      "associated_orixa": null,
      "reflection_question": "Que ideia posso reconsiderar a partir do que venho aprendendo?",
      "source_number": "07",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/O vento.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-07.webp",
    "editorial_status": "approved"
  },
  {
    "id": "emi-08",
    "number": 8,
    "official_name": "A Voz",
    "editorial_title": "A Voz",
    "cycle": "Èmí",
    "keywords": [
      "Expressão",
      "Convicção",
      "Autonomia",
      "Responsabilidade",
      "Presença"
    ],
    "force_text": "Reconheça sua própria perspectiva e encontre uma forma de expressá-la com respeito. Você também pode escolher quando falar.\n\nA voz carrega características de quem fala: ritmo, intenção, intensidade e modos de usar a linguagem. Ao longo da vida, aprendemos a reconhecer nossa maneira de nos expressar. A Voz representa a capacidade de formular uma posição própria depois de conhecer diferentes perspectivas. Pode falar da necessidade de estabelecer um limite, apresentar uma ideia ou participar de uma conversa que vinha sendo conduzida por outras pessoas. A carta convida a expressar aquilo em que acreditamos com respeito aos demais e disponibilidade para rever nossa compreensão quando necessário. Ter voz também inclui escolher quando e como falar.",
    "reversed_text": "Medo de se posicionar, imposição de opiniões, repetição automática de outras vozes ou necessidade de ter a última palavra.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A autenticidade",
      "associated_orixa": null,
      "reflection_question": "Em que situação preciso expressar minha perspectiva sem diminuir a de outra pessoa?",
      "source_number": "08",
      "source_document": "Oraculo_Ori_-_Guia_de_Interpretacoes_2026-12-27.pdf",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/A voz.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-08-voz.png",
    "editorial_status": "approved"
  },
  {
    "id": "emi-09",
    "number": 9,
    "official_name": "O Atabaque",
    "editorial_title": "O Atabaque",
    "cycle": "Èmí",
    "keywords": [
      "Conexão",
      "Chamado",
      "Ancestralidade",
      "Sintonia",
      "Comunicação espiritual"
    ],
    "force_text": "Escute aquilo que se manifesta além das palavras. Reconheça os vínculos, as memórias e os saberes que conectam sua existência a algo maior.\n\nExistem formas de comunicação que antecedem a palavra. O som atravessa o espaço, alcança o corpo e desperta experiências que nem sempre conseguimos traduzir pela razão. Nas tradições religiosas afro-brasileiras, o atabaque possui uma dimensão sagrada. Seus toques participam da comunicação entre o humano e o divino, carregam conhecimentos ancestrais e sustentam experiências espirituais e coletivas. Cada toque possui sentidos que são aprendidos e transmitidos pela escuta, pela prática e pela convivência. O Atabaque representa a capacidade de perceber aquilo que ultrapassa nossa experiência individual. Pode-se falar de uma reconexão espiritual, do reconhecimento de um saber ancestral, de um encontro que desperta algo profundo ou da necessidade de compreender experiências que não encontram respostas somente no pensamento racional. Há conhecimentos que recebemos antes mesmo de conseguir nomeá-los. Estão nos gestos de quem nos criou, nas histórias que atravessam gerações, nas manifestações da nossa espiritualidade e nas experiências que encontram ressonância dentro de nós. Depois de reconhecer a própria voz, o Ori aprende que sua existência também participa de uma história maior. O Atabaque convida a reconhecer essas conexões, compreender o que elas despertam e cultivar uma relação consciente com aquilo que nos orienta espiritualmente.",
    "reversed_text": "O Atabaque invertido pode indicar um período de desconexão espiritual, afastamento das próprias raízes ou dificuldade de reconhecer sentido nas experiências vividas. A necessidade de explicar tudo racionalmente pode deixar pouco espaço para outras formas de conhecimento. Em contrapartida, a busca incessante por sinais e respostas espirituais também pode dificultar o discernimento e afastar o Ori da responsabilidade pelas próprias escolhas. A carta convida a investigar a qualidade das conexões que cultivamos, os conhecimentos que recebemos e a maneira como nos relacionamos com nossa espiritualidade. Pode ser necessário revisitar nossas origens, recuperar práticas significativas ou reconhecer que algumas crenças já não correspondem à nossa experiência. Reconectar-se não exige encontrar imediatamente uma resposta. Há momentos em que precisamos reaprender a escutar, respeitar o silêncio e reconhecer os limites daquilo que conseguimos compreender.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A ressonância",
      "associated_orixa": null,
      "reflection_question": null,
      "source_number": "09",
      "source_document": "Oraculo_Ori_-_Guia_de_Interpretacoes_2026-12-27.pdf",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/O Atabaque.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-09-atabaque.png",
    "editorial_status": "approved"
  },
  {
    "id": "emi-10",
    "number": 10,
    "official_name": "O Canto",
    "editorial_title": "O Canto",
    "cycle": "Èmí",
    "keywords": [
      "Oralidade",
      "História",
      "Memória coletiva",
      "Sabedoria",
      "Expressão"
    ],
    "force_text": "Quando uma história ou um canto é compartilhado, aquilo que uma pessoa aprendeu pode continuar presente em outras vozes. A experiência encontra caminhos para além de quem primeiro a contou.\n\nO Canto encerra Èmí pela capacidade de transmitir sentidos. Está nas histórias que ouvimos em família, nos conhecimentos compartilhados por comunidades e nas palavras que continuam nos orientando depois de um encontro. A carta convida a reconhecer a responsabilidade de preservar e transmitir saberes, respeitando sua origem e os contextos em que circulam. Na leitura autoral, o canto simboliza a continuidade da palavra e não representa um canto litúrgico específico.",
    "reversed_text": "Apropriação de saberes, distorção de histórias, transmissão sem respeito à origem ou silêncio diante da possibilidade de ensinar o que sabemos.",
    "cultural_attributes": {
      "group": "emi",
      "group_name": "Èmí · Sopro",
      "theme": "A transmissão",
      "associated_orixa": null,
      "reflection_question": "Que história ou conhecimento merece ser transmitido, e como posso fazê-lo com respeito à sua origem?",
      "source_number": "10",
      "source_document": "Oraculo_Ori_-_A_Jornada_e_os_Elementos.docx",
      "source_asset": "Oráculo Ori /II - Elementos/IV - Èmí _ Sopro/O canto.png"
    },
    "art_path": "/assets/cards/oraculo-ori/emi-10.webp",
    "editorial_status": "approved"
  }
]$oraculo_cards$::jsonb) as c(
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
