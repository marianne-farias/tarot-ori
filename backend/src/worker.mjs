import { pathToFileURL } from 'node:url';
import { OpenAIJourneyProvider } from './openai-journey.js';
import { OpenAIJourneyReportProvider } from './openai-journey-report.js';
import { OpenAIReadingInterpretationProvider, processReadingInterpretation, READING_INTERPRETATION_PROMPT_VERSION } from './reading-interpretation.js';
import { processJourneyQuestion } from './journey-worker.js';
import { processJourneyReport } from './journey-report-worker.js';
import { SupabaseWorkerRepository } from './supabase-worker.js';

const pollIntervalMs = Number(process.env.WORKER_POLL_INTERVAL_MS || 5000);
const requestedConcurrency = Number(process.env.WORKER_CONCURRENCY || 10);
const workerConcurrency = Number.isFinite(requestedConcurrency) ? Math.min(10, Math.max(1, requestedConcurrency)) : 10;
const interactiveWorkerSlots = Math.max(1, Math.min(workerConcurrency - 1, Math.floor(workerConcurrency * 0.8)));
const once = process.argv.includes('--once');

export async function runWorkerOnce({ repository = new SupabaseWorkerRepository(), provider = new OpenAIJourneyProvider(), reportProvider = new OpenAIJourneyReportProvider(), readingProvider = new OpenAIReadingInterpretationProvider(), lane = 'all' } = {}) {
  if (lane !== 'interactive' && repository.claimAccountDeleteJob) {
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

  if (lane !== 'background' && repository.claimReadingInterpretationJob) {
    const readingJob = await repository.claimReadingInterpretationJob();
    if (readingJob) {
      try {
        const context = await repository.loadReadingInterpretationContext(readingJob.reading_id);
        const result = await processReadingInterpretation({
          ...context,
          provider: readingProvider,
          save: (payload) => repository.finishReadingInterpretationJob({
            jobId: readingJob.job_id,
            executionToken: readingJob.execution_token,
            status: payload.status,
            interpretation: payload.interpretation,
            promptVersion: payload.promptVersion
          })
        });
        return { status: result.status, readingId: readingJob.reading_id };
      } catch (error) {
        await repository.finishReadingInterpretationJob({
          jobId: readingJob.job_id,
          executionToken: readingJob.execution_token,
          status: 'failed',
          errorCode: error.code || 'reading_interpretation_failed',
          promptVersion: READING_INTERPRETATION_PROMPT_VERSION
        });
        return { status: 'failed', readingId: readingJob.reading_id, errorCode: error.code || 'reading_interpretation_failed' };
      }
    }
  }

  const job = lane === 'background' ? null : await repository.claimJourneyQuestionJob();
  if (job) {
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
      return { status: result.status, jobType: 'journey_question', questionId: job.question_id };
    } catch (error) {
      await repository.finishJourneyQuestionJob({
        jobId: job.job_id,
        executionToken: job.execution_token,
        status: 'failed',
        errorCode: error.code || 'worker_failed'
      });
      return { status: 'failed', jobType: 'journey_question', questionId: job.question_id, errorCode: error.code || 'worker_failed' };
    }
  }

  if (lane !== 'interactive' && repository.claimJourneyReportJob) {
    const reportJob = await repository.claimJourneyReportJob();
    if (reportJob) {
      try {
        const context = await repository.loadReportContext(reportJob.report_id);
        const result = await processJourneyReport({
          ...context,
          provider: reportProvider,
          save: (payload) => repository.finishJourneyReportJob({
            jobId: reportJob.job_id,
            executionToken: reportJob.execution_token,
            status: payload.status,
            output: payload.output,
            errorCode: payload.errorCode,
            modelVersion: payload.modelVersion,
            promptVersion: payload.promptVersion,
            inputVersions: payload.inputVersions,
            tokenUsage: payload.tokenUsage,
            latencyMs: payload.latencyMs
          })
        });
        return { status: result.status, jobType: 'journey_report', reportId: reportJob.report_id };
      } catch (error) {
        await repository.finishJourneyReportJob({
          jobId: reportJob.job_id,
          executionToken: reportJob.execution_token,
          status: 'failed',
          errorCode: error.code || 'report_worker_failed'
        });
        return { status: 'failed', jobType: 'journey_report', reportId: reportJob.report_id, errorCode: error.code || 'report_worker_failed' };
      }
    }
  }

  return { status: 'idle' };
}

export async function startWorker({ once = process.argv.includes('--once') } = {}) {
  const runOnce = async (workerSlot = 1, lane = 'all') => {
    const startedAt = Date.now();
    const result = await runWorkerOnce({ lane });
    if (result.status !== 'idle') console.log(JSON.stringify({ ...result, workerSlot, processingMs: Date.now() - startedAt }));
    return result;
  };

  if (once) return runOnce();

  await Promise.all(Array.from({ length: workerConcurrency }, async (_, index) => {
    const workerSlot = index + 1;
    const lane = workerSlot <= interactiveWorkerSlots ? 'interactive' : 'background';
    while (true) {
      try {
        const result = await runOnce(workerSlot, lane);
        if (result.status === 'idle') await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      } catch (error) {
        console.error(JSON.stringify({ type: 'worker_error', workerSlot, errorCode: error.code || 'worker_loop_failed' }));
        await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
      }
    }
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await startWorker();
}
