import test from 'node:test';import assert from 'node:assert/strict';
import {refundSupportEmail,notifyRefundSupport} from '../src/refund-notifications.js';
import {customerBillingEmail,sendCustomerBillingEmails} from '../src/customer-billing-emails.js';
const task={id:'protocol-test',user_id:'fake',billing_environment:'production',provider_payment_id:'pay_test',
 amount_cents:790,requested_at:'2026-12-31T12:00Z',customer_email:'customer@example.org',customer_name:'Nome <teste>',
 reason:'Mensagem <script>alert(1)</script>',last_error_code:'used_reading_support',notification_lease:'lease',lease_token:'lease',kind:'payment_confirmed',details:{amountCents:790,protocol:'protocol-test'}};
test('Trinca support contains customer email and safe reply-to, message, value and protocol',()=>{
 const mail=refundSupportEmail(task);assert.deepEqual(mail.to,['contato@trincastudio.com.br']);assert.equal(mail.reply_to,task.customer_email);
 for(const text of ['protocol-test','customer@example.org','7,90','Mensagem'])assert.ok(mail.text.includes(text));
 assert.doesNotMatch(mail.html,/<script>/);assert.match(mail.html,/&lt;script&gt;/);
 assert.equal(refundSupportEmail({...task,customer_email:'bad\r\nBcc: victim'}).reply_to,undefined);
});
test('all four customer notices use owned address, correct event and Trinca reply-to',()=>{
 for(const kind of ['payment_confirmed','renewal_canceled','refund_received','refund_confirmed']){
  const mail=customerBillingEmail({...task,kind},'https://tarotori.com.br');
  assert.deepEqual(mail.to,[task.customer_email]);assert.equal(mail.reply_to,'contato@trincastudio.com.br');
  assert.doesNotMatch(mail.html,/<teste>/);assert.match(mail.html,/TAROT ORI/);
 }
 assert.match(customerBillingEmail({...task,kind:'refund_received'},'https://tarotori.com.br').text,/estorno ainda não está confirmado/);
 assert.match(customerBillingEmail({...task,kind:'refund_confirmed'},'https://tarotori.com.br').text,/estorno integral/);
 assert.match(customerBillingEmail({...task,kind:'renewal_canceled'},'https://tarotori.com.br').text,/não solicita reembolso/);
});
function fixture(claim){const calls=[];let seen=false;return {calls,service:{publicAppUrl:'https://tarotori.com.br',environment:()=> 'production',supabaseRpc:async(name,args)=>{
 calls.push({name,args});if(name===claim){if(seen)return null;seen=true;return task;}return true;}}};}
test('support notice persisted as sent only after provider success, with stable idempotency',async()=>{
 const f=fixture('claim_refund_notification');let body;
 await notifyRefundSupport(f.service,{enabled:true,apiKey:'fake',from:'Ori <noreply@example.org>',fetchImpl:async(url,options)=>{
  assert.equal(url,'https://api.resend.com/emails');assert.equal(options.headers['Idempotency-Key'],'refund-support/production/protocol-test');body=JSON.parse(options.body);return {ok:true,json:async()=>({id:'email-id'})};}});
 assert.equal(body.reply_to,task.customer_email);assert.equal(f.calls.at(-2).args.p_provider_id,'email-id');
});
test('email outage retains request and schedules retry; no payment calls are made',async()=>{
 const f=fixture('claim_customer_billing_email');
 await sendCustomerBillingEmails(f.service,{enabled:true,apiKey:'fake',from:'noreply@example.org',fetchImpl:async()=>{throw Error('timeout');}});
 const result=f.calls.at(-1);assert.equal(result.name,'finish_customer_billing_email');assert.equal(result.args.p_provider_id,null);
 assert.equal(result.args.p_error,'customer_email_delivery_pending');
});
test('flags disabled never send notices or touch the queue',async()=>{
 const f=fixture('claim_refund_notification');await notifyRefundSupport(f.service,{enabled:false});await sendCustomerBillingEmails(f.service,{enabled:false});assert.equal(f.calls.length,0);
});
