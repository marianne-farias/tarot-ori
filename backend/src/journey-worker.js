import { buildJourneyQuestionPrompt, selectJourneySources } from './journey-prompt.js';

export async function processJourneyQuestion({ question, sources, consent, provider, save }) {
  if (!question?.id || typeof question.prompt !== 'string') throw new Error('Invalid journey question job');
  if (question.status === 'invalidated') {
    await save({ questionId: question.id, status: 'invalidated', answer: null, consumeQuota: false, errorCode: 'source_invalidated' });
    return { status: 'invalidated' };
  }
  if (question.status !== 'pending' && question.status !== 'processing') return { status: question.status };

  const eligibleSources = selectJourneySources({ sources, consent, requestedIds: question.sourceIds });
  const promptPackage = buildJourneyQuestionPrompt({ question: question.prompt, sources: eligibleSources });
  if (promptPackage.status === 'needs_context') {
    await save({ questionId: question.id, status: 'needs_context', answer: null, consumeQuota: false });
    return { status: 'needs_context' };
  }

  const answer = await provider.generate(promptPackage);
  await save({
    questionId: question.id,
    status: 'completed',
    answer,
    consumeQuota: true,
    sourceIds: eligibleSources.map((source) => source.sourceId)
  });
  return { status: 'completed', answer };
}
