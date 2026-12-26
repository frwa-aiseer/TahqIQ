import {AiGatewayError,type AiGateway,type AiGatewayAttempt} from "./aiGateway";
import {exactGatewayOutput,gatewayBinding,prepareAiDisposition,parseAiDisposition,dispositionPath,type AiReceiptBinding,type AiDispositionRecord} from "./governedAiDisposition";
import {localProposalIdentity} from "./governedLocalProposalRecovery";
import {manuscriptSectionContracts} from "../lib/manuscriptSectionContracts";
import {resolveCurrentEmpiricalGap} from "./governedEmpiricalGapRoutes";
import {resolvePublicationSystematicDraft} from "./governedSystematicDraftRoutes";
import {resolveCurrentSystematicGap} from "./governedSystematicGapRoutes";
import {resolvePublicationQualitativeDraft} from "./governedQualitativeDraftRoutes";
import type {ProjectState} from "../types";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowTransaction,type WorkflowActorContext} from "./durableWorkflowOrchestrator";
import {publicationRoot,readPublicationDraftHead,setPublicationDraftHead,type DraftHead} from "./publicationDraftHeads";
import {validateTrustedTransitionIntegrity,assertTrustedBootstrap} from "./trustedTransitions";
import {resolvePublicationLiteratureDraft} from "./literatureRetrievalRoutes";
import {resolvePublicationResultDraft} from "./governedAnalysisRoutes";
import {resolvePublicationMethodsDraft} from "./governedMethodsRoutes";
type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Kind="Discussion"|"Conclusion"|"Abstract";
type BaseKind="Introduction"|"Methods"|"Results";
type DependencyKind=Kind|BaseKind;
const deps:Record<Kind,DependencyKind[]>={Discussion:["Introduction","Methods","Results"],Conclusion:["Discussion","Results"],Abstract:["Introduction","Methods","Results","Discussion","Conclusion"]};
const kindNames:Kind[]=["Discussion","Conclusion","Abstract"];
const wording={
 Discussion:"Author-selected interpretation boundary: the selected literature, protocol and result excerpts are compared for review only; correspondence does not establish causation or generalizability.",
 Conclusion:"Author-selected conclusion boundary: the selected reviewed wording does not establish claims beyond the supplied analysis or evidence.",
 Abstract:"Author-selected abstract boundary: this extractive draft summarizes the current reviewed sections only; no additional clinical, causal or generalizable claim is asserted."
};
// The exact author-approved boundary is itself the rendering version. Preserve the
// legacy clinical wording when reading existing receipts; new non-quantitative
// drafts are discipline-neutral. Quantitative local-writer proofs retain V1.
const neutralAbstractWording="Author-selected abstract boundary: this extractive draft summarizes the current reviewed sections only; no additional discipline-specific, causal or generalizable claim is asserted.";
const currentWording=(p:ProjectState,kind:Kind)=>kind==="Abstract"&&p.projectType!=="Original quantitative research"?neutralAbstractWording:wording[kind];
const validStoredWording=(kind:Kind,value:string)=>value===wording[kind]||(kind==="Abstract"&&value===neutralAbstractWording);
const fail=(s:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(s,code);};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>obj(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const text=(x:unknown,n=2000)=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
const reason=(x:unknown)=>text(x)&&String(x).trim().length>=8;
const shaPattern=/^[a-f0-9]{64}$/;
const idPattern=/^synthesisdraft-[a-f0-9]{48}$/;
const root=(ctx:Context)=>publicationRoot(ctx.projectId);
const path=(ctx:Context,id:string)=>root(ctx)+"/synthesisDrafts/"+id;
const reviewPath=(ctx:Context,id:string)=>root(ctx)+"/synthesisDraftReviews/"+id;
const store=(ctx:Context)=>ctx.store??fail("Durable synthesis store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
const normalize=(s:string)=>s.trim().toLowerCase().replace(/\s+/g," ");
function kindFor(title:string):DependencyKind|null{
 const n=normalize(title);
 if(n==="introduction")return "Introduction";
 if(["methods","materials and methods","methodology"].includes(n))return "Methods";
 if(["results","findings","qualitative findings","systematic findings"].includes(n))return "Results";
 return kindNames.find(k=>normalize(k)===n)||null;
}
async function project(ctx:Context,tx:WorkflowTransaction){
 const raw=await tx.get("projects/"+ctx.projectId);
 if(!obj(raw)||raw.id!==ctx.projectId||ctx.actor.role!=="Owner"||raw.ownerUid!==ctx.actor.uid||!obj(raw.members)||raw.members[ctx.actor.uid]!=="Owner"||!ctx.actor.email)return fail("Exact authenticated project owner required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;
 if(p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Current non-demo draft project with valid integrity required.");
 try{assertTrustedBootstrap(p);}catch{return fail("Legacy privileged approvals without trusted authority.");}
 if(!Array.isArray(p.sections)||p.sections.length>24)return fail("Bounded saved manuscript sections required.");
 return p;
}
function sectionFor(p:ProjectState,kind:DependencyKind){
 const matches=p.sections.filter(s=>kindFor(s.title)===kind);
 if(matches.length!==1||matches[0].isDemo||matches[0].isSynthetic)return fail("Exactly one real "+kind+" section is required.");
 return matches[0];
}
function revision(p:ProjectState,b:Record<string,unknown>){if(b.expectedVersion!==(p.version||1)||b.expectedRevision!==(p.trustedTransitionIntegrity?.revision||0))return fail("Project version/revision changed; reload.","OPERATION_IDENTITY_CONFLICT");}
type Basis={sectionId:string;kind:BaseKind|"Gap";draftId:string;draftDigest:string;reviewDigest:string;citations:unknown[];links:unknown[]};
type Excerpt={index:number;start:number;end:number;text:string;digest:string};
type Dependency={sectionId:string;title:string;kind:DependencyKind;draftId:string;draftDigest:string;reviewDigest:string;textDigest:string;origins:string[];limitations:string[];excerpts:Excerpt[];basis:Basis[]};
function excerpts(s:string){
 if(!text(s,60000))return fail("Reviewed source wording exceeds bounded synthesis input.");
 let offset=0,index=0;const found:Excerpt[]=[];
 for(const raw of s.split("\n\n")){
  const start=offset,end=start+raw.length;offset=end+2;
  if(raw.trim()&&raw.length<=4000)found.push({index:index++,start,end,text:raw,digest:digest(raw)});
 }
 if(!found.length||found.length>100)return fail("No bounded exact reviewed wording excerpts.");
 return found;
}
const safeEvidence=(e:any)=>({evidenceId:e.evidenceId,sourceId:e.sourceId,documentHash:e.documentHash,chunkHash:e.chunkHash,sourceLocation:e.sourceLocation,evidenceDigest:e.evidenceDigest,sourceCheckId:e.sourceCheckId,receiptDigest:e.receiptDigest,...(e.systematicProof?{systematicProof:e.systematicProof}:{})});
async function resolveDependency(ctx:Context,tx:WorkflowTransaction,p:ProjectState,kind:DependencyKind,timestamp:string,cache:Map<string,Dependency>):Promise<Dependency>{
 const s=sectionFor(p,kind),old=cache.get(s.id);if(old)return old;
 const h=await readPublicationDraftHead(ctx,tx,s.id);
 if(!h)return fail("Latest separately reviewed "+kind+" draft required.");
 let wording:string,limitations:string[],reviewDigest:string,origins:string[]=[],basis:Basis[]=[];
 if(kind==="Introduction"&&h.kind==="Literature"){
  const r=await resolvePublicationLiteratureDraft(ctx,tx,h.draftId,h.draftDigest,timestamp),d=r.draft;
  if(d.sectionId!==s.id)return fail("Introduction head belongs to other section.");
  wording=d.text;limitations=d.limitations;reviewDigest=r.reviewDigest;origins=["Reviewed literature claims; registry/evidence validity rechecked."];
  basis=[{sectionId:s.id,kind,draftId:h.draftId,draftDigest:h.draftDigest,reviewDigest,citations:d.citations.map(c=>({...c})),links:d.spans.map(x=>({claimId:x.claimId,claimDigest:x.claimDigest,claimProposalId:x.claimProposalId,citationLabels:x.citationLabels,directEvidence:x.directEvidence.map(safeEvidence),contextEvidence:x.contextEvidence.map(e=>({relationship:e.relationship,binding:safeEvidence(e.binding)}))}))}];
 }else if((kind==="Methods"||kind==="Results")&&h.kind===kind&&h.draftId.startsWith("sysdraft-")){
  const r=await resolvePublicationSystematicDraft(ctx,tx,h.draftId,h.draftDigest,timestamp),d=r.draft;
  if(d.assembly.sectionId!==s.id||d.assembly.kind!==kind)return fail("Systematic dependency belongs to another section.");
  wording=d.assembly.text;limitations=d.assembly.limitations;reviewDigest=r.reviewDigest;origins=d.assembly.origins;
  basis=[{sectionId:s.id,kind,draftId:h.draftId,draftDigest:h.draftDigest,reviewDigest,citations:d.assembly.citations,links:[d.assembly.links]}];
 }else if((kind==="Methods"||kind==="Results")&&h.kind===kind&&h.draftId.startsWith("qualdraft-")){
  const r=await resolvePublicationQualitativeDraft(ctx,tx,h.draftId,h.draftDigest),d=r.draft;
  if(d.assembly.sectionId!==s.id||d.assembly.kind!==kind)return fail("Qualitative dependency belongs to another section.");
  wording=d.assembly.text;limitations=d.assembly.limitations;reviewDigest=r.reviewDigest;origins=d.assembly.origins;
  basis=[{sectionId:s.id,kind,draftId:h.draftId,draftDigest:h.draftDigest,reviewDigest,citations:[],links:[d.assembly.links]}];
 }else if(kind==="Methods"&&h.kind==="Methods"){
  const r=await resolvePublicationMethodsDraft(ctx,tx,h.draftId,h.draftDigest),d=r.draft;
  if(d.assembly.sectionId!==s.id)return fail("Methods head belongs to other section.");
  wording=d.assembly.text;limitations=d.assembly.limitations;reviewDigest=r.reviewDigest;origins=["Reported/planned protocol, not verified as performed; "+d.assembly.links.analysis.dataKind+" computation, not independent study replication."];
  basis=[{sectionId:s.id,kind,draftId:h.draftId,draftDigest:h.draftDigest,reviewDigest,citations:[],links:[d.assembly.links]}];
 }else if(kind==="Results"&&h.kind==="Results"){
  const r=await resolvePublicationResultDraft(ctx,tx,h.draftId,h.draftDigest),d=r.draft;
  if(d.sectionId!==s.id)return fail("Results head belongs to other section.");
  wording=d.text;limitations=d.limitations;reviewDigest=r.reviewDigest;origins=d.links.map(l=>l.dataKind==="Synthetic"?"Synthetic input only; no real observations claimed.": "Researcher-deidentified supplied observations; collection provenance unverified.");
  if(d.links.some(l=>l.rawReplicateCount>0))origins.push("Bootstrap simulated resamples are not new observations.");
  basis=[{sectionId:s.id,kind,draftId:h.draftId,draftDigest:h.draftDigest,reviewDigest,citations:[],links:d.links.map(l=>({label:l.label,approvalId:l.approvalId,approvalDigest:l.approvalDigest,analysisId:l.analysisId,wordingDigest:l.wordingDigest,datasetHash:l.datasetHash,planHash:l.planHash,resultHash:l.resultHash,algorithmVersion:l.algorithmVersion,dataKind:l.dataKind,rawReplicateDigest:l.rawReplicateDigest,rawReplicateCount:l.rawReplicateCount}))}];
 }else if(kindNames.includes(kind as Kind)&&h.kind===kind){
  const r=await resolveCurrentSynthesis(ctx,tx,p,h.draftId,h.draftDigest,timestamp,cache),d=r.draft;
  if(d.sectionId!==s.id||d.kind!==kind)return fail("Downstream dependency head invalid.");
  wording=d.assembly.text;limitations=d.assembly.limitations;origins=d.assembly.origins;reviewDigest=r.reviewDigest;basis=d.assembly.basis;
 }else return fail("Wrong draft family for "+kind+"; prepare a new correctly governed revision.");
 const value:Dependency={sectionId:s.id,title:s.title,kind,draftId:h.draftId,draftDigest:h.draftDigest,reviewDigest,textDigest:digest(wording),origins:[...new Set(origins)],limitations:[...new Set(limitations)],excerpts:excerpts(wording),basis};
 cache.set(s.id,value);return value;
}
type Selection={sectionId:string;excerptIndex:number;excerptDigest:string};
async function candidates(ctx:Context,tx:WorkflowTransaction,p:ProjectState,kind:Kind,timestamp:string,cache=new Map<string,Dependency>()){
 const section=sectionFor(p,kind);
 if(section.state==="Locked"||section.status==="Approved")return fail("Exact unlocked downstream section required.");
 const list:Dependency[]=[];for(const k of deps[kind])list.push(await resolveDependency(ctx,tx,p,k,timestamp,cache));
 if(p.projectType==="Original qualitative research"){const links=list.flatMap(x=>x.basis).filter(b=>b.kind==="Methods"||b.kind==="Results").flatMap(b=>b.links) as any[];
  if(!links.length||links.some(x=>typeof x.qualitativeBinding!=="string")||new Set(links.map(x=>x.qualitativeBinding)).size!==1)return fail("Qualitative Methods and Findings must share the exact reviewed question, protocol and coding receipt.");}
 if(p.projectType==="Systematic review"){const links=list.flatMap(x=>x.basis).filter(b=>b.kind==="Methods"||b.kind==="Results").flatMap(b=>b.links) as any[];
  if(!links.length||links.some(x=>typeof x.systematicBinding!=="string")||new Set(links.map(x=>x.systematicBinding)).size!==1)return fail("Systematic Methods and Findings must share the exact current review cohort, stage and resolution.");
 }
 return {section,list};
}
function dedupBasis(list:Dependency[]){const m=new Map<string,Basis>();for(const d of list)for(const b of d.basis){const old=m.get(b.sectionId);if(old&&digest(old)!==digest(b))return fail("Conflicting transitive source dependency.");m.set(b.sectionId,b);}return [...m.values()].sort((a,b)=>a.sectionId.localeCompare(b.sectionId));}
async function assemble(ctx:Context,tx:WorkflowTransaction,p:ProjectState,kind:Kind,selected:Selection[],timestamp:string,cache=new Map<string,Dependency>(),authorChoice=currentWording(p,kind)){
 if(!validStoredWording(kind,authorChoice))return fail("Unknown downstream rendering boundary.");
 const {section,list}=await candidates(ctx,tx,p,kind,timestamp,cache);
 if(selected.length!==list.length||new Set(selected.map(s=>s.sectionId)).size!==list.length)return fail("Select exactly one reviewed excerpt for every required section.");
 const blocks=list.map(dep=>{
  const selection=selected.find(x=>x.sectionId===dep.sectionId);const excerpt=dep.excerpts.find(e=>e.index===selection?.excerptIndex);
  if(!excerpt||excerpt.digest!==selection?.excerptDigest)return fail("Exact reviewed selected excerpt changed or invalid.");
  if(p.projectType==="Systematic review"&&dep.kind==="Results"&&!excerpt.text.startsWith("Researcher-approved exact finding:"))return fail("Select an exact evidence-linked finding from the reviewed Results section.");
  return {sectionId:dep.sectionId,title:dep.title,kind:dep.kind,draftId:dep.draftId,draftDigest:dep.draftDigest,reviewDigest:dep.reviewDigest,sourceTextDigest:dep.textDigest,excerptIndex:excerpt.index,start:excerpt.start,end:excerpt.end,excerptDigest:excerpt.digest,exactText:excerpt.text};
 });
 const origins=[...new Set(list.flatMap(x=>x.origins))],limitations=[...new Set([...list.flatMap(d=>d.limitations),"Extractive author-selected draft, not an independent synthesis, causal inference, scientific validation or publication approval."])];
 const basis=dedupBasis(list),extra:string[]=[];
 if(p.projectType==="Systematic review"&&kind==="Discussion"){
  const {receipt:g,receiptDigest}=await resolveCurrentSystematicGap(ctx,tx,p,timestamp);
  const systematicBasis=basis.filter(b=>b.kind==="Methods"||b.kind==="Results").flatMap(b=>b.links) as any[];
  if(systematicBasis.some(x=>x.systematicBinding!==g.assembly.systematicBinding))return fail("Scientific gap does not match current systematic manuscript cohort.");
  extra.push("Author-reviewed scientific gap and limitations (gap-scoped citations):",g.assembly.wording);
  limitations.push(...g.assembly.limitations);
  basis.push({sectionId:"gap-"+g.id,kind:"Gap",draftId:g.id,draftDigest:receiptDigest,reviewDigest:receiptDigest,citations:g.assembly.citations,links:[{systematicBinding:g.assembly.systematicBinding,reviewId:g.assembly.reviewId,stageDigest:g.assembly.stageDigest,resolutionDigest:g.assembly.resolutionDigest,decision:g.assembly.decision,claims:g.assembly.claims}]});
  basis.sort((a,b)=>a.sectionId.localeCompare(b.sectionId));
 }
 if(p.projectType==="Original quantitative research"&&kind==="Discussion"){
  const g=await resolveCurrentEmpiricalGap(ctx,tx,p,timestamp);if(g){extra.push(g.receipt.assembly.wording);limitations.push(...g.receipt.assembly.limitations);basis.push({sectionId:"gap-"+g.receipt.id,kind:"Gap",draftId:g.receipt.id,draftDigest:g.receiptDigest,reviewDigest:g.receiptDigest,citations:[],links:[g.receipt.assembly]});basis.sort((a,b)=>a.sectionId.localeCompare(b.sectionId));}
 }
 const body=[authorChoice,...origins,...blocks.flatMap(b=>["Exact reviewed wording from "+b.title+" (source-section scoped citations/results, not new assertions):",b.exactText]),...extra,"Limitations:",...limitations].join("\n\n");
 const result={sectionId:section.id,sectionTitle:section.title,sectionVersion:section.version,kind,text:body,blocks,origins,limitations,basis};
 if(Buffer.byteLength(JSON.stringify(result),"utf8")>250000)return fail("Bounded downstream draft exceeded; revise shorter verified source sections.");
 return result;
}
type Draft={localDiscussionWriter?:DiscussionWriterProof;localDownstreamWriter?:DiscussionWriterProof;id:string;projectId:string;actorUid:string;actorEmail:string;kind:Kind;sectionId:string;createdAt:string;parentDraftId:string|null;selections:Selection[];assembly:Awaited<ReturnType<typeof assemble>>;confirmationDigest:string;authorChoice:string;confirmationRationale:string;state:"Extractive draft only"};
function read(ctx:Context,raw:unknown,id:string){
 if(!obj(raw)||raw.immutable!==true||!obj(raw.draft)||raw.draftDigest!==digest(raw.draft))return fail("Immutable downstream draft missing or invalid.");
 const d=raw.draft as unknown as Draft;
 if(d.id!==id||d.projectId!==ctx.projectId||d.actorUid!==ctx.actor.uid||d.actorEmail!==ctx.actor.email||!kindNames.includes(d.kind)||!validStoredWording(d.kind,d.authorChoice)||d.confirmationDigest!==digest(d.assembly)||d.state!=="Extractive draft only"||!reason(d.confirmationRationale)||d.sectionId!==d.assembly.sectionId)return fail("Downstream draft provenance invalid.");
 return d;
}
async function getReview(ctx:Context,tx:WorkflowTransaction,d:Draft){const r=await tx.get(reviewPath(ctx,d.id));if(r===null)return null;if(!obj(r)||r.draftId!==d.id||r.projectId!==ctx.projectId||r.actorUid!==ctx.actor.uid||r.actorEmail!==ctx.actor.email||r.draftDigest!==digest(d)||r.immutable!==true||r.publicationReady!==false||!["Reviewed","Hold","Reject"].includes(String(r.decision)))return fail("Immutable downstream review invalid.");return r;}
async function validateCurrent(ctx:Context,tx:WorkflowTransaction,p:ProjectState,d:Draft,timestamp:string,cache=new Map<string,Dependency>()){
 const head=await readPublicationDraftHead(ctx,tx,d.sectionId);
 if(head?.kind!==d.kind||head.draftId!==d.id||head.draftDigest!==digest(d))return fail("Downstream draft superseded.");
 const a=await assemble(ctx,tx,p,d.kind,d.selections,timestamp,cache,d.authorChoice);
 if(digest(a)!==d.confirmationDigest)return fail("Current reviewed dependency, section or exact excerpt changed; a new reviewed revision is required.");
 if(d.localDiscussionWriter||d.localDownstreamWriter){if(p.dataSensitivity!=="Public"||p.projectType!=="Original quantitative research"||!!d.localDiscussionWriter!==(d.kind==="Discussion")||!!d.localDownstreamWriter!==(d.kind!=="Discussion"))return fail("Public quantitative downstream model provenance is no longer current.");await verifyDiscussionUse(ctx,tx,d,a);}
}
async function resolveCurrentSynthesis(ctx:Context,tx:WorkflowTransaction,p:ProjectState,id:string,expectedDigest:string,timestamp:string,cache=new Map<string,Dependency>()){
 if(!idPattern.test(id)||!shaPattern.test(expectedDigest))return fail("Exact downstream draft ID/digest required.","INVALID_OPERATION_REQUEST");
 const d=read(ctx,await tx.get(path(ctx,id)),id),r=await getReview(ctx,tx,d);
 if(digest(d)!==expectedDigest||r?.decision!=="Reviewed")return fail("Latest separately reviewed downstream draft required.");
 await validateCurrent(ctx,tx,p,d,timestamp,cache);
 return {draft:d,draftDigest:expectedDigest,reviewDigest:digest(r)};
}
const getKind=(v:unknown)=>kindNames.includes(v as Kind)?v as Kind:fail("Discussion, Conclusion or Abstract required.","INVALID_OPERATION_REQUEST");
function selections(v:unknown):Selection[]{
 if(!Array.isArray(v)||v.length<1||v.length>5||v.some(s=>!exact(s,["sectionId","excerptIndex","excerptDigest"])||!text(s.sectionId,200)||!Number.isSafeInteger(s.excerptIndex)||Number(s.excerptIndex)<0||typeof s.excerptDigest!=="string"||!shaPattern.test(s.excerptDigest)))return fail("Exact bounded excerpt selections required.","INVALID_OPERATION_REQUEST");
 return v as Selection[];
}
export async function listSynthesisInputs(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["kind"]))return fail("Exact downstream section kind required.","INVALID_OPERATION_REQUEST");const kind=getKind(body.kind);
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),{section,list}=await candidates(ctx,tx,p,kind,now()),latestHead=await readPublicationDraftHead(ctx,tx,section.id);
 return {status:"inputs",kind,localDiscussionAvailable:kind==="Discussion"&&p.projectType==="Original quantitative research"&&p.dataSensitivity==="Public",localWriterAvailable:p.projectType==="Original quantitative research"&&p.dataSensitivity==="Public",localWriterSource:writerConfigs[kind].source,systematic:p.projectType==="Systematic review",sectionId:section.id,latestHead,authorChoice:currentWording(p,kind),dependencies:list.map(({basis:_,...x})=>x),projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};});
}
export async function previewSynthesis(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["kind","selections"]))return fail("Exact reviewed excerpt IDs only.","INVALID_OPERATION_REQUEST");const kind=getKind(body.kind),selected=selections(body.selections);
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),assembly=await assemble(ctx,tx,p,kind,selected,now()),latestHead=await readPublicationDraftHead(ctx,tx,assembly.sectionId);return {status:"preview",assembly,inputDigest:digest(assembly),latestHead,authorChoice:currentWording(p,kind),projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};});
}
export async function createSynthesisDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 const baseKeys=["kind","selections","inputDigest","authorChoice","confirmedExactDraft","confirmedNoNewFindings","rationale","draftKey","parentDraftId","expectedVersion","expectedRevision"],ai=exact(body,[...baseKeys,"writerProposalId","writerProposalDigest"]);
 if((!ai&&!exact(body,baseKeys))||ai&&(typeof body.writerProposalId!=="string"||!writerId.test(body.writerProposalId)||typeof body.writerProposalDigest!=="string"||!shaPattern.test(body.writerProposalDigest))||typeof body.inputDigest!=="string"||!shaPattern.test(body.inputDigest)||body.confirmedExactDraft!==true||body.confirmedNoNewFindings!==true||!reason(body.rationale)||typeof body.draftKey!=="string"||!/^[A-Za-z0-9_-]{8,100}$/.test(body.draftKey)||!(body.parentDraftId===null||typeof body.parentDraftId==="string"&&/^(synthesisdraft|draft)-[a-f0-9]{48}$/.test(body.parentDraftId)))return fail("Exact author-selected source wording and limitation confirmation required.","INVALID_OPERATION_REQUEST");
 const kind=getKind(body.kind),selected=selections(body.selections);
 const id="synthesisdraft-"+digest({project:ctx.projectId,actor:ctx.actor.uid,key:body.draftKey}).slice(0,48);
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),existing=await tx.get(path(ctx,id)),prior=existing?read(ctx,existing,id):null;
 const choice=prior?.authorChoice??currentWording(p,kind);
 if(body.authorChoice!==choice||prior&&prior.kind!==kind)return fail("Only the exact disclosed non-empirical interpretation boundary may be selected.","INVALID_OPERATION_REQUEST");
 const a=await assemble(ctx,tx,p,kind,selected,now(),new Map<string,Dependency>(),choice),head=await readPublicationDraftHead(ctx,tx,a.sectionId);
 if(digest(a)!==body.inputDigest)return fail("Exact preview or source dependency changed.");
 if(prior){const d=prior;if(d.confirmationDigest!==body.inputDigest||d.confirmationRationale!==String(body.rationale).trim()||d.parentDraftId!==body.parentDraftId||digest(d.selections)!==digest(selected)||!!(d.localDiscussionWriter||d.localDownstreamWriter)!==ai||ai&&((d.localDiscussionWriter||d.localDownstreamWriter)?.proposalId!==body.writerProposalId||(d.localDiscussionWriter||d.localDownstreamWriter)?.proposalDigest!==body.writerProposalDigest))return fail("Conflicting downstream draft key.","OPERATION_IDENTITY_CONFLICT");await validateCurrent(ctx,tx,p,d,now());return {status:"drafted",draft:d,draftDigest:digest(d),projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,replayed:true};}
 revision(p,body);
 if(head?(![kind,"Literature"].includes(head.kind)||body.parentDraftId!==head.draftId):body.parentDraftId!==null)return fail("Explicit latest draft parent required.");
 if(head?.kind===kind){const old=read(ctx,await tx.get(path(ctx,head.draftId)),head.draftId);if(!await getReview(ctx,tx,old))return fail("Review or hold previous draft before revision.");}
 if(head?.kind==="Literature"){const raw=await tx.get(root(ctx)+"/manuscriptDrafts/"+head.draftId);if(!obj(raw)||raw.immutable!==true||!obj(raw.draft)||digest(raw.draft)!==head.draftDigest||raw.draft.sectionId!==a.sectionId||raw.draft.projectId!==ctx.projectId||raw.draft.actorUid!==ctx.actor.uid)return fail("Legacy literature draft origin not provable.");}
 const createdAt=now(),writerProof=ai?await authorizeDiscussionUse(ctx,tx,String(body.writerProposalId),String(body.writerProposalDigest),id,body.parentDraftId as string|null,selected,a,createdAt):undefined;
 const d:Draft={...(writerProof?(kind==="Discussion"?{localDiscussionWriter:writerProof}:{localDownstreamWriter:writerProof}):{}),id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,kind,sectionId:a.sectionId,createdAt,parentDraftId:body.parentDraftId as string|null,selections:selected,assembly:a,confirmationDigest:digest(a),authorChoice:choice,confirmationRationale:String(body.rationale).trim(),state:"Extractive draft only"};
 if(writerProof){const use={projectId:ctx.projectId,actorUid:ctx.actor.uid,proposalId:writerProof.proposalId,proposalDigest:writerProof.proposalDigest,draftId:id,draftDigest:digest(d),proofDigest:digest(writerProof),scientificApproval:false};tx.create(writerPath(ctx,writerProof.proposalId,kind)+"/decisions/use",{use,useDigest:digest(use),immutable:true});}
 tx.create(path(ctx,id),{draft:d,draftDigest:digest(d),immutable:true});setPublicationDraftHead(ctx,tx,a.sectionId,kind,id,digest(d),d.createdAt,head);return {status:"drafted",draft:d,draftDigest:digest(d),projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,replayed:false};});
}
export async function inspectSynthesisDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["draftId"])||typeof body.draftId!=="string"||!idPattern.test(body.draftId))return fail("Exact downstream draft ID required.","INVALID_OPERATION_REQUEST");
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),d=read(ctx,await tx.get(path(ctx,body.draftId as string)),body.draftId as string),review=await getReview(ctx,tx,d);try{await validateCurrent(ctx,tx,p,d,now());return {status:"ok",current:true,draft:d,draftDigest:digest(d),review,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};}catch{return {status:"ok",current:false,draft:{id:d.id,kind:d.kind,sectionId:d.sectionId,parentDraftId:d.parentDraftId},draftDigest:digest(d),review,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};}});
}
export async function reviewSynthesisDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["draftId","draftDigest","confirmedExactDraft","decision","rationale","expectedVersion","expectedRevision"])||typeof body.draftId!=="string"||!idPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!shaPattern.test(body.draftDigest)||body.confirmedExactDraft!==true||!["Reviewed","Hold","Reject"].includes(String(body.decision))||!reason(body.rationale))return fail("Separately review exact downstream draft and provenance.","INVALID_OPERATION_REQUEST");
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),d=read(ctx,await tx.get(path(ctx,body.draftId as string)),body.draftId as string),prior=await getReview(ctx,tx,d);if(body.draftDigest!==digest(d))return fail("Exact draft digest mismatch.");if(body.decision==="Reviewed")await validateCurrent(ctx,tx,p,d,now());
 if(prior){if(prior.decision!==body.decision||prior.rationale!==String(body.rationale).trim())return fail("Immutable downstream review conflict.");return {status:"reviewed",review:prior};}
 revision(p,body);const review={draftId:d.id,draftDigest:digest(d),projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,decision:body.decision,rationale:String(body.rationale).trim(),reviewedAt:now(),immutable:true,publicationReady:false};tx.create(reviewPath(ctx,d.id),review);return {status:"reviewed",review};});
}
export async function resolvePublicationSynthesisDraft(ctx:Context,tx:WorkflowTransaction,id:string,expectedDigest:string,timestamp:string){
 const p=await project(ctx,tx);return resolveCurrentSynthesis(ctx,tx,p,id,expectedDigest,timestamp);
}

