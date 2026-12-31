// Explicit integration test: a clone of the isolated Docker fixture, never Supabase.
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import assert from 'node:assert/strict';
import {mvpSpreads} from '../../shared/catalog.js';
import {oraculoEditorialCards as mvpCards} from '../../shared/oraculo-editorial-cards.js';
import {SupabaseWorkerRepository} from '../src/supabase-worker.js';
import {OpenAIReadingInterpretationProvider,processReadingInterpretation} from '../src/reading-interpretation.js';
const container='ori-subscription-test',user='10000000-0000-4000-8000-000000000099';
const database=`ori_sandbox_reading_${Date.now()}`;
const prepareUI=process.argv.includes('--prepare-ui');
const q=value=>value==null?'null':"'"+String(value).replaceAll("'","''")+"'";
async function docker(args,input){return new Promise((resolve,reject)=>{
 const child=spawn('docker',args);let out='',err='';child.stdout.on('data',v=>out+=v);child.stderr.on('data',v=>err+=v);
 child.on('error',reject);child.on('close',code=>code?reject(Error(err)):resolve(out.trim()));child.stdin.end(input);
});}
async function sql(query){return docker(['exec','-i',container,'psql','-XqtA','-v','ON_ERROR_STOP=1','-U','postgres','-d',database],query);}
async function json(query){return JSON.parse(await sql(query));}
const migration=name=>readFile(new URL(`../../supabase/migrations/${name}.sql`,import.meta.url),'utf8');
assert.equal(await docker(['inspect','--format','{{.HostConfig.NetworkMode}} {{.Config.Image}}',container]),'none postgres:16-alpine');
await docker(['exec',container,'createdb','-U','postgres','-T','postgres',database]);
console.log('Created isolated Sandbox reading clone.');
await sql('alter table public.jobs add column if not exists lease_expires_at timestamptz, add column if not exists execution_token text;');
await sql(await migration('202612080005_fix_per_card_orientation'));
await sql(await migration('202612080003_fix_reveal_reading_position_ambiguity'));
const admission=await migration('202612300004_commercial_admission');
await sql('alter function public.create_reading_session(text,text) rename to create_reading_session_before_commerce;\n'+
 admission.slice(admission.indexOf('create or replace function public.create_reading_session('),admission.indexOf('\nrevoke all on function public.commercial_journey_sources')));
// Test-only resolver in this disposable clone. Production SQL still rejects Sandbox grants.
const resolver=await sql("select pg_get_functiondef('public.resolve_commercial_benefit(uuid,text,uuid)'::regprocedure)");
assert.ok(resolver.includes("g.billing_environment='production'"));
await sql(resolver.replace("g.billing_environment='production'","g.billing_environment='sandbox'"));
const catalog='20000000-0000-4000-8000-000000000099';
const keysBySpread={daily:['ori-comprehension'],'quick-listening':['deep-listening'],'past-present-path':['past','present','path'],
 'ori-mirror':['visible-self','unseen-self','welcoming','transformation','continuation'],
 'ori-cross':['center','influence','movement','support','teaching'],
 'ori-journey':['where-i-am','leaving','learning','birth','strength','next-step','purpose'],
 'four-elements':['ile','omi','ina','emi','ori'],
 'conversation-with-ori':['moment','root','emotion','action','consciousness','challenge','learning','calling','integration']};
await sql(`insert into catalog_versions(id,version,status,published_at) values(${q(catalog)},'sandbox-current-oracle','published',now());\n`+
 mvpCards.map((c,i)=>`insert into cards(catalog_version_id,card_id,number,official_name,cycle,editorial_title,keywords,force_text,reversed_text,cultural_attributes,art_path,editorial_status) values(${q(catalog)},${q(c.id)},${i+1},${q(c.name)},${q(c.cycle||c.group)},${q(c.name)},${q(JSON.stringify(c.keywords))}::jsonb,${q(c.text)},${q(c.reversed)},${q(JSON.stringify({group:c.group,group_name:c.groupName,reflection_question:c.question}))}::jsonb,${q(c.image)},'approved');`).join('\n')+
 mvpSpreads.map(spread=>`\ninsert into spreads(catalog_version_id,spread_id,name,purpose,occasion,offer,example_question,practice,count,sequential) values(${q(catalog)},${q(spread.id)},${q(spread.name)},${q(spread.purpose)},${q(spread.whenToUse)},'Sandbox',${q(spread.exampleQuestion)},${q(spread.practice)},${spread.count},${!!spread.sequential});\n`+
 spread.positions.map((label,i)=>`insert into spread_positions values(${q(catalog)},${q(spread.id)},${i+1},${q(keysBySpread[spread.id][i])},${q(label)});`).join('\n')).join('\n'));
