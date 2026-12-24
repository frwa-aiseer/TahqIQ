import {WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {readPublicationDraftHead} from "./publicationDraftHeads";
import {resolveCurrentIncludedSystematicReports} from "./governedSystematicReviewRoutes";
import {resolvePublicationLiteratureDraft} from "./literatureRetrievalRoutes";
import {resolvePublicationSystematicDraft} from "./governedSystematicDraftRoutes";
import {resolvePublicationSynthesisDraft} from "./governedSynthesisRoutes";
import {resolveCurrentSystematicGap} from "./governedSystematicGapRoutes";
import {validateTrustedTransitionIntegrity,assertTrustedBootstrap} from "./trustedTransitions";
import type {ProjectState} from "../types";
type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
const fail=(s:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(s,code);};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const names=["Introduction","Methods","Results","Discussion","Conclusion","Abstract"] as const;
function kindFor(s:string){const n=s.trim().toLowerCase();return ["materials and methods","methodology"].includes(n)?"Methods":["findings","systematic findings"].includes(n)?"Results":names.find(x=>x.toLowerCase()===n);}
export async function inspectSystematicReporting(c:Context,b:unknown){
 if(!obj(b)||Object.keys(b).length)return fail("No client checklist or citation data accepted.","INVALID_OPERATION_REQUEST");
 const store=c.store??fail("Durable reporting store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
 return store.transaction(async t=>{
 const raw=await t.get("projects/"+c.projectId);if(!obj(raw)||raw.id!==c.projectId||c.actor.role!=="Owner"||raw.ownerUid!==c.actor.uid||!obj(raw.members)||raw.members[c.actor.uid]!=="Owner"||!c.actor.email)return fail("Exact authenticated project owner required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;
 if(p.projectType!=="Systematic review"||p.dataSensitivity!=="Public"||p.isDemoProject||!validateTrustedTransitionIntegrity(p).valid)return fail("Current Public systematic draft project required.");
 try{assertTrustedBootstrap(p);}catch{return fail("Legacy privileged state without trusted authority.");}
 return resolveSystematicReporting(c,t,p,new Date().toISOString());
 });
}
// Internal same-transaction reporting snapshot for package assembly/export.
export async function resolveSystematicReporting(c:Context,t:WorkflowTransaction,p:ProjectState,timestamp:string){
 const r=await resolveCurrentIncludedSystematicReports(c,t),sections:Array<{kind:string;sectionId:string|null;draftId:string|null;draftDigest:string|null;reviewDigest:string|null;status:"Current reviewed"|"Missing or held";citations:Array<{scope:string;label:string;doi:string;sourceId:string;sourceCheckId:string}>}>=[];let gap:null|{id:string;receiptDigest:string;decision:string;systematicBinding:string}=null;
 try{const g=await resolveCurrentSystematicGap(c,t,p,timestamp);gap={id:g.receipt.id,receiptDigest:g.receiptDigest,decision:g.receipt.assembly.decision,systematicBinding:g.receipt.assembly.systematicBinding};}catch{/* not established until owner records */}
 for(const kind of names){const ss=p.sections.filter(s=>kindFor(s.title)===kind),s=ss[0],section={kind,sectionId:ss.length===1?s.id:null,draftId:null as string|null,draftDigest:null as string|null,reviewDigest:null as string|null,status:"Missing or held" as "Current reviewed"|"Missing or held",citations:[] as Array<{scope:string;label:string;doi:string;sourceId:string;sourceCheckId:string}>};
 if(ss.length===1){try{
  const h=await readPublicationDraftHead(c,t,s.id);if(!h)throw Error("missing");section.draftId=h.draftId;section.draftDigest=h.draftDigest;
  const add=(scope:string,refs:any[])=>{for(const x of refs){if(typeof x.doi!=="string"||!x.doi||typeof x.sourceCheckId!=="string"||typeof x.sourceId!=="string"||typeof x.label!=="string")throw Error("citation missing");section.citations.push({scope,label:x.label,doi:x.doi,sourceId:x.sourceId,sourceCheckId:x.sourceCheckId});}};
  if(kind==="Introduction"&&h.kind==="Literature"){const d=await resolvePublicationLiteratureDraft(c,t,h.draftId,h.draftDigest,timestamp);if(d.draft.sectionId!==s.id)throw Error("section");section.reviewDigest=d.reviewDigest;add(s.id,d.draft.citations);}
  else if((kind==="Methods"||kind==="Results")&&h.kind===kind&&h.draftId.startsWith("sysdraft-")){const d=await resolvePublicationSystematicDraft(c,t,h.draftId,h.draftDigest,timestamp);if(d.draft.assembly.sectionId!==s.id)throw Error("section");section.reviewDigest=d.reviewDigest;add(s.id,d.draft.assembly.citations);}
  else if(["Discussion","Conclusion","Abstract"].includes(kind)&&h.kind===kind){const d=await resolvePublicationSynthesisDraft(c,t,h.draftId,h.draftDigest,timestamp);if(d.draft.sectionId!==s.id)throw Error("section");section.reviewDigest=d.reviewDigest;for(const base of d.draft.assembly.basis)add(base.sectionId,base.citations);}
  else throw Error("wrong family");section.status="Current reviewed";
 }catch{section.citations=[];section.reviewDigest=null;}}
 sections.push(section);}
 const complete=(kind:string)=>sections.find(x=>x.kind===kind)?.status==="Current reviewed";
 const checklist=[
 {item:"Research question and eligibility criteria",status:"Recorded",detail:"Current exact approved question and saved criteria."},
 {item:"Search strategy, dates, sources and limits",status:complete("Methods")?"Recorded":"Needs review",detail:"Only exact bounded provider queries and execution; no exhaustive search guarantee."},
 {item:"Independent screening and conflict resolution",status:"Recorded",detail:"Two attributable title and full-text decisions and explicit owner resolution."},
 {item:"Report-level flow and exclusions",status:"Recorded",detail:"Normalized records, duplicates, not-retrieved reports and assessed exclusions kept distinct."},
 {item:"Provider search coverage",status:r.flow.coverageIncomplete?"Needs review":"Recorded",detail:"Failed providers shown separately; success does not prove comprehensive coverage."},
 {item:"Unique study grouping",status:"Not established",detail:"Included report count is not study count; related reports not grouped."},
 {item:"Risk of bias and certainty of evidence",status:"Not established",detail:"No validated assessment or independent certainty rating."},
 {item:"Protocol registration and amendments",status:"Not established",detail:"Official registration/independent protocol validation has not been verified."},
 {item:"Author-qualified scientific gap and limitations",status:gap?"Recorded":"Needs review",detail:"Human source-scoped judgement or explicit not established, not comprehensive novelty evidence."},
 {item:"Review-specific findings and manuscript coverage",status:sections.every(s=>s.status==="Current reviewed")?"Recorded":"Needs review",detail:"Six current review-only sections required; no numerical meta-analysis assumed."},
 {item:"Citation audit of selected current sections",status:sections.every(s=>s.status==="Current reviewed")?"Recorded":"Needs review",detail:"Exact current source registry/receipt/span dependencies rechecked; not independent citation adequacy or outlet formatting."},
 {item:"Funding, conflicts, authorship, journal and reporting compliance",status:"Needs review",detail:"Separate declarations, requirements, specialist review and correct official checklist needed."}];
 return {status:"ok",reviewId:r.reviewId,stageDigest:r.stageDigest,resolutionDigest:r.resolutionDigest,flow:r.flow,gap,sections,checklist,reportingScope:"PRISMA-inspired local checklist, not official compliance or complete systematic review certification.",publicationReady:false};
}
