import test from 'node:test';
import assert from 'node:assert/strict';
import {buildReadingInterpretationPrompt,READING_INTERPRETATION_PROMPT_VERSION} from '../src/reading-interpretation.js';

const card={cardId:'jornada-01',position:1,positionId:'where-i-am',positionKey:'where-i-am',positionName:'Onde estou',name:'A Semente',orientation:'upright',meaning:'Possibilidades em desenvolvimento.'};
const spread={id:'ori-journey',name:'Jornada do Ori',positions:['Onde estou']};

test('closing reading receives its year-end context and the authorized intention',()=>{
  const intention='Fechamento de 2026: o que esta travessia me convida a reconhecer? Minha intenção para 2027: cultivar presença.';
  const result=buildReadingInterpretationPrompt({reading:{id:'closing-session',intention},spread,cards:[card]});
  assert.equal(result.context.question,intention);
  assert.equal(result.context.campaign_closing.year_ending,2026);
  assert.equal(result.context.campaign_closing.year_starting,2027);
  assert.match(result.context.campaign_closing.guidance,/sete posições/);
  assert.equal(result.context.previousReflectionsAuthorized,false);
  assert.deepEqual(result.context.previousReflections,[]);
  assert.equal(READING_INTERPRETATION_PROMPT_VERSION,'reading-interpretation-v11');
});

test('a regular Journey reading does not receive a campaign closing context',()=>{
  const result=buildReadingInterpretationPrompt({reading:{id:'regular-session',intention:'O que preciso aprender?'},spread,cards:[card]});
  assert.equal(result.context.campaign_closing,undefined);
});
