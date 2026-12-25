import {isDistinctLiteratureReview} from "../lib/optionalLiteratureReview";
import {deriveNumericEvidence,literatureNumericSpans,resultNumericSpans,reportedNumericSpan,downstreamNumericSpans,transitiveNumericSpans,systematicNumericSpans,type ReviewedNumericLedger,type NumericExcerptBlock} from "./governedNumericEvidence";
import {resolvePersistedApprovedResearchQuestion} from "./openRouterInputClassifier";
import {resolvePublicationSystematicDraft} from "./governedSystematicDraftRoutes";
import {resolveSystematicReporting} from "./governedSystematicReportingRoutes";
import {resolvePublicationQualitativeDraft} from "./governedQualitativeDraftRoutes";
import {resolvePublicationSynthesisDraft,type DiscussionWriterProof} from "./governedSynthesisRoutes";
import {resolvePublicationMethodsDraft} from "./governedMethodsRoutes";
import {createHash} from "node:crypto";
import type {ProjectState,ManuscriptSection,VersionedRequirementRecord,OutletRequirementField} from "../types";
import {OUTLET_REQUIREMENT_FIELDS,OUTLET_REQUIREMENT_LABELS,validateOutletRequirement} from "../lib/outletRequirements";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {assertTrustedBootstrap,validateTrustedTransitionIntegrity} from "./trustedTransitions";
import {publicationRoot,readPublicationDraftHead} from "./publicationDraftHeads";
import {resolvePublicationLiteratureDraft,type LocalWriterUseProvenance} from "./literatureRetrievalRoutes";
import {resolvePublicationResultDraft} from "./governedAnalysisRoutes";
type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
const fail=(message:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code);};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>obj(v)&&Object.keys(v).sort().join("|")===[...keys].sort().join("|");
const bounded=(v:unknown,n=200)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
const rationale=(v:unknown)=>bounded(v,2000)&&String(v).trim().length>=8;
// Firestore maps may reorder keys on readback. Hash a deterministic sorted JSON encoding,
 // not insertion order of a deserialized map.
