require('../slb103/runtime.cjs');
const {test}=require('node:test');const assert=require('node:assert/strict');const Module=require('node:module');
let uid='alice',fresh='alice',response,request,change=false;const original=Module._load;
Module._load=function(n,...args){if(n==='./firebase-rest')return{getSession:()=>({uid}),getFreshSession:async()=>({uid:fresh,idToken:'fixture'})};return original.call(this,n,...args)};
let open;try{open=require('../../src/lib/billing-portal-client.ts').openBillingPortal}finally{Module._load=original}
const valid='https://billing.stripe.com/p/session/fixture';
function setup(){uid=fresh='alice';change=false;response=Response.json({url:valid});request=null;global.fetch=async(u,o)=>{request={u,o};if(change)uid='bob';return response}}
test('app-scoped portal uses authenticated account and exact app',async()=>{setup();assert.equal(await open('alice','acelynn-pro'),valid);assert.equal(request.u,'/api/stripe/portal');assert.deepEqual(JSON.parse(request.o.body),{appId:'acelynn-pro'});assert.equal(request.o.headers.Authorization,'Bearer fixture')});
test('rejects account switch before request',async()=>{setup();fresh='bob';await assert.rejects(open('alice','ghostlane'),/Account changed/);assert.equal(request,null)});
test('rejects account switch during request',async()=>{setup();change=true;await assert.rejects(open('alice','ghostlane'),/Account changed/)});
test('rejects untrusted destinations',async()=>{for(const url of ['https://billing.stripe.com.evil.invalid/p/session/x','https://evil@billing.stripe.com/p/session/x','http://billing.stripe.com/p/session/x','https://billing.stripe.com/other','https://billing.stripe.com/p/session/x#bad']){setup();response=Response.json({url});await assert.rejects(open('alice','ghostlane'),/destination invalid/)}});
test('missing linkage and unavailable portal are explicit',async()=>{setup();response=new Response('',{status:404});await assert.rejects(open('alice','ghostlane'),/No linked/);response=new Response('',{status:503});await assert.rejects(open('alice','ghostlane'),/unavailable/)});
