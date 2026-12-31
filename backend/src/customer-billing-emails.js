const escape=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function customerBillingEmail(task,appUrl){
 const base=new URL(appUrl);if(!['https:','http:'].includes(base.protocol))throw Error('invalid_mail_url');
 const profile=new URL('/login?next=%2Fprofile',base.origin).href;
 const data=task.details||{},money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(data.amountCents||0)/100);
 const copy={
  payment_confirmed:['Seu pagamento no Tarot Ori foi confirmado',`Confirmamos seu pagamento de ${money}. O benefício desta compra já está registrado na sua conta.`, 'Você pode consultar seu acesso e suas compras no Perfil.'],
  renewal_canceled:['Sua renovação no Tarot Ori foi cancelada','A renovação desta assinatura foi encerrada. Não serão solicitadas novas renovações para esse contrato.',
   'Cancelar a renovação não solicita reembolso. Os períodos pagos que não foram estornados continuam disponíveis até o término; confira a cobertura atual no Perfil.'],
  refund_received:['Recebemos seu pedido de reembolso',`Seu pedido referente ao pagamento de ${money} foi registrado. Protocolo: ${data.protocol||task.event_key}.`,
   data.status==='review'?'Sua solicitação foi encaminhada para atendimento. Seus direitos permanecem preservados; a devolução ainda não está confirmada.':'Estamos encaminhando a solicitação ao pagamento. Este e-mail confirma o recebimento do pedido; o estorno ainda não está confirmado.'],
  refund_confirmed:['Seu reembolso no Tarot Ori foi confirmado',`O provedor de pagamento confirmou o estorno integral de ${money}.`,
   'Os benefícios desse pagamento foram encerrados. Seu Diário, intenções e leituras guardadas continuam acessíveis. O lançamento na fatura depende da administradora do cartão.']
 }[task.kind];
 if(!copy)throw Error('invalid_customer_billing_email');
 const greeting=task.customer_name?`Oi, ${task.customer_name}.`:'Olá.';
 const subject=(task.billing_environment==='sandbox'?'[TESTE] ':'')+copy[0];
 const paragraphs=[greeting,copy[1],copy[2],'Se precisar, responda a este e-mail: contato@trincastudio.com.br.','Equipe Tarot Ori','A sabedoria que te habita.'];
 return {to:[task.customer_email],reply_to:'contato@trincastudio.com.br',subject,
 text:paragraphs.join('\n\n')+`\n\nConsultar meu Perfil: ${profile}`,
 html:`<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif"><div style="max-width:620px;margin:auto;padding:32px 20px"><div style="background:#fffdf8;border:1px solid #ddcfb8;padding:36px"><p style="color:#b27a42;letter-spacing:.2em">TAROT ORI</p><h1 style="font:32px Georgia,serif">${escape(copy[0])}</h1>${paragraphs.map(p=>`<p style="line-height:1.75">${escape(p)}</p>`).join('')}<p><a href="${escape(profile)}" style="display:inline-block;background:#a96843;color:white;padding:16px 24px;border-radius:32px;text-decoration:none">Consultar meu Perfil</a></p></div></div></body></html>`};
}
export async function sendCustomerBillingEmails(service,{enabled=process.env.BILLING_CUSTOMER_EMAILS_ENABLED==='true',apiKey=process.env.RESEND_API_KEY,
 from=process.env.RESEND_FROM_EMAIL,fetchImpl=globalThis.fetch}={}){
 if(!enabled||service.customerEmailsBusy)return;
 if(!apiKey||!from){console.error('[customer-billing-email]','resend_not_configured');return;}
 service.customerEmailsBusy=true;
 try{
  const environment=service.environment();
  for(let i=0;i<10;i++){
   const task=await service.supabaseRpc('claim_customer_billing_email',{p_environment:environment});if(!task)break;
   let providerId=null,error=null;
   try{
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(task.customer_email||'')||environment==='sandbox'&&task.customer_email.endsWith('.test'))throw Error('recipient_unavailable');
    const response=await fetchImpl('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json',
     'Idempotency-Key':`billing-customer/${environment}/${task.id}`},body:JSON.stringify({from,...customerBillingEmail(task,service.publicAppUrl)}),signal:AbortSignal.timeout(20000)});
    const payload=await response.json().catch(()=>null);
    if(response.ok&&typeof payload?.id==='string')providerId=payload.id;else error=`resend_http_${response.status}`;
   }catch{error='customer_email_delivery_pending';}
   const saved=await service.supabaseRpc('finish_customer_billing_email',{p_environment:environment,p_id:task.id,p_lease:task.lease_token,p_provider_id:providerId,p_error:error});
   if(!saved)throw Object.assign(Error('email_state_not_saved'),{code:'customer_email_state_not_saved'});
   if(error){console.error('[customer-billing-email]',task.id,error);break;}
  }
 }finally{service.customerEmailsBusy=false;}
}
