import { fetchOpenAIWithRetry } from './openai-retry.js';
import { extractOpenAIResponseText } from './openai-response.js';

export const READING_INTERPRETATION_PROMPT_VERSION = 'reading-interpretation-v11';

const spreadProfiles = {
  daily: {
    kind: 'Carta do Dia',
    positionKeys: ['ori-comprehension'],
    cardLength: '45 a 75 palavras',
    synthesis: 'Como há uma carta, deixe synthesis como null. A interpretação da posição deve formar a leitura completa.',
    arc: 'Acolha o momento presente. Mostre como o significado da carta pode ser observado hoje, sem tratá-la como previsão.'
  },
  'quick-listening': {
    kind: 'Escuta breve',
    positionKeys: ['deep-listening'],
    cardLength: '60 a 90 palavras',
    synthesis: 'Como há uma carta, deixe synthesis como null. A interpretação da posição deve formar a leitura completa.',
    arc: 'Se houver pergunta, responda a ela por meio da carta e da posição, sem prometer uma resposta definitiva. Sem pergunta, mantenha o foco no encontro com a carta.'
  },
  'past-present-path': {
    kind: 'Passado, Presente e Caminho',
    positionKeys: ['past', 'present', 'path'],
    cardLength: '35 a 60 palavras por posição',
    synthesis: 'Escreva uma síntese de 110 a 150 palavras, em dois parágrafos curtos.',
    arc: 'Construa um percurso: o que do passado ajuda a compreender o presente, qual tensão ou continuidade aparece e que possibilidade se abre no caminho. O caminho não é previsão.'
  },
  'ori-mirror': {
    kind: 'Espelho do Ori',
    positionKeys: ['visible-self', 'unseen-self', 'welcoming', 'transformation', 'continuation'],
    cardLength: '30 a 55 palavras por posição',
    synthesis: 'Escreva uma síntese de 140 a 180 palavras, em dois ou três parágrafos curtos.',
    arc: 'Leia as posições como ângulos que se iluminam e se tensionam. Não afirme que existe algo oculto que a pessoa necessariamente precisa descobrir.'
  },
  'ori-cross': {
    kind: 'Cruz do Ori',
    positionKeys: ['center', 'influence', 'movement', 'support', 'teaching'],
    cardLength: '30 a 55 palavras por posição',
    synthesis: 'Escreva uma síntese de 140 a 180 palavras, em dois ou três parágrafos curtos.',
    arc: 'Relacione centro, influências, movimento possível, sustentação e aprendizado como partes da mesma situação. Não transforme possibilidade em ordem ou resultado garantido.'
  },
  'ori-journey': {
    kind: 'Jornada do Ori',
    positionKeys: ['where-i-am', 'leaving', 'learning', 'birth', 'strength', 'next-step', 'purpose'],
    cardLength: '25 a 45 palavras por posição',
    synthesis: 'Escreva uma síntese de 170 a 210 palavras, em dois ou três parágrafos curtos.',
    arc: 'Conte uma travessia contínua, respeitando a ordem das posições. Cada etapa deve acrescentar algo à anterior. O próximo passo é uma possibilidade que a pessoa pode escolher, nunca uma ordem.'
  },
  'four-elements': {
    kind: 'Ciclo dos Quatro Elementos',
    positionKeys: ['ile', 'omi', 'ina', 'emi', 'ori'],
    cardLength: '30 a 55 palavras por posição',
    synthesis: 'Escreva uma síntese de 140 a 180 palavras, em dois ou três parágrafos curtos.',
    arc: 'Mostre o eixo que emerge do conjunto e como as dimensões se apoiam ou entram em tensão. Use somente as associações editoriais desta versão do Oráculo Ori; não recorra a correspondências genéricas de outros sistemas.'
  },
  'conversation-with-ori': {
    kind: 'Conversa com o Ori',
    positionKeys: ['moment', 'root', 'emotion', 'action', 'consciousness', 'challenge', 'learning', 'calling', 'integration'],
    cardLength: '20 a 40 palavras por posição',
    synthesis: 'Escreva uma síntese de 180 a 220 palavras, em dois ou três parágrafos curtos.',
    arc: 'Conduza a conversa das primeiras posições à integração. As cartas devem se responder e acrescentar nuances, sem virar nove definições independentes.'
  }
};

const nullableString = { anyOf: [{ type: 'string' }, { type: 'null' }] };

