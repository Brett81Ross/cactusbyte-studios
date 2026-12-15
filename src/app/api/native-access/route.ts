import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {adminAuth,adminDb} from '../../../lib/firebase-admin';
import {publicEntitlement} from '../../../lib/entitlement-authority';
import {studioApps} from '../../../data/apps';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const APP='rapid-takeoff', CODE_TTL=120000, LEASE_TTL=900000, SESSION_TTL=7*86400000;
const TOKEN=/^[a-f0-9]{64}\.[A-Za-z0-9_-]{43}$/,BINDING=/^[a-f0-9]{64}$/;
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
const profiles = { 'rapid-takeoff': { secretEnv:'RAPID_NATIVE_ENTITLEMENT_SECRET', delivery:true }, machzero:{secretEnv:'MACHZERO_NATIVE_ENTITLEMENT_SECRET',delivery:false}, noproblem:{secretEnv:'SCHISM_NATIVE_ENTITLEMENT_SECRET',delivery:false} } as const;
type NativeApp=keyof typeof profiles;
const serviceSecret=(app:NativeApp)=>process.env[profiles[app].secretEnv]||'';
const enabled=(app:NativeApp)=>process.env.NATIVE_ENTITLEMENTS_ENABLED==='true'&&profiles[app].delivery&&Buffer.byteLength(serviceSecret(app))>=32;
const knownApp=(app:unknown):app is NativeApp=>typeof app==='string'&&Object.hasOwn(profiles,app);
const equal=(a:string,b:string)=>timingSafeEqual(Buffer.from(digest(a),'hex'),Buffer.from(digest(b),'hex'));
const locatorFor=(uid:string,app:NativeApp)=>createHmac('sha256',serviceSecret(app)).update(JSON.stringify(['CactusByte native access locator v1',app,uid])).digest('hex');
const newToken=(locator:string)=>`${locator}.${randomBytes(32).toString('base64url')}`;
const hasFields=(body:Record<string,unknown>,fields:string[])=>Object.keys(body).sort().join(',')===fields.slice().sort().join(',');
async function bounded(request:Request){
 if(request.headers.get('content-type')?.split(';')[0]!=='application/json')throw Error('INVALID_BODY');
 const reader=request.body?.getReader();if(!reader)throw Error('INVALID_BODY');let size=0;const chunks:Uint8Array[]=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();throw Error('INVALID_BODY')}chunks.push(value)}
 const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));if(!body||typeof body!=='object'||Array.isArray(body))throw Error('INVALID_BODY');return body;
}
function accessEnd(rows:Record<string,unknown>[],uid:string,now:number,app:NativeApp){
 if(rows.length>100)throw Error('ENTITLEMENT_LIMIT');
 let end=0;for(const row of rows){const e=publicEntitlement(row,uid,now);if(e.appId===app&&e.source==='stripe'&&e.active&&['active','trialing'].includes(e.status)&&e.expiresAt)end=Math.max(end,Date.parse(e.expiresAt));}return end;
}
async function userStillAuthorized(uid:string,authTime:number,invalidCode:string){
 if(typeof uid!=='string'||!uid||!Number.isSafeInteger(authTime)||authTime<=0)throw Error(invalidCode);
 const user=await adminAuth().getUser(uid);const validAfter=user.tokensValidAfterTime?Date.parse(user.tokensValidAfterTime):0;
 if(user.disabled||!Number.isFinite(validAfter)||authTime*1000<validAfter)throw Error(invalidCode);
}
export async function GET(){return json({enabled:enabled(APP),appId:APP,leaseSeconds:LEASE_TTL/1000,sessionSeconds:SESSION_TTL/1000,apps:studioApps.filter(a=>a.monetization?.checkoutUrl).map(a=>({appId:a.id,deliveryStatus:a.id===APP?(enabled(APP)?'pilot_configured':'pilot_disabled'):knownApp(a.id)?'contract_hold':'unverified'}))});}
export async function POST(request:Request){
 let body:any;try{body=await bounded(request)}catch{return json({error:'INVALID_BODY'},400)}
 if(!knownApp(body.appId))return json({error:'INVALID_APP'},400);
 const app:NativeApp=body.appId;
 if(body.action!=='status'&&!enabled(app))return json({error:'NATIVE_ACCESS_DISABLED'},503);
 const bearer=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
 if(!bearer)return json({error:'AUTH_REQUIRED'},401);
 try{
  const db=adminDb(),grants=db.collection('nativeAccessGrants');
  if(body.action==='status'||body.action==='issue'||body.action==='revoke'){
   if(!hasFields(body,['action','appId']))return json({error:'INVALID_BODY'},400);
   let identity;try{identity=await adminAuth().verifyIdToken(bearer,true)}catch{return json({error:'AUTH_REQUIRED'},401)}
   const uid=identity.uid,authTime=identity.auth_time;if(!uid||!Number.isSafeInteger(authTime)||authTime<=0)return json({error:'AUTH_REQUIRED'},401);
   if(body.action==='status'){
    const state=await db.runTransaction(async tx=>{
     const now=Date.now(), rows=await tx.get(db.collection('entitlements').where('userId','==',uid).limit(101));
     const end=accessEnd(rows.docs.map(d=>d.data()),uid,now,app);
     if(!enabled(app))return {paid:end>now,deliveryStatus:profiles[app].delivery?'pilot_disabled':'contract_hold',renewal:'unavailable'};
     const snap=await tx.get(grants.doc(locatorFor(uid,app))),grant=snap.data();
     if(grant&&(grant.uid!==uid||grant.appId!==app))throw Error('IDENTITY_MISMATCH');
     const renewable=end>now&&typeof grant?.sessionHash==='string'&&Number.isSafeInteger(grant.sessionExpiresAt)&&grant.sessionExpiresAt>now;
     return {paid:end>now,deliveryStatus:'pilot_configured',renewal:renewable?'registered':'not_registered'};
    });
    return json({appId:app,...state});
   }
   const locator=locatorFor(uid,app),ref=grants.doc(locator);
   if(body.action==='revoke'){
    await db.runTransaction(async tx=>{const prior=await tx.get(ref);if(!prior.exists)return;if(prior.data()?.uid!==uid||prior.data()?.appId!==app)throw Error('IDENTITY_MISMATCH');tx.update(ref,{consumed:true,codeHash:null,sessionHash:null,sessionExpiresAt:0,deviceBinding:null,revokedAt:Date.now()});});
    return json({ok:true,appId:app,status:'revoked',maximumExistingLeaseSeconds:LEASE_TTL/1000});
   }
   const code=newToken(locator);
   const expiresAt=await db.runTransaction(async tx=>{const now=Date.now();const [prior,rows]=await Promise.all([tx.get(ref),tx.get(db.collection('entitlements').where('userId','==',uid).limit(101))]);
    if(prior.exists&&(prior.data()?.uid!==uid||prior.data()?.appId!==app))throw Error('IDENTITY_MISMATCH');
    if(prior.exists&&Number(prior.data()?.issuedAt)>now-15000)throw Error('RATE_LIMIT');
    const end=accessEnd(rows.docs.map(d=>d.data()),uid,now,app);if(end<=now)throw Error('NO_PAID_ACCESS');
    const expiresAt=Math.min(now+CODE_TTL,end);tx.set(ref,{uid,appId:app,authTime,codeHash:digest(code),issuedAt:now,expiresAt,consumed:false},{merge:true});return expiresAt;});
   return json({appId:app,code,expiresAt,ttlMs:Math.max(0,expiresAt-Date.now())},201);
  }
  if(body.action==='redeem'||body.action==='refresh'){
   if(!equal(bearer,serviceSecret(app)))return json({error:'SERVICE_FORBIDDEN'},403);
   const redeem=body.action==='redeem',token=redeem?body.code:body.sessionToken;
   if(!hasFields(body,['action','appId','deviceBinding',redeem?'code':'sessionToken'])||typeof token!=='string'||!TOKEN.test(token)||typeof body.deviceBinding!=='string'||!BINDING.test(body.deviceBinding))return json({error:'INVALID_BODY'},400);
   const locator=token.split('.')[0],ref=grants.doc(locator),sessionToken=redeem?newToken(locator):null;
   const result=await db.runTransaction(async tx=>{const now=Date.now(),snap=await tx.get(ref),grant=snap.data();
    if(!grant||grant.appId!==app||typeof grant.uid!=='string'||locatorFor(grant.uid,app)!==locator)throw Error(redeem?'INVALID_CODE':'INVALID_SESSION');
    if(redeem){
     if(grant.consumed!==false||!Number.isSafeInteger(grant.expiresAt)||grant.expiresAt<=now||typeof grant.codeHash!=='string'||!equal(grant.codeHash,digest(token)))throw Error('INVALID_CODE');
     await userStillAuthorized(grant.uid,grant.authTime,'INVALID_CODE');
    }else{
     if(typeof grant.sessionHash!=='string'||!equal(grant.sessionHash,digest(token))||grant.deviceBinding!==body.deviceBinding||!Number.isSafeInteger(grant.sessionExpiresAt)||grant.sessionExpiresAt<=now)throw Error('INVALID_SESSION');
     await userStillAuthorized(grant.uid,grant.sessionAuthTime,'INVALID_SESSION');
    }
    const rows=await tx.get(db.collection('entitlements').where('userId','==',grant.uid).limit(101));const end=accessEnd(rows.docs.map(d=>d.data()),grant.uid,now,app);if(end<=now)throw Error('NO_PAID_ACCESS');
    const sessionExpiresAt=Math.min(redeem?now+SESSION_TTL:grant.sessionExpiresAt,end);
    let expiresAt=Math.min(now+LEASE_TTL,sessionExpiresAt);
    if(redeem){tx.update(ref,{consumed:true,codeHash:null,consumedAt:now,sessionHash:digest(sessionToken!),sessionExpiresAt,sessionAuthTime:grant.authTime,deviceBinding:body.deviceBinding,lastRenewedAt:now,leaseExpiresAt:expiresAt});}
    else if(Number(grant.lastRenewedAt)>now-15000&&Number.isSafeInteger(grant.leaseExpiresAt)&&grant.leaseExpiresAt>now){expiresAt=Math.min(expiresAt,grant.leaseExpiresAt);}
    else{tx.update(ref,{lastRenewedAt:now,leaseExpiresAt:expiresAt});}
    return {expiresAt,sessionExpiresAt};});
   return json({appId:app,status:'paid_lease',...result,...(redeem?{sessionToken}:{})});
  }
  return json({error:'INVALID_BODY'},400);
 }catch(e){const code=e instanceof Error?e.message:'';const status=({RATE_LIMIT:429,NO_PAID_ACCESS:403,INVALID_CODE:403,INVALID_SESSION:403} as Record<string,number>)[code];return json({error:status?code:'NATIVE_ACCESS_UNAVAILABLE'},status||503)}
}
