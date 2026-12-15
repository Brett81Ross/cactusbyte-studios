// SLB104 MCX delta: transport only. R-05 remains the domain authority.
import {buildSchismMatrixProvenance} from './vendor/schismmatrix-contract.mjs';
import {sha256} from './bytelink-service.mjs';
export const ESTIMATE_KIND='schismmatrix.estimate-handoff.v1';
export const ESTIMATE_SOURCE='noproblem'; // existing registry identity, not a new app
export const ESTIMATE_DESTINATION='rivetex';
export const MAX_PACKAGE_BYTES=12000;
export const uuidV7=/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const hex=/^[a-f0-9]{64}$/;
const environments=['production','staging','dev'];
export function estimateRouteEnabled(env=process.env){return env.BYTELINK_CONTRACTOR_ESTIMATES_ENABLED==='true'&&environments.includes(env.BYTELINK_CONTRACTOR_SOURCE_ENVIRONMENT);}
function invalid(){throw Error('INVALID_PAYLOAD');}
function object(v){return v!==null&&typeof v==='object'&&!Array.isArray(v);}
function exact(v,keys){if(!object(v)||Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k)))invalid();}
// Bound carrier, not a second domain schema. Reject embedded binary and dangerous object keys.
function inspect(v,depth=0,budget={nodes:0}){
 if(++budget.nodes>2000||depth>14)invalid();
 if(v===null||typeof v==='boolean')return;
 if(typeof v==='number'){if(!Number.isFinite(v))invalid();return;}
 if(typeof v==='string'){if(v.length>4000||/^data:/i.test(v.trim())||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v))invalid();return;}
 if(Array.isArray(v)){if(v.length>100)invalid();for(const x of v)inspect(x,depth+1,budget);return;}
 if(!object(v))invalid();for(const [k,x] of Object.entries(v)){if(k.length>100||['__proto__','constructor','prototype'].includes(k))invalid();inspect(x,depth+1,budget);}
}
export function normalizeEstimateCarrier(value){
 exact(value,['packageJson','snapshotSha256','destinationOrgId']);
 if(typeof value.packageJson!=='string'||Buffer.byteLength(value.packageJson)>MAX_PACKAGE_BYTES||typeof value.snapshotSha256!=='string'||!hex.test(value.snapshotSha256)||typeof value.destinationOrgId!=='string'||!uuidV7.test(value.destinationOrgId))invalid();
 let handoff,provenance;try{handoff=JSON.parse(value.packageJson);if(JSON.stringify(handoff)!==value.packageJson)invalid();inspect(handoff);if(!object(handoff)||handoff.version!==1||!['contract','version','estimateId','generatedAt','source','customer','property','scope','commercial','evidence'].every(k=>Object.hasOwn(handoff,k))||Object.keys(handoff).some(k=>!['contract','version','estimateId','generatedAt','source','customer','property','scope','commercial','evidence','policy'].includes(k)))invalid();provenance=buildSchismMatrixProvenance(handoff);}catch{invalid();}
 if(provenance.snapshot_sha256!==value.snapshotSha256||provenance.commercial_status!=='preliminary_non_binding')invalid();
 return {packageJson:value.packageJson,snapshotSha256:value.snapshotSha256,destinationOrgId:value.destinationOrgId};
}
export function makeEstimateCarrier(packageJson,destinationOrgId){
 if(typeof packageJson!=='string'||Buffer.byteLength(packageJson)>MAX_PACKAGE_BYTES)invalid();let provenance;try{const handoff=JSON.parse(packageJson);inspect(handoff);provenance=buildSchismMatrixProvenance(handoff);}catch{invalid();}
 return normalizeEstimateCarrier({packageJson,snapshotSha256:provenance.snapshot_sha256,destinationOrgId});
}
export function estimateProvenance(carrier){return buildSchismMatrixProvenance(JSON.parse(normalizeEstimateCarrier(carrier).packageJson));}
export function assertEstimateEnvironment(carrier,env=process.env){if(!estimateRouteEnabled(env))throw Error('ROUTE_DISABLED');if(estimateProvenance(carrier).source_environment!==env.BYTELINK_CONTRACTOR_SOURCE_ENVIRONMENT)throw Error('SERVICE_FORBIDDEN');}
export function estimateDigest(carrier){return sha256(JSON.stringify([ESTIMATE_KIND,normalizeEstimateCarrier(carrier)]));}
