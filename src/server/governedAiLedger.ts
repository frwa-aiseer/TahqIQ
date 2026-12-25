import {currentDiscussionDisposition,inspectDiscussionUseBinding} from "./governedSynthesisRoutes";
import {currentSpecialistModelDisposition} from "./governedSpecialistModelRoutes";
import {currentEditorialCriticDisposition} from "./governedEditorialRoutes";
import {currentGenericAiDisposition} from "./governedGenericAiRoutes";
import {parseAiDisposition,dispositionPath,exactGatewayOutput} from "./governedAiDisposition";
import {currentSearchAiDisposition,currentLocalWriterDisposition,inspectLocalWriterUseBinding} from "./literatureRetrievalRoutes";
import {currentQualitativeAiDisposition} from "./governedQualitativeRoutes";
import {FirestoreAtomicWorkflowStore,digestWorkflowPayload as digest,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {exactEmbeddingTerminal,type AiGatewayAttempt,type AiGatewayEventRecorder} from "./aiGateway";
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
  t.create(events.doc(event.id),{...event,attemptDigest:raw.digest,eventDigest:digest(event),...(artifact?{outputDigest:digest(artifact)}:{})});
  if(artifact)t.create(artifacts.doc(artifact.id),artifact);
 });};
 return {begin,record};
}
type Actor={uid:string;role:string;email:string|null};
export async function readBoundedAiLedger(t:WorkflowTransaction,projectId:string,actor:Actor){
 const p=await t.get("projects/"+projectId);authorize(p,projectId,actor.uid,actor.role);
 if(!obj(p)||p.ownerUid!==actor.uid||actor.role!=="Owner"||!actor.email)throw Error("Authenticated owner required.");
 if(!t.list)return {status:"Not Configured",projectId,actorUid:actor.uid,historyCompleteness:"Unknown/Incomplete",rows:[],embeddingRows:[],embeddingUnboundHistoricalCount:0,embeddingCorruptAttemptCount:0,embeddingTruncated:false,unboundHistoricalCount:0,corruptAttemptCount:0,truncated:false,note:"Bounded server collection read unavailable; no AI-use conclusion."};
 const base="projects/"+projectId,[attempts,events]=await Promise.all([t.list(base+"/aiGatewayAttempts",101),t.list(base+"/aiGatewayEvents",101)]);
 const ev=new Map<string,any>(events.map(d=>[d.id,d.data]));
 const rows:any[]=[];let corrupt=0;
 for(const d of attempts.slice(0,100)){const raw=d.data,a=obj(raw)?raw.attempt:null;
  if(!obj(raw)||!raw.immutable||!obj(a)||a.traceId!==d.id||a.projectId!==projectId||raw.digest!==digest(a)){corrupt++;continue;}
  const e=ev.get("ai-ledger-"+a.traceId);if(e)ev.delete("ai-ledger-"+a.traceId);
  const {attemptDigest,eventDigest,outputDigest,...event}=e||{};
  let valid=!!e&&attemptDigest===raw.digest&&eventDigest===digest(event)&&event.id==="ai-ledger-"+a.traceId&&event.traceId===a.traceId&&event.projectId===projectId&&event.actorUid===a.actorUid&&event.actorRole===a.actorRole&&event.agentId===a.agentId&&event.provider===a.provider&&event.promptVersion===a.promptVersion&&event.responseSchemaId===a.responseSchemaId&&Array.isArray(event.inputArtifactIds)&&Array.isArray(a.inputArtifactIds)&&digest(event.inputArtifactIds)===digest(a.inputArtifactIds);
  if(valid&&event.status==="Succeeded"){
   const artifact=typeof event.outputArtifactId==="string"&&event.outputArtifactId==="ai-output-"+a.traceId?await t.get(base+"/aiOutputArtifacts/"+event.outputArtifactId):null;
   valid=obj(artifact)&&artifact.id===event.outputArtifactId&&artifact.projectId===projectId&&artifact.agentId===a.agentId&&artifact.traceId===a.traceId&&artifact.schemaId===a.responseSchemaId&&artifact.status==="AI Suggested—Needs Researcher Review"&&typeof outputDigest==="string"&&outputDigest===digest(artifact)&&event.disposition==="Proposed";
  }else if(valid)valid=event.status==="Failed"&&event.outputArtifactId===null&&outputDigest===undefined;

  let humanDecision:any=null;const rawDecision=await t.get(dispositionPath(projectId,a.traceId)),drec=parseAiDisposition(rawDecision);
  if(drec&&valid&&event.status==="Succeeded"&&drec.projectId===projectId&&drec.traceId===a.traceId&&drec.actorUid===actor.uid&&drec.actorEmail===actor.email&&drec.artifactId===event.outputArtifactId&&drec.artifactDigest===outputDigest){
   const ctx={projectId,actor:{uid:actor.uid,email:actor.email,role:"Owner" as const}};
   let current=false;try{await exactGatewayOutput(t,projectId,actor.uid,{traceId:drec.traceId,artifactId:drec.artifactId,eventId:drec.eventId,artifactDigest:drec.artifactDigest},a.agentId);current=drec.domain==="search"?await currentSearchAiDisposition(ctx,t,drec):(drec.domain==="qualitative"||drec.domain==="qualitative-theme")?await currentQualitativeAiDisposition(ctx,t,drec):(drec.domain==="editorial-priority"||drec.domain==="editorial-structure"||drec.domain==="methods-structure")?await currentEditorialCriticDisposition(ctx,t,drec):(drec.domain==="specialist-priority"||drec.domain==="specialist-category")?await currentSpecialistModelDisposition(ctx,t,drec):drec.domain==="literature-arrangement"?await currentLocalWriterDisposition(ctx,t,drec):["discussion-framing","conclusion-framing","abstract-framing"].includes(drec.domain)?await currentDiscussionDisposition(ctx,t,drec):await currentGenericAiDisposition(ctx,t,drec);}catch{/* invalid/stale, no approval inference */}
   const use=drec.domain==="literature-arrangement"?await inspectLocalWriterUseBinding(ctx,t,drec):["discussion-framing","conclusion-framing","abstract-framing"].includes(drec.domain)?await inspectDiscussionUseBinding(ctx,t,drec):null;
   humanDecision={decision:drec.decision,current,domain:drec.domain,decidedAt:drec.decidedAt,receiptDigest:digest(drec),scientificApproval:false,...(use||{})};
  }
  rows.push({traceId:a.traceId,timestamp:a.timestamp,agentId:a.agentId,actorUid:a.actorUid,provider:a.provider,model:valid?event.model:a.model,feature:valid?event.feature??a.agentId:a.agentId,section:valid?event.section??"Unspecified":"Unspecified",usageCompleteness:valid?event.usageCompleteness??"Unknown/Incomplete":"Unknown/Incomplete",promptVersion:a.promptVersion,inputArtifactIds:a.inputArtifactIds,requestDigest:a.requestDigest,attemptDigest:raw.digest,status:valid?event.status:"Outcome unknown",disposition:valid?(event.status==="Failed"?"No proposal; gateway failed":event.disposition):"Not established",humanDecision,outputArtifactId:valid?event.outputArtifactId:null,usage:valid?event.usage:null,failureCode:valid?event.failureCode??null:null});
 }
 const [embeddingAttempts,embeddingEvents]=await Promise.all([t.list(base+"/aiEmbeddingAttempts",101),t.list(base+"/aiEmbeddingEvents",101)]),embeddingMap=new Map<string,any>(embeddingEvents.map(d=>[d.id,d.data])),embeddingRows:any[]=[];let corruptEmbeddings=0;
 for(const item of embeddingAttempts.slice(0,100)){const a=item.data as any,at=a?.attempt;if(!a?.immutable||!at||at.traceId!==item.id||at.projectId!==projectId||a.digest!==digest(at)){corruptEmbeddings++;continue;}const e=embeddingMap.get(item.id);if(e)embeddingMap.delete(item.id);const valid=exactEmbeddingTerminal(a,e);embeddingRows.push({traceId:at.traceId,timestamp:at.timestamp,agentId:at.agentId,feature:at.feature,section:at.section,actorUid:at.actorUid,provider:at.provider,model:at.model,modelVersion:at.modelVersion,promptVersion:at.promptVersion,mode:at.mode,inputArtifactIds:at.inputArtifactIds,inputDigest:at.inputDigest,attemptDigest:a.digest,status:valid?e.terminal.status:"Outcome unknown",outputArtifactId:valid?e.terminal.outputArtifactId:null,usage:valid?e.terminal.usage:null,disposition:valid?e.terminal.disposition:"Not established",scientificApproval:false});}
 return {status:"server-ai-ledger",projectId,actorUid:actor.uid,embeddingRows:embeddingRows.sort((a,b)=>b.timestamp.localeCompare(a.timestamp)),embeddingUnboundHistoricalCount:embeddingMap.size,embeddingCorruptAttemptCount:corruptEmbeddings,embeddingTruncated:embeddingAttempts.length>100||embeddingEvents.length>100,historyCompleteness:"Unknown/Incomplete",rows:rows.sort((a,b)=>b.timestamp.localeCompare(a.timestamp)),unboundHistoricalCount:ev.size,corruptAttemptCount:corrupt,truncated:attempts.length>100||events.length>100,note:"Current bounded server-attributed attempt/terminal and exact domain disposition metadata only, not complete historical/manual/external AI-use history. Scientific approval not inferred."};
}
export async function inspectGovernedAiLedger(projectRef:any,projectId:string,actor:Actor){
 if(!projectRef?.firestore?.runTransaction||actor.role!=="Owner")throw Error("Authenticated owner and durable AI ledger required.");
 return new FirestoreAtomicWorkflowStore(projectRef.firestore).transaction(t=>readBoundedAiLedger(t,projectId,actor));
}
export async function boundedAiDisclosure(t:WorkflowTransaction,projectId:string,actor:Actor){
 const d=await readBoundedAiLedger(t,projectId,actor),rows=d.rows;
 return {scope:"Bounded known server attempt records only; whole AI-use history Unknown/Incomplete",status:d.status,attemptCount:rows.length,modelSucceeded:rows.filter(r=>r.status==="Succeeded").length,modelFailed:rows.filter(r=>r.status==="Failed").length,unknownOutcome:rows.filter(r=>r.status==="Outcome unknown").length,currentAccepted:rows.filter(r=>r.humanDecision?.current&&r.humanDecision.decision==="Accepted").length,currentEditedAccepted:rows.filter(r=>r.humanDecision?.current&&r.humanDecision.decision==="Edited & Accepted").length,currentRejected:rows.filter(r=>r.humanDecision?.current&&r.humanDecision.decision==="Rejected").length,historicalDispositions:rows.filter(r=>r.humanDecision&&!r.humanDecision.current).length,unboundHistoricalCount:d.unboundHistoricalCount,corruptAttemptCount:d.corruptAttemptCount,truncated:d.truncated,scientificApproval:false,embeddingDisclosure:{scope:"Known local semantic retrieval calls only; not authorship or evidence approval",attemptCount:d.embeddingRows?.length??0,succeeded:d.embeddingRows?.filter(r=>r.status==="Succeeded").length??0,failed:d.embeddingRows?.filter(r=>r.status==="Failed").length??0,unknownOutcome:d.embeddingRows?.filter(r=>r.status==="Outcome unknown").length??0,unboundHistoricalCount:d.embeddingUnboundHistoricalCount??0,corruptAttemptCount:d.embeddingCorruptAttemptCount??0,truncated:d.embeddingTruncated??false,tokenUsage:"Not reported by embedding adapter"}};
}

/** Recheck specific persisted Public question immediately in the server pre-call transaction. */
export function assertPublicModelConsent(project:Record<string,any>,attempt:AiGatewayAttempt,body:any){
 if(attempt.agentId!=="search-planning")return;
 if(!body||body.confirmedPublicModelProcessing!==true||project.dataSensitivity!=="Public"||attempt.sensitivity!=="Public"||attempt.includesRawUploads||!attempt.inputArtifactIds.includes("research-question:"+body.researchQuestionId))throw Error("Exact public model-processing consent required.");
 const q=(project.researchQuestions||[]).filter((q:any)=>q.id===body.researchQuestionId);
 if(q.length!==1||q[0].isApproved!==true||q[0].dataSensitivity!=="Public"||q[0].question?.trim()!==body.expectedQuestionText||q[0].approvalDate!==body.expectedApprovalDate)throw Error("Approved Public research question changed before model execution.");
}