if(prepareUI){
 await mkdir('.tmp-doc-review/asaas-webhook',{recursive:true});
 await writeFile('.tmp-doc-review/asaas-webhook/active-database.json',JSON.stringify({database,environment:'sandbox'}));
 console.log(JSON.stringify({database,readyForLocalApp:true,productionChanged:false}));
 process.exit(0);
}
const auth=`set request.jwt.claim.sub=${q(user)};\n`;
const created=await json(auth+"select row_to_json(r) from create_reading_session('ori-mirror','Como reconhecer meus limites e seguir com mais clareza?') r;");
const readingId=created.session_id;
assert.equal(created.total,5);
const state=()=>json(`select json_build_object('usageCount',count(*),'status',min(status)) from commercial_benefit_usage where subject_id=${q(readingId)};`);
assert.deepEqual(await state(),{usageCount:1,status:'reserved'});
for(let i=1;i<=5;i++)await sql(auth+`select * from reveal_reading_position(${q(readingId)},${i});`);
await sql(auth+`select * from set_reading_saved(${q(readingId)},true);`);
// Restrict the clone queue to this test subject; all other fixture jobs stay untouched.
await sql(`update jobs set status='completed' where job_type='reading_interpretation' and subject_id<>${q(readingId)} and status in ('pending','processing');`);
const repository=new SupabaseWorkerRepository();
repository.request=async path=>{
 const [table,params]=path.split('?'),search=new URLSearchParams(params);
 assert.ok(['reading_sessions','spreads','reading_positions','consents','spread_positions','cards','diary_entries','catalog_versions'].includes(table));
 const columns=search.get('select');assert.match(columns,/^[a-z_,]+$/);
 const filters=[];
 for(const [column,value] of search){
  if(['select','order','limit'].includes(column))continue;
  assert.match(column,/^[a-z_]+$/);
  if(value.startsWith('eq.'))filters.push(`${column}=${q(value.slice(3))}`);
  else if(value.startsWith('lt.'))filters.push(`${column}<${q(value.slice(3))}`);
  else if(value.startsWith('in.(')&&value.endsWith(')'))filters.push(`${column} in (${value.slice(4,-1).split(',').map(q).join(',')})`);
  else throw Error('Unsupported local filter');
 }
 const order=search.get('order'),limit=search.get('limit');
 if(order)assert.match(order,/^[a-z_]+\.(asc|desc)$/);if(limit)assert.match(limit,/^\d+$/);
 return json(`select coalesce(json_agg(row_to_json(t)),'[]'::json) from (select ${columns} from ${table} ${filters.length?'where '+filters.join(' and '):''} ${order?'order by '+order.replace('.',' '):''} ${limit?'limit '+limit:''}) t;`);
};
repository.rpc=async(name,args)=>{
 if(name==='claim_reading_interpretation_job')return json(`select coalesce(json_agg(row_to_json(t)),'[]'::json) from claim_reading_interpretation_job('sandbox-local') t;`);
 assert.equal(name,'finish_reading_interpretation_job');
 await sql(`select finish_reading_interpretation_job(${q(args.p_job_id)}::uuid,${q(args.p_execution_token)},${q(args.p_status)},${q(args.p_interpretation?JSON.stringify(args.p_interpretation):null)}::jsonb,${q(args.p_error_code)},${q(args.p_prompt_version)});`);
};
let job=await repository.claimReadingInterpretationJob('sandbox-local');assert.equal(job.reading_id,readingId);
await repository.finishReadingInterpretationJob({jobId:job.job_id,executionToken:job.execution_token,status:'failed',errorCode:'sandbox_test_transient_failure'});
assert.deepEqual(await state(),{usageCount:1,status:'retryable'});
const resumed=await json(auth+"select row_to_json(r) from create_reading_session('ori-mirror',null) r;");
assert.equal(resumed.session_id,readingId);
await sql(auth+`select * from set_reading_saved(${q(readingId)},true);`);
job=await repository.claimReadingInterpretationJob('sandbox-local');assert.equal(job.reading_id,readingId);
const context=await repository.loadReadingInterpretationContext(readingId);
const env=parseEnv(await readFile(new URL('../.env',import.meta.url),'utf8'));
const provider=new OpenAIReadingInterpretationProvider({apiKey:env.OPENAI_API_KEY,model:env.OPENAI_READING_MODEL||env.OPENAI_JOURNEY_MODEL||'gpt-4o-mini'});
console.log('Generating one real reading with fictitious context; no production account data.');
const started=Date.now();
const result=await processReadingInterpretation({...context,provider,save:args=>repository.finishReadingInterpretationJob({jobId:job.job_id,executionToken:job.execution_token,...args})});
assert.deepEqual(await state(),{usageCount:1,status:'consumed'});
const reread=await json(`select resolve_commercial_benefit(${q(user)},'spread:ori-mirror',${q(readingId)})`);
assert.equal(reread.source,'existing_content');
const balance=await json(`select resolve_commercial_benefit(${q(user)},'spread:ori-mirror')`);assert.equal(balance.allowed,false);
const report={database,readingId,environment:'sandbox',paymentOrderId:'fefe76f2-5afe-49df-935b-dc20e1a77271',cardCount:context.cards.length,generationSeconds:Math.round((Date.now()-started)/1000),failedAttemptPreservedUse:true,retryReusedReading:true,usageCount:1,usageStatus:'consumed',rereadWithoutNewCharge:true,remaining:balance.remaining,interpretation:result.interpretation};
await mkdir('.tmp-doc-review/asaas-webhook',{recursive:true});
await writeFile('.tmp-doc-review/asaas-webhook/reading-result.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,interpretation:undefined}));
