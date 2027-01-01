import test from 'node:test';
import assert from 'node:assert/strict';
import {launchAnnouncementEmail,launchAnnouncementOpen,createLaunchAnnouncementRunner} from '../src/launch-announcement.js';

const env={ASAAS_ENVIRONMENT:'production',PUBLIC_SITE_MODE:'app',BILLING_SALES_ENABLED:'true',
  LAUNCH_ANNOUNCEMENT_ENABLED:'true',RESEND_API_KEY:'test-only',RESEND_FROM_EMAIL:'Tarot Ori <test@example.test>'};
const now=()=>new Date('2027-01-01T15:30:00Z');
test('opening announcement waits for 12h30 Sao Paulo, official app, explicit enable and open sales',()=>{
  assert.equal(launchAnnouncementOpen({env,now:now()}),true);
  for(const [key,value] of [['PUBLIC_SITE_MODE','campaign'],['ASAAS_ENVIRONMENT','sandbox'],['BILLING_SALES_ENABLED','false'],['LAUNCH_ANNOUNCEMENT_ENABLED','false']]){
    assert.equal(launchAnnouncementOpen({env:{...env,[key]:value},now:now()}),false);
  }
  for(const time of ['2027-01-01T04:00:00Z','2027-01-01T15:00:00Z','2027-01-01T15:29:59.999Z','2027-01-02T03:00:00Z'])assert.equal(launchAnnouncementOpen({env,now:new Date(time)}),false);
  assert.equal(launchAnnouncementOpen({env,now:new Date('2027-01-01T16:00:00Z')}),true);
});
test('approved copy preserves prices, economy, free offering and safe login-to-profile CTA',()=>{
  const mail=launchAnnouncementEmail({name:'<Marianne>'});
  assert.equal(mail.subject,'Abriram as assinaturas do Tarot Ori');
  for(const copy of ['20,27/mês','27,90','91,56','202,70/ano','uma leitura da Jornada por mês'])assert.ok(mail.text.includes(copy));
  assert.ok(mail.html.includes('&lt;Marianne&gt;'));
  assert.ok(!mail.html.includes('Oi, <Marianne>'));
  assert.equal(mail.url,'https://tarotori.com.br/login?next=%2Fprofile');
});
function fixture({tasks=[{id:'one',recipient_email:'person@example.test',recipient_name:'Pessoa'}],webApp=true,status=200,eligible=true}={}){
  const calls=[],sends=[];let index=0;
  const service={publicAppUrl:'https://tarotori.com.br',supabaseRpc:async(name,body)=>{
    calls.push([name,body]);
    if(name==='prepare_launch_announcement')return true;
    if(name==='claim_launch_announcement')return tasks[index++]||null;
    if(name==='launch_announcement_delivery_eligible')return eligible;
    if(name==='finish_launch_announcement')return true;
    assert.fail(name);
  }};
  const fetchImpl=async(url,options)=>{
    if(String(url).endsWith('/login'))return {ok:true,text:async()=>`window.__TAROT_ORI_SITE_MODE__="${webApp?'app':'campaign'}"`};
    sends.push(options);return {ok:status===200,status,json:async()=>({id:status===200?'email-id':undefined})};
  };
  return {calls,sends,run:createLaunchAnnouncementRunner({service,env,now,fetchImpl,pause:async()=>{}})};
}
test('disabled or unpublished app never prepares a queue or sends an email',async()=>{
  const closed=fixture({webApp:false});assert.equal((await closed.run()).waitingForApp,true);
  assert.equal(closed.calls.length,0);assert.equal(closed.sends.length,0);
  const runner=createLaunchAnnouncementRunner({service:{},env:{...env,LAUNCH_ANNOUNCEMENT_ENABLED:'false'},now,fetchImpl:()=>assert.fail('network')});
  assert.equal((await runner()).processed,0);
});
test('delivery uses stable provider idempotency and persists provider acceptance',async()=>{
  const f=fixture();assert.equal((await f.run()).processed,1);
  assert.equal(f.sends[0].headers['Idempotency-Key'],'subscriptions-launch-20270101/one');
  const body=JSON.parse(f.sends[0].body);assert.deepEqual(body.to,['person@example.test']);
  assert.equal(body.reply_to,'contato@trincastudio.com.br');
  assert.deepEqual(f.calls.find(([name])=>name==='finish_launch_announcement')[1],{p_id:'one',p_status:'sent',p_provider_id:'email-id',p_error:null});
});
test('uncertain or rejected delivery halts before claiming another person',async()=>{
  for(const status of [429,500]){
    const f=fixture({status,tasks:[{id:'one',recipient_email:'one@example.test'},{id:'two',recipient_email:'two@example.test'}]});
    assert.equal((await f.run()).processed,1);assert.equal(f.sends.length,1);
    assert.equal(f.calls.filter(([name])=>name==='claim_launch_announcement').length,1);
    assert.equal(f.calls.find(([name])=>name==='finish_launch_announcement')[1].p_status,status===500?'unknown':'failed');
  }
});
test('removed recipients are skipped without contacting the email provider; batches cap at ten',async()=>{
  const removed=fixture({eligible:false});await removed.run();assert.equal(removed.sends.length,0);
  assert.equal(removed.calls.find(([name])=>name==='finish_launch_announcement')[1].p_status,'skipped');
  const f=fixture({tasks:Array.from({length:20},(_,i)=>({id:String(i),recipient_email:'person@example.test'}))});
  assert.equal((await f.run()).processed,10);assert.equal(f.sends.length,10);
});
