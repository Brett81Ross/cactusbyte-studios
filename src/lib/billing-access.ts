// Shared access predicate: explicit terminal states and malformed expiry fail closed.
const denied=new Set(['canceled','cancelled','expired','revoked','unpaid','past_due','incomplete','incomplete_expired','paused']);
const allowed=new Set(['active','trialing','granted','lifetime']);
export function accessIsActive(row:{active?:boolean;status?:string;expiresAt?:unknown},now=Date.now()){
 const status=typeof row.status==='string'?row.status.trim().toLowerCase():'';
 if(row.active===false||denied.has(status)||(!allowed.has(status)&&!(row.active===true&&!status)))return false;
 if(row.expiresAt==null)return true;
 const value=row.expiresAt;const end=typeof value==='string'?Date.parse(value):typeof value==='object'&&'toMillis' in value&&typeof value.toMillis==='function'?value.toMillis():NaN;
 return Number.isFinite(end)&&end>now;
}
export function trustedCheckoutUrl(value:string,expected?:string){
 const url=new URL(value);if(url.origin!=='https://buy.stripe.com'||url.username||url.password||url.hash||!/^\/[A-Za-z0-9]+$/.test(url.pathname))throw Error('Invalid Stripe checkout URL.');
 if(expected){const base=new URL(expected);if(url.origin!==base.origin||url.pathname!==base.pathname)throw Error('Checkout destination mismatch.');}
 return url;
}

// An existing unresolved Stripe subscription belongs in subscription management, not a second checkout.
export function checkoutBlocked(row:{active?:boolean;status?:string;expiresAt?:unknown;source?:string;stripeSubscriptionId?:string},now=Date.now()){
 if(accessIsActive(row,now))return true;
 return row.source==='stripe'&&!!row.stripeSubscriptionId&&!['canceled','cancelled','expired','incomplete_expired'].includes((row.status||'').trim().toLowerCase());
}
