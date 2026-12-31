import {readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';
const container='ori-subscription-test';
const info=spawnSync('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container],{encoding:'utf8'});
if(info.status!==0||info.stdout.trim()!=='none postgres:16-alpine')throw Error('Expected isolated disposable DB');
const migrations=['202611170001_initial_schema','202612100006_asaas_billing','202612110002_asaas_subscription_link',
 '202612070001_campaign_mode','202612070002_campaign_participants','202611260003_journey_ai_consent','202612170006_fix_journey_local_day_ambiguity',
 '202612190004_campaign_daily_reading_gate','202612300002_billing_environment_isolation','202612170003_reading_ai_interpretation',
 '202612280001_reading_prompt_foundation','202612300003_commercial_benefit_usage','202612300005_commercial_benefit_snapshot','202612300006_subscription_lifecycle'];
const files=['./billing-environment.bootstrap.sql',...migrations.map(n=>`../../supabase/migrations/${n}.sql`),'./subscription-lifecycle.sql'];
const sql=files.map(f=>readFileSync(new URL(f,import.meta.url),'utf8')).join('\n');
const result=spawnSync('docker',['exec','-i',container,'psql','-X','-q','-v','ON_ERROR_STOP=1','--single-transaction','-U','postgres'],{input:sql,encoding:'utf8',maxBuffer:4000000});
process.stdout.write(result.stdout);if(result.status!==0)process.stderr.write(result.stderr);process.exit(result.status??1);
