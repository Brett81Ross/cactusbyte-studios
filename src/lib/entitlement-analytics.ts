// Unknown provenance and trials must never inflate paying-customer counts.
export type AnalyticsEntitlement={userId?:string;active?:boolean;status?:string;source?:string;plan?:string;expiresAt?:unknown};
import {accessIsActive} from "./billing-access";
export function summarizeEntitlements(rows:AnalyticsEntitlement[],now=Date.now()){
 const groups={paid:new Set<string>(),complimentary:new Set<string>(),trial:new Set<string>(),unknown:new Set<string>()};
 const counts={paid:0,complimentary:0,trial:0,unknown:0};
 for(const row of rows){
  const status=(row.status||'').toLowerCase();
  if(!accessIsActive(row,now))continue;
  const source=(row.source||'').toLowerCase();
  const category=source==='stripe'?(status==='trialing'?'trial':status==='active'?'paid':'unknown'):['tester_coupon','rapid_takeoff_coupon','coupon','owner','manual','complimentary','grant'].includes(source)?'complimentary':'unknown';
  counts[category]++;if(row.userId)groups[category].add(row.userId);
 }
 return{activeProUsers:new Set(Object.values(groups).flatMap(x=>[...x])).size,activeProEntitlements:Object.values(counts).reduce((a,b)=>a+b,0),paidUsers:groups.paid.size,complimentaryUsers:groups.complimentary.size,trialUsers:groups.trial.size,unknownUsers:groups.unknown.size,entitlements:counts,classification:'active-stripe-provenance-not-revenue',userGroupsMayOverlap:true};
}
