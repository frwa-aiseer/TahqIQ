import {hasNumericWording,hasUnsupportedResultWording} from "../lib/governedScientificText";
import {requireAdoptedAiMethodology} from "./governedGenericAiRoutes";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {publicationRoot,readPublicationDraftHead,setPublicationDraftHead} from "./publicationDraftHeads";
import {resolveReviewedQualitative,resolveApprovedQualitativeQuote} from "./governedQualitativeRoutes";
import {assertTrustedBootstrap,validateTrustedTransitionIntegrity} from "./trustedTransitions";
import {METHODOLOGY_FIELD_KEYS,METHODOLOGY_FIELD_LABELS} from "../lib/methodologyWorkspace";
import type {ProjectState} from "../types";
type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Kind="Methods"|"Results";
type Obj=Record<string,unknown>;
const fail=(s:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(s,code);};
const obj=(x:unknown):x is Obj=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Obj=>obj(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const text=(x:unknown,n=2000):x is string=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
const rationale=(x:unknown):x is string=>text(x)&&x.trim().length>=8;
const sha=/^[a-f0-9]{64}$/,pattern=/^qualdraft-[a-f0-9]{48}$/;
const root=(c:Context)=>publicationRoot(c.projectId);
const path=(c:Context,id:string)=>root(c)+"/qualitativeDrafts/"+id;
const reviewPath=(c:Context,id:string)=>root(c)+"/qualitativeDraftReviews/"+id;
const store=(c:Context)=>c.store??fail("Durable qualitative manuscript store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
async function project(c:Context,t:WorkflowTransaction){
 const raw=await t.get("projects/"+c.projectId);
 if(!obj(raw)||raw.id!==c.projectId||c.actor.role!=="Owner"||raw.ownerUid!==c.actor.uid||!obj(raw.members)||raw.members[c.actor.uid]!=="Owner"||!c.actor.email)return fail("Exact authenticated owner required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;
 if(p.projectType!=="Original qualitative research"||p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Current non-demo qualitative draft project with valid integrity required.");
 try{assertTrustedBootstrap(p);}catch{return fail("Legacy privileged flags without trusted authority.");}return p;
}
function revision(p:ProjectState,b:Obj){if(b.expectedVersion!==(p.version||1)||b.expectedRevision!==(p.trustedTransitionIntegrity?.revision||0))return fail("Project revision changed. Reload.","OPERATION_IDENTITY_CONFLICT");}
type Input={kind:Kind;sectionId:string;receiptId:string;quoteId?:string};
function input(b:Obj):Input{
 if(!["Methods","Results"].includes(String(b.kind))||!text(b.sectionId,200)||typeof b.receiptId!=="string"||!/^qual-[a-f0-9]{48}$/.test(b.receiptId))return fail("Exact Methods or Findings/Results section and reviewed qualitative receipt ID required.","INVALID_OPERATION_REQUEST");
 if(b.quoteId!==undefined&&(b.kind!=="Results"||typeof b.quoteId!=="string"||!/^qualquote-[a-f0-9]{48}$/.test(b.quoteId)))return fail("Only an exact separately approved synthetic quote may be selected for Findings.","INVALID_OPERATION_REQUEST");
 return {kind:b.kind as Kind,sectionId:b.sectionId,receiptId:b.receiptId,...(b.quoteId?{quoteId:b.quoteId as string}:{})};
}
// Deliberately conservative: no copied full line / long verbatim excerpt in approved free text.
// This is not an anonymization or participant-identification detector.
function noUnapprovedQuote(words:string[],lines:string[]){
 const normalize=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
 const normalized=lines.map(normalize).filter(Boolean),long=new Set<string>();
 for(const line of normalized)for(let j=0;j<=line.length-32;j++)long.add(line.slice(j,j+32));
 for(const w of words){const v=normalize(w);if(normalized.some(l=>l.length>=8?v.includes(l):v===l))return fail("Verbatim corpus material is not authorized for manuscript export; remove the excerpt.");
 for(let j=0;j<=v.length-32;j++)if(long.has(v.slice(j,j+32)))return fail("Possible verbatim corpus excerpt detected; no quote-disclosure workflow is enabled.");}

}
async function assemble(c:Context,t:WorkflowTransaction,p:ProjectState,i:Input){
 const matches=(p.sections||[]).filter(s=>s.id===i.sectionId),s=matches[0];
 if(matches.length!==1||!(i.kind==="Methods"?/^(methods|materials and methods|methodology)$/i:/^(results|findings|qualitative findings)$/i).test(s.title.trim())||s.state==="Locked"||s.status==="Approved"||s.isDemo||s.isSynthetic)return fail("Exact unlocked qualitative section required.");
 const q=await resolveReviewedQualitative(c,t,i.receiptId),question=(p.researchQuestions||[]).filter(x=>x.id===q.binding.questionId);
 if(question.length!==1||digest(question[0])!==q.binding.questionDigest)return fail("Saved question changed.");
 const w=p.methodologyWorkspace;
 if(!w||w.reviewState!=="Researcher Approved"||w.researcherApproval?.approvedByUid!==c.actor.uid||!text(w.researcherApproval.approvedAt)||!["Researcher Entered","Protocol Upload","AI Proposal"].includes(w.sourceMode)||!obj(w.fields)||!text(w.fields.design)||!text(w.fields.populationOrDataSource)||!text(w.fields.analysisPlan)||METHODOLOGY_FIELD_KEYS.some(k=>typeof w.fields[k]!=="string"||w.fields[k].length>2000))return fail("Exact owner-reviewed methodology required.");
 await requireAdoptedAiMethodology(c,t,p);
 const fields=METHODOLOGY_FIELD_KEYS.map(key=>({key,label:METHODOLOGY_FIELD_LABELS[key],value:w.fields[key].trim()||null}));
 const origin=q.binding.dataKind==="Synthetic"?"Synthetic corpus only; no real participants or observations claimed.":"Researcher-deidentified supplied corpus; participant consent, sampling and collection not independently verified.";
 const quote=i.quoteId?await resolveApprovedQualitativeQuote(c,t,i.receiptId,i.quoteId):null;
 const limitations=["Only researcher-confirmed qualitative coding and interpretation; no independent scientific validity, participant representativeness, prevalence, saturation, causal or generalizable claim established.",quote?"One separately authorized exact synthetic Public quotation only; not observed participant data. Other corpus lines remain undisclosed.":"No direct corpus quotation authorized; provenance uses hashed line locators only.","Protocol and ethics details are researcher-reported/planned, not independently verified as performed.","Review-only draft; no publication approval."];
 let blocks:string[];
 if(i.kind==="Methods"){
  if([question[0].question,q.method,...fields.map(x=>x.value||""),...q.codebook.flatMap(x=>[x.label,x.definition]),q.reflexiveMemo,q.limitations].some(hasUnsupportedResultWording))return fail("Unsupported empirical result wording in qualitative planned protocol.");
  noUnapprovedQuote([question[0].question,q.method,...fields.map(x=>x.value||""),...q.codebook.flatMap(x=>[x.label,x.definition]),q.reflexiveMemo,q.limitations],q.corpusLines);
  blocks=["Research question (owner-confirmed): "+question[0].question.trim(),"Researcher-reported protocol/planned field descriptions; not independently verified as performed. Source mode: "+w.sourceMode+".",...fields.map(f=>f.label+": "+(f.value??"Researcher input required")),origin,"Researcher-described coding method: "+q.method,...q.codebook.map(c=>"Code "+c.id+": "+c.label+" — "+c.definition),"Researcher reflexive memo: "+q.reflexiveMemo,"Researcher limitations: "+q.limitations];
 }else{
  noUnapprovedQuote(q.themes.flatMap(x=>[x.label,x.interpretation,x.negativeCaseRationale]).concat(q.limitations),q.corpusLines);
  if(q.themes.flatMap(x=>[x.label,x.interpretation,x.negativeCaseRationale]).concat(q.limitations).some(x=>hasNumericWording(x)||hasUnsupportedResultWording(x)))return fail("Unsupported quantitative claim wording in qualitative findings or limitations; no numerical inference is enabled.");
  if(q.themes.some(x=>/\b(?:statistically significant|(?:data )?saturation (?:was )?(?:achieved|reached)|caus(?:es|ed|ally demonstrates)|generaliz(?:able|es) (?:to|across)|p\s*[<=>]\s*\d)|\d+(?:\.\d+)?\s*%/i.test([x.label,x.interpretation,x.negativeCaseRationale].join(" "))))return fail("Unsupported quantitative, saturation, causal or generalization claim in interpretation. Revise reviewed coding.");
  blocks=[origin,"Researcher-confirmed human interpretations from exact separately reviewed qualitative coding; not independent findings.",...q.themes.flatMap(x=>["["+x.themeId+"] Researcher theme: "+x.label,"Researcher interpretation: "+x.interpretation,"Negative-case review rationale: "+x.negativeCaseRationale,quote&&quote.themeId===x.themeId?"Supporting and negative-case provenance: exact hashed line locators; one separately authorized synthetic quotation follows.":"Supporting and negative-case provenance: exact hashed line locators in the review manifest; no corpus quotation disclosed.",...(quote&&quote.themeId===x.themeId?["Synthetic Public fixture quotation ("+quote.role+"; not observed participant data): \""+quote.quote+"\""]:[])]),"Researcher limitations: "+q.limitations];
 }
 const links={...q.binding,...(quote?{syntheticQuote:{approvalId:quote.approvalId,approvalDigest:quote.approvalDigest,quoteHash:quote.quoteHash,receiptId:quote.receiptId,corpusHash:quote.corpusHash,resultHash:quote.resultHash,reviewDigest:quote.reviewDigest,themeId:quote.themeId,role:quote.role,locator:quote.locator,origin:quote.origin,reviewOnly:true,scientificApproval:false}}:{}),methodologyDigest:digest(w),ethicsDigest:digest(p.ethicsInfo??null),sectionVersion:s.version,qualitativeBinding:digest({receiptId:q.binding.receiptId,questionDigest:q.binding.questionDigest,methodologyDigest:digest(w),resultHash:q.binding.resultHash})};
 const a={sectionId:s.id,sectionTitle:s.title,kind:i.kind,text:[...blocks,"Limitations:",...limitations].join("\n\n"),links,origins:[origin],limitations};
 if(Buffer.byteLength(JSON.stringify(a),"utf8")>150000)return fail("Qualitative draft exceeds bounded size.");
 return a;
}
type Draft={id:string;projectId:string;actorUid:string;actorEmail:string;createdAt:string;parentDraftId:string|null;input:Input;assembly:Awaited<ReturnType<typeof assemble>>;inputDigest:string;rationale:string;state:"Qualitative draft only"};
function read(c:Context,v:unknown,id:string){
 if(!obj(v)||v.immutable!==true||!obj(v.draft)||v.draftDigest!==digest(v.draft))return fail("Immutable qualitative manuscript draft missing or invalid.");
 const d=v.draft as unknown as Draft;if(d.id!==id||d.projectId!==c.projectId||d.actorUid!==c.actor.uid||d.actorEmail!==c.actor.email||d.state!=="Qualitative draft only"||d.inputDigest!==digest(d.assembly)||!rationale(d.rationale))return fail("Draft provenance invalid.");return d;
}
async function current(c:Context,t:WorkflowTransaction,p:ProjectState,d:Draft){
 const h=await readPublicationDraftHead(c,t,d.input.sectionId);
 if(h?.kind!==d.input.kind||h.draftId!==d.id||h.draftDigest!==digest(d))return fail("Qualitative draft superseded.");
 if(digest(await assemble(c,t,p,d.input))!==d.inputDigest)return fail("Current qualitative coding, protocol, question or section changed; revise and review.");
}
async function review(c:Context,t:WorkflowTransaction,d:Draft){
 const r=await t.get(reviewPath(c,d.id));if(r===null)return null;
 if(!obj(r)||r.draftId!==d.id||r.draftDigest!==digest(d)||r.projectId!==c.projectId||r.actorUid!==c.actor.uid||r.actorEmail!==c.actor.email||r.immutable!==true||r.publicationReady!==false||!["Reviewed","Hold","Reject"].includes(String(r.decision)))return fail("Qualitative draft review invalid.");return r;
}
export async function previewQualitativeDraft(c:Context,b:unknown){
 if(!exact(b,["kind","sectionId","receiptId"])&&!exact(b,["kind","sectionId","receiptId","quoteId"]))return fail("Exact source IDs only.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),a=await assemble(c,t,p,input(b)),head=await readPublicationDraftHead(c,t,a.sectionId);return {status:"preview",assembly:a,inputDigest:digest(a),latestHead:head,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};});
}
export async function createQualitativeDraft(c:Context,b:unknown){
 if((!exact(b,["kind","sectionId","receiptId","inputDigest","confirmedExactInputs","confirmedNoQuotesOrNewFindings","rationale","draftKey","parentDraftId","expectedVersion","expectedRevision"])&&!exact(b,["kind","sectionId","receiptId","quoteId","confirmedExactQuoteDisclosure","inputDigest","confirmedExactInputs","confirmedNoQuotesOrNewFindings","rationale","draftKey","parentDraftId","expectedVersion","expectedRevision"]))||typeof b.inputDigest!=="string"||!sha.test(b.inputDigest)||b.confirmedExactInputs!==true||b.confirmedNoQuotesOrNewFindings!==true||!rationale(b.rationale)||typeof b.draftKey!=="string"||! /^[A-Za-z0-9_-]{8,100}$/.test(b.draftKey)||!(b.parentDraftId===null||typeof b.parentDraftId==="string"&&pattern.test(b.parentDraftId)))return fail("Explicit exact author wording, no quote or new finding confirmation required.","INVALID_OPERATION_REQUEST");
 const i=input(b);if(i.quoteId&&b.confirmedExactQuoteDisclosure!==true)return fail("Explicit exact synthetic quote disclosure confirmation required.","INVALID_OPERATION_REQUEST");const id="qualdraft-"+digest({project:c.projectId,actor:c.actor.uid,key:b.draftKey}).slice(0,48);
 return store(c).transaction(async t=>{const p=await project(c,t),a=await assemble(c,t,p,i),old=await t.get(path(c,id)),head=await readPublicationDraftHead(c,t,i.sectionId);
 if(digest(a)!==b.inputDigest)return fail("Input digest changed.");
 if(old){const d=read(c,old,id);if(digest(i)!==digest(d.input)||b.inputDigest!==d.inputDigest||b.rationale!==d.rationale||b.parentDraftId!==d.parentDraftId)return fail("Conflicting idempotency key.","OPERATION_IDENTITY_CONFLICT");await current(c,t,p,d);return {status:"drafted",draft:d,draftDigest:digest(d),replayed:true};}
 revision(p,b);if(head?head.kind!==i.kind||head.draftId!==b.parentDraftId||!pattern.test(head.draftId):b.parentDraftId!==null)return fail("Identify exact current qualitative predecessor; legacy heads require manual migration.");
 if(head){const previous=read(c,await t.get(path(c,head.draftId)),head.draftId);if(!await review(c,t,previous))return fail("Review or hold previous draft before revision.");}
 const d:Draft={id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,createdAt:new Date().toISOString(),parentDraftId:b.parentDraftId as string|null,input:i,assembly:a,inputDigest:digest(a),rationale:b.rationale as string,state:"Qualitative draft only"};
 t.create(path(c,id),{draft:d,draftDigest:digest(d),immutable:true});setPublicationDraftHead(c,t,i.sectionId,i.kind,id,digest(d),d.createdAt,head);return {status:"drafted",draft:d,draftDigest:digest(d),replayed:false};});
}
export async function inspectQualitativeDraft(c:Context,b:unknown){
 if(!exact(b,["draftId"])||typeof b.draftId!=="string"||!pattern.test(b.draftId))return fail("Exact qualitative draft ID required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),d=read(c,await t.get(path(c,b.draftId as string)),b.draftId as string),r=await review(c,t,d);try{await current(c,t,p,d);return {status:"ok",current:true,draft:d,draftDigest:digest(d),review:r};}catch{return {status:"ok",current:false,draft:{id:d.id,input:d.input,parentDraftId:d.parentDraftId},draftDigest:digest(d),review:r};}});
}
export async function reviewQualitativeDraft(c:Context,b:unknown){
 if(!exact(b,["draftId","draftDigest","confirmedExactDraft","decision","rationale","expectedVersion","expectedRevision"])||typeof b.draftId!=="string"||!pattern.test(b.draftId)||typeof b.draftDigest!=="string"||!sha.test(b.draftDigest)||b.confirmedExactDraft!==true||!["Reviewed","Hold","Reject"].includes(String(b.decision))||!rationale(b.rationale))return fail("Separate exact qualitative draft review required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),d=read(c,await t.get(path(c,b.draftId as string)),b.draftId as string),old=await review(c,t,d);if(digest(d)!==b.draftDigest)return fail("Draft digest mismatch.");if(b.decision==="Reviewed")await current(c,t,p,d);
 if(old){if(old.decision!==b.decision||old.rationale!==b.rationale)return fail("Immutable draft review conflict.","OPERATION_IDENTITY_CONFLICT");return {status:"reviewed",review:old};}
 revision(p,b);const r={draftId:d.id,draftDigest:digest(d),projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,decision:b.decision,rationale:b.rationale,reviewedAt:new Date().toISOString(),immutable:true,publicationReady:false};t.create(reviewPath(c,d.id),r);return {status:"reviewed",review:r};});
}
export async function resolvePublicationQualitativeDraft(c:Context,t:WorkflowTransaction,id:string,expectedDigest:string){
 if(!pattern.test(id)||!sha.test(expectedDigest))return fail("Exact qualitative draft ID/digest required.","INVALID_OPERATION_REQUEST");
 const p=await project(c,t),d=read(c,await t.get(path(c,id)),id),r=await review(c,t,d);
 if(digest(d)!==expectedDigest||r?.decision!=="Reviewed")return fail("Latest separately reviewed qualitative draft required.");
 await current(c,t,p,d);return {draft:d,draftDigest:expectedDigest,reviewDigest:digest(r)};
}
