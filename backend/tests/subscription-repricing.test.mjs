import test from 'node:test';import assert from 'node:assert/strict';import {reconcileSubscriptionPrices} from '../src/subscription-repricing.js';
function fixture(nextDueDate='2027-07-15'){
 const writes=[],rpc=[];
 const service={environment:()=> 'sandbox',supabaseRpc:async(name,body)=>{rpc.push({name,body});return name==='ready_subscription_price_changes'?[{id:'job',provider_subscription_id:'sub_test',effective_at:'2027-07-15T03:00:00Z',amount_cents:14990,previous_amount_cents:10990}]:null;},
 providerGet:async path=>path.startsWith('subscriptions/')?{id:'sub_test',status:'ACTIVE',value:109.90,nextDueDate}:path.startsWith('payments?')?{data:[{id:'pay_old'},{id:'pay_future'},{id:'pay_paid'}],hasMore:false}:({
  'payments/pay_old':{id:'pay_old',subscription:'sub_test',status:'PENDING',billingType:'CREDIT_CARD',value:109.90,dueDate:'2027-01-15'},
  'payments/pay_future':{id:'pay_future',subscription:'sub_test',status:'PENDING',billingType:'CREDIT_CARD',value:109.90,dueDate:'2027-07-15'},
  'payments/pay_paid':{id:'pay_paid',subscription:'sub_test',status:'CONFIRMED',billingType:'CREDIT_CARD',value:109.90,dueDate:'2027-07-15'}
 })[path],providerPut:async(path,body)=>writes.push({path,body})};
 return {service,writes,rpc};
}
test('renewal repricing leaves paid/current installments alone and updates only eligible future pending invoices',async()=>{
 const f=fixture();await reconcileSubscriptionPrices(f.service);
 assert.deepEqual(f.writes,[{path:'subscriptions/sub_test',body:{value:149.9,updatePendingPayments:false}},{path:'payments/pay_future',body:{value:149.9}}]);
 assert.equal(f.rpc.at(-1).body.p_status,'applied');
});
test('a next due date before the protected cutoff cannot be repriced early',async()=>{
 const f=fixture('2027-06-15');await reconcileSubscriptionPrices(f.service);assert.equal(f.writes.length,0);assert.equal(f.rpc.length,1);
});
test('provider update failure leaves the task pending for retry',async()=>{
 const f=fixture();f.service.providerPut=async()=>{throw Error('offline');};await assert.rejects(reconcileSubscriptionPrices(f.service));assert.equal(f.rpc.length,1);
});

test('invalid future price cannot reach provider or change contracted history',async()=>{
 const f=fixture();f.service.supabaseRpc=async()=>[{amount_cents:490}];
 f.service.providerGet=()=>assert.fail('provider read');
 await assert.rejects(reconcileSubscriptionPrices(f.service),{code:'PAYMENT_AMOUNT_BELOW_MINIMUM'});
 assert.equal(f.writes.length,0);
});
