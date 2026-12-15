import {createHash,randomUUID} from 'node:crypto';
import {normalize} from './idea-forge.mjs';
export const titleKey=t=>createHash('sha256').update(normalize(t)).digest('hex');
export const jobId=(kind,id)=>`${kind}-${createHash('sha256').update(id).digest('hex')}`;
export function newJob(kind,target,now=Date.now()){if(!['research','discovery'].includes(kind)||!target)throw Error('Invalid job');return {kind,target,state:'queued',attempts:0,createdAt:now,availableAt:now,leaseUntil:0,lease:''};}
export function claim(job,now,token=randomUUID()){if(!job||!['queued','running'].includes(job.state)||job.availableAt>now||job.leaseUntil>now||job.attempts>=3)return null;return {...job,state:'running',attempts:job.attempts+1,lease:token,leaseUntil:now+120000};}
export function finish(job,token,now,ok){if(job.state!=='running'||job.lease!==token||job.leaseUntil<=now)throw Error('Stale lease');return {...job,state:ok?'completed':job.attempts>=3?'failed':'queued',lease:'',leaseUntil:0,availableAt:now+60000*job.attempts,updatedAt:now};}
export function reconcile(rows){const groups=new Map();for(const r of rows){const key=normalize(r.title);if(!key)continue;const group=groups.get(key)||[];group.push(r);groups.set(key,group);}return [...groups.values()].map(g=>{g.sort((a,b)=>a.id.localeCompare(b.id));return {key:titleKey(g[0].title),canonical:g[0].id,duplicates:g.slice(1).map(r=>r.id)};});}
// No external provider is qualified as free. Never infer free usage from a key or quota.
export const externalAllowed=()=>false;
export async function runJob(job,provider){if(!externalAllowed())return {state:'blocked-budget',reason:'No qualified zero-cost AI provider'};return provider(job);}
