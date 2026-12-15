import {importHypothesis,validId,pageLimit} from "../../../../lib/idea-owner.mjs";
import {combinedProvider,setEmergency,reactivate} from '../../../../lib/idea-provider.mjs';
import {tick} from '../../../../lib/idea-worker.mjs';
import {adminAuth,adminDb} from '../../../../lib/firebase-admin';
import {ownerIdentity} from '../../../../lib/owner-access';
import {newJob,jobId,reconcile,externalAllowed} from '../../../../lib/idea-jobs.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
async function authorized(req:Request){const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!token)return null;const user=await adminAuth().verifyIdToken(token,true).catch(()=>null);const owner=await ownerIdentity(req);return user&&owner?.uid===user.uid?user:null;}
export async function GET(req:Request){if(!await authorized(req))return reply({reason:'Owner required'},403);const db=adminDb(),params=new URL(req.url).searchParams,limit=pageLimit(params.get('limit')),cursor=params.get('cursor');let q=db.collection('ideaForgeJobs').orderBy('createdAt','desc').orderBy('__name__','desc');if(cursor){if(!validId(cursor))return reply({reason:'Invalid cursor'},400);const c=await db.collection('ideaForgeJobs').doc(cursor).get();if(!c.exists)return reply({reason:'Invalid cursor'},400);q=q.startAfter(c);}const rows=await q.limit(limit+1).get(),control=await db.collection('ideaForgeControl').doc('provider').get();return reply({jobs:rows.docs.slice(0,limit).map(d=>({id:d.id,...d.data(),lease:undefined})),next:rows.size>limit?rows.docs[limit-1].id:null,stopped:control.data()?.stopped===true,localAvailable:combinedProvider().available(),externalAllowed:externalAllowed()});}
export async function POST(req:Request){const user=await authorized(req);if(!user)return reply({reason:'Owner required'},403);const raw=await req.text();if(raw.length>1000)return reply({reason:'Request too large'},413);let x;try{x=JSON.parse(raw)}catch{return reply({reason:'Invalid JSON'},400)}const db=adminDb();const jobs=db.collection('ideaForgeJobs');
if(x.action==='import'){try{return reply({id:await importHypothesis(db,x.id,x.index,user.uid)})}catch(e){return reply({reason:e instanceof Error?e.message:'Import failed'},400)}}
if(x.action==='emergency-stop'){await setEmergency(db,true);return reply({stopped:true});}
if(x.action==='resume'){await setEmergency(db,false);return reply({stopped:false});}
if(x.action==='reactivate'){return reply({reactivated:await reactivate(db,combinedProvider())});}
if(x.action==='tick'){return reply({...await tick(db),externalAllowed:false});}
if(x.action==='reconcile'){const snap=await db.collection('ideas').limit(501).get();if(snap.size>500)return reply({reason:'Migration requires pagination; no changes made'},409);const groups=reconcile(snap.docs.map(d=>({id:d.id,title:d.data().title})));let duplicates=0;for(const g of groups){const lock=db.collection('ideaForgeTitles').doc(g.key);await db.runTransaction(async tx=>{const existing=await tx.get(lock);const canonical=existing.data()?.ideaId||g.canonical;const ids=[g.canonical,...g.duplicates];if(!ids.includes(canonical))throw Error('Title reservation conflict');if(!existing.exists)tx.create(lock,{ideaId:canonical});for(const id of ids){if(id!==canonical)tx.set(db.collection('ideas').doc(id),{duplicateOf:canonical},{merge:true});} });duplicates+=g.duplicates.length;}return reply({groups:groups.length,duplicates});}
return reply({reason:'Unknown action'},400);}
