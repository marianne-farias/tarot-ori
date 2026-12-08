import { APP_TIMEZONE, diaryTypes, jobStatuses, readingStatuses } from '../../shared/contracts.js';
import { mvpCards, mvpSpreads } from '../../shared/catalog.js';

export const backendDefaults = {
  timezone: APP_TIMEZONE,
  dailyJourneyQuestionQuota: 1,
  authCodeTtlSeconds: 600,
  authMaxAttempts: 5
};

export function getMvpCatalog() {
  return {
    cards: mvpCards.map(({ id, number, name, cycle, keywords, image }) => ({
      cardId: id,
      number,
      officialName: name,
      cycle,
      keywords,
      image
    })),
    spreads: mvpSpreads.map((spread) => ({ ...spread, positions: [...spread.positions] }))
  };
}

export function assertKnownStatus(value, values, label) {
  if (!values.includes(value)) throw new Error(`Invalid ${label}`);
  return value;
}

export function normalizeReadingRequest(input = {}) {
  if (typeof input.spreadId !== 'string' || !mvpSpreads.some((spread) => spread.id === input.spreadId)) {
    throw new Error('Invalid spreadId');
  }
  if (input.intention !== undefined && typeof input.intention !== 'string') {
    throw new Error('Invalid intention');
  }
  return {
    spreadId: input.spreadId,
    intention: input.intention?.trim() || null
  };
}

export const domainEnums = {
  readingStatuses,
  diaryTypes,
  jobStatuses
};
