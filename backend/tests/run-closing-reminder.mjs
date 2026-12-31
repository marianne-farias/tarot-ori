import {readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';
const container='ori-subscription-test';
const check=spawnSync('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container],{encoding:'utf8'});
if(check.status!==0||check.stdout.trim()!=='none postgres:16-alpine')throw Error('Expected isolated fixture DB');
// auth.users is a minimal fixture; add metadata only inside the rollback transaction.
const prefix="begin;alter table auth.users add column if not exists last_sign_in_at timestamptz;alter table auth.users add column if not exists deleted_at timestamptz;alter table auth.users add column if not exists banned_until timestamptz;alter table auth.users add column if not exists raw_user_meta_data jsonb default '{}';\n";
const sql=prefix+readFileSync(new URL('../../supabase/migrations/202612310001_campaign_closing_reminder.sql',import.meta.url),'utf8')+'\n'+readFileSync(new URL('./campaign-closing-reminder.sql',import.meta.url),'utf8')+'\nrollback;';
const result=spawnSync('docker',['exec','-i',container,'psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres'],{input:sql,encoding:'utf8'});
if(result.status!==0){process.stderr.write(result.stderr);process.exit(result.status||1);}
console.log('Closing reminder SQL: audience, date/role gates, deduplication, completion recheck and uncertain delivery pause passed. Rolled back.');
