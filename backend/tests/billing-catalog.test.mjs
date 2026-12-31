import test from 'node:test';
import assert from 'node:assert/strict';
import { commercialCatalog } from '../src/billing-catalog.js';
import { getBillingPlan, getPublicBillingCatalog, planSummary } from '../src/billing-config.js';
import { mvpSpreads } from '../../shared/catalog.js';

const january = new Date('2027-01-15T12:00:00Z');

test('January prices use the three proposed/approved amounts and provider cycles', () => {
  assert.deepEqual(planSummary({ now: january }).map(p => [p.cycle, p.amountCents, p.intervalMonths]), [
    ['MONTHLY', 2027, 1], ['SEMIANNUALLY', 10990, 6], ['YEARLY', 20270, 12]
  ]);
});

test('promotion boundaries follow Sao Paulo rather than UTC midnight', () => {
  const at = value => getBillingPlan('ori_plus_monthly', { now: new Date(value) });
  assert.equal(at('2027-01-01T02:59:59.999Z').amountCents, 2790);
  assert.equal(at('2027-01-01T03:00:00.000Z').amountCents, 2027);
  assert.equal(at('2027-02-01T02:59:59.999Z').amountCents, 2027);
  assert.equal(at('2027-02-01T03:00:00.000Z').amountCents, 2790);
  assert.equal(at('2028-01-15T12:00:00Z').promotionCode, null);
});

test('regular offers use full cycle amounts and different price versions', () => {
  const regular = planSummary({ now: new Date('2027-02-02T12:00:00Z') });
  assert.deepEqual(regular.map(p => p.amountCents), [2790, 14990, 27900]);
  for (const plan of regular) {
    const initial = getBillingPlan(plan.code, { now: january });
    assert.notEqual(initial.priceId, plan.priceId);
    assert.equal(initial.catalogVersion, plan.catalogVersion);
    assert.equal(initial.amountCents, initial.launchAmountCents);
  }
});

test('an unknown plan or invalid clock cannot become a quote', () => {
  for (const code of ['__proto__', 'constructor', 'free', 'ori_plus_launch', 'unknown']) {
    assert.throws(() => getBillingPlan(code), { code: 'invalid_billing_plan' });
  }
  assert.throws(() => getBillingPlan('ori_plus_monthly', { now: new Date('invalid') }), { code: 'invalid_billing_plan' });
});

test('one-time spread products preserve the existing eight spreads and counts', () => {
  const products = commercialCatalog.products.filter(p => p.kind === 'spread');
  assert.equal(products.length, mvpSpreads.length);
  for (const spread of mvpSpreads) assert.equal(products.find(p => p.spreadId === spread.id)?.cardCount, spread.count);
  assert.deepEqual(products.map(p => p.amountCents), [0, 590, 690, 790, 790, 790, 990, 1290]);
});

test('all six Journey windows have the proposed prices', () => {
  assert.deepEqual(commercialCatalog.products.filter(p => p.kind === 'journey').map(p => p.amountCents),
    [590, 790, 990, 1490, 1990, 2990]);
});

test('the approved inclusion matrix distinguishes the billing periods', () => {
  const [monthly, semiannual, annual] = commercialCatalog.plans;
  assert.ok(commercialCatalog.free.includedFeatures.includes('journey_monthly'));
  assert.ok(!commercialCatalog.free.includedFeatures.includes('special_spreads'));
  for (const plan of [monthly, semiannual, annual]) {
    assert.ok(plan.includedFeatures.includes('special_spreads'));
    assert.ok(plan.includedFeatures.includes('journey_weekly'));
  }
  assert.ok(!monthly.includedFeatures.includes('journey_quarterly'));
  assert.ok(semiannual.includedFeatures.includes('journey_quarterly'));
  assert.ok(!semiannual.includedFeatures.includes('journey_annual'));
  assert.ok(annual.includedFeatures.includes('journey_annual'));
  assert.ok(!Object.hasOwn(monthly, 'unlimited'));
});

test('closed sales hide plans and one-time checkout is never activated by catalog registration', () => {
  const env = { BILLING_SALES_ENABLED: 'false', ASAAS_API_KEY: 'must-never-be-public' };
  const closed = getPublicBillingCatalog({ now: january, env });
  assert.equal(closed.salesOpen, false);
  assert.deepEqual(closed.plans, []);
  assert.ok(closed.products.every(p => p.availableForPurchase === false));
  assert.ok(!JSON.stringify(closed).includes('must-never-be-public'));
  const open = getPublicBillingCatalog({ now: january, env: { BILLING_SALES_ENABLED: 'true' } });
  assert.equal(open.plans.length, 3);
  assert.equal(open.plans[0].amountCents, 2027);
});

test('quotes cannot mutate the source catalog or change other offers', () => {
  const quote = getBillingPlan('ori_plus_monthly', { now: january });
  quote.amountCents = 1;
  assert.equal(getBillingPlan(quote.code, { now: january }).amountCents, 2027);
  assert.throws(() => commercialCatalog.plans[0].regularAmountCents = 1, TypeError);
});
