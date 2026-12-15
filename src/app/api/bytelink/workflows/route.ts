import {FieldPath} from "firebase-admin/firestore";
import {encodeWorkflowCursor,decodeWorkflowCursor} from "../../../../lib/bytelink-workflow-page";
import {createPublicKey} from 'node:crypto';
import {adminAuth,adminDb} from '../../../../lib/firebase-admin';
import {readServiceHeaders,verifyServiceRequest,sha256} from '../../../../lib/bytelink-service.mjs';
import {WORKFLOW_VERSION,APPRAISAL_KIND,WORKFLOW_ROUTES,GRANT_TTL,assertFields,workflowRoute,normalizeWorkflowPayload,payloadDigest,makeSourceGrant,sourceGrantId,makeImportTicket,parseImportTicket,workflowId,publicWorkflow,verifiedPayload,approveWorkflow,claimWorkflow,receiptWorkflow} from '../../../../lib/bytelink-workflow-contract.mjs';
import {ESTIMATE_KIND,estimateRouteEnabled,assertEstimateEnvironment,uuidV7} from '../../../../lib/bytelink-estimate-carrier.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const enabled=()=>process.env.BYTELINK_WORKFLOWS_ENABLED==='true'&&/^[A-Za-z0-9._:-]{3,128}$/.test(process.env.BYTELINK_WORKFLOW_AUDIENCE||'');
async function userIdentity(request:Request){const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];if(!token)return null;try{return(await adminAuth().verifyIdToken(token,true)).uid;}catch{return null;}}
const fail=(code:string)=>{throw Error(code)};
function routeAllowed(kind:string){workflowRoute(kind);if(kind===ESTIMATE_KIND&&!estimateRouteEnabled())fail('ROUTE_DISABLED');}
function checkEstimateRoute(kind:string,payload:any){routeAllowed(kind);if(kind===ESTIMATE_KIND)assertEstimateEnvironment(payload);}
function activeKey(data:any,app:string,kind:string){if(data?.enabled!==true||data.appId!==app||!Array.isArray(data.workflows)||!data.workflows.includes(kind)||typeof data.keyId!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(data.keyId)||typeof data.publicKeyPem!=='string'||data.publicKeyPem.length>4096)return false;try{return createPublicKey(data.publicKeyPem).asymmetricKeyType==='ed25519';}catch{return false;}}
async function readBounded(request:Request){const reader=request.body?.getReader();if(!reader)throw Error('INVALID_BODY');const chunks:Uint8Array[]=[];let n=0;while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>20000){await reader.cancel();throw Error('BODY_TOO_LARGE')}chunks.push(value);}try{const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));return{raw,body:JSON.parse(raw)}}catch{return fail('INVALID_BODY')}}
function errorResponse(error:unknown){const code=error instanceof Error?error.message:'';const status=({SERVICE_AUTH_REQUIRED:401,SERVICE_FORBIDDEN:403,SIGN_IN_REQUIRED:401,NOT_FOUND:404,INVALID_TICKET:403,GRANT_EXPIRED:409,WORKFLOW_STATE:409,REPLAY:409,ROUTE_DISABLED:503,BODY_TOO_LARGE:413,INVALID_CURSOR:400,INVALID_BODY:400,INVALID_PAYLOAD:400,INVALID_RECEIPT:400,INVALID_WORKFLOW:400,UNSUPPORTED_WORKFLOW:400,RATE_LIMIT:429} as Record<string,number>)[code];return json({error:status?code:'BYTELINK_UNAVAILABLE'},status||503);}
export async function GET(request:Request){
 const uid=await userIdentity(request);if(!uid)return json({error:'SIGN_IN_REQUIRED'},401);
 if(!enabled())return json({enabled:false,workflows:[],grants:[],capabilities:[]});
 try{const db=adminDb();const url=new URL(request.url);const cursors={workflows:url.searchParams.get('workflowCursor'),grants:url.searchParams.get('grantCursor')};
  const page=async(collection:string,kind:'workflows'|'grants')=>{
   if(cursors[kind]===null&&Object.values(cursors).some(v=>v!==null))return {docs:[],next:null};
   let query=db.collection(collection).where('uid','==',uid).orderBy('createdAt','desc').orderBy(FieldPath.documentId(),'desc');
   const cursor=cursors[kind];if(cursor!==null){const position=decodeWorkflowCursor(uid,kind,cursor);query=query.startAfter(position.createdAt,position.id);}
   const snapshot=await query.limit(51).get(),docs=snapshot.docs.slice(0,50),last=docs[docs.length-1];
   return {docs,next:snapshot.docs.length>50?encodeWorkflowCursor(uid,kind,{createdAt:last.data().createdAt,id:last.id}):null};
  };
  const [rows,grants,source,dest]=await Promise.all([page('byteLinkWorkflows','workflows'),page('byteLinkWorkflowGrants','grants'),db.collection('byteLinkServiceKeys').doc('machzero').get(),db.collection('byteLinkServiceKeys').doc('hustle-first').get()]);
  const capabilities:{kind:string;sourceApp:string;destinationApp:string;label:string;credentialsConfigured:boolean}[]=[{kind:APPRAISAL_KIND,...WORKFLOW_ROUTES[APPRAISAL_KIND],credentialsConfigured:activeKey(source.data(),'machzero',APPRAISAL_KIND)&&activeKey(dest.data(),'hustle-first',APPRAISAL_KIND)}];
  if(estimateRouteEnabled()){const route=WORKFLOW_ROUTES[ESTIMATE_KIND], [a,b]=await Promise.all([db.collection('byteLinkServiceKeys').doc(route.sourceApp).get(),db.collection('byteLinkServiceKeys').doc(route.destinationApp).get()]);capabilities.push({kind:ESTIMATE_KIND,...route,credentialsConfigured:activeKey(a.data(),route.sourceApp,ESTIMATE_KIND)&&activeKey(b.data(),route.destinationApp,ESTIMATE_KIND)});}
  return json({enabled:true,workflows:rows.docs.map(d=>publicWorkflow(d.id,d.data())),grants:grants.docs.map(d=>({id:d.id,kind:d.data().kind,status:d.data().status,expiresAt:d.data().expiresAt})),capabilities,nextWorkflowCursor:rows.next,nextGrantCursor:grants.next});
 }catch(error){return errorResponse(error)}
}
export async function POST(request:Request){
 if(!enabled())return json({error:'ROUTE_DISABLED'},503);
 // Server-to-server requests and end-user requests use distinct, non-interchangeable authorities.
 const service=request.headers.has('x-bytelink-app');let serviceFields:any;let uid:string|null=null;
 try{
  if(service){if(request.headers.has('authorization'))return json({error:'SERVICE_FORBIDDEN'},403);serviceFields=readServiceHeaders(request.headers,process.env.BYTELINK_WORKFLOW_AUDIENCE);}
  else{uid=await userIdentity(request);if(!uid)return json({error:'SIGN_IN_REQUIRED'},401);}
  const {raw,body}=await readBounded(request);if(body?.version!==WORKFLOW_VERSION||typeof body.action!=='string')return json({error:'INVALID_BODY'},400);
  const db=adminDb();const grants=db.collection('byteLinkWorkflowGrants'),workflows=db.collection('byteLinkWorkflows'),keys=db.collection('byteLinkServiceKeys'),replays=db.collection('byteLinkServiceReplay');
  if(!service){
   if(body.action==='grant'){
    assertFields(body,['version','action','kind']);routeAllowed(body.kind);const route=workflowRoute(body.kind);const grant=makeSourceGrant();const now=Date.now();const rateRef=db.collection('byteLinkWorkflowRate').doc(sha256(uid!));
    await db.runTransaction(async tx=>{const [source,dest,rate]=await Promise.all([tx.get(keys.doc(route.sourceApp)),tx.get(keys.doc(route.destinationApp)),tx.get(rateRef)]);if(!activeKey(source.data(),route.sourceApp,body.kind)||!activeKey(dest.data(),route.destinationApp,body.kind))fail('ROUTE_DISABLED');const bucket=Math.floor(now/GRANT_TTL),prior=rate.data(),count=prior?.bucket===bucket?Number(prior.count):0;if(!Number.isSafeInteger(count)||count<0||count>=5)fail('RATE_LIMIT');tx.set(rateRef,{bucket,count:count+1});tx.create(grants.doc(grant.id),{uid,kind:body.kind,status:'open',createdAt:now,expiresAt:now+GRANT_TTL});});
    return json({grantId:grant.id,ticket:grant.ticket,expiresAt:now+GRANT_TTL},201);
   }
   if(body.action==='revokeGrant'){
    assertFields(body,['version','action','grantId']);const ref=grants.doc(workflowId(body.grantId));await db.runTransaction(async tx=>{const d=await tx.get(ref);if(!d.exists||d.data()!.uid!==uid)fail('NOT_FOUND');if(d.data()!.status!=='open')fail('WORKFLOW_STATE');tx.update(ref,{status:'revoked'});});return json({ok:true});
   }
   if(body.action==='approve'||body.action==='cancel'){
    assertFields(body,body.action==='approve'?['version','action','id','digest']:['version','action','id']);const id=workflowId(body.id),ref=workflows.doc(id);const ticket=makeImportTicket(id);const now=Date.now();
    await db.runTransaction(async tx=>{const d=await tx.get(ref);if(!d.exists||d.data()!.uid!==uid)fail('NOT_FOUND');const row=d.data()!;if(body.action==='cancel'){if(!['proposed','ready'].includes(row.status))fail('WORKFLOW_STATE');tx.update(ref,{status:'cancelled',importTicketHash:null,updatedAt:now});return;}
     checkEstimateRoute(row.kind,row.payload);const route=workflowRoute(row.kind);const [source,dest]=await Promise.all([tx.get(keys.doc(route.sourceApp)),tx.get(keys.doc(route.destinationApp))]);if(!activeKey(source.data(),route.sourceApp,row.kind)||!activeKey(dest.data(),route.destinationApp,row.kind))fail('ROUTE_DISABLED');const attempts=Number(row.approvalAttempts||0);if(!Number.isSafeInteger(attempts)||attempts<0||attempts>=10)fail('RATE_LIMIT');tx.update(ref,{...approveWorkflow(row,body.digest,now),approvalAttempts:attempts+1,importTicketHash:ticket.hash,importExpiresAt:now+GRANT_TTL});});
    return json(body.action==='cancel'?{ok:true}:{ticket:ticket.ticket,expiresAt:now+GRANT_TTL});
   }
   return json({error:'INVALID_BODY'},400);
  }
  // Credential registration and durable nonce consumption share the same transaction as each mutation.
  const result=await db.runTransaction(async tx=>{
   const now=Date.now();const registration=await tx.get(keys.doc(serviceFields.app));const key=registration.data();
   if(body.action==='propose'){
    assertFields(body,['version','action','kind','ticket','payload']);routeAllowed(body.kind);const route=workflowRoute(body.kind);const auth=verifyServiceRequest(serviceFields,raw,key,body.kind,now);if(auth.app!==route.sourceApp)fail('SERVICE_FORBIDDEN');
    const grantId=sourceGrantId(body.ticket),grantRef=grants.doc(grantId),id=sha256(`workflow:${grantId}`),ref=workflows.doc(id),nonceRef=replays.doc(auth.nonceId);
    const [grant,existing,nonce,destinationKey]=await Promise.all([tx.get(grantRef),tx.get(ref),tx.get(nonceRef),tx.get(keys.doc(route.destinationApp))]);if(nonce.exists)fail('REPLAY');if(!activeKey(destinationKey.data(),route.destinationApp,body.kind))fail('ROUTE_DISABLED');
    const g=grant.data();if(!g||g.kind!==body.kind||typeof g.uid!=='string')fail('INVALID_TICKET');const payload=normalizeWorkflowPayload(body.kind,body.payload),digest=payloadDigest(body.kind,payload);checkEstimateRoute(body.kind,payload);
    if(g.status==='used'){if(!existing.exists||existing.data()!.uid!==g.uid||existing.data()!.digest!==digest)fail('WORKFLOW_STATE');const attempts=Number(g.proposalAttempts||1);if(!Number.isSafeInteger(attempts)||attempts<1||attempts>=20)fail('RATE_LIMIT');tx.update(grantRef,{proposalAttempts:attempts+1});tx.create(nonceRef,{app:auth.app,createdAt:now});return{id,status:existing.data()!.status,duplicate:true};}
    if(g.status!=='open'||!Number.isFinite(g.expiresAt)||now>g.expiresAt)fail('GRANT_EXPIRED');if(existing.exists)fail('WORKFLOW_STATE');
    tx.create(ref,{uid:g.uid,kind:body.kind,sourceApp:route.sourceApp,destinationApp:route.destinationApp,payload,digest,status:'proposed',createdAt:now,updatedAt:now});tx.update(grantRef,{status:'used',workflowId:id,proposalAttempts:1});tx.create(nonceRef,{app:auth.app,createdAt:now});return{id,status:'proposed',duplicate:false};
   }
   if(body.action==='claim'||body.action==='receipt'){
    const kind=Object.hasOwn(body,'kind')?body.kind:APPRAISAL_KIND;routeAllowed(kind);const contractor=kind===ESTIMATE_KIND;const fields=body.action==='claim'?['version','action','ticket','accountBinding']:['version','action','ticket','accountBinding','digest','recordRef'];assertFields(body,contractor?[...fields,'kind','destinationOrgId']:fields);const auth=verifyServiceRequest(serviceFields,raw,key,kind,now);if(auth.app!==workflowRoute(kind).destinationApp)fail('SERVICE_FORBIDDEN');const ticket=parseImportTicket(body.ticket);const ref=workflows.doc(ticket.id),doc=await tx.get(ref);if(!doc.exists)fail('NOT_FOUND');const row=doc.data()!;if(row.kind!==kind||row.destinationApp!==auth.app)fail('SERVICE_FORBIDDEN');checkEstimateRoute(kind,row.payload);if(contractor&&(typeof body.destinationOrgId!=='string'||!uuidV7.test(body.destinationOrgId)||body.destinationOrgId!==row.payload.destinationOrgId))fail('SERVICE_FORBIDDEN');
    if(body.action==='claim'){const sourceRoute=workflowRoute(kind),sourceKey=await tx.get(keys.doc(sourceRoute.sourceApp));if(!activeKey(sourceKey.data(),sourceRoute.sourceApp,kind))fail('ROUTE_DISABLED');}
    const nonceRef=replays.doc(auth.nonceId),nonce=await tx.get(nonceRef);if(nonce.exists)fail('REPLAY');
    if(body.action==='receipt'&&!contractor&&body.recordRef!==`bl_${ticket.id}`)fail('INVALID_RECEIPT');
    const patch=body.action==='claim'?claimWorkflow(row,ticket.hash,body.accountBinding,now):receiptWorkflow(row,ticket.hash,body.accountBinding,body.digest,body.recordRef,now);
    const counter=body.action==='claim'?'claimAttempts':'receiptAttempts';const attempts=Number(row[counter]||0);if(!Number.isSafeInteger(attempts)||attempts<0||attempts>=30)fail('RATE_LIMIT');tx.update(ref,{...patch,[counter]:attempts+1});tx.create(nonceRef,{app:auth.app,createdAt:now});const next:Record<string,unknown>={...row,...patch};return body.action==='claim'?{id:ticket.id,kind:row.kind,payload:verifiedPayload(row),digest:row.digest,status:next.status,receipt:next.receipt??null}:{id:ticket.id,status:next.status,receipt:next.receipt};
   }
   return fail('INVALID_BODY');
  });return json(result);
 }catch(error){return errorResponse(error)}
}
