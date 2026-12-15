import {adminDb} from "./firebase-admin";
import type {ReleaseTruthRecord} from "../data/release-truth";

export type TruthState="verified"|"recorded"|"staged"|"mismatch"|"deployment-mismatch";
export type DetectedSignal={ok:boolean;version:string|null;source:string|null;reason?:string};
export type DeploymentSignal={available:boolean;id:string|null;gitSha:string|null;createdAt:number|null;reason?:string};
export type ReleaseEvidence={version:string|null;source:string;checkedAt:string|null;deploymentId?:string|null;gitSha?:string|null};
export type AndroidMigrationState="LEGACY"|"BACKUP_READY"|"RESTORE_VERIFIED"|"CUTOVER_READY"|"PERMANENT"|"PLAY_READY";
export type AppReleaseTruth={appId:string;recorded:ReleaseEvidence;detected:ReleaseEvidence|null;deployed:ReleaseEvidence|null;liveVersion:string;state:"LIVE"|"MISMATCH"|"STAGED"|"UNVERIFIED";androidMigration:AndroidMigrationState;androidDirectUrl:string|null;playUrl:string|null;iosUrl:string|null;issues:string[];checkedAt:string};
export type ResolvedReleaseTruth=AppReleaseTruth&{
 recordedVersion:string;
 detectedVersion:string|null;
 stagedVersion:string|null;
 truthState:TruthState;
 sourceHealth:"ok"|"degraded"|"not-configured";
 deploymentVerification:"verified"|"mismatch"|"unavailable";
 deploymentId:string;
 latestDeploymentId:string|null;
 gitSha:string|null;
};

function normalizeVersion(value:string){
 const clean=value.trim().replace(/^version\s*/i,"").replace(/^v/i,"");
 return /^\d+\.\d+\.\d+$/.test(clean)?`v${clean}`:null;
}

