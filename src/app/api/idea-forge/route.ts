import {voteOnce,voteSummary,rankIdeas} from "../../../lib/idea-owner.mjs";
import {persistSpec} from "../../../lib/idea-spec.mjs";
import {externalAllowed,newJob,jobId,titleKey} from "../../../lib/idea-jobs.mjs";
import {FieldValue} from 'firebase-admin/firestore';
import {adminAuth,adminDb} from '../../../lib/firebase-admin';
import {ownerIdentity} from '../../../lib/owner-access';
import {cleanIdea,normalize,researchAllowed,evidenceKey,validateResearch,ownerScore} from '../../../lib/idea-forge.mjs';
import {createHash} from 'node:crypto';
export const runtime='nodejs'; export const dynamic='force-dynamic'; export const maxDuration=60;
const reply=(x:unknown,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:Request){
 try{
 const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!token)return reply({reason:'Sign in required'},401);
 const user=await adminAuth().verifyIdToken(token,true).catch(()=>null);if(!user)return reply({reason:'Sign in again'},401);
 const owner=await ownerIdentity(req);const isOwner=owner?.uid===user.uid;
 const raw=await req.text();if(raw.length>12000)return reply({reason:'Request too large'},413);const x=JSON.parse(raw);const db=adminDb();
 if(x.action==='list'){const [ideas,votes]=await Promise.all([db.collection('ideas').limit(501).get(),db.collection('ideaVotes').limit(5001).get()]);if(ideas.size>500||votes.size>5000)return reply({reason:'Idea list requires paginated aggregation'},503);return reply({ideas:rankIdeas(voteSummary(ideas.docs.map(d=>({...d.data(),id:d.id})),votes.docs.map(d=>d.data()),user.uid))});}
 if(x.action==='submit'){
 const idea=cleanIdea(x.idea);const key=titleKey(idea.title);const lock=db.collection('ideaForgeTitles').doc(key);const ref=db.collection('ideas').doc();
 await db.runTransaction(async tx=>{if((await tx.get(lock)).exists)throw Error('Duplicate title');tx.create(lock,{ideaId:ref.id});tx.create(db.collection('ideaForgeJobs').doc(jobId('research',ref.id)),newJob('research',ref.id));tx.create(ref,{...idea,userId:user.uid,source:isOwner?'owner':'user',status:'New',votes:0,createdAt:FieldValue.serverTimestamp()})});return reply({ok:true,id:ref.id});}
 if(x.action==='vote')return reply({ok:true,created:await voteOnce(db,x.id,user.uid)});
 if(!isOwner)return reply({reason:'Owner required'},403);
 if(typeof x.id!=='string'||!/^[\w-]{1,128}$/.test(x.id))return reply({reason:'Invalid idea ID'},400);
 if(x.action==='revisions'){let q=db.collection('ideaForgeSpecs').where('ideaId','==',x.id).orderBy('createdAt','desc').orderBy('__name__','desc');if(x.cursor){if(typeof x.cursor!=='string'||! /^[a-f0-9]{64}$/.test(x.cursor))return reply({reason:'Invalid cursor'},400);const c=await db.collection('ideaForgeSpecs').doc(x.cursor).get();if(!c.exists||c.data()?.ideaId!==x.id)return reply({reason:'Invalid cursor'},400);q=q.startAfter(c);}const rows=await q.limit(26).get();return reply({revisions:rows.docs.slice(0,25).map(d=>d.data()),next:rows.size>25?rows.docs[24].id:null});}
 if(x.action==='specification')return reply({ok:true,specification:await persistSpec(db,x.id,user.uid)});
 const ref=db.collection('ideas').doc(x.id);const snap=await ref.get();if(!snap.exists)return reply({reason:'Idea not found'},404);
 if(x.action==='review'){if(!['New','Researching','Approved','Rejected'].includes(x.status))return reply({reason:'Invalid status'},400);const score=ownerScore(x.scores);await ref.update({status:x.status,ownerScore:score,ownerScores:x.scores,reviewedAt:FieldValue.serverTimestamp()});return reply({ok:true});}
 if(x.action!=='research')return reply({reason:'Unknown action'},400);
 const job=db.collection('ideaForgeJobs').doc(jobId('research',x.id));
 await db.runTransaction(async tx=>{const prior=await tx.get(job);if(!prior.exists)tx.create(job,newJob('research',x.id));else if(['completed','failed','blocked-budget'].includes(prior.data()?.state))tx.update(job,{...newJob('research',x.id),result:null,reason:'',updatedAt:Date.now()});});return reply({ok:true,queued:true});
 }catch(e){return reply({reason:e instanceof Error&&/^(Invalid|Describe|Duplicate|Daily research|Scores|Two distinct|Approved canonical|Idea not found)/.test(e.message)?e.message:'Idea Forge request failed'},400)}
}
