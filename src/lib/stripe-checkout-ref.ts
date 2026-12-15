import {createHmac,timingSafeEqual} from "node:crypto";

const PREFIX="cb1";

function signingSecret(){
 const value=(process.env.STRIPE_CHECKOUT_SIGNING_SECRET||"").trim();
 if(!value)throw new Error("Stripe checkout signing secret is not configured.");
 return value;
}

const decode=(value:string)=>Buffer.from(value,"base64url").toString("utf8");

function signature(payload:string){
 return createHmac("sha256",signingSecret()).update(payload).digest("base64url");
}

// Stripe Payment Links accept only letters, digits, hyphens and underscores (<=200 chars).
// Compact, domain-separated v2 token; v1 remains readable for historical webhook compatibility.
function validIdentity(uid:unknown,appId:unknown):uid is string{
 return typeof uid==="string"&&uid.length>0&&uid.length<=128&&uid===uid.trim()&&!/[\x00-\x1f\x7f/]/.test(uid)&&typeof appId==="string"&&/^[a-z][a-z0-9-]{1,63}$/.test(appId);
}
function signatureV2(payload:Buffer){return createHmac("sha256",signingSecret()).update("cb2\0").update(payload).digest();}
export function createCheckoutReference(uid:string,appId:string){
 if(!validIdentity(uid,appId))throw Error("Invalid checkout identity.");
 const payload=Buffer.from(JSON.stringify([uid,appId]),"utf8");
 const reference="cb2_"+Buffer.concat([payload,signatureV2(payload)]).toString("base64url");
 if(reference.length>200)throw Error("Checkout identity exceeds payment-link limit.");
 return reference;
}
function verifyV2(reference:string){
 if(!/^cb2_[A-Za-z0-9_-]{44,196}$/.test(reference))return null;
 const encoded=reference.slice(4),bytes=Buffer.from(encoded,"base64url");
 if(bytes.length<=32||bytes.toString("base64url")!==encoded)return null;
 const payload=bytes.subarray(0,-32),supplied=bytes.subarray(-32);
 if(!timingSafeEqual(supplied,signatureV2(payload)))return null;
 try{const decoded=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(payload));
 if(!Array.isArray(decoded)||decoded.length!==2||!validIdentity(decoded[0],decoded[1]))return null;
 return {uid:decoded[0] as string,appId:decoded[1] as string};}catch{return null}
}

export function verifyCheckoutReference(reference:string){
 if(typeof reference!=="string"||reference.length>1024)return null;
 if(reference.startsWith("cb2_"))return verifyV2(reference);
 const [prefix,uidPart,appPart,supplied,...extra]=reference.split(".");
 if(prefix!==PREFIX||!uidPart||!appPart||!supplied||extra.length)return null;
 const payload=`${uidPart}.${appPart}`;
 const expected=signature(payload);
 const a=Buffer.from(supplied);
 const b=Buffer.from(expected);
 if(a.length!==b.length||!timingSafeEqual(a,b))return null;
 try{
  const uid=decode(uidPart).trim();
  const appId=decode(appPart).trim();
  if(!validIdentity(uid,appId))return null;
  return{uid,appId};
 }catch{return null}
}
