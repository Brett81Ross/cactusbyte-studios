import {useEffect,useState,useRef}from"react";
import {customTokenLogin,emailLogin,emailRegister,getDocument,setDocument,getFreshSession,getSession,logoutRest,type Session}from"./firebase-rest";
import {entitlementIsActive,myEntitlements,type EntitlementRecord}from"./entitlements-cloud";
import {firebaseConfigured} from "./firebase";

export type CactusByteRole="user"|"tester"|"moderator"|"owner";
export type CactusByteProfile={uid:string;email?:string|null;displayName?:string|null;role:CactusByteRole};
export type CactusByteUser={uid:string;email:string};

const OWNER_BACKUP_KEY="cb_owner_device_backup_v1";
let ownerSessionActive=false;

function hasOwnerBackup(){
 try{return Boolean(localStorage.getItem(OWNER_BACKUP_KEY))}catch{return false}
}

function ownerDeviceHeaders(){
 try{
  const token=localStorage.getItem(OWNER_BACKUP_KEY);
  return token?{"X-CactusByte-Owner-Device":token}:{};
 }catch{return {}}
}

function saveOwnerBackup(token:unknown){
 try{if(typeof token==="string"&&token)localStorage.setItem(OWNER_BACKUP_KEY,token)}catch{}
}

function asOwner(p:CactusByteProfile){return {...p,role:"owner" as const}}
function ownerShell(s:Session):CactusByteProfile{return{uid:s.uid,email:s.email,displayName:(s.email||"CactusByte Owner").split("@")[0],role:"owner"}}
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

async function ownerVerified(s:Session){
 try{
  const fresh=await getFreshSession();
  const session=fresh?.uid===s.uid?fresh:s;
  const r=await fetch("/api/owner/status",{
   headers:{Authorization:`Bearer ${session.idToken}`,...ownerDeviceHeaders()},
   cache:"no-store",signal:AbortSignal.timeout(8000),
   credentials:"include"
  });
  if(!r.ok)return false;
  const j=await r.json().catch(()=>({}));
  saveOwnerBackup(j?.deviceToken);
  ownerSessionActive=true;
  return true;
 }catch{return false}
}

async function profileFor(s:Session){
 const existing=await getDocument("profiles",s.uid);
 if(existing){
  const p=existing as unknown as CactusByteProfile;
  return ownerSessionActive||hasOwnerBackup()?asOwner(p):p;
 }
 const p:CactusByteProfile={uid:s.uid,email:s.email,displayName:(s.email||"CactusByte User").split("@")[0],role:ownerSessionActive||hasOwnerBackup()?"owner":"user"};
 if(p.role!=="owner")await setDocument("profiles",s.uid,p);
 return p;
}

async function track(s:Session,event:"login"|"register"|"owner_auto"){
 try{await fetch("/api/auth/track",{method:"POST",signal:AbortSignal.timeout(8000),headers:{Authorization:`Bearer ${s.idToken}`,"Content-Type":"application/json"},body:JSON.stringify({event})})}catch{}
}

async function ownerAutoSessionOnce(){
 try{
  const r=await fetch("/api/owner/session",{cache:"no-store",signal:AbortSignal.timeout(8000),credentials:"include",headers:ownerDeviceHeaders()});
  if(!r.ok)return null;
  const j=await r.json();
  if(typeof j.customToken!=="string")return null;
  const s=await customTokenLogin(j.customToken);
  ownerSessionActive=true;
  await track(s,"owner_auto");
  return s;
 }catch{return null}
}

async function restoreTrustedOwner(){
 const attempts=hasOwnerBackup()?3:2;
 for(let i=0;i<attempts;i++){
  const s=await ownerAutoSessionOnce();
  if(s)return s;
  if(i<attempts-1)await wait(i===0?250:650);
 }
 return null;
}

function announceSession(){if(typeof window!=="undefined")window.dispatchEvent(new Event("cactusbyte:session"))}

