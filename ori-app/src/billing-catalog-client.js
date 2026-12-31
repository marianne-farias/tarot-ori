const planCycles = { ori_plus_monthly: 'MONTHLY', ori_plus_semiannual: 'SEMIANNUALLY', ori_plus_annual: 'YEARLY' };

export function createBillingCatalogClient({ url, fetchImpl = globalThis.fetch, now = Date.now, ttlMs = 60000 } = {}) {
  let cached = null, expiresAt = 0, inFlight = null;
  return {
    async get({ force = false } = {}) {
      if (inFlight) return inFlight;
      if (!force && cached && now() < expiresAt) return cached;
      if (!url) throw Object.assign(new Error('billing_not_configured'), { code: 'billing_not_configured' });
      inFlight = (async () => {
        const response = await fetchImpl(`${url.replace(/\/$/, '')}/v1/billing/catalog`, {
          credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) throw new Error('billing_catalog_unavailable');
        const payload = await response.json();
        if (typeof payload?.salesOpen !== 'boolean' || payload.currency !== 'BRL' || !Array.isArray(payload.plans)
          || (!payload.salesOpen && payload.plans.length > 0)
          || payload.plans.some(plan => !Number.isSafeInteger(plan.amountCents) || plan.amountCents <= 0
            || !Object.hasOwn(planCycles, plan.code) || planCycles[plan.code] !== plan.cycle
            || !Number.isSafeInteger(plan.regularAmountCents) || plan.regularAmountCents <= 0
            || typeof plan.priceId !== 'string' || !plan.priceId || plan.currency !== 'BRL')) {
          throw new Error('invalid_billing_catalog');
        }
        cached = payload;
        expiresAt = now() + ttlMs;
        return payload;
      })();
      try { return await inFlight; } finally { inFlight = null; }
    }
  };
}
