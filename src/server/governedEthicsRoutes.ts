import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {publicationRoot} from "./publicationDraftHeads";
import {resolveCurrentSpecialistPackage} from "./governedPublicationRoutes";
import {assertTrustedBootstrap,validateTrustedTransitionIntegrity} from "./trustedTransitions";
import {ETHICS_SCOPES,ETHICS_APPLICABILITY,ETHICS_CONSENT,ETHICS_WAIVER} from "../lib/ethicsScope";
import type {ProjectState} from "../types";
type Ctx={projectId:string;actor:WorkflowActorContext&{email:string|null;emailVerified?:boolean};store?:AtomicWorkflowStore};
type Obj=Record<string,any>;
const obj=(v:unknown):v is Obj=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Obj=>obj(v)&&Object.keys(v).sort().join("|")===[...keys].sort().join("|");
const sha=/^[a-f0-9]{64}$/,pkg=/^reviewpackage-[a-f0-9]{48}$/;
const reason=(v:unknown)=>typeof v==="string"&&v.trim().length>=12&&v.length<=2000;
const reported=(v:unknown,n=300)=>v===null||typeof v==="string"&&v.trim().length>0&&v.length<=n&&!/^(?:n\/?a|none|unknown|missing|not applicable|tbd|pending)$/i.test(v.trim());
const date=(v:unknown)=>v===null||typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v&&v<=new Date().toISOString().slice(0,10);
const fail=(m:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(m,code);};
const root=(c:Ctx)=>publicationRoot(c.projectId)+"/ethicsScopeRegister/current";
const version=(c:Ctx,d:string)=>root(c)+"/versions/"+d;
const store=(c:Ctx)=>c.store??fail("Durable ethics scope store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");

