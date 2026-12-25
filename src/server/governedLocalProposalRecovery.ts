import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext} from "./durableWorkflowOrchestrator";
import {publicationRoot} from "./publicationDraftHeads";
import {validateTrustedTransitionIntegrity} from "./trustedTransitions";
import type {ProjectState} from "../types";
export type LocalProposalDomain="writer"|"discussion-writer"|"conclusion-writer"|"abstract-writer"|"editorial"|"editorial-structure"|"methods-structure"|"specialist"|"intake"|"methodology"|`specialist-${"methods"|"statistics"|"domain"|"citations"|"journal"|"language"}`;
type Ctx={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
const obj=(v:unknown):v is Record<string,any>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const fail=(m:string,code:"INVALID_OPERATION_REQUEST"|"UNAUTHORIZED_SCOPE"|"PREREQUISITES_BLOCKED"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(m,code);};
const domains=["writer","discussion-writer","conclusion-writer","abstract-writer","editorial","editorial-structure","methods-structure","specialist","intake","methodology","specialist-methods","specialist-statistics","specialist-domain","specialist-citations","specialist-journal","specialist-language"] as const;
export function localProposalIdentity(c:Ctx,domain:LocalProposalDomain,key:string){
 const generic=domain==="intake"||domain==="methodology";
 const category=domain.startsWith("specialist-"),downstream=domain==="discussion-writer"||domain==="conclusion-writer"||domain==="abstract-writer",baseDomain=domain==="methods-structure"?"editorial-structure":downstream?"writer":category?"specialist":domain as "writer"|"editorial"|"editorial-structure"|"methods-structure"|"specialist";
 const id=generic?"generic-"+digest({projectId:c.projectId,actor:c.actor.uid,kind:domain,key}).slice(0,48):({writer:"writer-",editorial:"critic-","editorial-structure":"critic-",specialist:"specialistmodel-"} as const)[baseDomain]+digest({projectId:c.projectId,actorUid:c.actor.uid,key,...(domain==="editorial-structure"||domain==="methods-structure"||downstream||category?{domain}: {})}).slice(0,48);
 const base=generic?"projects/"+c.projectId+"/aiGenericProposals/"+id:publicationRoot(c.projectId)+"/"+(domain==="discussion-writer"?"localDiscussionProposals":domain==="conclusion-writer"?"localConclusionProposals":domain==="abstract-writer"?"localAbstractProposals":({writer:"localWriterProposals",editorial:"editorialCritics","editorial-structure":"editorialCritics",specialist:"specialistModelProposals"} as const)[baseDomain])+"/"+id;
 return {id,base,generic};
}
/** Status-only recovery: no provider invocation, output material or new scientific approval.
 * Unclaimed is an observation, not permission to retry. Atomic abandonment creates
 * the same pre-call claim path and excludes a delayed generation request.
 */
export async function recoverLocalProposal(c:Ctx,b:unknown){
 if(!obj(b)||Object.keys(b).sort().join("|")!=="action|domain|requestKey"||!domains.includes(b.domain)||typeof b.requestKey!=="string"||! /^[a-zA-Z0-9_-]{8,100}$/.test(b.requestKey)||!["inspect","abandon-unclaimed"].includes(b.action))return fail("Exact bounded recovery domain, request key and action required.","INVALID_OPERATION_REQUEST");
 const domain=b.domain as LocalProposalDomain,key=b.requestKey,{id,base,generic}=localProposalIdentity(c,domain,key),claimPath=base+"/decisions/claim";
 const store=c.store??fail("Durable local proposal recovery not configured.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
 return store.transaction(async t=>{
  const p=await t.get("projects/"+c.projectId);
  if(!obj(p)||p.id!==c.projectId||p.ownerUid!==c.actor.uid||p.members?.[c.actor.uid]!=="Owner"||c.actor.role!=="Owner"||!c.actor.email||p.isDemoProject)return fail("Exact authenticated current project owner required.","UNAUTHORIZED_SCOPE");
  if(!validateTrustedTransitionIntegrity(p as ProjectState).valid)return fail("Project integrity invalid.");
  const claim=await t.get(claimPath),terminal=await t.get(base);
  const common={status:"ok",domain,id,projectId:c.projectId,scientificApproval:false,providerCalls:0};
  if(claim===null&&terminal===null){
   if(b.action==="inspect")return {...common,state:"Not claimed",proposalDigest:null,claimDigest:null,message:"No durable claim observed at check time. A delayed request may still arrive; do not retry automatically."};
   const canceled={id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email,domain,requestKeyDigest:digest(key),state:"Canceled before dispatch",createdAt:new Date().toISOString()};
   const tombstone={...canceled,immutable:true,claimDigest:digest(canceled)};t.create(claimPath,tombstone);
   return {...common,state:canceled.state,proposalDigest:null,claimDigest:tombstone.claimDigest,message:"Unclaimed request atomically canceled; this key cannot invoke the model."};
  }
  if(!obj(claim)||claim.id!==id||claim.actorUid!==c.actor.uid||(claim.projectId!==undefined&&claim.projectId!==c.projectId))return fail("Exact durable claim missing or invalid.");
  if(claim.state==="Canceled before dispatch"){
   const {immutable,claimDigest,...record}=claim;
   if(terminal!==null||immutable!==true||claimDigest!==digest(record)||record.domain!==domain||record.requestKeyDigest!==digest(key)||record.actorEmail!==c.actor.email)return fail("Canceled request integrity invalid.");
   return {...common,state:claim.state,proposalDigest:null,claimDigest,message:"This request was canceled before dispatch and cannot run."};
  }
  if(typeof claim.claimedAt!=="string"||generic&&(claim.kind!==domain||!obj(claim.snapshot))||!generic&&(typeof claim.snapshotDigest!=="string"||! /^[a-f0-9]{64}$/.test(claim.snapshotDigest)))return fail("Exact claim provenance invalid.");
  if(b.action==="abandon-unclaimed")return fail("Already claimed; model outcome may still arrive. No cancellation or new dispatch authorized.","OPERATION_IDENTITY_CONFLICT");
  if(terminal===null)return {...common,state:"Claimed — outcome unknown",proposalDigest:null,claimDigest:digest(claim),message:"Claim exists without terminal receipt. The request may be running or settlement may be unknown. Inspect again; no automatic provider retry."};
  if(!obj(terminal)||terminal.immutable!==true||!obj(terminal.record)||terminal.proposalDigest!==digest(terminal.record)||terminal.record.id!==id||terminal.record.projectId!==c.projectId||terminal.record.actorUid!==c.actor.uid||terminal.record.actorEmail!==c.actor.email||terminal.record.scientificApproval!==false||!["Proposed","Failed"].includes(terminal.record.state)||!obj(terminal.record.snapshot)||generic&&(terminal.record.kind!==domain||digest(terminal.record.snapshot)!==digest(claim.snapshot))||!generic&&digest(terminal.record.snapshot)!==claim.snapshotDigest)return fail("Exact terminal proposal receipt or claim binding invalid.");
  return {...common,state:terminal.record.state,proposalDigest:terminal.proposalDigest,claimDigest:digest(claim),message:"Exact terminal receipt found; use the domain inspection to recheck current dependencies. No automatic provider retry."};
 });
}
