// Adapter for the recovered Firestore API, not the SQLite prototype contract.
export function studioClient({getSession,uid,transport=fetch,enabled=false}){
 async function request(path,body){if(!enabled)throw Error('Integration disabled');const s=await getSession();if(!s||s.uid!==uid||!s.idToken)throw Error('Sign in again');const r=await transport(path,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${s.idToken}`,'Content-Type':'application/json'},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});const x=await r.json();if(!r.ok)throw Error(x.reason||'Request failed');return x;}
 const action=(action,data={})=>request('/api/idea-forge',{action,...data});
 return {list:async()=> (await action('list')).ideas,submit:idea=>action('submit',{idea}),vote:id=>action('vote',{id}),enroll:id=>action('research',{id}),approve:(id,scores)=>action('review',{id,status:'Approved',scores}),spec:async id=>(await action('specification',{id})).specification};
}
