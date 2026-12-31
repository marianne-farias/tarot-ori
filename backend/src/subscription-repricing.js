import {validatePaymentAmount} from './payment-constraints.js';
// Do not reprice the current paid installment or pending invoices before the
// agreed cutoff. Work is idempotent and remains queued after provider failures.
export async function reconcileSubscriptionPrices(service){
 const environment=service.environment();
 const tasks=await service.supabaseRpc('ready_subscription_price_changes',{p_environment:environment});
 for(const task of tasks||[]){
  validatePaymentAmount(task.amount_cents);
  const subscription=await service.providerGet(`subscriptions/${encodeURIComponent(task.provider_subscription_id)}`);
  const effective=String(task.effective_at).slice(0,10),next=subscription?.nextDueDate;
  if(subscription?.id!==task.provider_subscription_id||subscription.status!=='ACTIVE')continue;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(next||'')||next<effective)continue;
  const acceptable=value=>[Number(task.previous_amount_cents),task.amount_cents].includes(Math.round(Number(value)*100));
  if(!acceptable(subscription.value)){
   await service.supabaseRpc('finish_subscription_price_change',{p_environment:environment,p_id:task.id,p_status:'review'});continue;
  }
  await service.providerPut(`subscriptions/${encodeURIComponent(subscription.id)}`,{value:task.amount_cents/100,updatePendingPayments:false});
  let more=true,offset=0,review=false;
  while(more&&offset<500){
   const query=new URLSearchParams({subscription:subscription.id,status:'PENDING',limit:'100',offset:String(offset)});
   const page=await service.providerGet(`payments?${query}`);
   if(!Array.isArray(page?.data))throw Object.assign(Error('Invalid repricing response'),{code:'invalid_provider_billing_data'});
   for(const listed of page.data){
    if(!/^pay_[A-Za-z0-9_-]+$/.test(listed.id||'')){review=true;continue;}
    const payment=await service.providerGet(`payments/${encodeURIComponent(listed.id)}`);
    if(payment.subscription!==subscription.id||payment.status!=='PENDING')continue;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(payment.dueDate||'')){review=true;continue;}
    if(payment.dueDate<effective)continue;
    if(payment.billingType!=='CREDIT_CARD'||!acceptable(payment.value)){review=true;continue;}
    if(Math.round(Number(payment.value)*100)!==task.amount_cents)
     await service.providerPut(`payments/${encodeURIComponent(payment.id)}`,{value:task.amount_cents/100});
   }
   more=Boolean(page.hasMore);offset+=100;
  }
  await service.supabaseRpc('finish_subscription_price_change',{p_environment:environment,p_id:task.id,p_status:review||more?'review':'applied'});
 }
}
