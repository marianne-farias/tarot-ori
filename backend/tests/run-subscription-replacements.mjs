import {readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';
const container='ori-subscription-test';
const info=spawnSync('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container],{encoding:'utf8'});
if(info.status!==0||info.stdout.trim()!=='none postgres:16-alpine')throw Error('Expected isolated fixture database');
const migration=readFileSync(new URL('../../supabase/migrations/202612310003_subscription_replacements.sql',import.meta.url),'utf8');
const priority=readFileSync(new URL('../../supabase/migrations/202612310006_current_subscription_priority.sql',import.meta.url),'utf8');
const tests=readFileSync(new URL('./subscription-replacements.sql',import.meta.url),'utf8');
const result=spawnSync('docker',['exec','-i',container,'psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres'],{encoding:'utf8',input:'begin;\n'+migration+'\n'+priority+'\n'+tests+'\nrollback;'});
if(result.status!==0){process.stderr.write(result.stderr);process.exit(result.status||1);}
console.log('Replacement SQL passed: verified-payment gate, ownership, environment, idempotency and paid coverage preservation. Rolled back.');
