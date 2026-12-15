import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const port=3303;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','pipe']});
let output='';server.stdout.on('data',b=>output+=b);server.stderr.on('data',b=>output+=b);
try{
 let response;
 for(let i=0;i<80;i++){try{response=await fetch(`http://127.0.0.1:${port}/`);break;}catch{await new Promise(r=>setTimeout(r,100));}}
 assert.ok(response,output);assert.equal(response.status,200);
 const html=await response.text();assert.match(html,/<meta name="application-version" content="1.7.0"/);console.log('PASS built storefront and nonvisual version marker');
 for(const [path,status]of [['/api/bytelink',401],['/api/owner/health',403],['/api/owner/stats',403]]){assert.equal((await fetch(`http://127.0.0.1:${port}${path}`)).status,status);console.log('PASS unauthenticated '+path);}
 assert.equal((await fetch(`http://127.0.0.1:${port}/api/bytelink`,{method:'POST',body:'{}'})).status,401);console.log('PASS unauthenticated ByteLink POST');
}finally{server.kill('SIGTERM');}
