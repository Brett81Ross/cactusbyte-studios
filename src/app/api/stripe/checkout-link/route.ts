import {adminAuth,adminDb} from "../../../../lib/firebase-admin";
import {createCheckoutReference} from "../../../../lib/stripe-checkout-ref";
import {trustedCheckoutUrl,checkoutBlocked} from "../../../../lib/billing-access";
import {accountEntitlements} from "../../../../lib/entitlement-authority";
import {studioApps} from "../../../../data/apps";

export const runtime="nodejs";
export const dynamic="force-dynamic";

function bearer(request:Request){
 const header=request.headers.get("authorization")||"";
 return header.toLowerCase().startsWith("bearer ")?header.slice(7).trim():"";
}

export async function POST(request:Request){
 const token=bearer(request);
 if(!token)return new Response("Sign in with CactusByte ID™ first.",{status:401});
 let identity;
 try{identity=await adminAuth().verifyIdToken(token,true)}catch{return new Response("Invalid CactusByte ID session.",{status:401})}
 let body:{appId?:string};
 try{body=await request.json()}catch{return new Response("Invalid checkout request.",{status:400})}
 if(!body||typeof body!=="object"||Array.isArray(body)||typeof body.appId!=="string")return new Response("Invalid checkout request.",{status:400});
 const app=studioApps.find(x=>x.id===body.appId);
 const checkoutUrl=app?.monetization?.checkoutUrl;
 if(!app||!checkoutUrl)return new Response("This app does not have a CactusByte Pro checkout.",{status:404});
 // Prevent a second checkout when the exact account already has active access or unresolved billing.
 try{const prior=(await adminDb().collection('entitlements').doc(`${identity.uid}__${app.id}`).get()).data();
  if(prior&&(prior.userId!==identity.uid||prior.appId!==app.id))throw Error('Entitlement identity mismatch');
  const grants=await accountEntitlements(identity.uid);
  if((prior&&checkoutBlocked(prior))||grants.some(row=>row.appId===app.id&&checkoutBlocked(row)))return Response.json({error:'EXISTING_ACCESS',message:'Existing access or subscription found. Refresh Pro access or manage your subscription before purchasing again.'},{status:409,headers:{'Cache-Control':'no-store'}});
 }catch{return new Response('Entitlement check unavailable. No checkout was started.',{status:503,headers:{'Cache-Control':'no-store'}})}
 let reference:string,url:URL;
 try{reference=createCheckoutReference(identity.uid,app.id);url=trustedCheckoutUrl(checkoutUrl);}catch{return new Response("Secure checkout is not configured.",{status:503});}
 url.searchParams.set("client_reference_id",reference);
 if(identity.email)url.searchParams.set("prefilled_email",identity.email);
 return Response.json({url:url.toString(),appId:app.id},{headers:{"Cache-Control":"no-store"}});
}
