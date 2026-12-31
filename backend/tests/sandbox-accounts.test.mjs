import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxAccounts,assertSandboxAccount} from '../dev/sandbox-accounts.mjs';
import {sandboxSubscriptionService,createSandboxSubscription,sandboxSubscriptionStatus} from '../dev/sandbox-subscriptions.mjs';
test('each subscription fixture has a separate fixed fictitious identity',()=>{
 const accounts=Object.values(sandboxAccounts);
 assert.equal(new Set(accounts.map(a=>a.id)).size,3);
 assert.ok(accounts.every(a=>a.email.endsWith('@example.test')));
 assert.notEqual(sandboxAccounts.free.id,sandboxAccounts.semiannual.id);
});
test('real and arbitrary accounts cannot enter the Sandbox adapter',async()=>{
 const id='3002467a-df03-4097-bb30-2d28d6ff842e';
 assert.throws(()=>assertSandboxAccount(id));
 await assert.rejects(sandboxSubscriptionService(id),/Fictitious/);
 await assert.rejects(createSandboxSubscription({},id),/Fictitious/);
 await assert.rejects(sandboxSubscriptionStatus(id),/Fictitious/);
});
