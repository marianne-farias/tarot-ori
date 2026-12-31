import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const container='ori-benefit-test';
const info=spawnSync('docker',['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container],{encoding:'utf8'});
if(info.status!==0||info.stdout.trim()!=='none postgres:16-alpine') throw new Error('Expected disposable database without network');
const migrations=['202611170001_initial_schema','202611170003_reading_rpc','202612080005_fix_per_card_orientation',
 '202611260003_journey_ai_consent','202611260005_journey_worker_jobs','202612070001_campaign_mode','202612070002_campaign_participants',
 '202612100005_journey_reports_pipeline','202612130005_journey_derivative_invalidation','202612170003_reading_ai_interpretation',
 '202612170004_campaign_journey_cadence','202612190004_campaign_daily_reading_gate','202612280001_reading_prompt_foundation',
 '202612300003_commercial_benefit_usage','202612300004_commercial_admission','202612300005_commercial_benefit_snapshot'];
const files=['./billing-environment.bootstrap.sql',...migrations.map(n=>`../../supabase/migrations/${n}.sql`),'./benefit-usage.sql'];
const sql=files.map(f=>readFileSync(new URL(f,import.meta.url),'utf8')+(f.includes('202611170001_')?'\ncreate schema extensions; alter extension pgcrypto set schema extensions;':'')).join('\n');
const result=spawnSync('docker',['exec','-i',container,'psql','-X','-q','-v','ON_ERROR_STOP=1','--single-transaction','-U','postgres'],{input:sql,encoding:'utf8',maxBuffer:4000000});
process.stdout.write(result.stdout); if(result.status!==0)process.stderr.write(result.stderr);process.exit(result.status??1);
