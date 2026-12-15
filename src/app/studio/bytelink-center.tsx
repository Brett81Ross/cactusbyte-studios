"use client";
import {useEffect,useRef,useState} from 'react';
import {studioApps} from '../../data/apps';
import {getSession} from '../../lib/firebase-rest';
import {byteLinkPage,enqueueByteLink,markConsumed,type StoredByteLinkMessage} from '../../lib/bytelink-cloud';
import {createByteLinkEnvelope} from '../../lib/bytelink';
import ByteLinkWorkflows from './bytelink-workflows';
const appName=(id:string)=>id==='cactusbyte-studios'?'CactusByte Studios':studioApps.find(a=>a.id===id)?.shortName||id;
const errorText=(e:unknown)=>e instanceof Error?e.message:'ByteLink unavailable.';
function payloadText(m:StoredByteLinkMessage){const p=m.payload as {text?:unknown}|null;return typeof p?.text==='string'?p.text:'Unsupported message content';}
export default function ByteLinkCenter({uid,target,setTarget,refreshSummary}:{uid:string;target:string;setTarget:(v:string)=>void;refreshSummary:()=>void}){
 const [box,setBox]=useState<'inbox'|'outbox'>('inbox'),[destination,setDestination]=useState('fantasy-matrix'),[text,setText]=useState(''),[rows,setRows]=useState<StoredByteLinkMessage[]>([]),[cursor,setCursor]=useState<string|null>(null),[filter,setFilter]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[pending,setPending]=useState<ReturnType<typeof createByteLinkEnvelope<{text:string}>>|null>(null);
 const generation=useRef(0),locked=useRef(false),mounted=useRef(false);
 const isCurrent=(g:number)=>mounted.current&&generation.current===g&&getSession()?.uid===uid;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++}},[]);
 async function load(append=false){
  const g=++generation.current;setLoading(true);setNotice('');
  try{const page=await byteLinkPage(box,target,append?cursor||undefined:undefined,uid);if(!isCurrent(g))return;if(pending&&page.messages.some(m=>m.messageId===pending.messageId&&m.sourceApp===pending.sourceApp&&m.destinationApp===pending.destinationApp)){setPending(null);setText('');setNotice('Previous send confirmed in outbox.');}setRows(old=>append?[...old,...page.messages.filter(m=>!old.some(x=>x.id===m.id))]:page.messages);setCursor(page.nextCursor);}
  catch(e){if(isCurrent(g))setNotice(errorText(e));}
  finally{if(isCurrent(g))setLoading(false)}
 }
 useEffect(()=>{setRows([]);setCursor(null);void load();return()=>{generation.current++}},[uid,box,target]);
 async function send(){
  if(locked.current||!text.trim()||getSession()?.uid!==uid)return;
  locked.current=true;setBusy(true);setNotice('');
  const envelope=pending??createByteLinkEnvelope({sourceApp:'cactusbyte-studios',destinationApp:destination,contentType:'text.note',permissions:['user:send'],payload:{text:text.trim()}});
  setPending(envelope);
  try{await enqueueByteLink(envelope,uid);if(!mounted.current||getSession()?.uid!==uid)return;setPending(null);setText('');await load();refreshSummary();if(mounted.current)setNotice('Message queued. Destination processing is not implied.');}
  catch(e){if(mounted.current&&getSession()?.uid===uid)setNotice(`${errorText(e)} — Delivery may be uncertain. Check outbox before retrying the same message.`);}
  finally{locked.current=false;if(mounted.current)setBusy(false)}
 }
 async function acknowledge(m:StoredByteLinkMessage){
  if(locked.current||getSession()?.uid!==uid||m.status!=='queued'||box!=='inbox'||m.destinationApp!==target)return;
  if(!window.confirm('Mark this note consumed? This is a permanent acknowledgment, not an application workflow import.'))return;
  locked.current=true;setBusy(true);setNotice('');
  try{await markConsumed(m.id,uid);if(!mounted.current||getSession()?.uid!==uid)return;await load();refreshSummary();if(mounted.current)setNotice('Note acknowledged.');}
  catch(e){if(mounted.current&&getSession()?.uid===uid){await load();setNotice(`${errorText(e)} — Check the recorded state before another attempt.`);}}
  finally{locked.current=false;if(mounted.current)setBusy(false)}
 }
 const visible=rows.filter(m=>`${m.sourceApp} ${m.destinationApp} ${m.status} ${payloadText(m)}`.toLowerCase().includes(filter.toLowerCase()));
 return <div className="subPanel"><h3>ByteLink™ Message Center</h3><p className="muted">Private, authenticated notes. Independent application processing is not enabled.</p>
  <div className="form"><label>Destination<select value={destination} disabled={busy||!!pending} onChange={e=>setDestination(e.target.value)}>{studioApps.map(a=><option value={a.id} key={a.id}>{a.shortName}</option>)}</select></label><label>Message<textarea maxLength={4000} value={text} disabled={busy||!!pending} onChange={e=>setText(e.target.value)} placeholder="Write a private note"/></label><button disabled={busy||!text.trim()||!!pending} onClick={()=>void send()}>Queue Message</button>{pending&&!busy&&<><p>Previous send may have succeeded. Refresh the outbox and inspect its records before retrying.</p><button onClick={()=>{if(box==='outbox')void load();else setBox('outbox')}}>Inspect previous send</button><button onClick={()=>void send()}>Retry same message ID</button></>}
  <div className="buttonRow"><button aria-pressed={box==='inbox'} disabled={busy} onClick={()=>setBox('inbox')}>Inbox</button><button aria-pressed={box==='outbox'} disabled={busy} onClick={()=>setBox('outbox')}>Outbox</button><button disabled={loading||busy} onClick={()=>void load()}>Refresh</button></div>
  {box==='inbox'&&<label>Inspect inbox<select value={target} disabled={busy} onChange={e=>setTarget(e.target.value)}><option value="cactusbyte-studios">CactusByte Studios</option>{studioApps.map(a=><option value={a.id} key={a.id}>{a.shortName}</option>)}</select></label>}
  <label>Filter loaded messages<input value={filter} onChange={e=>setFilter(e.target.value)}/></label><p role="status" aria-live="polite">{loading?'Loading…':notice||`${visible.length} of ${rows.length} loaded messages`}</p>
  {visible.map(m=><article className="subPanel" key={m.id} style={{overflowWrap:'anywhere'}}><b>{appName(m.sourceApp)} → {appName(m.destinationApp)}</b><p>{m.status} · {typeof m.createdAt==='string'?m.createdAt:'Date unavailable'}</p><p style={{whiteSpace:'pre-wrap'}}>{payloadText(m)}</p>{box==='inbox'&&m.status==='queued'&&<button disabled={busy||loading} onClick={()=>void acknowledge(m)}>Mark consumed</button>}</article>)}
  {cursor&&<button disabled={busy||loading} onClick={()=>void load(true)}>Load more messages</button>}
  </div><ByteLinkWorkflows uid={uid}/></div>;
}
