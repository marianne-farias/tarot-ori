import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkerCoordinator,repositoryForClaimedJob} from '../src/worker-coordinator.js';
import {runWorkerOnce} from '../src/worker.mjs';

test('five idle slots issue one batch request per poll, with bounded idle backoff',async()=>{
  const requests=[];
  const c=createWorkerCoordinator({concurrency:5,claim:async slots=>{requests.push(slots);return [];},process:async()=>{}});
  assert.equal((await c.tick()).waitMs,5000);
  assert.equal((await c.tick()).waitMs,10000);
  assert.equal((await c.tick()).waitMs,10000);
  assert.equal(requests.length,3);
  assert.deepEqual(requests[0],{interactive:4,background:1,all:0});
});

test('concurrency stays at five and a full worker does not poll the database',async()=>{
  const release=[];let requests=0,processing=0,peak=0;
  const jobs=Array.from({length:5},(_,i)=>({job_type:i===4?'journey_report':'reading_interpretation',lane:i===4?'background':'interactive',payload:{job_id:`job-${i}`}}));
  const c=createWorkerCoordinator({concurrency:5,claim:async()=>{requests++;return jobs;},process:async()=>{
    processing++;peak=Math.max(peak,processing);await new Promise(resolve=>release.push(resolve));processing--;
  }});
  assert.equal((await c.tick()).claimed,5);
  assert.equal(c.activeCount(),5);
  assert.equal((await c.tick()).full,true);
  assert.equal(requests,1);
  assert.equal(peak,5);
  release.forEach(resolve=>resolve());await c.drain();
  assert.equal(c.activeCount(),0);
});

test('a single-slot worker can claim all job types without starving background work',async()=>{
  let requested;
  const c=createWorkerCoordinator({concurrency:1,claim:async slots=>{requested=slots;return [];},process:async()=>{}});
  await c.tick();assert.deepEqual(requested,{interactive:0,background:0,all:1});
});

test('preclaimed jobs reuse execution tokens without a second network claim',async()=>{
  let finished;
  const repo={claimAccountDeleteJob:async()=>assert.fail('extra claim'),deleteAuthUser:async()=>{},finishAccountDeleteJob:async result=>{finished=result;}};
  const job={job_type:'account_delete',lane:'background',payload:{job_id:'j1',user_id:'u1',execution_token:'original-token'}};
  const result=await runWorkerOnce({repository:repositoryForClaimedJob(repo,job),lane:job.lane});
  assert.equal(result.status,'account_deleted');
  assert.equal(finished.executionToken,'original-token');
});

test('processing failures release capacity and preserve error reporting',async()=>{
  const errors=[];
  const c=createWorkerCoordinator({concurrency:1,claim:async()=>[{lane:'all',payload:{job_id:'failed-job'}}],process:async()=>{throw Error('failed');},onError:error=>errors.push(error.message)});
  await c.tick();await c.drain();assert.equal(c.activeCount(),0);assert.deepEqual(errors,['failed']);
});
