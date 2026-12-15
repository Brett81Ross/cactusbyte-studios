import test from 'node:test';import assert from 'node:assert/strict';import {invoke} from '../../tools/idea-scheduler/worker.mjs';
test('scheduler defaults off',async()=>assert.equal(await invoke({},()=>assert.fail()),false));
test('scheduler uses fixed endpoint and bearer',async()=>assert.equal(await invoke({IDEA_FORGE_SCHEDULER_ENABLED:'true',CRON_SECRET:'x'.repeat(32)},async(u,o)=>{assert.equal(new URL(u).hostname,'cactusbyte-studios.vercel.app');assert.equal(o.headers.Authorization,'Bearer '+'x'.repeat(32));return new Response('{}')}),true));
test('scheduler rejects redirects without forwarding credentials',async()=>{let calls=0;await assert.rejects(invoke({IDEA_FORGE_SCHEDULER_ENABLED:'true',CRON_SECRET:'x'.repeat(32)},async(u,o)=>{calls++;assert.equal(o.redirect,'manual');return new Response(null,{status:302,headers:{Location:'https://example.com'}})}),/unavailable/);assert.equal(calls,1)});
test('scheduled event registers exactly one invocation with waitUntil',async()=>{const {default:worker}=await import('../../tools/idea-scheduler/worker.mjs');let registered=0;let pending;await worker.scheduled({}, {}, {waitUntil(p){registered++;pending=p}});assert.equal(registered,1);assert.equal(await pending,false)});
test('short secret and HTTP failures fail closed',async()=>{assert.equal(await invoke({IDEA_FORGE_SCHEDULER_ENABLED:'true',CRON_SECRET:'short'},()=>assert.fail()),false);await assert.rejects(invoke({IDEA_FORGE_SCHEDULER_ENABLED:'true',CRON_SECRET:'x'.repeat(32)},async()=>new Response(null,{status:503})),/unavailable/)});
test('Worker rejects redirects without forwarding credentials',async()=>{
 await assert.rejects(invoke({IDEA_FORGE_SCHEDULER_ENABLED:'true',CRON_SECRET:'z'.repeat(40)},async (_,options)=>{
  assert.equal(options.redirect,'manual');
  return new Response(null,{status:302,headers:{Location:'https://example.invalid'}});
 }),/Scheduler endpoint unavailable/);
});

import worker from '../../tools/idea-scheduler/worker.mjs';
const enabled = {IDEA_FORGE_SCHEDULER_ENABLED:'true',CRON_SECRET:'s'.repeat(40)};
test('disabled, invalid flag and missing or short secret never call transport', async()=>{
 for(const env of [{}, {...enabled, IDEA_FORGE_SCHEDULER_ENABLED:'false'}, {...enabled, IDEA_FORGE_SCHEDULER_ENABLED:true}, {...enabled,CRON_SECRET:undefined}, {...enabled,CRON_SECRET:'short'}, {...enabled,CRON_SECRET:123}]) {
  assert.equal(await invoke(env,()=>assert.fail('unexpected network call')),false);
 }
});
for(const [status,category] of [[301,'redirect'],[307,'redirect'],[401,'authorization or disabled'],[403,'authorization or disabled'],[429,'rate limited'],[503,'HTTP failure']]){
 test(`HTTP ${status} fails once with safe diagnostic`,async()=>{
  let calls=0;
  await assert.rejects(invoke(enabled,async()=>{calls++;return new Response('PRIVATE RESPONSE '+enabled.CRON_SECRET,{status});}),err=>{
   assert.equal(err.message,`Scheduler endpoint unavailable (${category}; HTTP ${status})`);return true;
  });assert.equal(calls,1);
 });
}
for(const [name,category] of [['TimeoutError','timeout'],['AbortError','timeout'],['TypeError','transport failure']]){
 test(`${name} redacted and never retried`,async()=>{
  let calls=0;
  await assert.rejects(invoke(enabled,async(_,options)=>{calls++;assert.ok(options.signal instanceof AbortSignal);assert.equal(options.signal.aborted,false);throw Object.assign(new Error('private '+enabled.CRON_SECRET),{name});}),{message:`Scheduler endpoint unavailable (${category})`});assert.equal(calls,1);
 });
}
test('scheduled disabled handler attaches lifetime promise without contacting production',async()=>{
 let pending;await worker.scheduled({}, {}, {waitUntil(promise){pending=promise;}});assert.ok(pending instanceof Promise);assert.equal(await pending,false);
});
