import {readFileSync} from 'node:fs';
import {spawnSync,spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const c='ori-benefit-test';
const info=spawnSync('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',c],{encoding:'utf8'});
assert.equal(info.stdout.trim(),'none postgres:16-alpine');
const args=['exec','-i',c,'psql','-X','-q','-v','ON_ERROR_STOP=1','-U','postgres'];
const setup=spawnSync('docker',args,{input:readFileSync(new URL('./benefit-capacity.sql',import.meta.url),'utf8'),encoding:'utf8'});
assert.equal(setup.status,0,setup.stderr);
function run(n){return new Promise(resolve=>{
 const p=spawn('docker',args);let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);
 p.on('close',code=>resolve({code,out,err}));
 p.stdin.end(`begin; set test.commercial_now='2027-02-15 12:00-03'; select public.reserve_commercial_benefit('10000000-0000-4000-8000-000000000001','spread:ori-mirror','race-${n}','reading','30000000-0000-4000-8000-00000000000${n}'); select pg_sleep(0.15); commit;`);
});}
const results=await Promise.all([run(2),run(3),run(4)]);
assert.equal(results.filter(x=>x.code===0).length,1,JSON.stringify(results));
assert.equal(results.filter(x=>x.err.includes('benefit_not_available')).length,2,JSON.stringify(results));
process.stdout.write('Concurrent requests: exactly one claimed the last of two monthly uses.\n');