// Evidence-constrained downstream writers: one exact reviewed source excerpt, owner selects all other inputs.
// Discussion's original schema, collection, snapshot and proof version stay byte-compatible.
const writerId=/^writer-[a-f0-9]{48}$/;
const writerConfigs={
 Discussion:{source:"Introduction",key:"selectedIntroductionKey",prefix:"i",prompt:"local-discussion-framing-v1",schema:"local-discussion-key-v1",domain:"discussion-framing",recovery:"discussion-writer",collection:"localDiscussionProposals",version:"local-discussion-use-v1",instruction:'Select one supplied Introduction excerpt that best frames the approved method and result context. Do not make a factual claim, copy text, infer causality or add a reference. Return exactly JSON {"selectedIntroductionKey":"i1"} using one supplied key only.'},
 Conclusion:{source:"Discussion",key:"selectedDiscussionKey",prefix:"d",prompt:"local-conclusion-framing-v1",schema:"local-conclusion-key-v1",domain:"conclusion-framing",recovery:"conclusion-writer",collection:"localConclusionProposals",version:"local-conclusion-use-v1",instruction:'Select one supplied exact reviewed Discussion excerpt to accompany the owner-selected reviewed Results in the Conclusion. Prefer the excerpt that complements the result without repeating the same wording. Do not create an interpretation, factual claim, citation or causal statement. Return exactly JSON {"selectedDiscussionKey":"d1"} using one supplied key only.'},
 Abstract:{source:"Introduction",key:"selectedIntroductionKey",prefix:"i",prompt:"local-abstract-framing-v1",schema:"local-abstract-key-v1",domain:"abstract-framing",recovery:"abstract-writer",collection:"localAbstractProposals",version:"local-abstract-use-v1",instruction:'Select one supplied exact reviewed Introduction excerpt as background for the approved Methods, Results, Discussion and Conclusion excerpts. Do not summarize with new words, facts, citations, numbers or causal claims. Return exactly JSON {"selectedIntroductionKey":"i1"} using one supplied key only.'},
} as const;
const writerPath=(c:Context,id:string,kind:Kind="Discussion")=>root(c)+"/"+writerConfigs[kind].collection+"/"+id;
const writerArtifact=(b:any)=>"approved-"+String(b.kind).toLowerCase()+"-context:"+digest({kind:b.kind,contextSelections:b.contextSelections,expectedVersion:b.expectedVersion,expectedRevision:b.expectedRevision});
export function validateDownstreamWriterKey(kind:Kind,value:unknown,keys:string[]):Record<string,string>{const field=writerConfigs[kind].key;if(!exact(value,[field])||typeof value[field]!=="string"||!keys.includes(String(value[field])))return fail("Only one exact current reviewed source excerpt key is allowed; no scientific prose.","INVALID_OPERATION_REQUEST");return {[field]:String(value[field])};}
export function validateDiscussionWriterKey(value:unknown,keys:string[]){return validateDownstreamWriterKey("Discussion",value,keys) as {selectedIntroductionKey:string};}
export function isDownstreamWriterSchema(schema:string){return Object.values(writerConfigs).some(c=>c.schema===schema);}
export function assertDiscussionWriterConsent(p:Record<string,any>,a:AiGatewayAttempt,b:any){if(a.agentId!=="section-writer")return;const kind=kindNames.find(k=>k===b?.kind);if(!kind||a.responseSchemaId!==writerConfigs[kind].schema||a.promptVersion!==writerConfigs[kind].prompt||b?.confirmedLocalProcessing!==true||p.projectType!=="Original quantitative research"||p.dataSensitivity!=="Public"||p.isDemoProject||p.submissionState==="Submission Ready"||a.provider!=="local-general-llm"||a.sensitivity!=="Public"||a.includesRawUploads||a.inputArtifactIds.length!==1||a.inputArtifactIds[0]!==writerArtifact(b)||(p.version||1)!==b.expectedVersion||(p.trustedTransitionIntegrity?.revision||0)!==b.expectedRevision||!validateTrustedTransitionIntegrity(p as ProjectState).valid)throw Error("Exact current Public quantitative downstream context and explicit local processing consent required.");}
async function writerInputs(c:Context,t:WorkflowTransaction,context:Selection[],kind:Kind="Discussion"){const p=await project(c,t);if(p.projectType!=="Original quantitative research"||p.dataSensitivity!=="Public")return fail("Local downstream writer limited to Public quantitative reviewed manuscript wording; manual drafting remains available.");
 const cfg=writerConfigs[kind],{section,list}=await candidates(c,t,p,kind,new Date().toISOString()),source=list.find(d=>d.kind===cfg.source)!,contextDeps=list.filter(d=>d.kind!==cfg.source),head=await readPublicationDraftHead(c,t,section.id);
 if(!source||context.length!==contextDeps.length||new Set(context.map(x=>x.sectionId)).size!==contextDeps.length||context.some(x=>!contextDeps.some(d=>d.sectionId===x.sectionId&&d.excerpts.some(e=>e.index===x.excerptIndex&&e.digest===x.excerptDigest))))return fail("Exact reviewed context excerpts required from every other prerequisite section.");
 // Conclusion chooses only literal already-reviewed Discussion blocks from Introduction/Results, not labels, protocol-only, origin or limitation boilerplate. Source dependency was fully revalidated above.
 let eligible=source.excerpts.filter(e=>e.text.length<=500);if(kind==="Conclusion"){const ds=read(c,await t.get(path(c,source.draftId)),source.draftId);if(digest(ds)!==source.draftDigest||ds.kind!=="Discussion")return fail("Exact current reviewed Discussion source required.");const textAllowed=new Set(ds.assembly.blocks.filter(b=>b.kind==="Introduction"||b.kind==="Results").map(b=>b.exactText));eligible=eligible.filter(e=>textAllowed.has(e.text));}
 const allowed=eligible.slice(0,4).map((e,i)=>({key:cfg.prefix+(i+1),text:e.text,selection:{sectionId:source.sectionId,excerptIndex:e.index,excerptDigest:e.digest}}));if(allowed.length<2)return fail("At least two bounded current reviewed source excerpts required; manual selection remains available.");
 const selectedContext=contextDeps.map(d=>{const x=context.find(s=>s.sectionId===d.sectionId)!,e=d.excerpts.find(e=>e.index===x.excerptIndex)!;return {kind:d.kind,text:e.text};});
 if(selectedContext.some(e=>e.text.length>700)||Buffer.byteLength(JSON.stringify({allowed,context:selectedContext}),"utf8")>3800)return fail("Reviewed excerpts exceed local proposal bounds; choose shorter exact wording.");
 const contract=manuscriptSectionContracts.get(kind),required=kind==="Discussion"?["approvedResults","verifiedLiterature"]:kind==="Conclusion"?["approvedInterpretation","approvedResults"]:["approvedRelevantSections","approvedResults"];if(contract.outputStatus!=="AI Suggested—Needs Researcher Review"||required.some(a=>!contract.requiredInputs.some(x=>x.artifact===a)))return fail("Current downstream SectionContract unavailable.");
 const snapshot={kind,sectionId:section.id,contextSelections:context,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,headDigest:digest(head??null),dependenciesDigest:digest(list),allowedDigest:digest(allowed),contractDigest:digest(contract)};
 return {p,snapshot,allowed,selectedContext};}
