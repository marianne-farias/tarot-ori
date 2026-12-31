// Explicit opt-in Sandbox validation. Uses only a network-isolated fixture DB.
// Never reads Supabase or production Asaas credentials.
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {AsaasBillingService} from '../src/asaas-billing.js';
import {getUnitProduct} from '../src/unit-purchases.js';
import {resolveAsaasEnvironment} from '../src/asaas-environment.js';
import {fixtureDatabase} from './local-fixture-database.mjs';
const container='ori-subscription-test',account='10000000-0000-4000-8000-000000000099';
const literal=value=>value==null?'null':"'"+String(value).replaceAll("'","''")+"'";
async function command(args,input){return new Promise((resolve,reject)=>{
 const child=spawn('docker',args);let out='',error='';child.stdout.on('data',v=>out+=v);child.stderr.on('data',v=>error+=v);
 child.on('error',reject);child.on('close',code=>code?reject(Error(error)):resolve(out.trim()));child.stdin.end(input);
});}
async function sql(query){return command(['exec','-i',container,'psql','-XqtA','-v','ON_ERROR_STOP=1','-U','postgres','-d',await fixtureDatabase()],query);}
export {sql as sandboxFixtureSql};
export async function getSandboxFixtureOrder(orderId){
 if(!/^[0-9a-f-]{36}$/i.test(orderId||''))throw Error('Invalid local order');
 const text=await sql(`select row_to_json(o) from public.unit_purchase_orders o where o.id=${literal(orderId)} and o.user_id=${literal(account)} and o.billing_environment='sandbox';`);
 if(!text)throw Error('Sandbox fixture order not found');return JSON.parse(text);
}
export async function sandboxFixtureService(){
 const env=parseEnv(await readFile(new URL('../.env.sandbox',import.meta.url),'utf8'));
 if(resolveAsaasEnvironment({environment:env.ASAAS_ENVIRONMENT,apiUrl:env.ASAAS_API_URL})!=='sandbox'||!env.ASAAS_API_KEY?.trim())throw Error('Sandbox key required');
 if(await command(['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container])!=='none postgres:16-alpine')throw Error('Isolated fixture database required');
 const service=new AsaasBillingService({asaasEnvironment:'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',asaasApiKey:env.ASAAS_API_KEY,
  publicAppUrl:'http://127.0.0.1:4185/trinca',fetchImpl:async(url,options)=>{
   const parsed=new URL(url);if(parsed.origin!=='https://api-sandbox.asaas.com'||!parsed.pathname.startsWith('/v3/'))throw Error('Sandbox-only transport');
   const response=await fetch(url,options);
   if(!response.ok&&response.status!==404){const result=await response.clone().json().catch(()=>null);throw Object.assign(Error('Sandbox request rejected'),{code:'sandbox_request_rejected',details:result?.errors?.map(item=>({code:item.code,description:item.description}))});}
   return response;
  }});
 service.authenticate=async token=>{if(token!=='local-only-no-external-access')throw Error('Local fixture token required');return {id:account};};
 service.supabaseRpc=async(name,args)=>{
  const signatures={begin_unit_purchase:['p_user_id:uuid','p_environment:text','p_product_code:text','p_price_id:text','p_amount_cents:integer','p_catalog_version:text','p_request_key:uuid','p_order_id:uuid'],
   finish_unit_checkout:['p_order_id:uuid','p_environment:text','p_checkout_id:text','p_checkout_url:text','p_status:text'],
   record_asaas_event:['p_environment:text','p_event_id:text','p_event_type:text','p_payload:jsonb'],
   apply_verified_unit_event:['p_environment:text','p_event_id:text','p_fact:jsonb'],
   apply_verified_subscription_event:['p_environment:text','p_event_id:text','p_fact:jsonb'],
   mark_verified_subscription_canceled:['p_environment:text','p_user_id:uuid','p_subscription_id:text'],
   pending_subscription_replacements:['p_environment:text'],
   list_billing_refunds:['p_user_id:uuid','p_environment:text'],
   request_billing_refund:['p_user_id:uuid','p_environment:text','p_payment_id:text','p_reason:text'],
   claim_billing_refund:['p_environment:text'],
   update_billing_refund:['p_environment:text','p_id:uuid','p_lease:uuid','p_status:text','p_dispatched:boolean','p_renewal_stopped:boolean','p_error:text','p_release:boolean'],
   claim_refund_notification:['p_environment:text'],
   finish_refund_notification:['p_environment:text','p_id:uuid','p_lease:uuid','p_provider_id:text','p_error:text'],
   claim_customer_billing_email:['p_environment:text'],
   finish_customer_billing_email:['p_environment:text','p_id:uuid','p_lease:uuid','p_provider_id:text','p_error:text']};
  if(!signatures[name]||args.p_environment!=='sandbox')throw Error('Unsupported Sandbox fixture operation');
  const params=signatures[name].map(value=>{const [key,type]=value.split(':');return literal(type==='jsonb'?JSON.stringify(args[key]):args[key])+`::${type}`;});
  const result=await sql(`select to_jsonb(public.${name}(${params.join(',')}))::text;`);return result?JSON.parse(result):null;
 };
 service.supabaseRequest=async()=>{throw Error('Supabase is disabled in this Sandbox test');};
 return service;
}
export async function reconcileSandboxFixture(orderId){
 if(!/^[0-9a-f-]{36}$/i.test(orderId||''))throw Error('Invalid local order');
 const service=await sandboxFixtureService();
 const order=await getSandboxFixtureOrder(orderId);
 const list=await service.providerGet(`payments?checkoutSession=${encodeURIComponent(order.provider_checkout_id)}&limit=10`);
 if(list.hasMore||!Array.isArray(list.data)||list.data.length>1)throw Error('Payment review required');
 if(list.data.length){
  const payment=list.data[0];
  if(payment.checkoutSession!==order.provider_checkout_id)throw Error('Sandbox checkout mismatch');
  // A reconciliation probe, not a claim that a public webhook was delivered.
  await service.processWebhook({id:`sandbox_reconcile_${orderId}_${randomUUID()}`,event:'PAYMENT_CONFIRMED',payment:{id:payment.id}});
 }
 const result=JSON.parse(await sql(`select json_build_object('status',o.status,'productCode',o.product_code,'orderId',o.id,
  'sandboxGrants',(select count(*) from public.commercial_benefit_grants g where g.user_id=o.user_id and g.product_code=o.product_code
   and g.billing_environment='sandbox' and g.source='one_time_purchase' and g.revoked_at is null))
  from public.unit_purchase_orders o where o.id=${literal(orderId)} and o.user_id=${literal(account)} and o.billing_environment='sandbox';`));
 return {...result,environment:'sandbox'};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  if(process.argv[2]==='status')console.log(JSON.stringify(await reconcileSandboxFixture(process.argv[3])));
  else{
   const service=await sandboxFixtureService(),product=getUnitProduct('spread:ori-mirror');
   const result=await service.createUnitCheckout({accessToken:'local-only-no-external-access',productCode:product.code,priceId:product.priceId,requestKey:randomUUID()});
   console.log(JSON.stringify({environment:'sandbox',...result}));
  }
 }catch(error){console.error(JSON.stringify({code:error.code||'sandbox_test_failed',message:error.message,details:error.details}));process.exitCode=1;}
}
