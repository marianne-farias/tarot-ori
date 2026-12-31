import {readFile} from 'node:fs/promises';
export async function fixtureDatabase(){
 let active;
 try{active=JSON.parse(await readFile(new URL('../../.tmp-doc-review/asaas-webhook/active-database.json',import.meta.url),'utf8'));}
 catch(error){if(error.code==='ENOENT')return 'postgres';throw error;}
 if(active.environment!=='sandbox'||!/^ori_sandbox_reading_\d+$/.test(active.database))throw Error('Invalid isolated Sandbox database');
 return active.database;
}
