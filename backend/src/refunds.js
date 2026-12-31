import {randomUUID} from 'node:crypto';
import {providerId,paymentFact} from './subscription-lifecycle.js';
import {unitPaymentFact} from './unit-purchases.js';
import {providerValueToCents} from './payment-constraints.js';

const failure=code=>Object.assign(Error(code),{code});
export async function listRefunds(service,{accessToken}){
 const environment=service.environment(),user=await service.authenticate(accessToken);
 return service.supabaseRpc('list_billing_refunds',{p_user_id:user.id,p_environment:environment});
}
export async function requestRefund(service,{accessToken,paymentId,reason=''}){
 if(typeof reason!=='string'||reason.length>2000||typeof paymentId!=='string'||!/^pay_[A-Za-z0-9_-]{1,100}$/.test(paymentId))throw failure('invalid_refund_request');
 const environment=service.environment(),user=await service.authenticate(accessToken);
 // Durable receipt precedes provider communication. No client price/owner/window.
 return service.supabaseRpc('request_billing_refund',{p_user_id:user.id,p_environment:environment,p_payment_id:paymentId,p_reason:reason.trim()});
}

async function providerWrite(service,path,method,body){
 service.environment();
 const response=await service.fetchImpl(`${service.asaasApiUrl}/${path}`,{method,
  headers:{access_token:service.asaasApiKey,accept:'application/json','content-type':'application/json','user-agent':'Tarot-Ori/1.0'},
  ...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
 if(method==='DELETE'&&response.status===404)return;
 if(!response.ok)throw failure('refund_provider_unavailable');
}
async function applyVerifiedRefund(service,environment,payment,subscription){
 const eventId=`refund_verification_${randomUUID()}`;
 // An explicit reconciliation record based on a fresh API response, not a fake webhook.
 await service.supabaseRpc('record_asaas_event',{p_environment:environment,p_event_id:eventId,
  p_event_type:'PAYMENT_UPDATED',p_payload:{id:eventId,event:'PAYMENT_UPDATED',origin:'refund_api_verification',payment:{id:payment.id}}});
 const result=await service.supabaseRpc(subscription?'apply_verified_subscription_event':'apply_verified_unit_event',{
  p_environment:environment,p_event_id:eventId,p_fact:subscription?paymentFact(payment,subscription):unitPaymentFact(payment)});
 if(result?.review||(subscription?!result?.coverageRemoved:result?.status!=='refunded'))throw failure('refund_ledger_review');
}

export async function processRefundQueue(service,{limit=5}={}){
 if(service.refundsBusy)return;
 service.refundsBusy=true;
 try{
  const environment=service.environment();
  for(let i=0;i<Math.min(20,limit);i++){
   const task=await service.supabaseRpc('claim_billing_refund',{p_environment:environment});
   if(!task)break;
   let stopped=task.renewal_stopped,dispatched=Boolean(task.dispatch_started_at);
   const update=async(status,error=null,release=true)=>{
    const ok=await service.supabaseRpc('update_billing_refund',{p_environment:environment,p_id:task.id,p_lease:task.lease_token,
     p_status:status,p_dispatched:dispatched,p_renewal_stopped:stopped,p_error:error,p_release:release});
    if(!ok)throw failure('refund_lease_lost');
    if(status==='review')console.warn('[billing-refund-review]',task.id,error||'review_required');
   };
   try{
    const id=providerId(task.provider_payment_id,'pay');
    let payment=await service.providerGet(`payments/${id}`);
    if(payment?.id!==id||payment.billingType!=='CREDIT_CARD'||providerValueToCents(payment.value)!==task.amount_cents
     ||(payment.subscription||null)!==(task.provider_subscription_id||null)){
     await update('review','refund_payment_mismatch');continue;
    }
    let subscription=null;
    if(task.provider_subscription_id){
     const sub=providerId(task.provider_subscription_id,'sub');
     subscription=await service.providerGet(`subscriptions/${sub}`);
     if(subscription?.id!==sub){await update('review','refund_subscription_mismatch');continue;}
     if(!stopped){
      await providerWrite(service,`subscriptions/${sub}`,'DELETE');
      await service.supabaseRpc('mark_verified_subscription_canceled',{p_environment:environment,p_user_id:task.user_id,p_subscription_id:sub});
      stopped=true;await update(task.status,null,false);
     }
    }else stopped=true;
    if(payment.status==='REFUNDED'){
     await applyVerifiedRefund(service,environment,payment,subscription);
     await update('completed');continue;
    }
    const refunds=(payment.refunds||[]).filter(r=>!['CANCELLED','CANCELED','DENIED','FAILED'].includes(r.status));
    if(refunds.length&&refunds.reduce((sum,r)=>sum+providerValueToCents(r.value),0)!==task.amount_cents){
     await update('review','partial_refund_requires_review');continue;
    }
    if(refunds.length||['REFUND_REQUESTED','REFUND_IN_PROGRESS'].includes(payment.status)){
     await update('submitted');continue;
    }
    if(dispatched){await update('review','refund_dispatch_requires_verification');continue;}
    if(!['CONFIRMED','RECEIVED'].includes(payment.status)){
     await update('review','refund_payment_requires_review');continue;
    }
    // Persist BEFORE POST: a timeout/crash must never trigger a second refund POST.
    dispatched=true;await update('requested',null,false);
    await providerWrite(service,`payments/${id}/refund`,'POST',{value:task.amount_cents/100,description:`Arrependimento Tarot Ori; protocolo ${task.id}`});
    payment=await service.providerGet(`payments/${id}`);
    if(payment?.id!==id||providerValueToCents(payment.value)!==task.amount_cents
      ||(payment.subscription||null)!==(task.provider_subscription_id||null))throw failure('refund_payment_mismatch');
    if(payment.status==='REFUNDED'){
     await applyVerifiedRefund(service,environment,payment,subscription);await update('completed');
    }else await update('submitted');
   }catch(error){
    if(error.code==='refund_lease_lost')continue;
    // Keep pending requests durable; ambiguous dispatch is verified by GET next time.
    await update(dispatched?'submitted':'requested',error.code==='refund_ledger_review'?'refund_ledger_review':'refund_retry_pending');
   }
  }
 }finally{service.refundsBusy=false;}
}
