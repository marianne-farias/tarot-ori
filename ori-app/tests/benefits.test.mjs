import test from 'node:test';
import assert from 'node:assert/strict';
import {createBenefitsClient} from '../src/benefits-client.js';
import {benefitStatus,benefitActions,renderJourneyBenefits} from '../src/benefits-view.js';
test('monthly free is visible without a subscription and requests are coalesced',async()=>{
 let calls=0,finish;const client=createBenefitsClient({fetchSnapshot:()=>{calls++;return new Promise(r=>finish=r);}});
 const a=client.load('alice'),b=client.load('alice');assert.equal(calls,1);
 finish({data:[{productCode:'journey:monthly',access:{allowed:true,source:'free',remaining:1}}]});await Promise.all([a,b]);
 const html=renderJourneyBenefits(client.state('alice').items);
 assert.match(html,/gratuita por mês/);assert.match(html,/Incluído gratuitamente/);assert.match(html,/period=monthly/);
 await client.load('alice');assert.equal(calls,1);
});
test('late responses from another account cannot populate the current account',async()=>{
 const done=[];const client=createBenefitsClient({fetchSnapshot:()=>new Promise(r=>done.push(r))});
 const a=client.load('alice'),b=client.load('bob');
 done[1]({data:[{productCode:'spread:daily',access:{allowed:true,source:'free'}}]});await b;
 done[0]({data:[{productCode:'journey:monthly',access:{allowed:true}}]});await a;
 assert.equal(client.state('bob').items[0].productCode,'spread:daily');assert.equal(client.state('alice').items,null);
});
test('failed snapshot can be retried and never grants access from a failed response',async()=>{
 let calls=0;const client=createBenefitsClient({fetchSnapshot:async()=>++calls===1?{error:Error('offline')}:{data:[]}});
 assert.equal(await client.load('alice'),null);assert.ok(client.state('alice').error);
 await client.load('alice',{force:true});assert.deepEqual(client.state('alice').items,[]);
});
test('free and exhausted subscribers see the same unit price but no working checkout yet',()=>{
 const product={amountCents:990,availableForPurchase:false};
 const html=benefitActions({allowed:false,requiresPayment:true},{salesOpen:true,product});
 assert.match(html,/9,90/);assert.match(html,/Compra avulsa em breve/);assert.match(html,/disabled/);
 assert.doesNotMatch(html,/billing-checkout/);
 assert.equal(benefitActions({allowed:true,source:'subscription'},{salesOpen:true,product}),'');
 assert.match(benefitStatus({allowed:false,remaining:0,nextAvailableAt:'2027-02-01T03:00Z'}),/01\/02\/2027/);
});
test('pending, failed and completed results have distinct actions without another purchase',()=>{
 for(const [status,label]of [['pending','Acompanhar minha leitura'],['failed','Retomar minha leitura'],['completed','Reler minha leitura']]){
  const html=renderJourneyBenefits([{productCode:'journey:monthly',subject:{id:'x',status},access:{allowed:true,source:'existing_content'}}]);
  assert.match(html,new RegExp(label));
 }
 assert.match(benefitStatus({allowed:true,source:'one_time_purchase'}),/Compra avulsa disponível/);
});

test('unit price becomes a purchase button only when the server explicitly opens unit sales',()=>{
 const access={allowed:false,requiresPayment:true};
 const product={code:'spread:ori-mirror',amountCents:790,availableForPurchase:true};
 const html=benefitActions(access,{salesOpen:true,product});
 assert.match(html,/data-action="unit-checkout"/);assert.match(html,/data-product="spread:ori-mirror"/);
 assert.match(html,/<button[^>]*>Avulsa/);assert.match(html,/7,90/);assert.doesNotMatch(html,/disabled/);
 assert.doesNotMatch(benefitActions(access,{salesOpen:false,product}),/data-action="unit-checkout"/);
 assert.doesNotMatch(benefitActions({allowed:true},{salesOpen:true,product}),/unit-checkout/);
});
test('untrusted text is escaped; technical failures are not a paywall',()=>{
 assert.doesNotMatch(benefitStatus({allowed:true,source:'free',remaining:'<script>'}),/<script>/);
 assert.doesNotMatch(renderJourneyBenefits(null,{error:true,salesOpen:true}),/Conhecer os planos/);
 assert.match(renderJourneyBenefits(null,{error:true}),/Tentar novamente/);
});
