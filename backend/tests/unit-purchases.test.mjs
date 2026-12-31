import test from 'node:test';
import assert from 'node:assert/strict';
import {AsaasBillingService} from '../src/asaas-billing.js';
import {getUnitProduct,unitPaymentFact} from '../src/unit-purchases.js';
import {getPublicBillingCatalog} from '../src/billing-config.js';
const key='80000000-0000-4000-8000-000000000001';
const user='10000000-0000-4000-8000-000000000099';
const input={accessToken:'test-only',productCode:'spread:ori-mirror',priceId:getUnitProduct('spread:ori-mirror').priceId,requestKey:key};
function fixture(){
 const calls=[];
 const service=new AsaasBillingService({asaasEnvironment:'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',asaasApiKey:'test-only',
  fetchImpl:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return {ok:true,json:async()=>({id:'unit-checkout',link:'https://sandbox.asaas.com/unit-checkout'})};}});
 service.authenticate=async()=>({id:user});
 service.supabaseRpc=async(name,args)=>{calls.push({name,args});return name==='begin_unit_purchase'?{created:true,orderId:key,reference:'unit:sandbox:'+key}:null;};
 return {service,calls};
}
test('unit checkout is detached, server priced and never creates a subscription',async()=>{
 const {service,calls}=fixture();const result=await service.createUnitCheckout({...input,amountCents:1});
 const request=calls.find(call=>call.url);assert.deepEqual(request.body.chargeTypes,['DETACHED']);
 assert.equal(request.body.subscription,undefined);assert.equal(request.body.items[0].value,7.9);
 assert.deepEqual(request.body.billingTypes,['CREDIT_CARD']);assert.match(request.body.callback.successUrl,/purchase=/);
 assert.equal(calls[0].args.p_amount_cents,790);assert.match(result.checkoutUrl,/sandbox.asaas.com/);
});
test('tampered prices, free daily product and invalid retry keys never reach provider',async()=>{
 const {service,calls}=fixture();
 await assert.rejects(service.createUnitCheckout({...input,priceId:'1'}),{code:'price_changed'});
 await assert.rejects(service.createUnitCheckout({...input,productCode:'spread:daily'}),{code:'invalid_unit_product'});
 await assert.rejects(service.createUnitCheckout({...input,requestKey:'bad'}),{code:'invalid_purchase_request'});
 assert.equal(calls.length,0);
});
test('duplicate request reopens same checkout; uncertain request is not charged twice',async()=>{
 const {service,calls}=fixture();
 service.supabaseRpc=async()=>({created:false,status:'pending',orderId:key,checkoutUrl:'https://sandbox.asaas.com/existing'});
 assert.match((await service.createUnitCheckout(input)).checkoutUrl,/existing/);assert.equal(calls.length,0);
 service.supabaseRpc=async()=>({created:false,status:'review',orderId:key});
 await assert.rejects(service.createUnitCheckout(input),{code:'checkout_in_progress'});assert.equal(calls.length,0);
});
test('unit webhook consults current provider payment and never treats checkout return as payment',async()=>{
 const {service}=fixture();const calls=[];
 service.providerGet=async path=>{assert.equal(path,'payments/pay_unit');return {id:'pay_unit',value:7.9,status:'CONFIRMED',billingType:'CREDIT_CARD',checkoutSession:'ck_unit'};};
 service.supabaseRpc=async(name,args)=>{calls.push({name,args});return {};};
 await service.processWebhook({id:'evt_unit',event:'PAYMENT_CONFIRMED',payment:{id:'pay_unit',value:.01}});
 assert.equal(calls[1].name,'apply_verified_unit_event');assert.equal(calls[1].args.p_fact.amountCents,790);
 calls.length=0;await service.processWebhook({id:'evt_checkout',event:'CHECKOUT_PAID',checkout:{id:'ck_unit'}});
 assert.equal(calls.length,1);assert.equal(calls[0].name,'record_asaas_event');
});
test('only valid detached BRL credit card facts are accepted; opening sales is explicit',()=>{
 for(const patch of [{subscription:'sub_one'},{currency:'USD'},{billingType:'PIX'},{value:-1},{value:7.901}]){
  assert.throws(()=>unitPaymentFact({id:'pay_unit',value:7.9,billingType:'CREDIT_CARD',...patch}));
 }
 const now=new Date('2027-01-15T12:00Z');
 assert.equal(getPublicBillingCatalog({now,env:{BILLING_SALES_ENABLED:'true'}}).products[1].availableForPurchase,false);
 assert.equal(getPublicBillingCatalog({now,env:{ASAAS_ENVIRONMENT:'sandbox',BILLING_SALES_ENABLED:'true',BILLING_UNIT_SALES_ENABLED:'true'}}).products[1].availableForPurchase,true);
});

test('payment update reconciles current provider facts without trusting the event snapshot',async()=>{
 const {service}=fixture();const calls=[];
 service.providerGet=async path=>{assert.equal(path,'payments/pay_unit');return {id:'pay_unit',value:7.9,status:'CONFIRMED',billingType:'CREDIT_CARD',checkoutSession:'ck_unit'};};
 service.supabaseRpc=async(name,args)=>{calls.push({name,args});return {};};
 await service.processWebhook({id:'evt_update',event:'PAYMENT_UPDATED',payment:{id:'pay_unit',status:'PENDING',value:1}});
 assert.equal(calls[1].name,'apply_verified_unit_event');
 assert.equal(calls[1].args.p_fact.status,'CONFIRMED');
 assert.equal(calls[1].args.p_fact.amountCents,790);
});

test('provider timeouts remain under review instead of allowing a duplicate charge',async()=>{
 const {service,calls}=fixture();service.fetchImpl=async()=>{throw new Error('timeout');};
 await assert.rejects(service.createUnitCheckout(input),/timeout/);
 assert.equal(calls.at(-1).name,'finish_unit_checkout');assert.equal(calls.at(-1).args.p_status,'review');
});

test('partial and pending refunds are carried into the financial decision',()=>{
 const fact=unitPaymentFact({id:'pay_unit',value:7.9,billingType:'CREDIT_CARD',status:'RECEIVED',refunds:[{status:'PENDING',value:1}]});
 assert.equal(fact.refundPendingOrPartial,true);
 assert.equal(unitPaymentFact({id:'pay_unit',value:7.9,billingType:'CREDIT_CARD',refunds:[{status:'CANCELLED'}]}).refundPendingOrPartial,false);
});
