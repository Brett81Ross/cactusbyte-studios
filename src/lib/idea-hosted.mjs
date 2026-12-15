// Opt-in only. Operator must verify a dedicated unpaid project; a key alone is not proof.
export function hostedProvider(env=process.env,transport=fetch,reserve=async()=>false){
 const available=()=>env.IDEA_FORGE_HOSTED_ENABLED==='true'&&env.IDEA_FORGE_UNPAID_PROJECT_CONFIRMED==='true'&&env.IDEA_FORGE_EMERGENCY_STOP!=='true'&&!!env.IDEA_FORGE_GEMINI_KEY;
 return {available,async execute(job){
 if(!available()||job.kind!=='discovery')return {state:'blocked-budget',reason:'Unpaid hosted discovery not configured'};
 if(!await reserve())return {state:'blocked-budget',reason:'Persistent hosted quota unavailable or exhausted'};
 if(!available())return {state:'blocked-budget',reason:'Hosted disabled'};
 const r=await transport('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json','x-goog-api-key':env.IDEA_FORGE_GEMINI_KEY},body:JSON.stringify({contents:[{parts:[{text:'Suggest up to three software product concepts. Return JSON {ideas:[{title,problem,audience}]}. These are unverified hypotheses. Do not invent evidence.'}]}],generationConfig:{responseMimeType:'application/json',maxOutputTokens:700}})});
 if([401,403,429].includes(r.status))return {state:'blocked-budget',reason:'Hosted provider authorization or quota unavailable'};
 if(!r.ok)throw Error('Hosted inference unavailable');
 const raw=await r.text();if(raw.length>50000)throw Error('Oversized response');
 const x=JSON.parse(JSON.parse(raw).candidates?.[0]?.content?.parts?.[0]?.text);if(!Array.isArray(x.ideas)||!x.ideas.length||x.ideas.length>3)throw Error('Invalid ideas');
 const ideas=x.ideas.map(i=>Object.fromEntries(Object.entries({title:80,problem:320,audience:160}).map(([k,n])=>{if(typeof i[k]!=='string'||!i[k].trim()||i[k].length>n)throw Error('Invalid idea');return [k,i[k].trim()]})));
 return {state:'completed',result:{kind:'unverified-hypotheses',ideas}};
 }};
}
