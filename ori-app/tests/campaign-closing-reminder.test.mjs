import test from 'node:test';
import assert from 'node:assert/strict';
import {campaignClosingReminderEmail,createCampaignClosingReminderSender} from '../lib/campaign-closing-reminder.mjs';

test('approved copy, seven-card reading, escaped name and direct closing CTA',()=>{
 const mail=campaignClosingReminderEmail({name:'<img src=x>'});
 assert.equal(mail.subject,'Sua última carta de 2026 está esperando');
 assert.equal(mail.preheader,'Hoje é o último dia da tiragem de encerramento.');
 assert.match(mail.html,/href="https:\/\/tarotori.com.br\/campaign\/closing"/);
 assert.match(mail.html,/sete cartas do Oráculo Ori/);assert.match(mail.html,/condição especial de lançamento/);
 assert.match(mail.html,/&lt;img/);assert.doesNotMatch(mail.html,/<img/);
 assert.equal((mail.html.match(/Fazer minha tiragem de encerramento/g)||[]).length,1);
 assert.match(mail.text,/Fazer minha tiragem de encerramento: https:/);
});
function fixture({eligible=true,networkFailure=false,status=200,providerId='resend-test'}={}){
 const requests=[],records=[];let claims=0;
 const sender=createCampaignClosingReminderSender({apiKey:'fake',from:'Ori <noreply@example.test>',pause:async()=>{},
  rpc:async(name,args)=>{
   if(name==='claim_campaign_closing_reminder_batch')return [{delivery_id:`delivery-${++claims}`,name:'Pessoa',email:'person@example.test'}];
   if(name==='campaign_closing_delivery_eligible')return eligible;
   if(name==='finish_campaign_closing_reminder_delivery'){records.push(args);return true;}
   if(name==='prepare_campaign_closing_reminders')return [{eligible:3,pending:2,send_open:true}];
   throw Error('Unexpected RPC');
  },fetchImpl:async(url,options)=>{requests.push(options);if(networkFailure)throw Error('timeout');return {ok:status===200,status,json:async()=>({id:providerId})};}
 });
 return {sender,requests,records,get claims(){return claims;}};
}
test('someone who finished after selection is skipped before Resend is called',async()=>{
 const f=fixture({eligible:false});const result=await f.sender.batch(1);
 assert.equal(f.requests.length,0);assert.equal(result.skippedNow,1);assert.equal(f.records[0].p_status,'skipped');
});
test('uncertain or rejected delivery stops before claiming another person',async()=>{
 for(const options of [{networkFailure:true},{status:429},{providerId:null}]){
  const f=fixture(options),result=await f.sender.batch(10);
  assert.equal(f.claims,1);assert.equal(result.uncertainNow+result.failedNow,1);
 }
});
test('batches are capped, use a distinct idempotency key and do not send from preview',async()=>{
 const f=fixture();await f.sender.stats();assert.equal(f.requests.length,0);
 const result=await f.sender.batch(50);assert.equal(result.sentNow,10);
 assert.equal(new Set(f.requests.map(r=>r.headers['Idempotency-Key'])).size,10);
 assert.ok(f.requests.every(r=>JSON.parse(r.body).tags[0].value==='closing-reminder-20261231'));
});
test('test email is separate from production recipients and rejects invalid addresses',async()=>{
 const f=fixture();await assert.rejects(f.sender.test('not-an-email'));
 await f.sender.test('Mari@example.test');assert.equal(f.claims,0);assert.equal(f.records.length,0);
 const mail=JSON.parse(f.requests[0].body);assert.deepEqual(mail.to,['mari@example.test']);assert.match(mail.subject,/^\[TESTE\]/);
});
