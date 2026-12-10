const monthlyAmountCents = Number(process.env.ORI_PLUS_MONTHLY_CENTS || 2490);
const annualAmountCents = Number(process.env.ORI_PLUS_ANNUAL_CENTS || 19990);

export const billingPlans = Object.freeze({
  ori_plus_monthly: Object.freeze({
    code: 'ori_plus_monthly',
    name: 'Ori+ mensal',
    description: 'Acesso mensal ao Ori+',
    amountCents: monthlyAmountCents,
    cycle: 'MONTHLY'
  }),
  ori_plus_annual: Object.freeze({
    code: 'ori_plus_annual',
    name: 'Ori+ anual',
    description: 'Acesso anual ao Ori+',
    amountCents: annualAmountCents,
    cycle: 'YEARLY'
  })
});

// Deliberately disabled until the launch offer is approved.
export const launchOffer = Object.freeze({
  enabled: false,
  amountCents: null,
  appliesTo: null
});

export function getBillingPlan(code) {
  const plan = billingPlans[code];
  if (!plan || !Number.isInteger(plan.amountCents) || plan.amountCents <= 0) {
    const error = new Error('Invalid billing plan.');
    error.code = 'invalid_billing_plan';
    throw error;
  }
  return plan;
}

export function planSummary() {
  return Object.values(billingPlans).map(({ code, name, description, amountCents, cycle }) => ({
    code,
    name,
    description,
    amountCents,
    cycle
  }));
}
