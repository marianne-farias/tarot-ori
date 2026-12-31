import {readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';
const container='ori-subscription-test';
const info=spawnSync('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container],{encoding:'utf8'});
if(info.status!==0||info.stdout.trim()!=='none postgres:16-alpine')throw Error('Expected isolated fixture database');
const migration=readFileSync(new URL('../../supabase/migrations/202612310004_refund_requests.sql',import.meta.url),'utf8');
const emails=readFileSync(new URL('../../supabase/migrations/202612310005_customer_billing_emails.sql',import.meta.url),'utf8');
const tests=readFileSync(new URL('./refunds.sql',import.meta.url),'utf8');
const result=spawnSync('docker',['exec','-i',container,'psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres'],{encoding:'utf8',input:'begin;\n'+migration+'\n'+emails+'\n'+tests+'\nrollback;'});
if(result.status!==0){process.stderr.write(result.stderr);process.exit(result.status||1);}
console.log('Refund SQL passed: ownership, environment, durable receipt, deduplication, lease and late support. Rolled back.');
