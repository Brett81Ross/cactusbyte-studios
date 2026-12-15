import {FieldValue} from "firebase-admin/firestore";
import type Stripe from "stripe";
import {adminDb} from "../../../../lib/firebase-admin";
import {stripeServer} from "../../../../lib/stripe-server";
import {studioApps} from "../../../../data/apps";
import {accessIsActive} from "../../../../lib/billing-access";
import {verifyCheckoutReference} from "../../../../lib/stripe-checkout-ref";

export const runtime="nodejs";
export const dynamic="force-dynamic";

const APP_ALIASES:Record<string,string>={
 "no problem pressure washing matrix":"noproblem",noproblem:"noproblem",
 machzero:"machzero","rapid takeoff":"rapid-takeoff","rapid-takeoff":"rapid-takeoff",
 "acelynn pro":"acelynn-pro","acelynn-pro":"acelynn-pro",pocketstomp:"pocketstomp",
 ghostlane:"ghostlane","acelynn's scouttrace":"scouttrace","acelynn’s scouttrace":"scouttrace",scouttrace:"scouttrace"
};

function appIdFromMetadata(metadata:Stripe.Metadata|null|undefined){
 const raw=(metadata?.cactusbyte_app||metadata?.app||"").trim();
 if(!raw)return"";
 const key=raw.toLowerCase().replace(/™/g,"").trim();
 return APP_ALIASES[key]||key;
}

function subscriptionId(value:Stripe.Checkout.Session["subscription"]){
 if(!value)return"";
 return typeof value==="string"?value:value.id;
}

function customerId(value:Stripe.Checkout.Session["customer"]){
 if(!value)return"";
 return typeof value==="string"?value:value.id;
}

