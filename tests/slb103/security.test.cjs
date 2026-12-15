require('./runtime.cjs');
const {test}=require('node:test');const assert=require('node:assert/strict');
const Module=require('node:module');
const {reconcileReleaseTruth,fetchVercelProductionSignal,vercelVerificationConfig,resolveReleaseTruth}=require('../../src/lib/release-truth.ts');
const {summarizeEntitlements}=require('../../src/lib/entitlement-analytics.ts');
const {validateEnvelope,signByteLink,verifyByteLink,byteLinkId}=require('../../src/lib/bytelink-security.ts');
const {releaseTruthRecords}=require('../../src/data/release-truth.ts');
const record=releaseTruthRecords[0],now=Date.now(),key='a'.repeat(40);
const envelope=()=>({protocol:'ByteLink',protocolVersion:'1.0',messageId:'12345678-1234-1234-1234-123456789012',sourceApp:'cactusbyte-studios',destinationApp:'machzero',contentType:'text.note',permissions:['user:send'],timestamp:new Date().toISOString(),payload:{text:'hello'}});
test('approved v1.7.0 fallback remains pinned',()=>{assert.equal(record.recordedWebVersion,'v1.7.0');assert.equal(record.recordedDeploymentId,'dpl_EX2iaV2cuBdadcb9Mff3waMnWEnj');assert.equal(record.recordedGitSha,undefined);});
test('Release Truth requires matching live and deployment signals',()=>{
 const deployed={available:true,id:record.recordedDeploymentId,gitSha:null,createdAt:now};
 const detected={ok:true,version:'v1.7.0',source:record.detectedSource};
 assert.equal(reconcileReleaseTruth(record,detected,deployed).state,'LIVE');
 assert.equal(reconcileReleaseTruth(record,{...detected,ok:false},deployed).state,'UNVERIFIED');
 assert.equal(reconcileReleaseTruth(record,detected,{...deployed,id:'dpl_other'}).state,'MISMATCH');
 assert.equal(reconcileReleaseTruth({...record,recordedGitSha:'abc'},detected,deployed).state,'MISMATCH');
 const staged=reconcileReleaseTruth({...record,stagedWebVersion:'v1.8.0'},{...detected,version:'v1.8.0'},deployed);assert.equal(staged.state,'STAGED');assert.equal(staged.liveVersion,'v1.7.0');
});
test('Vercel configuration validates optional team scope and fails closed',()=>{assert.equal(vercelVerificationConfig({}),null);assert.equal(vercelVerificationConfig({VERCEL_ACCESS_TOKEN:key,VERCEL_TEAM_ID:'bad/query'}),null);assert.ok(vercelVerificationConfig({VERCEL_ACCESS_TOKEN:key}));});
test('current production target is verified rather than newest READY build',async()=>{
 process.env.VERCEL_ACCESS_TOKEN=key;delete process.env.VERCEL_TEAM_ID;const saved=global.fetch;const calls=[];
 global.fetch=async(url,opts)=>{calls.push(url);assert.equal(opts.headers.Authorization,`Bearer ${key}`);return Response.json(url.includes('/v9/')?{id:record.vercelProjectId,targets:{production:{id:record.recordedDeploymentId}}}:{id:record.recordedDeploymentId,projectId:record.vercelProjectId,readyState:'READY',createdAt:now});};
 try{assert.equal((await fetchVercelProductionSignal(record)).id,record.recordedDeploymentId);assert.equal(calls.length,2);assert.ok(!calls.some(x=>x.includes('/v7/deployments')));
 global.fetch=async()=>{throw new Error('leak '+key);};assert.ok(!(await fetchVercelProductionSignal(record)).reason.includes(key));
 }finally{global.fetch=saved;delete process.env.VERCEL_ACCESS_TOKEN;}
});
test('paid, complimentary, trial, unknown, expired and overlapping users',()=>{
 const result=summarizeEntitlements([{userId:'a',source:'stripe',status:'active',active:true},{userId:'a',source:'tester_coupon',active:true},{userId:'b',source:'stripe',status:'trialing'},{userId:'c',active:true},{userId:'d',active:true,source:'stripe',status:'active',expiresAt:new Date(now-1).toISOString()},{userId:'e',source:'stripe',status:'past_due',active:true},{userId:'f',active:true,expiresAt:'invalid'}],now);
 assert.equal(result.paidUsers,1);assert.equal(result.complimentaryUsers,1);assert.equal(result.trialUsers,1);assert.equal(result.unknownUsers,1);assert.equal(result.activeProUsers,3);assert.equal(result.activeProEntitlements,4);
});
test('ByteLink validates scope, age, payload, permissions and protocol',()=>{
 const apps=new Set(['machzero']);assert.equal(validateEnvelope(envelope(),apps).payload.text,'hello');
 for(const patch of [{sourceApp:'machzero'},{destinationApp:'evil'},{permissions:['admin']},{timestamp:new Date(now-600000).toISOString()},{payload:{text:'x'.repeat(4001)}},{protocolVersion:'draft'},{messageId:'bad'}])assert.throws(()=>validateEnvelope({...envelope(),...patch},apps));
});
test('signatures bind identity and payload; replay IDs bind users',()=>{const e=envelope(),sig=signByteLink('alice',e,key);assert.ok(verifyByteLink('alice',e,sig,key));assert.equal(verifyByteLink('bob',e,sig,key),false);assert.equal(verifyByteLink('alice',{...e,payload:{text:'tampered'}},sig,key),false);assert.notEqual(byteLinkId('alice',e.messageId),byteLinkId('bob',e.messageId));});
// Execute the actual route with a deterministic transactional Firestore double.
const rows=new Map();let token='alice';let tail=Promise.resolve();
const db={
 collection(name){
  const make=(filter=null,position=null)=>({
   doc(id){return {key:name+'/'+id,id};},
   where(field,op,value){assert.equal(field,'envelope.destinationApp');assert.equal(op,'==');return make(value,position);},
   orderBy(){return make(filter,position);},
   startAfter(createdAt,id){return make(filter,[createdAt,id]);},
   limit(n){return {async get(){
    const docs=[...rows].filter(([k,v])=>k.startsWith(name+'/')&&(!filter||v.envelope?.destinationApp===filter)).map(([k,v])=>({id:k.split('/').pop(),data:()=>v}));
    const compare=(a,b)=>a===b?0:a>b?-1:1;
    docs.sort((a,b)=>compare(a.data().createdAt,b.data().createdAt)||compare(a.id,b.id));
    return {docs:docs.filter(d=>!position||(compare(d.data().createdAt,position[0])||compare(d.id,position[1]))>0).slice(0,n)};
   } };}
  });return make();
 },
 runTransaction(fn){
  const operation=tail.then(async()=>{
   const changes=[];
   const tx={async get(ref){return {exists:rows.has(ref.key),data:()=>rows.get(ref.key)};},create(ref,data){if(rows.has(ref.key))throw Error('EXISTS');changes.push([ref.key,data]);},update(ref,data){changes.push([ref.key,{...rows.get(ref.key),...data}]);}};
   const result=await fn(tx);for(const [k,v]of changes)rows.set(k,v);return result;
  });
  tail=operation.catch(()=>{});return operation;
 }
};
const load=Module._load;Module._load=function(name,parent,isMain){if(name==='../../../lib/firebase-admin')return{adminAuth:()=>({verifyIdToken:async(value)=>{if(value==='invalid')throw Error();return{uid:value};}}),adminDb:()=>db};return load.apply(this,arguments);};
const route=require('../../src/app/api/bytelink/route.ts');Module._load=load;
const req=(body,identity=token)=>new Request('https://local/api/bytelink',{method:'POST',headers:{Authorization:'Bearer '+identity},body:JSON.stringify(body)});
test('route rejects unauthenticated, oversized and unconfigured messages',async()=>{assert.equal((await route.POST(req({},'invalid'))).status,401);delete process.env.BYTELINK_SIGNING_SECRET;assert.equal((await route.POST(req({}))).status,503);process.env.BYTELINK_SIGNING_SECRET=key;assert.equal((await route.POST(req({payload:'x'.repeat(20001)}))).status,413);});
test('transaction replay protection, user isolation and single consumption',async()=>{
 process.env.BYTELINK_SIGNING_SECRET=key;
 const body={action:'enqueue',envelope:envelope()};const replies=await Promise.all([route.POST(req(body)),route.POST(req(body))]);assert.deepEqual(replies.map(x=>x.status).sort(),[201,409]);const sent=await replies.find(x=>x.status===201).json();
 assert.equal((await route.POST(req({action:'consume',id:sent.id},'bob'))).status,404);
 const inbox=await route.GET(new Request('https://local/api/bytelink?box=inbox&destinationApp=machzero',{headers:{Authorization:'Bearer bob'}}));assert.deepEqual((await inbox.json()).messages,[]);
 assert.equal((await route.POST(req({action:'consume',id:sent.id}))).status,200);assert.equal((await route.POST(req({action:'consume',id:sent.id}))).status,409);
 assert.equal((await route.POST(req(body))).status,409);
 // Reject direct-write forged records, including a copied valid envelope under another user.
 rows.set('byteLinkUsers/bob/messages/forged',{senderUserId:'bob',recipientUserId:'bob',envelope:body.envelope,signature:'0'.repeat(64)});
 const forged=await route.GET(new Request('https://local/api/bytelink?box=outbox',{headers:{Authorization:'Bearer bob'}}));assert.deepEqual((await forged.json()).messages,[]);
});
test('hub detection ignores unrelated app versions before its footer',async()=>{
 const {fetchDetectedSignal}=require('../../src/lib/release-truth.ts');const saved=global.fetch;
 try{global.fetch=async()=>new Response('<main>Acelynn v1.2.0</main><footer><span>v1.7.0</span></footer>');assert.equal((await fetchDetectedSignal(record)).version,'v1.7.0');global.fetch=async()=>new Response('<main>Acelynn v1.2.0</main>');assert.equal((await fetchDetectedSignal(record)).ok,false);}finally{global.fetch=saved;}
});
test('matching running SHA cannot replace the approved deployment record',async()=>{
 const saved=global.fetch;process.env.VERCEL_ACCESS_TOKEN=key;process.env.VERCEL_GIT_COMMIT_SHA='new-sha';
 global.fetch=async url=>new Response(url.includes('api.vercel.com')?JSON.stringify(url.includes('/v9/')?{id:record.vercelProjectId,targets:{production:{id:'dpl_unapproved'}}}:{id:'dpl_unapproved',projectId:record.vercelProjectId,readyState:'READY',meta:{githubCommitSha:'new-sha'}}):'<meta name="application-version" content="1.7.0">',{headers:{'Content-Type':'application/json'}});
 try{const truth=await resolveReleaseTruth(record);assert.equal(truth.state,'MISMATCH');assert.equal(truth.deploymentId,record.recordedDeploymentId);}finally{global.fetch=saved;delete process.env.VERCEL_ACCESS_TOKEN;delete process.env.VERCEL_GIT_COMMIT_SHA;}
});
test('replay tombstone still rejects after route module reload',async()=>{
 process.env.BYTELINK_SIGNING_SECRET=key;const e=envelope();e.messageId='reload-12345678901234567890';const body={action:'enqueue',envelope:e};assert.equal((await route.POST(req(body))).status,201);
 const path=require.resolve('../../src/app/api/bytelink/route.ts');delete require.cache[path];
 Module._load=function(name,parent,isMain){if(name==='../../../lib/firebase-admin')return{adminAuth:()=>({verifyIdToken:async()=>({uid:'alice'})}),adminDb:()=>db};return load.apply(this,arguments);};
 let restarted;try{restarted=require(path);}finally{Module._load=load;}
 assert.equal((await restarted.POST(req(body))).status,409);
});
test('only a complete operator approval can replace the production record; fallback is preserved',()=>{
 const {applyApprovedReleaseRecord}=require('../../src/lib/release-truth.ts');
 const valid={approval:'SLB103',version:record.recordedWebVersion,fallbackDeploymentId:record.recordedDeploymentId,deploymentId:'dpl_ownerApproved',approvedBy:'Brett Ross',approvedAt:new Date().toISOString()};
 const approved=applyApprovedReleaseRecord(record,valid);assert.equal(approved.recordedDeploymentId,'dpl_ownerApproved');assert.equal(record.recordedDeploymentId,'dpl_EX2iaV2cuBdadcb9Mff3waMnWEnj');
 for(const patch of [{approval:'other'},{version:'v99.0.0'},{fallbackDeploymentId:'dpl_wrong'},{deploymentId:'../../bad'},{approvedBy:''},{approvedAt:'invalid'}])assert.equal(applyApprovedReleaseRecord(record,{...valid,...patch}),record);
 assert.equal(applyApprovedReleaseRecord({...record,appId:'machzero'},valid).recordedDeploymentId,record.recordedDeploymentId);
});