export function useCactusByteId(){
 const[user,setUser]=useState<CactusByteUser|null>(null),[profile,setProfile]=useState<CactusByteProfile|null>(null),[entitlements,setEntitlements]=useState<EntitlementRecord[]>([]),[busy,setBusy]=useState(true);

 const[entitlementHealth,setEntitlementHealth]=useState<"Checking"|"Connected"|"Unavailable"|"Sign-in">("Sign-in");
 const[restoreError,setRestoreError]=useState(false);
 const entitlementRequest=useRef(0);
 async function refreshEntitlements(){
  const request=++entitlementRequest.current;
  const session=await getFreshSession();
  if(request!==entitlementRequest.current)return[];
  if(!session){setEntitlements([]);setEntitlementHealth("Sign-in");return[]}
  setEntitlementHealth("Checking");
  try{const rows=await myEntitlements(session.uid);if(request!==entitlementRequest.current||getSession()?.uid!==session.uid)return[];setEntitlements(rows);setEntitlementHealth("Connected");return rows}catch{if(request===entitlementRequest.current&&getSession()?.uid===session.uid){setEntitlements([]);setEntitlementHealth("Unavailable")}return[]}
 }

 async function applyOwnerSession(s:Session){
  const loaded=await profileFor(s);
  setUser({uid:s.uid,email:s.email});
  setProfile(asOwner(loaded));
  setRestoreError(false);
  await refreshEntitlements();
  announceSession();
 }

 async function syncOwnerRole(){
  let s=await getFreshSession();
  if(s&&ownerSessionActive){
   setUser({uid:s.uid,email:s.email});
   setProfile(p=>p?asOwner(p):ownerShell(s!));
   return true;
  }
  if(s&&await ownerVerified(s)){
   setUser({uid:s.uid,email:s.email});
   setProfile(p=>p?asOwner(p):ownerShell(s!));
   return true;
  }
  const restored=await restoreTrustedOwner();
  if(!restored)return false;
  await applyOwnerSession(restored);
  return true;
 }

 useEffect(()=>{
  let alive=true;
  void(async()=>{
   try{
    if(!firebaseConfigured)return;
    const ownerSession=await restoreTrustedOwner();
    let s=ownerSession;
    if(!s)s=await getFreshSession();
    if(!alive)return;
    if(!s){if(hasOwnerBackup())setRestoreError(true);return;}
    const loaded=await profileFor(s);
    const owner=Boolean(ownerSession)||await ownerVerified(s);
    if(!alive)return;
    setUser({uid:s.uid,email:s.email});
    setProfile(owner?asOwner(loaded):loaded);
    setRestoreError(false);
    await refreshEntitlements();
    announceSession();
   }catch{if(alive)setRestoreError(true)}finally{if(alive)setBusy(false)}
  })();
  return()=>{alive=false}
 },[]);

 useEffect(()=>{
  const refresh=()=>{if(firebaseConfigured&&!document.hidden)void syncOwnerRole().catch(()=>setRestoreError(true))};
  window.addEventListener("focus",refresh);
  window.addEventListener("pageshow",refresh);
  document.addEventListener("visibilitychange",refresh);
  const t=window.setTimeout(refresh,350);
  return()=>{
   window.clearTimeout(t);
   window.removeEventListener("focus",refresh);
   window.removeEventListener("pageshow",refresh);
   document.removeEventListener("visibilitychange",refresh);
  }
 },[]);

 async function login(email:string,password:string){
  setBusy(true);
  try{
   const s=await emailLogin(email,password);await track(s,"login");
   const loaded=await profileFor(s);const owner=await ownerVerified(s);if(owner)ownerSessionActive=true;
   setUser({uid:s.uid,email:s.email});setProfile(owner?asOwner(loaded):loaded);
   setRestoreError(false);
   await refreshEntitlements();announceSession();return{uid:s.uid,email:s.email}
  }finally{setBusy(false)}
 }

 async function register(email:string,password:string){
  setBusy(true);
  try{
   const s=await emailRegister(email,password);await track(s,"register");
   const loaded=await profileFor(s);const owner=await ownerVerified(s);if(owner)ownerSessionActive=true;
   setUser({uid:s.uid,email:s.email});setProfile(owner?asOwner(loaded):loaded);
   setRestoreError(false);
   await refreshEntitlements();announceSession();return{uid:s.uid,email:s.email}
  }finally{setBusy(false)}
 }

 async function loginWithGoogle(){throw new Error("Google sign-in is configured in Firebase and will be enabled after the email/password security test.")}
 async function logout(){++entitlementRequest.current;logoutRest();ownerSessionActive=false;setUser(null);setProfile(null);setEntitlements([]);setEntitlementHealth("Sign-in");setRestoreError(false);announceSession()}
 function hasEntitlement(appId:string){return Boolean(user&&getSession()?.uid===user.uid&&entitlements.some(x=>x.userId===user.uid&&x.appId===appId&&entitlementIsActive(x)))}

 return{configured:firebaseConfigured,user,profile,entitlements,busy,entitlementHealth,restoreError,isOwner:ownerSessionActive||hasOwnerBackup()||profile?.role==="owner",hasEntitlement,refreshEntitlements,login,register,loginWithGoogle,logout}
}
