import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3000'],{env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:'ignore'});
try{
 let ready=false;for(let i=0;i<80;i++){try{await fetch('http://127.0.0.1:3000/');ready=true;break;}catch{await new Promise(r=>setTimeout(r,100));}}
 if(!ready)throw Error('Local server did not start');
 const options={...process.env};
 const bundled=new URL('../tools/slb103/node_modules/@sparticuz/chromium/build/index.js',import.meta.url);
 const modulePath=process.env.SLB103_CHROMIUM_MODULE||(existsSync(fileURLToPath(bundled))?bundled.href:null);
 if(modulePath){const chromium=(await import(modulePath)).default;options.SLB103_CHROMIUM_PATH=await chromium.executablePath();options.SLB103_CHROMIUM_ARGS=JSON.stringify(chromium.args);}
 const child=spawn(process.execPath,['node_modules/@playwright/test/cli.js','test','tests/slb103-offline.spec.ts','--config','playwright.slb103.config.ts'],{env:options,stdio:'inherit'});
 const [code]=await once(child,'exit');process.exitCode=code??1;
}finally{server.kill('SIGTERM');}
