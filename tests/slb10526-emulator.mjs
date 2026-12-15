import assert from 'node:assert/strict';
import {firebaseIsolation} from '../src/lib/firebase-isolation.mjs';
import {tick} from '../src/lib/idea-worker.mjs';
import {combinedProvider,setEmergency} from '../src/lib/idea-provider.mjs';
import {randomUUID} from 'node:crypto';
const config=firebaseIsolation();if(!config)throw Error('Explicit demo isolation required');
const {initializeApp,deleteApp}=await import('firebase-admin/app');
const {getFirestore}=await import('firebase-admin/firestore');
const {getAuth}=await import('firebase-admin/auth');
const app=initializeApp(config,'slb10526-test');
try{
 const db=getFirestore(app),auth=getAuth(app);const uid='qa-'+randomUUID();
 await auth.createUser({uid});assert.equal((await auth.getUser(uid)).uid,uid);
 const clock=()=>Date.now();let calls=0;
 const provider=combinedProvider({IDEA_FORGE_PUBLIC_DISCOVERY:'true'},async()=>{calls++;return Response.json({hits:[{title:'Ask HN: Test workflow',objectID:'123'}]})});
 await setEmergency(db,false);await tick(db,{clock,provider});assert.equal(calls,1);await tick(db,{clock,provider});assert.equal(calls,1);
 const jobs=await db.collection('ideaForgeJobs').get();assert(jobs.docs.some(d=>d.data().result?.kind==='public-discovery-leads'));
 await setEmergency(db,true);await tick(db,{clock:()=>clock()+86400000,provider});assert.equal(calls,1);
 console.log('PASS demo Auth, Firestore persistence, daily idempotency, emergency stop');
}finally{await deleteApp(app)}
