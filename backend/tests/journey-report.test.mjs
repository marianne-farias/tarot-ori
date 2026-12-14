import test from 'node:test';
import assert from 'node:assert/strict';
import { processJourneyReport } from '../src/journey-report-worker.js';

test('report worker does not publish after AI consent is revoked', async () => {
  const calls = [];
  let providerCalled = false;
  const result = await processJourneyReport({
    report: { id: 'report-1', status: 'pending', reportType: 'deep' },
    sources: [],
    consent: { granted: false },
    provider: { generate: async () => { providerCalled = true; } },
    save: async (payload) => calls.push(payload)
  });

  assert.deepEqual(result, { status: 'failed', errorCode: 'consent_revoked' });
  assert.deepEqual(calls, [{ status: 'failed', errorCode: 'consent_revoked' }]);
  assert.equal(providerCalled, false);
});

test('report worker closes an invalidated report without calling OpenAI', async () => {
  const calls = [];
  const result = await processJourneyReport({
    report: { id: 'report-invalidated', status: 'invalidated' },
    sources: [],
    consent: { granted: true },
    provider: { generate: async () => { throw new Error('should_not_run'); } },
    save: async (payload) => calls.push(payload)
  });

  assert.deepEqual(result, { status: 'invalidated', errorCode: 'source_invalidated' });
  assert.deepEqual(calls, [{ status: 'invalidated', errorCode: 'source_invalidated' }]);
});