const sortJson=(v:unknown):unknown=>Array.isArray(v)?v.map(sortJson):obj(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sortJson(v[k])])):v;
const manifestJson=(v:unknown)=>JSON.stringify(sortJson(v),null,2);
const sha=(v:string)=>createHash("sha256").update(v,"utf8").digest("hex");
const shaPattern=/^[a-f0-9]{64}$/;
const outletPattern=/^outletreview-[a-f0-9]{48}$/;
const packagePattern=/^reviewpackage-[a-f0-9]{48}$/;
const requireStore=(ctx:Context)=>ctx.store??fail("Durable publication store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
const root=(ctx:Context)=>publicationRoot(ctx.projectId);
const outletPath=(ctx:Context,id:string)=>root(ctx)+"/publicationOutletProfiles/"+id;
const packagePath=(ctx:Context,id:string)=>root(ctx)+"/publicationPackages/"+id;
const packageReviewPath=(ctx:Context,id:string)=>root(ctx)+"/publicationPackageReviews/"+id;
const normalize=(s:string)=>s.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("en-US");
const legacyVersion="review-package-markdown-manifest-v2",comparisonVersion="review-package-markdown-manifest-v3",fieldVersion="review-package-markdown-manifest-v4",transitiveVersion="review-package-markdown-manifest-v5",reportedUnitsVersion="review-package-markdown-manifest-v6",version="review-package-markdown-manifest-v7";
async function project(ctx:Context,tx:WorkflowTransaction){
 const raw=await tx.get("projects/"+ctx.projectId);
 if(!obj(raw)||raw.id!==ctx.projectId||ctx.actor.role!=="Owner"||raw.ownerUid!==ctx.actor.uid||!obj(raw.members)||raw.members[ctx.actor.uid]!=="Owner"||!ctx.actor.email)return fail("Current authenticated project owner required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;
 if(p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Current non-demo draft project with valid integrity required.");
 try{assertTrustedBootstrap(p);}catch{return fail("Legacy privileged state lacks trusted transition history.");}
 if(!Array.isArray(p.sections)||p.sections.length>24||new Set(p.sections.map(s=>s.id)).size!==p.sections.length||p.sections.some(s=>!bounded(s.id)||!bounded(s.title)||!Number.isFinite(s.order)))return fail("Bounded, uniquely identified saved manuscript sections required.");
 return p;
}
function requireRevision(p:ProjectState,b:Record<string,unknown>){
 if(!Number.isSafeInteger(b.expectedVersion)||Number(b.expectedVersion)<1||!Number.isSafeInteger(b.expectedRevision)||Number(b.expectedRevision)<0||Number(b.expectedVersion)!==(p.version||1)||Number(b.expectedRevision)!==(p.trustedTransitionIntegrity?.revision||0))return fail("Project version/revision changed. Reload before proceeding.","OPERATION_IDENTITY_CONFLICT");
}
function validSourceUrl(v:unknown){
 if(typeof v!=="string"||v.length>1000)return false;
 try{const url=new URL(v),host=url.hostname.toLowerCase();return url.protocol==="https:"&&!url.username&&!url.password&&!url.search&&host.includes(".")&&!/^\d+(?:\.\d+)*$/.test(host)&&!host.includes(":")&&!["localhost","example.com","example.org","example.net"].some(h=>host===h||host.endsWith("."+h))&&!/\.(local|invalid|test|internal)$/.test(host);}catch{return false;}
}
function validDate(v:unknown,now:string){
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const parsed=Date.parse(v+"T00:00:00Z");return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===v&&v<=now.slice(0,10)&&v>="1900-01-01";
}
const coreFields:OutletRequirementField[]=["articleType","manuscriptWordLimit","abstractWordLimit","referenceStyle","aiPolicy","ethics","dataSharing","apc"];
const extendedFields=[...OUTLET_REQUIREMENT_FIELDS];
const numericLimits=["manuscriptWordLimit","abstractWordLimit","referenceLimit","figureLimit","tableLimit"];
const profileFields=(values:unknown)=>exact(values,extendedFields)?extendedFields:exact(values,coreFields)?coreFields:null;
type ReportedExcerpt={field:OutletRequirementField;quote:string;quoteSha256:string;valueDigest:string;sourceUrl:string;sourceDate:string;status:"Researcher-supplied literal excerpt; not independently retrieved or interpreted"};
function reportedExcerpts(raw:unknown,values:Record<string,unknown>,sourceUrl:string,sourceDate:string):ReportedExcerpt[]{
 if(!Array.isArray(raw)||!raw.length||raw.length>extendedFields.length)return fail("Provide 1–18 distinct exact public guideline excerpts.","INVALID_OPERATION_REQUEST");
 const seen=new Set<string>();return raw.map(item=>{
  if(!exact(item,["field","quote"])||typeof item.field!=="string"||!extendedFields.includes(item.field as OutletRequirementField)||seen.has(item.field)||!bounded(item.quote,500)||/[\u0000-\u001f\u007f]/.test(String(item.quote)))return fail("Invalid or duplicate exact guideline excerpt.","INVALID_OPERATION_REQUEST");
  const value=values[item.field],quote=String(item.quote);if(value===null||value===undefined)return fail("Unknown requirement cannot have a corroborating excerpt.","INVALID_OPERATION_REQUEST");
  const literal=String(value),pos=quote.indexOf(literal);if(pos<0||typeof value==="number"&&(/[0-9.,]/.test(quote[pos-1]||"")||/[0-9]/.test(quote[pos+literal.length]||"")||/^[.,][0-9]/.test(quote.slice(pos+literal.length))))return fail("Excerpt must contain the exact reported value as a literal; no numeric substring or conversion.","INVALID_OPERATION_REQUEST");
  seen.add(item.field);return {field:item.field as OutletRequirementField,quote,quoteSha256:sha(quote),valueDigest:digest(value),sourceUrl,sourceDate,status:"Researcher-supplied literal excerpt; not independently retrieved or interpreted" as const};
 }).sort((a,b)=>a.field.localeCompare(b.field));
}
type Profile={id:string;projectId:string;actorUid:string;actorEmail:string;title:string;type:"Journal"|"Conference";publisher:string;sourceUrl:string;sourceDate:string;requiredSections:string[]|null;requirements:VersionedRequirementRecord[];rationale:string;createdAt:string;sourceStatus:"Researcher-reported source; not independently verified";verifiedSource:false;authorConfirmed:true;version:1|2;sourceExcerpts?:ReportedExcerpt[];publicExcerptsConfirmed?:true};
function profileIdentity(p:Omit<Profile,"id"|"createdAt"|"requirements"|"version">&{values:Record<string,unknown>}){
 return "outletreview-"+digest(p).slice(0,48);
}
export async function savePublicationOutlet(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 const timestamp=now(),keys=["title","type","publisher","sourceUrl","sourceDate","requiredSections","requirements","confirmedReviewedSource","rationale"],withExcerpts=exact(body,[...keys,"sourceExcerpts","confirmedPublicExcerpts"]);
 if((!withExcerpts&&!exact(body,keys))||withExcerpts&&body.confirmedPublicExcerpts!==true||!bounded(body.title)||!["Journal","Conference"].includes(String(body.type))||!bounded(body.publisher)||!validSourceUrl(body.sourceUrl)||!validDate(body.sourceDate,timestamp)||!(body.requiredSections===null||Array.isArray(body.requiredSections)&&body.requiredSections.length>=1&&body.requiredSections.length<=20&&body.requiredSections.every(s=>bounded(s,100))&&new Set(body.requiredSections.map(s=>normalize(String(s)))).size===body.requiredSections.length)||!profileFields(body.requirements)||body.confirmedReviewedSource!==true||!rationale(body.rationale))return fail("Author-reviewed outlet, public HTTPS source URL without query, source date, explicit requirements (null if unknown), and rationale required.","INVALID_OPERATION_REQUEST");
 const values=body.requirements as Record<string,unknown>,fields=profileFields(values)!;
 for(const field of fields){const v=values[field];if(v===null)continue;if(numericLimits.includes(field)){if(!Number.isSafeInteger(v)||Number(v)<(field.endsWith("WordLimit")?1:0)||Number(v)>100000)return fail("Invalid bounded count limit.","INVALID_OPERATION_REQUEST");}else if(!bounded(v,1000))return fail("Enter bounded requirement text or null if unknown.","INVALID_OPERATION_REQUEST");}
 return requireStore(ctx).transaction(async tx=>{
 await project(ctx,tx);
 const scope={projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,title:String(body.title).trim(),type:body.type as Profile["type"],publisher:String(body.publisher).trim(),sourceUrl:String(body.sourceUrl),sourceDate:String(body.sourceDate),requiredSections:body.requiredSections===null?null:(body.requiredSections as string[]).map(s=>s.trim()),rationale:String(body.rationale).trim(),sourceStatus:"Researcher-reported source; not independently verified" as const,verifiedSource:false as const,authorConfirmed:true as const};
 const excerptFields=withExcerpts?{sourceExcerpts:reportedExcerpts(body.sourceExcerpts,values,scope.sourceUrl,scope.sourceDate),publicExcerptsConfirmed:true as const}:{};
 const id=profileIdentity({...scope,...excerptFields,values}),path=outletPath(ctx,id),prior=await tx.get(path);
 if(prior!==null){const existing=readProfile(ctx,prior,id);return {status:"saved",profile:existing,profileDigest:digest(existing),replayed:true};}
 const requirements:VersionedRequirementRecord[]=fields.map(field=>({id:id+"-"+field,field,value:values[field] as VersionedRequirementRecord["value"],state:values[field]===null?"Unavailable":"Unverified",sourceProvider:"Researcher-reported official guideline (not retrieved by server)",sourceUrl:scope.sourceUrl,retrievedAt:scope.sourceDate,confidence:"Low",humanConfirmed:true,confirmedByUid:ctx.actor.uid,confirmedByEmail:ctx.actor.email!,confirmedAt:timestamp,version:1,history:[]}));
 if(requirements.some(r=>!validateOutletRequirement(r).valid))return fail("Outlet requirement record failed validation.");
 const profile:Profile={...scope,...excerptFields,id,createdAt:timestamp,version:withExcerpts?2:1,requirements};tx.create(path,{profile,profileDigest:digest(profile),immutable:true});
 return {status:"saved",profile,profileDigest:digest(profile),replayed:false};
 });
}
function readProfile(ctx:Context,raw:unknown,id:string){
 if(!obj(raw)||raw.immutable!==true||!obj(raw.profile)||raw.profileDigest!==digest(raw.profile))return fail("Immutable outlet profile missing or corrupted.");
 const p=raw.profile as unknown as Profile;
 if(p.id!==id||p.projectId!==ctx.projectId||p.actorUid!==ctx.actor.uid||p.actorEmail!==ctx.actor.email||p.verifiedSource!==false||p.authorConfirmed!==true||p.sourceStatus!=="Researcher-reported source; not independently verified"||![1,2].includes(p.version)||!validSourceUrl(p.sourceUrl)||!Array.isArray(p.requirements)||!profileFields(Object.fromEntries(p.requirements.map(r=>[r.field,r.value])))||new Set(p.requirements.map(r=>r.field)).size!==p.requirements.length||p.requirements.some(r=>!extendedFields.includes(r.field)||!validateOutletRequirement(r).valid||r.state!==(r.value===null?"Unavailable":"Unverified")||r.id!==p.id+"-"+r.field||r.sourceProvider!=="Researcher-reported official guideline (not retrieved by server)"||r.confidence!=="Low"||r.humanConfirmed!==true||r.confirmedAt!==p.createdAt||r.version!==1||r.history.length!==0||r.sourceUrl!==p.sourceUrl||r.retrievedAt!==p.sourceDate||r.confirmedByUid!==ctx.actor.uid||r.confirmedByEmail!==ctx.actor.email))return fail("Outlet profile provenance invalid.");
 const {id:_,createdAt:__,requirements,version:___,...scope}=p,values=Object.fromEntries(requirements.map(r=>[r.field,r.value]));
 if(p.version===2){if(p.publicExcerptsConfirmed!==true||!Array.isArray(p.sourceExcerpts)||digest(reportedExcerpts(p.sourceExcerpts.map(e=>({field:e.field,quote:e.quote})),values,p.sourceUrl,p.sourceDate))!==digest(p.sourceExcerpts))return fail("Immutable outlet excerpt binding is invalid.");}else if(p.sourceExcerpts!==undefined||p.publicExcerptsConfirmed!==undefined)return fail("Legacy outlet profile contains unexpected excerpt evidence.");
 if(profileIdentity({...scope,values})!==id)return fail("Outlet profile identity mismatch.");
 return p;
}
export async function resolvePackageOutletProfile(ctx:Context,tx:WorkflowTransaction,outlet:{id:string;profileDigest:string}|null){
 if(!outlet)return null;const profile=readProfile(ctx,await tx.get(outletPath(ctx,outlet.id)),outlet.id);
 if(digest(profile)!==outlet.profileDigest)return fail("Exact immutable selected outlet profile changed.");
 return profile;
}
export async function inspectPublicationOutlet(ctx:Context,body:unknown){
 if(!exact(body,["profileId"])||typeof body.profileId!=="string"||!outletPattern.test(body.profileId))return fail("Exact outlet profile ID required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{await project(ctx,tx);const profile=readProfile(ctx,await tx.get(outletPath(ctx,body.profileId as string)),body.profileId as string);return {status:"ok",profile,profileDigest:digest(profile)};});
}
export async function listPublicationSections(ctx:Context,body:unknown){
 if(!exact(body,[]))return fail("No client section data accepted.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx);
 const sections=[];for(const s of [...p.sections].sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id))){
  const head=await readPublicationDraftHead(ctx,tx,s.id);
  sections.push({sectionId:s.id,title:s.title,order:s.order,head,availability:head?"Latest draft recorded; review and current evidence checked on assembly":"No provable latest draft. Create a new reviewed draft or revision."});
 }
 return {status:"ok",projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,sections};
 });
}
/** Read-only novice summary; six canonical manuscript sections, not publication approval.
 * Re-resolve exact governed current heads instead of trusting draft status/client flags.
 */
export async function inspectResearchProgress(ctx:Context,body:unknown){
 if(!exact(body,[]))return fail("No client progress data accepted.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async original=>{
  const cache=new Map<string,Promise<unknown|null>>();
  const tx:WorkflowTransaction={get:path=>{let pending=cache.get(path);if(!pending){pending=original.get(path);cache.set(path,pending);}return pending;},create:()=>fail("Read-only progress."),set:()=>fail("Read-only progress.")};
  const p=await project(ctx,tx),timestamp=new Date().toISOString();
  const canonical=[{title:"Introduction",kind:"Literature",step:4},{title:"Methods",kind:"Methods",step:4},{title:"Results",kind:"Results",step:4},{title:"Discussion",kind:"Discussion",step:7},{title:"Conclusion",kind:"Conclusion",step:7},{title:"Abstract",kind:"Abstract",step:7}] as const;
  const sections=[];
  for(const c of canonical){
   const matching=p.sections.filter(s=>normalize(s.title)===normalize(c.title));
   if(matching.length!==1){sections.push({...c,status:"Section missing or ambiguous"});continue;}
   const section=matching[0],head=await readPublicationDraftHead(ctx,tx,section.id);
   if(!head){sections.push({...c,status:"No governed draft"});continue;}
   let current=false;
   try{
    if(head.kind!==c.kind)throw new WorkflowOrchestrationError("Section kind mismatch.","PREREQUISITES_BLOCKED");
    if(head.kind==="Literature"){const r=await resolvePublicationLiteratureDraft(ctx,tx,head.draftId,head.draftDigest,timestamp);current=r.draft.sectionId===section.id;}
    else if(head.draftId.startsWith("sysdraft-")){const r=await resolvePublicationSystematicDraft(ctx,tx,head.draftId,head.draftDigest,timestamp);current=p.projectType==="Systematic review"&&r.draft.assembly.sectionId===section.id&&r.draft.assembly.kind===head.kind;}
    else if(head.draftId.startsWith("qualdraft-")){const r=await resolvePublicationQualitativeDraft(ctx,tx,head.draftId,head.draftDigest);current=p.projectType==="Original qualitative research"&&r.draft.assembly.sectionId===section.id&&r.draft.assembly.kind===head.kind;}
    else if(head.kind==="Methods"){const r=await resolvePublicationMethodsDraft(ctx,tx,head.draftId,head.draftDigest);current=r.draft.assembly.sectionId===section.id;}
    else if(head.kind==="Results"){const r=await resolvePublicationResultDraft(ctx,tx,head.draftId,head.draftDigest);current=r.draft.sectionId===section.id;}
    else {const r=await resolvePublicationSynthesisDraft(ctx,tx,head.draftId,head.draftDigest,timestamp);current=r.draft.sectionId===section.id&&r.draft.kind===head.kind;}
   }catch(e){if(!(e instanceof WorkflowOrchestrationError)||e.code!=="PREREQUISITES_BLOCKED")throw e;}
   sections.push({...c,status:current?"Current reviewed":"Hold — review or dependency required"});
  }
  const questionApproved=(p.researchQuestions||[]).some(q=>resolvePersistedApprovedResearchQuestion(p as unknown as Record<string,unknown>,q.id).ok);
  const reviewed=sections.filter(s=>s.status==="Current reviewed").length;
  return {status:"ok",projectId:ctx.projectId,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,checkedAt:timestamp,questionApproved,sourceRecords:(p.sources||[]).length,sections,reviewed,total:6,publicationReady:false,publicationStatus:"Hold — independent review, declarations, official outlet requirements and final author approval remain separate."};
 });
}
type Selection={sectionId:string;kind:"Literature"|"Results"|"Methods"|"Discussion"|"Conclusion"|"Abstract";draftId:string;draftDigest:string};
/** A distinct Literature Review is an optional supplement; it must never substitute for the Introduction in a complete canonical package. Existing non-optional section aliases are preserved. */
export function hasCanonicalSixReviewSections(sections:readonly {kind:string;title:string}[]){return sections.length===6&&["Abstract","Literature","Methods","Results","Discussion","Conclusion"].every(k=>sections.filter(s=>s.kind===k).length===1)&&!sections.some(s=>s.kind==="Literature"&&isDistinctLiteratureReview(s.title));}
type Blocker={key:string;status:"Hold"|"Needs review";detail:string;action:string};
type SafeSection={sectionId:string;title:string;order:number;kind:Selection["kind"];draftId:string;draftDigest:string;reviewDigest:string;textSha256:string;wordCount:number;citations:unknown[];evidenceLinks:unknown[];limitations:string[];numericEvidence:ReturnType<typeof deriveNumericEvidence>;localWriterProvenance?:LocalWriterUseProvenance;localDiscussionWriter?:DiscussionWriterProof;localDownstreamWriter?:DiscussionWriterProof};
function md(s:string){
 // Escaping preserves rendered wording but prevents raw HTML, Markdown links or embedded instructions.
 return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/[\\`*_\[\]{}#|!]/g,"\\$&").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"�");
}
const wordCount=(s:string)=>s.trim()?s.trim().split(/\s+/).length:0;
const safeEvidence=(e:any)=>({evidenceId:e.evidenceId,sourceId:e.sourceId,documentId:e.documentId,documentHash:e.documentHash,documentVersion:e.documentVersion,chunkId:e.chunkId,chunkHash:e.chunkHash,sourceLocation:e.sourceLocation,evidenceDigest:e.evidenceDigest,sourceCheckId:e.sourceCheckId,receiptDigest:e.receiptDigest,...(e.systematicProof?{systematicProof:e.systematicProof}:{}),...(e.page?{page:e.page}:{}),...(e.section?{section:e.section}:{})});
async function buildPackage(ctx:Context,tx:WorkflowTransaction,p:ProjectState,selections:Selection[],profileId:string|null,timestamp:string,exactReviewText?:Map<string,string>,algorithmVersion=version){
 // The systematic package repeatedly resolves transitive heads and the same report
 // in one read-only transaction. Cache exact transaction reads only; never across
 // transactions or after writes. This also bounds emulator/host replay work.
 if(p.projectType==="Systematic review"){
  const original=tx,cache=new Map<string,Promise<unknown|null>>();
  tx={get:k=>{let pending=cache.get(k);if(!pending){pending=original.get(k);cache.set(k,pending);}return pending;},create:()=>fail("Read-only systematic package assembly."),set:()=>fail("Read-only systematic package assembly.")};
 }
 const profile=profileId?readProfile(ctx,await tx.get(outletPath(ctx,profileId)),profileId):null;
 const ordered=[...selections].sort((a,b)=>(p.sections.find(s=>s.id===a.sectionId)?.order||0)-(p.sections.find(s=>s.id===b.sectionId)?.order||0)||a.sectionId.localeCompare(b.sectionId));
 const sections:SafeSection[]=[],markdownSections:string[]=[];
 // Only V5 packages resolve transitive numerical occurrences. All earlier
 // package algorithms reconstruct their original immutable ledger bytes.
 const ledgerCache=new Map<string,ReviewedNumericLedger>(),active=new Set<string>();
 // Reuse exact already revalidated draft snapshots for this one package
 // transaction. Never cache across requests, owners, versions or writes.
 const validatedDrafts=new Map<string,unknown>();
 async function loadReviewed<T>(family:string,id:string,hash:string,load:()=>Promise<T>):Promise<T>{
  if(![version,reportedUnitsVersion,transitiveVersion].includes(algorithmVersion))return load();
  const key=family+":"+id+":"+hash;if(validatedDrafts.has(key))return validatedDrafts.get(key) as T;
  const value=await load();validatedDrafts.set(key,value);return value;
 }

 async function resolveNumericAncestor(b:NumericExcerptBlock):Promise<ReviewedNumericLedger>{
  const prior=ledgerCache.get(b.draftId);
  if(prior){
   if(prior.draftDigest!==b.draftDigest||prior.reviewDigest!==b.reviewDigest||prior.sectionId!==b.sectionId)return fail("Conflicting current upstream numeric receipt.");
   return prior;
  }
  if(active.has(b.draftId)||active.size>=5||ledgerCache.size>=24)return fail("Bounded transitive numerical dependency graph exceeded.");
  active.add(b.draftId);
  try{
   let current:ReviewedNumericLedger;
   const finish=(id:string,sectionId:string,draftDigest:string,reviewDigest:string,text:string,ledger:ReturnType<typeof deriveNumericEvidence>):ReviewedNumericLedger=>({draftId:id,sectionId,draftDigest,reviewDigest,text,ledger,ledgerDigest:digest(ledger)});
   if(b.kind==="Introduction"){
    const r=await loadReviewed("literature",b.draftId,b.draftDigest,()=>resolvePublicationLiteratureDraft(ctx,tx,b.draftId,b.draftDigest,timestamp)),d=r.draft;
    current=finish(d.id,d.sectionId,r.draftDigest,r.reviewDigest,d.text,deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest:r.draftDigest,createdAt:d.createdAt,text:d.text,spans:literatureNumericSpans(d)}));
   }else if((b.kind==="Methods"||b.kind==="Results")&&b.draftId.startsWith("sysdraft-")){
    const r=await loadReviewed("systematic",b.draftId,b.draftDigest,()=>resolvePublicationSystematicDraft(ctx,tx,b.draftId,b.draftDigest,timestamp)),d=r.draft;
    if(d.assembly.kind!==b.kind)return fail("Wrong current systematic numeric ancestor.");
    current=finish(d.id,d.assembly.sectionId,r.draftDigest,r.reviewDigest,d.assembly.text,deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest:r.draftDigest,createdAt:d.createdAt,text:d.assembly.text,spans:systematicNumericSpans(d)}));
   }else if((b.kind==="Methods"||b.kind==="Results")&&b.draftId.startsWith("qualdraft-")){
    const r=await loadReviewed("qualitative",b.draftId,b.draftDigest,()=>resolvePublicationQualitativeDraft(ctx,tx,b.draftId,b.draftDigest)),d=r.draft;
    if(d.assembly.kind!==b.kind)return fail("Wrong current qualitative numeric ancestor.");
    current=finish(d.id,d.assembly.sectionId,r.draftDigest,r.reviewDigest,d.assembly.text,deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest:r.draftDigest,createdAt:d.createdAt,text:d.assembly.text,spans:reportedNumericSpan(d.assembly.text,d.id,r.draftDigest)}));
   }else if(b.kind==="Methods"){
    const r=await loadReviewed("methods",b.draftId,b.draftDigest,()=>resolvePublicationMethodsDraft(ctx,tx,b.draftId,b.draftDigest)),d=r.draft;
    current=finish(d.id,d.assembly.sectionId,r.draftDigest,r.reviewDigest,d.assembly.text,deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest:r.draftDigest,createdAt:d.createdAt,text:d.assembly.text,spans:reportedNumericSpan(d.assembly.text,d.id,r.draftDigest)}));
   }else if(b.kind==="Results"){
    const r=await loadReviewed("results",b.draftId,b.draftDigest,()=>resolvePublicationResultDraft(ctx,tx,b.draftId,b.draftDigest)),d=r.draft;
    current=finish(d.id,d.sectionId,r.draftDigest,r.reviewDigest,d.text,deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest:r.draftDigest,createdAt:d.createdAt,text:d.text,fieldVersion:[version,reportedUnitsVersion].includes(algorithmVersion)?5:3,spans:resultNumericSpans(d,[version,reportedUnitsVersion].includes(algorithmVersion)?5:3)}));
   }else{
    const r=await loadReviewed("synthesis",b.draftId,b.draftDigest,()=>resolvePublicationSynthesisDraft(ctx,tx,b.draftId,b.draftDigest,timestamp)),d=r.draft;
    if(d.kind!==b.kind)return fail("Wrong downstream numeric ancestor kind.");
    current=finish(d.id,d.sectionId,r.draftDigest,r.reviewDigest,d.assembly.text,await assembleTransitiveLedger(d.id,r.draftDigest,d.createdAt,d.authorChoice,d.assembly));
   }
   if(current.draftId!==b.draftId||current.sectionId!==b.sectionId||current.draftDigest!==b.draftDigest||current.reviewDigest!==b.reviewDigest)return fail("Exact current upstream section review changed.");
   ledgerCache.set(b.draftId,current);return current;
  }finally{active.delete(b.draftId);}
 }
 async function assembleTransitiveLedger(draftId:string,draftDigest:string,createdAt:string,authorChoice:string,assembly:{text:string;origins:string[];blocks:NumericExcerptBlock[]}){
  const known=ledgerCache.get(draftId);if(known){if(known.draftDigest!==draftDigest||known.text!==assembly.text)return fail("Current cached numeric ancestor differs.");return known.ledger;}
  const upstream=new Map<string,ReviewedNumericLedger>();
  for(const b of assembly.blocks)upstream.set(b.draftId,await resolveNumericAncestor(b));
  return deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId,draftDigest,createdAt,text:assembly.text,fieldVersion:[version,reportedUnitsVersion].includes(algorithmVersion)?6:4,spans:transitiveNumericSpans(assembly,authorChoice,upstream)});
 }

 const systematic=p.projectType==="Systematic review";
 if(systematic&&!hasCanonicalSixReviewSections(selections.map(s=>({kind:s.kind,title:p.sections.find(x=>x.id===s.sectionId)?.title||""}))))return fail("Systematic review package requires all six current canonical reviewed sections.");
 const formatCitations=(refs:any[])=>refs.map(c=>"- "+md((c.sourceScope?"Source scope "+c.sourceScope+" ":"")+"["+c.label+"]")+" "+md(c.authors.join(", "))+" ("+(c.year??"year unavailable")+"). "+md(c.title)+". "+md(c.venue)+". DOI: "+md(c.doi)).join("\n");

 for(const selection of ordered){
  const s=p.sections.find(x=>x.id===selection.sectionId);
  if(!s)return fail("Selected section no longer exists.");
  if(selection.kind==="Literature"){
   const {draft:d,draftDigest,reviewDigest}=await loadReviewed("literature",selection.draftId,selection.draftDigest,()=>resolvePublicationLiteratureDraft(ctx,tx,selection.draftId,selection.draftDigest,timestamp));
   if(d.sectionId!==s.id)return fail("Selected literature draft belongs to a different section.");
   const citations=d.citations.map(c=>({...c,...(systematic?{sourceScope:s.id}:{})})),evidenceLinks=d.spans.map(span=>({sentenceId:span.sentenceId,start:span.start,end:span.end,claimId:span.claimId,claimDigest:span.claimDigest,claimProposalId:span.claimProposalId,citationLabels:span.citationLabels,directEvidence:span.directEvidence.map(safeEvidence),contextEvidence:span.contextEvidence.map(e=>({relationship:e.relationship,binding:safeEvidence(e.binding)}))}));
   exactReviewText?.set(s.id,d.text);
   sections.push({sectionId:s.id,title:s.title,order:s.order,kind:"Literature",draftId:d.id,draftDigest,reviewDigest,textSha256:sha(d.text),wordCount:wordCount(d.text),citations,evidenceLinks,limitations:d.limitations,...(d.localWriterProvenance?{localWriterProvenance:d.localWriterProvenance}:{}),numericEvidence:deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest,createdAt:d.createdAt,text:d.text,spans:literatureNumericSpans(d)})});
   markdownSections.push(`## ${md(s.title)}\n\n${md(d.text)}\n\n### Section-scoped literature citations\n\n`+d.citations.map(c=>`- ${md("["+c.label+"]")} ${md(c.authors.join(", "))} (${c.year??"year unavailable"}). ${md(c.title)}. ${md(c.venue)}. DOI: ${md(c.doi)}`).join("\n")+"\n\n");
  }else if((selection.kind==="Methods"||selection.kind==="Results")&&selection.draftId.startsWith("sysdraft-")){
   const {draft:d,draftDigest,reviewDigest}=await loadReviewed("systematic",selection.draftId,selection.draftDigest,()=>resolvePublicationSystematicDraft(ctx,tx,selection.draftId,selection.draftDigest,timestamp));
   if(!systematic||d.assembly.sectionId!==s.id||d.assembly.kind!==selection.kind)return fail("Selected systematic draft belongs to another section.");
   const citations=d.assembly.citations.map(c=>({...c,sourceScope:s.id}));
   exactReviewText?.set(s.id,d.assembly.text);
   sections.push({sectionId:s.id,title:s.title,order:s.order,kind:selection.kind,draftId:d.id,draftDigest,reviewDigest,textSha256:sha(d.assembly.text),wordCount:wordCount(d.assembly.text),citations,evidenceLinks:[d.assembly.links],limitations:d.assembly.limitations,numericEvidence:deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest,createdAt:d.createdAt,text:d.assembly.text,spans:systematicNumericSpans(d)})});
   markdownSections.push(`## ${md(s.title)}\n\n${md(d.assembly.text)}\n\n`+(citations.length?"### Section-scoped literature citations\n\n"+formatCitations(citations)+"\n\n":""));
  }else if((selection.kind==="Methods"||selection.kind==="Results")&&selection.draftId.startsWith("qualdraft-")){
   const {draft:d,draftDigest,reviewDigest}=await loadReviewed("qualitative",selection.draftId,selection.draftDigest,()=>resolvePublicationQualitativeDraft(ctx,tx,selection.draftId,selection.draftDigest));
   if(d.assembly.sectionId!==s.id||d.assembly.kind!==selection.kind)return fail("Selected qualitative draft belongs to another section.");
   exactReviewText?.set(s.id,d.assembly.text);
   sections.push({sectionId:s.id,title:s.title,order:s.order,kind:selection.kind,draftId:d.id,draftDigest,reviewDigest,textSha256:sha(d.assembly.text),wordCount:wordCount(d.assembly.text),citations:[],evidenceLinks:[d.assembly.links],limitations:d.assembly.limitations,numericEvidence:deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest,createdAt:d.createdAt,text:d.assembly.text,spans:reportedNumericSpan(d.assembly.text,d.id,draftDigest)})});
   markdownSections.push(`## ${md(s.title)}\n\n${md(d.assembly.text)}\n\n`);
  }else if(selection.kind==="Methods"){
   const {draft:d,draftDigest,reviewDigest}=await loadReviewed("methods",selection.draftId,selection.draftDigest,()=>resolvePublicationMethodsDraft(ctx,tx,selection.draftId,selection.draftDigest));
   if(d.assembly.sectionId!==s.id)return fail("Selected Methods draft belongs to a different section.");
   exactReviewText?.set(s.id,d.assembly.text);
   sections.push({sectionId:s.id,title:s.title,order:s.order,kind:"Methods",draftId:d.id,draftDigest,reviewDigest,textSha256:sha(d.assembly.text),wordCount:wordCount(d.assembly.text),citations:[],evidenceLinks:[d.assembly.links],limitations:d.assembly.limitations,numericEvidence:deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest,createdAt:d.createdAt,text:d.assembly.text,spans:reportedNumericSpan(d.assembly.text,d.id,draftDigest)})});
   markdownSections.push(`## ${md(s.title)}\n\n${md(d.assembly.text)}\n\n`);
  }else if(["Discussion","Conclusion","Abstract"].includes(selection.kind)){
   const {draft:d,draftDigest,reviewDigest}=await loadReviewed("synthesis",selection.draftId,selection.draftDigest,()=>resolvePublicationSynthesisDraft(ctx,tx,selection.draftId,selection.draftDigest,timestamp));
   if(d.sectionId!==s.id||d.kind!==selection.kind)return fail("Selected downstream draft belongs to a different section.");
   const exactLinks=d.assembly.blocks.map(({exactText:_,...link})=>link);
   exactReviewText?.set(s.id,d.assembly.text);
   sections.push({...(d.localDiscussionWriter?{localDiscussionWriter:d.localDiscussionWriter}:{}),...(d.localDownstreamWriter?{localDownstreamWriter:d.localDownstreamWriter}:{}),sectionId:s.id,title:s.title,order:s.order,kind:d.kind,draftId:d.id,draftDigest,reviewDigest,textSha256:sha(d.assembly.text),wordCount:wordCount(d.assembly.text),citations:d.assembly.basis.flatMap(b=>b.citations.map(c=>systematic?{...(c as object),sourceScope:b.sectionId}:c)),evidenceLinks:[...exactLinks,...d.assembly.basis],limitations:d.assembly.limitations,numericEvidence:[version,reportedUnitsVersion,transitiveVersion].includes(algorithmVersion)?await assembleTransitiveLedger(d.id,draftDigest,d.createdAt,d.authorChoice,d.assembly):deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest,createdAt:d.createdAt,text:d.assembly.text,spans:downstreamNumericSpans(d.assembly)})});
   markdownSections.push(`## ${md(s.title)}\n\n${md(d.assembly.text)}\n\n`+(systematic?"### Transitive source-scoped citations (labels refer to the named source)\n\n"+formatCitations(d.assembly.basis.flatMap(b=>b.citations.map(c=>({...c as object,sourceScope:b.sectionId}))))+"\n\n":""));
  }else{
   const {draft:d,draftDigest,reviewDigest}=await loadReviewed("results",selection.draftId,selection.draftDigest,()=>resolvePublicationResultDraft(ctx,tx,selection.draftId,selection.draftDigest));
   if(d.sectionId!==s.id)return fail("Selected Results draft belongs to a different section.");
   const evidenceLinks=d.links.map(l=>({label:l.label,approvalId:l.approvalId,approvalDigest:l.approvalDigest,analysisId:l.analysisId,wordingDigest:l.wordingDigest,datasetHash:l.datasetHash,planHash:l.planHash,resultHash:l.resultHash,algorithmVersion:l.algorithmVersion,dataKind:l.dataKind,rawReplicateDigest:l.rawReplicateDigest,rawReplicateCount:l.rawReplicateCount,start:l.start,end:l.end,sentenceSpans:l.sentenceSpans.map(s=>({sentenceId:s.sentenceId,start:s.start,end:s.end,analysisId:s.analysisId,resultHash:s.resultHash}))}));
   exactReviewText?.set(s.id,d.text);
   sections.push({sectionId:s.id,title:s.title,order:s.order,kind:"Results",draftId:d.id,draftDigest,reviewDigest,textSha256:sha(d.text),wordCount:wordCount(d.text),citations:[],evidenceLinks,limitations:d.limitations,numericEvidence:deriveNumericEvidence({coverageAudit:algorithmVersion===version,draftId:d.id,draftDigest,createdAt:d.createdAt,text:d.text,fieldVersion:[version,reportedUnitsVersion].includes(algorithmVersion)?5:[transitiveVersion,fieldVersion].includes(algorithmVersion)?3:algorithmVersion===comparisonVersion?2:undefined,spans:resultNumericSpans(d,[version,reportedUnitsVersion].includes(algorithmVersion)?5:[transitiveVersion,fieldVersion].includes(algorithmVersion)?3:algorithmVersion===comparisonVersion?2:undefined)})});
   markdownSections.push(`## ${md(s.title)}\n\n${md(d.text)}\n\n### Section-scoped analysis evidence (not literature citations)\n\n`+d.links.map(l=>`- ${md("["+l.label+"]")} ${md(l.wording.method)} · ${md(l.dataKind)} · exact result SHA-256: ${l.resultHash} · algorithm: ${md(l.algorithmVersion)}`).join("\n")+"\n\n");
  }
 }
 if(p.projectType==="Original qualitative research"){const qlinks=sections.flatMap(s=>s.evidenceLinks.flatMap((l:any)=>typeof l.qualitativeBinding==="string"?[l]:Array.isArray(l.links)?l.links.filter((v:any)=>typeof v.qualitativeBinding==="string"):[])) as any[];
  if(new Set(qlinks.map(l=>l.qualitativeBinding)).size>1)return fail("Qualitative package sections refer to different current coding, question or protocol receipts.");}
 const reporting=systematic?await resolveSystematicReporting(ctx,tx,p,timestamp):null;
 if(reporting&&(!reporting.gap||reporting.sections.some(x=>x.status!=="Current reviewed"||!sections.some(s=>s.sectionId===x.sectionId&&s.draftId===x.draftId&&s.draftDigest===x.draftDigest&&s.reviewDigest===x.reviewDigest))))return fail("Current systematic six-section, reporting and gap audit must exactly match selected reviewed heads.");
 if(reporting){
  const selectedScopes=new Map(sections.map(s=>[s.sectionId,s]));
  for(const audit of reporting.sections){const selected=selectedScopes.get(audit.sectionId!)!;for(const ref of audit.citations){if(!selected.citations.some((x:any)=>(x.sourceScope??selected.sectionId)===ref.scope&&x.label===ref.label&&x.sourceId===ref.sourceId&&x.sourceCheckId===ref.sourceCheckId&&x.doi===ref.doi))return fail("Systematic citation audit does not match exact selected section/source scope.");}}
 }
 const selectedIds=new Set(sections.map(s=>s.sectionId)),coverage=[...p.sections].sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id)).map(s=>({sectionId:s.id,title:s.title,order:s.order,status:selectedIds.has(s.id)?"Current reviewed draft selected":"Missing selected current reviewed draft"}));
 const blockers:Blocker[]=[...(sections.some(s=>s.numericEvidence.unresolved>0||(s.numericEvidence.coverageAudit?.issueCount??0)>0)?[{key:"numeric-context",status:"Needs review" as const,detail:"Some exact numeric wording remains researcher-reported, transitive, or unclassified; inspect per-section numeric evidence before final use.",action:"Assess the exact context, measure, unit and original receipt. No automated scientific verification."}]:[]),{key:"final-publication",status:"Hold",detail:"Final manuscript, author/ethics, outlet compliance and publication approval have not been independently established.",action:"Review all requirements and obtain explicit final human approval outside this draft-only package."}];
 for(const c of coverage.filter(c=>!selectedIds.has(c.sectionId)))blockers.push({key:"missing-section-"+c.sectionId,status:"Hold",detail:c.title+" has no selected current reviewed draft.",action:"Prepare, review and select the latest evidence-grounded draft."});
 const totalWords=sections.reduce((sum,s)=>sum+s.wordCount,0),abstract=sections.find(s=>normalize(s.title)==="abstract")?.wordCount??null;
 if(!profile)blockers.push({key:"outlet-missing",status:"Hold",detail:"No manually reviewed outlet profile selected.",action:"Record actual official guideline source URL/date and author-reviewed requirements."});
 else{
  blockers.push({key:"outlet-unverified",status:"Hold",detail:"Outlet and requirements are researcher reported; no live official retrieval or independent verification performed.",action:"Verify every requirement against the official current guidelines before submission."});
  if(profile.requiredSections===null)blockers.push({key:"required-sections-unknown",status:"Hold",detail:"Outlet-specific required sections unknown.",action:"Check official guidelines; do not infer sections."});
  else for(const name of profile.requiredSections.filter(name=>!sections.some(s=>normalize(s.title)===normalize(name))))blockers.push({key:"outlet-section-"+digest(name).slice(0,12),status:"Hold",detail:"Reported required section not included: "+name,action:"Prepare/review the required section or resolve official applicability."});
  const records=new Map(profile.requirements.map(r=>[r.field,r]));for(const field of OUTLET_REQUIREMENT_FIELDS.filter(f=>profile.type==="Conference"||!f.startsWith("conference"))){
   const r=records.get(field);if(!r||r.value===null)blockers.push({key:"requirement-"+field,status:"Needs review",detail:OUTLET_REQUIREMENT_LABELS[field]+" not captured or unknown.",action:"Check official source; record exact requirement or confirmed not applicable."});
  }
  const limit=records.get("manuscriptWordLimit")?.value,abstractLimit=records.get("abstractWordLimit")?.value;
  if(typeof limit==="number"&&totalWords>limit)blockers.push({key:"reported-word-limit",status:"Hold",detail:`Selected draft count ${totalWords} exceeds researcher-reported limit ${limit}.`,action:"Verify counting method and official limit; revise reviewed sections."});
  if(typeof abstractLimit==="number"&&abstract!==null&&abstract>abstractLimit)blockers.push({key:"reported-abstract-limit",status:"Hold",detail:`Selected abstract count ${abstract} exceeds researcher-reported limit ${abstractLimit}.`,action:"Verify abstract requirements and revise."});
 }
 if(reporting)for(const c of reporting.checklist.filter(x=>x.status!=="Recorded"))blockers.push({key:"systematic-"+digest(c.item).slice(0,12),status:"Needs review",detail:c.item+": "+c.detail,action:"Obtain documented researcher/official verification as applicable; no automatic compliance claim."});
 if(p.ethicsInfo?.approvalRequired)blockers.push({key:"ethics-review",status:"Needs review",detail:"Project records ethics approval requirement; independent applicability and documentation have not been established.",action:"Review protocol identifiers, consent and actual official ethics requirements."});
 blockers.push({key:"citation-format",status:"Needs review",detail:"Section-local citation labels are traceable, not outlet-specific final citation formatting.",action:"Verify exact outlet style and reference requirements before final submission."});
 if(sections.some(s=>s.evidenceLinks.some((l:any)=>l.dataKind==="Synthetic"||l.analysis?.dataKind==="Synthetic"||(Array.isArray(l.links)&&l.links.some((b:any)=>b.dataKind==="Synthetic"||b.analysis?.dataKind==="Synthetic")))))blockers.push({key:"synthetic-results",status:"Hold",detail:"Package includes synthetic input result blocks; no empirical measurements are claimed.",action:"Use actual lawfully reviewed research data for empirical publication, or explicitly label a simulation study."});
 const title=p.title||"Untitled research project";
 const markdown=`# ${md(title)}\n\n> REVIEW PACKAGE ONLY — incomplete, needs human review. NOT publication-ready or authorized for submission.\n\n${systematic?"Citation labels [S#] refer to the explicitly named source section or qualified gap scope; downstream scope mappings remain in the manifest. No empirical dataset or pooled analysis is claimed.":"Citation labels [S#] and analysis labels [A#] are scoped to each section."} Markdown syntax is escaped; original reviewed text hashes are in the manifest.\n\n`+markdownSections.join("\n")+(reporting?"## Systematic review reporting audit (review only)\n\n"+md(reporting.reportingScope)+"\n\n"+reporting.checklist.map(x=>"- "+md(x.item+": "+x.status+" — "+x.detail)).join("\n")+"\n\n":"")+"## Readiness blockers\n\n"+blockers.map(b=>`- ${md(b.status+": "+b.detail)} — ${md(b.action)}`).join("\n")+"\n";
 const outlet=profile?{id:profile.id,title:profile.title,publisher:profile.publisher,type:profile.type,sourceUrl:profile.sourceUrl,sourceDate:profile.sourceDate,sourceStatus:profile.sourceStatus,verifiedSource:false,authorConfirmed:true,requiredSections:profile.requiredSections,requirements:profile.requirements.map(r=>({field:r.field,value:r.value,state:r.state,sourceUrl:r.sourceUrl,retrievedAt:r.retrievedAt})),profileDigest:digest(profile),...(profile.version===2?{sourceExcerptBindings:profile.sourceExcerpts!.map(({quote,...binding})=>binding)}:{})}:null;
 const manifest={schemaVersion:2,algorithmVersion,projectId:ctx.projectId,title,publicationReady:false,status:"Incomplete review package — not for submission",outlet,coverage,selectedSections:sections,...(reporting?{systematicReview:{...reporting,reportingDigest:digest(reporting)}}:{}),totalSelectedWordCount:totalWords,wordCountMethod:"Whitespace-separated word-like tokens; preliminary, not jurisdiction/outlet compliance",blockers,manuscriptSha256:sha(markdown),privacy:p.projectType==="Original qualitative research"?"No raw corpus or exact transcript quotations included. Researcher-reviewed draft wording and hashed line locators only. No original document bytes, raw CSV, or private review rationales.":"No raw CSV, bootstrap replicate arrays, original document bytes, exact source passages or private researcher review rationales included. Only reviewed draft wording and linked hashes/metadata.",limitations:["Section-local reference labels, not exact outlet citation formatting; no journal rank, acceptance claim, provider verification or submission.","All selected drafts revalidated at assembly and export; missing sections remain explicit."]};
 if(Buffer.byteLength(JSON.stringify(manifest),"utf8")+Buffer.byteLength(markdown,"utf8")>750000)return fail(systematic?"Systematic review package exceeds bounded storage; revise shorter reviewed sections and exact claim selections.":"Review package exceeds bounded storage. Select fewer reviewed sections.");
 return {manifest,markdown,manifestSha256:sha(manifestJson(manifest)),manuscriptSha256:manifest.manuscriptSha256};
}
type Package={id:string;projectId:string;actorUid:string;actorEmail:string;selections:Selection[];profileId:string|null;projectVersion:number;projectRevision:number;createdAt:string;requestDigest:string;algorithmVersion:string;state:"Draft review package";manifest:Awaited<ReturnType<typeof buildPackage>>["manifest"];markdown:string;manifestSha256:string;manuscriptSha256:string};
function readPackage(ctx:Context,raw:unknown,id:string){
 if(!obj(raw)||raw.immutable!==true||!obj(raw.package)||raw.packageDigest!==digest(raw.package))return fail("Immutable review package missing or corrupted.");
 const p=raw.package as unknown as Package;
 if(p.id!==id||p.projectId!==ctx.projectId||p.actorUid!==ctx.actor.uid||p.actorEmail!==ctx.actor.email||![version,reportedUnitsVersion,transitiveVersion,fieldVersion,comparisonVersion,legacyVersion].includes(p.algorithmVersion)||p.state!=="Draft review package"||p.manifest.publicationReady!==false||p.manifestSha256!==sha(manifestJson(p.manifest))||p.manuscriptSha256!==sha(p.markdown)||p.manifest.manuscriptSha256!==p.manuscriptSha256)return fail("Review package provenance or exact file hash invalid.");
 return p;
}
async function validatePackageCurrent(ctx:Context,tx:WorkflowTransaction,p:ProjectState,pkg:Package,timestamp:string,exactReviewText?:Map<string,string>){
 const current=await buildPackage(ctx,tx,p,pkg.selections,pkg.profileId,timestamp,exactReviewText,pkg.algorithmVersion);
 if(digest(current)!==digest({manifest:pkg.manifest,markdown:pkg.markdown,manifestSha256:pkg.manifestSha256,manuscriptSha256:pkg.manuscriptSha256}))return fail("Review package inputs, section coverage or requirements changed; create a new package.");
 return current;
}
async function readPackageReview(ctx:Context,tx:WorkflowTransaction,pkg:Package){
 const r=await tx.get(packageReviewPath(ctx,pkg.id));if(r===null)return null;
 if(!obj(r)||r.packageId!==pkg.id||r.projectId!==ctx.projectId||r.actorUid!==ctx.actor.uid||r.actorEmail!==ctx.actor.email||r.packageDigest!==digest(pkg)||r.manuscriptSha256!==pkg.manuscriptSha256||r.manifestSha256!==pkg.manifestSha256||r.publicationReady!==false||r.immutable!==true||!["Reviewed","Hold","Reject"].includes(String(r.decision)))return fail("Immutable package review provenance invalid.");
 return r;
}
export async function createPublicationPackage(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["packageKey","selections","profileId","confirmedDraftOnly","expectedVersion","expectedRevision"])||typeof body.packageKey!=="string"||! /^[a-zA-Z0-9_-]{8,100}$/.test(body.packageKey)||!Array.isArray(body.selections)||body.selections.length<1||body.selections.length>12||body.selections.some(s=>!exact(s,["sectionId","kind","draftId","draftDigest"])||!bounded(s.sectionId)||!["Literature","Results","Methods","Discussion","Conclusion","Abstract"].includes(String(s.kind))||typeof s.draftId!=="string"||! /^(draft|resultdraft|methoddraft|synthesisdraft|qualdraft|sysdraft)-[a-f0-9]{48}$/.test(s.draftId)||typeof s.draftDigest!=="string"||!shaPattern.test(s.draftDigest))||new Set(body.selections.map(s=>(s as Selection).sectionId)).size!==body.selections.length||!(body.profileId===null||typeof body.profileId==="string"&&outletPattern.test(body.profileId))||body.confirmedDraftOnly!==true)return fail("Select 1–12 distinct latest draft receipts and explicit draft-only confirmation.","INVALID_OPERATION_REQUEST");
 const id="reviewpackage-"+digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,key:body.packageKey}).slice(0,48),timestamp=now(),requestDigest=digest({selections:body.selections,profileId:body.profileId});
 return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),path=packagePath(ctx,id),old=await tx.get(path);
 if(old!==null){const pkg=readPackage(ctx,old,id);if(pkg.requestDigest!==requestDigest)return fail("Package key conflicts with saved input selection.","OPERATION_IDENTITY_CONFLICT");await validatePackageCurrent(ctx,tx,p,pkg,timestamp);return {status:"packaged",package:pkg,packageDigest:digest(pkg),replayed:true};}
 requireRevision(p,body);const content=await buildPackage(ctx,tx,p,body.selections as Selection[],body.profileId as string|null,timestamp);
 const pkg:Package={...content,id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,selections:body.selections as Selection[],profileId:body.profileId as string|null,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,createdAt:timestamp,requestDigest,algorithmVersion:version,state:"Draft review package"};
 tx.create(path,{package:pkg,packageDigest:digest(pkg),immutable:true});return {status:"packaged",package:pkg,packageDigest:digest(pkg),replayed:false};
 });
}
export async function inspectPublicationPackage(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["packageId"])||typeof body.packageId!=="string"||!packagePattern.test(body.packageId))return fail("Exact review package ID required.","INVALID_OPERATION_REQUEST");
 const id=body.packageId as string;return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),pkg=readPackage(ctx,await tx.get(packagePath(ctx,id)),id),review=await readPackageReview(ctx,tx,pkg);
 try{await validatePackageCurrent(ctx,tx,p,pkg,now());return {status:"ok",current:true,package:pkg,packageDigest:digest(pkg),review,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0};}catch{return {status:"ok",current:false,package:{id:pkg.id,state:pkg.state,selections:pkg.selections,profileId:pkg.profileId},packageDigest:digest(pkg),review,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,reason:"Selected drafts or exact evidence/coverage no longer current. Content and export blocked."};}
 });
}
export async function reviewPublicationPackage(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["packageId","packageDigest","confirmedExactPackage","confirmedNotReady","decision","rationale","expectedVersion","expectedRevision"])||typeof body.packageId!=="string"||!packagePattern.test(body.packageId)||typeof body.packageDigest!=="string"||!shaPattern.test(body.packageDigest)||body.confirmedExactPackage!==true||body.confirmedNotReady!==true||!["Reviewed","Hold","Reject"].includes(String(body.decision))||!rationale(body.rationale))return fail("Separate exact package review and explicit not-ready confirmation required.","INVALID_OPERATION_REQUEST");
 const id=body.packageId as string;return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),pkg=readPackage(ctx,await tx.get(packagePath(ctx,id)),id),prior=await readPackageReview(ctx,tx,pkg);
 if(body.packageDigest!==digest(pkg))return fail("Exact package digest mismatch.");
 if(body.decision==="Reviewed")await validatePackageCurrent(ctx,tx,p,pkg,now());
 const reason=String(body.rationale).trim();if(prior){if(prior.decision!==body.decision||prior.rationale!==reason)return fail("Immutable package review already recorded.","OPERATION_IDENTITY_CONFLICT");return {status:"reviewed",review:prior,replayed:true};}
 requireRevision(p,body);const review={packageId:id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,packageDigest:digest(pkg),manifestSha256:pkg.manifestSha256,manuscriptSha256:pkg.manuscriptSha256,decision:body.decision,rationale:reason,reviewedAt:now(),immutable:true,publicationReady:false};
 tx.create(packageReviewPath(ctx,id),review);return {status:"reviewed",review,replayed:false};
 });
}
export async function exportPublicationPackage(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["packageId","packageDigest"])||typeof body.packageId!=="string"||!packagePattern.test(body.packageId)||typeof body.packageDigest!=="string"||!shaPattern.test(body.packageDigest))return fail("Exact reviewed package ID and digest required.","INVALID_OPERATION_REQUEST");
 const id=body.packageId as string;return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),pkg=readPackage(ctx,await tx.get(packagePath(ctx,id)),id),review=await readPackageReview(ctx,tx,pkg);
 if(body.packageDigest!==digest(pkg)||review?.decision!=="Reviewed")return fail("Separately reviewed exact draft package required.");
 await validatePackageCurrent(ctx,tx,p,pkg,now());
 return {status:"review-package-export",publicationReady:false,files:[{filename:"manuscript-REVIEW-ONLY.md",mime:"text/markdown;charset=utf-8",content:pkg.markdown,sha256:pkg.manuscriptSha256},{filename:"manifest-REVIEW-ONLY.json",mime:"application/json;charset=utf-8",content:manifestJson(pkg.manifest),sha256:pkg.manifestSha256}],reviewDigest:digest(review)};
 });
}

