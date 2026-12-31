import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {benefitRules} from '../src/billing-benefits.js';
test('approved benefit matrix matches the server SQL including two special spreads per calendar month',()=>{
 const sql=readFileSync(new URL('../../supabase/migrations/202612300003_commercial_benefit_usage.sql',import.meta.url),'utf8');
 const rows=[...sql.matchAll(/\('([^']+)','([^']+)','(spread|journey)','([^']+)',(\d+),(\d+),'([^']+)'\)/g)];
 assert.equal(rows.length,14);
 for(const [,productCode,feature,kind,period,limit,free,plans]of rows){
  const rule=benefitRules.find(x=>x.productCode===productCode);
  assert.deepEqual(rule,{productCode,feature,kind,period,includedLimit:Number(limit),freeLimit:Number(free),plans:JSON.parse(plans)});
 }
 assert.ok(benefitRules.filter(x=>x.kind==='spread'&&x.productCode!=='spread:daily').every(x=>x.includedLimit===2&&x.period==='month'));
});
