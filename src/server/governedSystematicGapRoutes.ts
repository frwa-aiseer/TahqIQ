import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {publicationRoot} from "./publicationDraftHeads";
import {resolveCurrentIncludedSystematicReports} from "./governedSystematicReviewRoutes";
import {resolveSystematicFindingClaim} from "./literatureRetrievalRoutes";
import {validateTrustedTransitionIntegrity,assertTrustedBootstrap} from "./trustedTransitions";
import type {ProjectState} from "../types";
type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Obj=Record<string,unknown>;
const fail=(message:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code);};
const obj=(v:unknown):v is Obj=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,k:string[]):v is Obj=>obj(v)&&Object.keys(v).sort().join("|")===[...k].sort().join("|");
const text=(v:unknown,n=2000):v is string=>typeof v==="string"&&v.trim().length>=8&&v.length<=n&&!v.includes("\0");
const pattern=/^sysgap-[a-f0-9]{48}$/;
const store=(c:Context)=>c.store??fail("Durable gap decision store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
const path=(c:Context,id:string)=>publicationRoot(c.projectId)+"/systematicGapDecisions/"+id;
const head=(c:Context)=>path(c,"current");
async function project(c:Context,t:WorkflowTransaction){
 const raw=await t.get("projects/"+c.projectId);
 if(!obj(raw)||raw.id!==c.projectId||c.actor.role!=="Owner"||raw.ownerUid!==c.actor.uid||!obj(raw.members)||raw.members[c.actor.uid]!=="Owner"||!c.actor.email)return fail("Exact authenticated project owner required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;
 if(p.projectType!=="Systematic review"||p.dataSensitivity!=="Public"||p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Current Public systematic draft project required.");
 try{assertTrustedBootstrap(p);}catch{return fail("Legacy privileged flags without trusted authority.");}return p;
}
type Input={reviewId:string;decision:"Evidence-limited gap"|"Not established";claimIds:string[]};
function normalized(b:Obj):Input{
 if(typeof b.reviewId!=="string"||!/^sysreview-[a-f0-9]{48}$/.test(b.reviewId)||!["Evidence-limited gap","Not established"].includes(String(b.decision))||!Array.isArray(b.claimIds)||b.claimIds.length>4||new Set(b.claimIds).size!==b.claimIds.length||b.claimIds.some(x=>typeof x!=="string"||!/^claim-[a-f0-9]{48}$/.test(x))||(b.decision==="Evidence-limited gap"?b.claimIds.length<1:b.claimIds.length!==0))return fail("Select exact current cohort and one to four approved limitation claims, or explicitly record no established gap.","INVALID_OPERATION_REQUEST");
 return {reviewId:b.reviewId,decision:b.decision as Input["decision"],claimIds:b.claimIds as string[]};
}
async function assemble(c:Context,t:WorkflowTransaction,p:ProjectState,i:Input,timestamp:string){
 const review=await resolveCurrentIncludedSystematicReports(c,t);if(review.reviewId!==i.reviewId)return fail("Gap assessment cohort is stale.");
 const citations: Array<{label:string;sourceId:string;title:string;authors:string[];year:number|null;venue:string;doi:string;sourceCheckId:string;sourceDigest:string}>=[],claims:unknown[]=[],blocks:string[]=[];
 if(i.decision==="Not established")blocks.push("Author-reviewed scientific gap: not established from this bounded reviewed evidence. No broader absence-of-evidence or novelty claim is made.");
 else for(const id of i.claimIds){
  const cl=p.claims.find(x=>x.id===id);
  if(!cl||cl.claimType!=="Limitation"||cl.manuscriptSection.trim().toLowerCase()!=="discussion")return fail("Gap requires an exact separately approved Discussion limitation claim.");
  const found=await resolveSystematicFindingClaim(c,t,p,id,"Discussion",timestamp);
  if(/\b(?:no (?:studies|research|literature|evidence) (?:exists?|ever|has|have|was|were)|first (?:ever|study|research)|only study|never studied|all (?:studies|literature)|proves? (?:a |the )?(?:gap|absence)|unexplored worldwide)\b/i.test(found.text))return fail("Unbounded novelty/absence claim cannot establish a scientific gap from bounded records.");
  const labels:string[]=[];for(const ci of found.citations){let cite=citations.find(x=>x.sourceId===ci.sourceId);if(!cite){cite={...ci,label:"S"+(citations.length+1)};citations.push(cite);}if(!labels.includes(cite.label))labels.push(cite.label);}
  const {text:wording,citations:_,...proof}=found;claims.push({...proof,citationLabels:labels,claimTextDigest:digest(wording)});
  blocks.push("Author-qualified limitation/gap within the included reports: "+wording+" "+labels.map(x=>"["+x+"]").join(" "));
 }
 const limitations=["Scientific gap judgement is author-reviewed and source-scoped; not an independent comprehensive novelty assessment. Missing records, unresolved risk of bias and certainty do not prove absence of research.","No new effect, pooled estimate, causal inference or publication approval."];
 return {reviewId:review.reviewId,stageDigest:review.stageDigest,resolutionDigest:review.resolutionDigest,systematicBinding:digest({id:review.reviewId,title:review.titleDigest,stage:review.stageDigest,resolution:review.resolutionDigest}),decision:i.decision,claims,citations,wording:[...blocks,...limitations].join("\n\n"),limitations};
}
type Receipt={id:string;projectId:string;actorUid:string;actorEmail:string;parentId:string|null;createdAt:string;input:Input;assembly:Awaited<ReturnType<typeof assemble>>;rationale:string;immutable:true;publicationReady:false};
function read(c:Context,raw:unknown,id:string){
 if(!obj(raw)||raw.immutable!==true||!obj(raw.receipt)||raw.receiptDigest!==digest(raw.receipt))return fail("Immutable gap receipt invalid.");
 const r=raw.receipt as unknown as Receipt;if(r.id!==id||r.projectId!==c.projectId||r.actorUid!==c.actor.uid||r.actorEmail!==c.actor.email||r.immutable!==true||r.publicationReady!==false||!text(r.rationale))return fail("Gap receipt scope invalid.");return r;
}
export async function resolveCurrentSystematicGap(c:Context,t:WorkflowTransaction,p:ProjectState,timestamp:string){
 const h=await t.get(head(c));if(!obj(h)||typeof h.id!=="string"||!pattern.test(h.id))return fail("Record an explicit owner-reviewed scientific gap decision before Discussion.");
 const r=read(c,await t.get(path(c,h.id)),h.id);if(h.receiptDigest!==digest(r)||digest(await assemble(c,t,p,r.input,timestamp))!==digest(r.assembly))return fail("Scientific gap assessment is stale or evidence changed.");return {receipt:r,receiptDigest:digest(r)};
}
export async function inspectSystematicGap(c:Context,b:unknown){
 if(!exact(b,[]))return fail("No client data accepted.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),r=await resolveCurrentIncludedSystematicReports(c,t),h=await t.get(head(c));
 const eligible=[];for(const cl of (p.claims||[]).filter(x=>x.claimType==="Limitation"&&x.manuscriptSection.trim().toLowerCase()==="discussion").slice(0,30)){try{const found=await resolveSystematicFindingClaim(c,t,p,cl.id,"Discussion",new Date().toISOString());eligible.push({id:cl.id,text:found.text});}catch{/* held */}}
 let current=null;if(h){try{const v=await resolveCurrentSystematicGap(c,t,p,new Date().toISOString());current={id:v.receipt.id,receiptDigest:v.receiptDigest,assembly:v.receipt.assembly};}catch{/* stale, still keep head for revision */}}
 return {status:"ok",reviewId:r.reviewId,latestId:obj(h)?h.id:null,current,eligible,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};});
}
export async function saveSystematicGap(c:Context,b:unknown){
 if(!exact(b,["reviewId","decision","claimIds","parentId","rationale","confirmedEvidenceScope","expectedVersion","expectedRevision"])||b.confirmedEvidenceScope!==true||!text(b.rationale)||!(b.parentId===null||typeof b.parentId==="string"&&pattern.test(b.parentId)))return fail("Explicit reviewed limitation/absence decision and rationale required.","INVALID_OPERATION_REQUEST");
 const i=normalized(b),timestamp=new Date().toISOString();
 return store(c).transaction(async t=>{const p=await project(c,t),a=await assemble(c,t,p,i,timestamp),h=await t.get(head(c)),key={projectId:c.projectId,actorUid:c.actor.uid,parentId:b.parentId,input:i,assembly:a,rationale:b.rationale},id="sysgap-"+digest(key).slice(0,48),old=await t.get(path(c,id));
 if(old){const r=read(c,old,id);if(digest(r.assembly)!==digest(a)||!obj(h)||h.id!==id||h.receiptDigest!==digest(r))return fail("Scientific gap receipt superseded.");return {status:"recorded",id,receiptDigest:digest(r),replayed:true};}
 if((obj(h)?h.id:null)!==b.parentId||b.expectedVersion!==(p.version||1)||b.expectedRevision!==(p.trustedTransitionIntegrity?.revision||0))return fail("Current gap or project revision changed; inspect again.","OPERATION_IDENTITY_CONFLICT");
 const r:Receipt={id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,parentId:b.parentId as string|null,createdAt:timestamp,input:i,assembly:a,rationale:b.rationale as string,immutable:true,publicationReady:false};
 t.create(path(c,id),{receipt:r,receiptDigest:digest(r),immutable:true});t.set(head(c),{id,receiptDigest:digest(r),projectId:c.projectId,actorUid:c.actor.uid});return {status:"recorded",id,receiptDigest:digest(r),replayed:false};});
}
