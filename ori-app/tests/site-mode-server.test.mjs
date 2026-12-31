import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';

for(const mode of ['campaign','app'])test(`web server delivers ${mode} at runtime without replacing the LP`,{timeout:15000},async t=>{
  const reservation=net.createServer();
  reservation.listen(0,'127.0.0.1');await once(reservation,'listening');
  const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  const child=spawn(process.execPath,['server.mjs'],{
    cwd:fileURLToPath(new URL('..',import.meta.url)),
    env:{...process.env,HOST:'127.0.0.1',PORT:String(port),PUBLIC_SITE_MODE:mode,
      TRINCA_PREVIEW_PASSWORD:'test-only',TRINCA_PREVIEW_SECRET:'test-only',SUPABASE_URL:'',SUPABASE_SECRET_KEY:'',SUPABASE_SERVICE_ROLE_KEY:''},
    stdio:['ignore','pipe','pipe']
  });
  t.after(async()=>{if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}});
  await new Promise((resolve,reject)=>{
    child.once('error',reject);child.once('exit',code=>reject(Error(`web exited: ${code}`)));
    child.stdout.on('data',chunk=>{if(String(chunk).includes('Tarot Ori:'))resolve();});
  });
  const base=`http://127.0.0.1:${port}`;
  const lp=await fetch(base+'/');assert.equal(lp.status,200);
  assert.doesNotMatch(await lp.text(),/__TAROT_ORI_SITE_MODE__/);
  for(const route of ['/login','/home','/campaign','/index.html']){
    const response=await fetch(base+route);assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    assert.match(await response.text(),new RegExp(`__TAROT_ORI_SITE_MODE__="${mode}"`));
  }
  const access=await fetch(base+'/internal-access',{method:'POST',redirect:'manual',headers:{'content-type':'application/json'},body:JSON.stringify({password:'test-only'})});
  assert.equal(access.status,303);
  const cookie=access.headers.get('set-cookie').split(';')[0];
  const internal=await fetch(base+'/trinca/home',{headers:{cookie}});
  assert.equal(internal.status,200);
  assert.match(await internal.text(),new RegExp(`__TAROT_ORI_SITE_MODE__="${mode}"`));
});
