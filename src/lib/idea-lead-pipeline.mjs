import {cleanIdea} from './idea-forge.mjs';
import {titleKey,jobId,newJob} from './idea-jobs.mjs';
// Explicit opt-in; public discussion is provenance, not validated demand.
export function leadHypotheses(result){
 if(result?.kind!=='public-discovery-leads'||!Array.isArray(result.leads))return [];
 const seen=new Set(),out=[];
 for(const lead of result.leads.slice(0,5)){
  if(typeof lead?.title!=='string'||!/^Ask HN:/i.test(lead.title)||typeof lead.url!=='string'||!/^https:\/\/news\.ycombinator\.com\/item\?id=\d{1,20}$/.test(lead.url)||seen.has(lead.url))continue;
  const topic=lead.title.replace(/^Ask HN:\s*/i,'').trim();if(topic.length<8)continue;
  const title=('Workflow tool: '+topic).slice(0,80);
  const idea=cleanIdea({title,problem:('Investigate whether software could address this public discussion: '+topic).slice(0,320),audience:'Potential users discussing this topic; segment unverified',details:'Unverified rule-based hypothesis. Public discussion is not evidence of willingness to pay. Source: '+lead.url});
  seen.add(lead.url);out.push({...idea,url:lead.url});
 }
 return out;
}
export async function stageLeadIdeas(db,tx,result,now,discoveryJob){
 const candidates=leadHypotheses(result),pending=[],seen=new Set();
 for(const idea of candidates){const key=titleKey(idea.title);if(seen.has(key))continue;seen.add(key);const lock=db.collection('ideaForgeTitles').doc(key);if(!(await tx.get(lock)).exists)pending.push({idea,lock,key});}
 for(const {idea,lock,key} of pending){const ref=db.collection('ideas').doc('public-'+key);tx.create(lock,{ideaId:ref.id});tx.create(ref,{...idea,userId:'system-public-discovery',source:'public-hypothesis',status:'New',votes:0,createdAt:new Date(now),discoveryJob});tx.create(db.collection('ideaForgeJobs').doc(jobId('research',ref.id)),newJob('research',ref.id,now));}
 return pending.length;
}
