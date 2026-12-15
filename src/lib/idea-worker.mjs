import {stageLeadIdeas} from './idea-lead-pipeline.mjs';
import {combinedProvider} from './idea-provider.mjs';
import {claim,finish,newJob,jobId} from './idea-jobs.mjs';
import {timingSafeEqual} from 'node:crypto';
export function schedulerAuthorized(header,secret){if(typeof secret!=='string'||secret.length<32||typeof header!=='string')return false;const a=Buffer.from(header),b=Buffer.from('Bearer '+secret);return a.length===b.length&&timingSafeEqual(a,b)}
export async function tick(db,{clock=Date.now,limit=10,provider=combinedProvider(process.env,fetch,db),autoStage=process.env.IDEA_FORGE_AUTO_STAGE_PUBLIC==='true'}={}){
 const started=clock();
 const jobs=db.collection('ideaForgeJobs'), now=clock(), day=new Date(now).toISOString().slice(0,10), daily=jobs.doc(jobId('discovery',day));
 await db.runTransaction(async tx=>{if(!(await tx.get(daily)).exists)tx.create(daily,newJob('discovery',day,now));});
 const control=db.collection('ideaForgeControl').doc('provider');
 const result={claimed:0,blocked:0,recovered:0,failed:0,completed:0};
 // Separate indexed single-field queries; bounded work per invocation.
 for(const state of ['running','queued']){
 const rows=await jobs.where('state','==',state).orderBy(state==='running'?'leaseUntil':'availableAt').limit(Math.max(1,Math.min(20,limit))).get();
 for(const row of rows.docs){
 if(clock()-started>=25000)return result;
 const ref=row.ref;
 const leased=await db.runTransaction(async tx=>{const j=(await tx.get(ref)).data(),t=clock();if(!j)return null;
 if(j.state==='running'&&j.leaseUntil<=t&&j.attempts>=3){tx.update(ref,{state:'failed',lease:'',leaseUntil:0,updatedAt:t,reason:'Interrupted final attempt'});return {exhausted:true};}
 const next=claim(j,t);if(!next)return null;tx.update(ref,next);return {...next,recovered:j.state==='running'};});
 if(!leased)continue;if(leased.exhausted){result.failed++;continue;}result.claimed++;if(leased.recovered)result.recovered++;
 let outcome;
 try{const stopped=await db.runTransaction(async tx=>(await tx.get(control)).data()?.stopped===true);if(stopped)outcome={state:'blocked-budget',reason:'Emergency stop'};else if(leased.kind==='research'&&provider.supports?.('research')){const context=(await db.collection('ideas').doc(leased.target).get()).data();outcome=!context||context.duplicateOf||context.status==='Rejected'?{state:'blocked-budget',reason:'Research target missing or ineligible'}:await provider.execute({...leased,context});}else outcome=await provider.execute(leased);}catch{outcome={state:'error'};}
 const committed=await db.runTransaction(async tx=>{const j=(await tx.get(ref)).data(),t=clock();if(!j||j.state!=='running'||j.lease!==leased.lease||j.leaseUntil<=t)return false;
 const stopped=(await tx.get(control)).data()?.stopped===true;
 const ideaRef=['public-literature-leads','commercial-research-leads'].includes(outcome.result?.kind)?db.collection('ideas').doc(j.target):null;
 const idea=ideaRef?await tx.get(ideaRef):null;
 if(stopped||outcome.state==='blocked-budget'){tx.update(ref,{state:'blocked-budget',reason:stopped?'Emergency stop':outcome.reason,lease:'',leaseUntil:0,attempts:Math.max(0,j.attempts-1),updatedAt:t});return 'blocked';}
 if(outcome.state==='completed'){if(autoStage&&j.kind==='discovery'&&outcome.result?.kind==='public-discovery-leads')await stageLeadIdeas(db,tx,outcome.result,t,ref.id);if(ideaRef&&idea?.exists&&!idea.data().duplicateOf&&idea.data().status!=='Rejected')tx.update(ideaRef,{research:outcome.result.research,researchAt:new Date(t),commercial:outcome.result.kind==='commercial-research-leads'?outcome.result.commercial:null});tx.update(ref,{...finish(j,leased.lease,t,true),result:outcome.result});return 'completed';}
 const next=finish(j,leased.lease,t,false);tx.update(ref,next);return next.state==='failed'?'failed':'retry';});
 if(committed==='failed')result.failed++;if(committed==='blocked')result.blocked++;if(committed==='completed')result.completed++;
 }
 }
 return result;
}
