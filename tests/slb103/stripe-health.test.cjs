require('./runtime.cjs');
const {test}=require('node:test');const assert=require('node:assert/strict');const Module=require('node:module');
let allowed=true,calls=0,fail=false;
const load=Module._load;
Module._load=function(name,parent,isMain){
 if(name==='../../../../lib/owner-access')return{ownerIdentity:async()=>allowed?{uid:'owner'}:null};
 if(name==='../../../../lib/firebase-admin')return{adminAuth:()=>({listUsers:async()=>({users:[]})}),adminDb:()=>({collection:()=>({limit:()=>({get:async()=>({size:0})})})})};
 if(name==='../../../../lib/release-truth')return{resolveReleaseTruth:async r=>({appId:r.appId,state:'UNVERIFIED'})};
 if(name==='../../../../lib/stripe-server')return{stripeServer:()=>({products:{list:async options=>{calls++;assert.deepEqual(options,{limit:1,active:true});if(fail)throw Error('sk_secret_must_not_leak');return{data:[]};}}})};
 return load.apply(this,arguments);
};
const route=require('../../src/app/api/owner/health/route.ts');Module._load=load;
test('existing owner health uses read-only Stripe probe and truthful webhook status',async()=>{
 const saved=global.fetch;global.fetch=async()=>Response.json({workflow_runs:[],apps:[]});
 const request=new Request('https://local/api/owner/health');
 try{
 allowed=false;assert.equal((await route.GET(request)).status,403);assert.equal(calls,0);allowed=true;
 delete process.env.STRIPE_SECRET_KEY;let data=await(await route.GET(request)).json();assert.equal(data.systems.find(x=>x.id==='stripe').state,'unavailable');assert.equal(calls,0);
 process.env.STRIPE_SECRET_KEY='test-only';delete process.env.STRIPE_WEBHOOK_SECRET;
 data=await(await route.GET(request)).json();assert.equal(data.systems.find(x=>x.id==='stripe').state,'warn');
 process.env.STRIPE_WEBHOOK_SECRET='test-only';data=await(await route.GET(request)).json();assert.equal(data.systems.find(x=>x.id==='stripe').state,'ok');assert.match(data.systems.find(x=>x.id==='stripe').detail,/does not claim a recent webhook delivery/);
 fail=true;data=await(await route.GET(request)).json();assert.equal(data.systems.find(x=>x.id==='stripe').state,'error');assert.ok(!JSON.stringify(data).includes('sk_secret_must_not_leak'));
 }finally{global.fetch=saved;delete process.env.STRIPE_SECRET_KEY;delete process.env.STRIPE_WEBHOOK_SECRET;}
});
