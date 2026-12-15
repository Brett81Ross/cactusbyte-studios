import {createHmac,timingSafeEqual} from 'node:crypto';
import {byteLinkKey} from './bytelink-security';
type Kind='workflows'|'grants';
type Position={createdAt:number;id:string};
function valid(p:Position){return p&&Number.isSafeInteger(p.createdAt)&&p.createdAt>=0&&typeof p.id==='string'&&/^[a-f0-9]{64}$/.test(p.id);}
function sign(uid:string,kind:Kind,encoded:string,key:string){return createHmac('sha256',key).update(JSON.stringify(['ByteLink workflow page 1',uid,kind,encoded])).digest('base64url');}
export function encodeWorkflowCursor(uid:string,kind:Kind,p:Position,key=byteLinkKey()){if(!valid(p))throw Error('INVALID_CURSOR');const encoded=Buffer.from(JSON.stringify(p)).toString('base64url');return encoded+'.'+sign(uid,kind,encoded,key);}
export function decodeWorkflowCursor(uid:string,kind:Kind,value:string,key=byteLinkKey()):Position{
 if(!/^[A-Za-z0-9_-]{1,512}\.[A-Za-z0-9_-]{43}$/.test(value))throw Error('INVALID_CURSOR');const [encoded,sig]=value.split('.');if(!timingSafeEqual(Buffer.from(sig),Buffer.from(sign(uid,kind,encoded,key))))throw Error('INVALID_CURSOR');
 try{const p=JSON.parse(Buffer.from(encoded,'base64url').toString());if(!valid(p))throw Error();return {createdAt:p.createdAt,id:p.id};}catch{throw Error('INVALID_CURSOR');}
}
