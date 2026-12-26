import {createHash} from "node:crypto";
import {resolveSystematicRetrievalSnapshot,resolveSystematicSearchAudit,resolveSystematicDocument} from "./literatureRetrievalRoutes";
import {digestWorkflowPayload as digest,isValidWorkflowOperationId,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {validateTrustedTransitionIntegrity} from "./trustedTransitions";
import type {ProjectState} from "../types";

type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Obj=Record<string,unknown>;
const fail=(message:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code)};
const obj=(v:unknown):v is Obj=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,k:string[]):v is Obj=>obj(v)&&Object.keys(v).sort().join("|")===[...k].sort().join("|");
const bounded=(v:unknown,n=500):v is string=>typeof v==="string"&&v.trim().length>=5&&v.length<=n&&!v.includes("\0");
const id=(v:unknown)=>typeof v==="string"&&/^sysreview-[a-f0-9]{48}$/.test(v)?v:fail("Exact systematic review ID required.","INVALID_OPERATION_REQUEST");
const store=(c:Context)=>c.store??fail("Durable store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
const base=(c:Context)=>"workflowOrchestrationProjects/"+digest(c.projectId)+"/systematicReviews/";
const path=(c:Context,i:string)=>base(c)+i;
const head=(c:Context)=>base(c)+"current";
const version="systematic-title-screening-v1";
type Snapshot=Awaited<ReturnType<typeof resolveSystematicRetrievalSnapshot>>;
type RecordRef=Snapshot["records"][number]&{proposalOperationId:string};
type Candidate={id:string;records:RecordRef[]};
type Criterion={id:string;kind:"Include"|"Exclude";description:string};
type Receipt={id:string;projectId:string;ownerUid:string;ownerEmail:string;reviewerUid:string;parentId:string|null;questionId:string;questionDigest:string;snapshotDigest:string;snapshots:Snapshot[];criteria:Criterion[];candidates:Candidate[];createdAt:string;version:string};
type Decision={candidateId:string;decision:"Advance"|"Exclude"|"Uncertain";criterionId:string|null;reason:string};
async function project(c:Context,t:WorkflowTransaction,ownerOnly=false,publicOnly=true){
 const p=await t.get("projects/"+c.projectId);
 if(!obj(p)||p.id!==c.projectId||!obj(p.members)||!c.actor.email||p.members[c.actor.uid]!==c.actor.role||(c.actor.role==="Owner"?p.ownerUid!==c.actor.uid:c.actor.role!=="Reviewer")||(ownerOnly&&c.actor.role!=="Owner"))return fail("Current authenticated project owner or assigned reviewer required.","UNAUTHORIZED_SCOPE");
 if(p.isDemoProject===true||p.submissionState==="Submission Ready"||p.projectType!=="Systematic review"||!validateTrustedTransitionIntegrity(p as unknown as ProjectState).valid||(publicOnly&&p.dataSensitivity!=="Public"))return fail("Current Public systematic review with valid integrity required.");
 return p;
}
function ownerContext(c:Context,r:{ownerUid:string;ownerEmail:string}):Context{return {...c,actor:{uid:r.ownerUid,email:r.ownerEmail,role:"Owner"}};}
function recordKeys(r:RecordRef){const keys=Object.entries(r.identifiers).filter(([,v])=>!!v).map(([k,v])=>k+":"+v);if(r.providerRecordId)keys.push("provider:"+r.providerId+":"+r.providerRecordId);return keys;}
function candidates(snapshots:Snapshot[]):Candidate[]{
 const records=snapshots.flatMap(s=>s.records.map(r=>({...r,proposalOperationId:s.proposalOperationId})));
 if(records.length>100)return fail("Bounded review cohort maximum 100 returned records; narrow the search.");
 const groups:RecordRef[][]=[];
 for(const record of records){
  const keys=recordKeys(record),matching=groups.filter(g=>g.some(r=>recordKeys(r).some(k=>keys.includes(k))));
  const merged=[record,...matching.flat()];
  for(const key of ["doi","pmid","pmcid","arxiv"] as const)if(new Set(merged.map(r=>r.identifiers[key]).filter(Boolean)).size>1)return fail("Conflicting stable identifiers in a duplicate group; resolve the source ambiguity before screening.");
  for(const match of matching)groups.splice(groups.indexOf(match),1);
  groups.push(merged);
 }
 return groups.map(g=>{const records=g.sort((a,b)=>(a.proposalOperationId+a.sourceId).localeCompare(b.proposalOperationId+b.sourceId));return {id:"candidate-"+digest(records.map(r=>({op:r.proposalOperationId,sourceId:r.sourceId,digest:r.recordDigest}))).slice(0,32),records};}).sort((a,b)=>a.id.localeCompare(b.id));
}
async function snapshots(c:Context,t:WorkflowTransaction,ops:string[]){
 const result:Snapshot[]=[];for(const op of ops)result.push(await resolveSystematicRetrievalSnapshot(c,t,op));
 if(new Set(result.map(r=>r.questionId)).size!==1||new Set(result.map(r=>r.questionDigest)).size!==1)return fail("All retrievals must bind the same exact approved question.");
 return result;
}
function identity(r:Omit<Receipt,"id"|"createdAt">){return "sysreview-"+digest(r).slice(0,48);}
function publicReceipt(r:Receipt){const {ownerEmail,...rest}=r;return rest;}
async function load(c:Context,t:WorkflowTransaction,i:string,ownerOnly=false){
 const p=await project(c,t,ownerOnly),v=await t.get(path(c,i));
 if(!obj(v)||v.id!==i||v.projectId!==c.projectId||v.version!==version||v.ownerUid!==p.ownerUid||!obj(p.members)||p.members[String(v.reviewerUid)]!=="Reviewer"||!Array.isArray(v.snapshots)||!Array.isArray(v.candidates)||!Array.isArray(v.criteria))return fail("Exact current reviewer assignment/receipt required.","UNAUTHORIZED_SCOPE");
 const r=v as unknown as Receipt,{id:_,createdAt:__,...input}=r;
 if(identity(input)!==i||r.snapshotDigest!==digest(r.snapshots)||digest(candidates(r.snapshots))!==digest(r.candidates))return fail("Review cohort integrity invalid.");
 if(c.actor.uid!==r.ownerUid&&c.actor.uid!==r.reviewerUid)return fail("Only the assigned reviewer or owner may access this review.","UNAUTHORIZED_SCOPE");
 const current=await t.get(head(c)),revoked=await t.get(path(c,i)+"/decisions/revocation");
 if(!obj(current)||current.id!==i||revoked)return fail("Review cohort is superseded or revoked.");
 const currentSnapshots=await snapshots(ownerContext(c,r),t,r.snapshots.map(s=>s.proposalOperationId));
 if(digest(currentSnapshots)!==r.snapshotDigest)return fail("Saved retrieval/approval has changed; create a new review cohort.");
 return r;
}
export async function createSystematicReview(c:Context,b:unknown){
 if(!exact(b,["proposalOperationIds","reviewerUid","parentId","criteria","confirmedScope","confirmedPublicReviewer"])||b.confirmedScope!==true||b.confirmedPublicReviewer!==true||typeof b.reviewerUid!=="string"||!(b.parentId===null||typeof b.parentId==="string"&&/^sysreview-[a-f0-9]{48}$/.test(b.parentId))||!Array.isArray(b.proposalOperationIds)||b.proposalOperationIds.length<1||b.proposalOperationIds.length>4||new Set(b.proposalOperationIds).size!==b.proposalOperationIds.length||!b.proposalOperationIds.every(isValidWorkflowOperationId)||!Array.isArray(b.criteria)||b.criteria.length<2||b.criteria.length>12||b.criteria.some(x=>!exact(x,["kind","description"])||!["Include","Exclude"].includes(String(x.kind))||!bounded(x.description)))return fail("Exact retrieval IDs, distinct reviewer, explicit public scope and 2–12 inclusion/exclusion criteria required.","INVALID_OPERATION_REQUEST");
 const criteria:Criterion[]=b.criteria.map((x,i)=>({id:"criterion-"+(i+1),kind:x.kind,description:x.description.trim()}));
 if(!criteria.some(x=>x.kind==="Include")||!criteria.some(x=>x.kind==="Exclude")||new Set(criteria.map(x=>x.description.toLowerCase())).size!==criteria.length)return fail("Distinct explicit include and exclude criteria required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{
  const p=await project(c,t,true),reviewerUid=b.reviewerUid as string;if(reviewerUid===c.actor.uid||!obj(p.members)||p.members[reviewerUid]!=="Reviewer")return fail("Select a distinct current project Reviewer.","UNAUTHORIZED_SCOPE");
  const ss=await snapshots(c,t,[...b.proposalOperationIds as string[]].sort()),cs=candidates(ss);
  if(!cs.length)return fail("No returned candidate metadata. Provider failure/empty results cannot be treated as screened studies.");
  const input:Omit<Receipt,"id"|"createdAt">={projectId:c.projectId,ownerUid:c.actor.uid,ownerEmail:c.actor.email!,reviewerUid,parentId:b.parentId as string|null,questionId:ss[0].questionId,questionDigest:ss[0].questionDigest,snapshotDigest:digest(ss),snapshots:ss,criteria,candidates:cs,version};
  const i=identity(input),prior=await t.get(path(c,i)),h=await t.get(head(c));
  if(prior){await load(c,t,i,true);return {status:"created",receipt:publicReceipt(prior as unknown as Receipt),replayed:true};}
  if((obj(h)?h.id:null)!==b.parentId)return fail("Current cohort changed; inspect current ID before revision.","OPERATION_IDENTITY_CONFLICT");
  if(Buffer.byteLength(JSON.stringify(input),"utf8")>350000)return fail("Review cohort exceeds bounded storage.");
  const r={...input,id:i,createdAt:new Date().toISOString()};t.create(path(c,i),r as unknown as Obj);t.set(head(c),{id:i,projectId:c.projectId,ownerUid:c.actor.uid});return {status:"created",receipt:publicReceipt(r),replayed:false};
 });
}
function normalizeDecisions(r:Receipt,v:unknown,ids=r.candidates.map(c=>c.id),resolution=false):Decision[]{
 if(!Array.isArray(v)||v.length!==ids.length||new Set(v.map(x=>x?.candidateId)).size!==ids.length)return fail("Exactly one decision for each required candidate.","INVALID_OPERATION_REQUEST");
 return v.map(x=>{
  if(!exact(x,["candidateId","decision","criterionId","reason"])||!ids.includes(String(x.candidateId))||!(resolution?["Advance","Exclude"]:["Advance","Exclude","Uncertain"]).includes(String(x.decision))||!bounded(x.reason,1000))return fail("Each exact candidate requires decision and reason.","INVALID_OPERATION_REQUEST");
  const cr=r.criteria.find(y=>y.id===x.criterionId);
  if((x.decision==="Uncertain"&&x.criterionId!==null)||(x.decision!=="Uncertain"&&cr?.kind!==(x.decision==="Advance"?"Include":"Exclude")))return fail("Decision requires matching saved inclusion/exclusion criterion.","INVALID_OPERATION_REQUEST");
  return {candidateId:String(x.candidateId),decision:x.decision as Decision["decision"],criterionId:x.criterionId as string|null,reason:x.reason.trim()};
 }).sort((a,b)=>a.candidateId.localeCompare(b.candidateId));
}
const decisionPath=(c:Context,r:Receipt,uid:string)=>path(c,r.id)+"/decisions/"+digest(uid);
async function readDecision(c:Context,t:WorkflowTransaction,r:Receipt,uid:string){
 const d=await t.get(decisionPath(c,r,uid));if(!d)return null;
 if(!obj(d)||d.reviewId!==r.id||d.actorUid!==uid||d.projectId!==c.projectId||d.snapshotDigest!==r.snapshotDigest||d.decisionDigest!==digest(d.decisions)||digest(normalizeDecisions(r,d.decisions))!==d.decisionDigest)return fail("Screening decision integrity invalid.");
 return d as unknown as {actorUid:string;decisionDigest:string;decisions:Decision[]};
}
export async function submitSystematicTitleScreen(c:Context,b:unknown){
 if(!exact(b,["id","snapshotDigest","decisions","confirmedIndependentReview"])||b.confirmedIndependentReview!==true)return fail("Explicit independent metadata screening required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const r=await load(c,t,id(b.id));if(b.snapshotDigest!==r.snapshotDigest)return fail("Snapshot digest mismatch.");
 const decisions=normalizeDecisions(r,b.decisions),decisionDigest=digest(decisions),old=await readDecision(c,t,r,c.actor.uid);
 if(old){if(old.decisionDigest!==decisionDigest)return fail("Immutable screening already recorded; revise cohort.","OPERATION_IDENTITY_CONFLICT");return {status:"recorded",replayed:true};}
 t.create(decisionPath(c,r,c.actor.uid),{reviewId:r.id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,snapshotDigest:r.snapshotDigest,decisions,decisionDigest,createdAt:new Date().toISOString()});return {status:"recorded",replayed:false};});
}
function compare(r:Receipt,a:Decision[],b:Decision[]){
 const agreements:Decision[]=[],disagreements:string[]=[];
 for(const x of a){const y=b.find(v=>v.candidateId===x.candidateId)!;
 if(x.decision===y.decision&&x.criterionId===y.criterionId&&x.decision!=="Uncertain")agreements.push(x);else disagreements.push(x.candidateId);}
 return {agreements,disagreements};
}
export async function resolveSystematicTitleScreen(c:Context,b:unknown){
 if(!exact(b,["id","ownerDigest","reviewerDigest","resolutions","confirmedResolution"])||b.confirmedResolution!==true)return fail("Explicit owner resolution of independent decisions required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const r=await load(c,t,id(b.id),true),a=await readDecision(c,t,r,r.ownerUid),v=await readDecision(c,t,r,r.reviewerUid);
 if(!a||!v||a.decisionDigest!==b.ownerDigest||v.decisionDigest!==b.reviewerDigest)return fail("Both exact independent decisions required.");
 const {disagreements}=compare(r,a.decisions,v.decisions),resolutions=normalizeDecisions(r,b.resolutions,disagreements,true),resolutionDigest=digest({ownerDigest:a.decisionDigest,reviewerDigest:v.decisionDigest,resolutions}),p=path(c,r.id)+"/decisions/resolution",old=await t.get(p);
 if(old){if(!obj(old)||old.resolutionDigest!==resolutionDigest)return fail("Immutable resolution already recorded.","OPERATION_IDENTITY_CONFLICT");return {status:"resolved",replayed:true};}
 t.create(p,{reviewId:r.id,projectId:c.projectId,actorUid:c.actor.uid,ownerDigest:a.decisionDigest,reviewerDigest:v.decisionDigest,resolutions,resolutionDigest,createdAt:new Date().toISOString()});return {status:"resolved",replayed:false};});
}
export async function inspectSystematicReview(c:Context,b:unknown){
 if(!exact(b,["id"]))return fail("Exact review ID required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const r=await load(c,t,id(b.id)),a=await readDecision(c,t,r,r.ownerUid),v=await readDecision(c,t,r,r.reviewerUid),mine=c.actor.uid===r.ownerUid?a:v;
 const {final,comparison,resolutionDigest}=await titleResult(c,t,r,a,v);
 const fullText=final?await readFullText(c,t,r,final,resolutionDigest!):null;
 const identified=r.snapshots.reduce((n,s)=>n+s.records.length,0),failedProviders=r.snapshots.flatMap(s=>s.providerExecutions.filter(x=>!["Completed","Not Found"].includes(x.status)));
 return {status:"ok",receipt:publicReceipt(r),ownDecision:mine,ownerSubmitted:!!a,reviewerSubmitted:!!v,comparison:a&&v?{...comparison,ownerDecision:a,reviewerDecision:v}:null,resolution:final,titleResolutionDigest:resolutionDigest,fullText,flow:{normalizedRecordsReturned:identified,duplicatesRemoved:identified-r.candidates.length,uniqueCandidates:r.candidates.length,independentlyScreened:a&&v?r.candidates.length:0,finalTitleExcluded:final?final.filter(x=>x.decision==="Exclude").length:null,eligibleForFullTextAssessment:final?final.filter(x=>x.decision==="Advance").length:null,reportsSought:fullText?fullText.receipt.bindings.length:null,reportsNotRetrieved:fullText?fullText.receipt.bindings.filter(x=>!x.document).length:null,reportsRetrieved:fullText?fullText.receipt.bindings.filter(x=>x.document).length:null,fullTextAssessed:fullText?.final?fullText.final.length:null,fullTextExcluded:fullText?.final?fullText.final.filter(x=>x.decision==="Exclude").length:null,includedReports:fullText?.final?fullText.final.filter(x=>x.decision==="Advance").length:null,includedStudies:null,coverageIncomplete:failedProviders.length>0,failedProviders,limitations:"Exact bounded returned records and report-level screening only; unavailable reports are separate from assessed exclusions. No study grouping, evidence synthesis or complete PRISMA claim."},publicationReady:false};});
}

