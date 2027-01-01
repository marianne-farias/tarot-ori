import {getBillingSalesState} from './billing-sales.js';
import {escapeHTML as esc} from '../../shared/html.js';

export const launchAnnouncementId='subscriptions-launch-20270101';
export const launchAnnouncementStartsAt='2027-01-01T15:30:00.000Z';
export const launchAnnouncementEndsAt='2027-01-02T03:00:00.000Z';

export function launchAnnouncementEmail({name=''}={},appUrl='https://tarotori.com.br'){
  const url=new URL('/login?next=%2Fprofile',appUrl).href;
  const subject='Abriram as assinaturas do Tarot Ori';
  const preheader='Feliz 2027! Conheça a condição especial de lançamento do Tarot Ori.';
  const paragraphs=[
    String(name).trim()?`Oi, ${String(name).trim()}, feliz 2027!`:'Oi, feliz 2027!',
    'E, como prometemos, hoje abrimos as assinaturas do Tarot Ori.',
    'Com a assinatura, você segue com a carta do dia, o seu diário, o histórico de tiragens e as leituras da sua Jornada ao longo de todo o ano.',
    'E quem chegou primeiro tem uma condição especial de lançamento:',
    'De R$ 27,90 por R$ 20,27/mês durante todo o ano de 2027.',
    '27% de desconto, uma economia de R$ 91,56 no ano.',
    'E no plano anual o preço é ainda menor: você leva 12 meses de acesso pelo preço de 10, por apenas R$ 202,70/ano.',
    'Essa condição é por tempo limitado.',
    'Que 2027 seja um ano de muitos caminhos abertos.',
    'Um abraço,\nEquipe Tarot Ori',
    'A sabedoria que te habita.',
    'P.S.: Se preferir não assinar agora, o acesso gratuito continua com a carta do dia e uma leitura da Jornada por mês.'
  ];
  const cta='Assinar o Tarot Ori';
  return {subject,preheader,url,
    text:preheader+'\n\n'+paragraphs.map((p,i)=>p+(i===6?`\n\n${cta}: ${url}`:'')).join('\n\n'),
    html:`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><body style="margin:0;background:#f5f0e6;color:#5b5146;font-family:Arial,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div><div style="max-width:620px;margin:0 auto;padding:36px 22px"><div style="background:#fffdf8;border:1px solid #ddcfb8;padding:36px 24px"><p style="margin:0 0 28px;color:#b27a42;letter-spacing:.24em;font-size:12px">TAROT ORI</p>${paragraphs.map((p,i)=>`<p style="font-size:16px;line-height:1.75;${i===10?'color:#b27a42;font-family:Georgia,serif;font-style:italic;':''}">${i===4?'<strong>':''}${esc(p).replaceAll('\n','<br>')}${i===4?'</strong>':''}</p>${i===6?`<p style="margin:30px 0;text-align:center"><a href="${esc(url)}" style="display:inline-block;padding:15px 26px;border-radius:32px;background:#a96843;color:#fff;text-decoration:none;font-size:16px;line-height:1.5">${cta}</a></p>`:''}`).join('')}</div></div></body></html>`};
}

export function launchAnnouncementOpen({env=process.env,now=new Date()}={}){
  return env.LAUNCH_ANNOUNCEMENT_ENABLED==='true' && env.ASAAS_ENVIRONMENT==='production'
    && env.PUBLIC_SITE_MODE==='app' && getBillingSalesState({env,now}).salesOpen
    && now>=new Date(launchAnnouncementStartsAt) && now<new Date(launchAnnouncementEndsAt);
}

export function createLaunchAnnouncementRunner({service,env=process.env,now=()=>new Date(),fetchImpl=fetch,
  pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
  let busy=false;
  return async function run(){
    if(busy||!launchAnnouncementOpen({env,now:now()}))return {processed:0};
    if(!env.RESEND_API_KEY||!env.RESEND_FROM_EMAIL)throw Error('launch_resend_not_configured');
    busy=true;let processed=0;
    try{
      // Also verify the web deployment, not only a billing environment variable.
      const web=await fetchImpl(new URL('/login',service.publicAppUrl),{signal:AbortSignal.timeout(15000)});
      if(!web.ok||!/__TAROT_ORI_SITE_MODE__="app"/.test(await web.text()))return {processed:0,waitingForApp:true};
      const ready=await service.supabaseRpc('prepare_launch_announcement',{});
      if(!ready)return {processed:0};
      for(let i=0;i<10;i++){
        if(!launchAnnouncementOpen({env,now:now()}))break;
        const task=await service.supabaseRpc('claim_launch_announcement',{});
        if(!task)break;
        let status='unknown',providerId=null,errorCode=null;
        try{
          const eligible=await service.supabaseRpc('launch_announcement_delivery_eligible',{p_id:task.id});
          if(!eligible){status='skipped';errorCode='recipient_no_longer_eligible';}
          else{
            const mail=launchAnnouncementEmail({name:task.recipient_name},service.publicAppUrl);
            const response=await fetchImpl('https://api.resend.com/emails',{method:'POST',headers:{
              Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json',
              'Idempotency-Key':`${launchAnnouncementId}/${task.id}`},
              body:JSON.stringify({from:env.RESEND_FROM_EMAIL,to:[task.recipient_email],reply_to:'contato@trincastudio.com.br',
                subject:mail.subject,html:mail.html,text:mail.text,tags:[{name:'campaign',value:launchAnnouncementId}]}),
              signal:AbortSignal.timeout(20000)});
            const payload=await response.json().catch(()=>null);
            if(response.ok&&typeof payload?.id==='string'){status='sent';providerId=payload.id;}
            else{status=response.status>=500||response.ok?'unknown':'failed';errorCode=`resend_http_${response.status}`;}
          }
        }catch{errorCode='delivery_outcome_unknown';}
        const saved=await service.supabaseRpc('finish_launch_announcement',{p_id:task.id,p_status:status,p_provider_id:providerId,p_error:errorCode});
        if(!saved)throw Error('launch_delivery_state_not_saved');
        processed++;
        if(status==='failed'||status==='unknown')break;
        if(i<9)await pause(650);
      }
      return {processed};
    }finally{busy=false;}
  };
}
