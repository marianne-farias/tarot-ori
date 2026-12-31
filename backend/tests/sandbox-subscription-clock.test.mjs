import test from 'node:test';
import assert from 'node:assert/strict';
import {immediateSandboxCheckout} from '../dev/sandbox-subscriptions.mjs';
test('January promotional fixture does not schedule Sandbox payment into the future',()=>{
 const payload={items:[{value:20.27}],subscription:{cycle:'MONTHLY',nextDueDate:'2027-01-01'}};
 const result=immediateSandboxCheckout(payload,new Date('2026-12-31T18:00:00Z'));
 assert.equal(result.subscription.nextDueDate,'2026-12-31');
 assert.equal(result.items[0].value,20.27);assert.equal(result.subscription.cycle,'MONTHLY');
 assert.equal(payload.subscription.nextDueDate,'2027-01-01');
});
test('Sandbox first due date follows Sao Paulo at the UTC day boundary',()=>{
 const result=immediateSandboxCheckout({subscription:{nextDueDate:'2027-01-01'}},new Date('2027-01-01T01:00:00Z'));
 assert.equal(result.subscription.nextDueDate,'2026-12-31');
});
