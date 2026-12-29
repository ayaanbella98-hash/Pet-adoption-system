import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
const sql=new DatabaseSync(':memory:');
for (const f of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+f,'utf8'));
export const DB={prepare(q){const raw={bind(...params){
 const stmt=sql.prepare(q);
 const args=params.map(p=>p instanceof ArrayBuffer?new Uint8Array(p):p);
 const all=()=>({results:stmt.all(...args)});
 return {first:()=>stmt.get(...args),all,run:()=>({meta:stmt.run(...args)}),batch:()=>stmt.columns().length?all():({meta:stmt.run(...args)})}
}};return {...raw,...raw.bind()}},batch:async entries=>entries.map(e=>e.batch())};
export {sql};
