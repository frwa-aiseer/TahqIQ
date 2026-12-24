import {reportedUnitSummary} from "../lib/governedMeasurementUnits";
import {hasUnsupportedResultWording} from "../lib/governedScientificText";
import {requireAdoptedAiMethodology} from "./governedGenericAiRoutes";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowTransaction,type WorkflowActorContext} from "./durableWorkflowOrchestrator";
import {publicationRoot,readPublicationDraftHead,setPublicationDraftHead} from "./publicationDraftHeads";
import {resolveMethodsAnalysis} from "./governedAnalysisRoutes";
import {assertTrustedBootstrap,validateTrustedTransitionIntegrity} from "./trustedTransitions";
import {METHODOLOGY_FIELD_KEYS,METHODOLOGY_FIELD_LABELS} from "../lib/methodologyWorkspace";
import type {ProjectState} from "../types";
type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
const fail=(s:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(s,code);};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>obj(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const text=(x:unknown,n=2000)=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
const reason=(x:unknown)=>text(x)&&String(x).trim().length>=8;
const idPattern=/^methoddraft-[a-f0-9]{48}$/;
const shaPattern=/^[a-f0-9]{64}$/;
const root=(ctx:Context)=>publicationRoot(ctx.projectId);
const path=(ctx:Context,id:string)=>root(ctx)+"/methodsDrafts/"+id;
const reviewPath=(ctx:Context,id:string)=>root(ctx)+"/methodsDraftReviews/"+id;
const store=(ctx:Context)=>ctx.store??fail("Durable methods store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
async function project(ctx:Context,tx:WorkflowTransaction){
 const raw=await tx.get("projects/"+ctx.projectId);
 if(!obj(raw)||raw.id!==ctx.projectId||ctx.actor.role!=="Owner"||raw.ownerUid!==ctx.actor.uid||!obj(raw.members)||raw.members[ctx.actor.uid]!=="Owner"||!ctx.actor.email)return fail("Exact authenticated owner required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;
 if(p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Non-demo current draft project and valid integrity required.");
 try{assertTrustedBootstrap(p);}catch{return fail("Legacy privileged flags without trusted authority.");
 }return p;
}
function revision(p:ProjectState,b:Record<string,unknown>){if(b.expectedVersion!==(p.version||1)||b.expectedRevision!==(p.trustedTransitionIntegrity?.revision||0))return fail("Project revision changed. Reload.","OPERATION_IDENTITY_CONFLICT");}
async function assemble(ctx:Context,tx:WorkflowTransaction,p:ProjectState,input:{sectionId:string;questionId:string;analysisId:string}){
 const sections=(p.sections||[]).filter(s=>s.id===input.sectionId);
 const section=sections[0];if(sections.length!==1||!/^(methods|materials and methods|methodology)$/i.test(section.title.trim())||section.state==="Locked"||section.status==="Approved"||section.isDemo||section.isSynthetic)return fail("Exact unlocked Methods section required.");
 const q=(p.researchQuestions||[]).filter(x=>x.id===input.questionId);
 if(q.length!==1||q[0].isApproved!==true||!text(q[0].question)||!text(q[0].approvalDate)||q[0].isDemo||q[0].isSynthetic||(q[0].approvedByUid&&q[0].approvedByUid!==ctx.actor.uid))return fail("Current saved approved research question required; explicit owner attestation still required.");
 const w=p.methodologyWorkspace;
 if(!w||w.reviewState!=="Researcher Approved"||w.researcherApproval?.approvedByUid!==ctx.actor.uid||!text(w.researcherApproval.approvedAt)||!["Researcher Entered","Protocol Upload","AI Proposal"].includes(w.sourceMode)||!obj(w.fields)||!text(w.fields.design)||!text(w.fields.populationOrDataSource)||!text(w.fields.analysisPlan)||METHODOLOGY_FIELD_KEYS.some(k=>typeof w.fields[k]!=="string"||w.fields[k].length>2000))return fail("Owner-reviewed saved methodology with design, data source and analysis plan required.");
 const analysis=await resolveMethodsAnalysis(ctx,tx,input.analysisId);
 if(!Array.isArray(analysis.assumptions)||analysis.assumptions.length>20||analysis.assumptions.some(a=>!text(a,500)))return fail("Bounded saved analysis assumptions required.");
 if(analysis.questionId!==q[0].id)return fail("Reviewed analysis must belong to the exact approved question.");
 await requireAdoptedAiMethodology(ctx,tx,p);
 const fields=METHODOLOGY_FIELD_KEYS.map(key=>({key,label:METHODOLOGY_FIELD_LABELS[key],value:w.fields[key].trim()||null}));
 if([q[0].question,...fields.map(f=>f.value||""),...analysis.assumptions].some(hasUnsupportedResultWording))return fail("Unsupported empirical result wording in reported/planned protocol or question. Use exact governed Results receipt.");
 const origin=analysis.dataKind==="Synthetic"?"Synthetic input only — no real measurements or participants claimed.":"Researcher-deidentified supplied data; collection and measurement facts are not independently verified.";
 // All protocol prose is verbatim owner-reported, explicitly not represented as performed.
 const blocks=["Research question (owner-confirmed current saved question): "+q[0].question.trim(),"Researcher-reported protocol / planned field descriptions (not independently verified as performed; source mode: "+w.sourceMode+").",...fields.map(f=>f.label+": "+(f.value??"Researcher input required")),"Verified local computation on supplied inputs (not an independent study replication): "+origin, "Method: "+analysis.method+("conditionColumns" in analysis&&analysis.conditionColumns?"; ordered repeated condition columns: "+analysis.conditionColumns.join(", ")+"; same subject per complete row; Greenhouse–Geisser correction always applied (sphericity not independently verified)":"; outcome: "+analysis.outcome+(["linear-centered-ols-student-t-v1","logistic-centered-mle-wald-v1"].includes(analysis.algorithmVersion)?"; numeric predictor (intercept included): ":["paired-t-student-beta-v1","wilcoxon-conditional-signed-rank-v1"].includes(analysis.algorithmVersion)?"; second matched measurement: ":"; grouping variable: ")+analysis.group)+"; alpha: "+String(analysis.alpha)+"; input handling: "+analysis.missingDataStrategy+"; algorithm version: "+analysis.algorithmVersion+"."];
 if(analysis.unitDeclaration)blocks.push("Original measurement unit labels as reported by the researcher (not independently verified): "+reportedUnitSummary(analysis.unitDeclaration)+". No unit conversion performed.");
 if(analysis.parameters&&obj(analysis.parameters)&&typeof analysis.parameters.seed==="number"&&typeof analysis.parameters.replicates==="number")blocks.push("Seeded simulated resamples: seed "+analysis.parameters.seed+", replicates "+analysis.parameters.replicates+". Resamples are not new observations.");
 const textBody=blocks.join("\n\n");
 const links={questionId:q[0].id,questionDigest:digest(q[0]),methodologyDigest:digest(w),methodologySource:w.sourceMode,sectionVersion:section.version,ethicsDigest:digest(p.ethicsInfo??null),analysis};
 const limits=["Protocol text and actual collection/ethics are researcher-reported; no independent protocol, participant, ethics or measurement verification.","Missing fields remain Researcher input required. Verified computation is not proof of experimental validity.","Draft only; not final manuscript approval."];
 return {sectionId:section.id,sectionTitle:section.title,text:textBody,links,limitations:limits};
}
type Draft={id:string;projectId:string;actorUid:string;actorEmail:string;createdAt:string;parentDraftId:string|null;input:{sectionId:string;questionId:string;analysisId:string};assembly:Awaited<ReturnType<typeof assemble>>;confirmedInputDigest:string;inputConfirmation:string;state:"Methods draft only"};
function read(ctx:Context,raw:unknown,id:string){if(!obj(raw)||raw.immutable!==true||!obj(raw.draft)||raw.draftDigest!==digest(raw.draft))return fail("Immutable Methods draft missing or corrupt.");
 const d=raw.draft as unknown as Draft;if(d.id!==id||d.projectId!==ctx.projectId||d.actorUid!==ctx.actor.uid||d.actorEmail!==ctx.actor.email||d.state!=="Methods draft only"||d.confirmedInputDigest!==digest(d.assembly)||!reason(d.inputConfirmation))return fail("Methods draft scope or provenance invalid.");return d;}
async function current(ctx:Context,tx:WorkflowTransaction,p:ProjectState,d:Draft){const head=await readPublicationDraftHead(ctx,tx,d.input.sectionId);if(head?.kind!=="Methods"||head.draftId!==d.id||head.draftDigest!==digest(d))return fail("Methods draft superseded; use latest reviewed revision.");const a=await assemble(ctx,tx,p,d.input);if(digest(a)!==d.confirmedInputDigest)return fail("Methods source fields, question, section or analysis changed; create and review a new draft.");return a;}
function input(b:Record<string,unknown>){if(!text(b.sectionId,200)||!text(b.questionId,200)||typeof b.analysisId!=="string"||!/^analysis-[a-f0-9]{48}$/.test(b.analysisId))return fail("Exact section, saved question and reviewed analysis ID required.","INVALID_OPERATION_REQUEST");return {sectionId:String(b.sectionId),questionId:String(b.questionId),analysisId:b.analysisId};}
export async function previewMethods(ctx:Context,body:unknown){
 if(!exact(body,["sectionId","questionId","analysisId"]))return fail("Exact source IDs only.","INVALID_OPERATION_REQUEST");
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),a=await assemble(ctx,tx,p,input(body)),latestHead=await readPublicationDraftHead(ctx,tx,a.sectionId);return {status:"preview",assembly:a,inputDigest:digest(a),latestHead,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};});
}
export async function createMethodsDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["sectionId","questionId","analysisId","inputDigest","confirmedExactInputs","confirmedReportedNotPerformed","rationale","draftKey","parentDraftId","expectedVersion","expectedRevision"])||typeof body.inputDigest!=="string"||!shaPattern.test(body.inputDigest)||body.confirmedExactInputs!==true||body.confirmedReportedNotPerformed!==true||!reason(body.rationale)||typeof body.draftKey!=="string"||!/^[A-Za-z0-9_-]{8,100}$/.test(body.draftKey)||!(body.parentDraftId===null||typeof body.parentDraftId==="string"&&/^(methoddraft|draft)-[a-f0-9]{48}$/.test(body.parentDraftId)))return fail("Explicit exact input and reported/planned vs executed confirmation required.","INVALID_OPERATION_REQUEST");
 const inpt=input(body),id="methoddraft-"+digest({project:ctx.projectId,actor:ctx.actor.uid,key:body.draftKey}).slice(0,48);
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),a=await assemble(ctx,tx,p,inpt),existing=await tx.get(path(ctx,id)),head=await readPublicationDraftHead(ctx,tx,inpt.sectionId);
 if(digest(a)!==body.inputDigest)return fail("Input digest changed.");
 if(existing){const d=read(ctx,existing,id);if(d.confirmedInputDigest!==body.inputDigest||d.inputConfirmation!==String(body.rationale).trim()||d.parentDraftId!==body.parentDraftId||digest(d.input)!==digest(inpt))return fail("Conflicting Methods draft key.","OPERATION_IDENTITY_CONFLICT");await current(ctx,tx,p,d);return {status:"drafted",draft:d,draftDigest:digest(d),replayed:true};}
 revision(p,body);
 if(head?(!["Methods","Literature"].includes(head.kind)||body.parentDraftId!==head.draftId):body.parentDraftId!==null)return fail("Revision must identify current Methods or legacy literature head.");
 if(head?.kind==="Methods"){const prior=read(ctx,await tx.get(path(ctx,head.draftId)),head.draftId);if(!await readReview(ctx,tx,prior))return fail("Review or hold previous Methods draft before revision.");}
 if(head?.kind==="Literature"){const raw=await tx.get(root(ctx)+"/manuscriptDrafts/"+head.draftId);if(!obj(raw)||raw.immutable!==true||!obj(raw.draft)||digest(raw.draft)!==head.draftDigest||raw.draft.sectionId!==inpt.sectionId||raw.draft.actorUid!==ctx.actor.uid||raw.draft.projectId!==ctx.projectId)return fail("Legacy Methods pointer has no matching immutable original.");}
 const d:Draft={id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,createdAt:now(),parentDraftId:body.parentDraftId as string|null,input:inpt,assembly:a,confirmedInputDigest:digest(a),inputConfirmation:String(body.rationale).trim(),state:"Methods draft only"};
 tx.create(path(ctx,id),{draft:d,draftDigest:digest(d),immutable:true});setPublicationDraftHead(ctx,tx,inpt.sectionId,"Methods",id,digest(d),d.createdAt,head);
 return {status:"drafted",draft:d,draftDigest:digest(d),replayed:false};});
}
async function readReview(ctx:Context,tx:WorkflowTransaction,d:Draft){const r=await tx.get(reviewPath(ctx,d.id));if(r===null)return null;if(!obj(r)||r.draftDigest!==digest(d)||r.draftId!==d.id||r.projectId!==ctx.projectId||r.actorUid!==ctx.actor.uid||r.actorEmail!==ctx.actor.email||r.immutable!==true||!["Reviewed","Hold","Reject"].includes(String(r.decision)))return fail("Invalid Methods review.");return r;}
export async function inspectMethodsDraft(ctx:Context,body:unknown){if(!exact(body,["draftId"])||typeof body.draftId!=="string"||!idPattern.test(body.draftId))return fail("Exact draft ID required.","INVALID_OPERATION_REQUEST");return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),d=read(ctx,await tx.get(path(ctx,body.draftId as string)),body.draftId as string),review=await readReview(ctx,tx,d);try{await current(ctx,tx,p,d);return {status:"ok",current:true,draft:d,draftDigest:digest(d),review};}catch{return {status:"ok",current:false,draft:{id:d.id,input:d.input,parentDraftId:d.parentDraftId},draftDigest:digest(d),review};}});}
export async function reviewMethodsDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["draftId","draftDigest","confirmedExactDraft","decision","rationale","expectedVersion","expectedRevision"])||typeof body.draftId!=="string"||!idPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!shaPattern.test(body.draftDigest)||body.confirmedExactDraft!==true||!["Reviewed","Hold","Reject"].includes(String(body.decision))||!reason(body.rationale))return fail("Separate exact Methods draft review required.","INVALID_OPERATION_REQUEST");
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),d=read(ctx,await tx.get(path(ctx,body.draftId as string)),body.draftId as string),prior=await readReview(ctx,tx,d);
 if(body.draftDigest!==digest(d))return fail("Exact draft digest mismatch.");if(body.decision==="Reviewed")await current(ctx,tx,p,d);
 if(prior){if(prior.decision!==body.decision||prior.rationale!==String(body.rationale).trim())return fail("Immutable review conflicts.");return {status:"reviewed",review:prior};}
 revision(p,body);const review={draftId:d.id,draftDigest:digest(d),projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,decision:body.decision,rationale:String(body.rationale).trim(),reviewedAt:now(),immutable:true,publicationReady:false};tx.create(reviewPath(ctx,d.id),review);return {status:"reviewed",review};});
}
export async function resolvePublicationMethodsDraft(ctx:Context,tx:WorkflowTransaction,id:string,draftDigest:string){
 if(!idPattern.test(id)||!shaPattern.test(draftDigest))return fail("Exact Methods selection required.","INVALID_OPERATION_REQUEST");
 const p=await project(ctx,tx),d=read(ctx,await tx.get(path(ctx,id)),id),r=await readReview(ctx,tx,d),head=await readPublicationDraftHead(ctx,tx,d.input.sectionId);
 if(digest(d)!==draftDigest||r?.decision!=="Reviewed"||head?.kind!=="Methods"||head.draftId!==id||head.draftDigest!==draftDigest)return fail("Current latest reviewed Methods draft required.");
 await current(ctx,tx,p,d);return {draft:d,draftDigest,reviewDigest:digest(r)};
}
