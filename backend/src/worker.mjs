import { pathToFileURL } from 'node:url';
import { createWorkerCoordinator, repositoryForClaimedJob } from './worker-coordinator.js';
import { OpenAIJourneyProvider } from './openai-journey.js';
import { OpenAIJourneyReportProvider } from './openai-journey-report.js';
import { OpenAIReadingInterpretationProvider, processReadingInterpretation, READING_INTERPRETATION_PROMPT_VERSION } from './reading-interpretation.js';
import { processJourneyQuestion } from './journey-worker.js';
import { processJourneyReport } from './journey-report-worker.js';
import { SupabaseWorkerRepository } from './supabase-worker.js';

const pollIntervalMs = Number(process.env.WORKER_POLL_INTERVAL_MS || 5000);
const requestedConcurrency = Number(process.env.WORKER_CONCURRENCY || 10);
const workerConcurrency = Number.isFinite(requestedConcurrency) ? Math.min(10, Math.max(1, requestedConcurrency)) : 10;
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

export async function startWorker({ once = process.argv.includes('--once'), repository = new SupabaseWorkerRepository(), concurrency = workerConcurrency, signal } = {}) {
  if (once) return runWorkerOnce({repository});
  const errorTimes=new Map();
  const reportError=error=>{
    const errorCode=error.code||error.message||'worker_loop_failed';
    const previous=errorTimes.get(errorCode)||0;
    if(Date.now()-previous>=60000){console.error(JSON.stringify({type:'worker_error',errorCode}));errorTimes.set(errorCode,Date.now());}
  };
  const coordinator=createWorkerCoordinator({
    concurrency,pollIntervalMs,maxIdleIntervalMs:Number(process.env.WORKER_MAX_IDLE_INTERVAL_MS||10000),
    claim:slots=>repository.claimWorkerJobs(slots),
    async process(job){
      const startedAt=Date.now();
      const result=await runWorkerOnce({repository:repositoryForClaimedJob(repository,job),lane:job.lane});
      if(result.status!=='idle')console.log(JSON.stringify({...result,lane:job.lane,processingMs:Date.now()-startedAt}));
    },
    onError:reportError
  });
  let failures=0;
  while(!signal?.aborted){
    try{
      const state=await coordinator.tick();failures=0;
      if(!state.claimed)await coordinator.wait(state.full?0:state.waitMs);
    }catch(error){
      reportError(error);failures++;
      await new Promise(resolve=>setTimeout(resolve,Math.min(60000,Math.max(1000,pollIntervalMs)*2**Math.min(4,failures-1))));
    }
  }
  await coordinator.drain();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await startWorker();
}
