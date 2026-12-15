import {createHmac,timingSafeEqual} from 'node:crypto';
import {byteLinkKey} from './bytelink-security';
export type PageScope={uid:string;box:'inbox'|'outbox';destination:string|null};
export type PagePosition={createdAt:string;id:string};
function signature(scope:PageScope,encoded:string,key:string){return createHmac('sha256',key).update(JSON.stringify(['ByteLink page 1',scope.uid,scope.box,scope.destination,encoded])).digest('base64url');}
export function encodePageCursor(scope:PageScope,position:PagePosition,key=byteLinkKey()){
 const encoded=Buffer.from(JSON.stringify(position)).toString('base64url');return `${encoded}.${signature(scope,encoded,key)}`;
}
export function decodePageCursor(scope:PageScope,cursor:string,key=byteLinkKey()):PagePosition{
 if(!/^[A-Za-z0-9_-]{1,1024}\.[A-Za-z0-9_-]{43}$/.test(cursor))throw Error('INVALID_CURSOR');
 const [encoded,sig]=cursor.split('.');const expected=signature(scope,encoded,key);
 if(!timingSafeEqual(Buffer.from(sig),Buffer.from(expected)))throw Error('INVALID_CURSOR');
 try{const p=JSON.parse(Buffer.from(encoded,'base64url').toString());if(typeof p.createdAt!=='string'||!Number.isFinite(Date.parse(p.createdAt))||typeof p.id!=='string'||!p.id||p.id.length>256||p.id.includes('/'))throw Error();return {createdAt:p.createdAt,id:p.id};}catch{throw Error('INVALID_CURSOR')}
}
