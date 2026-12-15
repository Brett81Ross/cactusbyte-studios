import {adminDb} from './firebase-admin';
import {studioApps} from '../data/apps';
import {accessIsActive} from './billing-access';
const known=new Set(studioApps.map(a=>a.id));
function expiry(value:unknown):string|null {
 if(value==null)return null;
 const ms=typeof value==='string'?Date.parse(value):typeof value==='object'&&'toMillis' in value&&typeof value.toMillis==='function'?value.toMillis():NaN;
 if(!Number.isFinite(ms)||Math.abs(ms)>8640000000000000)throw Error('INVALID_EXPIRY');
 return new Date(ms).toISOString();
}
// Only expose the access decision, never customer IDs, subscription IDs or coupon hashes.
export function publicEntitlement(row:Record<string,unknown>,uid:string,now=Date.now()){
 if(row.userId!==uid||typeof row.appId!=='string'||!known.has(row.appId))throw Error('ENTITLEMENT_IDENTITY');
 const source=typeof row.source==='string'?row.source:'';
 const status=typeof row.status==='string'?row.status:'';
 let expiresAt:string|null=null,validExpiry=true;
 try{expiresAt=expiry(row.expiresAt)}catch{validExpiry=false}
 const active=validExpiry&&(source!=='stripe'||expiresAt!==null)&&accessIsActive({active:typeof row.active==='boolean'?row.active:undefined,status,expiresAt},now);
 return {userId:uid,appId:row.appId,source,status,plan:typeof row.plan==='string'?row.plan:'',active,expiresAt};
}
export async function accountEntitlements(uid:string){
 // Bounded query covers legacy grants as well as canonical paid documents. Never truncate silently.
 const snapshot=await adminDb().collection('entitlements').where('userId','==',uid).limit(101).get();
 if(snapshot.docs.length>100)throw Error('ENTITLEMENT_LIMIT');
 return snapshot.docs.map(d=>{const row=d.data();publicEntitlement(row,uid);return row});
}
