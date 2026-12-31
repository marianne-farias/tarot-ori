import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAsaasEnvironment, validateAsaasCheckoutUrl } from '../src/asaas-environment.js';
import { AsaasBillingService } from '../src/asaas-billing.js';
import { getBillingPlan } from '../src/billing-config.js';
import { hasOfficialOriPlus } from '../../shared/billing-access.js';

const userId = '10000000-0000-4000-8000-000000000001';
const environmentOptions = { asaasEnvironment: 'sandbox', asaasApiUrl: 'https://api-sandbox.asaas.com/v3', asaasApiKey: 'fake-test-only' };

test('the environment and exact API URL must both be explicit and consistent', () => {
  assert.equal(resolveAsaasEnvironment({ environment: 'sandbox', apiUrl: 'https://api-sandbox.asaas.com/v3/' }), 'sandbox');
  assert.equal(resolveAsaasEnvironment({ environment: 'production', apiUrl: 'https://api.asaas.com/v3' }), 'production');
  for (const environment of [undefined, '', 'legacy', 'prod', '__proto__']) {
    assert.throws(() => resolveAsaasEnvironment({ environment, apiUrl: 'https://api.asaas.com/v3' }), { code: 'billing_environment_not_configured' });
  }
  for (const apiUrl of [undefined, 'https://api.asaas.com/v3', 'https://api-sandbox.asaas.com.evil.test/v3', 'http://api-sandbox.asaas.com/v3', 'https://api-sandbox.asaas.com/v3?target=production']) {
    assert.throws(() => resolveAsaasEnvironment({ environment: 'sandbox', apiUrl }), { code: 'billing_environment_mismatch' });
  }
});

test('provider checkout redirects must stay in the selected environment', () => {
  assert.equal(validateAsaasCheckoutUrl('https://sandbox.asaas.com/000/checkoutSession/test', 'sandbox'), 'https://sandbox.asaas.com/000/checkoutSession/test');
  assert.equal(validateAsaasCheckoutUrl('https://www.asaas.com/checkoutSession/test', 'production'), 'https://www.asaas.com/checkoutSession/test');
  for (const url of [undefined, 'https://asaas.com/test', 'https://evil.test', 'javascript:alert(1)', 'http://sandbox.asaas.com/test', 'https://user:password@sandbox.asaas.com/test']) {
    assert.throws(() => validateAsaasCheckoutUrl(url, 'sandbox'), { code: 'invalid_checkout_environment' });
  }
});

test('wrong environment stops checkout and cancellation before authentication or network access', async () => {
  const now = new Date('2027-01-15T12:00:00Z');
  const billing = new AsaasBillingService({
    asaasEnvironment: 'sandbox', asaasApiUrl: 'https://api.asaas.com/v3', now: () => now,
    fetchImpl: async () => assert.fail('unexpected network access')
  });
  billing.authenticate = async () => assert.fail('environment must be checked first');
  const quote = getBillingPlan('ori_plus_monthly', { now });
  await assert.rejects(billing.createCheckout({ planCode: quote.code, priceId: quote.priceId }), { code: 'billing_environment_mismatch' });
  await assert.rejects(billing.cancelSubscription({ accessToken: 'fake-test-only' }), { code: 'billing_environment_mismatch' });
});

test('webhook environment comes from server configuration, never from payload fields', async () => {
  const billing = new AsaasBillingService(environmentOptions);
  let recorded;
  billing.supabaseRpc = async (name, body) => { recorded = { name, body }; return { recorded: true }; };
  const payload = { id: 'evt_test', event: 'CHECKOUT_PAID', environment: 'production', p_environment: 'production' };
  await billing.processWebhook(payload);
  assert.equal(recorded.name, 'record_asaas_event');
  assert.equal(recorded.body.p_environment, 'sandbox');
  assert.equal(recorded.body.p_event_id, 'evt_test');
});

test('a mixed environment webhook configuration cannot reach the event repository', async () => {
  const billing = new AsaasBillingService({ ...environmentOptions, asaasEnvironment: 'production' });
  billing.supabaseRpc = async () => assert.fail('event must not be recorded in a guessed environment');
  await assert.rejects(billing.processWebhook({ id: 'evt_test', event: 'CHECKOUT_PAID' }), { code: 'billing_environment_mismatch' });
});

test('cancellation queries and validates the environment before calling the provider', async () => {
  let providerCalls = 0, query;
  const billing = new AsaasBillingService({ ...environmentOptions, fetchImpl: async url => {
    providerCalls++;
    assert.equal(url, 'https://api-sandbox.asaas.com/v3/subscriptions/sub_test');
    return { ok: true, json: async () => ({ deleted: true }) };
  } });
  billing.authenticate = async () => ({ id: userId });
  billing.supabaseRpc = async(name,body)=>{assert.equal(name,'mark_verified_subscription_canceled');assert.equal(body.p_environment,'sandbox');};
  billing.supabaseRequest = async path => { query = path; return [{ provider_subscription_id: 'sub_test', billing_environment: 'production' }]; };
  await assert.rejects(billing.cancelSubscription({ accessToken: 'test-only' }), { code: 'billing_subscription_not_found' });
  assert.ok(query.includes('billing_environment=eq.sandbox'));
  assert.equal(providerCalls, 0);
  billing.supabaseRequest = async () => [{ provider_subscription_id: 'sub_test', billing_environment: 'sandbox' }];
  await billing.cancelSubscription({ accessToken: 'test-only' });
  assert.equal(providerCalls, 1);
});

test('manual lifetime grants are preserved and Sandbox/unknown financial grants never authorize official access', () => {
  const now = Date.parse('2027-01-15T12:00:00Z');
  const entitlement = { source: 'asaas', status: 'active', paid_through_at: '2027-02-01T00:00:00Z' };
  for (const billing_environment of [undefined, null, 'legacy', 'sandbox']) {
    assert.equal(hasOfficialOriPlus({ ...entitlement, billing_environment }, now), false);
  }
  assert.equal(hasOfficialOriPlus({ ...entitlement, billing_environment: 'production' }, now), true);
  assert.equal(hasOfficialOriPlus({ ...entitlement, billing_environment: 'production', paid_through_at: '2026-12-01T00:00:00Z' }, now), false);
  assert.equal(hasOfficialOriPlus({ source: 'trinca_lifetime', status: 'active', paid_through_at: null }, now), true);
  assert.equal(hasOfficialOriPlus({ status: 'active' }, now), false);
});