// Derive a downloadable read-only audit from the current verified cohort and exact retrievals.
// No individual screening rationale is exposed until the corresponding resolution is finalized.
export async function exportSystematicSearchAppendix(c:Context,b:unknown){
 if(!exact(b,["id"]))return fail("Exact review ID required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{
  const r=await load(c,t,id(b.id)),a=await readDecision(c,t,r,r.ownerUid),v=await readDecision(c,t,r,r.reviewerUid);
  const tr=await titleResult(c,t,r,a,v),full=tr.final?await readFullText(c,t,r,tr.final,tr.resolutionDigest!):null;
  const audits=[] as Awaited<ReturnType<typeof resolveSystematicSearchAudit>>[];
  for(const s of r.snapshots){const x=await resolveSystematicSearchAudit(ownerContext(c,r),t,s.proposalOperationId);if(x.planDigest!==s.planDigest||x.resultDigest!==s.resultDigest||x.retrievalOperationId!==s.retrievalOperationId||x.retainedForScreening!==s.records.length||digest(x.executions.flatMap(e=>e.retainedSourceIds).sort())!==digest(s.records.map(y=>y.sourceId).sort()))return fail("Executed query and cohort record receipts do not reconcile.");audits.push(x);}
  const rows=r.candidates.map(candidate=>{
   const title=tr.final?.find(x=>x.candidateId===candidate.id),binding=full?.receipt.bindings.find(x=>x.candidateId===candidate.id),decision=full?.final?.find(x=>x.candidateId===candidate.id);
   const criterion=(x:Decision|undefined)=>x?{decision:x.decision,criterionId:x.criterionId,reason:x.reason}:null;
   return {candidateId:candidate.id,returnedRecords:candidate.records.map(x=>({proposalOperationId:x.proposalOperationId,sourceId:x.sourceId,provider:x.provider,title:x.title,identifiers:x.identifiers,recordDigest:x.recordDigest})),duplicateCopiesGrouped:candidate.records.length-1,titleDisposition:criterion(title),retrievalDisposition:binding?(binding.document?"Retrieved":"Not retrieved"):null,notRetrievedReason:binding&&!binding.document?binding.unavailableReason??null:null,fullTextDisposition:criterion(decision)};
  });
  const normalized=audits.reduce((n,x)=>n+x.normalizedBeforeFailureDiscard,0),retained=audits.reduce((n,x)=>n+x.retainedForScreening,0),unique=rows.length,duplicates=rows.reduce((n,x)=>n+x.duplicateCopiesGrouped,0),titleEligible=tr.final?tr.final.filter(x=>x.decision==="Advance").length:null,titleExcluded=tr.final?tr.final.filter(x=>x.decision==="Exclude").length:null,sought=full?full.receipt.bindings.length:null,notRetrieved=full?full.receipt.bindings.filter(x=>!x.document).length:null,retrieved=sought===null||notRetrieved===null?null:sought-notRetrieved,assessed=full?.final?full.final.length:null,excluded=full?.final?full.final.filter(x=>x.decision==="Exclude").length:null,included=full?.final?full.final.filter(x=>x.decision==="Advance").length:null;
  if(retained!==unique+duplicates||normalized<retained||tr.final&&(titleEligible!+titleExcluded!==unique)||full&&sought!==titleEligible||full?.final&&(assessed!==retrieved||excluded!+included! !== assessed))return fail("Search, deduplication and screening flow does not reconcile.");
  const appendix={schema:"systematic-search-screening-appendix-v1",status:"REVIEW ONLY",publicationReady:false,reviewId:r.id,snapshotDigest:r.snapshotDigest,cohortCreatedAt:r.createdAt,questionId:r.questionId,questionDigest:r.questionDigest,titleResolutionDigest:tr.resolutionDigest??null,fullTextStageDigest:full?.receipt.stageDigest??null,fullTextResolutionDigest:full?.resolutionDigest??null,criteria:r.criteria,retrievals:audits,flow:{normalizedBeforeFailureDiscard:normalized,discardedAlongsideProviderFailure:normalized-retained,normalizedRecordsRetained:retained,duplicateCopiesGrouped:duplicates,uniqueCandidates:unique,titleScreeningFinalized:!!tr.final,titleExcluded,titleEligibleForFullText:titleEligible,reportsSought:sought,reportsNotRetrieved:notRetrieved,reportsRetrieved:retrieved,fullTextAssessed:assessed,fullTextExcluded:excluded,includedReports:included,includedStudies:null},candidateAudit:rows,limitations:["Receipt-bound, bounded normalized record counts only; not database-wide hit counts or exhaustive retrieval. Provider failures are not successful empty searches.","Title and full-text dispositions shown only if finalized, not independent reviewer drafts. Unretrieved reports are not assessed or counted as full-text exclusions.","Study grouping, risk of bias, evidence synthesis, published protocol, independent scientific validity and official PRISMA/PRISMA-S compliance not certified. No publication approval."]};
  const content=JSON.stringify(appendix,null,2)+"\n";if(Buffer.byteLength(content,"utf8")>500000)return fail("Bounded audit export limit exceeded.");return {status:"review-copy",reviewId:r.id,snapshotDigest:r.snapshotDigest,publicationReady:false,sourceMutation:false,file:{filename:"systematic-search-screening-appendix-REVIEW-ONLY.json",content,sha256:createHash("sha256").update(content,"utf8").digest("hex")}};
 });
}

