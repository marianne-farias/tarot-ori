import test from 'node:test';
import assert from 'node:assert/strict';
import { AsaasBillingService } from '../src/asaas-billing.js';
import { getBillingPlan } from '../src/billing-config.js';

test('a stale, missing or tampered quote is rejected before authentication, writes or provider calls', async () => {
  const now = new Date('2027-02-01T03:00:00Z');
  let calls = 0;
  const billing = new AsaasBillingService({ now: () => now, fetchImpl: async () => { calls++; assert.fail('unexpected network'); } });
  billing.authenticate = async () => { assert.fail('stale quote should fail first'); };
  const oldQuote = getBillingPlan('ori_plus_monthly', { now: new Date('2027-01-31T12:00:00Z') });
  for (const priceId of [undefined, '1', oldQuote.priceId]) {
    await assert.rejects(billing.createCheckout({ accessToken: 'fake-test-only', planCode: 'ori_plus_monthly', priceId }), { code: 'price_changed' });
  }
  assert.equal(calls, 0);
});

test('the provider checkout uses the approved server amount and cycle, with the selected price version', async () => {
  const now = new Date('2027-01-15T12:00:00Z');
  let checkoutBody;
  const writes = [];
  const billing = new AsaasBillingService({
    now: () => now, asaasApiKey: 'fake-key-only', asaasEnvironment: 'sandbox', asaasApiUrl: 'https://api-sandbox.asaas.com/v3',
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://api-sandbox.asaas.com/v3/checkouts');
      checkoutBody = JSON.parse(options.body);
      return { ok: true, json: async () => ({ id: 'test-only', link: 'https://sandbox.asaas.com/test-only' }) };
    }
  });
  billing.authenticate = async () => ({ id: '11111111-1111-4111-8111-111111111111' });
  billing.supabaseRequest = async (path, options) => { if(!options)return [];writes.push(JSON.parse(options.body)); };
  const quote = getBillingPlan('ori_plus_semiannual', { now });
  await billing.createCheckout({ accessToken: 'fake-test-only', planCode: quote.code, priceId: quote.priceId, amountCents: 1 });
  assert.equal(checkoutBody.items[0].value, 109.9);
  assert.equal(checkoutBody.subscription.cycle, 'SEMIANNUALLY');
  assert.equal(checkoutBody.subscription.nextDueDate, '2027-01-15');
  assert.equal(writes[0].amount_cents, 10990);
  assert.equal(writes[0].billing_environment, 'sandbox');
  assert.match(writes[0].external_reference, /^order:sandbox:/);
  assert.equal(writes[0].price_id, quote.priceId);
  assert.match(checkoutBody.callback.successUrl,/^http:\/\/127.0.0.1:4173\/billing\/success\?subscription=[0-9a-f-]{36}$/);
});
test('active monthly can select semiannual at full price without canceling the previous plan before payment',async()=>{
 const now=new Date('2027-01-20T12:00Z'),writes=[],network=[];
 const service=new AsaasBillingService({now:()=>now,asaasEnvironment:'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',asaasApiKey:'test-only',fetchImpl:async(url,options)=>{
  network.push({url,method:options.method});return {ok:true,json:async()=>({id:'checkout_switch',link:'https://sandbox.asaas.com/checkout_switch'})};}});
 service.authenticate=async()=>({id:'10000000-0000-4000-8000-000000000099'});
 service.supabaseRequest=async(path,options)=>{if(!options)return [{provider_subscription_id:'sub_monthly',plan_code:'ori_plus_monthly',status:'ACTIVE',cancel_at_period_end:false}];writes.push(JSON.parse(options.body));};
 const plan=getBillingPlan('ori_plus_semiannual',{now});
 await service.createCheckout({planCode:plan.code,priceId:plan.priceId});
 assert.equal(writes[0].amount_cents,10990);
 assert.deepEqual(writes[0].contract_snapshot.replacesSubscriptions,['sub_monthly']);
 assert.equal(writes[0].contract_snapshot.replacementPolicy,'immediate_full_price_no_proration');
 assert.deepEqual(network.map(call=>call.method),['POST']);
 const monthly=getBillingPlan('ori_plus_monthly',{now});
 await assert.rejects(service.createCheckout({planCode:monthly.code,priceId:monthly.priceId}),{code:'subscription_upgrade_required'});
 assert.equal(network.length,1);
});
test('paid semiannual coverage prevents monthly and duplicate semiannual even after renewal cancellation',async()=>{
 const now=new Date('2027-01-20T12:00Z');
 const service=new AsaasBillingService({now:()=>now,asaasEnvironment:'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',asaasApiKey:'test-only',fetchImpl:()=>assert.fail('provider call')});
 service.authenticate=async()=>({id:'10000000-0000-4000-8000-000000000099'});
 service.supabaseRequest=async(path,options)=>{assert.equal(options,undefined);return path.startsWith('commercial_benefit_grants?')?[{plan_code:'ori_plus_semiannual'}]:[{plan_code:'ori_plus_semiannual',status:'INACTIVE',cancel_at_period_end:true,provider_subscription_id:'sub_semiannual'}];};
 for(const code of ['ori_plus_monthly','ori_plus_semiannual']){
  const plan=getBillingPlan(code,{now});await assert.rejects(service.createCheckout({planCode:code,priceId:plan.priceId}),{code:'subscription_upgrade_required'});
 }
});
