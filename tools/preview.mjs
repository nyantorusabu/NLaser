import {createServer} from 'node:http';
import app from '../dist/server/index.js';
const port=Number(process.env.PORT||3000);
createServer(async (req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost:'+port);
  const r=await app.fetch(new Request(url,{method:req.method}));
  res.writeHead(r.status,Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
 }catch {res.writeHead(500);res.end();}
}).listen(port,'0.0.0.0',()=>console.log('RustLaser :'+port));
