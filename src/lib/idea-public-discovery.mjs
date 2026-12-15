// No API key, paid fallback, or private user context. Public discussion leads only.
export function publicDiscovery(env=process.env,transport=fetch){
 const available=()=>env.IDEA_FORGE_PUBLIC_DISCOVERY==='true'&&env.IDEA_FORGE_EMERGENCY_STOP!=='true';
 return {available,async execute(job){
 if(!available()||job.kind!=='discovery')return {state:'blocked-budget',reason:'Public discovery disabled'};
 const r=await transport('https://hn.algolia.com/api/v1/search_by_date?query=Ask%20HN&tags=story&hitsPerPage=15',{redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
 if([403,429].includes(r.status))return {state:'blocked-budget',reason:'Public source rate limited'};
 if(!r.ok)throw Error('Public discovery unavailable');
 const reader=r.body.getReader();let size=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>150000)throw Error('Oversized discovery');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const hits=JSON.parse(Buffer.concat(chunks).toString()).hits;if(!Array.isArray(hits))throw Error('Invalid discovery');
 const leads=[...new Map(hits.filter(h=>typeof h.title==='string'&&/^Ask HN:/i.test(h.title)&&/^\d{1,20}$/.test(h.objectID)).map(h=>[h.objectID,{title:h.title.slice(0,160),url:'https://news.ycombinator.com/item?id='+h.objectID}])).values()].slice(0,5);
 return {state:'completed',result:{kind:'public-discovery-leads',leads,ideas:[],confidence:'Discussion leads only; no validated demand or AI-generated concepts'}};
 }};
}
