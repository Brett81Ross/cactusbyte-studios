// Public metadata only; no paid inference or arbitrary URL fetching.
export function evidenceProvider(env=process.env,transport=fetch){
 const enabled=()=>env.IDEA_FORGE_PUBLIC_RESEARCH==='true'&&env.IDEA_FORGE_EMERGENCY_STOP!=='true';
 return {available:enabled,supports:k=>k==='research'&&enabled(),async execute(job){
 if(!enabled()||job.kind!=='research'||!job.context)return {state:'blocked-budget',reason:'Public research disabled or context missing'};
 const query=String(job.context.title||'').trim().slice(0,80);if(!query)throw Error('Missing title');
 const url=new URL('https://api.crossref.org/works');url.searchParams.set('query.bibliographic',query);url.searchParams.set('rows','5');url.searchParams.set('select','DOI,title,published');
 const response=await transport(url.href,{redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});if(!response.ok)throw Error('Evidence source unavailable');
 const raw=await response.text();if(raw.length>150000)throw Error('Oversized evidence');const items=JSON.parse(raw).message?.items;if(!Array.isArray(items))throw Error('Invalid evidence');
 const sources=[...new Map(items.filter(i=>typeof i.DOI==='string'&&/^10\.\d{4,9}\/[\w.()/:;-]+$/i.test(i.DOI)&&typeof i.title?.[0]==='string').map(i=>[i.DOI.toLowerCase(),{title:i.title[0].slice(0,160),url:'https://doi.org/'+i.DOI}])).values()];
 return {state:'completed',result:{kind:'public-literature-leads',research:{market:'Demand not established. Literature metadata is not customer validation.',competition:'Competitor pricing and product availability not established.',revenue:'No revenue estimate; willingness to pay remains untested.',feasibility:'Review relevant publications and validate technical requirements.',risks:'Search results may be unrelated; full text and claims have not been verified.',nextSteps:'Review source relevance, interview customers and investigate competing products.',sources,confidence:'Unverified literature leads; not market research'}}};
 }};
}