export async function currentSystematicReview(c:Context,b:unknown){
 if(!exact(b,[]))return fail("No client parameters accepted.","INVALID_OPERATION_REQUEST");
 const i=await store(c).transaction(async t=>{await project(c,t);const h=await t.get(head(c));return obj(h)?h.id:null;});
 return i?inspectSystematicReview(c,{id:i}):{status:"none"};
}
export async function revokeSystematicReview(c:Context,b:unknown){
 if(!exact(b,["id","reason"])||!bounded(b.reason,1000))return fail("Explicit revocation reason required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{await project(c,t,true,false);const i=id(b.id),r=await t.get(path(c,i));if(!obj(r)||r.projectId!==c.projectId||r.ownerUid!==c.actor.uid||r.id!==i)return fail("Owner review receipt required.","UNAUTHORIZED_SCOPE");
 const p=path(c,i)+"/decisions/revocation";if(await t.get(p))return {status:"revoked",replayed:true};t.create(p,{id:i,actorUid:c.actor.uid,actorEmail:c.actor.email!,reason:b.reason,createdAt:new Date().toISOString()});return {status:"revoked",replayed:false};});
}

async function titleResult(c:Context,t:WorkflowTransaction,r:Receipt,a:Awaited<ReturnType<typeof readDecision>>,v:Awaited<ReturnType<typeof readDecision>>){
 const raw=await t.get(path(c,r.id)+"/decisions/resolution");let final:Decision[]|null=null,comparison:null|ReturnType<typeof compare>=null;
 if(a&&v){comparison=compare(r,a.decisions,v.decisions);if(raw){if(!obj(raw)||raw.reviewId!==r.id||raw.actorUid!==r.ownerUid||raw.ownerDigest!==a.decisionDigest||raw.reviewerDigest!==v.decisionDigest)return fail("Resolution receipt invalid.");const resolutions=normalizeDecisions(r,raw.resolutions,comparison.disagreements,true);if(raw.resolutionDigest!==digest({ownerDigest:a.decisionDigest,reviewerDigest:v.decisionDigest,resolutions}))return fail("Resolution digest invalid.");final=[...comparison.agreements,...resolutions];}}

 return {final,comparison,resolutionDigest:final&&obj(raw)?String(raw.resolutionDigest):null};
}
type Doc=Awaited<ReturnType<typeof resolveSystematicDocument>>;
type Binding={candidateId:string;document:Doc|null;unavailableReason:string|null};
type FullReceipt={stageDigest:string;reviewId:string;projectId:string;ownerUid:string;titleDigest:string;bindings:Binding[];createdAt:string};
const fullPath=(c:Context,r:Receipt,key:string)=>path(c,r.id)+"/fullText/"+key;
const assessed=(r:FullReceipt)=>r.bindings.filter(x=>x.document).map(x=>x.candidateId);
async function bindDocument(c:Context,t:WorkflowTransaction,r:Receipt,candidateId:string,op:string,sourceId:string,documentId:string){
 const candidate=r.candidates.find(x=>x.id===candidateId);
 if(!candidate)return fail("Candidate not in exact title cohort.");
 const doc=await resolveSystematicDocument(ownerContext(c,r),t,op,sourceId,documentId);
 if(!candidate.records.some(x=>x.proposalOperationId===op&&x.sourceId===doc.returnedSourceId&&x.recordDigest===doc.sourceDigest))return fail("Document source is not an exact returned record of this candidate.");
 return doc;
}
async function loadFullReceipt(c:Context,t:WorkflowTransaction,r:Receipt,final:Decision[],titleDigest:string){
 const raw=await t.get(fullPath(c,r,"receipt"));if(!raw)return null;
 if(!obj(raw)||raw.reviewId!==r.id||raw.projectId!==c.projectId||raw.ownerUid!==r.ownerUid||raw.titleDigest!==titleDigest||!Array.isArray(raw.bindings))return fail("Full-text cohort provenance invalid.");
 const f=raw as unknown as FullReceipt,{stageDigest,createdAt,...input}=f;
 if(digest(input)!==stageDigest)return fail("Full-text receipt integrity invalid.");
 const ids=final.filter(x=>x.decision==="Advance").map(x=>x.candidateId);
 if(f.bindings.length!==ids.length||new Set(f.bindings.map(x=>x.candidateId)).size!==ids.length||f.bindings.some(x=>!ids.includes(x.candidateId)))return fail("Full-text cohort no longer matches title eligibility.");
 for(const b of f.bindings){if(b.document){const d=await bindDocument(c,t,r,b.candidateId,b.document.proposalOperationId,b.document.sourceId,b.document.documentId);if(digest(d)!==digest(b.document)||b.unavailableReason!==null)return fail("Full-text document changed.");}else if(!bounded(b.unavailableReason,1000))return fail("Not retrieved reason required.");}
 return f;
}
export async function prepareSystematicFullText(c:Context,b:unknown){
 if(!exact(b,["id","titleDigest","bindings","confirmedLawfulAccess"])||b.confirmedLawfulAccess!==true||!Array.isArray(b.bindings))return fail("Exact title resolution and lawful access confirmation required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const r=await load(c,t,id(b.id),true),title=await titleResult(c,t,r,await readDecision(c,t,r,r.ownerUid),await readDecision(c,t,r,r.reviewerUid));
 if(!title.final||title.resolutionDigest!==b.titleDigest)return fail("Current finalized title screening required.");
 const ids=title.final.filter(x=>x.decision==="Advance").map(x=>x.candidateId);
 const rows=b.bindings as unknown[];
 if(rows.length!==ids.length||new Set(rows.map(x=>obj(x)?x.candidateId:null)).size!==ids.length)return fail("Exactly one retrieval disposition per eligible report.","INVALID_OPERATION_REQUEST");
 const bindings:Binding[]=[];
 for(const x of rows){
 if(!obj(x)||!ids.includes(String(x.candidateId)))return fail("Report not title eligible.");
 if(exact(x,["candidateId","unavailableReason"])&&bounded(x.unavailableReason,1000))bindings.push({candidateId:String(x.candidateId),document:null,unavailableReason:x.unavailableReason.trim()});
 else if(exact(x,["candidateId","proposalOperationId","sourceId","documentId"])&&isValidWorkflowOperationId(x.proposalOperationId)&&typeof x.sourceId==="string"&&typeof x.documentId==="string")bindings.push({candidateId:String(x.candidateId),document:await bindDocument(c,t,r,String(x.candidateId),x.proposalOperationId,x.sourceId,x.documentId),unavailableReason:null});
 else return fail("Exact indexed document or explicit not-retrieved reason is required.","INVALID_OPERATION_REQUEST");
 }
 bindings.sort((a,b)=>a.candidateId.localeCompare(b.candidateId));if(new Set(bindings.filter(x=>x.document).map(x=>x.document!.documentId)).size!==bindings.filter(x=>x.document).length)return fail("A document cannot stand for multiple reports.");
 const input={reviewId:r.id,projectId:c.projectId,ownerUid:r.ownerUid,titleDigest:title.resolutionDigest,bindings},stageDigest=digest(input),old=await loadFullReceipt(c,t,r,title.final,title.resolutionDigest!);
 if(old){if(old.stageDigest!==stageDigest)return fail("Full-text stage is immutable; revise the cohort.","OPERATION_IDENTITY_CONFLICT");return {status:"prepared",replayed:true};}
 t.create(fullPath(c,r,"receipt"),{...input,stageDigest,createdAt:new Date().toISOString()});return {status:"prepared",replayed:false};
 });
}
async function readFullDecision(c:Context,t:WorkflowTransaction,r:Receipt,f:FullReceipt,uid:string){
 const d=await t.get(fullPath(c,r,digest(uid)));if(!d)return null;
 if(!obj(d)||d.projectId!==c.projectId||d.actorUid!==uid||d.stageDigest!==f.stageDigest||d.decisionDigest!==digest(d.decisions)||digest(normalizeDecisions(r,d.decisions,assessed(f)))!==d.decisionDigest)return fail("Full-text decision integrity invalid.");
 return d as unknown as {actorUid:string;decisionDigest:string;decisions:Decision[]};
}
async function readFullText(c:Context,t:WorkflowTransaction,r:Receipt,final:Decision[],titleDigest:string){
 const f=await loadFullReceipt(c,t,r,final,titleDigest);if(!f)return null;
 const a=await readFullDecision(c,t,r,f,r.ownerUid),v=await readFullDecision(c,t,r,f,r.reviewerUid),mine=c.actor.uid===r.ownerUid?a:v,comparison=a&&v?compare(r,a.decisions,v.decisions):null;
 const raw=await t.get(fullPath(c,r,"resolution"));let result:Decision[]|null=null;
 if(raw){if(!obj(raw)||!a||!v||!comparison||raw.stageDigest!==f.stageDigest||raw.actorUid!==r.ownerUid||raw.ownerDigest!==a.decisionDigest||raw.reviewerDigest!==v.decisionDigest)return fail("Full-text resolution invalid.");
 const resolutions=normalizeDecisions(r,raw.resolutions,comparison.disagreements,true);
 if(raw.resolutionDigest!==digest({stageDigest:f.stageDigest,ownerDigest:a.decisionDigest,reviewerDigest:v.decisionDigest,resolutions}))return fail("Full-text resolution digest invalid.");result=[...comparison.agreements,...resolutions];}
 return {receipt:f,ownDecision:mine,ownerSubmitted:!!a,reviewerSubmitted:!!v,comparison:a&&v?{...comparison!,ownerDecision:a,reviewerDecision:v}:null,final:result,resolutionDigest:result&&obj(raw)?String(raw.resolutionDigest):null};
}
async function fullStage(c:Context,t:WorkflowTransaction,r:Receipt){
 const title=await titleResult(c,t,r,await readDecision(c,t,r,r.ownerUid),await readDecision(c,t,r,r.reviewerUid));
 if(!title.final)return fail("Current finalized title screening required.");
 const f=await loadFullReceipt(c,t,r,title.final,title.resolutionDigest!);if(!f)return fail("Prepare exact full-text stage first.");return f;
}
export async function submitSystematicFullText(c:Context,b:unknown){
 if(!exact(b,["id","stageDigest","decisions","confirmedIndependentFullText"])||b.confirmedIndependentFullText!==true)return fail("Explicit independent lawful full-text review required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const r=await load(c,t,id(b.id)),f=await fullStage(c,t,r);if(b.stageDigest!==f.stageDigest)return fail("Full-text stage digest mismatch.");
 const decisions=normalizeDecisions(r,b.decisions,assessed(f)),decisionDigest=digest(decisions),old=await readFullDecision(c,t,r,f,c.actor.uid);
 if(old){if(old.decisionDigest!==decisionDigest)return fail("Immutable full-text review already recorded.","OPERATION_IDENTITY_CONFLICT");return {status:"recorded",replayed:true};}
 t.create(fullPath(c,r,digest(c.actor.uid)),{projectId:c.projectId,stageDigest:f.stageDigest,actorUid:c.actor.uid,actorEmail:c.actor.email!,decisions,decisionDigest,createdAt:new Date().toISOString()});return {status:"recorded",replayed:false};
 });
}
export async function resolveSystematicFullText(c:Context,b:unknown){
 if(!exact(b,["id","stageDigest","ownerDigest","reviewerDigest","resolutions","confirmedResolution"])||b.confirmedResolution!==true)return fail("Explicit full-text conflict resolution required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const r=await load(c,t,id(b.id),true),f=await fullStage(c,t,r),a=await readFullDecision(c,t,r,f,r.ownerUid),v=await readFullDecision(c,t,r,f,r.reviewerUid);
 if(!a||!v||f.stageDigest!==b.stageDigest||a.decisionDigest!==b.ownerDigest||v.decisionDigest!==b.reviewerDigest)return fail("Both exact independent full-text decisions required.");
 const resolutions=normalizeDecisions(r,b.resolutions,compare(r,a.decisions,v.decisions).disagreements,true),input={stageDigest:f.stageDigest,ownerDigest:a.decisionDigest,reviewerDigest:v.decisionDigest,resolutions},resolutionDigest=digest(input),p=fullPath(c,r,"resolution"),old=await t.get(p);
 if(old){if(!obj(old)||old.resolutionDigest!==resolutionDigest)return fail("Immutable full-text resolution already recorded.","OPERATION_IDENTITY_CONFLICT");return {status:"resolved",replayed:true};}
 t.create(p,{...input,projectId:c.projectId,actorUid:c.actor.uid,resolutionDigest,createdAt:new Date().toISOString()});return {status:"resolved",replayed:false};
 });
}

