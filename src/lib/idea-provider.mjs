import {hostedQuota} from './idea-quota.mjs';
import {publicDiscovery} from './idea-public-discovery.mjs';
import {commercialProvider} from './idea-commercial.mjs';
import {hostedProvider} from './idea-hosted.mjs';
import {evidenceProvider} from './idea-evidence.mjs';
// Local-only candidate. No cloud fallback, no model downloads, no web search.
export function providerPolicy(env=process.env){return env.IDEA_FORGE_LOCAL_ENABLED==='true'&&env.IDEA_FORGE_EMERGENCY_STOP!=='true'&&env.OLLAMA_NO_CLOUD==='1'&&!env.VERCEL&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/.test(env.IDEA_FORGE_LOCAL_MODEL||'')&&!/cloud/i.test(env.IDEA_FORGE_LOCAL_MODEL)?{enabled:true,model:env.IDEA_FORGE_LOCAL_MODEL}:{enabled:false};}
export function localProvider(env=process.env,transport=fetch){return {available:()=>providerPolicy(env).enabled,async execute(job){const p=providerPolicy(env);if(!p.enabled||job.kind!=='discovery')return {state:'blocked-budget',reason:'Local discovery unavailable or verified research evidence required'};const r=await transport('http://127.0.0.1:11434/api/generate',{method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),headers:{'Content-Type':'application/json'},body:JSON.stringify({model:p.model,stream:false,format:'json',prompt:'Suggest up to three software product concepts. Return JSON {ideas:[{title,problem,audience}]}. These are unverified hypotheses, not market research. Do not invent evidence.',options:{num_predict:700}})});if(!r.ok)throw Error('Local inference failed');const raw=await r.text();if(raw.length>50000)throw Error('Oversized response');const x=JSON.parse(JSON.parse(raw).response);if(!Array.isArray(x.ideas)||!x.ideas.length||x.ideas.length>3)throw Error('Invalid ideas');const ideas=x.ideas.map(i=>{const out={};for(const [k,n] of Object.entries({title:80,problem:320,audience:160})){if(typeof i[k]!=='string'||!i[k].trim()||i[k].length>n)throw Error('Invalid idea');out[k]=i[k].trim()}return out});return {state:'completed',result:{kind:'unverified-hypotheses',ideas}};}}}
export async function setEmergency(db,stopped){if(typeof stopped!=='boolean')throw Error('Invalid stop');const ref=db.collection('ideaForgeControl').doc('provider');await db.runTransaction(async tx=>{const old=await tx.get(ref);if(old.exists)tx.update(ref,{stopped});else tx.create(ref,{stopped});});}
export async function reactivate(db,provider,{clock=Date.now,limit=10}={}){if(!provider.available())return 0;const control=db.collection('ideaForgeControl').doc('provider');const rows=await db.collection('ideaForgeJobs').where('state','==','blocked-budget').orderBy('createdAt').limit(Math.max(1,Math.min(20,limit))).get();let count=0;for(const row of rows.docs){if(await db.runTransaction(async tx=>{const c=await tx.get(control),j=(await tx.get(row.ref)).data();if(c.data()?.stopped||!provider.available()||j?.state!=='blocked-budget'||!(provider.supports?provider.supports(j.kind):j.kind==='discovery')||j.attempts>=3)return false;tx.update(row.ref,{state:'queued',availableAt:clock(),reason:'',updatedAt:clock()});return true;}))count++;}return count;}

export function combinedProvider(env=process.env,transport=fetch,db=null){
 const local=localProvider(env,transport),evidence=evidenceProvider(env,transport),commercial=commercialProvider(env,transport),hosted=hostedProvider(env,transport,hostedQuota(db)),publicSource=publicDiscovery(env,transport);
 return {available:()=>local.available()||hosted.available()||publicSource.available()||evidence.available(),supports:k=>k==='discovery'?(local.available()||hosted.available()||publicSource.available()):evidence.supports(k),async execute(j){
 if(j.kind==='research')return commercial.available()?commercial.execute(j):evidence.execute(j);
 if(j.kind!=='discovery'||env.IDEA_FORGE_EMERGENCY_STOP==='true')return {state:'blocked-budget',reason:'Discovery disabled'};
 // Public leads first when enabled; never bypass a public rate limit with AI.
 if(publicSource.available())return publicSource.execute(j);
 for(const p of [local,hosted]){if(!p.available())continue;try{const r=await p.execute(j);if(r.state==='completed')return r;}catch{/* sanitized failure; next explicitly enabled provider only */}}
 return {state:'blocked-budget',reason:'No qualified discovery provider available'};
 }};
}
