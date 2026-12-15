const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox']});try{
for(const [width,height] of [[360,748],[884,1104],[1104,884],[1440,900]]){
const p=await b.newPage({viewport:{width,height}});p.on('pageerror',e=>console.log(e.message));
for(const route of ['/','/studio']){
const r=await p.goto('http://127.0.0.1:3201'+route);await p.waitForTimeout(900);console.log(width,route,r.status(),await p.evaluate(()=>[document.documentElement.scrollWidth,document.body.innerText.slice(0,90)]));await p.screenshot({path:'../evidence17/'+width+(route==='/'?'home':'studio')+'.png'})}await p.close()}
}finally{await b.close()}})()
