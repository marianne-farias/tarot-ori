import { fetchOpenAIWithRetry } from './openai-retry.js';
import { extractOpenAIResponseText } from './openai-response.js';

export const READING_INTERPRETATION_PROMPT_VERSION = 'reading-interpretation-v1';

export const readingInterpretationSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'connections', 'reflection_question', 'practice', 'limitations'],
  properties: {
    summary: { type: 'string' },
    connections: { type: 'array', items: { type: 'string' } },
    reflection_question: { type: 'string' },
    practice: { type: 'string' },
    limitations: { type: 'string' }
  }
};

export function buildReadingInterpretationPrompt({ reading, spread, cards, reflections = [], reflectionsAuthorized = false }) {
  if (!reading?.id || (!reading.intention && !reflectionsAuthorized) || !Array.isArray(cards) || cards.length === 0) {
    throw new Error('Invalid reading interpretation context.');
  }
  return {
    system: `Você é a voz interpretativa do Tarot Ori. Responda em português brasileiro, com cuidado, clareza e linguagem acolhedora.
Use somente a pergunta opcional, as posições, os significados editoriais e as reflexões fornecidas. Se houver pergunta, relacione cada carta ao lugar que ocupa e ao que a pessoa perguntou. Sem pergunta, use as reflexões anteriores quando existirem; se não houver registros anteriores, sintetize apenas as relações entre posições e cartas, sem inventar uma pergunta ou contexto pessoal.
As reflexões são registros escritos pela própria pessoa, não fatos verificados. Não as trate como diagnóstico ou certeza. Não use conteúdo de outras fontes.
Não preveja o futuro, não diga o que a pessoa deve fazer, não diagnostique, não invente contexto pessoal e não apresente espiritualidade como certeza factual. Preserve a agência da pessoa.`,
    context: {
      question: reading.intention || null,
      spread: { name: spread.name, purpose: spread.purpose, positions: spread.positions },
      previousReflections: reflections.map((item) => ({ date: item.occurred_at, title: item.title, text: item.body })),
      cards: cards.map((card) => ({
        position: card.position,
        positionName: card.positionName,
        name: card.name,
        orientation: card.orientation,
        keywords: card.keywords,
        editorialMeaning: card.meaning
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
      if (typeof result.summary !== 'string' || !Array.isArray(result.connections) || typeof result.reflection_question !== 'string' || typeof result.practice !== 'string' || typeof result.limitations !== 'string') throw new Error('invalid_output');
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
