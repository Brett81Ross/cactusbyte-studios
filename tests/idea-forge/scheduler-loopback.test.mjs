// Offline HTTP integration: never connects to the fixed production endpoint.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {invoke} from '../../tools/idea-scheduler/worker.mjs';
const env={IDEA_FORGE_SCHEDULER_ENABLED:'true',CRON_SECRET:'synthetic-only-'.repeat(3)};
async function fixture(t,handler){
 const server=createServer(handler);
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve))});
 const local=`http://127.0.0.1:${server.address().port}`;
 const transport=(url,options)=>{
  assert.equal(url,'https://cactusbyte-studios.vercel.app/api/idea-forge/scheduler');
  assert.equal(options.redirect,'manual');
  return fetch(local+'/scheduler',options);
 };
 return {local,transport};
}
test('real loopback HTTP: enabled request sends exact bearer and disabled sends nothing',async t=>{
 const hits=[];
 const {transport}=await fixture(t,(req,res)=>{hits.push({url:req.url,auth:req.headers.authorization,method:req.method});res.writeHead(200);res.end('{}')});
 assert.equal(await invoke({},transport),false);assert.equal(hits.length,0);
 assert.equal(await invoke(env,transport),true);
 assert.deepEqual(hits,[{url:'/scheduler',auth:`Bearer ${env.CRON_SECRET}`,method:'GET'}]);
});
test('real HTTP redirect: target never receives request or bearer',async t=>{
 const hits=[];
 const {transport}=await fixture(t,(req,res)=>{hits.push(req.url);res.writeHead(302,{Location:'/redirect-target'});res.end()});
 await assert.rejects(invoke(env,transport),{message:'Scheduler endpoint unavailable (redirect; HTTP 302)'});
 assert.deepEqual(hits,['/scheduler']);
});
test('real HTTP rate limit: one request, body not leaked or retried',async t=>{
 let hits=0;
 const {transport}=await fixture(t,(req,res)=>{hits++;res.writeHead(429,{'Retry-After':'1'});res.end(env.CRON_SECRET)});
 await assert.rejects(invoke(env,transport),{message:'Scheduler endpoint unavailable (rate limited; HTTP 429)'});
 assert.equal(hits,1);
});
test('real loopback socket failure: sanitized error and single attempt',async t=>{
 let hits=0;
 const {transport}=await fixture(t,(req,res)=>{hits++;req.socket.destroy()});
 await assert.rejects(invoke(env,transport),{message:'Scheduler endpoint unavailable (transport failure)'});
 assert.equal(hits,1);
});
test('real fetch abort: shortened test-only timeout, no retry or secret leakage',async t=>{
 let hits=0;
 const {transport}=await fixture(t,()=>{hits++});
 let attempts=0;
 await assert.rejects(invoke(env,(url,opts)=>{attempts++;return transport(url,{...opts,signal:AbortSignal.timeout(150)})}),{message:'Scheduler endpoint unavailable (timeout)'});
 assert.equal(attempts,1);assert.equal(hits,1);
});
