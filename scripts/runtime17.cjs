const {Miniflare}=require('miniflare'),assert=require('node:assert/strict');
(async()=>{let calls=0;for(const flag of ['false','true']){
const mf=new Miniflare({workers:[{modules:true,scriptPath:'tools/idea-scheduler/worker.mjs',compatibilityDate:'2026-01-01',bindings:{IDEA_FORGE_SCHEDULER_ENABLED:flag,CRON_SECRET:'q'.repeat(40)},outboundService:async req=>{console.log(req.url);assert.equal(req.url,'https://cactusbyte-studios.vercel.app/api/idea-forge/scheduler');calls++;return new Response("ok")}}]});
try{console.log(await (await mf.getWorker()).scheduled({cron:'0 */6 * * *',scheduledTime:Date.now()}));await new Promise(r=>setTimeout(r,500));assert.equal(calls,Number(flag==='true'));console.log('PASS',flag,calls)}finally{await mf.dispose()}}})()
