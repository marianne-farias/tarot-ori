import test from 'node:test';
import assert from 'node:assert/strict';
import { buildJourneyEvidence, buildJourneyQuestionPrompt, selectJourneySources } from '../src/journey-prompt.js';
import { buildJourneyReportPrompt } from '../src/journey-report.js';

const sources = [
  { sourceId: 'user-1', sourceType: 'first_listening', sourceVersion: 1, occurredAt: '2026-11-19T10:00:00Z', title: 'Primeira Escuta', body: '{"reason":"clareza"}' },
  { sourceId: 'diary-1', sourceType: 'reflection', sourceVersion: 1, occurredAt: '2026-11-20T10:00:00Z', title: 'Hoje', body: 'Estou tentando desacelerar.' },
  { sourceId: 'dream-1', sourceType: 'dream', sourceVersion: 1, occurredAt: '2026-11-21T10:00:00Z', title: 'Um rio', body: 'Sonhei com água.' },
  { sourceId: 'reading-1', sourceType: 'reading', sourceVersion: 2, occurredAt: '2026-11-21T12:00:00Z', title: 'Carta do dia', body: '', reading: { cards: [{ cardId: 'major-22', orientation: 'reversed' }] } }
];

test('source selection obeys the consent scope', () => {
  const selected = selectJourneySources({
    sources,
    consent: { granted: true, includeDiary: true, includeDreams: false, includeReadings: true, includeFirstListening: false }
  });
  assert.deepEqual(selected.map((source) => source.sourceId), ['diary-1', 'reading-1']);
  assert.deepEqual(selectJourneySources({ sources, consent: { granted: false, includeDiary: true, includeDreams: true, includeReadings: true } }), []);
  assert.deepEqual(selectJourneySources({ sources, consent: { granted: true, includeDiary: false, includeDreams: false, includeReadings: false, includeFirstListening: false } }).map((source) => source.sourceId), []);
  assert.deepEqual(selectJourneySources({ sources, consent: { granted: true, includeDiary: false, includeDreams: false, includeReadings: false } }).map((source) => source.sourceId), ['user-1']);
});

test('AI answers saved in the Diary are excluded from future analysis', () => {
  const selected = selectJourneySources({
    sources: [{
      sourceId: 'journey-answer-1',
      sourceType: 'journey_answer',
      sourceVersion: 1,
      occurredAt: '2026-12-13T10:00:00Z',
      title: 'Resposta da Jornada',
      body: '{"summary":"texto gerado"}'
    }],
    consent: { granted: true, includeDiary: true, includeDreams: true, includeReadings: true }
  });

  assert.deepEqual(selected, []);
});

test('evidence counts are deterministic and preserve orientation', () => {
  const evidence = buildJourneyEvidence(selectJourneySources({ sources, consent: { granted: true, includeDiary: true, includeDreams: true, includeReadings: true, includeFirstListening: false } }));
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
  const selected = selectJourneySources({ sources, consent: { granted: true, includeDiary: true, includeDreams: false, includeReadings: true, includeFirstListening: false } });
  const result = buildJourneyQuestionPrompt({ question: 'O que posso observar?', sources: selected });
  assert.equal(result.status, 'ready');
  assert.equal(result.promptVersion, 'journey-daily-v3');
  assert.match(result.system, /Não associe cartas do Oráculo Ori a cartas do tarot tradicional/);
  assert.match(result.system, /Quando há desequilíbrio/);
  assert.deepEqual(result.context.sources.map((source) => source.source_id), ['diary-1', 'reading-1']);
  assert.deepEqual(result.schema.required, ['summary', 'observations', 'hypotheses', 'changes', 'reflection_question', 'practice', 'limitations', 'source_versions']);
});

test('report prompt includes first listening only while consent is active', () => {
  const reportSources = [
    sources[0],
    { sourceId: 'diary-2', sourceType: 'reflection', sourceVersion: 1, occurredAt: '2026-11-20T10:00:00Z', title: 'Outro dia', body: 'Hoje percebi um limite.' },
    { sourceId: 'diary-3', sourceType: 'reflection', sourceVersion: 1, occurredAt: '2026-11-21T10:00:00Z', title: 'Mais um dia', body: 'Hoje escolhi uma pausa.' }
  ];
  const active = buildJourneyReportPrompt({ sources: reportSources, consent: { granted: true, includeDiary: true, includeDreams: false, includeReadings: true } });
  assert.equal(active.status, 'ready');
  assert.deepEqual(active.context.sources.map((source) => source.source_id), ['user-1', 'diary-2', 'diary-3']);

  const revoked = buildJourneyReportPrompt({ sources: reportSources, consent: { granted: false, includeDiary: true, includeDreams: false, includeReadings: true } });
  assert.equal(revoked.status, 'insufficient_data');
});
