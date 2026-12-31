import { commercialCatalog } from './billing-catalog.js';

// Approved recurrence is independent of the length of the subscription.
// The database owns the clock, authorization and transactional usage ledger.
export const benefitRules = Object.freeze(commercialCatalog.products.map(product => Object.freeze({
  productCode: product.code,
  feature: product.feature,
  kind: product.kind,
  period: product.code === 'spread:daily' ? 'day'
    : product.kind === 'spread' ? 'month'
      : ({ 'three-days': 'three_days', weekly: 'week', monthly: 'month',
          quarterly: 'quarter', semiannual: 'half_year', annual: 'year' })[product.code.split(':')[1]],
  includedLimit: product.kind === 'spread' && product.spreadId !== 'daily' ? 2 : 1,
  freeLimit: ['spread:daily', 'journey:monthly'].includes(product.code) ? 1 : 0,
  plans: Object.freeze(commercialCatalog.plans.filter(plan => plan.includedFeatures.includes(product.feature)).map(plan => plan.code))
})));
