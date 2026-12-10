import { pathToFileURL } from 'node:url';
import { OpenAIJourneyProvider } from './openai-journey.js';
import { processJourneyQuestion } from './journey-worker.js';
import { SupabaseWorkerRepository } from './supabase-worker.js';

const pollIntervalMs = Number(process.env.WORKER_POLL_INTERVAL_MS || 5000);
const once = process.argv.includes('--once');

export async function runWorkerOnce({ repository = new SupabaseWorkerRepository(), provider = new OpenAIJourneyProvider() } = {}) {
  if (repository.claimAccountDeleteJob) {
    const deletionJob = await repository.claimAccountDeleteJob();
    if (deletionJob) {
      try {
        await repository.deleteAuthUser(deletionJob.user_id);
        await repository.finishAccountDeleteJob({
          jobId: deletionJob.job_id,
          executionToken: deletionJob.execution_token,
          status: 'completed'
        });
        return { status: 'account_deleted', userId: deletionJob.user_id };
      } catch (error) {
        await repository.finishAccountDeleteJob({
          jobId: deletionJob.job_id,
          executionToken: deletionJob.execution_token,
          status: 'failed',
          errorCode: error.code || 'account_delete_failed'
        });
        return { status: 'account_delete_failed', userId: deletionJob.user_id, errorCode: error.code || 'account_delete_failed' };
      }
    }
  }

  const job = await repository.claimJourneyQuestionJob();
  if (!job) return { status: 'idle' };
  try {
    const context = await repository.loadQuestionContext(job.question_id);
    const result = await processJourneyQuestion({
      ...context,
      provider,
      save: (payload) => repository.finishJourneyQuestionJob({
        jobId: job.job_id,
        executionToken: job.execution_token,
        status: payload.status,
        answer: payload.answer,
        errorCode: null
      })
    });
    return { status: result.status, questionId: job.question_id };
  } catch (error) {
    await repository.finishJourneyQuestionJob({
      jobId: job.job_id,
      executionToken: job.execution_token,
      status: 'failed',
      errorCode: error.code || 'worker_failed'
    });
    return { status: 'failed', questionId: job.question_id, errorCode: error.code || 'worker_failed' };
  }
}

export async function startWorker({ once = process.argv.includes('--once') } = {}) {
  do {
    const result = await runWorkerOnce();
    if (result.status !== 'idle') console.log(JSON.stringify(result));
    if (!once) await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    else break;
  } while (true);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await startWorker();
}
