import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmationReminderEmail,createConfirmationReminderSender} from '../lib/confirmation-reminder.mjs';

test('email escapes names and directs to a fresh-confirmation screen without auth tokens',()=>{
  const mail=confirmationReminderEmail({name:'<img src=x onerror=alert(1)>'});
  assert.ok(mail.html.includes('&lt;img'));
  assert.ok(!mail.html.includes('<img'));
  assert.ok(mail.html.includes('href="https://tarotori.com.br/login"'));
  assert.ok(mail.html.includes('receber uma nova confirmação'));
  assert.ok(!mail.html.includes('token='));
  assert.equal(mail.subject,'Falta só um passo para entrar no Tarot Ori');
});

function fixture({confirmed=false,networkFailure=false,providerStatus=200}={}) {
  const records=[],requests=[];
  let claims=0;
  const sender=createConfirmationReminderSender({
    apiKey:'test-key',from:'Tarot Ori <noreply@email.tarotori.com.br>',pause:async()=>{},
    rpc:async(name,body)=>{
      if(name==='claim_confirmation_reminder_batch'){
        claims++;
        return [{delivery_id:`delivery-${claims}`,user_id:`user-${claims}`,name:'Pessoa',email:'pessoa@example.com'}];
      }
      if(name==='finish_confirmation_reminder_delivery'){records.push(body);return true;}
      throw Error('unexpected_rpc');
    },
    getUser:async()=>({email:'pessoa@example.com',email_confirmed_at:confirmed?'2026-12-29T12:00:00Z':null}),
    fetchImpl:async(url,options)=>{requests.push(options);if(networkFailure)throw Error('network');return {ok:providerStatus===200,status:providerStatus,json:async()=>({id:'provider-id'})};}
  });
  return {sender,records,requests,get claims(){return claims;}};
}

test('a recipient confirmed after selection receives no reminder',async()=>{
  const f=fixture({confirmed:true});
  const result=await f.sender.batch(1);
  assert.equal(f.requests.length,0);
  assert.equal(result.skippedNow,1);
  assert.equal(f.records[0].p_status,'skipped');
});

test('uncertain provider delivery stops the batch without claiming another recipient',async()=>{
  const f=fixture({networkFailure:true});
  const result=await f.sender.batch(10);
  assert.equal(f.claims,1);
  assert.equal(result.uncertainNow,1);
  assert.equal(f.records[0].p_status,'unknown');
});

test('batches are capped at ten and each delivery has its own idempotency key',async()=>{
  const f=fixture();
  const result=await f.sender.batch(50);
  assert.equal(result.sentNow,10);
  assert.equal(f.claims,10);
  assert.equal(new Set(f.requests.map(r=>r.headers['Idempotency-Key'])).size,10);
  assert.ok(f.records.every(r=>r.p_provider_id==='provider-id'&&r.p_status==='sent'));
});

test('provider rejection is recorded and stops further claims',async()=>{
  const f=fixture({providerStatus:403});
  const result=await f.sender.batch(10);
  assert.equal(f.claims,1);
  assert.equal(result.failedNow,1);
  assert.equal(f.records[0].p_error_code,'resend_http_403');
});
