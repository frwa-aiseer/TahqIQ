import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import type {AiGatewayResult} from "./aiGateway";
const obj=(x:unknown):x is Record<string,any>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const fail=(m:string):never=>{throw new WorkflowOrchestrationError(m,"PREREQUISITES_BLOCKED");};
export type AiReceiptBinding={traceId:string;artifactId:string;eventId:string;artifactDigest:string};
export type AiHumanDisposition="Accepted"|"Edited & Accepted"|"Rejected";
export type AiDispositionRecord={projectId:string;actorUid:string;actorEmail:string;traceId:string;artifactId:string;artifactDigest:string;eventId:string;domain:"search"|"qualitative"|"qualitative-theme"|"generic-intake"|"generic-methodology"|"editorial-priority"|"editorial-structure"|"methods-structure"|"literature-arrangement"|"discussion-framing"|"conclusion-framing"|"abstract-framing"|"specialist-priority"|"specialist-category";domainId:string;proposalDigest:string;humanDecisionDigest:string;decision:AiHumanDisposition;decidedAt:string;scientificApproval:false};
export const dispositionPath=(p:string,trace:string)=>"projects/"+p+"/aiGatewayDispositions/"+trace;
export function gatewayBinding(g:AiGatewayResult<unknown>):AiReceiptBinding|undefined{
 return g.durableAttemptRecorded===true?{traceId:g.traceId,artifactId:g.outputArtifact.id,eventId:g.ledgerEvent.id,artifactDigest:digest(g.outputArtifact)}:undefined;
}
export async function exactGatewayOutput(t:WorkflowTransaction,p:string,uid:string,b:AiReceiptBinding,agentId:string){
 if(!obj(b)||! /^[a-zA-Z0-9-]{1,100}$/.test(b.traceId)||b.artifactId!=="ai-output-"+b.traceId||b.eventId!=="ai-ledger-"+b.traceId||! /^[a-f0-9]{64}$/.test(b.artifactDigest))return fail("Invalid exact model receipt binding.");
 const base="projects/"+p,attempt=await t.get(base+"/aiGatewayAttempts/"+b.traceId),event=await t.get(base+"/aiGatewayEvents/"+b.eventId),artifact=await t.get(base+"/aiOutputArtifacts/"+b.artifactId);
 if(!obj(attempt)||attempt.immutable!==true||!obj(attempt.attempt)||attempt.digest!==digest(attempt.attempt)||!obj(event)||!obj(artifact)||digest(artifact)!==b.artifactDigest)return fail("Exact durable model attempt, event and output required.");
 const {attemptDigest,eventDigest,outputDigest,...e}=event,a=attempt.attempt;
 if(attemptDigest!==attempt.digest||eventDigest!==digest(e)||outputDigest!==b.artifactDigest||a.traceId!==b.traceId||a.projectId!==p||a.actorUid!==uid||a.agentId!==agentId||e.id!==b.eventId||e.traceId!==b.traceId||e.projectId!==p||e.actorUid!==uid||e.agentId!==agentId||e.status!=="Succeeded"||e.disposition!=="Proposed"||e.outputArtifactId!==b.artifactId||artifact.id!==b.artifactId||artifact.traceId!==b.traceId||artifact.projectId!==p||artifact.agentId!==agentId||artifact.status!=="AI Suggested—Needs Researcher Review")return fail("Model receipt mismatch or unreviewable failed output.");
 return artifact.data;
}
export async function prepareAiDisposition(t:WorkflowTransaction,record:AiDispositionRecord,agentId:string,modelDataDigest:string){
 const binding={traceId:record.traceId,artifactId:record.artifactId,eventId:record.eventId,artifactDigest:record.artifactDigest};
 const data=await exactGatewayOutput(t,record.projectId,record.actorUid,binding,agentId);
 if(digest(data)!==modelDataDigest)return fail("Model candidate content does not match exact reviewed domain proposal.");
 const path=dispositionPath(record.projectId,record.traceId);
 if(await t.get(path)!==null)return fail("Immutable model disposition already recorded; use new proposal.");
 return {path,value:{record,receiptDigest:digest(record),immutable:true}};
}
export function parseAiDisposition(raw:unknown):AiDispositionRecord|null{
 if(!obj(raw)||raw.immutable!==true||!obj(raw.record)||raw.receiptDigest!==digest(raw.record)||!["search","qualitative","qualitative-theme","generic-intake","generic-methodology","editorial-priority","editorial-structure","methods-structure","literature-arrangement","discussion-framing","conclusion-framing","abstract-framing","specialist-priority","specialist-category"].includes(raw.record.domain)||!["Accepted","Edited & Accepted","Rejected"].includes(raw.record.decision)||raw.record.scientificApproval!==false)return null;
 return raw.record as AiDispositionRecord;
}
