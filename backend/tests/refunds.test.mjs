import test from 'node:test';
import assert from 'node:assert/strict';
import {listRefunds,requestRefund,processRefundQueue} from '../src/refunds.js';
const task={id:'92000000-0000-4000-8000-000000000001',user_id:'92000000-0000-4000-8000-000000000002',
 provider_payment_id:'pay_refund',provider_subscription_id:'sub_refund',amount_cents:10990,
 lease_token:'92000000-0000-4000-8000-000000000003',status:'requested',renewal_stopped:false};
function fixture({payment={},dispatch=false,timeout=false,lease=true}={}){
 const calls=[];let claimed=false,written=false;
 const base={id:'pay_refund',subscription:'sub_refund',billingType:'CREDIT_CARD',value:109.9,status:'CONFIRMED',
  dueDate:'2026-12-31',confirmedDate:'2026-12-31',customer:'cus_test',...payment};
 const service={environment:()=> 'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',asaasApiKey:'fake-only',
 authenticate:async token=>{assert.equal(token,'test-token');return {id:task.user_id};},
 supabaseRpc:async(name,args)=>{
  calls.push({name,args});if(name==='claim_billing_refund'){if(claimed)return null;claimed=true;return {...task,dispatch_started_at:dispatch?'2026-12-31T12:00Z':null};}
  if(name==='update_billing_refund')return lease;
  if(name==='apply_verified_subscription_event')return {coverageRemoved:true};
  return {id:task.id,status:'requested'};
 },
 providerGet:async path=>{
  calls.push({get:path});return path.startsWith('subscriptions/')?{id:'sub_refund',customer:'cus_test',status:'ACTIVE',cycle:'SEMIANNUALLY'}:{...base,status:written?'REFUNDED':base.status};
 },
 fetchImpl:async(url,options)=>{calls.push({url,...options});if(options.method==='POST'){written=true;if(timeout)throw Error('timeout');}return {ok:true,status:200};}};
 return {service,calls};
}
test('receipt is owned and created durably without sending provider refund synchronously',async()=>{
 const {service,calls}=fixture();await requestRefund(service,{accessToken:'test-token',paymentId:'pay_refund',reason:'  Arrependimento  '});
 assert.equal(calls.length,1);assert.equal(calls[0].args.p_user_id,task.user_id);assert.equal(calls[0].args.p_reason,'Arrependimento');
 await listRefunds(service,{accessToken:'test-token'});assert.equal(calls[1].args.p_environment,'sandbox');
 await assert.rejects(requestRefund(service,{paymentId:'../foreign',reason:''}),{code:'invalid_refund_request'});
 await assert.rejects(requestRefund(service,{paymentId:'pay_refund',reason:'x'.repeat(2001)}),{code:'invalid_refund_request'});
});
test('integral refund cancels only matching renewal, persists dispatch, then verifies and revokes payment',async()=>{
 const {service,calls}=fixture();await processRefundQueue(service);
 const post=calls.findIndex(c=>c.method==='POST');assert.ok(post>0);
 assert.match(calls.find(c=>c.method==='DELETE').url,/subscriptions\/sub_refund$/);
 assert.equal(calls[post-1].name,'update_billing_refund');assert.equal(calls[post-1].args.p_dispatched,true);
 assert.deepEqual(JSON.parse(calls[post].body),{value:109.9,description:`Arrependimento Tarot Ori; protocolo ${task.id}`});
 assert.equal(calls.find(c=>c.name==='apply_verified_subscription_event').args.p_fact.status,'REFUNDED');
 assert.equal(calls.filter(c=>c.name==='update_billing_refund').at(-1).args.p_status,'completed');
});
test('ambiguous timeout is retained for verification and never blindly resubmitted',async()=>{
 const timed=fixture({timeout:true});await processRefundQueue(timed.service);
 assert.equal(timed.calls.filter(c=>c.method==='POST').length,1);
 assert.equal(timed.calls.filter(c=>c.name==='update_billing_refund').at(-1).args.p_status,'submitted');
 const retry=fixture({dispatch:true});await processRefundQueue(retry.service);
 assert.equal(retry.calls.filter(c=>c.method==='POST').length,0);
 assert.equal(retry.calls.filter(c=>c.name==='update_billing_refund').at(-1).args.p_status,'review');
});
test('wrong payment, value or subscription is reviewed without canceling or refunding',async()=>{
 for(const payment of [{id:'pay_foreign'},{value:1},{subscription:'sub_foreign'},{billingType:'PIX'}]){
  const {service,calls}=fixture({payment});await processRefundQueue(service);
  assert.equal(calls.filter(c=>c.method).length,0);
  assert.equal(calls.find(c=>c.name==='update_billing_refund').args.p_status,'review');
 }
});
test('a lost lease never dispatches provider money movement',async()=>{
 const {service,calls}=fixture({lease:false});await processRefundQueue(service);
 assert.equal(calls.filter(c=>c.method==='POST').length,0);
});
test('already refunded provider payment is reconciled without sending another POST',async()=>{
 const {service,calls}=fixture({payment:{status:'REFUNDED'},dispatch:true});await processRefundQueue(service);
 assert.equal(calls.filter(c=>c.method==='POST').length,0);
 assert.equal(calls.filter(c=>c.name==='update_billing_refund').at(-1).args.p_status,'completed');
});
test('one-off refund uses its verified ledger path and never cancels a subscription',async()=>{
 const {service,calls}=fixture({payment:{subscription:null}});
 const original=service.supabaseRpc;
 service.supabaseRpc=async(name,args)=>{
  if(name==='apply_verified_unit_event'){calls.push({name,args});return {status:'refunded'};}
  const result=await original(name,args);
  return name==='claim_billing_refund'&&result?{...result,provider_subscription_id:null}:result;
 };
 await processRefundQueue(service);
 assert.equal(calls.filter(c=>c.method==='DELETE').length,0);
 assert.equal(calls.find(c=>c.name==='apply_verified_unit_event').args.p_fact.status,'REFUNDED');
 assert.equal(calls.filter(c=>c.name==='update_billing_refund').at(-1).args.p_status,'completed');
});
test('a partial refund stays under review without sending a second full refund',async()=>{
 const {service,calls}=fixture({payment:{refunds:[{value:10,status:'DONE'}]}});
 await processRefundQueue(service);
 assert.equal(calls.filter(c=>c.method==='POST').length,0);
 assert.equal(calls.filter(c=>c.name==='update_billing_refund').at(-1).args.p_error,'partial_refund_requires_review');
});
