import { commercialCatalog } from './billing-catalog.js';
import { getBillingSalesState } from './billing-sales.js';
import {getUnitProduct} from './unit-purchases.js';
import {commercialPricing,paymentConstraints} from './payment-constraints.js';

export const billingPlans = Object.freeze(Object.fromEntries(commercialCatalog.plans.map(plan => [plan.code, plan])));
export const launchOffer = commercialCatalog.promotion;

export function getBillingPlan(code, { now = new Date() } = {}) {
  const plan = Object.hasOwn(billingPlans, code) ? billingPlans[code] : null;
  const instant = now instanceof Date ? now.getTime() : NaN;
  if (!plan || !Number.isFinite(instant)) {
    const error = new Error('Invalid billing plan.');
    error.code = 'invalid_billing_plan';
    throw error;
  }
  const promotional = instant >= Date.parse(launchOffer.startsAt) && instant < Date.parse(launchOffer.endsAt);
  return {
    ...plan, currency: commercialCatalog.currency, catalogVersion: commercialCatalog.version,
    amountCents: promotional ? plan.launchAmountCents : plan.regularAmountCents,
    priceId: `${plan.code}:${promotional ? launchOffer.code : 'regular'}:${commercialCatalog.version}`,
    promotionCode: promotional ? launchOffer.code : null
  };
}

export function planSummary(options) {
  return commercialCatalog.plans.map(plan => getBillingPlan(plan.code, options));
}

export function getPublicBillingCatalog({ now = new Date(), env = process.env } = {}) {
  const sales = getBillingSalesState({ now, env });
  const approved=item=>item.pricingStatus==='approved'||env.ASAAS_ENVIRONMENT==='sandbox';
  return {
    version: commercialCatalog.version, currency: commercialCatalog.currency, timeZone: commercialCatalog.timeZone,
    ...sales, promotion: commercialCatalog.promotion, free: commercialCatalog.free,
    commercialPricing,paymentConstraints,
    plans: sales.salesOpen ? planSummary({ now }).map(plan=>({...plan,availableForPurchase:approved(plan)})) : [],
    products: commercialCatalog.products.map(product => product.amountCents>0
      ? {...getUnitProduct(product.code),availableForPurchase:sales.salesOpen&&env.BILLING_UNIT_SALES_ENABLED==='true'&&approved(product)}
      : {...product,availableForPurchase:false})
  };
}
