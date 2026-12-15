import {FieldValue,FieldPath,type Query} from 'firebase-admin/firestore';
import {adminAuth,adminDb} from '../../../lib/firebase-admin';
import {releaseTruthRecords} from '../../../data/release-truth';
import {BYTELINK_PROTOCOL_VERSION,type ByteLinkEnvelope} from '../../../lib/bytelink';
import {byteLinkId,byteLinkKey,signByteLink,validateEnvelope,verifyByteLink} from '../../../lib/bytelink-security';
import {encodePageCursor,decodePageCursor,type PageScope} from '../../../lib/bytelink-page';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store'};
const apps=new Set(releaseTruthRecords.map(x=>x.appId));
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
async function identity(request:Request){
 const match=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i);
 if(!match)return null;
 try{return(await adminAuth().verifyIdToken(match[1],true)).uid;}catch{return null;}
}
function authentic(uid:string,data:Record<string,unknown>){
 try{return data.senderUserId===uid&&data.recipientUserId===uid&&verifyByteLink(uid,data.envelope as ByteLinkEnvelope,data.signature);}catch{return false;}
}
function view(id:string,data:Record<string,unknown>){
 const e=data.envelope as ByteLinkEnvelope;
 return{id,senderUserId:data.senderUserId,...e,status:data.status,createdAt:data.createdAt,consumedAt:data.consumedAt??null};
}
export async function GET(request:Request){
 const uid=await identity(request);if(!uid)return json({error:'SIGN_IN_REQUIRED'},401);
 try{
  byteLinkKey();
  const url=new URL(request.url),box=url.searchParams.get('box')||'outbox',destination=url.searchParams.get('destinationApp');
  // Authenticated, uncached clock sample; no database reads or writes.
  if(box==='clock'){
   const nonce=url.searchParams.get('nonce');
   if(!nonce||!/^[-A-Za-z0-9_]{16,100}$/.test(nonce))return json({error:'INVALID_QUERY'},400);
   return json({serverTime:Date.now(),nonce});
  }
  if(!['outbox','inbox'].includes(box)||box==='inbox'&&(!destination||!apps.has(destination)))return json({error:'INVALID_QUERY'},400);
  // Partition by verified Firebase identity, never by caller-supplied sender.
  const rawSize=url.searchParams.get('pageSize'),cursor=url.searchParams.get('cursor');
  const pageSize=rawSize===null?100:Number(rawSize);
  if(!Number.isInteger(pageSize)||pageSize<1||pageSize>100||cursor!==null&&cursor.length>1100)return json({error:'INVALID_QUERY'},400);
  const collection=adminDb().collection(`byteLinkUsers/${uid}/messages`);
  let query:Query=collection;
  if(box==='inbox')query=query.where('envelope.destinationApp','==',destination);
  query=query.orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
  const scope:PageScope={uid,box:box as 'inbox'|'outbox',destination:box==='inbox'?destination:null};
  if(cursor){try{const position=decodePageCursor(scope,cursor);query=query.startAfter(position.createdAt,position.id);}catch{return json({error:'INVALID_CURSOR'},400);}}
  const rows=await query.limit(pageSize+1).get();
  const scanned=rows.docs.slice(0,pageSize);
  const messages=scanned.filter(d=>authentic(uid,d.data())).map(d=>view(d.id,d.data()));
  return json({messages,nextCursor:rows.docs.length>pageSize?encodePageCursor(scope,{createdAt:scanned[scanned.length-1].data().createdAt,id:scanned[scanned.length-1].id}):null,protocolVersion:BYTELINK_PROTOCOL_VERSION,transport:'authenticated-user-notes',appToAppSigning:false});
 }catch{return json({error:'BYTELINK_UNAVAILABLE'},503);}
}
export async function POST(request:Request){
 const uid=await identity(request);if(!uid)return json({error:'SIGN_IN_REQUIRED'},401);
 try{
  byteLinkKey();
  // Enforce a byte limit even for chunked requests, before JSON allocation.
  const reader=request.body?.getReader();if(!reader)return json({error:'INVALID_BODY'},400);
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>20000){await reader.cancel();return json({error:'BODY_TOO_LARGE'},413);}chunks.push(value);}
  let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return json({error:'INVALID_BODY'},400);}
  const db=adminDb();
  if(body?.action==='consume'){
   if(typeof body.id!=='string'||!/^[a-f0-9]{64}$/.test(body.id))return json({error:'INVALID_ID'},400);
   const ref=db.collection(`byteLinkUsers/${uid}/messages`).doc(body.id);
   await db.runTransaction(async tx=>{const doc=await tx.get(ref);if(!doc.exists||!authentic(uid,doc.data()!))throw new Error('MESSAGE_NOT_FOUND');if(doc.data()!.status==='consumed')throw new Error('REPLAY');tx.update(ref,{status:'consumed',consumedAt:new Date().toISOString()});});
   return json({ok:true});
  }
  if(body?.action!=='enqueue')return json({error:'INVALID_ACTION'},400);
  const envelope=validateEnvelope(body.envelope,apps);
  const id=byteLinkId(uid,envelope.messageId),ref=db.collection(`byteLinkUsers/${uid}/messages`).doc(id);
  const signature=signByteLink(uid,envelope);
  const data={senderUserId:uid,recipientUserId:uid,envelope,signature,status:'queued',createdAt:new Date().toISOString()};
  // Immutable tombstone survives consumption and process restarts. Never TTL/delete replay records.
  const replay=db.collection('byteLinkReplay').doc(id);
  await db.runTransaction(async tx=>{const prior=await tx.get(replay);if(prior.exists)throw new Error('REPLAY');tx.create(replay,{uid,messageId:envelope.messageId,createdAt:FieldValue.serverTimestamp()});tx.create(ref,data);});
  return json(view(id,data),201);
 }catch(error){
  const code=error instanceof Error?error.message:'';
  if(code==='REPLAY')return json({error:code},409);
  if(code==='MESSAGE_NOT_FOUND')return json({error:code},404);
  if(['INVALID_ENVELOPE','INVALID_ROUTE','INVALID_PERMISSION','STALE_MESSAGE','INVALID_PAYLOAD'].includes(code))return json({error:code},400);
  return json({error:'BYTELINK_UNAVAILABLE'},503);
 }
}
