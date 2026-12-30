import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicCatalogCache} from '../lib/public-catalog-cache.mjs';

test('simultaneous requests share a load, version checks do not redownload unchanged cards',async()=>{
  let clock=0,versions=0,cardLoads=0,id='v1';
  const cache=createPublicCatalogCache({now:()=>clock,loadVersion:async()=>{versions++;return {id,version:id,status:'published'};},loadCards:async()=>{cardLoads++;return [{card_id:'c1',force_text:id}];}});
  const responses=await Promise.all(Array.from({length:50},()=>cache.get()));
  assert.equal(versions,1);assert.equal(cardLoads,1);assert.ok(responses.every(r=>r.etag===responses[0].etag));
  clock=61000;await cache.get();assert.equal(versions,2);assert.equal(cardLoads,1);
  clock=122000;id='v2';const next=await cache.get();assert.equal(cardLoads,2);assert.notEqual(next.etag,responses[0].etag);
  clock=423000;await cache.get();assert.equal(cardLoads,3);
});

test('cached catalog strips fields outside the public editorial contract',async()=>{
  const cache=createPublicCatalogCache({loadVersion:async()=>({id:'v1',status:'published',private_note:'secret'}),loadCards:async()=>[{card_id:'c1',user_id:'private-user',cultural_attributes:{group:'jornada',practice:'Observe.',internal_reference:'secret'}}]});
  const {body}=await cache.get();assert.ok(!body.includes('secret'));assert.ok(!body.includes('private-user'));assert.ok(body.includes('Observe.'));
});

test('failed loads are not cached and the next request can recover',async()=>{
  let attempt=0;
  const cache=createPublicCatalogCache({loadVersion:async()=>{if(!attempt++)throw Error('network');return null;},loadCards:async()=>assert.fail('no published version')});
  await assert.rejects(cache.get(),/network/);
  assert.deepEqual(JSON.parse((await cache.get()).body),{version:null,cards:[]});
});
