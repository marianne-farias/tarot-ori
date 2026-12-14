import { buildJourneyReportPrompt } from './journey-report.js';

export async function processJourneyReport({ report, sources, consent, provider, save }) {
  if (report?.status === 'invalidated') {
    await save({ status: 'invalidated', errorCode: 'source_invalidated' });
    return { status: 'invalidated', errorCode: 'source_invalidated' };
  }
  if (!report?.id || report.status !== 'pending') return { status: report?.status || 'invalid' };
  if (!consent?.granted) {
    await save({ status: 'failed', errorCode: 'consent_revoked' });
    return { status: 'failed', errorCode: 'consent_revoked' };
  }
  const promptPackage = buildJourneyReportPrompt({
    reportType: report.reportType,
    windowStart: report.windowStart,
    windowEnd: report.windowEnd,
    sources,
    consent
  });
  if (promptPackage.status === 'insufficient_data') {
    await save({ status: 'insufficient_data', errorCode: null });
    return { status: 'insufficient_data' };
  }
  const result = await provider.generate(promptPackage);
  await save({ status: 'completed', output: result.answer, ...result });
  return { status: 'completed', output: result.answer };
}
