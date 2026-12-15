import fs from "node:fs";
import path from "node:path";

const root=process.cwd();
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const data=read("src/data/release-truth.ts");
const engine=read("src/lib/release-truth.ts");
const route=read("src/app/api/registry/route.ts");
const apps=read("src/data/apps.ts");
const env=read(".env.example");
const failures=[];
const check=(ok,msg)=>{if(!ok)failures.push(msg);else console.log(`✓ ${msg}`)};

const records=[...data.matchAll(/appId:"([^"]+)"/g)].map(m=>m[1]);
check(records.length===14,"Release Truth tracks 13 apps plus the CactusByte hub");
check(new Set(records).size===records.length,"Release Truth app IDs are unique");
for(const id of ["cactusbyte-studios","noproblem","machzero","rapid-takeoff","acelynn-pro","pocketstomp","ghostlane","first-bearing","fantasy-matrix","scouttrace","shadownex-prime","terraflow-matrix","orbitgather","rivetex"]){check(records.includes(id),`${id}: Release Truth record exists`)}

check(data.includes('appId:"cactusbyte-studios",recordedWebVersion:"v1.7.0"'),"CactusByte records the owner-approved v1.7.0 production release");
check(data.includes('recordedDeploymentId:"dpl_EX2iaV2cuBdadcb9Mff3waMnWEnj"'),"Approved production fallback is pinned");
check(!engine.includes("effectiveRecord"),"Runtime cannot silently rewrite approved deployment evidence");
check(data.includes('appId:"noproblem",recordedWebVersion:"v1.1.0"'),"SchismMatrix recorded live version is v1.1.0");
const schismLine=apps.split("\n").find(line=>line.includes('id:"noproblem"'))||"";
check(schismLine.includes('name:"SchismMatrix™"'),"Public registry uses the SchismMatrix product identity");
check(schismLine.includes('version:"v1.1.0"'),"Public SchismMatrix fallback is v1.1.0");
check(!schismLine.includes('name:"No Problem Pressure Washing Matrix™"'),"Legacy No Problem product identity is absent from the public registry");
check(data.includes('appId:"acelynn-pro",recordedWebVersion:"v1.2.0"'),"Acelynn recorded live version is v1.2.0");
check(data.includes('appId:"first-bearing",recordedWebVersion:"v3.1.10"'),"First Bearing recorded live version is v3.1.10");
check(data.includes('appId:"fantasy-matrix",recordedWebVersion:"v1.7.4"'),"Fantasy recorded live version is v1.7.4");
check(data.includes('recordedDeploymentId:"dpl_FCtie3H1N2j8YPaXmeSJyeYNRsPL"'),"Fantasy latest verified production deployment is recorded");
check(data.includes('recordedGitSha:"1a27f8d6744aba859a37115d87aebe38ef501c88"'),"Fantasy latest verified production Git SHA is recorded");
check(data.includes('appId:"rivetex",recordedWebVersion:"v0.18.0"'),"RIVETEX recorded live version is v0.18.0");
check(data.includes('appId:"terraflow-matrix",recordedWebVersion:"v1.7.0",stagedWebVersion:"v1.15.0"'),"TerraFlow keeps v1.7.0 live and v1.15.0 staged");
check(data.includes('recordedDeploymentId:"dpl_784aR3rSMoze7BMFuweYc5fDE6AR"'),"TerraFlow verified production deployment is recorded");
check(data.includes('appId:"terraflow-matrix"')&&data.includes('detectedSource:"https://terraflow-matrix.vercel.app/"'),"TerraFlow detection uses its public production page");
check(data.includes('appId:"orbitgather"')&&data.includes('detectedSource:"https://orbitgather-wahh.vercel.app/"'),"OrbitGather detection uses its public production page");

