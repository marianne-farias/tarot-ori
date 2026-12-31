import test from 'node:test';import assert from 'node:assert/strict';
import {highestSubscriptionPlan,isSubscriptionUpgrade} from '../../shared/subscription-upgrades.js';
test('monthly to semiannual/annual, semiannual to annual; never equal or lower',()=>{
 const codes=['ori_plus_monthly','ori_plus_semiannual','ori_plus_annual'];
 for(let old=0;old<codes.length;old++)for(let next=0;next<codes.length;next++)assert.equal(isSubscriptionUpgrade(codes[next],codes[old]),next>old);
 assert.equal(isSubscriptionUpgrade('ori_plus_monthly',null),true);
 assert.equal(isSubscriptionUpgrade('constructor',null),false);
});
test('highest valid paid coverage determines upgrades independently of grant order',()=>{
 assert.equal(highestSubscriptionPlan([{plan_code:'ori_plus_semiannual'},{plan_code:'ori_plus_monthly'}]),'ori_plus_semiannual');
 assert.equal(highestSubscriptionPlan([]),null);
});
