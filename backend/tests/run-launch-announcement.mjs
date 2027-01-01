import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const container='ori-subscription-test';
const info=spawnSync('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container],{encoding:'utf8'});
if(info.status!==0||info.stdout.trim()!=='none postgres:16-alpine')throw Error('Expected isolated fixture database');
const migration=readFileSync(new URL('../../supabase/migrations/202612310007_launch_announcement.sql',import.meta.url),'utf8');
const reschedule=readFileSync(new URL('../../supabase/migrations/202701010001_reschedule_launch_announcement.sql',import.meta.url),'utf8');
const tests=readFileSync(new URL('./launch-announcement.sql',import.meta.url),'utf8');
const fixtureSchema=tests.slice(0,tests.indexOf('delete from public.waitlist_leads;'));
const result=spawnSync('docker',['exec','-i',container,'psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres'],{encoding:'utf8',input:'begin;\n'+fixtureSchema+'\n'+migration+'\n'+reschedule+'\n'+tests+'\nrollback;'});
if(result.status!==0){process.stderr.write(result.stderr);process.exit(result.status||1);}
console.log('Launch SQL passed: audience, normalized uniqueness, frozen snapshot, private queue, claim fencing and uncertain stop. Rolled back.');
