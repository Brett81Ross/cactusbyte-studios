import {getFreshSession,getSession} from './firebase-rest';
export async function openBillingPortal(uid:string,appId?:string){
 const session=await getFreshSession();
 if(!session||session.uid!==uid||getSession()?.uid!==uid)throw Error('Account changed.');
 const response=await fetch('/api/stripe/portal',{method:'POST',headers:{Authorization:`Bearer ${session.idToken}`,'Content-Type':'application/json'},body:JSON.stringify(appId?{appId}:{}),cache:'no-store',signal:AbortSignal.timeout(15000)});
 const data=await response.json().catch(()=>null);
 if(getSession()?.uid!==uid)throw Error('Account changed.');
 if(response.status===404)throw Error('No linked Stripe billing account for this selection.');
 if(!response.ok||typeof data?.url!=='string')throw Error('Billing portal unavailable.');
 const url=new URL(data.url);
 if(url.origin!=='https://billing.stripe.com'||url.username||url.password||url.hash||!/^\/p\/session\/[A-Za-z0-9_-]+$/.test(url.pathname))throw Error('Billing portal destination invalid.');
 return url.toString();
}
