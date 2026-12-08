import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJourneyEvidence, buildJourneyQuestionPrompt, selectJourneySources } from '../src/journey-prompt.js';

const sources = [
  { sourceId: 'diary-1', sourceType: 'reflection', sourceVersion: 1, occurredAt: '2026-11-20T10:00:00Z', title: 'Hoje', body: 'Estou tentando desacelerar.' },
  { sourceId: 'dream-1', sourceType: 'dream', sourceVersion: 1, occurredAt: '2026-11-21T10:00:00Z', title: 'Um rio', body: 'Sonhei com água.' },
  { sourceId: 'reading-1', sourceType: 'reading', sourceVersion: 2, occurredAt: '2026-11-21T12:00:00Z', title: 'Carta do dia', body: '', reading: { cards: [{ cardId: 'major-22', orientation: 'reversed' }] } }
];

test('source selection obeys the consent scope', () => {
  const selected = selectJourneySources({
    sources,
    consent: { granted: true, includeDiary: true, includeDreams: false, includeReadings: true }
  });
  assert.deepEqual(selected.map((source) => source.sourceId), ['diary-1', 'reading-1']);
  assert.deepEqual(selectJourneySources({ sources, consent: { granted: false, includeDiary: true, includeDreams: true, includeReadings: true } }), []);
});

test('evidence counts are deterministic and preserve orientation', () => {
  const evidence = buildJourneyEvidence(selectJourneySources({ sources, consent: { granted: true, includeDiary: true, includeDreams: true, includeReadings: true } }));
  assert.equal(evidence.sourceCount, 3);
  assert.equal(evidence.distinctDays, 2);
  assert.deepEqual(evidence.cardRecurrences, [{ key: 'major-22|reversed', count: 1 }]);
});

test('question prompt returns needs_context without inventing an analysis', () => {
  const result = buildJourneyQuestionPrompt({ question: 'O que posso observar?', sources: [] });
  assert.equal(result.status, 'needs_context');
  assert.equal(result.evidence.sourceCount, 0);
});

test('question prompt contains the closed editorial contract', () => {
  const selected = selectJourneySources({ sources, consent: { granted: true, includeDiary: true, includeDreams: false, includeReadings: true } });
  const result = buildJourneyQuestionPrompt({ question: 'O que posso observar?', sources: selected });
  assert.equal(result.status, 'ready');
  assert.equal(result.promptVersion, 'journey-daily-v1');
  assert.match(result.system, /Não transforme O Axé em A Torre/);
  assert.deepEqual(result.context.sources.map((source) => source.source_id), ['diary-1', 'reading-1']);
  assert.deepEqual(result.schema.required, ['summary', 'observations', 'hypotheses', 'changes', 'reflection_question', 'practice', 'limitations', 'source_versions']);
});
