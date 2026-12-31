const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const emailType='unconfirmed-closing-20261231';

export function unconfirmedClosingReminderEmail(account={},appUrl='https://tarotori.com.br'){
 const name=String(account.name||'').trim(),url=`${appUrl.replace(/\/$/,'')}/login`;
 const subject='Ainda dá tempo de fechar 2026 com o Ori';
 const preheader='Sete cartas para fechar o ano, só até hoje.';
 const paragraphs=[name?`Oi, ${name},`:'Oi,',
  'Você se cadastrou no Tarot Ori, e hoje é um bom dia para entrar.',
  'É o último dia da tiragem de encerramento: sete cartas do Oráculo Ori para olhar o caminho que você percorreu em 2026 e o que deseja cultivar no novo ano. Não precisa ter usado o app antes. Você pode entrar e fazer a sua agora.',
  'A tiragem fica no ar só até hoje.',
  'E amanhã, 01/01, abrimos as assinaturas do Tarot Ori, para você seguir com a sua jornada ao longo de 2027. Quem já está com a gente terá uma condição especial de lançamento.',
  'Um abraço e um ótimo fim de ano,\nEquipe Tarot Ori',
  'A sabedoria que te habita.',
  'P.S.: Se você ainda não confirmou o seu e-mail, faça isso primeiro para liberar o acesso.'];
 const cta='Entrar e fazer minha tiragem';
 const help='Na tela de acesso, informe o mesmo e-mail do cadastro para receber uma nova confirmação.';
 const button=`<p style="margin:30px 0;text-align:center"><a href="${escape(url)}" style="display:inline-block;padding:15px 26px;border-radius:32px;background:#a96843;color:#fff;text-decoration:none;font-size:16px;line-height:1.5">${cta}</a></p>`;
 const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div><div style="max-width:620px;margin:0 auto;padding:36px 22px"><div style="background:#fffdf8;border:1px solid #ddcfb8;padding:36px 24px"><p style="margin:0 0 28px;color:#b27a42;letter-spacing:.24em;font-size:12px">TAROT ORI</p>${paragraphs.map((p,i)=>`<p style="font-size:16px;line-height:1.75;${i===6?'color:#b27a42;font-family:Georgia,serif;font-style:italic;':''}">${escape(p).replaceAll('\n','<br>')}</p>${i===2?button:''}`).join('')}<p style="font-size:13px;line-height:1.6;color:#776b5d">${help}</p></div></div></body></html>`;
 const text=preheader+'\n\n'+paragraphs.map((p,i)=>p+(i===2?`\n\n${cta}: ${url}`:'')).join('\n\n')+'\n\n'+help;
 return {subject,preheader,html,text};
}

export function createUnconfirmedClosingReminderSender({rpc,apiKey,from,appUrl,fetchImpl=fetch,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 const stats=async()=>{const rows=await rpc('prepare_unconfirmed_closing_reminders',{});return Array.isArray(rows)?rows[0]:rows;};
 async function deliver(account,test=false){
  if(!apiKey||!from)throw Error('resend_not_configured');
  const mail=unconfirmedClosingReminderEmail(account,appUrl);
  const response=await fetchImpl('https://api.resend.com/emails',{method:'POST',
   headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json',...(!test?{'Idempotency-Key':`${emailType}/${account.delivery_id}`}:{})},
   body:JSON.stringify({from,to:[account.email],subject:`${test?'[TESTE] ':''}${mail.subject}`,html:mail.html,text:mail.text,tags:[{name:'campaign',value:emailType}]}),
   signal:AbortSignal.timeout(20000)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)return {status:'failed',providerId:null,errorCode:`resend_http_${response.status}`};
  return result.id?{status:'sent',providerId:result.id,errorCode:null}:{status:'unknown',providerId:null,errorCode:'resend_missing_id'};
 }
 async function test(email){
  email=String(email||'').trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)throw Error('invalid_test_email');
  const result=await deliver({name:'Marianne',email},true);
  if(result.status!=='sent')throw Error(result.errorCode);
  return {providerId:result.providerId};
 }
 async function batch(limit=10){
  if(!apiKey||!from)throw Error('resend_not_configured');
  const outcomes=[],count=Math.min(10,Math.max(1,Number(limit)||10));
  for(let i=0;i<count;i++){
   const [account]=await rpc('claim_unconfirmed_closing_reminder_batch',{p_limit:1})||[];
   if(!account)break;
   let result;
   try{
    const eligible=await rpc('unconfirmed_closing_delivery_eligible',{p_delivery_id:account.delivery_id});
    result=eligible===true?await deliver(account):{status:'skipped',providerId:null,errorCode:'account_no_longer_eligible'};
   }catch{result={status:'unknown',providerId:null,errorCode:'delivery_or_eligibility_unknown'};}
   const saved=await rpc('finish_unconfirmed_closing_reminder_delivery',{p_delivery_id:account.delivery_id,p_status:result.status,p_provider_id:result.providerId,p_error_code:result.errorCode});
   if(!saved)throw Error('unconfirmed_closing_delivery_state_not_saved');
   outcomes.push(result.status);
   if(['unknown','failed'].includes(result.status))break;
   if(i<count-1)await pause(650);
  }
  return {processed:outcomes.length,sentNow:outcomes.filter(s=>s==='sent').length,failedNow:outcomes.filter(s=>s==='failed').length,
   uncertainNow:outcomes.filter(s=>s==='unknown').length,skippedNow:outcomes.filter(s=>s==='skipped').length};
 }
 return {stats,test,batch};
}
