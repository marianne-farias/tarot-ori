import test from 'node:test';
import assert from 'node:assert/strict';
import {pollBillingConfirmation} from '../src/billing-confirmation.js';
test('late payment confirmation updates the page only after server confirmation',async()=>{
 const states=[],responses=[{paid:false},{paid:true}];let calls=0;
 const done=await pollBillingConfirmation({fetchStatus:async()=>{calls++;return responses.shift();},isConfirmed:s=>s.paid,onStatus:s=>states.push(s),wait:async()=>{}});
 assert.equal(done,true);assert.equal(calls,2);assert.deepEqual(states,[{paid:false},{paid:true}]);
});
test('old account responses cannot populate another account',async()=>{
 let owner='first',updates=0;
 await pollBillingConfirmation({fetchStatus:async()=>{owner='second';return {paid:true};},shouldContinue:()=>owner==='first',isConfirmed:s=>s.paid,onStatus:()=>updates++});
 assert.equal(updates,0);
});
test('failures and pending responses stop at the limit without granting access',async()=>{
 let calls=0,grants=0;
 const result=await pollBillingConfirmation({attempts:3,fetchStatus:async()=>{calls++;if(calls===1)throw Error('offline');return {paid:false};},isConfirmed:s=>s.paid,onStatus:(_,confirmed)=>{if(confirmed)grants++;},wait:async()=>{}});
 assert.equal(result,false);assert.equal(calls,3);assert.equal(grants,0);
});
