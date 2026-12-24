import {digestWorkflowPayload as digest} from "./durableWorkflowOrchestrator";
import type {AiGatewayAttempt,AiGatewayEventRecorder} from "./aiGateway";
const obj=(v:unknown):v is Record<string,any>=>!!v&&typeof v==="object"&&!Array.isArray(v);
function authorize(p:any,projectId:string,uid:string,role:string){if(!obj(p)||p.id!==projectId||p.members?.[uid]!==role||p.isDemoProject===true)throw Error("Current authenticated project scope required.");}
export function createGovernedAiLedger(projectRef:any,guard?:(project:Record<string,any>,attempt:AiGatewayAttempt)=>void){
 if(!projectRef?.firestore?.runTransaction)throw Error("Durable AI ledger Not Configured.");
 const attempts=projectRef.collection("aiGatewayAttempts"),events=projectRef.collection("aiGatewayEvents"),artifacts=projectRef.collection("aiOutputArtifacts");
 const begin=async(attempt:AiGatewayAttempt)=>{await projectRef.firestore.runTransaction(async(t:any)=>{
  const p=await t.get(projectRef);authorize(p.data(),attempt.projectId,attempt.actorUid,attempt.actorRole);if(guard)guard(p.data(),attempt);
  const ref=attempts.doc(attempt.traceId),existing=await t.get(ref);if(existing.exists)throw Error("AI attempt trace replay.");
  t.create(ref,{attempt,digest:digest(attempt),immutable:true});
 });};
 const record:AiGatewayEventRecorder=async(event,artifact)=>{await projectRef.firestore.runTransaction(async(t:any)=>{
  const p=await t.get(projectRef);authorize(p.data(),event.projectId,event.actorUid,event.actorRole);
  const ref=attempts.doc(event.traceId),snap=await t.get(ref),raw=snap.data(),a=raw?.attempt;
  if(!raw?.immutable||!obj(a)||raw.digest!==digest(a)||a.projectId!==event.projectId||a.actorUid!==event.actorUid||a.actorRole!==event.actorRole||a.agentId!==event.agentId||a.provider!==event.provider||a.promptVersion!==event.promptVersion||a.responseSchemaId!==event.responseSchemaId||a.traceId!==event.traceId)throw Error("Exact pre-call attempt required.");
  if(event.status==="Succeeded"&&(!artifact||artifact.id!==event.outputArtifactId||artifact.projectId!==event.projectId||artifact.traceId!==event.traceId||artifact.agentId!==event.agentId||artifact.schemaId!==event.responseSchemaId||artifact.status!=="AI Suggested—Needs Researcher Review"))throw Error("Exact pending output required.");
  if(event.status==="Failed"&&(artifact||event.outputArtifactId!==null))throw Error("Failed event cannot have output.");
  t.create(events.doc(event.id),{...event,attemptDigest:raw.digest,eventDigest:digest(event)});
  if(artifact)t.create(artifacts.doc(artifact.id),artifact);
 });};
 return {begin,record};
}
export async function inspectGovernedAiLedger(projectRef:any,projectId:string,actor:{uid:string;role:string}){
 if(!projectRef?.firestore?.runTransaction||actor.role!=="Owner")throw Error("Authenticated owner and durable AI ledger required.");
 return projectRef.firestore.runTransaction(async(t:any)=>{
  const p=await t.get(projectRef);authorize(p.data(),projectId,actor.uid,actor.role);
  if(p.data().ownerUid!==actor.uid)throw Error("Authenticated owner required.");
  const [attempts,events]=await Promise.all([t.get(projectRef.collection("aiGatewayAttempts").limit(101)),t.get(projectRef.collection("aiGatewayEvents").limit(101))]);
  const ev=new Map<string,any>(events.docs.map((d:any)=>[d.id,d.data()]));
  const rows:any[]=[];let corrupt=0;
  for(const d of attempts.docs.slice(0,100)){const raw=d.data(),a=raw?.attempt;
   if(!raw?.immutable||!obj(a)||a.traceId!==d.id||a.projectId!==projectId||raw.digest!==digest(a)){corrupt++;continue;}
   const e=ev.get("ai-ledger-"+a.traceId);if(e)ev.delete("ai-ledger-"+a.traceId);
   const {attemptDigest,eventDigest,...event}=e||{};
   const valid=!!e&&attemptDigest===raw.digest&&eventDigest===digest(event)&&event.traceId===a.traceId&&event.projectId===projectId&&event.actorUid===a.actorUid&&event.agentId===a.agentId;
   rows.push({traceId:a.traceId,timestamp:a.timestamp,agentId:a.agentId,actorUid:a.actorUid,provider:a.provider,model:valid?event.model:a.model,promptVersion:a.promptVersion,inputArtifactIds:a.inputArtifactIds,requestDigest:a.requestDigest,attemptDigest:raw.digest,status:valid?event.status:"Outcome unknown",disposition:valid?(event.status==="Failed"?"No proposal; gateway failed":event.disposition):"Not established",outputArtifactId:valid?event.outputArtifactId:null,usage:valid?event.usage:null,failureCode:valid?event.failureCode??null:null});
  }
  return {status:"server-ai-ledger",projectId,actorUid:actor.uid,historyCompleteness:"Unknown/Incomplete",rows:rows.sort((a,b)=>b.timestamp.localeCompare(a.timestamp)),unboundHistoricalCount:ev.size,corruptAttemptCount:corrupt,truncated:attempts.size>100||events.size>100,note:"Server-attributed attempt and terminal metadata only; historical/manual/external AI use and missing records are not proof of no AI use. Proposal is not approval."};
 });
}

/** Recheck specific persisted Public question immediately in the server pre-call transaction. */
export function assertPublicModelConsent(project:Record<string,any>,attempt:AiGatewayAttempt,body:any){
 if(attempt.agentId!=="search-planning")return;
 if(!body||body.confirmedPublicModelProcessing!==true||project.dataSensitivity!=="Public"||attempt.sensitivity!=="Public"||attempt.includesRawUploads||!attempt.inputArtifactIds.includes("research-question:"+body.researchQuestionId))throw Error("Exact public model-processing consent required.");
 const q=(project.researchQuestions||[]).filter((q:any)=>q.id===body.researchQuestionId);
 if(q.length!==1||q[0].isApproved!==true||q[0].dataSensitivity!=="Public"||q[0].question?.trim()!==body.expectedQuestionText||q[0].approvalDate!==body.expectedApprovalDate)throw Error("Approved Public research question changed before model execution.");
}
