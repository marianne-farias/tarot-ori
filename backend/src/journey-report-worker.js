import { buildJourneyReportPrompt } from './journey-report.js';

export async function processJourneyReport({ report, sources, provider, save }) {
  if (!report?.id || report.status !== 'pending') return { status: report?.status || 'invalid' };
  const promptPackage = buildJourneyReportPrompt({
    reportType: report.reportType,
    windowStart: report.windowStart,
    windowEnd: report.windowEnd,
    sources
  });
  if (promptPackage.status === 'insufficient_data') {
    await save({ status: 'insufficient_data', errorCode: null });
    return { status: 'insufficient_data' };
  }
  const result = await provider.generate(promptPackage);
  await save({ status: 'completed', output: result.answer, ...result });
  return { status: 'completed', output: result.answer };
}