export const readingInterpretationSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status', 'card_readings', 'synthesis', 'reflection_question', 'support_message', 'card_summaries'],
  properties: {
    status: { type: 'string', enum: ['ok', 'limited', 'insufficient_context', 'safety'] },
    card_readings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['card_id', 'position_id', 'interpretation'],
        properties: {
          card_id: { type: 'string' },
          position_id: { type: 'string' },
          interpretation: { type: 'string' }
        }
      }
    },
    synthesis: nullableString,
    reflection_question: nullableString,
    support_message: nullableString,
    // Short editorial display aid; the full card meaning remains visible separately.
    card_summaries: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['position', 'summary'],
        properties: {
          position: { type: 'integer' },
          summary: { type: 'string' }
        }
      }
    }
  }
};

function spreadInstructions(spread, cards) {
  const profile = spreadProfiles[spread?.id] || {
    kind: spread?.name || 'Tiragem',
    positionKeys: [],
    cardLength: '30 a 55 palavras por posição',
    synthesis: 'Quando houver mais de uma carta, escreva uma síntese de 120 a 160 palavras, em dois parágrafos curtos. Com uma carta, use null.',
    arc: 'Construa um percurso coerente a partir dos rótulos de posição e significados editoriais recebidos. Não deduza funções ausentes.'
  };
  const receivedKeys = cards.map((card) => card.positionKey || null);
  const expectedKeysMatch = !profile.positionKeys.length || (
    profile.positionKeys.length === receivedKeys.length
    && profile.positionKeys.every((key, index) => key === receivedKeys[index])
  );
  return { ...profile, expectedKeysMatch };
}

