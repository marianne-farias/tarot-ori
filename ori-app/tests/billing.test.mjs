import test from 'node:test';
import assert from 'node:assert/strict';
import { createBillingCatalogClient } from '../src/billing-catalog-client.js';
import { renderBillingOffers } from '../src/billing-view.js';
import { getPublicBillingCatalog } from '../../backend/src/billing-config.js';

const open = () => getPublicBillingCatalog({ now: new Date('2027-01-15T12:00:00Z'), env: { BILLING_SALES_ENABLED: 'true' } });
const ok = payload => ({ ok: true, json: async () => payload });

test('simultaneous catalog consumers share one public request and no credentials', async () => {
  let calls = 0, clock = 0;
  const client = createBillingCatalogClient({ url: 'https://billing.test/', now: () => clock, fetchImpl: async (url, options) => {
    calls++;
    assert.equal(url, 'https://billing.test/v1/billing/catalog');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers, undefined);
    return ok(open());
  } });
  const results = await Promise.all(Array.from({ length: 20 }, () => client.get()));
  assert.equal(calls, 1);
  assert.ok(results.every(r => r === results[0]));
  await client.get(); assert.equal(calls, 1);
  clock = 60001; await client.get(); assert.equal(calls, 2);
  await client.get({ force: true }); assert.equal(calls, 3);
});

test('a catalog outage can be retried rather than cached as success', async () => {
  let attempts = 0;
  const client = createBillingCatalogClient({ url: 'https://billing.test', fetchImpl: async () => {
    if (!attempts++) return { ok: false };
    return ok(open());
  } });
  await assert.rejects(client.get(), /billing_catalog_unavailable/);
  assert.equal((await client.get()).plans.length, 3);
});

test('malformed prices, plans and cycles cannot produce purchase buttons', async () => {
  for (const mutate of [
    c => { c.plans[0].amountCents = -1; },
    c => { c.plans[0].amountCents = 20.27; },
    c => { c.plans[0].code = '<script>'; },
    c => { c.plans[0].cycle = 'YEARLY'; },
    c => { c.currency = 'USD'; },
    c => { c.salesOpen = false; }
  ]) {
    const data = open(); mutate(data);
    const client = createBillingCatalogClient({ url: 'https://billing.test', fetchImpl: async () => ok(data) });
    await assert.rejects(client.get(), /invalid_billing_catalog/);
  }
});

test('closed sales never render prices or a checkout action', () => {
  const closed = getPublicBillingCatalog({ now: new Date('2028-02-01T12:00:00Z'), env: {} });
  for (const catalog of [null, closed]) {
    const html = renderBillingOffers(catalog);
    assert.ok(!html.includes('billing-checkout'));
    assert.ok(!html.includes('R$'));
  }
});

test('approved production launch offers show all three plans with the reviewed prices', () => {
  const html = renderBillingOffers(getPublicBillingCatalog({now:new Date('2027-01-15T12:00Z'),env:{ASAAS_ENVIRONMENT:'production',PUBLIC_SITE_MODE:'app',BILLING_SALES_ENABLED:'true'}}));
  for (const amount of ['20,27', '109,90', '202,70']) assert.ok(html.includes(amount));
  assert.ok(html.includes('Assinar mensal'));
  assert.equal((html.match(/>Em breve</g)||[]).length,0);
  const sandbox=getPublicBillingCatalog({now:new Date('2027-01-15T12:00Z'),env:{BILLING_SALES_ENABLED:'true',ASAAS_ENVIRONMENT:'sandbox'}});
  for (const name of ['mensal', 'semestral', 'anual']) assert.ok(renderBillingOffers(sandbox).includes(`Assinar ${name}`));
  assert.equal((html.match(/data-action="billing-checkout"/g) || []).length, 3);
  assert.ok(html.includes('a cada 6 meses'));
  assert.ok(!html.includes('24,90'));
  assert.ok(!html.includes('199,90'));
  assert.ok(!html.toLowerCase().includes('ilimitad'));
  assert.equal((renderBillingOffers(open(), { busy: true }).match(/disabled/g) || []).length, 3);
});

test('February display stops advertising the launch offer', () => {
  const html = renderBillingOffers(getPublicBillingCatalog({ now: new Date('2027-02-01T03:00:00Z'), env: { BILLING_SALES_ENABLED: 'true' } }));
  for (const amount of ['27,90', '149,90', '279,00']) assert.ok(html.includes(amount));
  assert.ok(!html.includes('<del>'));
  assert.ok(!html.includes('Oferta de janeiro'));
});
test('only upgrades are shown while paid coverage exists; expired coverage allows all offers',()=>{
 const catalog=getPublicBillingCatalog({now:new Date('2027-01-15T12:00Z'),env:{BILLING_SALES_ENABLED:'true',ASAAS_ENVIRONMENT:'sandbox'}});
 const active=renderBillingOffers(catalog,{reselect:true,currentPlan:'ori_plus_monthly'});
 assert.doesNotMatch(active,/Assinar mensal|Seu plano atual/);assert.match(active,/Assinar semestral/);assert.match(active,/Assinar anual/);
 assert.match(active,/cobrança integral e sem abatimento/);
 const semiannual=renderBillingOffers(catalog,{reselect:true,currentPlan:'ori_plus_semiannual'});
 assert.match(semiannual,/Assinar anual/);assert.doesNotMatch(semiannual,/Assinar mensal|Assinar semestral/);
 assert.equal(renderBillingOffers(catalog,{reselect:true,currentPlan:'ori_plus_annual'}),'');
 const expired=renderBillingOffers(catalog,{reselect:true});assert.match(expired,/Assinar mensal/);
});
