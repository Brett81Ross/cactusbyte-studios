import {adminAuth} from '../../../lib/firebase-admin';
import {accountEntitlements,publicEntitlement} from '../../../lib/entitlement-authority';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};
export async function GET(request:Request){
 const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
 if(!token)return Response.json({error:'AUTH_REQUIRED'},{status:401,headers});
 let uid:string;
 try{uid=(await adminAuth().verifyIdToken(token,true)).uid;if(!uid)throw Error()}catch{return Response.json({error:'AUTH_REQUIRED'},{status:401,headers})}
 try{const now=Date.now();return Response.json({userId:uid,entitlements:(await accountEntitlements(uid)).map(r=>publicEntitlement(r,uid,now))},{headers})}catch{return Response.json({error:'ENTITLEMENTS_UNAVAILABLE'},{status:503,headers})}
}