type WriterSnapshot=Awaited<ReturnType<typeof writerInputs>>["snapshot"];
type WriterCandidate=ReturnType<typeof validateDownstreamWriterKey>;
async function writerAssembly(c:Context,t:WorkflowTransaction,s:WriterSnapshot,raw:unknown){const i=await writerInputs(c,t,s.contextSelections,s.kind);if(digest(i.snapshot)!==digest(s))return fail("Current reviewed downstream sources or draft head changed.");const cfg=writerConfigs[s.kind],candidate=validateDownstreamWriterKey(s.kind,raw,i.allowed.map(x=>x.key)),selected=[i.allowed.find(x=>x.key===candidate[cfg.key])!.selection,...s.contextSelections];const assembly=await assemble(c,t,i.p,s.kind,selected,new Date().toISOString());return {selections:selected,assembly};}
export async function generateDiscussionWriter(c:Context,b:unknown,makeGateway:()=>Promise<AiGateway>,kind:Kind="Discussion"){const cfg=writerConfigs[kind];if(!exact(b,["kind","contextSelections","requestKey","confirmedLocalProcessing","expectedVersion","expectedRevision"])||b.kind!==kind||b.confirmedLocalProcessing!==true||typeof b.requestKey!=="string"||! /^[A-Za-z0-9_-]{8,100}$/.test(b.requestKey))return fail("Exact reviewed Methods/Results, current version and local-only consent required.","INVALID_OPERATION_REQUEST");const context=selections(b.contextSelections),{id,base}=localProposalIdentity(c,cfg.recovery,b.requestKey);
 const i=await store(c).transaction(async t=>{const i=await writerInputs(c,t,context,kind);revision(i.p,b);if(await t.get(base)!==null||await t.get(base+"/decisions/claim")!==null)return fail("Already claimed; inspect exact receipt, no automatic retry.","OPERATION_IDENTITY_CONFLICT");t.create(base+"/decisions/claim",{id,projectId:c.projectId,actorUid:c.actor.uid,snapshotDigest:digest(i.snapshot),claimedAt:new Date().toISOString()});return i;});
 let candidate:WriterCandidate|null=null,binding:AiReceiptBinding|null=null,model:string|null=null,failure="Local downstream framing failed safely; no fallback.";
 try{const gateway=await makeGateway(),keys=i.allowed.map(x=>x.key),contents=JSON.stringify({kind:cfg.domain,allowed:i.allowed.map(({key,text})=>({key,text})),context:i.selectedContext}),systemInstruction=cfg.instruction;const g=await gateway.execute({projectId:c.projectId,actor:c.actor,agentId:"section-writer",feature:kind+"Writer",section:kind,promptVersion:cfg.prompt,responseSchemaId:cfg.schema,responseSchema:{type:"object",required:[cfg.key],properties:{[cfg.key]:{type:"string",enum:keys}},additionalProperties:false},systemInstruction,contents,temperature:0,inputArtifacts:[{id:writerArtifact(b),type:"approvedProjectFacts"}],privacy:{sensitivity:"Public",includesRawUploads:false,permittedProviders:["local-general-llm"],preferredTier:"MAIN"},budget:{estimatedInputTokens:Math.ceil((contents.length+systemInstruction.length)/4),maxOutputTokens:128,loopId:id,loopIteration:1,premiumReview:false},validateResponse:raw=>{try{return {valid:true as const,value:validateDownstreamWriterKey(kind,JSON.parse(raw),keys)};}catch{return {valid:false as const,errors:["Invalid exact reviewed source key."]};}}});binding=gatewayBinding(g)??null;if(!binding||g.provider!=="local-general-llm")return fail("Exact durable local model receipt required.");candidate=g.outputArtifact.data;model=g.model;}catch(e){const code=e instanceof AiGatewayError?e.code:"";failure=code==="PROVIDER_NOT_CONFIGURED"?"Local model Not Configured; no proposal generated.":["SCHEMA_VALIDATION_FAILED","INVALID_PROVIDER_RESPONSE"].includes(code)?"Invalid exact-key model output; no proposal accepted.":failure;}
 return store(c).transaction(async t=>{await project(c,t);const claim=await t.get(base+"/decisions/claim");if(!obj(claim)||claim.id!==id||claim.projectId!==c.projectId||claim.actorUid!==c.actor.uid||claim.snapshotDigest!==digest(i.snapshot)||await t.get(base)!==null)return fail("Exact unique claim required.");let proposed:Awaited<ReturnType<typeof writerAssembly>>|null=null;if(candidate&&binding){try{proposed=await writerAssembly(c,t,i.snapshot,candidate);}catch{failure="Current reviewed dependencies changed; proposal withheld.";}if(proposed&&digest(await exactGatewayOutput(t,c.projectId,c.actor.uid,binding,"section-writer"))!==digest(candidate))return fail("Exact model output mismatch.");}const success=!!candidate&&!!binding&&!!proposed,record={id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email,snapshot:i.snapshot,state:success?"Proposed":"Failed",candidate:success?candidate:null,binding:success?binding:null,model:success?model:null,proposed:success?proposed:null,failure:success?null:failure,scientificApproval:false,sourceMutation:false,createdAt:new Date().toISOString()};const proposalDigest=digest(record);t.create(base,{record,proposalDigest,immutable:true});return {status:success?"proposed":"failed",id,proposalDigest,proposed:record.proposed,model:record.model,failure:record.failure,scientificApproval:false,sourceMutation:false};});}
