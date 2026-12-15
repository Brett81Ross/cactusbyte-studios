require('../slb103/runtime.cjs');
const Module=require('node:module');const {createCheckoutReference}=require('../../src/lib/stripe-checkout-ref.ts');
function harness(){
 process.env.STRIPE_CHECKOUT_SIGNING_SECRET='fixture-secret-only';process.env.STRIPE_WEBHOOK_SECRET='fixture-webhook';
 const records=new Map();let event,retrievals=0;const subscriptions=new Map();let failRetrieve=false;
 const clone=v=>v===undefined?undefined:structuredClone(v);
 const doc=(path,store)=>({id:path.split('/').pop(),ref:{path,id:path.split('/').pop()},exists:store.has(path),data:()=>clone(store.get(path))});
 const db={collection(name){return{doc:id=>({path:name+'/'+id,id}),where:(field,op,value)=>({name,field,value})}},async runTransaction(fn){const staged=new Map([...records].map(([k,v])=>[k,clone(v)]));let writing=false;const tx={get:async r=>{if(writing)throw Error('Read after write');if(r.path)return doc(r.path,staged);return{docs:[...staged.keys()].filter(k=>k.startsWith(r.name+'/')&&staged.get(k)[r.field]===r.value).map(k=>doc(k,staged))}},set(r,v,options){writing=true;staged.set(r.path,{...(options?.merge?staged.get(r.path):{}),...clone(v)})}};await fn(tx);records.clear();for(const [k,v]of staged)records.set(k,v)}};
 const old=Module._load;Module._load=function(n,...args){if(n==='../../../../lib/firebase-admin')return{adminDb:()=>db};if(n==='firebase-admin/firestore')return{FieldValue:{serverTimestamp:()=>0}};if(n==='../../../../lib/stripe-server')return{stripeServer:()=>({webhooks:{constructEvent:(body,sig,secret)=>{if(sig!=='fixture-signature'||secret!=='fixture-webhook')throw Error('invalid');return event;}},subscriptions:{retrieve:async id=>{retrievals++;if(failRetrieve||!subscriptions.has(id))throw Error('Fixture unavailable');return clone(subscriptions.get(id))}}})};return old.call(this,n,...args)};
 let webhook;const path=require.resolve('../../src/app/api/stripe/webhook/route.ts');delete require.cache[path];try{webhook=require(path)}finally{Module._load=old}
 const subscription=(overrides={})=>({id:'sub_fixture',status:'active',customer:'cus_fixture',metadata:{plan:'pro'},items:{data:[{current_period_end:Math.floor(Date.now()/1000)+3600}],has_more:false},...overrides});
 subscriptions.set('sub_fixture',subscription());
 const session=(overrides={})=>({id:'cs_fixture',mode:'subscription',status:'complete',payment_status:'paid',subscription:'sub_fixture',customer:'cus_fixture',client_reference_id:createCheckoutReference('fixture-user','machzero'),metadata:{cactusbyte_app:'machzero',plan:'pro'},...overrides});
 return{records,subscriptions,subscription,session,entitlement:()=>records.get('entitlements/fixture-user__machzero'),ledger:()=>records.get('stripeSubscriptionState/sub_fixture'),retrievals:()=>retrievals,failRetrieve:v=>{failRetrieve=v},async call(type,object,sig='fixture-signature'){event={type,data:{object}};return webhook.POST(new Request('https://local/api/stripe/webhook',{method:'POST',headers:{'stripe-signature':sig},body:'fixture-event'}))},close(){delete require.cache[path];delete process.env.STRIPE_CHECKOUT_SIGNING_SECRET;delete process.env.STRIPE_WEBHOOK_SECRET;}};
}
module.exports={harness};
