// Only imported by the loopback development server. No Supabase requests.
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {SupabaseWorkerRepository} from '../src/supabase-worker.js';
import {OpenAIReadingInterpretationProvider,processReadingInterpretation} from '../src/reading-interpretation.js';
import {fixtureDatabase} from './local-fixture-database.mjs';
const user='10000000-0000-4000-8000-000000000099',running=new Map();
const q=value=>value==null?'null':"'"+String(value).replaceAll("'","''")+"'";
export function prepareLocalReading(sql,readingId){
 if(!/^[0-9a-f-]{36}$/i.test(readingId||''))throw Error('Invalid reading');
 if(running.has(readingId))return running.get(readingId);
 const promise=run(sql,readingId).finally(()=>running.delete(readingId));running.set(readingId,promise);return promise;
}
async function run(sql,readingId){
 if(await fixtureDatabase()==='postgres')throw Error('Sandbox clone required');
 const json=async query=>{const text=await sql(query);return text?JSON.parse(text):null;};
 const job=await json(`with candidate as (select j.id from jobs j join reading_sessions r on r.id=j.subject_id
  where j.job_type='reading_interpretation' and j.subject_id=${q(readingId)} and r.user_id=${q(user)} and r.is_saved
  and j.status='pending' for update of j skip locked limit 1), claimed as (
  update jobs j set status='processing',attempt_count=j.attempt_count+1,execution_token=gen_random_uuid()::text,
  lease_expires_at=now()+interval '15 minutes',updated_at=now() from candidate c where j.id=c.id returning j.*)
  select row_to_json(c) from claimed c;`);
 if(!job)return;
 const repository=new SupabaseWorkerRepository();
 repository.request=async path=>{
  const [table,params]=path.split('?'),search=new URLSearchParams(params);
  if(!['reading_sessions','spreads','reading_positions','consents','spread_positions','cards','diary_entries','catalog_versions'].includes(table))throw Error('Invalid fixture table');
  const columns=search.get('select');if(!/^[a-z_,]+$/.test(columns))throw Error('Invalid columns');
  const filters=[];
  for(const [column,value] of search){
   if(['select','order','limit'].includes(column))continue;
   if(!/^[a-z_]+$/.test(column))throw Error('Invalid filter');
   if(value.startsWith('eq.'))filters.push(`${column}=${q(value.slice(3))}`);
   else if(value.startsWith('lt.'))filters.push(`${column}<${q(value.slice(3))}`);
   else if(value.startsWith('in.(')&&value.endsWith(')'))filters.push(`${column} in (${value.slice(4,-1).split(',').map(q).join(',')})`);
   else throw Error('Unsupported fixture filter');
  }
  const order=search.get('order'),limit=search.get('limit');
  if(order&&!/^[a-z_]+\.(asc|desc)$/.test(order)||limit&&!/^\d+$/.test(limit))throw Error('Invalid fixture sorting');
  return json(`select coalesce(json_agg(row_to_json(t)),'[]'::json) from (select ${columns} from ${table} ${filters.length?'where '+filters.join(' and '):''} ${order?'order by '+order.replace('.',' '):''} ${limit?'limit '+limit:''}) t;`);
 };
 const finish=async({status,interpretation=null,errorCode=null,promptVersion=null})=>sql(`select finish_reading_interpretation_job(${q(job.id)}::uuid,${q(job.execution_token)},${q(status)},${q(interpretation?JSON.stringify(interpretation):null)}::jsonb,${q(errorCode)},${q(promptVersion)});`);
 await sql(`update reading_sessions set interpretation_status='processing' where id=${q(readingId)} and user_id=${q(user)};`);
 try{
  const context=await repository.loadReadingInterpretationContext(readingId);
  const env=parseEnv(await readFile(new URL('../.env',import.meta.url),'utf8'));
  const provider=new OpenAIReadingInterpretationProvider({apiKey:env.OPENAI_API_KEY,model:env.OPENAI_READING_MODEL||env.OPENAI_JOURNEY_MODEL||'gpt-4o-mini'});
  await processReadingInterpretation({...context,provider,save:finish});
  console.log(JSON.stringify({localSandboxReading:'completed',readingId}));
 }catch(error){await finish({status:'failed',errorCode:error.code||'local_reading_failed'});throw error;}
}
