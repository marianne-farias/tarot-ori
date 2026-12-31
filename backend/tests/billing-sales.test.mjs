import test from 'node:test';
import assert from 'node:assert/strict';
import { assertBillingSalesOpen, getBillingSalesState } from '../src/billing-sales.js';

const afterLaunch = new Date('2027-01-15T12:00:00Z');

test('official sales follow the app switch, including rollback, regardless of the calendar',()=>{
  const env={ASAAS_ENVIRONMENT:'production',BILLING_SALES_ENABLED:'true'};
  for(const mode of [undefined,'','capture','campaign','unknown']){
    assert.equal(getBillingSalesState({env:{...env,PUBLIC_SITE_MODE:mode},now:afterLaunch}).salesOpen,false);
  }
  assert.equal(getBillingSalesState({env:{...env,PUBLIC_SITE_MODE:'app'},now:afterLaunch}).salesOpen,true);
  assert.equal(getBillingSalesState({env:{...env,PUBLIC_SITE_MODE:'app',BILLING_SALES_ENABLED:'false'},now:afterLaunch}).salesOpen,false);
  assert.equal(getBillingSalesState({env:{...env,PUBLIC_SITE_MODE:'app'},now:new Date('2027-01-01T02:59:59Z')}).salesOpen,false);
});

test('the launch date never opens sales without explicit activation', () => {
  for (const setting of [undefined, '', 'false', '1', 'yes', 'TRUE']) {
    assert.equal(getBillingSalesState({
      env: { BILLING_SALES_ENABLED: setting }, now: afterLaunch
    }).salesOpen, false);
  }
});

test('explicit activation still respects the Sao Paulo launch boundary', () => {
  const env = { BILLING_SALES_ENABLED: 'true' };
  assert.equal(getBillingSalesState({ env, now: new Date('2027-01-01T02:59:59.999Z') }).salesOpen, false);
  assert.equal(getBillingSalesState({ env, now: new Date('2027-01-01T03:00:00.000Z') }).salesOpen, true);
});

test('sales can be closed again after launch without changing the date', () => {
  assert.equal(getBillingSalesState({ env: { BILLING_SALES_ENABLED: 'true' }, now: afterLaunch }).salesOpen, true);
  assert.equal(getBillingSalesState({ env: { BILLING_SALES_ENABLED: 'false' }, now: afterLaunch }).salesOpen, false);
});

test('an invalid clock cannot enable sales', () => {
  assert.equal(getBillingSalesState({
    env: { BILLING_SALES_ENABLED: 'true' }, now: new Date('invalid')
  }).salesOpen, false);
});

test('closed sales reject checkout admission with a specific error', () => {
  assert.throws(() => assertBillingSalesOpen({ env: {}, now: afterLaunch }), {
    code: 'sales_not_open'
  });
  assert.equal(assertBillingSalesOpen({
    env: { BILLING_SALES_ENABLED: 'true' }, now: afterLaunch
  }).salesOpen, true);
});
