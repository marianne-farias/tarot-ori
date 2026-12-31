import test from 'node:test';
import assert from 'node:assert/strict';
import { createBillingServer } from '../src/server.mjs';
import {validatePaymentAmount} from '../src/payment-constraints.js';

async function start(t, options) {
  const server = createBillingServer(options);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('prearmed official checkout stays closed in campaign mode, even if the client requests app mode',async t=>{
  const base=await start(t,{env:{ASAAS_ENVIRONMENT:'production',PUBLIC_SITE_MODE:'campaign',BILLING_SALES_ENABLED:'true',BILLING_UNIT_SALES_ENABLED:'true'},now:()=>new Date('2027-01-15T12:00Z'),billing:{createCheckout:()=>assert.fail('provider called'),createUnitCheckout:()=>assert.fail('provider called')}});
  for(const path of ['/v1/billing/checkout','/v1/billing/unit-checkout']){
    const response=await fetch(base+path+'?PUBLIC_SITE_MODE=app',{method:'POST',body:JSON.stringify({PUBLIC_SITE_MODE:'app'})});
    assert.equal(response.status,403);assert.equal((await response.json()).code,'sales_not_open');
  }
});

test('refund receipt and account payment list stay available with sales closed; untrusted financial fields ignored',async t=>{
 const calls=[];const billing={listRefunds:async args=>{calls.push(args);return [];},requestRefund:async args=>{calls.push(args);return {id:'protocol',status:'requested'};},processRefundQueue:async()=>{calls.push('process');}};
 const base=await start(t,{billing,env:{BILLING_SALES_ENABLED:'false'}});
 assert.equal((await fetch(base+'/v1/billing/refunds',{headers:{authorization:'Bearer test'}})).status,200);
 const response=await fetch(base+'/v1/billing/refunds',{method:'POST',headers:{authorization:'Bearer test'},body:JSON.stringify({paymentId:'pay_test',reason:'',amountCents:1,userId:'foreign',environment:'production'})});
 assert.equal(response.status,202);assert.equal((await response.json()).request.id,'protocol');
 assert.deepEqual(calls[1],{accessToken:'test',paymentId:'pay_test',reason:''});assert.ok(calls.includes('process'));
});

test('minimum failure is a safe 422 without suggesting disabled modalities',async t=>{
 const base=await start(t,{env:{BILLING_SALES_ENABLED:'true'},now:()=>new Date('2027-01-15T12:00Z'),billing:{createCheckout:async()=>validatePaymentAmount(490)}});
 const response=await fetch(base+'/v1/billing/checkout',{method:'POST',body:'{}'});
 assert.equal(response.status,422);const body=await response.json();
 assert.equal(body.code,'PAYMENT_AMOUNT_BELOW_MINIMUM');assert.deepEqual(body.compatibleMethods,[]);
 assert.match(body.error,/5,00/);assert.doesNotMatch(body.error,/Pix|boleto/i);
});

test('closed sales reject checkout before provider work but keep health, cancellation and webhook available', async t => {
  let checkoutCalls = 0, cancellations = 0, events = 0;
  const billing = {
    createCheckout: async () => { checkoutCalls++; assert.fail('closed sales reached provider'); },
    cancelSubscription: async () => { cancellations++; return { status: 'cancel_requested' }; },
    processWebhook: async () => { events++; return { processed: true }; }
  };
  const base = await start(t, { billing, env: { BILLING_SALES_ENABLED: 'false', ASAAS_WEBHOOK_AUTH_TOKEN: 'test-only-token' }, now: () => new Date('2030-01-01T12:00:00Z') });
  assert.equal((await fetch(`${base}/health`)).status, 200);
  for (const route of ['catalog', 'plans']) {
    const response = await fetch(`${base}/v1/billing/${route}`);
    const body = await response.json();
    assert.equal(body.salesOpen, false);
    assert.deepEqual(body.plans, []);
  }
  const checkout = await fetch(`${base}/v1/billing/checkout`, { method: 'POST', body: '{}' });
  assert.equal(checkout.status, 403);
  assert.equal((await checkout.json()).code, 'sales_not_open');
  assert.equal(checkoutCalls, 0);
  assert.equal((await fetch(`${base}/v1/billing/cancel`, { method: 'POST' })).status, 202);
  assert.equal(cancellations, 1);
  assert.equal((await fetch(`${base}/webhooks/asaas`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal(events, 0);
  assert.equal((await fetch(`${base}/webhooks/asaas`, { method: 'POST', headers: { 'asaas-access-token': 'test-only-token' }, body: '{}' })).status, 200);
  assert.equal(events, 1);
});

test('catalog and checkout share the server sales state; client price fields are not forwarded', async t => {
  const calls = [];
  const base = await start(t, {
    env: { BILLING_SALES_ENABLED: 'true' }, now: () => new Date('2027-01-15T12:00:00Z'),
    billing: { createCheckout: async options => { calls.push(options); return { orderId: 'test-only' }; } }
  });
  const catalog = await (await fetch(`${base}/v1/billing/catalog`)).json();
  assert.deepEqual(catalog.plans.map(p => p.amountCents), [2027, 10990, 20270]);
  const response = await fetch(`${base}/v1/billing/checkout`, {
    method: 'POST', headers: { authorization: 'Bearer fake-test-token', 'content-type': 'application/json' },
    body: JSON.stringify({ planCode: 'ori_plus_annual', amountCents: 1, currency: 'USD', priceId: catalog.plans[2].priceId })
  });
  assert.equal(response.status, 201);
  assert.deepEqual(calls, [{ accessToken: 'fake-test-token', planCode: 'ori_plus_annual', priceId: catalog.plans[2].priceId }]);
});

test('unit checkout has its own closed-sales flag and ignores client amounts',async t=>{
 const calls=[];const billing={createUnitCheckout:async input=>{calls.push(input);return {orderId:'fixture'};}};
 const now=()=>new Date('2027-01-15T12:00Z');
 const closed=await start(t,{billing,now,env:{BILLING_SALES_ENABLED:'true'}});
 assert.equal((await fetch(closed+'/v1/billing/unit-checkout',{method:'POST',body:'{}'})).status,403);
 assert.equal(calls.length,0);
 const open=await start(t,{billing,now,env:{BILLING_SALES_ENABLED:'true',BILLING_UNIT_SALES_ENABLED:'true'}});
 const response=await fetch(open+'/v1/billing/unit-checkout',{method:'POST',headers:{authorization:'Bearer fixture'},body:JSON.stringify({productCode:'spread:ori-mirror',priceId:'quote',requestKey:'key',amountCents:1})});
 assert.equal(response.status,201);
 assert.deepEqual(calls,[{accessToken:'fixture',productCode:'spread:ori-mirror',priceId:'quote',requestKey:'key'}]);
});
