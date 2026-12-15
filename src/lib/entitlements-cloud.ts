import {getSession,getFreshSession} from "./firebase-rest";

export type EntitlementRecord={
 id?:string;
 userId:string;
 appId:string;
 status?:string;
 active?:boolean;
 source?:string;
 plan?:string;
 expiresAt?:string|null;
 createdAt?:string;
 updatedAt?:string;
};

import {accessIsActive} from "./billing-access";
export function entitlementIsActive(record:EntitlementRecord){return accessIsActive(record);}

export async function myEntitlements(expectedUid?:string):Promise<EntitlementRecord[]>{
 const uid=expectedUid??getSession()?.uid;
 if(!uid)return[];
 const session=await getFreshSession();
 if(!session||session.uid!==uid||getSession()?.uid!==uid)throw Error('Account changed.');
 const response=await fetch('/api/entitlements',{headers:{Authorization:`Bearer ${session.idToken}`},cache:'no-store',signal:AbortSignal.timeout(10000)});
 const data=await response.json();
 if(!response.ok||getSession()?.uid!==uid||data.userId!==uid||!Array.isArray(data.entitlements)||data.entitlements.some((r:EntitlementRecord)=>!r||r.userId!==uid))throw Error('Entitlement verification unavailable.');
 return data.entitlements;
}
