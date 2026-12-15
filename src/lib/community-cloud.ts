import {addDocument,getFreshSession,getSession,runQuery,setDocument}from"./firebase-rest";
export type FeedbackRecord={id?:string;userId:string;appId:string;category:string;severity?:string|null;message:string;contact?:string|null;status:string;createdAt?:unknown};
export type IdeaSource={title:string;url:string};
export type IdeaRecord={id?:string;userId:string;title:string;problem?:string|null;audience?:string|null;details?:string|null;status:string;source:string;votes:number;sources?:IdeaSource[];supportedByMe?:boolean;ownerScore?:number;research?:{market:string;competition:string;revenue:string;feasibility:string;risks:string;nextSteps:string;sources:IdeaSource[]};createdAt?:unknown};
type IdeaVoteRecord={id?:string;userId:string;ideaId:string;createdAt?:unknown};
function session(){const s=getSession();if(!s)throw new Error("Sign in with CactusByte ID™ first.");return s}
function uid(){return session().uid}
export async function submitFeedback(input:{appId:string;category:string;severity?:string;message:string;contact?:string}){return addDocument("feedback",{userId:uid(),appId:input.appId,category:input.category,severity:input.severity||null,message:input.message,contact:input.contact||null,status:"New"})}
export async function myFeedback():Promise<FeedbackRecord[]>{return runQuery("feedback","userId",uid(),"createdAt") as Promise<FeedbackRecord[]>}
export async function forgeAction(input:unknown){const s=await getFreshSession();if(!s)throw Error("Sign in first");const r=await fetch("/api/idea-forge",{method:"POST",headers:{Authorization:`Bearer ${s.idToken}`,"Content-Type":"application/json"},body:JSON.stringify(input)});const j=await r.json();if(!r.ok)throw Error(j.reason||"Idea Forge unavailable");return j}
export async function submitIdea(input:{title:string;problem?:string;audience?:string;details?:string}){return forgeAction({action:"submit",idea:{title:input.title,problem:input.problem||"",audience:input.audience||"",details:input.details||""}})}
export async function supportIdea(ideaId:string){return (await forgeAction({action:"vote",id:ideaId})).created===true}
export async function publicIdeas():Promise<IdeaRecord[]>{const r=await forgeAction({action:"list"});return (r.ideas as IdeaRecord[]).sort((a,b)=>(b.ownerScore??-1)-(a.ownerScore??-1)||b.votes-a.votes)}
