import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileSubscriptionReplacements} from '../src/subscription-replacements.js';
const task={user_id:'10000000-0000-4000-8000-000000000099',provider_subscription_id:'sub_previous',replacement_subscription_id:'sub_new'};
function fixture(response={ok:true,status:200}){
 const calls=[];const service={environment:()=> 'sandbox',asaasApiUrl:'https://api-sandbox.asaas.com/v3',asaasApiKey:'fake-only',
  fetchImpl:async(url,options)=>{calls.push({url,method:options.method});return response;},
  supabaseRpc:async(name,args)=>{calls.push({name,args});return name==='pending_subscription_replacements'?[task]:null;}};
 return {service,calls};
}
test('verified replacements cancel only the previous renewal, then mark it locally',async()=>{
 const f=fixture();await reconcileSubscriptionReplacements(f.service);
 assert.match(f.calls[1].url,/subscriptions\/sub_previous$/);assert.equal(f.calls[1].method,'DELETE');
 assert.equal(f.calls[2].name,'mark_verified_subscription_canceled');
 assert.equal(f.calls[2].args.p_subscription_id,'sub_previous');
});
test('provider failure keeps local previous renewal unchanged for retry',async()=>{
 const f=fixture({ok:false,status:503});
 await assert.rejects(reconcileSubscriptionReplacements(f.service),{code:'subscription_replacement_retry_pending'});
 assert.equal(f.calls.length,2);
});
test('already deleted provider subscription can be finished locally without duplicate billing',async()=>{
 const f=fixture({ok:false,status:404});await reconcileSubscriptionReplacements(f.service);
 assert.equal(f.calls.at(-1).name,'mark_verified_subscription_canceled');
});
test('pending or failed checkout without verified replacement never cancels anything',async()=>{
 const f=fixture();f.service.supabaseRpc=async()=>[];await reconcileSubscriptionReplacements(f.service);assert.equal(f.calls.length,0);
});
