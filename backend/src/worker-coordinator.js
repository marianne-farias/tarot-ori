export function createWorkerCoordinator({concurrency=5,pollIntervalMs=5000,maxIdleIntervalMs=10000,claim,process,onError=()=>{}}) {
  concurrency=Math.max(1,Math.min(10,Math.floor(Number(concurrency)||5)));
  pollIntervalMs=Math.max(500,Number(pollIntervalMs)||5000);
  maxIdleIntervalMs=Math.max(pollIntervalMs,Number(maxIdleIntervalMs)||10000);
  const interactive=concurrency===1?0:Math.max(1,Math.floor(concurrency*0.8));
  const capacities={interactive,background:concurrency===1?0:concurrency-interactive,all:concurrency===1?1:0};
  const active=new Map();
  let emptyPolls=0;
  function freeSlots(){return Object.fromEntries(Object.entries(capacities).map(([lane,size])=>[lane,size-[...active.values()].filter(task=>task.lane===lane).length]));}
  async function tick(){
    const free=freeSlots();
    if(!Object.values(free).some(n=>n>0))return {claimed:0,full:true,waitMs:0};
    const jobs=await claim(free);
    for(const job of jobs){
      if(!(free[job.lane]>0))throw Error('worker_batch_capacity_exceeded');
      free[job.lane]--;
      const id=job.payload?.job_id;
      if(!id||active.has(id))throw Error('invalid_worker_batch');
      const task={lane:job.lane,promise:null};
      active.set(id,task);
      task.promise=Promise.resolve().then(()=>process(job)).catch(onError).finally(()=>active.delete(id));
    }
    emptyPolls=jobs.length?0:emptyPolls+1;
    return {claimed:jobs.length,full:false,waitMs:active.size?Math.min(2000,pollIntervalMs):Math.min(maxIdleIntervalMs,pollIntervalMs*2**Math.min(3,Math.max(0,emptyPolls-1)))};
  }
  async function wait(delay){
    const tasks=[...active.values()].map(task=>task.promise);
    if(!delay&&tasks.length)return Promise.race(tasks);
    let timer;
    try {await Promise.race([...tasks,new Promise(resolve=>{timer=setTimeout(resolve,delay||pollIntervalMs);})]);}
    finally {clearTimeout(timer);}
  }
  return {tick,wait,drain:()=>Promise.all([...active.values()].map(task=>task.promise)),activeCount:()=>active.size};
}

export function repositoryForClaimedJob(repository,job){
  const claimed=Object.create(repository);
  for(const [method,type] of Object.entries({claimAccountDeleteJob:'account_delete',claimReadingInterpretationJob:'reading_interpretation',claimJourneyQuestionJob:'journey_question',claimJourneyReportJob:'journey_report'})){
    claimed[method]=async()=>job.job_type===type?job.payload:null;
  }
  return claimed;
}
