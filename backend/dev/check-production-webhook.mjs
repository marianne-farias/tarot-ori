// Read-only production readiness check. Never creates charges or edits webhooks.
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
const env=parseEnv(await readFile(new URL('../.env.production.local',import.meta.url),'utf8'));
if(env.ASAAS_ENVIRONMENT!=='production'||env.ASAAS_API_URL!=='https://api.asaas.com/v3'
 ||env.BILLING_SALES_ENABLED!=='false'||env.BILLING_UNIT_SALES_ENABLED!=='false')throw Error('Production preparation must keep both sales flags disabled.');
if(!env.ASAAS_API_KEY||!env.ASAAS_WEBHOOK_AUTH_TOKEN)throw Error('Production credentials not configured.');
const expectedUrl='https://tarot-ori-billing-production.up.railway.app/webhooks/asaas';
const expectedEvents=['PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_UPDATED','PAYMENT_OVERDUE','PAYMENT_CREDIT_CARD_CAPTURE_REFUSED','PAYMENT_DELETED','PAYMENT_REFUNDED','PAYMENT_PARTIALLY_REFUNDED','PAYMENT_REFUND_IN_PROGRESS','PAYMENT_CHARGEBACK_REQUESTED','PAYMENT_CHARGEBACK_DISPUTE','PAYMENT_AWAITING_CHARGEBACK_REVERSAL','SUBSCRIPTION_CREATED','SUBSCRIPTION_UPDATED','SUBSCRIPTION_INACTIVATED','SUBSCRIPTION_DELETED'];
let response;
try{response=await fetch('https://api.asaas.com/v3/webhooks?limit=100',{headers:{access_token:env.ASAAS_API_KEY,accept:'application/json','user-agent':'Tarot-Ori/1.0'},signal:AbortSignal.timeout(20000)});}
catch{console.error(JSON.stringify({ok:false,code:'production_readonly_network_failed'}));process.exit(1);}
if(!response.ok){console.error(JSON.stringify({ok:false,httpStatus:response.status,code:'production_readonly_verification_failed'}));process.exit(1);}
const payload=await response.json();
if(!Array.isArray(payload.data)||payload.hasMore){console.error(JSON.stringify({ok:false,code:'webhook_list_requires_review'}));process.exit(1);}
const matching=payload.data.filter(item=>item.url===expectedUrl);
if(matching.length!==1){console.error(JSON.stringify({ok:false,matchingWebhooks:matching.length,code:'production_webhook_not_unique'}));process.exit(1);}
const hook=matching[0];
const tokenExposed=typeof hook.authToken==='string'&&hook.authToken.length>0&&!/^\*+$/.test(hook.authToken);
const configurationValid=hook.enabled===false&&hook.sendType==='SEQUENTIALLY'&&Number(hook.apiVersion)===3&&expectedEvents.every(event=>hook.events?.includes(event));
const result={ok:configurationValid&&(!tokenExposed||hook.authToken===env.ASAAS_WEBHOOK_AUTH_TOKEN),
 readyToActivate:false,pendingChecks:tokenExposed?['deploy_reviewed_code_and_migrations']:['verify_webhook_token_after_deployment','deploy_reviewed_code_and_migrations'],
 environment:'production',webhookId:hook.id,urlMatches:true,disabled:hook.enabled===false,
 tokenMatches:tokenExposed?hook.authToken===env.ASAAS_WEBHOOK_AUTH_TOKEN:null,tokenReturned:tokenExposed,
 tokenIncludesVariableName:tokenExposed&&hook.authToken==='ASAAS_WEBHOOK_AUTH_TOKEN='+env.ASAAS_WEBHOOK_AUTH_TOKEN,
 sequential:hook.sendType==='SEQUENTIALLY',apiVersion:Number(hook.apiVersion),
 missingEvents:expectedEvents.filter(event=>!hook.events?.includes(event)),salesEnabled:false,readOnly:true};
console.log(JSON.stringify(result));if(!result.ok)process.exitCode=1;
