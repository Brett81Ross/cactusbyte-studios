import {adminAuth} from '../../../../lib/firebase-admin';
import {accountEntitlements,publicEntitlement} from '../../../../lib/entitlement-authority';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const origins:Record<string,string>={ 'acelynn-pro':'https://acelynn.vercel.app',ghostlane:'https://ghostlane-app.vercel.app',pocketstomp:'https://pocketstomp-v2-brett81ross.vercel.app',scouttrace:'https://acelynn-scoutrace.vercel.app'};
function context(request:Request){
 const app=new URL(request.url).searchParams.get('appId')||'';
 const origin=request.headers.get('origin');
 const valid=Object.hasOwn(origins,app)&&(!origin||origin===origins[app]);
 const headers=new Headers({'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'});
 if(valid&&origin)headers.set('Access-Control-Allow-Origin',origin);
 return {app,valid,origin,headers};
}
export async function OPTIONS(request:Request){
 const {valid,origin,headers}=context(request);
 if(!valid||!origin||request.headers.get('access-control-request-method')!=='GET'||(request.headers.get('access-control-request-headers')||'').split(',').some(h=>h.trim()&&h.trim().toLowerCase()!=='authorization'))return new Response(null,{status:403,headers});
 headers.set('Access-Control-Allow-Methods','GET');headers.set('Access-Control-Allow-Headers','Authorization');return new Response(null,{status:204,headers});
}
export async function GET(request:Request){
 const {app,valid,headers}=context(request);
 if(!valid)return Response.json({error:'APP_OR_ORIGIN_DENIED'},{status:403,headers});
 const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
 let uid:string;
 try{if(!token)throw Error();uid=(await adminAuth().verifyIdToken(token,true)).uid;if(!uid)throw Error()}catch{return Response.json({error:'AUTH_REQUIRED'},{status:401,headers})}
 try{
 const now=Date.now();const rows=(await accountEntitlements(uid)).filter(r=>r.appId===app).map(r=>publicEntitlement(r,uid,now));
 const row=rows.length===1?rows[0]:null;
 const active=!!row&&row.active===true&&['active','trialing','granted','lifetime'].includes(row.status);
 return Response.json({userId:uid,appId:app,active,expiresAt:active&&row?row.expiresAt:null},{headers});
 }catch{return Response.json({error:'ENTITLEMENTS_UNAVAILABLE'},{status:503,headers})}
}
