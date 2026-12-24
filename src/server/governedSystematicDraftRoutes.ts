import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {publicationRoot,readPublicationDraftHead,setPublicationDraftHead} from "./publicationDraftHeads";
import {resolveCurrentIncludedSystematicReports} from "./governedSystematicReviewRoutes";
import {resolveSystematicSearchMethods,resolveSystematicFindingClaim} from "./literatureRetrievalRoutes";
import {assertTrustedBootstrap,validateTrustedTransitionIntegrity} from "./trustedTransitions";
import type {ProjectState} from "../types";
type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Kind="Methods"|"Results";type Obj=Record<string,unknown>;
const fail=(s:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(s,code);};
const obj=(x:unknown):x is Obj=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Obj=>obj(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const text=(x:unknown,n=2000):x is string=>typeof x==="string"&&x.trim().length>=1&&x.length<=n&&!x.includes("\0");
const reason=(x:unknown):x is string=>text(x)&&x.trim().length>=8;
const sha=/^[a-f0-9]{64}$/,pattern=/^sysdraft-[a-f0-9]{48}$/;
const path=(c:Context,id:string)=>publicationRoot(c.projectId)+"/systematicDrafts/"+id;
const reviewPath=(c:Context,id:string)=>publicationRoot(c.projectId)+"/systematicDraftReviews/"+id;
const store=(c:Context)=>c.store??fail("Durable systematic manuscript store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
async function project(c:Context,t:WorkflowTransaction){
 const raw=await t.get("projects/"+c.projectId);
 if(!obj(raw)||raw.id!==c.projectId||c.actor.role!=="Owner"||raw.ownerUid!==c.actor.uid||!obj(raw.members)||raw.members[c.actor.uid]!=="Owner"||!c.actor.email)return fail("Exact authenticated owner required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;
 if(p.projectType!=="Systematic review"||p.dataSensitivity!=="Public"||p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Current Public systematic review project with valid integrity required.");
 try{assertTrustedBootstrap(p);}catch{return fail("Legacy privileged flags without trusted authority.");}return p;
}
const revision=(p:ProjectState,b:Obj)=>{if(b.expectedVersion!==(p.version||1)||b.expectedRevision!==(p.trustedTransitionIntegrity?.revision||0))return fail("Project revision changed. Reload.","OPERATION_IDENTITY_CONFLICT");};
type Input={kind:Kind;sectionId:string;reviewId:string;claimIds:string[]};
function input(b:Obj):Input{
 if(!["Methods","Results"].includes(String(b.kind))||!text(b.sectionId,200)||typeof b.reviewId!=="string"||!/^sysreview-[a-f0-9]{48}$/.test(b.reviewId)||!Array.isArray(b.claimIds)||new Set(b.claimIds).size!==b.claimIds.length||b.claimIds.length>12||b.claimIds.some(x=>typeof x!=="string"||!/^claim-[a-f0-9]{48}$/.test(x))||(b.kind==="Methods"?b.claimIds.length!==0:b.claimIds.length<1))return fail("Exact review cohort, manuscript section and Findings claim selections required; Methods uses no claim selections.","INVALID_OPERATION_REQUEST");
 return {kind:b.kind as Kind,sectionId:b.sectionId,reviewId:b.reviewId,claimIds:b.claimIds as string[]};
}
async function assemble(c:Context,t:WorkflowTransaction,p:ProjectState,i:Input,timestamp:string){
 const sections=p.sections.filter(s=>s.id===i.sectionId),s=sections[0];
 if(sections.length!==1||!(i.kind==="Methods"?/^(methods|materials and methods|methodology)$/i:/^(results|findings|systematic findings)$/i).test(s.title.trim())||s.state==="Locked"||s.status==="Approved"||s.isDemo||s.isSynthetic)return fail("Exact unlocked systematic Methods or Findings section required.");
 const r=await resolveCurrentIncludedSystematicReports(c,t);
 if(r.reviewId!==i.reviewId)return fail("Selected systematic cohort is not current.");
 const question=p.researchQuestions.find(q=>q.id===r.questionId);
 if(!question||!question.isApproved||question.dataSensitivity!=="Public")return fail("Current approved Public question required.");
 const methods=[];for(const op of r.proposalOperationIds)methods.push(await resolveSystematicSearchMethods(c,t,op));
 const flow=r.flow,criteria=r.criteria;
 const binding={reviewId:r.reviewId,snapshotDigest:r.snapshotDigest,questionId:r.questionId,questionDigest:r.questionDigest,titleDigest:r.titleDigest,stageDigest:r.stageDigest,resolutionDigest:r.resolutionDigest,systematicBinding:digest({id:r.reviewId,title:r.titleDigest,stage:r.stageDigest,resolution:r.resolutionDigest}),sectionVersion:s.version,criteria,flow,searchMethods:methods};
 const limitations=["Bounded normalized returned records only, not complete database universe or certified PRISMA coverage.","Included reports are not a count of unique studies; study grouping, risk of bias and certainty not established.","No empirical dataset, pooled effect, statistical meta-analysis, independent scientific inference or publication approval.","Full-text lawful access was researcher-attested; no automated authentication of underlying study or independent reading.", ...(flow.coverageIncomplete?["Provider coverage incomplete; failed providers are not successful zero-result searches."]:[]),...(flow.reportsNotRetrieved?["Some reports were not retrieved; not assessed and not counted as full-text exclusions."]:[])];
 const origins=["Researcher-reviewed bounded systematic report screening and exact evidence; not new observations."];
 const citations:Array<{label:string;sourceId:string;title:string;authors:string[];year:number|null;venue:string;doi:string;sourceCheckId:string;sourceDigest:string}>=[],links:unknown[]=[],blocks:string[]=[];
 if(i.kind==="Methods"){
  blocks.push("Approved research question: "+question.question.trim(),"Search design: exact researcher-approved provider syntax and limits recorded below. No comprehensive search guarantee.",...methods.flatMap(m=>["Search execution: "+m.startedAt+" through "+m.completedAt+". Provider status: "+m.providerStatuses.map((x:any)=>x.provider+" "+x.status).join("; "),...m.providers.map((pr:string)=>pr+" query: "+String(m.providerSyntax[pr]??"Unavailable")),"Recorded search filters: "+JSON.stringify(m.filters)]),"Stable DOI, PMID, PMCID, arXiv and provider-record identities were deduplicated. Independent title/metadata screening (not abstract screening), then independently assessed exact indexed full-text versions; an owner recorded conflict resolutions after both decisions were submitted.","Saved eligibility criteria: "+criteria.map(x=>x.kind+" — "+x.description).join("; "),"Evidence approach: exact included report versions, current registry checks, researcher-reviewed passage and explicit claim review. Narrative report-level findings only; no pooling or empirical data requirement.");
 }else{
  blocks.push("Bounded report-level flow: "+flow.normalizedRecordsReturned+" returned normalized records; "+flow.duplicatesRemoved+" duplicates removed; "+flow.uniqueCandidates+" unique candidate records; "+flow.titleExcluded+" title/metadata excluded; "+flow.reportsSought+" reports sought; "+flow.reportsNotRetrieved+" not retrieved; "+flow.fullTextAssessed+" full-text reports assessed; "+flow.fullTextExcluded+" excluded following assessment; "+flow.includedReports+" included reports. Unique study count: not established.","Screening disagreement resolution: "+flow.titleDisagreements+" title/metadata and "+flow.fullTextDisagreements+" full-text discrepancies resolved after independent decisions. Reasons retained in immutable screening records; not inferred scientific contradictions.", ...flow.excludedByCriterion.map(x=>{const criterion=criteria.find(c=>c.id===x.criterionId)!;return "Exclusion criterion "+criterion.description+": title "+x.title+", full text "+x.fullText+".";}));
  const represented=new Set<string>();
  for(const id of i.claimIds){
   const finding=await resolveSystematicFindingClaim(c,t,p,id,s.title,timestamp),labels:string[]=[];
   for(const ci of finding.citations){let citation=citations.find(x=>x.sourceId===ci.sourceId);if(!citation){citation={...ci,label:"S"+(citations.length+1)};citations.push(citation);}if(!labels.includes(citation.label))labels.push(citation.label);}
   for(const e of finding.directEvidence){if(e.systematicProof)represented.add(e.systematicProof.candidateId);}
   const {text:approvedWording,citations:_,...proof}=finding;links.push({...proof,citationLabels:labels,claimTextDigest:digest(approvedWording)});
   blocks.push("Researcher-approved exact finding: "+approvedWording+" "+labels.map(x=>"["+x+"]").join(" "));
  }
  blocks.push("Included reports represented by selected direct-support findings: "+represented.size+" of "+flow.includedReports+". Unrepresented reports are a selection/coverage gap, not evidence of a scientific research gap.","No unresolved researcher-reported contradiction can enter an approved finding; this does not establish agreement across the full literature.");
  if(represented.size<flow.includedReports)limitations.push("Some included reports lack selected direct-support claims; findings are incomplete.");
 }
 const assembly={kind:i.kind,sectionId:s.id,sectionTitle:s.title,text:[...blocks,"Limitations:",...limitations].join("\n\n"),links:{...binding,findings:links},citations,origins,limitations};
 if(Buffer.byteLength(JSON.stringify(assembly),"utf8")>150000)return fail("Bounded systematic draft exceeded.");
 return assembly;
}
type Draft={id:string;projectId:string;actorUid:string;actorEmail:string;createdAt:string;parentDraftId:string|null;input:Input;assembly:Awaited<ReturnType<typeof assemble>>;inputDigest:string;rationale:string;state:"Systematic draft only"};
function read(c:Context,v:unknown,id:string){
 if(!obj(v)||v.immutable!==true||!obj(v.draft)||v.draftDigest!==digest(v.draft))return fail("Immutable systematic draft missing or invalid.");
 const d=v.draft as unknown as Draft;if(d.id!==id||d.projectId!==c.projectId||d.actorUid!==c.actor.uid||d.actorEmail!==c.actor.email||d.state!=="Systematic draft only"||d.inputDigest!==digest(d.assembly)||!reason(d.rationale))return fail("Draft provenance invalid.");return d;
}
async function current(c:Context,t:WorkflowTransaction,p:ProjectState,d:Draft,timestamp:string){
 const h=await readPublicationDraftHead(c,t,d.input.sectionId);
 if(h?.kind!==d.input.kind||h.draftId!==d.id||h.draftDigest!==digest(d))return fail("Systematic draft superseded.");
 if(digest(await assemble(c,t,p,d.input,timestamp))!==d.inputDigest)return fail("Current cohort, evidence, claims or section changed; revise and review.");
}
async function review(c:Context,t:WorkflowTransaction,d:Draft){
 const r=await t.get(reviewPath(c,d.id));if(r===null)return null;
 if(!obj(r)||r.draftId!==d.id||r.draftDigest!==digest(d)||r.projectId!==c.projectId||r.actorUid!==c.actor.uid||r.actorEmail!==c.actor.email||r.immutable!==true||r.publicationReady!==false||!["Reviewed","Hold","Reject"].includes(String(r.decision)))return fail("Systematic draft review invalid.");return r;
}
export async function previewSystematicDraft(c:Context,b:unknown){
 if(!exact(b,["kind","sectionId","reviewId","claimIds"]))return fail("Exact source IDs only.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),a=await assemble(c,t,p,input(b),new Date().toISOString()),head=await readPublicationDraftHead(c,t,a.sectionId);return {status:"preview",assembly:a,inputDigest:digest(a),latestHead:head,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};});
}
export async function createSystematicDraft(c:Context,b:unknown){
 if(!exact(b,["kind","sectionId","reviewId","claimIds","inputDigest","confirmedExactInputs","confirmedLimitations","rationale","draftKey","parentDraftId","expectedVersion","expectedRevision"])||typeof b.inputDigest!=="string"||!sha.test(b.inputDigest)||b.confirmedExactInputs!==true||b.confirmedLimitations!==true||!reason(b.rationale)||typeof b.draftKey!=="string"||! /^[A-Za-z0-9_-]{8,100}$/.test(b.draftKey)||!(b.parentDraftId===null||typeof b.parentDraftId==="string"&&pattern.test(b.parentDraftId)))return fail("Explicit exact reviewed input and limitations confirmation required.","INVALID_OPERATION_REQUEST");
 const i=input(b),id="sysdraft-"+digest({project:c.projectId,actor:c.actor.uid,key:b.draftKey}).slice(0,48), timestamp=new Date().toISOString();
 return store(c).transaction(async t=>{const p=await project(c,t),a=await assemble(c,t,p,i,timestamp),old=await t.get(path(c,id)),head=await readPublicationDraftHead(c,t,i.sectionId);
 if(digest(a)!==b.inputDigest)return fail("Input digest changed.");
 if(old){const d=read(c,old,id);if(digest(i)!==digest(d.input)||b.inputDigest!==d.inputDigest||b.rationale!==d.rationale||b.parentDraftId!==d.parentDraftId)return fail("Conflicting idempotency key.","OPERATION_IDENTITY_CONFLICT");await current(c,t,p,d,timestamp);return {status:"drafted",draft:d,draftDigest:digest(d),projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,replayed:true};}
 revision(p,b);if(head?head.kind!==i.kind||head.draftId!==b.parentDraftId||!pattern.test(head.draftId):b.parentDraftId!==null)return fail("Identify exact current systematic predecessor; legacy heads require manual migration.");
 if(head){const previous=read(c,await t.get(path(c,head.draftId)),head.draftId);if(!await review(c,t,previous))return fail("Review or hold previous draft before revision.");}
 const d:Draft={id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,createdAt:timestamp,parentDraftId:b.parentDraftId as string|null,input:i,assembly:a,inputDigest:digest(a),rationale:b.rationale as string,state:"Systematic draft only"};
 t.create(path(c,id),{draft:d,draftDigest:digest(d),immutable:true});setPublicationDraftHead(c,t,i.sectionId,i.kind,id,digest(d),d.createdAt,head);return {status:"drafted",draft:d,draftDigest:digest(d),projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,replayed:false};});
}
export async function inspectSystematicDraft(c:Context,b:unknown){
 if(!exact(b,["draftId"])||typeof b.draftId!=="string"||!pattern.test(b.draftId))return fail("Exact systematic draft ID required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),d=read(c,await t.get(path(c,b.draftId as string)),b.draftId as string),r=await review(c,t,d);try{await current(c,t,p,d,new Date().toISOString());return {status:"ok",current:true,draft:d,draftDigest:digest(d),review:r,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};}catch{return {status:"ok",current:false,draft:{id:d.id,input:d.input,parentDraftId:d.parentDraftId},draftDigest:digest(d),review:r,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};}});
}
export async function reviewSystematicDraft(c:Context,b:unknown){
 if(!exact(b,["draftId","draftDigest","confirmedExactDraft","decision","rationale","expectedVersion","expectedRevision"])||typeof b.draftId!=="string"||!pattern.test(b.draftId)||typeof b.draftDigest!=="string"||!sha.test(b.draftDigest)||b.confirmedExactDraft!==true||!["Reviewed","Hold","Reject"].includes(String(b.decision))||!reason(b.rationale))return fail("Separate exact systematic section review required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),d=read(c,await t.get(path(c,b.draftId as string)),b.draftId as string),old=await review(c,t,d);if(digest(d)!==b.draftDigest)return fail("Draft digest mismatch.");if(b.decision==="Reviewed")await current(c,t,p,d,new Date().toISOString());
 if(old){if(old.decision!==b.decision||old.rationale!==b.rationale)return fail("Immutable draft review conflict.","OPERATION_IDENTITY_CONFLICT");return {status:"reviewed",review:old};}
 revision(p,b);const r={draftId:d.id,draftDigest:digest(d),projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,decision:b.decision,rationale:b.rationale,reviewedAt:new Date().toISOString(),immutable:true,publicationReady:false};t.create(reviewPath(c,d.id),r);return {status:"reviewed",review:r};});
}
export async function resolvePublicationSystematicDraft(c:Context,t:WorkflowTransaction,id:string,expectedDigest:string,timestamp=new Date().toISOString()){
 if(!pattern.test(id)||!sha.test(expectedDigest))return fail("Exact systematic draft ID/digest required.");
 const p=await project(c,t),d=read(c,await t.get(path(c,id)),id),r=await review(c,t,d);
 if(digest(d)!==expectedDigest||r?.decision!=="Reviewed")return fail("Latest separately reviewed systematic draft required.");
 await current(c,t,p,d,timestamp);return {draft:d,draftDigest:expectedDigest,reviewDigest:digest(r)};
}
