import {commercialProvider} from '../src/lib/idea-commercial.mjs';
import {evidenceProvider} from '../src/lib/idea-evidence.mjs';
import {reviewEvidence} from '../src/lib/idea-market.mjs';
const env={IDEA_FORGE_PUBLIC_RESEARCH:'true',IDEA_FORGE_COMMERCIAL_RESEARCH:'true'};
const job={kind:'research',context:{title:'garden'}};
async function probe(url,options){
 const info={time:new Date().toISOString(),url:String(url)};
 try{
  const response=await fetch(url,options);
  console.log({...info,status:response.status,type:response.headers.get('content-type')});
  return response;
 }catch(e){console.log({...info,error:e.cause?.code||e.name});throw e}
}
for(const provider of [commercialProvider,evidenceProvider]){
 try{const r=await provider(env,probe).execute(job);console.log(r.state,r.result?.kind,JSON.stringify(r.result?.research?.availability));}
 catch(e){console.log('Unavailable',e.message)}
}
const feed=await reviewEvidence({title:'Public listing',url:'https://apps.apple.com/us/app/id284882215'},async u=>(await probe(u,{redirect:'error',signal:AbortSignal.timeout(8000)})).json(),new Date().toISOString());
console.log('Review status',feed.status,feed.rows.length);