// Internal owner-only gate consumed by passage and claim routes. No reviewer bytes shared.
export async function resolveCurrentIncludedSystematicReports(c:Context,t:WorkflowTransaction){
 const h=await t.get(head(c));
 if(!obj(h)||typeof h.id!=="string")return fail("Systematic evidence requires current independently finalized full-text inclusion.");
 const r=await load(c,t,id(h.id),true);
 const title=await titleResult(c,t,r,await readDecision(c,t,r,r.ownerUid),await readDecision(c,t,r,r.reviewerUid));
 if(!title.final||!title.resolutionDigest)return fail("Systematic title screening is not finalized.");
 const f=await readFullText(c,t,r,title.final,title.resolutionDigest);
 if(!f?.final||!f.resolutionDigest)return fail("Systematic full-text screening is not independently finalized.");
 const included=f.receipt.bindings.filter(b=>b.document&&f.final!.find(x=>x.candidateId===b.candidateId)?.decision==="Advance").map(b=>({document:b.document!,proof:{reviewId:r.id,candidateId:b.candidateId,stageDigest:f.receipt.stageDigest,resolutionDigest:f.resolutionDigest!,documentHash:b.document!.documentHash}}));
 const returned=r.snapshots.reduce((n,x)=>n+x.records.length,0),failed=r.snapshots.flatMap(x=>x.providerExecutions.filter(v=>!["Completed","Not Found"].includes(v.status)).map(v=>({provider:v.provider,status:v.status})));
 const flow={normalizedRecordsReturned:returned,duplicatesRemoved:returned-r.candidates.length,uniqueCandidates:r.candidates.length,independentlyScreened:r.candidates.length,titleExcluded:title.final.filter(x=>x.decision==="Exclude").length,reportsSought:f.receipt.bindings.length,reportsNotRetrieved:f.receipt.bindings.filter(x=>!x.document).length,reportsRetrieved:f.receipt.bindings.filter(x=>x.document).length,fullTextAssessed:f.final.length,fullTextExcluded:f.final.filter(x=>x.decision==="Exclude").length,includedReports:included.length,includedStudies:null,titleDisagreements:title.comparison?.disagreements.length??0,fullTextDisagreements:f.comparison?.disagreements.length??0,coverageIncomplete:failed.length>0,failedProviders:failed,excludedByCriterion:r.criteria.filter(x=>x.kind==="Exclude").map(x=>({criterionId:x.id,title:title.final!.filter(v=>v.decision==="Exclude"&&v.criterionId===x.id).length,fullText:f.final!.filter(v=>v.decision==="Exclude"&&v.criterionId===x.id).length}))};
 return {reviewId:r.id,stageDigest:f.receipt.stageDigest,resolutionDigest:f.resolutionDigest,included,titleDigest:title.resolutionDigest,questionId:r.questionId,questionDigest:r.questionDigest,criteria:r.criteria,snapshotDigest:r.snapshotDigest,proposalOperationIds:r.snapshots.map(x=>x.proposalOperationId),flow};
}
export async function requireCurrentIncludedSystematicReport(c:Context,t:WorkflowTransaction,document:Doc){
 const {included}=await resolveCurrentIncludedSystematicReports(c,t),matches=included.filter(b=>digest(b.document)===digest(document));
 if(matches.length!==1)return fail("Exact document is not a currently included full-text report; excluded, unavailable, title-only or different versions cannot be used.");
 return matches[0].proof;
}
