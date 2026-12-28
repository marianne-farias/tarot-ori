import { journeyReportResponseSchema, validateJourneyReport } from './journey-report.js';
import { fetchOpenAIWithRetry } from './openai-retry.js';
import { extractOpenAIResponseText } from './openai-response.js';

export const OPENAI_JOURNEY_REPORT_MODEL = process.env.OPENAI_JOURNEY_REPORT_MODEL || process.env.OPENAI_JOURNEY_MODEL || 'gpt-4o-mini';

function providerError(code, message, cause) {
  const error = new Error(message, { cause });
  error.code = code;
  return error;
}

export class OpenAIJourneyReportProvider {
  constructor({ apiKey = process.env.OPENAI_API_KEY, model = OPENAI_JOURNEY_REPORT_MODEL, baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1', fetchImpl = globalThis.fetch } = {}) {
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetchImpl = fetchImpl;
  }

  async generate(promptPackage) {
    if (!this.apiKey) throw providerError('provider_not_configured', 'OPENAI_API_KEY not configured.');
    const startedAt = Date.now();
    const response = await fetchOpenAIWithRetry(this.fetchImpl, `${this.baseUrl}/responses`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        store: false,
        instructions: promptPackage.system,
        input: JSON.stringify(promptPackage.context),
        text: { format: { type: 'json_schema', name: 'tarot_ori_journey_report', strict: true, schema: journeyReportResponseSchema } }
      })
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw providerError('provider_unavailable', 'The Journey report provider did not respond correctly.', payload);
    if (payload?.status === 'incomplete' || payload?.incomplete_details) throw providerError('incomplete_model_output', 'The Journey report was incomplete.');
    if (payload?.output?.some((item) => item?.content?.some((part) => part?.type === 'refusal'))) throw providerError('model_refusal', 'The Journey report could not be completed.');
    const raw = extractOpenAIResponseText(payload);
    if (!raw.trim()) throw providerError('invalid_model_output', 'The Journey report returned no structured content.');
    let answer;
    try { answer = JSON.parse(raw); } catch (error) { throw providerError('invalid_model_output', 'The Journey report returned invalid JSON.', error); }
    const sourceIds = promptPackage.context.sources.map((source) => source.source_id);
    validateJourneyReport(answer, sourceIds, promptPackage.context.available_source_versions || []);
    return {
      answer,
      modelVersion: this.model,
      promptVersion: promptPackage.promptVersion,
      inputVersions: promptPackage.context.sources.map((source) => `${source.source_id}@${source.source_version}`),
      tokenUsage: Number.isInteger(payload?.usage?.total_tokens) ? payload.usage.total_tokens : null,
      latencyMs: Date.now() - startedAt
    };
  }
}
