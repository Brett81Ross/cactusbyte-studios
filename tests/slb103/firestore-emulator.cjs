require('./runtime.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Module=require('node:module');
const {createRequire}=Module;
const qa=createRequire(process.env.SLB103_SECURITY_PACKAGE||require('node:path').resolve(__dirname,'../../tools/slb103/package.json'));
const {initializeTestEnvironment,assertFails,assertSucceeds}=qa('@firebase/rules-unit-testing');
const {doc,setDoc,getDoc,updateDoc,deleteDoc,collection,getDocs}=qa('firebase/firestore');
const host=process.env.FIRESTORE_EMULATOR_HOST||'';
if(!/^127\.0\.0\.1:\d+$/.test(host))throw Error('LOCAL_EMULATOR_REQUIRED');
const projectId='demo-cactusbyte-slb103';
let assertions=0;
async function run(){
 const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:Number(host.split(':')[1]),rules:fs.readFileSync(process.env.SLB103_RULES_FILE||'firestore.rules','utf8')}});
 try{
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c=>{
   const db=c.firestore();
   await setDoc(doc(db,'profiles/owner'),{role:'owner'});
   await setDoc(doc(db,'profiles/alice'),{role:'user'});
   await setDoc(doc(db,'profiles/bob'),{role:'user'});
   await setDoc(doc(db,'entitlements/alice-plan'),{userId:'alice',active:true,source:'stripe'});
   await setDoc(doc(db,'byteLinkUsers/alice/messages/secret'),{payload:{text:'private'}});
   await setDoc(doc(db,'byteLinkReplay/secret'),{uid:'alice'});
   await setDoc(doc(db,'releaseTruth/cactusbyte-studios'),{approval:'SLB103'});
  });
  for(const who of ['alice','bob','owner',null]){
   const db=who?env.authenticatedContext(who).firestore():env.unauthenticatedContext().firestore();
   for(const path of ['byteLinkUsers/alice/messages/secret','byteLinkReplay/secret']){
    const ref=doc(db,path);
    for(const operation of [()=>getDoc(ref),()=>setDoc(ref,{payload:'forged'}),()=>updateDoc(ref,{status:'consumed'}),()=>deleteDoc(ref)]){await assertFails(operation());assertions++;}
   }
   await assertFails(getDocs(collection(db,'byteLinkUsers/alice/messages')));assertions++;
   const approvalRef=doc(db,'releaseTruth/cactusbyte-studios');
   await assertFails(getDoc(approvalRef));assertions++;
   await assertFails(setDoc(approvalRef,{approval:'SLB103',deploymentId:'dpl_forged'}));assertions++;
  }
  const alice=env.authenticatedContext('alice').firestore(),bob=env.authenticatedContext('bob').firestore();
  await assertSucceeds(getDoc(doc(alice,'entitlements/alice-plan')));assertions++;
  await assertFails(getDoc(doc(bob,'entitlements/alice-plan')));assertions++;
  await assertFails(setDoc(doc(alice,'entitlements/alice-plan'),{active:true,source:'stripe'}));assertions++;
  console.log(`PASS real Firestore rules: ${assertions} client authorization assertions; owner cannot bypass secure paths`);
  const {initializeApp,deleteApp}=require('firebase-admin/app');
  const {getFirestore}=require('firebase-admin/firestore');
  const app=initializeApp({projectId},'slb103-emulator');const db=getFirestore(app);
  try{
   const load=Module._load;
   Module._load=function(name,parent,isMain){if(name==='../../../lib/firebase-admin')return{adminAuth:()=>({verifyIdToken:async token=>{if(token==='invalid')throw Error();return{uid:token};}}),adminDb:()=>db};return load.apply(this,arguments);};
   let route;try{route=require('../../src/app/api/bytelink/route.ts');}finally{Module._load=load;}
   process.env.BYTELINK_SIGNING_SECRET='local-emulator-test-key-with-at-least-32-bytes';
   const request=(body,uid='alice')=>new Request('http://local/api/bytelink',{method:'POST',headers:{authorization:'Bearer '+uid},body:JSON.stringify(body)});
   const envelope={protocol:'ByteLink',protocolVersion:'1.0',messageId:'emulator-message-1234567890',sourceApp:'cactusbyte-studios',destinationApp:'machzero',contentType:'text.note',permissions:['user:send'],timestamp:new Date().toISOString(),payload:{text:'real transaction'}};
   const body={action:'enqueue',envelope};
   const results=await Promise.all([route.POST(request(body)),route.POST(request(body))]);
   assert.deepEqual(results.map(x=>x.status).sort(),[201,409]);
   const message=await results.find(x=>x.status===201).json();
   assert.equal((await route.POST(request({action:'consume',id:message.id},'bob'))).status,404);
   const consumed=await Promise.all([route.POST(request({action:'consume',id:message.id})),route.POST(request({action:'consume',id:message.id}))]);
   assert.deepEqual(consumed.map(x=>x.status).sort(),[200,409]);
   assert.equal((await route.POST(request(body))).status,409);
   const replayCount=await db.collection('byteLinkReplay').get();assert.equal(replayCount.size,2);
   console.log('PASS actual ByteLink route: concurrent enqueue, account isolation, concurrent consume, retained replay tombstone on real emulator transactions');
  }finally{await deleteApp(app);}
 }finally{await env.cleanup();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
