import test from 'node:test';
import assert from 'node:assert/strict';
import { getMvpCatalog, normalizeReadingRequest } from '../src/domain.js';

test('MVP catalog exposes the complete 78-card deck and eight spread definitions', () => {
  const catalog = getMvpCatalog();
  assert.equal(catalog.cards.length, 78);
  assert.equal(catalog.spreads.length, 8);
  assert.equal(catalog.spreads.find((spread) => spread.id === 'conversation-with-ori').count, 9);
});

test('reading requests accept only known MVP spreads and optional intention', () => {
  assert.deepEqual(normalizeReadingRequest({ spreadId: 'ori-journey', intention: '  clareza  ' }), {
    spreadId: 'ori-journey',
    intention: 'clareza'
  });
  assert.throws(() => normalizeReadingRequest({ spreadId: 'legacy-three' }));
  assert.throws(() => normalizeReadingRequest({ spreadId: 'daily', intention: 42 }));
});
