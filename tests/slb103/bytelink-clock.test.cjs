require('./runtime.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const originalLoad=Module._load;
const session={uid:'alice',idToken:'test-only-token'};
let current=session,dbReads=0;
Module._load=function(name,parent,isMain){
 if(name==='./firebase-rest')return{getFreshSession:async()=>current,getSession:()=>current};
 if(name==='../../../lib/firebase-admin')return{adminAuth:()=>({verifyIdToken:async token=>{if(token!==session.idToken)throw Error('invalid');return{uid:session.uid};}}),adminDb:()=>{dbReads++;throw Error('unexpected DB access');}};
 if(name==='firebase-admin/firestore')return{FieldValue:{}};
 return originalLoad.apply(this,arguments);
};
let client,route,security;
try{client=require('../../src/lib/bytelink-cloud.ts');route=require('../../src/app/api/bytelink/route.ts');security=require('../../src/lib/bytelink-security.ts');}finally{Module._load=originalLoad;}
const serverTime=Date.parse('2026-12-07T15:36:08Z');
const envelope={protocol:'ByteLink',protocolVersion:'1.0',messageId:'12345678-1234-1234-1234-123456789012',sourceApp:'cactusbyte-studios',destinationApp:'cactusbyte-studios',contentType:'text.note',permissions:['user:send'],timestamp:'2026-12-07T15:41:13Z',payload:{text:'clock test'}};
async function scenario(run){const f=global.fetch;try{current=session;await run();}finally{global.fetch=f;current=session;}}
for(const skew of [-3600000,-305000,0,305000,3600000])test(`fresh server timestamp handles device skew ${skew}ms`,()=>scenario(async()=>{
 let calls=0;const input={...envelope,timestamp:new Date(serverTime+skew).toISOString()};
 global.fetch=async(url,opts)=>{calls++;assert.equal(opts.headers.Authorization,'Bearer test-only-token');assert.equal(opts.cache,'no-store');if(calls===1){assert.equal(opts.method,'GET');const q=new URL(url,'https://local').searchParams;assert.equal(q.get('box'),'clock');return Response.json({serverTime,nonce:q.get('nonce')});}assert.equal(opts.method,'POST');const body=JSON.parse(opts.body);assert.deepEqual(body,{action:'enqueue',envelope:{...input,timestamp:new Date(serverTime).toISOString()}});assert.doesNotThrow(()=>security.validateEnvelope(body.envelope,new Set(['cactusbyte-studios']),serverTime));return Response.json({id:'test',status:'queued'},{status:201});};
 assert.equal((await client.enqueueByteLink(input)).status,'queued');assert.equal(calls,2);assert.equal(input.timestamp,new Date(serverTime+skew).toISOString());
}));
for(const kind of ['missing','wrong nonce','invalid time','http failure','network failure','session changed'])test(`clock ${kind} fails closed before POST`,()=>scenario(async()=>{
 let calls=0;global.fetch=async(url,opts)=>{calls++;assert.equal(opts.method,'GET');const nonce=new URL(url,'https://local').searchParams.get('nonce');if(kind==='network failure')throw Error('offline');if(kind==='http failure')return Response.json({error:'unavailable'},{status:503});if(kind==='missing')return Response.json({});if(kind==='wrong nonce')return Response.json({serverTime,nonce:'wrong'});if(kind==='invalid time')return Response.json({serverTime:'invalid',nonce});current={...session,uid:'bob'};return Response.json({serverTime,nonce});};await assert.rejects(client.enqueueByteLink(envelope),/clock synchronization unavailable|session changed/);assert.equal(calls,1);
}));
test('POST replay rejection is not retried',()=>scenario(async()=>{let calls=0;global.fetch=async(url)=>{calls++;return calls===1?Response.json({serverTime,nonce:new URL(url,'https://local').searchParams.get('nonce')}):Response.json({error:'REPLAY'},{status:409});};await assert.rejects(client.enqueueByteLink(envelope),/REPLAY/);assert.equal(calls,2);}));
test('clock route requires valid authentication and nonce, uses no database and is uncached',async()=>{const saved=process.env.BYTELINK_SIGNING_SECRET;process.env.BYTELINK_SIGNING_SECRET='test-only-key-'.repeat(4);try{const base='https://local/api/bytelink?box=clock';const headers={Authorization:'Bearer test-only-token'};assert.equal((await route.GET(new Request(base))).status,401);assert.equal((await route.GET(new Request(base,{headers}))).status,400);const start=Date.now();const nonce='12345678-1234-1234-1234-123456789012';const r=await route.GET(new Request(base+'&nonce='+nonce,{headers}));assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');const d=await r.json();assert.equal(d.nonce,nonce);assert.ok(d.serverTime>=start&&d.serverTime<=Date.now());assert.equal(dbReads,0);}finally{if(saved===undefined)delete process.env.BYTELINK_SIGNING_SECRET;else process.env.BYTELINK_SIGNING_SECRET=saved;}});
test('five minute boundary remains enforced in both directions',()=>{assert.equal(security.BYTE_WINDOW_MS,300000);for(const skew of [-300001,300001])assert.throws(()=>security.validateEnvelope({...envelope,timestamp:new Date(serverTime+skew).toISOString()},new Set(['cactusbyte-studios']),serverTime),/STALE_MESSAGE/);});
test('slow clock sample fails before POST',async t=>scenario(async()=>{let tick=0,calls=0;t.mock.method(performance,'now',()=>tick++?15001:0);global.fetch=async url=>{calls++;return Response.json({serverTime,nonce:new URL(url,'https://local').searchParams.get('nonce')});};await assert.rejects(client.enqueueByteLink(envelope),/clock synchronization unavailable/);assert.equal(calls,1);}));
test('no session makes no network request',()=>scenario(async()=>{current=null;global.fetch=async()=>{throw Error('unexpected request');};await assert.rejects(client.enqueueByteLink(envelope),/CactusByte ID/);}));
test('clock request fails closed when signing configuration is missing',async()=>{const saved=process.env.BYTELINK_SIGNING_SECRET;delete process.env.BYTELINK_SIGNING_SECRET;try{const r=await route.GET(new Request('https://local/api/bytelink?box=clock&nonce=12345678-1234-1234-1234-123456789012',{headers:{Authorization:'Bearer test-only-token'}}));assert.equal(r.status,503);assert.equal(dbReads,0);}finally{if(saved!==undefined)process.env.BYTELINK_SIGNING_SECRET=saved;}});
test('explicit account binding rejects stale note actions and reads before any request',()=>scenario(async()=>{
 current={...session,uid:'bob'};let calls=0;global.fetch=async()=>{calls++;throw Error('unexpected request')};
 for(const op of [()=>client.enqueueByteLink(envelope,'alice'),()=>client.markConsumed('a'.repeat(64),'alice'),()=>client.byteLinkPage('outbox','machzero',undefined,'alice'),()=>client.myByteLinkOutbox('alice'),()=>client.destinationInbox('machzero','alice')])await assert.rejects(op(),/session changed/);
 assert.equal(calls,0);
}));
test('account switch during a history read prevents returning another account’s records',()=>scenario(async()=>{
 global.fetch=async()=>{current={...session,uid:'bob'};return Response.json({messages:[{id:'private-note'}]});};
 await assert.rejects(client.myByteLinkOutbox('alice'),/session changed/);
}));
