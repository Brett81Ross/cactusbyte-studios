import {getFreshSession,getSession} from './firebase-rest';
import type {Session} from './firebase-rest';
import type {ByteLinkEnvelope} from './bytelink';
export type ByteLinkPage={messages:StoredByteLinkMessage[];nextCursor:string|null};
export type StoredByteLinkMessage={id:string;messageId:string;senderUserId:string;sourceApp:string;destinationApp:string;contentType:string;payload:unknown;protocolVersion:string;status:'queued'|'delivered'|'consumed'|'rejected';createdAt?:unknown;consumedAt?:unknown};
async function call(path:string,body?:unknown,authenticatedSession?:Session,expectedUid?:string){
 const uid=expectedUid??authenticatedSession?.uid??getSession()?.uid;
 const session=authenticatedSession??await getFreshSession();if(!session)throw new Error('CactusByte ID™ is required for ByteLink™.');
 if(!uid||session.uid!==uid||getSession()?.uid!==uid)throw new Error('ByteLink session changed. Please sign in again.');
 const response=await fetch(`/api/bytelink${path}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${session.idToken}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});
 const data=await response.json();if(getSession()?.uid!==uid)throw new Error('ByteLink session changed. Please sign in again.');if(!response.ok)throw new Error(data.error||'ByteLink unavailable');return data;
}
export async function enqueueByteLink(envelope:ByteLinkEnvelope,expectedUid?:string):Promise<StoredByteLinkMessage>{
 const uid=expectedUid??getSession()?.uid;
 const session=await getFreshSession();if(!session)throw new Error('CactusByte ID™ is required for ByteLink™.');
 if(!uid||session.uid!==uid||getSession()?.uid!==uid)throw new Error('ByteLink session changed. Please sign in again.');
 const nonce=globalThis.crypto.randomUUID();
 const started=performance.now();
 let clock;
 try{clock=await call(`?box=clock&nonce=${encodeURIComponent(nonce)}`,undefined,session);}
 catch{throw new Error('ByteLink clock synchronization unavailable. Please try again.');}
 const elapsed=performance.now()-started;
 // Fail closed on missing, mismatched, invalid or slow samples. Never trust device wall time.
 if(clock?.nonce!==nonce||!Number.isSafeInteger(clock.serverTime)||clock.serverTime<=0||clock.serverTime>8.64e15||!Number.isFinite(elapsed)||elapsed<0||elapsed>15000)throw new Error('ByteLink clock synchronization unavailable. Please try again.');
 if(getSession()?.uid!==session.uid)throw new Error('ByteLink session changed. Please sign in again.');
 const timestamp=new Date(clock.serverTime).toISOString();
 // Preserve message ID and payload; no automatic retry after an ambiguous POST.
 return call('',{action:'enqueue',envelope:{...envelope,timestamp}},session);
}
export async function myByteLinkOutbox(expectedUid?:string):Promise<StoredByteLinkMessage[]>{return(await call('?box=outbox',undefined,undefined,expectedUid)).messages;}
export async function destinationInbox(destinationApp:string,expectedUid?:string):Promise<StoredByteLinkMessage[]>{return(await call(`?box=inbox&destinationApp=${encodeURIComponent(destinationApp)}`,undefined,undefined,expectedUid)).messages;}
export async function markConsumed(id:string,expectedUid?:string){return call('',{action:'consume',id},undefined,expectedUid);}
export async function byteLinkPage(box:'inbox'|'outbox',destinationApp:string,cursor?:string,expectedUid?:string):Promise<ByteLinkPage>{
 const q=new URLSearchParams({box,pageSize:'30'});if(box==='inbox')q.set('destinationApp',destinationApp);if(cursor)q.set('cursor',cursor);
 return call(`?${q.toString()}`,undefined,undefined,expectedUid);
}
