export const API_PREFIX = '/v1';
export const APP_TIMEZONE = 'America/Sao_Paulo';

export const auth = {
  challenge: `${API_PREFIX}/auth/challenges`,
  verify: `${API_PREFIX}/auth/challenges/verify`,
  me: `${API_PREFIX}/me`
};

export const readingStatuses = ['created', 'in_progress', 'completed', 'abandoned'];
export const diaryTypes = ['reflection', 'dream', 'intuition', 'reading_note', 'journey_answer'];
export const jobStatuses = ['pending', 'processing', 'completed', 'insufficient_data', 'failed', 'invalidated'];

export const routes = {
  profile: `${API_PREFIX}/profile`,
  firstListening: `${API_PREFIX}/first-listening`,
  catalog: `${API_PREFIX}/catalog`,
  spreads: `${API_PREFIX}/spreads`,
  readings: `${API_PREFIX}/readings`,
  dailyReading: `${API_PREFIX}/daily-reading`,
  diary: `${API_PREFIX}/diary`,
  journeyReports: `${API_PREFIX}/journey/reports`,
  journeyQuestions: `${API_PREFIX}/journey/questions`,
  journeyQuota: `${API_PREFIX}/journey/quota`,
  entitlements: `${API_PREFIX}/entitlements`,
  accountExport: `${API_PREFIX}/account/export`,
  accountDelete: `${API_PREFIX}/account`
};

export const errorCodes = [
  'invalid_input',
  'unauthenticated',
  'forbidden',
  'paid_access_required',
  'not_found',
  'version_conflict',
  'invalid_state',
  'idempotency_conflict',
  'needs_context',
  'quota_reserved',
  'rate_limited',
  'provider_unavailable'
];
