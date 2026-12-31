// Explicit, bounded delivery test. No database, Asaas or customer-list access.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomUUID} from 'node:crypto';
import {customerBillingEmail} from '../src/customer-billing-emails.js';
import {refundSupportEmail} from '../src/refund-notifications.js';

if(!process.argv.includes('--send'))throw Error('Use --send for the five explicitly authorized test messages.');
const env=parseEnv(await readFile(new URL('../.env.sandbox',import.meta.url),'utf8'));
if(!env.RESEND_API_KEY?.startsWith('re_')||!env.RESEND_FROM_EMAIL?.trim())throw Error('Resend test configuration is missing.');
if(env.ASAAS_ENVIRONMENT!=='sandbox')throw Error('Sandbox file required.');
if(env.BILLING_REFUND_ALERTS_ENABLED!=='false'||env.BILLING_CUSTOMER_EMAILS_ENABLED!=='false')throw Error('Keep automatic delivery disabled during the controlled test.');
const reportUrl=new URL('../../.tmp-doc-review/billing-email-validation.json',import.meta.url);
let report;
try{report=JSON.parse(await readFile(reportUrl,'utf8'));}
catch(error){if(error.code!=='ENOENT')throw error;report={runId:randomUUID(),createdAt:new Date().toISOString(),accepted:[]};}
if(!/^[0-9a-f-]{36}$/.test(report.runId)||!Array.isArray(report.accepted))throw Error('Invalid test receipt file.');
await mkdir(new URL('../../.tmp-doc-review/',import.meta.url),{recursive:true});
await writeFile(reportUrl,JSON.stringify(report,null,2));
const customer='marianne.lucia@gmail.com',support='contato@trincastudio.com.br';
const task={id:`teste-${report.runId}`,billing_environment:'sandbox',customer_email:customer,customer_name:'Marianne',
 provider_payment_id:'pay_demonstrativo',amount_cents:790,requested_at:new Date().toISOString(),last_error_code:'used_reading_support',
 reason:'TESTE DE ENTREGA. Compra e mensagem demonstrativas; nenhuma ação financeira necessária.',
 details:{amountCents:790,protocol:`teste-${report.runId}`,status:'review'}};
const kinds=['payment_confirmed','renewal_canceled','refund_received','refund_confirmed','support'];
for(const kind of kinds){
 if(report.accepted.some(item=>item.kind===kind)){console.log(JSON.stringify({kind,status:'already_accepted'}));continue;}
 const email=kind==='support'?refundSupportEmail(task):customerBillingEmail({...task,kind},'https://tarotori.com.br');
 if(email.to.length!==1||email.to[0]!==(kind==='support'?support:customer))throw Error('Unexpected test recipient.');
 email.text='TESTE DE ENTREGA: dados demonstrativos, sem alteração financeira.\n\n'+email.text;
 email.html='<div style="padding:16px;background:#eee3ce;font-family:Arial">TESTE DE ENTREGA · Dados demonstrativos · Nenhuma alteração financeira</div>'+email.html;
 let response;
 try{response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,
  'Content-Type':'application/json','Idempotency-Key':`billing-validation/${report.runId}/${kind}`},
  body:JSON.stringify({from:env.RESEND_FROM_EMAIL,...email}),signal:AbortSignal.timeout(20000)});}
 catch{console.error(JSON.stringify({kind,status:'delivery_unknown',code:'network_or_timeout',resume:'Rerun the same script; test idempotency keys are preserved.'}));process.exitCode=1;break;}
 const result=await response.json().catch(()=>null);
 if(!response.ok||!result?.id){console.error(JSON.stringify({kind,status:'not_accepted',httpStatus:response.status,code:result?.name||'invalid_provider_response'}));process.exitCode=1;break;}
 report.accepted.push({kind,to:email.to[0],providerId:result.id,acceptedAt:new Date().toISOString()});
 await writeFile(reportUrl,JSON.stringify(report,null,2));
 console.log(JSON.stringify({kind,to:email.to[0],status:'accepted',providerId:result.id}));
 await new Promise(resolve=>setTimeout(resolve,750));
}
console.log(JSON.stringify({accepted:report.accepted.length,total:kinds.length,automaticDelivery:'disabled'}));