// Read-only internal resolver for explicitly scoped, distinct specialist Reviewer assignment.
// No private owner review rationale, underlying raw artifacts or unrestricted project reads returned.
export async function resolveCurrentCompliancePackage(ctx:Context,tx:WorkflowTransaction,id:string,expectedDigest:string,now=()=>new Date().toISOString()){
 if(!packagePattern.test(id)||!shaPattern.test(expectedDigest))return fail("Exact package ID/digest required.","INVALID_OPERATION_REQUEST");
 const p=await project(ctx,tx),pkg=readPackage(ctx,await tx.get(packagePath(ctx,id)),id),review=await readPackageReview(ctx,tx,pkg);
 if(p.dataSensitivity!=="Public"||digest(pkg)!==expectedDigest||review?.decision!=="Reviewed")return fail("Current separately Reviewed Public review package required.");
 await validatePackageCurrent(ctx,tx,p,pkg,now());
 return {id:pkg.id,packageDigest:digest(pkg),reviewDigest:digest(review),manifest:pkg.manifest,markdown:pkg.markdown,manifestSha256:pkg.manifestSha256,manuscriptSha256:pkg.manuscriptSha256,studyType:p.projectType};
}
export async function resolveCurrentSpecialistPackage(ctx:Context,tx:WorkflowTransaction,id:string,expectedDigest:string,now=()=>new Date().toISOString(),exactReviewText?:Map<string,string>){
 if(!packagePattern.test(id)||!shaPattern.test(expectedDigest))return fail("Exact package ID/digest required.","INVALID_OPERATION_REQUEST");
 const p=await project(ctx,tx),pkg=readPackage(ctx,await tx.get(packagePath(ctx,id)),id),review=await readPackageReview(ctx,tx,pkg);
 if(p.dataSensitivity!=="Public"||digest(pkg)!==expectedDigest||review?.decision!=="Reviewed")return fail("Current separately Reviewed Public review package required.");
 await validatePackageCurrent(ctx,tx,p,pkg,now(),exactReviewText);
 if(!hasCanonicalSixReviewSections(pkg.manifest.selectedSections))return fail("Full six canonical current reviewed sections required; declarations/outlet/ethics gaps remain visible.");
 return {id:pkg.id,packageDigest:digest(pkg),reviewDigest:digest(review),manifest:pkg.manifest,markdown:pkg.markdown,manifestSha256:pkg.manifestSha256,manuscriptSha256:pkg.manuscriptSha256};
}