async function project(c:Ctx,t:WorkflowTransaction){
 const v=await t.get("projects/"+c.projectId);if(!obj(v)||v.id!==c.projectId||c.actor.role!=="Owner"||v.ownerUid!==c.actor.uid||!obj(v.members)||v.members[c.actor.uid]!=="Owner"||!c.actor.email)return fail("Exact authenticated owner required.","UNAUTHORIZED_SCOPE");
 const p=v as unknown as ProjectState;
 if(p.dataSensitivity!=="Public"||p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Current Public draft with valid integrity required.");
 try{assertTrustedBootstrap(p);}catch{return fail("Trusted project history required.");}return p;
}
function personal(c:Ctx){if(c.actor.emailVerified!==true)return fail("Verified authenticated owner account required.","UNAUTHORIZED_SCOPE");}
async function read(c:Ctx,t:WorkflowTransaction){
 const h=await t.get(root(c));if(h===null)return null;
 if(!obj(h)||h.projectId!==c.projectId||typeof h.receiptDigest!=="string"||!sha.test(h.receiptDigest))return fail("Ethics scope current head invalid.");
 const r=await t.get(version(c,h.receiptDigest));
 if(!obj(r)||r.immutable!==true||!obj(r.receipt)||r.receiptDigest!==h.receiptDigest||digest(r.receipt)!==r.receiptDigest||r.receipt.projectId!==c.projectId||r.receipt.officialEthicsVerified!==false||r.receipt.publicationReady!==false)return fail("Immutable ethics scope receipt invalid.");
 return r;
}
async function withdrawal(c:Ctx,t:WorkflowTransaction,r:Obj){
 const w=await t.get(version(c,r.receiptDigest)+"/withdrawal/current");
 if(w===null)return null;if(!obj(w)||!obj(w.withdrawal)||w.immutable!==true||w.withdrawalDigest!==digest(w.withdrawal)||w.withdrawal.receiptDigest!==r.receiptDigest||w.withdrawal.projectId!==c.projectId||w.withdrawal.actorUid!==r.receipt.actorUid)return fail("Ethics scope withdrawal invalid.");return w;
}
type PackageIdentity={id:string;packageDigest:string;reviewDigest:string;manifestSha256:string;manuscriptSha256:string;manifest:any};
function currentMatches(c:Ctx,p:ProjectState,r:Obj,k:PackageIdentity){
 const q=r.receipt;
 return q.actorUid===c.actor.uid&&q.actorEmail===c.actor.email&&q.packageId===k.id&&q.packageDigest===k.packageDigest&&q.reviewDigest===k.reviewDigest&&q.manifestSha256===k.manifestSha256&&q.manuscriptSha256===k.manuscriptSha256&&q.studyType===p.projectType&&q.legacyEthicsDigest===digest(p.ethicsInfo??null);
}
function scopeEligible(p:ProjectState,k:PackageIdentity){
 // Secondary report-level review only. No inferred exemption for empirical
 // human/animal, identifiable individual data or a mere unverified label.
 return p.projectType==="Systematic review"&&p.ethicsInfo?.approvalRequired!==true&&!!k.manifest.systematicReview&&
 k.manifest.selectedSections.filter((s:any)=>s.kind==="Methods"||s.kind==="Results").length===2&&
 k.manifest.selectedSections.filter((s:any)=>s.kind==="Methods"||s.kind==="Results").every((s:any)=>s.draftId.startsWith("sysdraft-"))&&
 !(p.datasets||[]).length&&!(p.analysisOutputs||[]).length&&!p.qualitativeAnalysis;
}
export async function saveEthicsScope(c:Ctx,b:unknown){
 personal(c);
 if(!exact(b,["packageId","packageDigest","priorDigest","applicability","scope","rationale","committeeName","institution","approvalId","approvalDate","consentStatus","waiverStatus","waiverReference","registrationId","protocolId","privacyRationale","confirmedExactPackage","confirmedReportedOnly","confirmedNoPrimaryOrIdentifiableData"])||!pkg.test(b.packageId)||!sha.test(b.packageDigest)||!(b.priorDigest===null||sha.test(b.priorDigest))||!(ETHICS_APPLICABILITY as readonly string[]).includes(b.applicability)||!(ETHICS_SCOPES as readonly string[]).includes(b.scope)||!reason(b.rationale)||!reason(b.privacyRationale)||!["committeeName","institution","approvalId","waiverReference","registrationId","protocolId"].every(k=>reported(b[k]))||!date(b.approvalDate)||!(ETHICS_CONSENT as readonly string[]).includes(b.consentStatus)||!(ETHICS_WAIVER as readonly string[]).includes(b.waiverStatus)||b.confirmedExactPackage!==true||b.confirmedReportedOnly!==true||typeof b.confirmedNoPrimaryOrIdentifiableData!=="boolean")return fail("Exact reviewed package, explicit scope, rationale, bounded reported metadata and privacy confirmation required. Use null for missing values; invalid dates and placeholders rejected.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{
  const p=await project(c,t),k=await resolveCurrentSpecialistPackage(c,t,b.packageId,b.packageDigest),prior=await read(c,t);
  if((prior?.receiptDigest??null)!==b.priorDigest)return fail("Ethics scope head changed; inspect and revise current version.","OPERATION_IDENTITY_CONFLICT");
  if(b.applicability==="Not applicable"){
   if(!scopeEligible(p,k)||b.scope!=="Public secondary literature only"||!b.confirmedNoPrimaryOrIdentifiableData||b.consentStatus!=="Not applicable"||b.waiverStatus!=="Not applicable"||[b.committeeName,b.institution,b.approvalId,b.approvalDate,b.waiverReference].some(v=>v!==null))return fail("Not applicable requires the exact current secondary systematic report scope, no contradictory required ethics or empirical input, explicit no-primary/identifiable-data confirmation and consistent consent/waiver status.");
  }else if(b.confirmedNoPrimaryOrIdentifiableData)return fail("No-primary-data confirmation belongs only to the bounded Not applicable assessment.","INVALID_OPERATION_REQUEST");
  const receipt={schemaVersion:1,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email,identityBasis:"Verified Firebase account; owner-reported ethics scope only",studyType:p.projectType,legacyEthicsDigest:digest(p.ethicsInfo??null),packageId:k.id,packageDigest:k.packageDigest,reviewDigest:k.reviewDigest,manifestSha256:k.manifestSha256,manuscriptSha256:k.manuscriptSha256,priorDigest:b.priorDigest,applicability:b.applicability,scope:b.scope,rationale:b.rationale,committeeName:b.committeeName,institution:b.institution,approvalId:b.approvalId,approvalDate:b.approvalDate,consentStatus:b.consentStatus,waiverStatus:b.waiverStatus,waiverReference:b.waiverReference,registrationId:b.registrationId,protocolId:b.protocolId,privacyRationale:b.privacyRationale,confirmedNoPrimaryOrIdentifiableData:b.confirmedNoPrimaryOrIdentifiableData,createdAt:new Date().toISOString(),officialEthicsVerified:false,publicationReady:false};
  const receiptDigest=digest(receipt);t.create(version(c,receiptDigest),{receipt,receiptDigest,immutable:true});t.set(root(c),{projectId:c.projectId,receiptDigest});return {status:"saved",receipt,receiptDigest,publicationReady:false};
 });
}
export async function inspectEthicsScope(c:Ctx,b:unknown){
 personal(c);if(!exact(b,[]))return fail("Empty scope inspection required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),r=await read(c,t);if(!r)return {status:"none",publicationReady:false};const w=await withdrawal(c,t,r);if(w)return {status:"withdrawn",receiptDigest:r.receiptDigest,withdrawal:w,publicationReady:false};let k;try{k=await resolveCurrentSpecialistPackage(c,t,r.receipt.packageId,r.receipt.packageDigest);}catch{return {status:"stale",receiptDigest:r.receiptDigest,publicationReady:false};}
 if(!currentMatches(c,p,r,k))return {status:"stale",receiptDigest:r.receiptDigest,publicationReady:false};return {status:"ok",...r,publicationReady:false};});
}
export async function withdrawEthicsScope(c:Ctx,b:unknown){
 personal(c);if(!exact(b,["receiptDigest","rationale","confirmedWithdrawal"])||!sha.test(b.receiptDigest)||!reason(b.rationale)||b.confirmedWithdrawal!==true)return fail("Exact current receipt and explicit withdrawal rationale required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{await project(c,t);const r=await read(c,t);if(!r||r.receiptDigest!==b.receiptDigest||r.receipt.actorUid!==c.actor.uid||r.receipt.actorEmail!==c.actor.email||await withdrawal(c,t,r))return fail("Current personal nonwithdrawn scope required.");
 const w={projectId:c.projectId,actorUid:c.actor.uid,receiptDigest:r.receiptDigest,rationale:b.rationale,withdrawnAt:new Date().toISOString()};const record={withdrawal:w,withdrawalDigest:digest(w),immutable:true};t.create(version(c,r.receiptDigest)+"/withdrawal/current",record);return {status:"withdrawn",...record,publicationReady:false};});
}
/** Safe internal check receives the already resolved exact current package, never caller-provided metadata. */
export async function resolveEthicsScope(c:Ctx,t:WorkflowTransaction,p:ProjectState,k:PackageIdentity){
 const r=await read(c,t);if(!r)return {state:"Missing",receiptDigest:null};
 if(await withdrawal(c,t,r))return {state:"Withdrawn",receiptDigest:r.receiptDigest};
 if(!currentMatches(c,p,r,k))return {state:"Stale",receiptDigest:r.receiptDigest};
 if(r.receipt.applicability==="Not applicable"&&scopeEligible(p,k)&&r.receipt.scope==="Public secondary literature only"&&r.receipt.confirmedNoPrimaryOrIdentifiableData===true&&r.receipt.consentStatus==="Not applicable"&&r.receipt.waiverStatus==="Not applicable")return {state:"Not applicable",receiptDigest:r.receiptDigest};
 return {state:r.receipt.applicability==="Required"||p.ethicsInfo?.approvalRequired===true?"Required":"Unknown",receiptDigest:r.receiptDigest};
}
