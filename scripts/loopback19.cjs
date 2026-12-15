// Local QA only. Fail closed before DNS, including server-side registry lookups.
const net=require('node:net');
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
 const a=Array.isArray(args[0])?args[0][0]:args[0];
 const host=typeof a==='object'?a.host:args[1];
 if(!['127.0.0.1','::1'].includes(host))throw Error('Only loopback connections allowed during offline QA');
 return connect.apply(this,args);
};
const request=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 const u=new URL(input.url||input);
 if(u.origin!=='http://127.0.0.1:3201')throw Error('External request blocked by offline QA');
 return request(input,{...init,redirect:'error'});
};
