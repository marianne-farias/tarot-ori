// Local fictitious account + isolated Docker + real Asaas Sandbox only.
import {sandboxFixtureService,sandboxFixtureSql as sql} from './asaas-sandbox.mjs';
import {getBillingPlan} from '../src/billing-config.js';
import {validateAsaasCheckoutUrl} from '../src/asaas-environment.js';
import {sandboxAccounts,assertSandboxAccount} from './sandbox-accounts.mjs';
import {subscriptionPrioritySql,subscriptionPriorityOrderSql} from '../../shared/subscription-priority.js';
const defaultAccount=sandboxAccounts.free.id;
const quote=value=>value==null?'null':"'"+String(value).replaceAll("'","''")+"'";
const uuid=value=>{if(!/^[0-9a-f-]{36}$/i.test(value||''))throw Error('Invalid local ID');return quote(value)+'::uuid';};
const fields=new Set(['id','user_id','provider','billing_environment','plan_code','price_id','catalog_version','contract_snapshot','amount_cents','currency','status','external_reference','provider_checkout_id','checkout_url','updated_at']);
export function immediateSandboxCheckout(payload,now=new Date()){
 const result=structuredClone(payload);
 if(result.subscription)result.subscription.nextDueDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(now);
 return result;
}
export async function getSandboxSubscriptionOrder(id){
 const row=await sql(`select row_to_json(o) from billing_orders o where id=${uuid(id)} and user_id in (${Object.values(sandboxAccounts).map(a=>uuid(a.id)).join(',')}) and billing_environment='sandbox'`);
 if(!row)throw Error('Sandbox subscription order not found');return JSON.parse(row);
}
export async function matchSandboxSubscriptionEvent(body){
 const checkout=body.payment?.checkoutSession||null;
 const reference=body.payment?.externalReference||body.subscription?.externalReference||null;
 const subscription=body.payment?.subscription||body.subscription?.id||null;
 if([checkout,reference,subscription].some(value=>value!==null&&typeof value!=='string'))return null;
 const row=await sql(`select row_to_json(o) from billing_orders o where o.billing_environment='sandbox'
  and o.user_id in (${Object.values(sandboxAccounts).map(a=>uuid(a.id)).join(',')})
  and (o.provider_checkout_id=${quote(checkout)} or o.external_reference=${quote(reference)} or o.provider_subscription_id=${quote(subscription)})
  order by o.created_at desc limit 1`);
 return row?JSON.parse(row):null;
}
export async function sandboxSubscriptionService(account=defaultAccount){
 assertSandboxAccount(account);
 const service=await sandboxFixtureService();
 service.authenticate=async token=>{if(token!=='local-only-no-external-access')throw Error('Local fixture token required');return {id:account};};
 // Fixed January clock is a Sandbox fixture, never a production sales override.
 service.now=()=>new Date('2027-01-01T12:00:00Z');
 // Simulate January prices, but ask the real Sandbox to charge on its actual
 // current date. Otherwise its first invoice waits until the simulated date.
 const sandboxFetch=service.fetchImpl;
 service.fetchImpl=(url,options)=>sandboxFetch(url,url==='https://api-sandbox.asaas.com/v3/checkouts'&&options?.method==='POST'
  ?{...options,body:JSON.stringify(immediateSandboxCheckout(JSON.parse(options.body)))}:options);
 service.supabaseRequest=async(path,options={})=>{
  const [table,query='']=path.split('?');const params=new URLSearchParams(query);
  if(table==='commercial_benefit_grants'&&!options.method){
   if(params.get('user_id')!==`eq.${account}`||params.get('billing_environment')!=='eq.sandbox')throw Error('Sandbox ownership required');
   return JSON.parse(await sql(`select coalesce(json_agg(json_build_object('plan_code',plan_code)),'[]') from commercial_benefit_grants where user_id=${uuid(account)} and billing_environment='sandbox' and provider='asaas' and source='subscription' and revoked_at is null and starts_at<=commercial_now() and ends_at>commercial_now()`));
  }
  if(table==='subscriptions'&&!options.method){
   if(params.get('user_id')!==`eq.${account}`||params.get('billing_environment')!=='eq.sandbox')throw Error('Sandbox ownership required');
   const limit=Math.min(20,Math.max(1,Number(params.get('limit'))||20));
   return JSON.parse(await sql(`select coalesce(json_agg(to_jsonb(s)),'[]') from (select * from subscriptions where user_id=${uuid(account)} and billing_environment='sandbox' order by updated_at desc limit ${limit})s`));
  }
  if(table!=='billing_orders'||!['POST','PATCH'].includes(options.method))throw Error('Unsupported local billing operation');
  const body=JSON.parse(options.body);if(Object.keys(body).some(key=>!fields.has(key)))throw Error('Unsupported billing field');
  if(options.method==='POST'){
   if(body.user_id!==account||body.billing_environment!=='sandbox'||body.provider!=='asaas')throw Error('Sandbox ownership required');
   const keys=Object.keys(body),payload=quote(JSON.stringify(body));
   await sql(`insert into billing_orders(${keys.join(',')}) select ${keys.join(',')} from jsonb_populate_record(null::billing_orders,${payload}::jsonb)`);
  }else{
   if(params.get('billing_environment')!=='eq.sandbox')throw Error('Sandbox required');
   const id=params.get('id')?.replace(/^eq\./,'');
   const keys=Object.keys(body);
   await sql(`update billing_orders o set (${keys.join(',')})=(select ${keys.join(',')} from jsonb_populate_record(null::billing_orders,${quote(JSON.stringify(body))}::jsonb)) where o.id=${uuid(id)} and o.user_id=${uuid(account)} and o.billing_environment='sandbox'`);
  }
  return null;
 };
 return service;
}
export async function createSandboxSubscription(input,account=defaultAccount){
 assertSandboxAccount(account);
 if(input.accessToken!=='local-only-no-external-access')throw Object.assign(Error('Local fixture token required'),{code:'unauthenticated'});
 const service=await sandboxSubscriptionService(account),plan=getBillingPlan(input.planCode,{now:service.now()});
 if(input.priceId!==plan.priceId)throw Object.assign(Error('Price changed'),{code:'price_changed'});
 const existing=JSON.parse(await sql(`select coalesce(json_agg(row_to_json(o)),'[]') from (select * from billing_orders where user_id=${uuid(account)} and billing_environment='sandbox' and plan_code=${quote(plan.code)} and status='pending' and checkout_url is not null and created_at>now()-interval '55 minutes' order by created_at desc limit 1)o`));
 if(existing[0])return {orderId:existing[0].id,planCode:plan.code,checkoutUrl:validateAsaasCheckoutUrl(existing[0].checkout_url,'sandbox')};
 return service.createCheckout(input);
}
export async function sandboxSubscriptionStatus(account=defaultAccount){
 assertSandboxAccount(account);
 // Reads only the test ledger. No API reconciliation to masquerade as webhook delivery.
 return JSON.parse(await sql(`select json_build_object('entitlement',case when public.commercial_paid_through(${uuid(account)},'sandbox') is null then null else json_build_object('source','asaas','billing_environment','sandbox','status','active','paid_through_at',public.commercial_paid_through(${uuid(account)},'sandbox')) end,'subscription',(select jsonb_build_object('plan_code',s.plan_code,'status',s.status,'current_period_end',s.current_period_end,'current_period_start',s.current_period_start,'cancel_at_period_end',s.cancel_at_period_end,'billing_environment','sandbox') from subscriptions s ${subscriptionPrioritySql} where s.user_id=${uuid(account)} and s.billing_environment='sandbox' order by ${subscriptionPriorityOrderSql} limit 1))`));
}
