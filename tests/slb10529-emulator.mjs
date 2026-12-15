import assert from 'node:assert/strict';
import {firebaseIsolation} from '../src/lib/firebase-isolation.mjs';
import {hostedQuota} from '../src/lib/idea-quota.mjs';
import {tick} from '../src/lib/idea-worker.mjs';
import {combinedProvider,setEmergency} from '../src/lib/idea-provider.mjs';
const config=firebaseIsolation();if(!config)throw Error('Demo isolation required');
const {initializeApp,deleteApp}=await import('firebase-admin/app');
const {getFirestore}=await import('firebase-admin/firestore');
const app=initializeApp(config,'slb10529-test');
try{const db=getFirestore(app);await setEmergency(db,false);const reserve=hostedQuota(db);assert.equal((await Promise.all(Array.from({length:8},()=>reserve()))).filter(Boolean).length,3);assert.equal(await hostedQuota(db)(),false);
const provider=combinedProvider({IDEA_FORGE_PUBLIC_DISCOVERY:'true'},async()=>Response.json({hits:[{title:'Ask HN: How to manage recurring maintenance',objectID:'123456'}]}),db);
await tick(db,{provider,autoStage:true});await tick(db,{provider,autoStage:true});const ideas=await db.collection('ideas').where('source','==','public-hypothesis').get();assert.equal(ideas.size,1);const jobs=await db.collection('ideaForgeJobs').get();assert.equal(jobs.docs.filter(d=>d.data().kind==='research').length,1);await setEmergency(db,true);assert.equal(await reserve(),false);console.log('PASS real Firestore quota concurrency, staging, deduplication and stop');
}finally{await deleteApp(app)}
