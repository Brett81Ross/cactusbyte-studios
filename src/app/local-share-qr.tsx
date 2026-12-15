"use client";
import {useEffect,useState} from "react";
import QRCode from "qrcode";

// Keep the approved mark beside the QR, not over its data modules.
export default function LocalShareQr({url,label,logo}:{url:string;label:string;logo:string|null}){
 const [result,setResult]=useState<{url:string;data:string}|null>(null);
 const [failed,setFailed]=useState("");
 useEffect(()=>{
  let active=true;
  if(url)QRCode.toDataURL(url,{errorCorrectionLevel:"H",margin:4,width:440,color:{dark:"#07100d",light:"#f2fffb"}}).then(data=>{if(active)setResult({url,data})}).catch(()=>{if(active)setFailed(url)});
  return()=>{active=false};
 },[url]);
 return <div style={{width:"100%",maxWidth:280,margin:"12px auto",textAlign:"center"}}>
  {logo&&<img src={logo} alt="" style={{width:44,height:44,objectFit:"contain",background:"#07100d",borderRadius:8}}/>}
  {result?.url===url?<img src={result.data} alt={`QR code for ${label}`} style={{display:"block",width:"100%",height:"auto",borderRadius:8}}/>:<p role="status">{failed===url?"QR unavailable; use the link below.":"Preparing QR code…"}</p>}
  <a href={url} style={{overflowWrap:"anywhere",fontSize:".75rem"}}>{url}</a>
 </div>;
}
