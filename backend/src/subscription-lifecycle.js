import {commercialCatalog} from './billing-catalog.js';

export const paymentEvents=new Set(['PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_UPDATED','PAYMENT_OVERDUE','PAYMENT_CREDIT_CARD_CAPTURE_REFUSED','PAYMENT_DELETED','PAYMENT_REFUNDED','PAYMENT_PARTIALLY_REFUNDED','PAYMENT_REFUND_IN_PROGRESS','PAYMENT_CHARGEBACK_REQUESTED','PAYMENT_CHARGEBACK_DISPUTE','PAYMENT_AWAITING_CHARGEBACK_REVERSAL']);
export const subscriptionEvents=new Set(['SUBSCRIPTION_CREATED','SUBSCRIPTION_UPDATED','SUBSCRIPTION_INACTIVATED','SUBSCRIPTION_DELETED']);

export function contractSnapshot(plan,instant){
  return {version:1,planCode:plan.code,cycle:plan.cycle,intervalMonths:plan.intervalMonths,currency:'BRL',
    amountCents:plan.amountCents,regularAmountCents:plan.regularAmountCents,promotionCode:plan.promotionCode,
    promotionEndsAt:plan.promotionCode?commercialCatalog.promotion.endsAt:null,
    monthlyProtectionEndsAt:plan.promotionCode&&plan.intervalMonths===1?commercialCatalog.promotion.monthlyProtectionEndsAt:null,
    quotedAt:instant.toISOString(),confirmationPricePolicy:'confirmation_date',
    checkoutExpiresAt:new Date(Math.min(instant.getTime()+3600000,plan.promotionCode?Date.parse(commercialCatalog.promotion.endsAt):Infinity)).toISOString()};
}

function invalid(){throw Object.assign(Error('Invalid provider billing data'),{code:'invalid_provider_billing_data'});}
export function providerId(value,prefix){if(typeof value!=='string'||!new RegExp(`^${prefix}_[A-Za-z0-9_-]{1,100}$`).test(value))invalid();return value;}
export function paymentFact(payment,subscription){
  providerId(payment?.id,'pay');providerId(payment?.subscription,'sub');
  if(payment.currency&&payment.currency!=='BRL')invalid();
  if(payment.billingType!=='CREDIT_CARD')invalid();
  if(subscription?.id!==payment.subscription||!['MONTHLY','SEMIANNUALLY','YEARLY'].includes(subscription.cycle))invalid();
  const amount=Number(payment.value)*100;
  if(!Number.isFinite(amount)||Math.abs(Math.round(amount)-amount)>0.00001||amount<=0)invalid();
  const due=payment.originalDueDate||payment.dueDate;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(due||''))invalid();
  const start=new Date(`${due}T00:00:00-03:00`);if(!Number.isFinite(start.getTime())||start.toISOString().slice(0,10)!==due)invalid();
  const months={MONTHLY:1,SEMIANNUALLY:6,YEARLY:12}[subscription.cycle];
  const [year,month,day]=due.split('-').map(Number);
  const lastDay=new Date(Date.UTC(year,month-1+months+1,0)).getUTCDate();
  const end=new Date(Date.UTC(year,month-1+months,Math.min(day,lastDay),3));
  const confirmed=payment.confirmedDate||payment.paymentDate||payment.clientPaymentDate;
  const confirmedAt=/^\d{4}-\d{2}-\d{2}$/.test(confirmed||'')?`${confirmed}T00:00:00-03:00`:confirmed||null;
  if(['CONFIRMED','RECEIVED'].includes(payment.status)&&!Number.isFinite(Date.parse(confirmedAt)))invalid();
  return {id:payment.id,subscriptionId:subscription.id,customer:payment.customer||null,subscriptionCustomer:subscription.customer||null,
    checkoutId:payment.checkoutSession||null,reference:payment.externalReference||subscription.externalReference||null,
    status:payment.status,chargebackStatus:payment.chargeback?.status||null,subscriptionStatus:subscription.status,cycle:subscription.cycle,amountCents:Math.round(amount),
    billingType:payment.billingType,periodStart:start.toISOString(),periodEnd:end.toISOString(),confirmedAt};
}
