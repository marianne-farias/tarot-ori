// Real app source + isolated fixture database, bound to loopback only.
// Fictitious auth and isolated Docker only. Explicit Sandbox orders use the
// Sandbox adapter; the local reading worker loads only the OpenAI configuration.
import http from 'node:http';import {readFile} from 'node:fs/promises';import {spawn} from 'node:child_process';import {resolve,extname} from 'node:path';import {fileURLToPath} from 'node:url';
import {getPublicBillingCatalog} from '../src/billing-config.js';
import {AsaasBillingService} from '../src/asaas-billing.js';
import {randomUUID} from 'node:crypto';
import {campaignClosingReminderEmail} from '../../ori-app/lib/campaign-closing-reminder.mjs';
import {fixtureDatabase} from './local-fixture-database.mjs';
import {prepareLocalReading} from './local-reading-worker.mjs';
import {createSandboxSubscription,sandboxSubscriptionService,sandboxSubscriptionStatus} from './sandbox-subscriptions.mjs';
import {sandboxAccounts} from './sandbox-accounts.mjs';
import {customerBillingEmail} from '../src/customer-billing-emails.js';
import {refundSupportEmail} from '../src/refund-notifications.js';
const root=resolve(fileURLToPath(new URL('../../',import.meta.url))),port=4185,origin=`http://127.0.0.1:${port}`,container='ori-subscription-test';
const user='10000000-0000-4000-8000-000000000001';
const freeUser='10000000-0000-4000-8000-000000000099';
const literal=value=>value===null?'null':"'"+String(value).replaceAll("'","''")+"'";
const identifier=value=>{if(!/^[a-z_]+$/.test(value))throw Error('invalid identifier');return '"'+value+'"';};
async function sql(query){const database=await fixtureDatabase();return new Promise((resolve,reject)=>{const p=spawn('docker',['exec','-i',container,'psql','-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-U','postgres','-d',database]);let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',reject);p.on('close',code=>code?reject(Error(err)):resolve(out.trim()));p.stdin.end(query);});}
const inspection=await new Promise(resolve=>{const p=spawn('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container]);let out='';p.stdout.on('data',x=>out+=x);p.on('close',()=>resolve(out.trim()));});
if(inspection!=='none postgres:16-alpine')throw Error('Expected isolated test container with no network');
await sql(await readFile(resolve(root,'supabase/migrations/202612130002_personal_state_sync.sql'),'utf8'));
if((await sql("select to_regclass('public.unit_purchase_orders') is null;"))==='t')await sql(await readFile(resolve(root,'supabase/migrations/202612300007_unit_purchases.sql'),'utf8'));
await sql(await readFile(resolve(root,'supabase/migrations/202612310003_subscription_replacements.sql'),'utf8'));
await sql(await readFile(resolve(root,'supabase/migrations/202612310004_refund_requests.sql'),'utf8'));
await sql(await readFile(resolve(root,'supabase/migrations/202612310005_customer_billing_emails.sql'),'utf8'));
await sql(await readFile(resolve(root,'supabase/migrations/202612310006_current_subscription_priority.sql'),'utf8'));
await sql("update profiles set display_name='Conta local de teste' where user_id='"+user+"'; update first_listening set status='skipped' where user_id='"+user+"'; update subscriptions set cancel_at_period_end=false,canceled_at=null,status='ACTIVE' where provider_subscription_id='sub_one'; create or replace function public.commercial_now() returns timestamptz language sql stable as $$select '2027-01-20 12:00-03'::timestamptz$$;");
const tables=new Set(['profiles','first_listening','diary_entries','consents','campaign_participants','reading_sessions','journey_reports','entitlements','subscriptions','campaigns']);
await sql(`insert into auth.users(id,email,email_confirmed_at) values (${literal(freeUser)},'free@example.test',now()) on conflict(id) do nothing;
 insert into public.app_users(id,email) values (${literal(freeUser)},'free@example.test') on conflict(id) do nothing;
 insert into public.profiles(user_id,display_name) values (${literal(freeUser)},'Conta gratuita local') on conflict(user_id) do nothing;
 insert into public.first_listening(user_id,status) values (${literal(freeUser)},'skipped') on conflict(user_id) do nothing;`);
const rpcs=new Set(['get_commercial_billing_status','get_account_commercial_benefits','request_journey_report','retry_commercial_journey','sync_personal_state','create_reading_session','get_reading_session','reveal_reading_position','set_reading_saved']);
for(const account of [sandboxAccounts.semiannual,sandboxAccounts.annual])await sql(`
 insert into auth.users(id,email,email_confirmed_at) values (${literal(account.id)},${literal(account.email)},now()) on conflict(id) do nothing;
 insert into app_users(id,email) values (${literal(account.id)},${literal(account.email)}) on conflict(id) do nothing;
 insert into profiles(user_id,display_name) values (${literal(account.id)},${literal(account.name)}) on conflict(user_id) do nothing;
 insert into first_listening(user_id,status) values (${literal(account.id)},'skipped') on conflict(user_id) do nothing;`);
const sandboxChecks=new Map();
let localRefundsRunning=false;
async function resumeLocalRefunds(){
 if(localRefundsRunning)return;localRefundsRunning=true;
 try{const pending=await sql("select exists(select 1 from billing_refund_requests where billing_environment='sandbox' and ((status in ('requested','submitted') and next_attempt_at<=now()) or (status='review' and notification_sent_at is null and notification_next_attempt_at<=now())))");
  if(pending==='t'){const service=await sandboxSubscriptionService();await service.processRefundQueue();}
 }catch(error){console.error('[local-refund]',error.code||'retry_pending');}
 finally{localRefundsRunning=false;}
}
const localRefundTimer=setInterval(()=>void resumeLocalRefunds(),60000);localRefundTimer.unref();
void resumeLocalRefunds();
async function localUnitRpc(name,args){
 const signatures={begin_unit_purchase:['p_user_id:uuid','p_environment:text','p_product_code:text','p_price_id:text','p_amount_cents:integer','p_catalog_version:text','p_request_key:uuid','p_order_id:uuid'],
  finish_unit_checkout:['p_order_id:uuid','p_environment:text','p_checkout_id:text','p_checkout_url:text','p_status:text'],
  record_asaas_event:['p_environment:text','p_event_id:text','p_event_type:text','p_payload:jsonb'],
  apply_verified_unit_event:['p_environment:text','p_event_id:text','p_fact:jsonb']};
 if(!signatures[name])throw Error('Unsupported local unit RPC');
 const params=signatures[name].map(value=>{const [key,type]=value.split(':');return literal(type==='jsonb'?JSON.stringify(args[key]):args[key])+`::${type}`;});
 const result=await sql(`select to_jsonb(public.${name}(${params.join(',')}))::text;`);
 return result?JSON.parse(result):null;
}
function localUnitService(account){
 const service=new AsaasBillingService({asaasEnvironment:'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',asaasApiKey:'local-fiction-only',publicAppUrl:origin,
  now:()=>new Date('2027-01-20T15:00Z'),fetchImpl:async(url,options)=>{
   if(url!=='https://api-sandbox.asaas.com/v3/checkouts'||options.method!=='POST')throw Error('No external calls in local fixture');
   const id=randomUUID();return {ok:true,json:async()=>({id,link:`https://sandbox.asaas.com/local-fixture-${id}`})};
  }});
 service.authenticate=async token=>{if(token!=='local-only-no-external-access')throw Object.assign(Error('unauthenticated'),{code:'unauthenticated'});return {id:account};};
 service.supabaseRpc=localUnitRpc;
 return service;
}
const server=http.createServer(async(req,res)=>{
 const send=(code,body,type='application/json; charset=utf-8')=>{res.writeHead(code,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','content-security-policy':"connect-src 'self'; frame-src 'none'"});res.end(typeof body==='string'?body:JSON.stringify(body));};
 try{
  if(req.headers.host!==`127.0.0.1:${port}`)return send(403,{error:'loopback_only'});
  const url=new URL(req.url,origin);
  if(req.method==='GET'&&url.pathname.startsWith('/trinca/billing/')&&url.searchParams.has('purchase')&&!url.searchParams.has('ori-mode')){
   url.searchParams.set('ori-mode','original');res.writeHead(303,{location:url.pathname+url.search,'cache-control':'no-store'});return res.end();
  }
  if(req.method==='GET'&&url.pathname==='/__local/closing-email')return send(200,campaignClosingReminderEmail({name:'Marianne'}).html,'text/html; charset=utf-8');
  if(req.method==='GET'&&url.pathname==='/__local/billing-email'){
   const kind=url.searchParams.get('type')||'payment_confirmed';
   if(!['payment_confirmed','renewal_canceled','refund_received','refund_confirmed','support'].includes(kind))return send(404,{});
   const task={id:'protocolo-demonstrativo',billing_environment:'sandbox',kind,customer_email:'cliente@example.test',customer_name:'Pessoa de teste',
    provider_payment_id:'pay_demonstracao',amount_cents:790,requested_at:new Date().toISOString(),reason:'Gostaria de atendimento sobre minha leitura.',
    last_error_code:'used_reading_support',details:{amountCents:790,protocol:'protocolo-demonstrativo',status:'review'}};
   const email=kind==='support'?refundSupportEmail(task):customerBillingEmail(task,origin);
   return send(200,`<!doctype html><meta charset="utf-8"><p style="padding:16px;font:16px Arial">PRÉVIA LOCAL · Nenhum envio · Destino: ${kind==='support'?'contato@trincastudio.com.br':'cliente@example.test'}</p>`+email.html,'text/html; charset=utf-8');
  }
  // Free is the default fixture; subscription preview must be selected explicitly.
  const cookieAccount=/(?:^|;\s*)ori_local_account=([a-z]+)/.exec(req.headers.cookie||'')?.[1]||'free';
  const freeAccount=cookieAccount!=='subscriber';
  const fixture=Object.hasOwn(sandboxAccounts,cookieAccount)?sandboxAccounts[cookieAccount]:sandboxAccounts.free;
  const accountUser=freeAccount?fixture.id:user;
  const requestedAccount=url.pathname.startsWith('/__local/account/')?url.pathname.split('/').pop():null;
  if(req.method==='GET'&&(Object.hasOwn(sandboxAccounts,requestedAccount)||requestedAccount==='subscriber')){
   const profile=url.searchParams.get('view')==='profile'||!['free','subscriber'].includes(requestedAccount);
   res.writeHead(303,{'location':profile?'/trinca/profile?ori-mode=original':'/trinca/read?ori-mode=original','cache-control':'no-store','set-cookie':`ori_local_account=${requestedAccount}; Path=/; HttpOnly; SameSite=Strict`});return res.end();
  }
  if(url.pathname==='/v1/billing/refunds'&&['GET','POST'].includes(req.method)){
   if(!freeAccount||req.headers.authorization!=='Bearer local-only-no-external-access'||req.method==='POST'&&req.headers.origin!==origin)return send(403,{});
   const service=await sandboxSubscriptionService(accountUser);
   if(req.method==='GET')return send(200,{payments:await service.listRefunds({accessToken:'local-only-no-external-access'})});
   let raw='';for await(const part of req){raw+=part;if(raw.length>10000)return send(413,{});}
   const input=JSON.parse(raw);
   const request=await service.requestRefund({accessToken:'local-only-no-external-access',paymentId:input.paymentId,reason:input.reason});
   if(request.status==='review')console.warn('[local-refund-review]',request.id);
   send(202,{request});
   void service.processRefundQueue().catch(error=>console.error('[local-refund]',error.code||'retry_pending'));
   return;
  }
  if(req.method==='POST'&&url.pathname==='/v1/billing/checkout'){
   if(!freeAccount||req.headers.origin!==origin)return send(403,{});
   let raw='';for await(const part of req){raw+=part;if(raw.length>10000)return send(413,{});}
   const input=JSON.parse(raw);
   try{return send(201,await createSandboxSubscription({accessToken:req.headers.authorization?.replace(/^Bearer /,''),planCode:input.planCode,priceId:input.priceId},accountUser));}
   catch(error){return send(409,{code:error.code||'sandbox_checkout_unavailable',error:'Não foi possível preparar o checkout de teste.'});}
  }
  if(req.method==='GET'&&url.pathname.startsWith('/v1/billing/orders/')){
   if(req.headers.authorization!=='Bearer local-only-no-external-access')return send(403,{});
   const id=url.pathname.split('/').pop();if(!/^[0-9a-f-]{36}$/i.test(id))return send(404,{});
   const data=await sql(`select json_build_object('orderId',id,'status',status,'planCode',plan_code) from billing_orders where id=${literal(id)} and user_id=${literal(accountUser)} and billing_environment='sandbox'`);
   return data?send(200,JSON.parse(data)):send(404,{});
  }
  if(req.method==='POST'&&url.pathname==='/v1/billing/unit-checkout'){
   if(req.headers.origin!==origin)return send(403,{});
   let raw='';for await(const part of req){raw+=part;if(raw.length>10000)return send(413,{});}
   const input=JSON.parse(raw);
   try{
    const result=await localUnitService(accountUser).createUnitCheckout({...input,accessToken:req.headers.authorization?.replace(/^Bearer /,'')});
    return send(201,{...result,checkoutUrl:`${origin}/__local/checkout/${result.orderId}`});
   }catch(error){return send(409,{code:error.code||'local_checkout_error',error:error.message});}
  }
  if(url.pathname.startsWith('/v1/billing/unit-orders/')||url.pathname.startsWith('/__local/checkout/')){
   const id=url.pathname.split('/').pop();if(!/^[0-9a-f-]{36}$/i.test(id))return send(404,{});
   const rows=JSON.parse(await sql(`select coalesce(jsonb_agg(to_jsonb(o)),'[]') from public.unit_purchase_orders o where o.id=${literal(id)} and o.user_id=${literal(accountUser)};`));
   const order=rows[0];if(!order)return send(404,{error:'purchase_not_found'});
   if(url.pathname.startsWith('/v1/')){
    if(req.method!=='GET'||req.headers.authorization!=='Bearer local-only-no-external-access')return send(403,{});
    if(order.billing_environment==='sandbox'&&!order.checkout_url?.startsWith('https://sandbox.asaas.com/local-fixture-')){
     let entry=sandboxChecks.get(id);
     if(!entry||Date.now()-entry.at>10000){
      const promise=import('./asaas-sandbox.mjs').then(module=>module.reconcileSandboxFixture(id));
      entry={at:Date.now(),promise};sandboxChecks.set(id,entry);
     }
     try{return send(200,await entry.promise);}catch{return send(503,{error:'sandbox_verification_unavailable'});}
    }
    return send(200,{orderId:id,productCode:order.product_code,status:order.status});
   }
   if(order.billing_environment==='sandbox'&&!order.checkout_url?.startsWith('https://sandbox.asaas.com/local-fixture-')){
    if(req.method!=='GET')return send(409,{error:'real_sandbox_checkout_only'});
    const target=new URL(order.checkout_url);
    if(target.protocol!=='https:'||target.hostname!=='sandbox.asaas.com')return send(409,{});
    res.writeHead(303,{location:target.href,'cache-control':'no-store'});return res.end();
   }
   if(req.method==='POST'){
    if(req.headers.origin!==origin)return send(403,{});
    const eventId='evt_local_'+randomUUID();
    await localUnitRpc('record_asaas_event',{p_environment:order.billing_environment,p_event_id:eventId,p_event_type:'PAYMENT_CONFIRMED',p_payload:{id:eventId,event:'PAYMENT_CONFIRMED'}});
    await localUnitRpc('apply_verified_unit_event',{p_environment:order.billing_environment,p_event_id:eventId,p_fact:{id:'pay_local_'+id.replaceAll('-',''),
     checkoutId:order.provider_checkout_id,reference:order.external_reference,status:'CONFIRMED',currency:'BRL',billingType:'CREDIT_CARD',amountCents:order.amount_cents}});
    res.writeHead(303,{location:`/trinca/billing/success?ori-mode=original&purchase=${id}`,'cache-control':'no-store'});return res.end();
   }
   if(req.method!=='GET')return send(405,{});
   return send(200,`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Simulação de compra</title><body style="font:18px system-ui;background:#f4f0e8;color:#574f42;padding:40px;max-width:600px;margin:auto"><h1>Simulação local de compra avulsa</h1><p>Conta fictícia. Nenhum cartão, cobrança ou acesso ao Asaas.</p><p>Valor: ${(order.amount_cents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})} · uma leitura.</p><form method="post"><button style="padding:16px;border-radius:30px;background:#a66743;color:white;border:0;font:inherit">Simular confirmação do pagamento</button></form><p><a href="/trinca/read?ori-mode=original">Voltar sem confirmar</a></p></body></html>`,'text/html; charset=utf-8');
  }
  if(req.method==='POST'&&url.pathname==='/v1/billing/cancel'){
   if(req.headers.origin!==origin||req.headers.authorization!=='Bearer local-only-no-external-access')return send(403,{});
   if(freeAccount){
    const service=await sandboxSubscriptionService(accountUser);
    return send(202,await service.cancelSubscription({accessToken:'local-only-no-external-access'}));
   }
   await sql(`select public.mark_verified_subscription_canceled('production',${literal(user)},'sub_one');`);
   return send(202,{status:'cancel_requested',localTestOnly:true});
  }
  if(req.method==='POST'&&url.pathname==='/__local/db'){
   if(req.headers.origin!==origin)return send(403,{error:'same_origin_required'});
   let raw='';for await(const part of req){raw+=part;if(raw.length>20000)return send(413,{});}const body=JSON.parse(raw);
   let query;
   if(body.rpc){
    if(!rpcs.has(body.rpc))throw Error('Operação não habilitada no teste local');
    if(body.rpc==='get_commercial_billing_status'&&freeAccount)return send(200,{data:await sandboxSubscriptionStatus(accountUser),error:null});
    const args=body.args||{};
    if(body.rpc==='get_commercial_billing_status'||body.rpc==='get_account_commercial_benefits')query=`select public.${body.rpc}()::text;`;
    else if(body.rpc==='sync_personal_state'){
     const favorites=args.p_favorites??[],daily=args.p_daily??{},checkins=args.p_checkins??{};
     if(!Array.isArray(favorites)||favorites.some(value=>typeof value!=='string')
       ||!daily||typeof daily!=='object'||Array.isArray(daily)
       ||!checkins||typeof checkins!=='object'||Array.isArray(checkins))throw Error('Preferências inválidas');
     query=`select coalesce(jsonb_agg(to_jsonb(r)),'[]')::text from public.sync_personal_state(
       array(select jsonb_array_elements_text(${literal(JSON.stringify(favorites))}::jsonb)),
       ${literal(JSON.stringify(daily))}::jsonb,${literal(JSON.stringify(checkins))}::jsonb) r;`;
    }
    else if(body.rpc==='create_reading_session')query=`select coalesce(jsonb_agg(to_jsonb(r)),'[]')::text from public.create_reading_session(${literal(args.p_spread_id)},${literal(args.p_intention??null)}) r;`;
    else if(body.rpc==='get_reading_session')query=`select coalesce(jsonb_agg(to_jsonb(r)),'[]')::text from public.get_reading_session(${literal(args.p_session_id)}::uuid) r;`;
    else if(body.rpc==='reveal_reading_position'){
     if(!Number.isInteger(args.p_expected_position)||args.p_expected_position<1||args.p_expected_position>9)throw Error('Invalid position');
     query=`select coalesce(jsonb_agg(to_jsonb(r)),'[]')::text from public.reveal_reading_position(${literal(args.p_session_id)}::uuid,${args.p_expected_position}) r;`;
    }
    else if(body.rpc==='set_reading_saved')query=`select coalesce(jsonb_agg(to_jsonb(r)),'[]')::text from public.set_reading_saved(${literal(args.p_session_id)}::uuid,${args.p_saved!==false}) r;`;
    else if(body.rpc==='retry_commercial_journey')query=`select public.retry_commercial_journey(${literal(args.p_report_id)}::uuid)::text;`;
    else query=`select coalesce(jsonb_agg(to_jsonb(r)),'[]')::text from public.request_journey_report(${literal(args.p_report_type)},null) r;`;
   }else{
    if(!tables.has(body.table))throw Error('invalid local table');
    const filters=(body.filters||[]).map(f=>`${identifier(f.column)} ${f.op==='is'&&f.value===null?'is null':'= '+literal(f.value)}`).join(' and ');
    const own=body.table==='campaigns'?'true':'user_id='+literal(accountUser);
    const orders=(body.orders||[]).map(o=>identifier(o.column)+(o.asc?' asc':' desc')).join(',');
    query=`select coalesce(jsonb_agg(to_jsonb(r)),'[]')::text from (select * from public.${identifier(body.table)} where ${own}${filters?' and '+filters:''}${orders?' order by '+orders:''} limit ${Math.min(100,Math.max(1,Number(body.limit)||50))})r;`;
   }
   const output=await sql(`begin;set local request.jwt.claim.sub=${literal(accountUser)};\n${query}\ncommit;`);
   let data=JSON.parse(output);if(!body.rpc&&body.single)data=data[0]||null;
   if(body.rpc==='set_reading_saved'&&body.args?.p_saved!==false&&freeAccount)void prepareLocalReading(sql,body.args.p_session_id).catch(error=>console.error(JSON.stringify({localSandboxReading:'failed',code:error.code||'local_reading_failed'})));
   return send(200,{data,error:null});
  }
  if(req.method!=='GET')return send(405,{});
  if(url.pathname==='/config.js')return send(200,`window.__TAROT_ORI_CONFIG__=${JSON.stringify({supabaseUrl:origin,supabasePublishableKey:'local-only',billingApiUrl:origin})}`,'text/javascript');
  if(url.pathname==='/__local/client.js')return send(200,(await readFile(new URL('./local-app-client.js',import.meta.url),'utf8')).replace(user,accountUser).replace('subscriber@example.test',freeAccount?fixture.email:'subscriber@example.test'),'text/javascript');
  if(url.pathname==='/v1/billing/catalog')return send(200,getPublicBillingCatalog({now:new Date('2027-01-20T12:00Z'),env:{ASAAS_ENVIRONMENT:'sandbox',BILLING_SALES_ENABLED:'true',BILLING_UNIT_SALES_ENABLED:'true'}}));
  if(url.pathname==='/api/catalog')return send(200,JSON.parse(await sql("select json_build_object('version',(select row_to_json(c) from catalog_versions c where c.status='published' order by published_at desc limit 1),'cards',coalesce((select json_agg(row_to_json(c)) from cards c where c.catalog_version_id=(select id from catalog_versions where status='published' order by published_at desc limit 1)),'[]'::json));")));
  let base,relative;
  if(url.pathname.startsWith('/shared/')){base=resolve(root,'shared');relative=url.pathname.slice(8);}
  else if(url.pathname.startsWith('/src/')){base=resolve(root,'ori-app/src');relative=url.pathname.slice(5);}
  else if(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/capture-assets/')){base=resolve(root,'ori-app/public');relative=url.pathname.slice(1);}
  else if(url.pathname==='/pwa.js')return send(200,'// No service worker in the isolated test.','text/javascript');
  else{base=resolve(root,'ori-app');relative='index.html';}
  const file=resolve(base,relative);if(!file.startsWith(base+'/')&&!file.startsWith(base+'\\'))return send(403,{});
  let data=await readFile(file);const type={'.js':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf'}[extname(file)]||'application/octet-stream';
  if(relative==='index.html')data=Buffer.from(data.toString().replace('<head>','<head><script>window.__TAROT_ORI_SITE_MODE__="app";</script>'));
  if(file.endsWith('supabase.js'))data=Buffer.from(data.toString().replace("https://esm.sh/@supabase/supabase-js@2",'/__local/client.js'));
  // Isolated preview only: the deployed shared module still rejects Sandbox.
  if(file.endsWith('billing-access.js'))data=Buffer.from(data.toString().replace("entitlement.billing_environment !== 'production'","!['production','sandbox'].includes(entitlement.billing_environment)"));
  if(relative==='index.html')data=Buffer.from(data.toString().replace('<body>',`<body><p style="margin:0;padding:8px;text-align:center;background:#eee3ce;font:13px sans-serif">Teste local: <strong>${freeAccount?fixture.name.toUpperCase():'CONTA ASSINANTE'}</strong> · Sem cobranças reais · <a href="/__local/account/free">Ver gratuita</a> · <a href="/__local/account/subscriber">Ver assinante</a></p>`));
  res.writeHead(200,{'content-type':type,'cache-control':'no-store','content-security-policy':"connect-src 'self'; frame-src 'none'"});res.end(data);
 }catch(error){send(200,{data:null,error:{message:error.message,code:'local_test_error'}});}
});
server.listen(port,'127.0.0.1',()=>console.log(`Aplicação real local: ${origin}/trinca/profile?ori-mode=original`));
