const recipient='contato@trincastudio.com.br';
const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function refundSupportEmail(task){
 const fields=[['Protocolo',task.id],['Ambiente',task.billing_environment],['Cliente',task.customer_email||'Conta sem e-mail disponível'],
  ['Pagamento',task.provider_payment_id],['Valor',new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(task.amount_cents/100)],
  ['Solicitado em',task.requested_at],['Motivo de encaminhamento',task.last_error_code||'Atendimento'],['Mensagem',task.reason||'Não informada (opcional)']];
 return {to:[recipient],...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(task.customer_email||'')?{reply_to:task.customer_email}:{}),subject:`[Tarot Ori${task.billing_environment==='sandbox'?' · TESTE':''}] Atendimento de reembolso · ${task.id}`,
 text:'Solicitação de atendimento recebida no Tarot Ori. Verifique os direitos e o prazo da pessoa antes de decidir. O uso da leitura não implica recusa automática.\n\n'+fields.map(([label,value])=>`${label}: ${value}`).join('\n'),
 html:'<h1>Atendimento de reembolso</h1><p>Confira o prazo e os direitos da pessoa antes de decidir. O uso da leitura não implica recusa automática.</p>'+fields.map(([label,value])=>`<p><strong>${escape(label)}:</strong> ${escape(value)}</p>`).join('')};
}
export async function notifyRefundSupport(service,{enabled=process.env.BILLING_REFUND_ALERTS_ENABLED==='true',apiKey=process.env.RESEND_API_KEY,
 from=process.env.RESEND_FROM_EMAIL,fetchImpl=globalThis.fetch}={}){
 if(!enabled||service.refundNotificationsBusy)return;
 if(!apiKey||!from){console.error('[billing-refund-alert]','resend_not_configured');return;}
 service.refundNotificationsBusy=true;
 try{
  const environment=service.environment();
  for(let i=0;i<5;i++){
   const task=await service.supabaseRpc('claim_refund_notification',{p_environment:environment});if(!task)break;
   let providerId=null,error=null;
   try{
    const email=refundSupportEmail(task);
    const response=await fetchImpl('https://api.resend.com/emails',{method:'POST',
     headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':`refund-support/${environment}/${task.id}`},
     body:JSON.stringify({from,...email}),signal:AbortSignal.timeout(20000)});
    const payload=await response.json().catch(()=>null);
    if(response.ok&&typeof payload?.id==='string')providerId=payload.id;
    else error=`resend_http_${response.status}`;
   }catch{error='resend_delivery_unknown';}
   const saved=await service.supabaseRpc('finish_refund_notification',{p_environment:environment,p_id:task.id,
    p_lease:task.notification_lease,p_provider_id:providerId,p_error:error});
   if(!saved)throw Object.assign(Error('notification_state_not_saved'),{code:'refund_notification_state_not_saved'});
   if(error){console.error('[billing-refund-alert]',task.id,error);break;}
  }
 }finally{service.refundNotificationsBusy=false;}
}
