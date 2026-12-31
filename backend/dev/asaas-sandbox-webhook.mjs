// Narrow, temporary Sandbox receiver. Do not deploy as an application server.
import http from 'node:http';
import {readFile,appendFile,mkdir,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {createHash} from 'node:crypto';
import {sandboxFixtureService,getSandboxFixtureOrder} from './asaas-sandbox.mjs';
import {sandboxSubscriptionService,getSandboxSubscriptionOrder,matchSandboxSubscriptionEvent} from './sandbox-subscriptions.mjs';
const orderId=process.argv[2];
const subscriptionTest=process.argv.includes('--subscription');
const getOrder=subscriptionTest?getSandboxSubscriptionOrder:getSandboxFixtureOrder;
const order=await getOrder(orderId);
const service=await (subscriptionTest?sandboxSubscriptionService(order.user_id):sandboxFixtureService());
const file=new URL('../.env.sandbox',import.meta.url);
const env=parseEnv(await readFile(file,'utf8'));
let token=env.ASAAS_SANDBOX_WEBHOOK_TOKEN;
if(!token){token=randomBytes(32).toString('hex');await appendFile(file,`\nASAAS_SANDBOX_WEBHOOK_TOKEN=${token}\n`);}
const directory=new URL('../../.tmp-doc-review/asaas-webhook/',import.meta.url);await mkdir(directory,{recursive:true});
const send=(res,status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(body));};
const inFlight=new Set();
async function processEvent(body){
 if(inFlight.has(body.id))return;inFlight.add(body.id);
 try{
  const result=await service.processWebhook(body);
  const filename=createHash('sha256').update(body.id).digest('hex');
  await writeFile(new URL(`event-${filename}.result.json`,directory),JSON.stringify({event:body.event,eventId:body.id,result,source:'asaas_webhook',processedAt:new Date().toISOString()}));
  console.log(JSON.stringify({event:body.event,status:result.status||'recorded',receivedFromAsaas:true}));
 }catch(error){console.error(JSON.stringify({event:body.event,error:error.code||'processing_failed'}));}
 finally{inFlight.delete(body.id);}
}
http.createServer(async(req,res)=>{
 try{
  if(req.url==='/health'&&req.method==='GET')return send(res,200,{status:'ok',environment:'sandbox'});
  if(req.url!=='/webhooks/asaas'||req.method!=='POST')return send(res,404,{});
  const supplied=Buffer.from(String(req.headers['asaas-access-token']||'')),expected=Buffer.from(token);
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return send(res,401,{error:'unauthorized'});
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>100000)return send(res,413,{});}
  const body=JSON.parse(raw);
  if(typeof body.id!=='string'||!body.id.startsWith('evt_')||body.id.length>200||/[\u0000-\u001f]/.test(body.id)||typeof body.event!=='string')return send(res,400,{});
  // The test webhook must never process other customers/payments in the Sandbox account.
  const currentOrder=subscriptionTest?await matchSandboxSubscriptionEvent(body):await getOrder(orderId);
  if(!currentOrder)return send(res,200,{received:true,ignored:true});
  const matches=subscriptionTest||Boolean((currentOrder.provider_payment_id&&body.payment?.id===currentOrder.provider_payment_id)
   ||(order.provider_checkout_id&&body.payment?.checkoutSession===order.provider_checkout_id)
   ||body.payment?.externalReference===order.external_reference||body.subscription?.externalReference===order.external_reference
   ||(currentOrder.provider_subscription_id&&(body.payment?.subscription===currentOrder.provider_subscription_id||body.subscription?.id===currentOrder.provider_subscription_id)));
  if(!matches)return send(res,200,{received:true,ignored:true});
  const filename=createHash('sha256').update(body.id).digest('hex');
  try{await writeFile(new URL(`event-${filename}.json`,directory),raw,{flag:'wx'});}catch(error){if(error.code!=='EEXIST')throw error;}
  send(res,200,{received:true});
  void processEvent(body);
 }catch{if(!res.headersSent)send(res,500,{error:'webhook_persistence_failed'});}
}).listen(4188,'127.0.0.1',()=>console.log('Sandbox webhook receiver listening on 127.0.0.1:4188 (no app routes).'));
