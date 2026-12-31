export function hasOfficialOriPlus(entitlement, now = Date.now()) {
  if (!entitlement || !['active', 'trialing'].includes(entitlement.status)
    || typeof entitlement.source !== 'string' || !entitlement.source.trim()) return false;
  if (entitlement.source === 'asaas' && entitlement.billing_environment !== 'production') return false;
  return !entitlement.paid_through_at || Date.parse(entitlement.paid_through_at) > now;
}
