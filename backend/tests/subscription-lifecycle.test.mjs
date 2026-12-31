import test from 'node:test';import assert from 'node:assert/strict';
import {contractSnapshot,paymentFact} from '../src/subscription-lifecycle.js';
import {getBillingPlan} from '../src/billing-config.js';
import {AsaasBillingService} from '../src/asaas-billing.js';
const options={asaasEnvironment:'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',asaasApiKey:'fake-only'};
const subscription={id:'sub_test',cycle:'MONTHLY',status:'ACTIVE',customer:'cus_test'};
const payment={id:'pay_test',subscription:'sub_test',value:20.27,status:'CONFIRMED',billingType:'CREDIT_CARD',dueDate:'2027-01-31',confirmedDate:'2027-01-31',checkoutSession:'checkout-test',customer:'cus_test'};
test('contract freezes approved price and clips promotional checkout expiry',()=>{
 const now=new Date('2027-02-01T02:30Z'),plan=getBillingPlan('ori_plus_monthly',{now}),contract=contractSnapshot(plan,now);
 assert.equal(contract.amountCents,2027);assert.equal(contract.checkoutExpiresAt,'2027-02-01T03:00:00.000Z');assert.equal(contract.monthlyProtectionEndsAt,'2028-01-01T03:00:00.000Z');
 assert.equal(contractSnapshot(getBillingPlan('ori_plus_annual',{now}),now).monthlyProtectionEndsAt,null);
});
test('periods use invoice dates and clamp short months instead of adding fixed days',()=>{
 const fact=paymentFact(payment,subscription);assert.equal(fact.periodStart,'2027-01-31T03:00:00.000Z');assert.equal(fact.periodEnd,'2027-02-28T03:00:00.000Z');assert.equal(fact.amountCents,2027);
 assert.equal(paymentFact({...payment,dueDate:'2028-02-29'}, {...subscription,cycle:'YEARLY'}).periodEnd,'2029-02-28T03:00:00.000Z');
});
test('malformed identities, amounts and confirmations fail closed',()=>{
 for(const change of [{id:'../payments'},{value:0.001},{confirmedDate:null},{dueDate:'2027-02-31'}])assert.throws(()=>paymentFact({...payment,...change},subscription));
});
test('webhook retrieves current payment and subscription and ignores client price/status',async()=>{
 const calls=[];const writes=[];const service=new AsaasBillingService({...options,fetchImpl:async(url)=>{calls.push(url);return {ok:true,json:async()=>url.includes('/payments/')?payment:subscription};}});
 service.supabaseRpc=async(name,body)=>{writes.push({name,body});return {recorded:true};};
 await service.processWebhook({id:'evt_test',event:'PAYMENT_CONFIRMED',payment:{id:'pay_test',value:0.01,status:'RECEIVED'},environment:'production'});
 assert.equal(calls.length,2);assert.equal(writes[1].name,'apply_verified_subscription_event');assert.equal(writes[1].body.p_fact.amountCents,2027);assert.equal(writes[1].body.p_environment,'sandbox');
});
test('provider outage records event but does not grant or acknowledge completion',async()=>{
 const names=[];const service=new AsaasBillingService({...options,fetchImpl:async()=>({ok:false,status:503})});service.supabaseRpc=async(name)=>{names.push(name);return {};};
 await assert.rejects(service.processWebhook({id:'evt_test',event:'PAYMENT_CONFIRMED',payment:{id:'pay_test'}}),{code:'asaas_verification_failed'});
 assert.deepEqual(names,['record_asaas_event']);
});
