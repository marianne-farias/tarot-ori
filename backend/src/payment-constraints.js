// Provider limits and commercial proposals are deliberately independent.
export const paymentConstraints = Object.freeze({
  CREDIT_CARD: Object.freeze({currency:'BRL', minimumAmountCents:500, enabled:true}),
  PIX: Object.freeze({currency:'BRL', minimumAmountCents:null, enabled:false}),
  BOLETO: Object.freeze({currency:'BRL', minimumAmountCents:null, enabled:false})
});
export const commercialPricing = Object.freeze({minimumOneTimeProductAmountCents:590, status:'approved'});
const fail=(code,message)=>Object.assign(new Error(message),{code});
export function finalPaymentAmount(baseAmountCents, discountCents=0){
  if(!Number.isSafeInteger(baseAmountCents)||!Number.isSafeInteger(discountCents)||baseAmountCents<0||discountCents<0||discountCents>baseAmountCents)
    throw fail('INVALID_PAYMENT_AMOUNT','Valor de pagamento inválido.');
  return baseAmountCents-discountCents;
}
export function providerValueToCents(value){
  const match=/^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if(!match)throw fail('INVALID_PAYMENT_AMOUNT','Valor de pagamento inválido.');
  return finalPaymentAmount(Number(match[1])*100+Number((match[2]||'').padEnd(2,'0')));
}
export function compatiblePaymentMethods(amountCents,currency='BRL'){
  return Object.entries(paymentConstraints).filter(([,rule])=>rule.enabled&&rule.currency===currency&&Number.isSafeInteger(amountCents)&&amountCents>=rule.minimumAmountCents).map(([method])=>method);
}
export function validatePaymentAmount(amountCents,{method='CREDIT_CARD',currency='BRL'}={}){
  finalPaymentAmount(amountCents);
  const rule=paymentConstraints[method];
  if(!rule?.enabled||rule.currency!==currency)throw fail('PAYMENT_METHOD_UNAVAILABLE','Esta forma de pagamento não está disponível.');
  if(amountCents<rule.minimumAmountCents){
    const alternatives=compatiblePaymentMethods(amountCents,currency).filter(value=>value!==method);
    throw Object.assign(fail('PAYMENT_AMOUNT_BELOW_MINIMUM','O valor mínimo para pagamentos com cartão de crédito é de R$ 5,00.'),{compatibleMethods:alternatives});
  }
  return amountCents;
}
export function assertPriceApproval(item,environment){
  if(environment!=='sandbox'&&item.pricingStatus!=='approved')throw fail('PRICE_APPROVAL_REQUIRED','Esta opção ainda não está disponível para compra.');
}
// This dispatcher accepts only server-resolved promotions, never HTTP coupon data.
// Existing permission grants supply the transactional/idempotent grant operation.
export async function settleServerQuote({baseAmountCents,discountCents=0,promotion,grantBenefit,createCharge,method='CREDIT_CARD'}){
  const amountCents=finalPaymentAmount(baseAmountCents,discountCents);
  if(amountCents===0){
    if(!promotion?.approved||!promotion.origin||typeof grantBenefit!=='function')throw fail('PROMOTION_APPROVAL_REQUIRED','Gratuidade indisponível.');
    return grantBenefit({source:'promotion',sourceReference:promotion.origin});
  }
  validatePaymentAmount(amountCents,{method});
  return createCharge(amountCents);
}
