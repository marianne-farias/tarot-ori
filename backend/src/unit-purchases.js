import {randomUUID} from 'node:crypto';
import {commercialCatalog} from './billing-catalog.js';
import {validateAsaasCheckoutUrl} from './asaas-environment.js';
import {providerId} from './subscription-lifecycle.js';
import {assertPriceApproval,settleServerQuote} from './payment-constraints.js';

const fail=(code,message=code)=>Object.assign(Error(message),{code});
export function getUnitProduct(code){
 const product=commercialCatalog.products.find(item=>item.code===code&&item.amountCents>0);
 if(!product)throw fail('invalid_unit_product');
 return {...product,currency:'BRL',catalogVersion:commercialCatalog.version,priceId:`${product.code}:${product.amountCents}:${commercialCatalog.version}`};
}
export function unitPaymentFact(payment){
 providerId(payment?.id,'pay');
 const cents=Number(payment.value)*100;
 if(payment.subscription||payment.billingType!=='CREDIT_CARD'||(payment.currency&&payment.currency!=='BRL')
   ||!Number.isSafeInteger(Math.round(cents))||cents<=0||Math.abs(cents-Math.round(cents))>.00001)throw fail('invalid_provider_billing_data');
 return {id:payment.id,checkoutId:payment.checkoutSession||null,reference:payment.externalReference||null,
  status:payment.status,amountCents:Math.round(cents),currency:'BRL',billingType:payment.billingType,
  chargebackStatus:payment.chargeback?.status||null,deleted:payment.deleted===true,
  refundPendingOrPartial:Array.isArray(payment.refunds)&&payment.refunds.some(refund=>!['CANCELLED','CANCELED','DENIED','FAILED'].includes(refund.status))};
}
export async function createUnitCheckout(service,{accessToken,productCode,priceId,requestKey}){
 const product=getUnitProduct(productCode);
 if(priceId!==product.priceId)throw fail('price_changed');
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey||''))throw fail('invalid_purchase_request');
 const environment=service.environment();
 assertPriceApproval(product,environment);
 if(!service.asaasApiKey)throw fail('billing_not_configured');
 const user=await service.authenticate(accessToken);
 const instant=service.now();
 let order;try{order=await service.supabaseRpc('begin_unit_purchase',{p_user_id:user.id,p_environment:environment,
  p_product_code:product.code,p_price_id:product.priceId,p_amount_cents:product.amountCents,
  p_catalog_version:product.catalogVersion,p_request_key:requestKey,p_order_id:randomUUID()});
 }catch(error){if(error.message==='benefit_already_available')error.code='benefit_already_available';throw error;}
 if(!order.created){
  if(order.status==='pending'&&order.checkoutUrl)return {orderId:order.orderId,checkoutUrl:validateAsaasCheckoutUrl(order.checkoutUrl,environment)};
  throw fail(order.status==='paid'?'purchase_already_paid':['failed','canceled','expired'].includes(order.status)?'purchase_retry_required':'checkout_in_progress');
 }
 let checkout;
 try{
  // begin_unit_purchase has already checked included benefits. No coupon input
  // is accepted from the client; the current server discount is zero.
  const response=await settleServerQuote({baseAmountCents:product.amountCents,
   createCharge:amountCents=>service.fetchImpl(`${service.asaasApiUrl}/checkouts`,{method:'POST',signal:AbortSignal.timeout(20000),
   headers:{access_token:service.asaasApiKey,'content-type':'application/json',accept:'application/json','user-agent':'Tarot-Ori/1.0'},
   body:JSON.stringify({billingTypes:['CREDIT_CARD'],chargeTypes:['DETACHED'],minutesToExpire:60,externalReference:order.reference,
    callback:{successUrl:`${service.publicAppUrl}/billing/success?purchase=${order.orderId}`,
     cancelUrl:`${service.publicAppUrl}/billing/canceled?purchase=${order.orderId}`,expiredUrl:`${service.publicAppUrl}/billing/expired?purchase=${order.orderId}`},
    items:[{name:product.name,description:'Uma leitura avulsa. Sem assinatura ou renovação automática.',quantity:1,value:amountCents/100}]})})});
  checkout=await response.json().catch(()=>null);
  if(!response.ok)throw fail('asaas_checkout_failed');
  if(!checkout?.id)throw fail('checkout_verification_required');
  checkout.link=validateAsaasCheckoutUrl(checkout.link,environment);
 }catch(error){
  // A timeout may have created a checkout. Keep it for reconciliation; do not charge twice on retry.
  await service.supabaseRpc('finish_unit_checkout',{p_order_id:order.orderId,p_environment:environment,p_checkout_id:null,p_checkout_url:null,
   p_status:['asaas_checkout_failed','PAYMENT_AMOUNT_BELOW_MINIMUM','INVALID_PAYMENT_AMOUNT'].includes(error.code)?'failed':'review'});
  throw error;
 }
 await service.supabaseRpc('finish_unit_checkout',{p_order_id:order.orderId,p_environment:environment,p_checkout_id:checkout.id,p_checkout_url:checkout.link,p_status:'pending'});
 return {orderId:order.orderId,productCode:product.code,checkoutUrl:checkout.link,quotedAt:instant.toISOString()};
}
export async function getUnitOrder(service,{accessToken,orderId}){
 if(!/^[0-9a-f-]{36}$/i.test(orderId||''))throw fail('invalid_purchase_request');
 const environment=service.environment(),user=await service.authenticate(accessToken);
 const rows=await service.supabaseRequest(`unit_purchase_orders?select=id,product_code,status&user_id=eq.${encodeURIComponent(user.id)}&id=eq.${orderId}&billing_environment=eq.${environment}&limit=1`);
 if(!rows?.[0])throw fail('purchase_not_found');
 return {orderId:rows[0].id,productCode:rows[0].product_code,status:rows[0].status};
}