/** Server-only submission PRE-FLIGHT. It never establishes official certification or produces final bytes. */
import {resolveEthicsScope} from "./governedEthicsRoutes";
import {resolveDeclarationExportSummary} from "./governedDeclarationsRoutes";
import {resolveSpecialistExportSummary} from "./governedSpecialistReviewRoutes";
import {assertReviewCitations} from "./governedStructuredFormats";
const preflightCategories=["citation-validity","analysis-approval","applicable-ethics","author-reviewer-signoff","demo-contamination"] as const;
type PreflightCategory=typeof preflightCategories[number];
type PreflightGate={category:PreflightCategory;state:"Current review evidence"|"Blocked"|"Unknown";reason:string;action:string;bindingDigest:string|null};
const gate=(category:PreflightCategory,state:PreflightGate["state"],reason:string,action:string,binding?:unknown):PreflightGate=>({category,state,reason,action,bindingDigest:binding===undefined?null:digest(binding)});
const unknown=(category:PreflightCategory)=>gate(category,"Unknown","Current exact prerequisite not established.","Resolve current saved records before checking again.");
const preflightHold=(category:PreflightCategory,reason:string,action:string)=>gate(category,"Blocked",reason,action);
// Inspect actual evidence-bearing project collections, not caller assertions. Bounded and conservative;
// absence of a flag is not proof that externally acquired material is genuine.
function inspectDemoFlags(p:ProjectState){
 const groups=["sections","sources","claims","evidenceRecords","datasets","analysisPlans","analysisOutputs","figures","tables","researchArtifacts","researchQuestions","qualitativeAnalysis"] as const;
 const flagged:string[]=[];let nodes=0,overflow=false;
 const scan=(value:unknown,depth:number):boolean=>{
  if(!value||typeof value!=="object")return false;
  if(++nodes>30000||depth>12){overflow=true;return false;}
  if(Array.isArray(value))return value.some(v=>scan(v,depth+1));
  const record=value as Record<string,unknown>;
  if(record.isDemo===true||record.isSynthetic===true||record.isDemoProject===true)return true;
  return Object.values(record).some(v=>scan(v,depth+1));
 };
 for(const group of groups)if(scan(p[group],0))flagged.push(group);
 return {flagged,overflow,projectMarkedDemo:p.isDemoProject===true};
}
export async function inspectSubmissionPreflight(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["packageId","packageDigest"])||typeof body.packageId!=="string"||!packagePattern.test(body.packageId)||typeof body.packageDigest!=="string"||!shaPattern.test(body.packageDigest))return fail("Exact review package ID and digest required; client readiness flags are not accepted.","INVALID_OPERATION_REQUEST");
 const request={packageId:body.packageId,packageDigest:body.packageDigest};
 return requireStore(ctx).transaction(async original=>{
  const cache=new Map<string,Promise<unknown|null>>(),tx:WorkflowTransaction={get:path=>{let pending=cache.get(path);if(!pending){pending=original.get(path);cache.set(path,pending);}return pending;},create:()=>fail("Read-only submission preflight."),set:()=>fail("Read-only submission preflight.")};
  const raw=await tx.get("projects/"+ctx.projectId);
  if(!obj(raw)||raw.id!==ctx.projectId||ctx.actor.role!=="Owner"||raw.ownerUid!==ctx.actor.uid||!obj(raw.members)||raw.members[ctx.actor.uid]!=="Owner"||!ctx.actor.email)return fail("Current authenticated project owner required.","UNAUTHORIZED_SCOPE");
  const p=raw as unknown as ProjectState,checkedAt=now(),flags=inspectDemoFlags(p);
  const gates=Object.fromEntries(preflightCategories.map(k=>[k,unknown(k)])) as Record<PreflightCategory,PreflightGate>;
  let packageCurrent=false,packageIdentityVerified=false,manifestSha256:string|null=null,manuscriptSha256:string|null=null,ownerReviewDigest:string|null=null;
  let outlet={state:"Unknown",reason:"Current official outlet requirements not established.",profileDigest:null as string|null};
  const result=()=>{
   const report={schemaVersion:1,algorithmVersion:"submission-preflight-v1",projectId:ctx.projectId,actorUid:ctx.actor.uid,packageId:request.packageId,packageDigest:request.packageDigest,projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,checkedAt,manifestSha256,manuscriptSha256,ownerReviewDigest,packageCurrent,packageIdentityVerified,gates:preflightCategories.map(k=>gates[k]),outlet,status:"Hold — final submission disabled",publicationReady:false as const,submissionEnabled:false as const,releaseAuthorized:false as const,limitations:["Local exact receipt checks are not scientific certification; official ethics, journal requirements and final author/reviewer approval are not established.","Read-only snapshot at checkedAt; repeat after any change. No final export bytes or submission are available."]};
   return {...report,reportDigest:digest(report)};
  };
  if(flags.projectMarkedDemo||flags.flagged.length){gates["demo-contamination"]=preflightHold("demo-contamination","Project or active research records carry explicit demo/synthetic flags.","Exclude demonstration records from the actual research project and re-review exact evidence.");}
  else if(flags.overflow)gates["demo-contamination"]=gate("demo-contamination","Unknown","Bounded scan cannot establish absence of marked demonstration records.","Review and reduce the bounded scope before rechecking.");
  else gates["demo-contamination"]=gate("demo-contamination","Current review evidence","No explicit demo/synthetic flags found in the bounded active project records; this does not verify real-world provenance.","Independently establish real data/evidence origin.",flags);
  if(flags.projectMarkedDemo)return result();
  if(p.dataSensitivity!=="Public"||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid){
   // No stale/corrupt/unauthorized evidence is evaluated or disclosed.
   gates["citation-validity"]=preflightHold("citation-validity","Current Public draft with valid project integrity required.","Restore a current trusted draft and review source provenance.");return result();
  }
  try{assertTrustedBootstrap(p);}catch{gates["citation-validity"]=preflightHold("citation-validity","Privileged project history is not trusted.","Restore attributable trusted history before review.");return result();}
  await project(ctx,tx);
  const pkg=readPackage(ctx,await tx.get(packagePath(ctx,request.packageId)),request.packageId);
  if(digest(pkg)!==request.packageDigest)return fail("Exact package digest mismatch.");
  packageIdentityVerified=true;manifestSha256=pkg.manifestSha256;manuscriptSha256=pkg.manuscriptSha256;
  const review=await readPackageReview(ctx,tx,pkg);ownerReviewDigest=review?digest(review):null;
  const selected=(kind:Selection["kind"])=>pkg.selections.filter(s=>s.kind===kind);
  const one=(kind:Selection["kind"])=>{const ss=selected(kind);if(ss.length!==1)throw new WorkflowOrchestrationError("Exact selected section missing or ambiguous.","PREREQUISITES_BLOCKED");return ss[0];};
  const fullKinds=["Abstract","Literature","Methods","Results","Discussion","Conclusion"] as const;
  try{if(review?.decision!=="Reviewed"||fullKinds.some(k=>selected(k).length!==1))throw new WorkflowOrchestrationError("Current individually reviewed full package required.","PREREQUISITES_BLOCKED");await validatePackageCurrent(ctx,tx,p,pkg,checkedAt);packageCurrent=true;}catch(e){if(!(e instanceof WorkflowOrchestrationError))throw e;}
  try{
   const sel=one("Literature"),r=await resolvePublicationLiteratureDraft(ctx,tx,sel.draftId,sel.draftDigest,checkedAt);
   if(r.draft.sectionId!==sel.sectionId||!r.draft.citations.length)throw new WorkflowOrchestrationError("Literature draft lacks bound current citations.","PREREQUISITES_BLOCKED");
   const citations=pkg.manifest.selectedSections.flatMap(s=>s.citations) as any[];
   const byDoi=new Map<string,any>();for(const c of citations){if(!c||typeof c.doi!=="string")throw Error("Malformed citation.");const k=c.doi.toLowerCase(),value={key:"ref"+sha(k).slice(0,24),title:c.title,authors:c.authors,year:c.year??null,venue:c.venue,doi:c.doi};const existing=byDoi.get(k);if(existing&&digest(existing)!==digest(value))throw Error("Conflicting citation.");byDoi.set(k,value);}
   assertReviewCitations([...byDoi.values()]);
   // If another section is stale, downstream citation closure cannot be claimed.
   gates["citation-validity"]=packageCurrent?gate("citation-validity","Current review evidence","All selected current reviewed sections and primary literature citations revalidated; official outlet citation style and scientific truth remain unverified.","Verify actual publication references and outlet style.",{draft:r.draftDigest,review:r.reviewDigest,citations:pkg.manifest.selectedSections.map(s=>({id:s.sectionId,citations:s.citations}))}):gate("citation-validity","Unknown","Primary literature is current, but not every downstream selected draft and citation scope is current.","Replace stale or missing reviewed sections and recheck.",{draft:r.draftDigest,review:r.reviewDigest});
  }catch(e){if(e instanceof WorkflowOrchestrationError&&e.code==="UNAUTHORIZED_SCOPE")throw e;gates["citation-validity"]=preflightHold("citation-validity","Missing, malformed, revoked or superseded exact literature/citation evidence.","Resolve current reviewed claims, sources and selected citation scope.");}
  try{
   const m=one("Methods"),r=one("Results");let actual:unknown;
   if(p.projectType==="Systematic review"){
    const [a,b]=await Promise.all([resolvePublicationSystematicDraft(ctx,tx,m.draftId,m.draftDigest,checkedAt),resolvePublicationSystematicDraft(ctx,tx,r.draftId,r.draftDigest,checkedAt)]);
    if(a.draft.assembly.kind!=="Methods"||b.draft.assembly.kind!=="Results"||a.draft.assembly.sectionId!==m.sectionId||b.draft.assembly.sectionId!==r.sectionId)throw Error("Mismatch.");
    actual={methods:a.draftDigest,results:b.draftDigest,reviews:[a.reviewDigest,b.reviewDigest],kind:"Systematic report synthesis; no empirical dataset or pooling required"};
   }else if(p.projectType==="Original qualitative research"){
    const [a,b]=await Promise.all([resolvePublicationQualitativeDraft(ctx,tx,m.draftId,m.draftDigest),resolvePublicationQualitativeDraft(ctx,tx,r.draftId,r.draftDigest)]);
    if(a.draft.assembly.kind!=="Methods"||b.draft.assembly.kind!=="Results"||a.draft.assembly.sectionId!==m.sectionId||b.draft.assembly.sectionId!==r.sectionId)throw Error("Mismatch.");
    actual={methods:a.draftDigest,results:b.draftDigest,reviews:[a.reviewDigest,b.reviewDigest],kind:"Qualitative coding and researcher interpretations"};
   }else{
    const [a,b]=await Promise.all([resolvePublicationMethodsDraft(ctx,tx,m.draftId,m.draftDigest),resolvePublicationResultDraft(ctx,tx,r.draftId,r.draftDigest)]);
    if(a.draft.assembly.sectionId!==m.sectionId||b.draft.sectionId!==r.sectionId)throw Error("Mismatch.");actual={methods:a.draftDigest,results:b.draftDigest,reviews:[a.reviewDigest,b.reviewDigest],kind:"Governed local analysis and approved literal result wording"};
   }
   gates["analysis-approval"]=gate("analysis-approval","Current review evidence","Exact selected Methods and Results and their design-specific current approval dependencies revalidated. No scientific validity or independent reproduction certification.","Confirm research design, applicable assumptions, genuine input origin and final interpretation.",actual);
  }catch(e){if(e instanceof WorkflowOrchestrationError&&e.code==="UNAUTHORIZED_SCOPE")throw e;gates["analysis-approval"]=preflightHold("analysis-approval","Missing, unapproved, revoked or stale exact Methods/Results analysis or synthesis receipts.","Review current design-specific analysis/qualitative/systematic inputs and revise dependent sections.");}
  const synthetic=pkg.manifest.blockers.some(b=>b.key==="synthetic-results")||pkg.manifest.selectedSections.some(s=>s.evidenceLinks.some(l=>obj(l)&&(l.dataKind==="Synthetic"||obj(l.analysis)&&l.analysis.dataKind==="Synthetic")));
  if(synthetic&&!flags.projectMarkedDemo&&!flags.flagged.length)gates["demo-contamination"]=gate("demo-contamination","Blocked","Current package contains explicitly synthetic research input. This may be valid simulation methodology, but must not be represented as real observations; final scientific origin not established.","Obtain independent confirmation of deliberate simulation design or genuine ethically obtained data.",{packageDigest:request.packageDigest,synthetic:true});
  let declarations:Awaited<ReturnType<typeof resolveDeclarationExportSummary>>|undefined,specialist:Awaited<ReturnType<typeof resolveSpecialistExportSummary>>|undefined;
  if(packageCurrent){try{declarations=await resolveDeclarationExportSummary(ctx,tx,pkg.id,request.packageDigest);}catch(e){if(!(e instanceof WorkflowOrchestrationError))throw e;}try{specialist=await resolveSpecialistExportSummary(ctx,tx,pkg.id,request.packageDigest);}catch(e){if(!(e instanceof WorkflowOrchestrationError))throw e;}}
  const ethics=declarations?.declarations.find(d=>d.category==="Ethics"),consent=declarations?.declarations.find(d=>d.category==="Consent");
  let scopedEthics:{state:string;receiptDigest:string|null}={state:"Missing",receiptDigest:null};
  if(packageCurrent&&ownerReviewDigest)try{scopedEthics=await resolveEthicsScope(ctx,tx,p,{id:pkg.id,packageDigest:request.packageDigest,reviewDigest:ownerReviewDigest,manifestSha256:pkg.manifestSha256,manuscriptSha256:pkg.manuscriptSha256,manifest:pkg.manifest});}catch(e){if(!(e instanceof WorkflowOrchestrationError))throw e;scopedEthics={state:"Invalid",receiptDigest:null};}
  const ethicsBinding={reportedRequired:p.ethicsInfo?.approvalRequired??null,ethics:ethics?.state??null,consent:consent?.state??null,declarationDigest:declarations?.declarationDigest??null,scopedEthics};
  const noIndependentEthicsBlock=packageCurrent&&scopedEthics.state==="Not applicable"&&p.ethicsInfo?.approvalRequired!==true;
  gates["applicable-ethics"]=noIndependentEthicsBlock?gate("applicable-ethics","Current review evidence","Documented owner-reported Not applicable scope for an exact current secondary public report review; no independent ethics blocker for this bounded scope. Not official ethics clearance or waiver.","Reassess if study scope changes; obtain any required authoritative decision before final release.",ethicsBinding):gate("applicable-ethics","Blocked",p.ethicsInfo?.approvalRequired===true||scopedEthics.state==="Required"?"Project reports applicable ethics approval; no independently verified approval or consent evidence has been established.":"Current exact ethics scope is "+scopedEthics.state+"; official ethics/consent applicability and any waiver or approval remain independently unverified.","Record the exact current ethics scope and obtain actual applicable documentation or authoritative not-applicable decision.",ethicsBinding);
  const authorsReviewed=declarations?.allAuthorsAttested===true&&declarations.authorMetadataComplete&&declarations.authors.every(a=>a.identityVerified===true),specialistReviewed=!!specialist?.reviews.length&&specialist.reviews.every(r=>r.overall==="Structural pass only"&&r.unresolved.length===0&&!!r.reviewDigest);
  gates["author-reviewer-signoff"]=gate("author-reviewer-signoff",packageCurrent&&authorsReviewed&&specialistReviewed?"Unknown":"Blocked",packageCurrent&&authorsReviewed&&specialistReviewed?"Current personal author attestations and distinct structural reviewer pass exist, but final author/reviewer publication approval and official certifications do not.":"Exact current owner package review, all personal verified-account author attestations, formal reported metadata and a distinct reviewer without unresolved issues are not all established.","Obtain each current author's own final signoff and independent reviewer resolution after any changes.",{ownerReviewDigest,declarationDigest:declarations?.declarationDigest??null,authorsReviewed,specialistReviewed,reviewDigests:specialist?.reviews.map(r=>r.reviewDigest)??[]});
  const profile=pkg.manifest.outlet;outlet={state:"Blocked",reason:profile?"Current selected outlet record is author reported only, not independently verified against official source or requirements.":"No current selected independently verified outlet and requirements.",profileDigest:profile?.profileDigest??null};
  return result();
 });
}
/** Deliberate deny-only server boundary, including when a local checklist has no reported conflicts. */
export async function denySubmissionExport(ctx:Context,body:unknown){
 const report=await inspectSubmissionPreflight(ctx,body);
 return fail("Final submission export is disabled; current preflight remains Hold ("+report.reportDigest+"). No final file generated.");
}
