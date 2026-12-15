"use client";

import {useEffect} from "react";
import {studioApps} from "../data/apps";
import {trustedCheckoutUrl} from "../lib/billing-access";
import {getFreshSession,getSession} from "../lib/firebase-rest";

function base(value:string){
 try{const url=new URL(value);return `${url.origin}${url.pathname}`}catch{return""}
}

export default function SecureCheckoutBridge(){
 useEffect(()=>{
  const onClick=(event:MouseEvent)=>{
   const target=event.target instanceof Element?event.target.closest("a[href]"):null;
   if(!(target instanceof HTMLAnchorElement))return;
   const match=studioApps.find(app=>app.monetization?.checkoutUrl&&base(app.monetization.checkoutUrl)===base(target.href));
   if(!match)return;
   const session=getSession();
   event.preventDefault();
   event.stopPropagation();
   if(!session){window.alert("Sign in with CactusByte ID™ before upgrading.");return;}
   const popup=window.open("about:blank","_blank");
   if(popup){try{popup.opener=null;popup.document.title="Opening secure checkout…"}catch{}}
   void getFreshSession().then(fresh=>{
    if(!fresh||fresh.uid!==session.uid||getSession()?.uid!==session.uid)throw Error("Account changed.");
    return fetch("/api/stripe/checkout-link",{
    method:"POST",
    headers:{"Authorization":`Bearer ${fresh.idToken}`,"Content-Type":"application/json"},
    body:JSON.stringify({appId:match.id}),cache:"no-store",signal:AbortSignal.timeout(15000)
   })}).then(async response=>{
    const payload=await response.json().catch(()=>({}));
    if(response.status===409&&payload.error==='EXISTING_ACCESS')throw Error('Existing access or subscription found. Refresh Pro access or manage billing before purchasing again.');
    if(!response.ok||payload.appId!==match.id||typeof payload.url!=="string"||getSession()?.uid!==session.uid)throw new Error("Secure checkout could not start.");
    const url=trustedCheckoutUrl(payload.url,match.monetization?.checkoutUrl);if(!/^cb2_[A-Za-z0-9_-]{44,196}$/.test(url.searchParams.get("client_reference_id")||""))throw Error("Signed checkout reference missing.");
    if(popup&&!popup.closed)popup.location.replace(url.toString());else window.location.assign(url.toString());
   }).catch((error)=>{
    if(popup&&!popup.closed)popup.close();
    window.alert(error instanceof Error&&error.message.startsWith("Existing access")?error.message:"Secure checkout could not start. Please refresh CactusByte and try again.");
   });
  };
  document.addEventListener("click",onClick,true);
  return()=>document.removeEventListener("click",onClick,true);
 },[]);
 return null;
}
