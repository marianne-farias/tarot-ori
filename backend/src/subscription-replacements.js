import {providerId} from './subscription-lifecycle.js';
// Retryable and idempotent: the old row remains outstanding until its provider
// cancellation AND local renewal cancellation both succeed. Paid grants remain.
export async function reconcileSubscriptionReplacements(service){
 const environment=service.environment();
 const tasks=await service.supabaseRpc('pending_subscription_replacements',{p_environment:environment});
 if(!Array.isArray(tasks))throw Object.assign(Error('Invalid replacement result'),{code:'invalid_provider_billing_data'});
 for(const task of tasks){
  const previous=providerId(task.provider_subscription_id,'sub');
  const replacement=providerId(task.replacement_subscription_id,'sub');
  if(previous===replacement)throw Object.assign(Error('Invalid subscription replacement'),{code:'invalid_provider_billing_data'});
  const response=await service.fetchImpl(`${service.asaasApiUrl}/subscriptions/${encodeURIComponent(previous)}`,{
   method:'DELETE',headers:{access_token:service.asaasApiKey,accept:'application/json','user-agent':'Tarot-Ori/1.0'},signal:AbortSignal.timeout(15000)});
  if(!response.ok&&response.status!==404)throw Object.assign(Error('Previous renewal cancellation pending'),{code:'subscription_replacement_retry_pending'});
  await service.supabaseRpc('mark_verified_subscription_canceled',{
   p_environment:environment,p_user_id:task.user_id,p_subscription_id:previous});
 }
}
