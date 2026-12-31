import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';

for(const fromRepositoryRoot of [false,true])test(`billing starts from ${fromRepositoryRoot?'repository root with shared modules':'backend directory'} before background tasks`, {timeout:10000},async t=>{
  const child=spawn(process.execPath,[fromRepositoryRoot?'backend/src/server.mjs':'src/server.mjs'],{
    cwd:fileURLToPath(new URL(fromRepositoryRoot?'../..':'..',import.meta.url)),
    env:{PORT:'0',HOST:'127.0.0.1',ASAAS_ENVIRONMENT:'production',
      ASAAS_API_URL:'https://api.asaas.com/v3',PUBLIC_SITE_MODE:'campaign',
      BILLING_SALES_ENABLED:'false',BILLING_UNIT_SALES_ENABLED:'false',
      BILLING_REFUND_ALERTS_ENABLED:'false',BILLING_CUSTOMER_EMAILS_ENABLED:'false'},
    stdio:['ignore','pipe','pipe']
  });
  t.after(async()=>{if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}});
  let output='';
  const address=await new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('exit',code=>reject(Error(`billing exited before listening: ${code}`)));
    child.stdout.on('data',chunk=>{
      output+=String(chunk);
      const match=output.match(/Tarot Ori billing: (http:\/\/127\.0\.0\.1:\d+)/);
      if(match)resolve(match[1]);
    });
  });
  const response=await fetch(address+'/health');
  assert.equal(response.status,200);
  assert.equal((await response.json()).service,'tarot-ori-billing');
  const catalog=await(await fetch(address+'/v1/billing/catalog')).json();
  assert.equal(catalog.version,'commercial-2027-launch-v1');
  assert.equal(catalog.salesOpen,false);
});
