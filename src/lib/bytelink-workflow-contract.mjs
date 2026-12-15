// Proprietary application workflow contract, versioned independently of legacy notes.
import {randomBytes} from 'node:crypto';
import {sha256} from './bytelink-service.mjs';
import {ESTIMATE_KIND,ESTIMATE_SOURCE,ESTIMATE_DESTINATION,normalizeEstimateCarrier,estimateDigest,uuidV7} from './bytelink-estimate-carrier.mjs';
export const WORKFLOW_VERSION='1.1';
export const APPRAISAL_KIND='appraisal.listing.v1';
export const WORKFLOW_ROUTES=Object.freeze({[APPRAISAL_KIND]:Object.freeze({sourceApp:'machzero',destinationApp:'hustle-first',label:'MachZero appraisal → Hustle First private listing'}),[ESTIMATE_KIND]:Object.freeze({sourceApp:ESTIMATE_SOURCE,destinationApp:ESTIMATE_DESTINATION,label:'SchismMatrix estimate → RIVETEX preliminary intake'})});
export const GRANT_TTL=15*60_000, RECOVERY_TTL=24*60*60_000;
const hex=/^[a-f0-9]{64}$/;
const secret=/^[A-Za-z0-9_-]{43}$/;
const conditions=['New','Like New','Excellent','Good','Fair','Poor','Unknown'];
export function assertFields(value,fields){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==fields.length||!fields.every(f=>Object.hasOwn(value,f)))throw Error('INVALID_BODY');return value;}
function text(v,max){if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v))throw Error('INVALID_PAYLOAD');return v.trim();}
export function workflowRoute(kind){if(typeof kind!=='string'||!Object.hasOwn(WORKFLOW_ROUTES,kind))throw Error('UNSUPPORTED_WORKFLOW');return WORKFLOW_ROUTES[kind];}
export function normalizeAppraisalPayload(value){
 assertFields(value,['title','description','priceCents','condition','sourceRef']);
 if(!Number.isSafeInteger(value.priceCents)||value.priceCents<1||value.priceCents>100_000_000||!conditions.includes(value.condition)||typeof value.sourceRef!=='string'||!hex.test(value.sourceRef))throw Error('INVALID_PAYLOAD');
 return {title:text(value.title,120),description:text(value.description,4000),priceCents:value.priceCents,condition:value.condition,sourceRef:value.sourceRef};
}
export function normalizeWorkflowPayload(kind,payload){workflowRoute(kind);return kind===ESTIMATE_KIND?normalizeEstimateCarrier(payload):normalizeAppraisalPayload(payload);}
export function payloadDigest(kind,payload){workflowRoute(kind);return kind===ESTIMATE_KIND?estimateDigest(payload):sha256(JSON.stringify([kind,normalizeAppraisalPayload(payload)]));}
export function makeSourceGrant(){const ticket=randomBytes(32).toString('base64url');return{ticket,id:sha256(ticket)};}
export function sourceGrantId(ticket){if(typeof ticket!=='string'||!secret.test(ticket))throw Error('INVALID_TICKET');return sha256(ticket);}
export function makeImportTicket(workflowId){if(!hex.test(workflowId||''))throw Error('INVALID_WORKFLOW');const value=randomBytes(32).toString('base64url');return{ticket:`${workflowId}.${value}`,hash:sha256(value)};}
export function parseImportTicket(ticket){if(typeof ticket!=='string')throw Error('INVALID_TICKET');const [id,value,extra]=ticket.split('.');if(extra!==undefined||!hex.test(id||'')||!secret.test(value||''))throw Error('INVALID_TICKET');return{id,hash:sha256(value)};}
export function workflowId(value){if(typeof value!=='string'||!hex.test(value))throw Error('INVALID_WORKFLOW');return value;}
export function publicWorkflow(id,row){return{id,kind:row.kind,sourceApp:row.sourceApp,destinationApp:row.destinationApp,payload:row.payload,digest:row.digest,status:row.status,createdAt:row.createdAt,updatedAt:row.updatedAt,receipt:row.receipt??null};}
export function verifiedPayload(row){const normalized=normalizeWorkflowPayload(row.kind,row.payload);if(payloadDigest(row.kind,normalized)!==row.digest)throw Error('WORKFLOW_CORRUPT');return normalized;}
export function approveWorkflow(row,digest,now){if(!['proposed','ready'].includes(row.status)||row.digest!==digest)throw Error('WORKFLOW_STATE');verifiedPayload(row);return{status:'ready',approvedAt:now,updatedAt:now};}
export function claimWorkflow(row,ticketHash,account,now){
 if(row.importTicketHash!==ticketHash||typeof account!=='string'||!hex.test(account))throw Error('INVALID_TICKET');verifiedPayload(row);
 if(row.status==='ready'&&Number.isFinite(row.importExpiresAt)&&now<=row.importExpiresAt)return{status:'claimed',accountBinding:account,claimedAt:now,recoveryExpiresAt:now+RECOVERY_TTL,updatedAt:now};
 if(['claimed','imported'].includes(row.status)&&row.accountBinding===account&&Number.isFinite(row.recoveryExpiresAt)&&now<=row.recoveryExpiresAt)return null;
 throw Error('WORKFLOW_STATE');
}
export function receiptWorkflow(row,ticketHash,account,digest,recordRef,now){
 if(row.importTicketHash!==ticketHash||row.accountBinding!==account||row.digest!==digest||!Number.isFinite(row.recoveryExpiresAt)||now>row.recoveryExpiresAt)throw Error('WORKFLOW_STATE');
 if(typeof recordRef!=='string'||!(row.kind===ESTIMATE_KIND?uuidV7.test(recordRef):/^bl_[a-f0-9]{64}$/.test(recordRef)))throw Error('INVALID_RECEIPT');
 verifiedPayload(row);
 if(row.status==='imported'&&row.receipt?.recordRef===recordRef)return null;
 if(row.status!=='claimed')throw Error('WORKFLOW_STATE');
 return {status:'imported',receipt:{recordRef,reportedAt:now,visibility:row.kind===ESTIMATE_KIND?'draft_scope_at_import':'paused',digest},updatedAt:now};
}
