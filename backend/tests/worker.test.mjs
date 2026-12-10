import test from 'node:test';
import assert from 'node:assert/strict';
import { runWorkerOnce } from '../src/worker.mjs';

test('worker claims a job, processes it and fences completion with its token', async () => {
  const calls = [];
  const repository = {
    async claimJourneyQuestionJob() { return { job_id: 'job-1', question_id: 'question-1', execution_token: 'token-1' }; },
    async loadQuestionContext() {
      return {
        question: { id: 'question-1', status: 'pending', prompt: 'O que posso observar?', sourceIds: ['diary-1'] },
        sources: [{ sourceId: 'diary-1', sourceType: 'reflection', sourceVersion: 1, occurredAt: '2026-11-20', title: 'Hoje', body: 'Uma pausa.' }],
        consent: { granted: true, includeDiary: true, includeDreams: false, includeReadings: true }
      };
    },
    async finishJourneyQuestionJob(payload) { calls.push(payload); }
  };
  const provider = { async generate() { return { summary: 'Resumo', observations: [], hypotheses: [], changes: [], reflection_question: 'O que fica?', practice: 'Respirar.', limitations: [], source_versions: [] }; } };
  const result = await runWorkerOnce({ repository, provider });
  assert.equal(result.status, 'completed');
  assert.deepEqual(calls[0], { jobId: 'job-1', executionToken: 'token-1', status: 'completed', answer: { summary: 'Resumo', observations: [], hypotheses: [], changes: [], reflection_question: 'O que fica?', practice: 'Respirar.', limitations: [], source_versions: [] }, errorCode: null });
});

test('worker marks provider failures without publishing an answer', async () => {
  const calls = [];
  const repository = {
    async claimJourneyQuestionJob() { return { job_id: 'job-2', question_id: 'question-2', execution_token: 'token-2' }; },
    async loadQuestionContext() {
      return { question: { id: 'question-2', status: 'pending', prompt: 'O que posso observar?', sourceIds: ['diary-1'] }, sources: [{ sourceId: 'diary-1', sourceType: 'reflection', sourceVersion: 1, occurredAt: '2026-11-20', title: 'Hoje', body: 'Uma pausa.' }], consent: { granted: true, includeDiary: true, includeDreams: false, includeReadings: true } };
    },
    async finishJourneyQuestionJob(payload) { calls.push(payload); }
  };
  const provider = { async generate() { const error = new Error('unavailable'); error.code = 'provider_unavailable'; throw error; } };
  const result = await runWorkerOnce({ repository, provider });
  assert.equal(result.status, 'failed');
  assert.equal(calls[0].status, 'failed');
  assert.equal(calls[0].answer, undefined);
  assert.equal(calls[0].errorCode, 'provider_unavailable');
});

test('worker deletes an account before processing other jobs', async () => {
  const calls = [];
  const repository = {
    async claimAccountDeleteJob() { return { job_id: 'delete-job-1', user_id: 'user-1', execution_token: 'delete-token-1' }; },
    async deleteAuthUser(userId) { calls.push(['delete', userId]); },
    async finishAccountDeleteJob(payload) { calls.push(['finish', payload]); },
    async claimJourneyQuestionJob() { throw new Error('should not claim a question while deleting an account'); }
  };
  const result = await runWorkerOnce({ repository });
  assert.deepEqual(result, { status: 'account_deleted', userId: 'user-1' });
  assert.deepEqual(calls, [
    ['delete', 'user-1'],
    ['finish', { jobId: 'delete-job-1', executionToken: 'delete-token-1', status: 'completed' }]
  ]);
});

test('worker records a failed account deletion without hiding the error', async () => {
  const calls = [];
  const repository = {
    async claimAccountDeleteJob() { return { job_id: 'delete-job-2', user_id: 'user-2', execution_token: 'delete-token-2' }; },
    async deleteAuthUser() { const error = new Error('storage ownership'); error.code = 'auth_delete_failed'; throw error; },
    async finishAccountDeleteJob(payload) { calls.push(payload); },
    async claimJourneyQuestionJob() { throw new Error('should not claim a question after a deletion failure'); }
  };
  const result = await runWorkerOnce({ repository });
  assert.deepEqual(result, { status: 'account_delete_failed', userId: 'user-2', errorCode: 'auth_delete_failed' });
  assert.deepEqual(calls[0], { jobId: 'delete-job-2', executionToken: 'delete-token-2', status: 'failed', errorCode: 'auth_delete_failed' });
});
