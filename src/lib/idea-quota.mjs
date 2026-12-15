// Reserve before transmission; failures consume quota. Fixed UTC daily and lifetime caps.
export function hostedQuota(db,{clock=Date.now}={}){
 return async()=>{
 if(!db)return false;
 const now=clock(),day=new Date(now).toISOString().slice(0,10);
 const ref=db.collection('ideaForgeControl').doc('hosted-quota-v1');
 const stop=db.collection('ideaForgeControl').doc('provider');
 return db.runTransaction(async tx=>{
 const control=await tx.get(stop),snap=await tx.get(ref),old=snap.data();
 if(control.data()?.stopped===true)return false;
 if(old&&(!Number.isSafeInteger(old.total)||old.total<0||!Number.isSafeInteger(old.count)||old.count<0||typeof old.day!=='string'||old.day>day))return false;
 const total=old?.total??0,count=old?.day===day?old.count:0;
 if(total>=30||count>=3)return false;
 tx.set(ref,{day,count:count+1,total:total+1,updatedAt:now});return true;
 });
 };
}