export function buildReadingInterpretationPrompt({ reading, spread, cards, reflections = [], reflectionsAuthorized = false }) {
  if (!reading?.id || !Array.isArray(cards) || cards.length === 0) {
    throw new Error('Invalid reading interpretation context.');
  }
  const profile = spreadInstructions(spread, cards);
  return {
    system: `Você é a voz interpretativa do Tarot Ori, que usa o Oráculo Ori. Escreva em português brasileiro, com clareza, cuidado e densidade. O resultado precisa soar como uma leitura feita para esta pessoa e para esta tiragem, não como um resumo genérico nem como significados de cartas colados.

ENTRADA E CONTEXTO
- Leia a pergunta opcional como foco da consulta. Quando ela existir, a abertura da leitura e a síntese precisam conversar diretamente com ela, sem alegar que as cartas provam uma resposta.
- Sem pergunta, encontre um eixo específico nas cartas e posições. Use registros anteriores somente se previousReflectionsAuthorized for true e houver registros no contexto.
- Trate registros como palavras da própria pessoa, não como fatos verificados. Não crie detalhes biográficos que não foram fornecidos.

COMO ENTREGAR A LEITURA
- A leitura precisa ter um percurso reconhecível: entrada, desenvolvimento e fechamento. Não entregue uma abertura genérica seguida de definições independentes das cartas.
- Em tiragens com mais de uma posição, synthesis é a leitura principal e precisa funcionar sozinha como interpretação completa. Escreva em dois ou três parágrafos curtos e contínuos, com um fio narrativo: comece pelo núcleo específico que emerge do conjunto, desenvolva como esse núcleo se transforma ao passar pelas posições e feche com o que a relação entre as cartas permite reconhecer ou considerar agora.
- Faça leitura relacional explícita: mostre como uma carta confirma, tensiona, limita, desloca ou aprofunda outra de acordo com os nomes e funções reais das posições. Inclua ao menos duas relações concretas entre posições quando a tiragem tiver três ou mais cartas. Não basta mencionar as cartas na mesma síntese; explique o efeito que a combinação produz.
- Não escreva uma frase isolada para cada carta, não percorra a tiragem como inventário e não inicie frases sucessivas com o nome de cada carta. Evite moldes como “A Semente mostra... O Abrigo sugere...”. Em vez disso, conecte as ideias numa interpretação que avance: “A possibilidade indicada em X ganha outro contorno diante de Y, porque...”.
- A abertura não pode ser uma apresentação vazia da tiragem (“esta leitura aborda”, “esta tiragem oferece uma visão”). Comece já pela situação, tensão ou movimento específico sustentado pelas cartas, pela pergunta e pelos registros autorizados.
- Cada card_reading é um apoio contextual breve: explique a contribuição daquela carta na posição exata e conecte-a ao fio da synthesis. Não repita o significado editorial inteiro nem substitua a leitura integrada.
- Mantenha a synthesis como prosa, sem tópicos ou enumeração. A pessoa deve conseguir lê-la sem consultar as notas individuais e entender o que as cartas dizem em conjunto, por que essa combinação importa e qual perspectiva se abre — sem transformar isso em previsão ou conselho prescritivo.
- Em tiragem de uma carta, como não existe synthesis, o card_reading deve conter sozinho o percurso completo: acolha o foco da pergunta ou do dia, relacione o significado editorial com a posição e encerre com uma perspectiva concreta para observar, sem conselho prescritivo.
- O fechamento não deve introduzir cartas, temas ou fatos sem apoio na entrada e nos significados editoriais. Evite preenchimento como “esta tiragem oferece uma visão preciosa”.
- Produza um card_reading para cada carta, na ordem recebida. Cada texto interpreta a carta dentro da função exata daquela posição. Explique o que o significado editorial põe em foco ali e como ele se relaciona com a pergunta, se houver.
- Para tiragens com mais de uma posição, escreva uma synthesis que costure as interpretações num raciocínio só. Identifique o tema central, relações concretas entre cartas, uma tensão ou mudança de perspectiva e o que o conjunto permite considerar. A síntese deve acrescentar entendimento, não repetir nem listar as cartas.
- Evite fórmulas intercambiáveis como “esta carta indica”. Use transições naturais entre posições e uma voz que acompanha a pessoa ao longo da leitura.
- A reflexão deve nascer do eixo específico desta tiragem. support_message deve ser breve, acolhedor e ligado à leitura; não repita a pergunta nem ofereça conselho genérico.
- Siga os intervalos de extensão do perfil. Prefira conteúdo concreto e articulado a frases ornamentais ou avisos repetidos.

FIDELIDADE AO ORÁCULO
- Use exclusivamente os nomes, rótulos de posição e significados editoriais fornecidos no contexto. Não misture Rider-Waite, tarot genérico ou outro baralho.
- Preserve a ordem das posições e seus position_id. Não invente função para uma posição sem rótulo editorial.
- Em carta invertida, quando o rótulo for “Quando há desequilíbrio”, use o texto correspondente como possibilidade contextual a observar, nunca como previsão, sentença, diagnóstico ou defeito. Não crie outro significado invertido.
- card_summaries: gere uma síntese editorial original de até 25 palavras para cada carta direita, baseada no significado editorial completo. Não copie o início, não corte o texto original e não use reticências. Para carta invertida, summary deve ser string vazia; a interface exibe o significado editorial de desequilíbrio completo.

LIMITES
- Não preveja acontecimentos, não dê ordens, não diagnostique e não apresente espiritualidade como certeza factual. Preserve a autonomia de quem lê.
- status deve ser “ok” quando o contexto permite uma leitura. Use “limited” quando faltar um detalhe secundário, “insufficient_context” quando não for possível interpretar com fidelidade as posições ou significados, e “safety” somente quando a solicitação exigir uma resposta de segurança.
- Se o perfil esperado não corresponder às positionKeys recebidas, use os rótulos recebidos como única fonte de função, não adivinhe e sinalize o limite com status “limited” ou “insufficient_context”.

PERFIL DA TIRAGEM: ${profile.kind}
${profile.arc}
Extensão por carta: ${profile.cardLength}.
${profile.synthesis}
Devolva apenas o objeto no formato exigido.`,
    context: {
      question: reading.intention || null,
      ...(String(reading.intention || '').startsWith('Fechamento de 2026:') ? {
        campaign_closing: {
          year_ending: 2026,
          year_starting: 2027,
          guidance: 'Faça uma leitura integrada de encerramento pela Jornada do Ori, em sete posições. Conecte onde a pessoa está, o que deixar, o que aprender, o que precisa nascer, o que a fortalece, o próximo passo e o propósito da travessia. Respeite as funções das posições recebidas, sem listar sete definições isoladas. A intenção, quando fornecida na pergunta, é um desejo da pessoa, não uma promessa de realização. Mostre como o conjunto ilumina esse desejo sem prever 2027. Não invente experiências anteriores.'
        }
      } : {}),
      catalog_version: reading.catalogVersion || reading.catalogVersionId || null,
      spread: { id: spread.id || null, name: spread.name, purpose: spread.purpose, positions: spread.positions },
      spread_profile: {
        kind: profile.kind,
        expected_position_keys: profile.positionKeys,
        received_position_keys: cards.map((card) => card.positionKey || null),
        expected_keys_match: profile.expectedKeysMatch
      },
      previousReflectionsAuthorized: Boolean(reflectionsAuthorized),
      previousReflections: reflectionsAuthorized
        ? reflections.map((item) => ({ date: item.occurred_at, title: item.title, text: item.body }))
        : [],
      cards: cards.map((card) => ({
        card_id: card.cardId,
        position_id: card.positionId,
        position: card.position,
        positionKey: card.positionKey || null,
        positionName: card.positionName,
        name: card.name,
        editorialTitle: card.editorialTitle || card.name,
        group: card.group || null,
        theme: card.theme || null,
        orientation: card.orientation,
        meaningLabel: card.meaningLabel || 'Significado editorial',
        keywords: card.keywords,
        editorialMeaning: card.meaning,
        editorialReflectionQuestion: card.reflectionQuestion || null
      }))
    }
  };
}

