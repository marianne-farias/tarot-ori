import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSiteMode,campaignExperienceActive,loginDestination,siteModeScript} from '../../shared/site-mode.js';

test('app mode overrides an active campaign in the database; campaign mode preserves the restricted experience',()=>{
  const config={status:'active',phase:'retention'};
  assert.equal(campaignExperienceActive({...config,mode:'app'}),false);
  assert.equal(campaignExperienceActive({...config,mode:'campaign'}),true);
  assert.equal(campaignExperienceActive({...config,mode:'campaign',original:true}),false);
  assert.equal(campaignExperienceActive({...config,mode:'app',preview:true}),true);
  assert.equal(campaignExperienceActive({...config,mode:'campaign',status:'paused'}),false);
});

test('first listening and returning login follow the selected experience',()=>{
  for(const mode of ['app','campaign']){
    const campaign=campaignExperienceActive({mode,status:'active',phase:'closing'});
    assert.equal(loginDestination({onboarded:false,campaign}),'listen');
    assert.equal(loginDestination({onboarded:true,campaign}),mode==='app'?'home':'campaign');
  }
  assert.equal(loginDestination({onboarded:true,preview:true}),'campaign');
  assert.equal(loginDestination({onboarded:true,next:'/profile'}),'profile');
  assert.equal(loginDestination({onboarded:false,next:'/profile'}),'listen');
  assert.equal(loginDestination({onboarded:true,campaign:true,next:'/profile'}),'campaign');
  for(const next of ['https://attacker.test','//attacker.test','/trinca','/profile/unsafe'])assert.equal(loginDestination({onboarded:true,next}),'home');
});

test('runtime mode contains only a recognized server value',()=>{
  assert.equal(normalizeSiteMode(' APP '),'app');
  assert.equal(normalizeSiteMode('unknown'),'capture');
  assert.equal(normalizeSiteMode(undefined),'capture');
  assert.equal(siteModeScript('</script><script>alert(1)'),'<script>window.__TAROT_ORI_SITE_MODE__="capture";</script>');
});
