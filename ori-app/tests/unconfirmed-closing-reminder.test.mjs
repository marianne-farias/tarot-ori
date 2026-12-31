import test from 'node:test';
import assert from 'node:assert/strict';
import {unconfirmedClosingReminderEmail,createUnconfirmedClosingReminderSender} from '../lib/unconfirmed-closing-reminder.mjs';

test('approved final-day copy uses fresh login, escaped name and no prices or old tokens',()=>{
 const mail=unconfirmedClosingReminderEmail({name:'<img src=x>'});
 assert.equal(mail.subject,'Ainda dá tempo de fechar 2026 com o Ori');
 assert.equal(mail.preheader,'Sete cartas para fechar o ano, só até hoje.');
 assert.match(mail.html,/href="https:\/\/tarotori.com.br\/login"/);
 assert.match(mail.html,/sete cartas do Oráculo Ori/);assert.match(mail.html,/receber uma nova confirmação/);
 assert.match(mail.html,/&lt;img/);assert.doesNotMatch(mail.html,/<img|token=|R\$/);
 assert.equal((mail.html.match(/Entrar e fazer minha tiragem/g)||[]).length,1);
 assert.match(mail.text,/Entrar e fazer minha tiragem: https:\/\/tarotori.com.br\/login/);
 assert.match(mail.text,/P.S.: Se você ainda não confirmou o seu e-mail/);
});
function fixture({eligible=true,networkFailure=false,status=200,providerId='test-id'}={}){
 const requests=[],records=[];let claims=0;
 const sender=createUnconfirmedClosingReminderSender({apiKey:'fake',from:'Ori <noreply@example.test>',pause:async()=>{},
  rpc:async(name,args)=>{
   if(name==='claim_unconfirmed_closing_reminder_batch')return [{delivery_id:`delivery-${++claims}`,email:'person@example.test',name:'Pessoa'}];
   if(name==='unconfirmed_closing_delivery_eligible')return eligible;
   if(name==='finish_unconfirmed_closing_reminder_delivery'){records.push(args);return true;}
   if(name==='prepare_unconfirmed_closing_reminders')return [{eligible:3,pending:2,send_open:true}];
   throw Error('Unexpected RPC');
  },fetchImpl:async(url,options)=>{requests.push(options);if(networkFailure)throw Error('timeout');return {ok:status===200,status,json:async()=>({id:providerId})};}
 });
 return {sender,requests,records,get claims(){return claims;}};
}
test('confirmation after selection skips the recipient before sending',async()=>{
 const f=fixture({eligible:false});const result=await f.sender.batch(1);
 assert.equal(result.skippedNow,1);assert.equal(f.requests.length,0);assert.equal(f.records[0].p_status,'skipped');
});
test('uncertain and rejected sends stop before claiming another account',async()=>{
 for(const options of [{networkFailure:true},{status:429},{providerId:null}]){
  const f=fixture(options),result=await f.sender.batch(10);
  assert.equal(f.claims,1);assert.equal(result.uncertainNow+result.failedNow,1);
 }
});
test('preview never sends; batches cap at ten with independent delivery keys',async()=>{
 const f=fixture();await f.sender.stats();assert.equal(f.requests.length,0);
 assert.equal((await f.sender.batch(50)).sentNow,10);
 assert.equal(new Set(f.requests.map(r=>r.headers['Idempotency-Key'])).size,10);
 assert.ok(f.requests.every(r=>r.headers['Idempotency-Key'].startsWith('unconfirmed-closing-20261231/')));
});
test('test send neither claims nor consumes the audience',async()=>{
 const f=fixture();await assert.rejects(f.sender.test('not-an-email'));
 await f.sender.test('Mari@example.test');assert.equal(f.claims,0);assert.equal(f.records.length,0);
 const mail=JSON.parse(f.requests[0].body);assert.deepEqual(mail.to,['mari@example.test']);assert.match(mail.subject,/^\[TESTE\]/);
});
