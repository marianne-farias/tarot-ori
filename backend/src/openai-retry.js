const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 3;

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function fetchOpenAIWithRetry(fetchImpl, url, options) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchImpl(url, options);
      if (!RETRYABLE_STATUSES.has(response.status) || attempt === MAX_ATTEMPTS) return response;

      if (response.status === 429) {
        const details = await response.clone().json().catch(() => null);
        const errorCode = details?.error?.code || details?.error?.type;
        if (['insufficient_quota', 'organization_usage_limit_exceeded'].includes(errorCode)) return response;
      }

      const retryAfter = Number(response.headers?.get?.('retry-after'));
      const jitterMs = 100 + Math.floor(Math.random() * 400);
      const delayMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : attempt * 1000 + jitterMs;
      await wait(delayMs);
    } catch (error) {
      if (attempt === MAX_ATTEMPTS) throw error;
      await wait(attempt * 1000);
    }
  }
}
