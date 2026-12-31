// The calendar never enables sales by itself. Production opens only after
// the payment integration has been validated and sales explicitly enabled.
export const BILLING_SALES_STARTS_AT = '2027-01-01T03:00:00.000Z';

export function getBillingSalesState({ env = process.env, now = new Date() } = {}) {
  const enabled = env.BILLING_SALES_ENABLED === 'true';
  // Sandbox can exercise the commercial flow locally. Official sales require
  // the same launch switch as the web service, supplied by a Railway reference.
  const siteMode = String(env.PUBLIC_SITE_MODE || '').trim().toLowerCase();
  const appReleased = siteMode === 'app' || (!siteMode && env.ASAAS_ENVIRONMENT !== 'production');
  const instant = now instanceof Date ? now.getTime() : NaN;
  return {
    salesOpen: enabled && appReleased && Number.isFinite(instant) && instant >= Date.parse(BILLING_SALES_STARTS_AT),
    startsAt: BILLING_SALES_STARTS_AT
  };
}

export function assertBillingSalesOpen(options) {
  const state = getBillingSalesState(options);
  if (!state.salesOpen) {
    const error = new Error('As assinaturas do Ori+ ainda não estão disponíveis para contratação.');
    error.code = 'sales_not_open';
    throw error;
  }
  return state;
}
