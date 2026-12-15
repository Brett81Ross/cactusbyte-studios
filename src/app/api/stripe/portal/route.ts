import {adminAuth,adminDb} from "../../../../lib/firebase-admin";
import {studioApps} from "../../../../data/apps";
import {stripeServer} from "../../../../lib/stripe-server";

export const runtime="nodejs";
export const dynamic="force-dynamic";

function bearer(request:Request){
 const header=request.headers.get("authorization")||"";
 return header.toLowerCase().startsWith("bearer ")?header.slice(7).trim():"";
}

function returnUrl(){
 const configured=(process.env.NEXT_PUBLIC_SITE_URL||process.env.VERCEL_PROJECT_PRODUCTION_URL||process.env.VERCEL_URL||"").trim();
 if(configured){
  const value=configured.startsWith("http://")||configured.startsWith("https://")?configured:`https://${configured}`;
  const url=new URL("/",value);if(url.protocol!=="https:"||url.username||url.password)throw Error("Invalid billing return URL.");return url.toString();
 }
 return "https://cactusbyte-studios.vercel.app/";
}

async function customerFor(uid:string,appId?:string){
 const snap=await adminDb().collection("entitlements").where("userId","==",uid).limit(101).get();
 if(snap.docs.length>100)throw Error("Billing records require reconciliation.");
 const customers=new Set<string>();
 for(const doc of snap.docs){const row=doc.data();if(row.userId!==uid)throw Error("Billing identity mismatch.");if(row.source==="stripe"&&(!appId||row.appId===appId)&&typeof row.stripeCustomerId==="string"&&/^cus_[A-Za-z0-9]+$/.test(row.stripeCustomerId))customers.add(row.stripeCustomerId);}
 if(customers.size>1)throw Error("Multiple billing accounts require reconciliation.");
 return [...customers][0]||"";
}

function usableConfiguration(config:{active:boolean;features?:{subscription_cancel?:{enabled:boolean;mode:string};payment_method_update?:{enabled:boolean}}}){
 return config.active===true&&config.features?.subscription_cancel?.enabled===true&&config.features.subscription_cancel.mode==="at_period_end"&&config.features?.payment_method_update?.enabled===true;
}
async function portalConfiguration(){
 const configured=(process.env.STRIPE_PORTAL_CONFIGURATION_ID||"").trim();
 const stripe=stripeServer();
 if(configured){const config=await stripe.billingPortal.configurations.retrieve(configured);if(!usableConfiguration(config))throw Error("Configured billing portal is not ready.");return config.id;}
 const existing=await stripe.billingPortal.configurations.list({active:true,limit:20});
 const found=existing.data.find(x=>x.business_profile?.headline==="CactusByte Subscription Manager"&&usableConfiguration(x));
 if(found)return found.id;
 throw new Error("Billing portal configuration requires owner setup.");
}

export async function POST(request:Request){
 const token=bearer(request);
 if(!token)return new Response("Sign in with CactusByte ID™ first.",{status:401});
 let identity;
 try{identity=await adminAuth().verifyIdToken(token,true)}catch{return new Response("Invalid CactusByte ID session.",{status:401})}
 let body:{appId?:string};
 try{body=await request.json()}catch{return new Response("Invalid billing request.",{status:400})}
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>k!=="appId")||(body.appId!==undefined&&(typeof body.appId!=="string"||!/^[a-z][a-z0-9-]{1,63}$/.test(body.appId))))return new Response("Invalid billing request.",{status:400});
 if(body.appId!==undefined&&!studioApps.some(a=>a.id===body.appId&&a.monetization?.checkoutUrl))return new Response("Unknown billing app.",{status:400,headers:{"Cache-Control":"no-store"}});
 try{const customer=await customerFor(identity.uid,body.appId);
 if(!customer)return new Response("No Stripe subscription is linked to this CactusByte ID yet.",{status:404});
 const stripe=stripeServer();const configuration=await portalConfiguration();
 const session=await stripe.billingPortal.sessions.create({customer,configuration,return_url:returnUrl()});
 return Response.json({url:session.url},{headers:{"Cache-Control":"no-store"}});}catch{return new Response("Billing portal unavailable.",{status:503});}
}
