require('./runtime.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const load=Module._load;
// No live Firebase, Stripe or Vercel access. Exercise the real release engine
// and owner health route with deterministic boundaries.
Module._load=function(name,parent,isMain){
 if(name==='./firebase-admin'||name==='../../../../lib/firebase-admin')return{adminAuth:()=>({listUsers:async()=>({users:[]})}),adminDb:()=>({collection:()=>({limit:()=>({get:async()=>({size:0})})})})};
 if(name==='../../../../lib/owner-access')return{ownerIdentity:async()=>({uid:'owner-test'})};
 if(name==='../../../../lib/stripe-server')return{stripeServer:()=>({products:{list:async()=>({data:[]})}})};
 if(name==='../../../../lib/release-truth')return{resolveReleaseTruth:async r=>({appId:r.appId,state:'UNVERIFIED'})};
 return load.apply(this,arguments);
};
let engine,route,records;
try{
 engine=require('../../src/lib/release-truth.ts');
 route=require('../../src/app/api/owner/health/route.ts');
 records=require('../../src/data/release-truth.ts').releaseTruthRecords;
}finally{Module._load=load;}
const mach=records.find(r=>r.appId==='machzero');
const detected={ok:true,version:mach.recordedWebVersion,source:mach.detectedSource};
const credential='test-only-credential-123456789';
const envKeys=['VERCEL_ACCESS_TOKEN','VERCEL_TEAM_ID'];
async function withFetch(fn){
 const saved=global.fetch;const env=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));
 process.env.VERCEL_ACCESS_TOKEN=credential;delete process.env.VERCEL_TEAM_ID;
 try{await fn();}finally{global.fetch=saved;for(const k of envKeys){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k];}}
}
test('four exact serving aliases and versions are pinned; hub fallback remains protected',()=>{
 const expected={machzero:['v1.4.2','dpl_8DmBiQVDZkBuTx9DQ2mZQvuhhgdp','adf26e90f7e23f9f5d573d9cb39716346ee6c55c'],'rapid-takeoff':['v0.4.0','dpl_3eT8vFpV4eXLVLAWcTSqKCuHNYiB','0441a0e5b5000625c1488c170d58cdf130a35cbd'],'first-bearing':['v3.1.10','dpl_F7hrry4JNzEvJVoX86mVSZn9HGbb','7deaf686732c848e73144b8f9c1c84e3cbb7fb57'],'shadownex-prime':['v2.2.7','dpl_7sibigKRbftb645oLSmUpUez1aaa','53ddfa5cfca8d7c928acbea6ae30e0e384db73be']};
 for(const [id,values] of Object.entries(expected)){const r=records.find(x=>x.appId===id);assert.deepEqual([r.recordedWebVersion,r.recordedDeploymentId,r.recordedGitSha],values);}
 assert.equal(records[0].recordedDeploymentId,'dpl_EX2iaV2cuBdadcb9Mff3waMnWEnj');
});
test('401/403/404 project responses are access gaps, not proof of outage or live status',()=>withFetch(async()=>{
 for(const status of [401,403,404]){
  global.fetch=async()=>new Response(null,{status});
  const result=await engine.fetchVercelProductionSignal(mach);
  assert.equal(result.available,false);assert.equal(result.id,null);
  assert.match(result.reason,/project access not verified/);assert.match(result.reason,new RegExp(String(status)));
  assert.ok(!result.reason.includes(credential));
  const truth=engine.reconcileReleaseTruth(mach,detected,result);
  assert.equal(truth.state,'UNVERIFIED');assert.equal(truth.deploymentVerification,'unavailable');assert.equal(truth.liveVersion,'v1.4.2');
 }
}));
test('deployment access gaps remain unavailable even when project target is readable',()=>withFetch(async()=>{
 global.fetch=async url=>url.includes('/v9/')?Response.json({id:mach.vercelProjectId,targets:{production:{id:mach.recordedDeploymentId}}}):new Response(null,{status:404});
 const result=await engine.fetchVercelProductionSignal(mach);assert.equal(result.available,false);assert.match(result.reason,/deployment access not verified/);
}));
test('matching current production target and Git SHA qualify; mismatched SHA cannot qualify',()=>withFetch(async()=>{
 let sha=mach.recordedGitSha;
 global.fetch=async url=>Response.json(url.includes('/v9/')?{id:mach.vercelProjectId,targets:{production:{id:mach.recordedDeploymentId}}}:{id:mach.recordedDeploymentId,projectId:mach.vercelProjectId,readyState:'READY',meta:{githubCommitSha:sha}});
 assert.equal(engine.reconcileReleaseTruth(mach,detected,await engine.fetchVercelProductionSignal(mach)).state,'LIVE');
 sha='wrong-sha';assert.equal(engine.reconcileReleaseTruth(mach,detected,await engine.fetchVercelProductionSignal(mach)).state,'MISMATCH');
}));
test('repository drift is explicitly distinguished from serving version evidence',()=>{
 const truth=engine.reconcileReleaseTruth(mach,{...detected,version:'v99.0.0'},{available:false,id:null,gitSha:null,createdAt:null});
 assert.equal(truth.state,'MISMATCH');assert.equal(truth.liveVersion,'v1.4.2');assert.ok(truth.issues.some(x=>x.includes('repository drift is not serving-deployment evidence')));
});
test('older passing branch workflow is historical and cannot give the deployed release a green CI attestation',async()=>{
 const saved=global.fetch;
 global.fetch=async url=>Response.json(url.includes('api.github.com')?{workflow_runs:[{status:'completed',conclusion:'success',head_sha:'b846c4050c27dc8dd2fe258bc500347379f2dff9',html_url:'https://github.com/Brett81Ross/cactusbyte-studios/actions/runs/38273018125',created_at:'2026-10-12T00:00:00Z'}]}:{apps:[],status:'PERMANENT_KEYS_STAGED'});
 try{const data=await (await route.GET(new Request('https://local/api/owner/health'))).json();const check=data.systems.find(x=>x.id==='github');assert.equal(check.state,'warn');assert.match(check.summary,/passed; serving release not attested/);assert.match(check.detail,/b846c4050c27/);assert.match(check.detail,/2026-10-12/);assert.match(check.detail,/38273018125/);}finally{global.fetch=saved;}
});
