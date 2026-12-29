import http from 'node:http';
import {DB} from './local-db.mjs';
import worker from './dist/server/index.js';
const port=Number(process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:process.env.PORT||5173);
http.createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const origin=req.headers.origin||'http://'+req.headers.host;
  const r=await worker.fetch(new Request(origin+req.url,{headers:req.headers,method:req.method,body:chunks.length?Buffer.concat(chunks):undefined}),{DB});
  res.writeHead(r.status,Object.fromEntries(r.headers.entries()));res.end(Buffer.from(await r.arrayBuffer()));
 }catch{res.writeHead(500);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('Local preview ready on '+port));
