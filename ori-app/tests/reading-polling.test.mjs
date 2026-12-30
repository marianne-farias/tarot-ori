import test from 'node:test';
import assert from 'node:assert/strict';
import {pollReadingStatus,waitForVisiblePage} from '../src/reading-polling.js';

test('polls lightweight status and downloads the full interpretation only once',async()=>{
  const statuses=['pending','pending','processing','completed'];let full=0;const applied=[];
  await pollReadingStatus({getStatus:async()=>({data:{interpretation_status:statuses.shift()}}),getFull:async()=>{full++;return {data:[{interpretation_status:'completed',interpretation:{synthesis:'Ready'}}]};},apply:row=>applied.push(row),isActive:()=>true,wait:async()=>{},visible:async()=>{}});
  assert.equal(full,1);assert.equal(applied.length,4);assert.equal(applied.at(-1).interpretation.synthesis,'Ready');
});

test('changing account or leaving the reading stops requests',async()=>{
  await pollReadingStatus({getStatus:async()=>assert.fail('request for inactive account'),getFull:async()=>assert.fail(),apply:()=>assert.fail(),isActive:()=>false,visible:async()=>{}});
});

test('hidden tab waits for visibility without querying',async()=>{
  const page=new EventTarget();page.hidden=true;let queried=false;
  const operation=pollReadingStatus({getStatus:async()=>{queried=true;return {data:{interpretation_status:'failed'}};},getFull:async()=>assert.fail(),apply:()=>{},isActive:()=>true,wait:async()=>{},visible:()=>waitForVisiblePage(page)});
  await Promise.resolve();assert.equal(queried,false);
  page.hidden=false;page.dispatchEvent(new Event('visibilitychange'));await operation;assert.equal(queried,true);
});

test('status fetch failure does not trigger full-content retries',async()=>{
  await pollReadingStatus({getStatus:async()=>({error:Error('network')}),getFull:async()=>assert.fail(),apply:()=>assert.fail(),isActive:()=>true,wait:async()=>{},visible:async()=>{}});
});
