// Server-only ByteLink service request protocol. Never bundle this module or a private key in a client.
import {createHash,createHmac,createPrivateKey,createPublicKey,sign,verify,randomUUID} from 'node:crypto';
export const WORKFLOW_PATH='/api/bytelink/workflows';
export const SERVICE_WINDOW_MS=90_000;
export const sha256=value=>createHash('sha256').update(value).digest('hex');
const identifier=/^[a-z][a-z0-9-]{1,63}$/;
const keyPattern=/^[A-Za-z0-9_-]{1,64}$/;
const noncePattern=/^[A-Za-z0-9_-]{16,100}$/;
const audiencePattern=/^[A-Za-z0-9._:-]{3,128}$/;
const stampPattern=/^\d{13}$/;
const signedText=(fields,body)=>JSON.stringify(['ByteLink-service-1.1',fields.audience,'POST',WORKFLOW_PATH,fields.app,fields.keyId,fields.time,fields.nonce,sha256(body)]);
export function readServiceHeaders(headers,audience,now=Date.now()){
 const f={app:headers.get('x-bytelink-app'),keyId:headers.get('x-bytelink-key'),time:headers.get('x-bytelink-time'),nonce:headers.get('x-bytelink-nonce'),signature:headers.get('x-bytelink-signature'),audience};
 if(!identifier.test(f.app||'')||!keyPattern.test(f.keyId||'')||!stampPattern.test(f.time||'')||!noncePattern.test(f.nonce||'')||!audiencePattern.test(audience||'')||!/^[A-Za-z0-9_-]{86}$/.test(f.signature||'')||Math.abs(now-Number(f.time))>SERVICE_WINDOW_MS)throw Error('SERVICE_AUTH_REQUIRED');
 return f;
}
export function verifyServiceRequest(fields,rawBody,registration,kind,now=Date.now()){
 if(!registration||registration.enabled!==true||registration.appId!==fields.app||registration.keyId!==fields.keyId||!Array.isArray(registration.workflows)||!registration.workflows.includes(kind)||Math.abs(now-Number(fields.time))>SERVICE_WINDOW_MS)throw Error('SERVICE_FORBIDDEN');
 try{const key=createPublicKey(registration.publicKeyPem);if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(signedText(fields,rawBody)),key,Buffer.from(fields.signature,'base64url')))throw Error();}catch{throw Error('SERVICE_FORBIDDEN')}
 return {app:fields.app,nonceId:sha256(JSON.stringify([fields.audience,fields.app,fields.nonce]))};
}
export function createServiceRequest({appId,keyId,audience,privateKeyPem,body,now=Date.now(),nonce=randomUUID()}){
 const rawBody=JSON.stringify(body);
 const f={app:appId,keyId,audience,time:String(now),nonce};
 if(!identifier.test(appId)||!keyPattern.test(keyId)||!audiencePattern.test(audience)||!stampPattern.test(f.time)||!noncePattern.test(nonce))throw Error('SERVICE_NOT_CONFIGURED');
 const key=createPrivateKey(privateKeyPem);if(key.asymmetricKeyType!=='ed25519')throw Error('SERVICE_NOT_CONFIGURED');
 return {body:rawBody,headers:{'Content-Type':'application/json','X-ByteLink-App':appId,'X-ByteLink-Key':keyId,'X-ByteLink-Time':f.time,'X-ByteLink-Nonce':nonce,'X-ByteLink-Signature':sign(null,Buffer.from(signedText(f,rawBody)),key).toString('base64url')}};
}
export async function callByteLinkService(appId,body,env=process.env){
 const audience=env.BYTELINK_WORKFLOW_AUDIENCE||'',keyId=env.BYTELINK_SERVICE_KEY_ID||'',privateKeyPem=(env.BYTELINK_SERVICE_PRIVATE_KEY||'').replace(/\\n/g,'\n');
 // Pin the hub origin; never accept a caller-provided URL or follow redirects.
 if(env.BYTELINK_WORKFLOWS_ENABLED!=='true'||!privateKeyPem||!keyId||!audience)throw Error('SERVICE_NOT_CONFIGURED');
 const request=createServiceRequest({appId,keyId,audience,privateKeyPem,body});
 const response=await fetch('https://cactusbyte-studios.vercel.app'+WORKFLOW_PATH,{method:'POST',...request,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw Error(typeof data?.error==='string'&&/^[A-Z_]{1,64}$/.test(data.error)?data.error:'BYTELINK_UNAVAILABLE');
 return data;
}
export function nativeAccountBinding(appId,nativeUid,secret){
 // App-private keyed pseudonym prevents exposing a native account ID to the hub.
 if(typeof nativeUid!=='string'||!nativeUid||typeof secret!=='string'||Buffer.byteLength(secret)<32)throw Error('ACCOUNT_BINDING_UNAVAILABLE');
 return createHmac('sha256',secret).update(JSON.stringify(['ByteLink account v1',appId,nativeUid])).digest('hex');
}
