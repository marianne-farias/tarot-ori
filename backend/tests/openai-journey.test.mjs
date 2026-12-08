import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJourneyQuestionPrompt } from '../src/journey-prompt.js';
import { OpenAIJourneyProvider, validateJourneyAnswer } from '../src/openai-journey.js';
import { processJourneyQuestion } from '../src/journey-worker.js';

const consent = { granted: true, includeDiary: true, includeDreams: false, includeReadings: true };
const sources = [{ sourceId: 'diary-1', sourceType: 'reflection', sourceVersion: 1, occurredAt: '2026-11-20T10:00:00Z', title: 'Hoje', body: 'Estou tentando desacelerar.' }];
const answer = { summary: 'Há um convite à presença.', observations: [{ text: 'Você escreveu sobre desacelerar.', source_ids: ['diary-1'], evidence_type: 'diary' }], hypotheses: [], changes: [], reflection_question: 'O que pode esperar um pouco?', practice: 'Faça uma pausa breve.', limitations: [], source_versions: ['diary-1@1'] };

test('OpenAI adapter sends Responses API structured output without storage', async () => {
  let request;
  const provider = new OpenAIJourneyProvider({ apiKey: 'test-key', model: 'test-model', fetchImpl: async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ status: 'completed', output_text: JSON.stringify(answer) }) };
  }});
  const prompt = buildJourneyQuestionPrompt({ question: 'O que posso observar?', sources });
  const result = await provider.generate(prompt);
  const body = JSON.parse(request.options.body);
  assert.equal(request.url, 'https://api.openai.com/v1/responses');
  assert.equal(body.store, false);
  assert.equal(body.text.format.type, 'json_schema');
  assert.equal(body.text.format.strict, true);
  assert.equal(body.model, 'test-model');
  assert.deepEqual(result, answer);
});

test('provider rejects model citations outside the authorized snapshot', () => {
  assert.throws(() => validateJourneyAnswer({ ...answer, observations: [{ ...answer.observations[0], source_ids: ['other-source'] }] }, ['diary-1']), /fonte inexistente/);
});

test('worker persists a completed answer and consumes quota only after generation', async () => {
  const calls = [];
  const result = await processJourneyQuestion({
    question: { id: 'question-1', status: 'pending', prompt: 'O que posso observar?', sourceIds: ['diary-1'] },
    sources,
    consent,
    provider: { generate: async () => answer },
    save: async (payload) => calls.push(payload)
  });
  assert.equal(result.status, 'completed');
  assert.deepEqual(calls[0], { questionId: 'question-1', status: 'completed', answer, consumeQuota: true, sourceIds: ['diary-1'] });
});
