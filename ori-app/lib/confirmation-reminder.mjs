const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const type = 'confirmation-reminder-20261229';

export function confirmationReminderEmail(account = {}, appUrl = 'https://tarotori.com.br') {
  const name = String(account.name || '').trim();
  const greeting = name ? `Oi, ${name},` : 'Oi,';
  const url = `${appUrl.replace(/\/$/, '')}/login`;
  const subject = 'Falta só um passo para entrar no Tarot Ori';
  const preheader = 'Confirme seu e-mail e comece sua jornada.';
  const paragraphs = [greeting,
    'Você se cadastrou no Tarot Ori, mas o seu e-mail ainda não foi confirmado. Por isso, o seu acesso ao app ainda não foi liberado.',
    'É só um clique:',
    'Depois disso, você já pode tirar sua carta do dia, escrever suas intenções para 2027 e, em 30 e 31/12, fazer a tiragem de encerramento do ano.',
    'Um abraço,\nEquipe Tarot Ori',
    'A sabedoria que te habita.',
    'P.S.: No dia 01/01, abrimos as assinaturas com uma condição de lançamento para quem já está com a gente.'
  ];
  const explanation = 'Na tela de acesso, informe o mesmo e-mail do cadastro para receber uma nova confirmação.';
  const button = `<p style="margin:30px 0;text-align:center"><a href="${escape(url)}" style="display:inline-block;padding:15px 26px;border-radius:32px;background:#a96843;color:#fff;text-decoration:none">Confirmar meu e-mail</a></p><p style="font-size:14px;line-height:1.6;color:#776b5d">${explanation}</p>`;
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div><div style="max-width:620px;margin:0 auto;padding:36px 22px"><div style="background:#fffdf8;border:1px solid #ddcfb8;padding:42px 34px"><p style="margin:0 0 28px;color:#b27a42;letter-spacing:.24em;font-size:12px">TAROT ORI</p><h1 style="margin:0 0 24px;font-family:Georgia,serif;font-size:32px;font-weight:400;line-height:1.2">Falta só um passo.</h1>${paragraphs.map((p,i)=>`<p style="font-size:16px;line-height:1.75;${i===5?'color:#b27a42;font-family:Georgia,serif;font-style:italic;':''}">${escape(p).replaceAll('\n','<br>')}</p>${i===2?button:''}`).join('')}</div></div></body></html>`;
  const text = `${preheader}\n\n${paragraphs.slice(0,3).join('\n\n')}\n\nConfirmar meu e-mail: ${url}\n${explanation}\n\n${paragraphs.slice(3).join('\n\n')}`;
  return {subject, preheader, html, text};
}

export function createConfirmationReminderSender({rpc, getUser, apiKey, from, appUrl, fetchImpl = fetch, pause = ms => new Promise(resolve => setTimeout(resolve,ms))}) {
  const stats = async () => {
    const result = await rpc('prepare_confirmation_reminders', {});
    return Array.isArray(result) ? result[0] : result;
  };
  async function deliver(account, test = false) {
    if (!apiKey || !from) throw Error('resend_not_configured');
    const email = confirmationReminderEmail(account, appUrl);
    const response = await fetchImpl('https://api.resend.com/emails', {
      method:'POST',
      headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json',...(!test?{'Idempotency-Key':`${type}/${account.delivery_id}`}:{})},
      body:JSON.stringify({from,to:[account.email],subject:`${test?'[TESTE] ':''}${email.subject}`,html:email.html,text:email.text,tags:[{name:'campaign',value:type}]}),
      signal:AbortSignal.timeout(20000)
    });
    const result = await response.json().catch(()=>({}));
    if (!response.ok) return {status:'failed',providerId:null,errorCode:`resend_http_${response.status}`};
    return result.id ? {status:'sent',providerId:result.id,errorCode:null} : {status:'unknown',providerId:null,errorCode:'resend_missing_id'};
  }
  async function test(email) {
    email = String(email||'').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254) throw Error('invalid_test_email');
    const result = await deliver({name:'Marianne',email},true);
    if(result.status!=='sent')throw Error(result.errorCode);
    return {providerId:result.providerId};
  }
  async function batch(limit = 10) {
    if (!apiKey || !from) throw Error('resend_not_configured');
    const outcomes = [];
    for(let i=0;i<Math.min(10,Math.max(1,limit));i++) {
      const [account] = await rpc('claim_confirmation_reminder_batch',{p_limit:1}) || [];
      if (!account) break;
      let result;
      try {
        const user = await getUser(account.user_id);
        const eligible = user?.email && user.email.toLowerCase()===account.email.toLowerCase() && !user.email_confirmed_at && !user.deleted_at && (!user.banned_until||Date.parse(user.banned_until)<=Date.now());
        result = eligible ? await deliver(account) : {status:'skipped',providerId:null,errorCode:'account_no_longer_eligible'};
      } catch {
        result = {status:'unknown',providerId:null,errorCode:'delivery_or_eligibility_unknown'};
      }
      const recorded = await rpc('finish_confirmation_reminder_delivery',{p_delivery_id:account.delivery_id,p_status:result.status,p_provider_id:result.providerId,p_error_code:result.errorCode});
      if(!recorded)throw Error('confirmation_delivery_state_not_saved');
      outcomes.push(result.status);
      if(['unknown','failed'].includes(result.status))break;
      if(i<limit-1)await pause(650);
    }
    return {processed:outcomes.length,sentNow:outcomes.filter(s=>s==='sent').length,failedNow:outcomes.filter(s=>s==='failed').length,uncertainNow:outcomes.filter(s=>s==='unknown').length,skippedNow:outcomes.filter(s=>s==='skipped').length};
  }
  return {stats,test,batch};
}
