import {readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';
const container='ori-subscription-test';
const inspect=spawnSync('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container],{encoding:'utf8'});
if(inspect.status!==0||inspect.stdout.trim()!=='none postgres:16-alpine')throw Error('Expected isolated fixture database');
const exists=spawnSync('docker',['exec',container,'psql','-XAt','-U','postgres','-c',"select to_regclass('public.unit_purchase_orders') is not null"],{encoding:'utf8'});
const migration=exists.stdout.trim()==='t'?'':readFileSync(new URL('../../supabase/migrations/202612300007_unit_purchases.sql',import.meta.url),'utf8');
const sql='begin;\n'+migration+'\n'+readFileSync(new URL('./unit-purchases.sql',import.meta.url),'utf8')+'\nrollback;';
const result=spawnSync('docker',['exec','-i',container,'psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres'],{encoding:'utf8',input:sql});
if(result.status!==0){process.stderr.write(result.stderr);process.exit(result.status||1);}
console.log('Unit SQL checks passed: exact payment, idempotency, retry, reread, dispute, refund, Sandbox isolation. Transaction rolled back.');