async function loadWriter(c:Context,t:WorkflowTransaction,id:string,kind:Kind="Discussion"){if(!writerId.test(id))return fail("Exact Discussion proposal ID required.","INVALID_OPERATION_REQUEST");const raw=await t.get(writerPath(c,id,kind));if(!obj(raw)||raw.immutable!==true||!obj(raw.record)||raw.proposalDigest!==digest(raw.record))return fail("Exact immutable Discussion proposal required.");const r=raw.record as any;if(r.id!==id||r.projectId!==c.projectId||r.actorUid!==c.actor.uid||r.actorEmail!==c.actor.email||r.snapshot?.kind!==kind||r.scientificApproval!==false||r.sourceMutation!==false)return fail("Exact Discussion proposal scope invalid.");return {r,proposalDigest:String(raw.proposalDigest)};}
async function checkWriter(c:Context,t:WorkflowTransaction,r:any){if(r.state!=="Proposed"||!r.proposed||!r.binding||digest(await exactGatewayOutput(t,c.projectId,c.actor.uid,r.binding,"section-writer"))!==digest(r.candidate)||digest(await writerAssembly(c,t,r.snapshot,r.candidate))!==digest(r.proposed))return fail("Exact current Discussion proposal unavailable.");}
export async function inspectDiscussionWriter(c:Context,b:unknown,kind:Kind="Discussion"){if(!exact(b,["id"])||typeof b.id!=="string")return fail("Exact Discussion proposal ID required.","INVALID_OPERATION_REQUEST");return store(c).transaction(async t=>{await project(c,t);const {r,proposalDigest}=await loadWriter(c,t,String(b.id),kind),review=await t.get(writerPath(c,r.id,kind)+"/decisions/review"),use=await readDiscussionUse(c,t,r.id,kind);let current=false;try{if(use){const d=read(c,await t.get(path(c,use.draftId)),use.draftId);await validateCurrent(c,t,await project(c,t),d,new Date().toISOString());}else await checkWriter(c,t,r);current=true;}catch{}return {status:"ok",id:r.id,proposalDigest,current,state:use?"Consumed":r.state,proposed:current&&!use?r.proposed:null,model:r.model,failure:r.failure,decision:obj(review)?review.decision:null,usedDraftId:use?.draftId??null,scientificApproval:false,sourceMutation:false};});}
export async function decideDiscussionWriter(c:Context,b:unknown,kind:Kind="Discussion"){if(!exact(b,["id","proposalDigest","decision","confirmedFramingOnly","rationale"])||typeof b.id!=="string"||typeof b.proposalDigest!=="string"||!shaPattern.test(b.proposalDigest)||!["Accepted","Rejected"].includes(String(b.decision))||b.confirmedFramingOnly!==true||!reason(b.rationale))return fail("Separate exact framing-only human disposition required.","INVALID_OPERATION_REQUEST");return store(c).transaction(async t=>{await project(c,t);const {r,proposalDigest}=await loadWriter(c,t,String(b.id),kind),base=writerPath(c,r.id,kind);if(proposalDigest!==b.proposalDigest||await t.get(base+"/decisions/review")!==null)return fail("Exact undecided proposal required.");await checkWriter(c,t,r);const review={id:r.id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,proposalDigest,decision:b.decision as "Accepted"|"Rejected",rationale:String(b.rationale).trim(),reviewedAt:new Date().toISOString(),scientificApproval:false,sourceMutation:false};const d=await prepareAiDisposition(t,{...r.binding,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,domain:writerConfigs[kind].domain,domainId:r.id,proposalDigest,humanDecisionDigest:digest(review),decision:review.decision,decidedAt:review.reviewedAt,scientificApproval:false},"section-writer",digest(r.candidate));t.create(base+"/decisions/review",review);t.create(d.path,d.value);return {status:"disposed",id:r.id,decision:review.decision,scientificApproval:false,sourceMutation:false};});}
export type DiscussionWriterProof={version:typeof writerConfigs[Kind]["version"];proposalId:string;proposalDigest:string;acceptanceDigest:string;dispositionDigest:string;sourceSnapshotDigest:string;draftId:string;parentDraftId:string|null;assemblyDigest:string;gateway:{traceId:string;eventId:string;artifactId:string;artifactDigest:string;requestDigest:string;eventDigest:string;model:string;provider:"local-general-llm";promptVersion:string;responseSchemaId:string;usage:{promptTokens:number;outputTokens:number;totalTokens:number}};usedAt:string;scientificApproval:false};
async function readDiscussionUse(c:Context,t:WorkflowTransaction,id:string,kind:Kind="Discussion"){const raw=await t.get(writerPath(c,id,kind)+"/decisions/use");if(raw===null)return null;if(!obj(raw)||raw.immutable!==true||!obj(raw.use)||raw.useDigest!==digest(raw.use)||raw.use.projectId!==c.projectId||raw.use.actorUid!==c.actor.uid||raw.use.proposalId!==id||typeof raw.use.draftId!=="string"||!idPattern.test(raw.use.draftId)||raw.use.scientificApproval!==false)return fail("Exact Discussion use receipt invalid.");return raw.use as {draftId:string;draftDigest:string;proposalDigest:string;proofDigest:string};}
async function acceptedDiscussionProof(c:Context,t:WorkflowTransaction,r:any,proposalDigest:string,draftId:string,parentDraftId:string|null,selected:Selection[],a:Draft["assembly"],usedAt:string):Promise<DiscussionWriterProof>{const kind=a.kind,cfg=writerConfigs[kind];if(r.state!=="Proposed"||r.snapshot?.kind!==kind||digest(r.proposed?.assembly)!==digest(a)||digest(r.proposed?.selections)!==digest(selected)||!r.binding||digest(await exactGatewayOutput(t,c.projectId,c.actor.uid,r.binding,"section-writer"))!==digest(r.candidate))return fail("Exact model-selected Discussion assembly required.");const review=await t.get(writerPath(c,r.id,kind)+"/decisions/review"),d=parseAiDisposition(await t.get(dispositionPath(c.projectId,r.binding.traceId)));if(!obj(review)||review.id!==r.id||review.projectId!==c.projectId||review.actorUid!==c.actor.uid||review.actorEmail!==c.actor.email||review.proposalDigest!==proposalDigest||review.decision!=="Accepted"||review.scientificApproval!==false||review.sourceMutation!==false||!d||d.projectId!==c.projectId||d.actorEmail!==c.actor.email||d.domain!==cfg.domain||d.domainId!==r.id||d.proposalDigest!==proposalDigest||d.humanDecisionDigest!==digest(review)||d.decision!=="Accepted"||d.actorUid!==c.actor.uid||d.traceId!==r.binding.traceId||d.eventId!==r.binding.eventId||d.artifactId!==r.binding.artifactId||d.artifactDigest!==r.binding.artifactDigest)return fail("Separate exact accepted framing receipt required.");const event=await t.get("projects/"+c.projectId+"/aiGatewayEvents/"+r.binding.eventId),attempt=await t.get("projects/"+c.projectId+"/aiGatewayAttempts/"+r.binding.traceId);if(!obj(attempt)||!obj(attempt.attempt)||typeof attempt.attempt.requestDigest!=="string"||!obj(event)||typeof event.eventDigest!=="string"||event.feature!==kind+"Writer"||event.section!==kind||event.provider!=="local-general-llm"||event.model!==r.model||event.promptVersion!==cfg.prompt||event.responseSchemaId!==cfg.schema||!obj(event.usage))return fail("Exact local provider and usage required.");const u=event.usage as any;if(![u.promptTokens,u.outputTokens,u.totalTokens].every(n=>Number.isSafeInteger(n)&&n>=0)||u.outputTokens<1||u.totalTokens!==u.promptTokens+u.outputTokens)return fail("Complete local usage required.");return {version:cfg.version,proposalId:r.id,proposalDigest,acceptanceDigest:digest(review),dispositionDigest:digest(d),sourceSnapshotDigest:digest(r.snapshot),draftId,parentDraftId,assemblyDigest:digest(a),gateway:{...r.binding,requestDigest:String(attempt.attempt.requestDigest),eventDigest:String(event.eventDigest),model:String(event.model),provider:"local-general-llm",promptVersion:cfg.prompt,responseSchemaId:cfg.schema,usage:{promptTokens:u.promptTokens,outputTokens:u.outputTokens,totalTokens:u.totalTokens}},usedAt,scientificApproval:false};}
async function authorizeDiscussionUse(c:Context,t:WorkflowTransaction,id:string,expected:string,draftId:string,parent:string|null,selected:Selection[],a:Draft["assembly"],at:string){const {r,proposalDigest}=await loadWriter(c,t,id,a.kind);if(expected!==proposalDigest||await readDiscussionUse(c,t,id,a.kind))return fail("Exact unused current accepted framing required.");await checkWriter(c,t,r);return acceptedDiscussionProof(c,t,r,proposalDigest,draftId,parent,selected,a,at);}
async function verifyDiscussionUse(c:Context,t:WorkflowTransaction,d:Draft,a:Draft["assembly"]){const p=(d.localDiscussionWriter||d.localDownstreamWriter)!,{r,proposalDigest}=await loadWriter(c,t,p.proposalId,d.kind),use=await readDiscussionUse(c,t,p.proposalId,d.kind);if(!use||use.draftId!==d.id||use.draftDigest!==digest(d)||use.proposalDigest!==proposalDigest||use.proofDigest!==digest(p)||digest(p)!==digest(await acceptedDiscussionProof(c,t,r,proposalDigest,d.id,d.parentDraftId,d.selections,a,d.createdAt)))return fail("Exact immutable Discussion writer draft linkage changed.");}
export async function currentDiscussionDisposition(c:Context,t:WorkflowTransaction,d:AiDispositionRecord){try{const kind=kindNames.find(k=>writerConfigs[k].domain===d.domain);if(!kind)return false;const {r,proposalDigest}=await loadWriter(c,t,d.domainId,kind),review=await t.get(writerPath(c,r.id,kind)+"/decisions/review");if(proposalDigest!==d.proposalDigest||!obj(review)||digest(review)!==d.humanDecisionDigest||review.decision!==d.decision||r.binding?.traceId!==d.traceId)return false;const use=await readDiscussionUse(c,t,r.id,kind);if(use){const draft=read(c,await t.get(path(c,use.draftId)),use.draftId);await validateCurrent(c,t,await project(c,t),draft,new Date().toISOString());}else await checkWriter(c,t,r);return true;}catch{return false;}}

export async function inspectDiscussionUseBinding(c:Context,t:WorkflowTransaction,d:AiDispositionRecord){try{const kind=kindNames.find(k=>writerConfigs[k].domain===d.domain);if(!kind)return null;const use=await readDiscussionUse(c,t,d.domainId,kind);if(!use||use.proposalDigest!==d.proposalDigest||d.decision!=="Accepted")return null;return {usedDraftId:use.draftId,usedDraftDigest:use.draftDigest,useProofDigest:use.proofDigest};}catch{return null;}}
