import { journeyResponseSchema } from './journey-prompt.js';
import { fetchOpenAIWithRetry } from './openai-retry.js';
import { extractOpenAIResponseText } from './openai-response.js';

export const OPENAI_JOURNEY_MODEL = process.env.OPENAI_JOURNEY_MODEL || 'gpt-4o-mini';

function providerError(code, message, cause) {
  const error = new Error(message, { cause });
  error.code = code;
  return error;
}

function collectSourceIds(answer) {
  return [...(answer.observations || []), ...(answer.hypotheses || [])]
    .flatMap((item) => item.source_ids || []);
}

export function validateJourneyAnswer(answer, sourceIds) {
  if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
    throw providerError('invalid_model_output', 'A Jornada recebeu uma resposta inválida.');
  }
  const required = ['summary', 'observations', 'hypotheses', 'changes', 'reflection_question', 'practice', 'limitations', 'source_versions'];
  if (required.some((key) => !(key in answer))) {
    throw providerError('invalid_model_output', 'A resposta da Jornada não contém todos os campos esperados.');
  }
  const allowed = new Set(sourceIds);
  const unknown = collectSourceIds(answer).filter((id) => !allowed.has(id));
  if (unknown.length) {
    throw providerError('invalid_model_output', 'A resposta da Jornada citou uma fonte inexistente.');
  }
  return answer;
}

export class OpenAIJourneyProvider {
  constructor({ apiKey = process.env.OPENAI_API_KEY, model = OPENAI_JOURNEY_MODEL, baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1', fetchImpl = globalThis.fetch } = {}) {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetchImpl = fetchImpl;
  }

  async generate(promptPackage) {
    if (!this.apiKey) throw providerError('provider_not_configured', 'OPENAI_API_KEY não configurada.');
    if (!this.model) throw providerError('provider_not_configured', 'OPENAI_JOURNEY_MODEL não configurado.');
    if (typeof this.fetchImpl !== 'function') throw providerError('provider_not_configured', 'fetch não está disponível no worker.');

    const response = await fetchOpenAIWithRetry(this.fetchImpl, `${this.baseUrl}/responses`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: this.model,
        store: false,
        instructions: promptPackage.system,
        input: JSON.stringify(promptPackage.context),
        text: {
          format: {
            type: 'json_schema',
            name: 'tarot_ori_journey_answer',
            strict: true,
            schema: journeyResponseSchema
          }
        }
      })
    });

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw providerError('provider_unavailable', 'O provedor da Jornada não respondeu corretamente.', payload);
    }
    if (payload?.status === 'incomplete' || payload?.incomplete_details) {
      throw providerError('incomplete_model_output', 'A resposta da Jornada ficou incompleta.');
    }
    if (payload?.output?.some((item) => item?.content?.some((part) => part?.type === 'refusal'))) {
      throw providerError('model_refusal', 'A Jornada não pôde concluir esta reflexão.');
    }

    const raw = extractOpenAIResponseText(payload);
    if (typeof raw !== 'string' || !raw.trim()) {
      throw providerError('invalid_model_output', 'A Jornada não retornou um conteúdo estruturado.');
    }
    let answer;
    try {
      answer = JSON.parse(raw);
    } catch (error) {
      throw providerError('invalid_model_output', 'A Jornada retornou um JSON inválido.', error);
    }
    return validateJourneyAnswer(answer, promptPackage.context.sources.map((source) => source.source_id));
  }
}
