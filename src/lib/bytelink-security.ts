import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {BYTELINK_PROTOCOL_VERSION,type ByteLinkEnvelope} from './bytelink';
export const BYTE_WINDOW_MS=5*60_000;
export function byteLinkKey(){const key=(process.env.BYTELINK_SIGNING_SECRET||'').trim();if(Buffer.byteLength(key)<32)throw new Error('BYTELINK_NOT_CONFIGURED');return key;}
export function validateEnvelope(input:unknown,apps:Set<string>,now=Date.now()):ByteLinkEnvelope<{text:string}>{
 if(!input||typeof input!=='object')throw new Error('INVALID_ENVELOPE');
 const e=input as ByteLinkEnvelope<{text:string}>;
 if(e.protocol!=='ByteLink'||e.protocolVersion!==BYTELINK_PROTOCOL_VERSION||!/^[-A-Za-z0-9_]{16,100}$/.test(e.messageId||''))throw new Error('INVALID_ENVELOPE');
 if(e.sourceApp!=='cactusbyte-studios'||!apps.has(e.destinationApp)||e.contentType!=='text.note')throw new Error('INVALID_ROUTE');
 if(!Array.isArray(e.permissions)||e.permissions.length!==1||e.permissions[0]!=='user:send')throw new Error('INVALID_PERMISSION');
 const stamp=Date.parse(e.timestamp);if(!Number.isFinite(stamp)||Math.abs(now-stamp)>BYTE_WINDOW_MS)throw new Error('STALE_MESSAGE');
 if(!e.payload||typeof e.payload.text!=='string'||!e.payload.text.trim()||e.payload.text.length>4000)throw new Error('INVALID_PAYLOAD');
 // Explicit fields exclude attacker-supplied sender/status/signature and extra payload keys.
 return{protocol:'ByteLink',protocolVersion:e.protocolVersion,messageId:e.messageId,sourceApp:e.sourceApp,destinationApp:e.destinationApp,contentType:e.contentType,permissions:['user:send'],timestamp:new Date(stamp).toISOString(),payload:{text:e.payload.text}};
}
export function byteLinkId(uid:string,messageId:string){return createHash('sha256').update(JSON.stringify([uid,messageId])).digest('hex');}
export function signByteLink(uid:string,envelope:ByteLinkEnvelope,key=byteLinkKey()){
 return createHmac('sha256',key).update(JSON.stringify([uid,envelope.protocol,envelope.protocolVersion,envelope.messageId,envelope.sourceApp,envelope.destinationApp,envelope.contentType,envelope.permissions,envelope.timestamp,envelope.payload])).digest('hex');
}
export function verifyByteLink(uid:string,envelope:ByteLinkEnvelope,signature:unknown,key=byteLinkKey()){
 if(typeof signature!=='string'||!/^[a-f0-9]{64}$/.test(signature))return false;
 return timingSafeEqual(Buffer.from(signByteLink(uid,envelope,key),'hex'),Buffer.from(signature,'hex'));
}
