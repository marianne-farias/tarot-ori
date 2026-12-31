import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePaymentAmount,finalPaymentAmount,settleServerQuote,commercialPricing,paymentConstraints,providerValueToCents,assertPriceApproval} from '../src/payment-constraints.js';
import {getPublicBillingCatalog,getBillingPlan} from '../src/billing-config.js';
import {getUnitProduct} from '../src/unit-purchases.js';
import {AsaasBillingService} from '../src/asaas-billing.js';

for(const amount of [290,490,499])test(`card rejects ${amount} cents`,()=>{
  assert.throws(()=>validatePaymentAmount(amount),error=>error.code==='PAYMENT_AMOUNT_BELOW_MINIMUM'&&error.compatibleMethods.length===0);
});
for(const amount of [500,590,2027,2790])test(`card minimum accepts ${amount} cents without asserting payment`,()=>assert.equal(validatePaymentAmount(amount),amount));
test('discounts cannot be rounded up and only enabled verified modalities are suggested',async()=>{
  assert.equal(finalPaymentAmount(590,100),490);
  let calls=0;
  await assert.rejects(settleServerQuote({baseAmountCents:590,discountCents:100,createCharge:()=>calls++}),{code:'PAYMENT_AMOUNT_BELOW_MINIMUM'});
  assert.equal(calls,0);
  for(const amount of [499.9,-1,NaN,Infinity,'590',Number.MAX_SAFE_INTEGER+1])assert.throws(()=>validatePaymentAmount(amount),{code:'INVALID_PAYMENT_AMOUNT'});
  for(const method of ['PIX','BOLETO']){
    assert.equal(paymentConstraints[method].minimumAmountCents,null);
    assert.throws(()=>validatePaymentAmount(590,{method}),{code:'PAYMENT_METHOD_UNAVAILABLE'});
  }
  assert.throws(()=>validatePaymentAmount(590,{currency:'USD'}),{code:'PAYMENT_METHOD_UNAVAILABLE'});
  assert.equal(commercialPricing.status,'approved');assert.equal(commercialPricing.minimumOneTimeProductAmountCents,590);
});
test('provider updates validate exact decimals before network access',async()=>{
 assert.equal(providerValueToCents(20.27),2027);
 assert.throws(()=>providerValueToCents(4.999),{code:'INVALID_PAYMENT_AMOUNT'});
 const service=new AsaasBillingService({asaasEnvironment:'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',fetchImpl:()=>assert.fail('provider write')});
 await assert.rejects(service.providerPut('payments/pay_fixture',{value:4.99}),{code:'PAYMENT_AMOUNT_BELOW_MINIMUM'});
});
test('approved full gratuity delegates to permissions with promotion origin, never a zero charge',async()=>{
  const grants=[];
  const result=await settleServerQuote({baseAmountCents:590,discountCents:590,promotion:{approved:true,origin:'campaign:fixture'},
    grantBenefit:async grant=>{grants.push(grant);return {granted:true};},createCharge:()=>assert.fail('zero provider charge')});
  assert.equal(result.granted,true);assert.deepEqual(grants,[{source:'promotion',sourceReference:'campaign:fixture'}]);
  await assert.rejects(settleServerQuote({baseAmountCents:590,discountCents:590,createCharge:()=>assert.fail()}),{code:'PROMOTION_APPROVAL_REQUIRED'});
});
test('unapproved future products remain blocked in production',()=>{
  assert.throws(()=>assertPriceApproval({pricingStatus:'proposed'},'production'),{code:'PRICE_APPROVAL_REQUIRED'});
  assert.doesNotThrow(()=>assertPriceApproval({pricingStatus:'proposed'},'sandbox'));
});
test('approved launch catalog offers subscriptions and units only after the production switch',()=>{
  const env={ASAAS_ENVIRONMENT:'production',PUBLIC_SITE_MODE:'app',BILLING_SALES_ENABLED:'true',BILLING_UNIT_SALES_ENABLED:'true'},now=new Date('2027-01-15T12:00Z');
  const production=getPublicBillingCatalog({env,now});
  assert.deepEqual(production.plans.map(plan=>plan.availableForPurchase),[true,true,true]);
  assert.ok(production.products.filter(product=>product.amountCents>0).every(product=>product.availableForPurchase));
  assert.equal(getPublicBillingCatalog({env:{...env,PUBLIC_SITE_MODE:'campaign'},now}).salesOpen,false);
  assert.ok(production.free.includedFeatures.includes('journey_monthly'));
  const sandbox=getPublicBillingCatalog({env:{...env,ASAAS_ENVIRONMENT:'sandbox'},now});
  assert.ok(sandbox.products.filter(product=>product.amountCents>0).every(product=>product.availableForPurchase));
});