export function extractDetectedVersion(source:string):string|null{
 const plain=normalizeVersion(source.trim());
 if(plain)return plain;
 const applicationVersion=source.match(/<meta[^>]*name=["']application-version["'][^>]*content=["']([^"']+)["'][^>]*>/i)?.[1]
  ??source.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']application-version["'][^>]*>/i)?.[1];
 if(applicationVersion){const normalized=normalizeVersion(applicationVersion);if(normalized)return normalized}
 const json=source.match(/["']version["']\s*:\s*["'](\d+\.\d+\.\d+)["']/i)?.[1];
 if(json)return `v${json}`;
 const visible=source.match(/\bv(\d+\.\d+\.\d+)\b/i)?.[1];
 return visible?`v${visible}`:null;
}

export async function fetchDetectedSignal(record:ReleaseTruthRecord):Promise<DetectedSignal>{
 if(!record.detectedSource)return{ok:false,version:null,source:null,reason:"No detection source configured"};
 try{
  const response=await fetch(record.detectedSource,{headers:{"user-agent":"CactusByte-Release-Truth/1.0"},cache:"no-store",signal:AbortSignal.timeout(4500)});
  if(!response.ok)return{ok:false,version:null,source:record.detectedSource,reason:`Detection source returned ${response.status}`};
  const body=await response.text();
  // Hub pages list other apps' versions before their own footer; never select a card version.
  const hubSource=body.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1];
  const version=record.appId==="cactusbyte-studios"
   ?extractDetectedVersion(body.match(/<meta[^>]*name=["']application-version["'][^>]*>/i)?.[0]||hubSource||"")
   :extractDetectedVersion(body);
  return version?{ok:true,version,source:record.detectedSource}:{ok:false,version:null,source:record.detectedSource,reason:"No version marker detected"};
 }catch(error){return{ok:false,version:null,source:record.detectedSource,reason:error instanceof Error?error.message:"Detection failed"}}
}

export function vercelVerificationConfig(env:Record<string,string|undefined>=process.env){
 const token=(env.VERCEL_ACCESS_TOKEN||"").trim();
 const teamId=(env.VERCEL_TEAM_ID||"").trim();
 if(!token||/\s/.test(token)||token.length<16)return null;
 if(teamId&&!/^team_[A-Za-z0-9]+$/.test(teamId))return null;
 return{token,teamId};
}

export async function fetchVercelProductionSignal(record:ReleaseTruthRecord):Promise<DeploymentSignal>{
 const config=vercelVerificationConfig();
 const unavailable=(reason:string):DeploymentSignal=>({available:false,id:null,gitSha:null,createdAt:null,reason});
 if(!config)return unavailable("Vercel deployment verification is not configured");
 if(!/^prj_[A-Za-z0-9]+$/.test(record.vercelProjectId))return unavailable("Invalid Vercel project configuration");
 try{
  const query=config.teamId?`?${new URLSearchParams({teamId:config.teamId})}`:"";
  const options={headers:{Authorization:`Bearer ${config.token}`,Accept:"application/json"},cache:"no-store" as const,signal:AbortSignal.timeout(5000)};
  // The current production target survives rollbacks; newest READY is not necessarily serving.
  const response=await fetch(`https://api.vercel.com/v9/projects/${encodeURIComponent(record.vercelProjectId)}${query}`,options);
  if(response.status===401||response.status===403||response.status===404)return unavailable(`Vercel project access not verified (HTTP ${response.status}); credential scope or project access may be restricted`);
  if(!response.ok)return unavailable(`Vercel API returned ${response.status}`);
  const project=await response.json() as {id?:string;targets?:{production?:{id?:string}}};
  const id=project.targets?.production?.id;
  if(project.id!==record.vercelProjectId||!id||!/^dpl_[A-Za-z0-9]+$/.test(id))return unavailable("Vercel returned no current production target");
  const detail=await fetch(`https://api.vercel.com/v13/deployments/${encodeURIComponent(id)}${query}`,{...options,signal:AbortSignal.timeout(5000)});
  if(detail.status===401||detail.status===403||detail.status===404)return unavailable(`Vercel deployment access not verified (HTTP ${detail.status}); credential scope or deployment access may be restricted`);
  if(!detail.ok)return unavailable(`Vercel deployment API returned ${detail.status}`);
  const deployment=await detail.json() as {id?:string;projectId?:string;readyState?:string;createdAt?:number;meta?:{githubCommitSha?:string}};
  if(deployment.id!==id||deployment.projectId!==record.vercelProjectId||deployment.readyState!=="READY")return unavailable("Vercel production target could not be verified");
  return{available:true,id,gitSha:deployment.meta?.githubCommitSha||null,createdAt:deployment.createdAt??null};
 }catch{return unavailable("Vercel verification failed")}
}

function migrationState(record:ReleaseTruthRecord):AndroidMigrationState{
 return({legacy:"LEGACY","backup-ready":"BACKUP_READY","restore-verified":"RESTORE_VERIFIED","cutover-ready":"CUTOVER_READY",permanent:"PERMANENT"} as const)[record.androidSigningState];
}

export function reconcileReleaseTruth(record:ReleaseTruthRecord,detected:DetectedSignal,deployed:DeploymentSignal,now=new Date().toISOString()):ResolvedReleaseTruth{
 const deploymentMatches=deployed.available&&deployed.id===record.recordedDeploymentId&&(!record.recordedGitSha||deployed.gitSha===record.recordedGitSha);
 const deploymentMismatch=deployed.available&&!deploymentMatches;
 const detectedMatches=detected.ok&&detected.version===record.recordedWebVersion;
 const stagedDetected=detected.ok&&Boolean(record.stagedWebVersion)&&detected.version===record.stagedWebVersion;
 let truthState:TruthState="recorded";
 if(deploymentMismatch)truthState="deployment-mismatch";
 else if(stagedDetected)truthState="staged";
 else if(detected.ok&&!detectedMatches)truthState="mismatch";
 else if(deploymentMatches&&detectedMatches)truthState="verified";

 const issues:string[]=[];
 if(!detected.ok&&record.detectedSource)issues.push(detected.reason||"Detection source unavailable");
 if(stagedDetected)issues.push(`Detected ${detected.version} is staged; recorded production remains ${record.recordedWebVersion}.`);
 else if(detected.ok&&!detectedMatches)issues.push(record.detectedSource?.startsWith("https://raw.githubusercontent.com/")?`Repository version ${detected.version} differs from recorded production ${record.recordedWebVersion}; repository drift is not serving-deployment evidence.`:`Detected ${detected.version} differs from recorded production ${record.recordedWebVersion}.`);
 if(!deployed.available)issues.push(deployed.reason||"Live deployment verification unavailable");
 else if(deploymentMismatch)issues.push(`Current production deployment ${deployed.id} does not match recorded deployment ${record.recordedDeploymentId}.`);
 const state:AppReleaseTruth["state"]=truthState==="verified"?"LIVE":truthState==="staged"?"STAGED":truthState==="mismatch"||truthState==="deployment-mismatch"?"MISMATCH":"UNVERIFIED";
 const deployedCheckedAt=deployed.createdAt?new Date(deployed.createdAt).toISOString():now;
 return{
  appId:record.appId,
  recorded:{version:record.recordedWebVersion,source:"CactusByte production registry",checkedAt:record.verifiedAt,deploymentId:record.recordedDeploymentId,gitSha:record.recordedGitSha||null},
  detected:record.detectedSource?{version:detected.version,source:record.detectedSource,checkedAt:now}:null,
  deployed:deployed.available?{version:deploymentMatches?record.recordedWebVersion:null,source:"Vercel production deployment",checkedAt:deployedCheckedAt,deploymentId:deployed.id,gitSha:deployed.gitSha}:null,
  liveVersion:record.recordedWebVersion,
  state,
  androidMigration:migrationState(record),
  androidDirectUrl:record.androidDirectArtifact,
  playUrl:null,
  iosUrl:null,
  issues,
  checkedAt:now,
  recordedVersion:record.recordedWebVersion,
  detectedVersion:detected.version,
  stagedVersion:record.stagedWebVersion||null,
  truthState,
  sourceHealth:record.detectedSource?(detected.ok?"ok":"degraded"):"not-configured",
  deploymentVerification:deployed.available?(deploymentMatches?"verified":"mismatch"):"unavailable",
  deploymentId:record.recordedDeploymentId,
  latestDeploymentId:deployed.id,
  gitSha:deploymentMatches?(deployed.gitSha||record.recordedGitSha||null):(record.recordedGitSha||null)
 };
}

// Operators approve an immutable deployment ID independently of the build. Client rules deny this path.
export function applyApprovedReleaseRecord(record:ReleaseTruthRecord,data:Record<string,unknown>|undefined):ReleaseTruthRecord{
 if(record.appId!=="cactusbyte-studios"||!data||data.approval!=="SLB103"||data.version!==record.recordedWebVersion||data.fallbackDeploymentId!==record.recordedDeploymentId)return record;
 if(typeof data.deploymentId!=="string"||!/^dpl_[A-Za-z0-9]+$/.test(data.deploymentId)||typeof data.approvedBy!=="string"||!data.approvedBy.trim()||typeof data.approvedAt!=="string"||!Number.isFinite(Date.parse(data.approvedAt)))return record;
 return{...record,recordedDeploymentId:data.deploymentId,recordedGitSha:undefined,verifiedAt:data.approvedAt};
}

export async function resolveReleaseTruth(record:ReleaseTruthRecord){
 let approved=record;
 if(record.appId==="cactusbyte-studios"&&process.env.VERCEL_ENV==="production"){
  try{
   const snapshot=await adminDb().collection("releaseTruth").doc(record.appId).get();
   approved=applyApprovedReleaseRecord(record,snapshot.data());
  }catch{/* Preserve the pinned fallback when approval evidence is absent/unavailable. */}
 }
 const[detected,deployed]=await Promise.all([fetchDetectedSignal(approved),fetchVercelProductionSignal(approved)]);
 return reconcileReleaseTruth(approved,detected,deployed);
}