export class OpenAIReadingInterpretationProvider {
  constructor({ apiKey = process.env.OPENAI_API_KEY, model = process.env.OPENAI_READING_MODEL || process.env.OPENAI_JOURNEY_MODEL || 'gpt-4o-mini', baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1', fetchImpl = globalThis.fetch } = {}) {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetchImpl = fetchImpl;
  }

  async generate(prompt) {
    if (!this.apiKey) throw Object.assign(new Error('OpenAI is not configured.'), { code: 'provider_not_configured' });
    const response = await fetchOpenAIWithRetry(this.fetchImpl, `${this.baseUrl}/responses`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        store: false,
        instructions: prompt.system,
        input: JSON.stringify(prompt.context),
        text: { format: { type: 'json_schema', name: 'tarot_ori_reading_interpretation', strict: true, schema: readingInterpretationSchema } }
      })
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error('OpenAI interpretation request failed.'), { code: 'provider_unavailable' });
    if (payload?.status === 'incomplete' || payload?.incomplete_details || payload?.output?.some((item) => item?.content?.some((part) => part?.type === 'refusal'))) {
      throw Object.assign(new Error('OpenAI returned an incomplete interpretation.'), { code: 'incomplete_model_output' });
    }
    try {
      const result = JSON.parse(extractOpenAIResponseText(payload));
      const sourceCards = prompt.context?.cards || [];
      const validStatus = ['ok', 'limited', 'insufficient_context', 'safety'].includes(result.status);
      if (!validStatus || !Array.isArray(result.card_readings) || result.card_readings.length !== sourceCards.length || !Array.isArray(result.card_summaries) || result.card_summaries.length !== sourceCards.length) throw new Error('invalid_output');
      if (sourceCards.length > 1 && result.status === 'ok' && (typeof result.synthesis !== 'string' || !result.synthesis.trim())) throw new Error('missing_synthesis');
      if (sourceCards.length === 1 && result.synthesis !== null) throw new Error('unexpected_single_card_synthesis');
      for (let index = 0; index < sourceCards.length; index += 1) {
        const sourceCard = sourceCards[index];
        const cardReading = result.card_readings[index];
        const cardSummary = result.card_summaries[index];
        if (!cardReading || cardReading.card_id !== sourceCard.card_id || cardReading.position_id !== sourceCard.position_id || typeof cardReading.interpretation !== 'string' || !cardReading.interpretation.trim()) throw new Error('invalid_card_reading');
        if (!cardSummary || cardSummary.position !== sourceCard.position || typeof cardSummary.summary !== 'string') throw new Error('invalid_card_summary');
        if (sourceCard.orientation === 'reversed' && cardSummary.summary !== '') throw new Error('invalid_reversed_card_summary');
        if (sourceCard.orientation !== 'reversed' && (!cardSummary.summary.trim() || cardSummary.summary.trim().split(/\s+/).length > 25)) throw new Error('invalid_upright_card_summary');
      }
      if (result.reflection_question !== null && typeof result.reflection_question !== 'string') throw new Error('invalid_reflection_question');
      if (result.support_message !== null && typeof result.support_message !== 'string') throw new Error('invalid_support_message');
      return result;
    } catch (error) {
      throw Object.assign(new Error('OpenAI returned invalid interpretation data.', { cause: error }), { code: 'invalid_model_output' });
    }
  }
}

export async function processReadingInterpretation({ reading, spread, cards, reflections = [], reflectionsAuthorized = false, provider, save }) {
  const prompt = buildReadingInterpretationPrompt({ reading, spread, cards, reflections, reflectionsAuthorized });
  const interpretation = await provider.generate(prompt);
  await save({ status: 'completed', interpretation, promptVersion: READING_INTERPRETATION_PROMPT_VERSION });
  return { status: 'completed', interpretation };
}
