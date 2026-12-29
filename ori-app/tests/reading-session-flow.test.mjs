import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareReadingSession} from '../src/reading-session-flow.js';

test('campaign preview joins before creating and tagging the seven-card session',async()=>{
  const events=[];
  const draft={spread:'ori-journey',campaignSlug:'jornada-2027-preview'};
  await prepareReadingSession({draft,
    enroll:async slug=>{events.push(['join',slug]);return true;},
    create:async()=>{events.push(['create']);return {data:[{session_id:'session-1',total:7}]};},
    tag:async(id,slug)=>{events.push(['tag',id,slug]);return {};},
    persist:()=>events.push(['persist'])
  });
  assert.deepEqual(events,[['join','jornada-2027-preview'],['create'],['persist'],['tag','session-1','jornada-2027-preview'],['persist']]);
  assert.equal(draft.serverTotal,7);
  assert.equal(draft.campaignTagged,true);
});

test('failed enrollment does not create an orphan reading',async()=>{
  let created=false;
  await assert.rejects(prepareReadingSession({draft:{campaignSlug:'jornada-2027-preview'},
    enroll:async()=>false,create:async()=>{created=true;},tag:async()=>{},persist:()=>{}
  }),{code:'P0005'});
  assert.equal(created,false);
});

test('retry after P0005 tags the original session instead of drawing new cards',async()=>{
  const draft={campaignSlug:'jornada-2027-preview'};
  let creates=0,tags=0,persists=0;
  const dependencies={draft,enroll:async()=>true,
    create:async()=>{creates++;return {data:[{session_id:'original-session',total:7}]};},
    tag:async id=>{tags++;assert.equal(id,'original-session');return tags===1?{error:Object.assign(Error('campaign_participant_required'),{code:'P0005'})}:{};},
    persist:()=>persists++
  };
  await assert.rejects(prepareReadingSession(dependencies),{code:'P0005'});
  assert.equal(draft.serverSessionId,'original-session');
  assert.equal(persists,1);
  await prepareReadingSession(dependencies);
  assert.equal(creates,1);
  assert.equal(tags,2);
  assert.equal(draft.campaignTagged,true);
});

test('a regular reading does not enroll in a campaign',async()=>{
  const draft={spread:'ori-journey'};
  await prepareReadingSession({draft,enroll:async()=>assert.fail('unexpected enrollment'),
    create:async()=>({data:{session_id:'regular-session',total:7}}),
    tag:async()=>assert.fail('unexpected campaign tag'),persist:()=>{}
  });
  assert.equal(draft.serverSessionId,'regular-session');
});