function expiryIso(subscription:Stripe.Subscription){
 const legacy=(subscription as Stripe.Subscription&{current_period_end?:number}).current_period_end;
 const periods=(subscription.items?.data||[]).map(item=>item.current_period_end);
 if(subscription.items?.has_more||periods.some(n=>!Number.isSafeInteger(n)||n<=0))return null;
 const epoch=periods.length?Math.min(...periods):legacy;
 return typeof epoch==="number"&&Number.isSafeInteger(epoch)&&epoch>0&&epoch<8640000000000?new Date(epoch*1000).toISOString():null;
}
function activeSubscriptionStatus(status:string){return status==="active"||status==="trialing";}
function stripeId(value:unknown){return typeof value==="string"?value:typeof value==="object"&&value!==null&&"id" in value&&typeof value.id==="string"?value.id:"";}
function validSubId(id:string){return /^sub_[A-Za-z0-9_]{1,200}$/.test(id);}
function subscriptionState(subscription:Stripe.Subscription,deleted=false){
 const expiresAt=expiryIso(subscription);
 return {status:deleted?"canceled":subscription.status,active:!deleted&&activeSubscriptionStatus(subscription.status)&&expiresAt!==null&&Date.parse(expiresAt)>Date.now(),expiresAt};
}
async function provisionFromCheckout(session:Stripe.Checkout.Session){
 const reference=verifyCheckoutReference(session.client_reference_id||"");
 const appId=appIdFromMetadata(session.metadata);
 const subId=subscriptionId(session.subscription);
 if(!reference||!appId||reference.appId!==appId||!validSubId(subId)||!studioApps.some(a=>a.id===appId&&a.monetization?.checkoutUrl))return;
 if(session.mode!=="subscription"||session.status!=="complete"||!['paid','no_payment_required'].includes(session.payment_status))return;
 const uid=reference.uid, db=adminDb(),ref=db.collection("entitlements").doc(`${uid}__${appId}`);
 const lifecycle=db.collection("stripeSubscriptionState").doc(subId);
 // Serializes checkout and subscription lifecycle events, including deletion before checkout.
 await db.runTransaction(async tx=>{
  const [existing,ledger,linked]=await Promise.all([tx.get(ref),tx.get(lifecycle),tx.get(db.collection("entitlements").where("stripeSubscriptionId","==",subId))]);
  const prior=existing.data(),binding=ledger.data();
  if(binding?.deleted===true)return;
  if(binding?.entitlementId&&binding.entitlementId!==ref.id||linked.docs.some(doc=>doc.id!==ref.id))throw Error("Stripe subscription binding conflict");
  const subscription=await stripeServer().subscriptions.retrieve(subId);
  const customer=customerId(session.customer);
  if(subscription.id!==subId||!customer||customer!==stripeId(subscription.customer))throw Error("Stripe customer binding conflict");
  const state=subscriptionState(subscription);
  if(activeSubscriptionStatus(subscription.status)&&state.expiresAt===null)throw Error("Subscription expiry unavailable");
  if(!state.active)return;
  if(session.payment_status==="no_payment_required"&&subscription.status!=="trialing")return;
  if(prior&&(prior.userId!==uid||prior.appId!==appId))throw Error("Entitlement identity conflict");
  if(prior&&accessIsActive(prior)&&(prior.source!=="stripe"||prior.stripeSubscriptionId!==subId))throw Error("Existing active entitlement requires reconciliation");
  if(prior?.source==="stripe"&&prior.stripeSubscriptionId===subId&&prior.stripeCustomerId&&prior.stripeCustomerId!==customer)throw Error("Existing Stripe customer conflict");
  tx.set(lifecycle,{entitlementId:ref.id,deleted:false,updatedAt:FieldValue.serverTimestamp()},{merge:true});
  tx.set(ref,{userId:uid,appId,plan:session.metadata?.plan||subscription.metadata.plan||"pro",source:"stripe",...state,stripeCustomerId:customer,stripeSubscriptionId:subId,stripeCheckoutSessionId:session.id,updatedAt:FieldValue.serverTimestamp(),...(!existing.exists?{createdAt:FieldValue.serverTimestamp()}: {})},{merge:true});
 });
}
async function updateSubscription(subscription:Stripe.Subscription,deleted=false){
 const id=subscription.id;if(!validSubId(id))throw Error("Invalid subscription identity");
 const db=adminDb(),lifecycle=db.collection("stripeSubscriptionState").doc(id);
 await db.runTransaction(async tx=>{
  const ledger=await tx.get(lifecycle),binding=ledger.data();
  if(binding?.deleted===true)return;
  const snapshot=await tx.get(db.collection("entitlements").where("stripeSubscriptionId","==",id));
  // Never apply an old event's active status. Read current Stripe state under the same transaction fence.
  const current=deleted?subscription:await stripeServer().subscriptions.retrieve(id);
  if(current.id!==id)throw Error("Subscription identity mismatch");
  const state=subscriptionState(current,deleted);
  const matches=snapshot.docs.filter(doc=>doc.data().source==="stripe"&&doc.data().stripeSubscriptionId===id);
  if(matches.length>1||binding?.entitlementId&&matches.some(doc=>doc.id!==binding.entitlementId))throw Error("Stripe subscription binding conflict");
  for(const doc of matches){const customer=doc.data().stripeCustomerId;if(customer&&customer!==stripeId(current.customer))throw Error("Stripe customer binding conflict");}
  tx.set(lifecycle,{deleted,...(matches.length===1?{entitlementId:matches[0].id}:{}),updatedAt:FieldValue.serverTimestamp()},{merge:true});
  for(const doc of matches)tx.set(doc.ref,{...state,updatedAt:FieldValue.serverTimestamp()},{merge:true});
 });
}

export async function POST(request:Request){
 const secret=(process.env.STRIPE_WEBHOOK_SECRET||"").trim();
 if(!secret)return new Response("Stripe webhook secret is not configured.",{status:503});
 const signature=request.headers.get("stripe-signature");
 if(!signature)return new Response("Missing Stripe signature.",{status:400});
 const body=await request.text();
 let event:Stripe.Event;
 try{event=stripeServer().webhooks.constructEvent(body,signature,secret)}catch{return new Response("Invalid Stripe signature.",{status:400})}
 try{
  if(event.type==="checkout.session.completed"||event.type==="checkout.session.async_payment_succeeded")await provisionFromCheckout(event.data.object as Stripe.Checkout.Session);
  else if(event.type==="customer.subscription.updated")await updateSubscription(event.data.object as Stripe.Subscription);
  else if(event.type==="customer.subscription.deleted")await updateSubscription(event.data.object as Stripe.Subscription,true);
  return Response.json({received:true});
 }catch(error){
  console.error("Stripe entitlement provisioning failed",error instanceof Error?error.name:"Error");
  return new Response("Webhook processing failed.",{status:500});
 }
}
