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
async function assemble(ctx:Context,tx:WorkflowTransaction,p:ProjectState,kind:Kind,selected:Selection[],timestamp:string,cache=new Map<string,Dependency>()){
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
 const body=[wording[kind],...origins,...blocks.flatMap(b=>["Exact reviewed wording from "+b.title+" (source-section scoped citations/results, not new assertions):",b.exactText]),...extra,"Limitations:",...limitations].join("\n\n");
 const result={sectionId:section.id,sectionTitle:section.title,sectionVersion:section.version,kind,text:body,blocks,origins,limitations,basis};
 if(Buffer.byteLength(JSON.stringify(result),"utf8")>250000)return fail("Bounded downstream draft exceeded; revise shorter verified source sections.");
 return result;
}
type Draft={id:string;projectId:string;actorUid:string;actorEmail:string;kind:Kind;sectionId:string;createdAt:string;parentDraftId:string|null;selections:Selection[];assembly:Awaited<ReturnType<typeof assemble>>;confirmationDigest:string;authorChoice:string;confirmationRationale:string;state:"Extractive draft only"};
function read(ctx:Context,raw:unknown,id:string){
 if(!obj(raw)||raw.immutable!==true||!obj(raw.draft)||raw.draftDigest!==digest(raw.draft))return fail("Immutable downstream draft missing or invalid.");
 const d=raw.draft as unknown as Draft;
 if(d.id!==id||d.projectId!==ctx.projectId||d.actorUid!==ctx.actor.uid||d.actorEmail!==ctx.actor.email||!kindNames.includes(d.kind)||d.authorChoice!==wording[d.kind]||d.confirmationDigest!==digest(d.assembly)||d.state!=="Extractive draft only"||!reason(d.confirmationRationale)||d.sectionId!==d.assembly.sectionId)return fail("Downstream draft provenance invalid.");
 return d;
}
async function getReview(ctx:Context,tx:WorkflowTransaction,d:Draft){const r=await tx.get(reviewPath(ctx,d.id));if(r===null)return null;if(!obj(r)||r.draftId!==d.id||r.projectId!==ctx.projectId||r.actorUid!==ctx.actor.uid||r.actorEmail!==ctx.actor.email||r.draftDigest!==digest(d)||r.immutable!==true||r.publicationReady!==false||!["Reviewed","Hold","Reject"].includes(String(r.decision)))return fail("Immutable downstream review invalid.");return r;}
async function validateCurrent(ctx:Context,tx:WorkflowTransaction,p:ProjectState,d:Draft,timestamp:string,cache=new Map<string,Dependency>()){
 const head=await readPublicationDraftHead(ctx,tx,d.sectionId);
 if(head?.kind!==d.kind||head.draftId!==d.id||head.draftDigest!==digest(d))return fail("Downstream draft superseded.");
 const a=await assemble(ctx,tx,p,d.kind,d.selections,timestamp,cache);
 if(digest(a)!==d.confirmationDigest)return fail("Current reviewed dependency, section or exact excerpt changed; a new reviewed revision is required.");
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
 return {status:"inputs",kind,systematic:p.projectType==="Systematic review",sectionId:section.id,latestHead,authorChoice:wording[kind],dependencies:list.map(({basis:_,...x})=>x),projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};});
}
export async function previewSynthesis(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["kind","selections"]))return fail("Exact reviewed excerpt IDs only.","INVALID_OPERATION_REQUEST");const kind=getKind(body.kind),selected=selections(body.selections);
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),assembly=await assemble(ctx,tx,p,kind,selected,now()),latestHead=await readPublicationDraftHead(ctx,tx,assembly.sectionId);return {status:"preview",assembly,inputDigest:digest(assembly),latestHead,authorChoice:wording[kind],projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};});
}
export async function createSynthesisDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["kind","selections","inputDigest","authorChoice","confirmedExactDraft","confirmedNoNewFindings","rationale","draftKey","parentDraftId","expectedVersion","expectedRevision"])||typeof body.inputDigest!=="string"||!shaPattern.test(body.inputDigest)||body.confirmedExactDraft!==true||body.confirmedNoNewFindings!==true||!reason(body.rationale)||typeof body.draftKey!=="string"||!/^[A-Za-z0-9_-]{8,100}$/.test(body.draftKey)||!(body.parentDraftId===null||typeof body.parentDraftId==="string"&&/^(synthesisdraft|draft)-[a-f0-9]{48}$/.test(body.parentDraftId)))return fail("Exact author-selected source wording and limitation confirmation required.","INVALID_OPERATION_REQUEST");
 const kind=getKind(body.kind),selected=selections(body.selections);
 if(body.authorChoice!==wording[kind])return fail("Only the exact disclosed non-empirical interpretation boundary may be selected.","INVALID_OPERATION_REQUEST");
 const id="synthesisdraft-"+digest({project:ctx.projectId,actor:ctx.actor.uid,key:body.draftKey}).slice(0,48);
 return store(ctx).transaction(async tx=>{const p=await project(ctx,tx),a=await assemble(ctx,tx,p,kind,selected,now()),existing=await tx.get(path(ctx,id)),head=await readPublicationDraftHead(ctx,tx,a.sectionId);
 if(digest(a)!==body.inputDigest)return fail("Exact preview or source dependency changed.");
 if(existing){const d=read(ctx,existing,id);if(d.confirmationDigest!==body.inputDigest||d.confirmationRationale!==String(body.rationale).trim()||d.parentDraftId!==body.parentDraftId||digest(d.selections)!==digest(selected))return fail("Conflicting downstream draft key.","OPERATION_IDENTITY_CONFLICT");await validateCurrent(ctx,tx,p,d,now());return {status:"drafted",draft:d,draftDigest:digest(d),projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,replayed:true};}
 revision(p,body);
 if(head?(![kind,"Literature"].includes(head.kind)||body.parentDraftId!==head.draftId):body.parentDraftId!==null)return fail("Explicit latest draft parent required.");
 if(head?.kind===kind){const old=read(ctx,await tx.get(path(ctx,head.draftId)),head.draftId);if(!await getReview(ctx,tx,old))return fail("Review or hold previous draft before revision.");}
 if(head?.kind==="Literature"){const raw=await tx.get(root(ctx)+"/manuscriptDrafts/"+head.draftId);if(!obj(raw)||raw.immutable!==true||!obj(raw.draft)||digest(raw.draft)!==head.draftDigest||raw.draft.sectionId!==a.sectionId||raw.draft.projectId!==ctx.projectId||raw.draft.actorUid!==ctx.actor.uid)return fail("Legacy literature draft origin not provable.");}
 const d:Draft={id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,kind,sectionId:a.sectionId,createdAt:now(),parentDraftId:body.parentDraftId as string|null,selections:selected,assembly:a,confirmationDigest:digest(a),authorChoice:wording[kind],confirmationRationale:String(body.rationale).trim(),state:"Extractive draft only"};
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