const fantasyLine=apps.split("\n").find(line=>line.includes('id:"fantasy-matrix"'))||"";
check(fantasyLine.includes('version:"v1.7.4"'),"Public Fantasy fallback is updated to v1.7.4");
check(fantasyLine.includes('?v=1.7.4'),"Public Fantasy launch URL carries the current version marker");
const terraLine=apps.split("\n").find(line=>line.includes('id:"terraflow-matrix"'))||"";
check(terraLine.includes('version:"v1.7.0"'),"Public TerraFlow fallback remains verified live v1.7.0");
check(!terraLine.includes("syncSource:"),"Public app registry cannot promote TerraFlow repository v1.15.0 to live");
const orbitLine=apps.split("\n").find(line=>line.includes('id:"orbitgather"'))||"";
check(orbitLine.includes('syncSource:"https://orbitgather-wahh.vercel.app/"'),"OrbitGather public sync source avoids private GitHub raw access");
const pocketLine=apps.split("\n").find(line=>line.includes('id:"pocketstomp"'))||"";
check(pocketLine.includes('version:"v1.0.0"'),"PocketStomp remains unchanged pending its own version-marker fix");

check(data.split("\n").some(line=>line.includes('appId:"machzero"')&&line.includes('recordedWebVersion:"v1.4.2"')&&line.includes('recordedDeploymentId:"dpl_8DmBiQVDZkBuTx9DQ2mZQvuhhgdp"')&&line.includes('recordedGitSha:"adf26e90f7e23f9f5d573d9cb39716346ee6c55c"')), "machzero: alias-verified release evidence pinned");
check(data.split("\n").some(line=>line.includes('appId:"rapid-takeoff"')&&line.includes('recordedWebVersion:"v0.4.0"')&&line.includes('recordedDeploymentId:"dpl_3eT8vFpV4eXLVLAWcTSqKCuHNYiB"')&&line.includes('recordedGitSha:"0441a0e5b5000625c1488c170d58cdf130a35cbd"')), "rapid-takeoff: alias-verified release evidence pinned");
check(data.split("\n").some(line=>line.includes('appId:"first-bearing"')&&line.includes('recordedWebVersion:"v3.1.10"')&&line.includes('recordedDeploymentId:"dpl_F7hrry4JNzEvJVoX86mVSZn9HGbb"')&&line.includes('recordedGitSha:"7deaf686732c848e73144b8f9c1c84e3cbb7fb57"')), "first-bearing: alias-verified release evidence pinned");
check(data.split("\n").some(line=>line.includes('appId:"shadownex-prime"')&&line.includes('recordedWebVersion:"v2.2.7"')&&line.includes('recordedDeploymentId:"dpl_7sibigKRbftb645oLSmUpUez1aaa"')&&line.includes('recordedGitSha:"53ddfa5cfca8d7c928acbea6ae30e0e384db73be"')), "shadownex-prime: alias-verified release evidence pinned");
check(engine.includes("liveVersion:record.recordedWebVersion"),"Reconciler always preserves recorded live version");
check(!engine.includes("liveVersion:detected.version"),"Detected versions cannot auto-promote themselves to live");
check(engine.includes('truthState="staged"'),"Detected staged versions are surfaced as staged");
check(engine.includes('truthState="deployment-mismatch"'),"Unexpected production deployments are surfaced as mismatches");
check(engine.includes("record.recordedDeploymentId"),"Deployment evidence is compared to the recorded production deployment");
check(engine.includes("VERCEL_ACCESS_TOKEN")&&engine.includes("VERCEL_TEAM_ID"),"Vercel deployment verification uses server-only environment credentials");
check(!engine.includes("NEXT_PUBLIC_VERCEL"),"Vercel verification credentials are never public client variables");
check(env.includes("VERCEL_ACCESS_TOKEN")&&env.includes("VERCEL_TEAM_ID"),"Environment template documents deployment verification configuration");

check(route.includes("releaseTruthByApp")&&route.includes("resolveReleaseTruth"),"Registry API is powered by Release Truth");
check(route.includes("truthModel:\"recorded-detected-deployed-v1\""),"Registry API identifies the v1.6 truth model");
check(route.includes("version:truth.liveVersion"),"Public registry returns reconciled liveVersion, not raw detected version");
check(route.includes("detectedVersion:truth.detectedVersion"),"Public registry can expose detected drift without promoting it");

if(failures.length){for(const failure of failures)console.error(`✗ ${failure}`);console.error(`\n${failures.length} Release Truth QA failure(s)`);process.exit(1)}
console.log("\nCactusByte v1.6 Release Truth QA passed");
