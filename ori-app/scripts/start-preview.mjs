import {spawn} from 'node:child_process';
import {openSync,closeSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const port=Number(process.env.PORT||4174),url=`http://127.0.0.1:${port}`;
try{const r=await fetch(url);if(r.headers.get('x-tarot-ori')==='1'){console.log(url);process.exit(0);}throw Error('Esta porta está sendo usada por outro serviço.');}catch(e){if(!e.message.includes('fetch failed'))throw e;}
await mkdir(new URL('../.preview/',import.meta.url),{recursive:true});
const log=openSync(new URL('../.preview/server.log',import.meta.url),'a');
const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:String(port)},stdio:['ignore',log,log],detached:true});
child.unref();closeSync(log);
await writeFile(new URL('../.preview/server.pid',import.meta.url),String(child.pid));
console.log(`Prévia iniciada: ${url}`);
