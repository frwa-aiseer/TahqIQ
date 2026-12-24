import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {publicationRoot} from "./publicationDraftHeads";
import {resolveCurrentSpecialistPackage} from "./governedPublicationRoutes";
import {validateTrustedTransitionIntegrity,assertTrustedBootstrap} from "./trustedTransitions";
import {SPECIALIST_REVIEWERS,runSpecialistReview,type StructuredReviewIssue} from "../lib/specialistReviewAgents";
import type {ProjectState} from "../types";
type Context={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Obj=Record<string,unknown>;
const fail=(s:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(s,code);};
const obj=(x:unknown):x is Obj=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Obj=>obj(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const text=(x:unknown,n=2000):x is string=>typeof x==="string"&&x.trim().length>0&&x.length<=n;
const reason=(x:unknown):x is string=>text(x)&&x.trim().length>=8;
const sha=/^[a-f0-9]{64}$/,assignmentPattern=/^specialist-[a-f0-9]{48}$/,packagePattern=/^reviewpackage-[a-f0-9]{48}$/;
const root=(c:Context)=>publicationRoot(c.projectId);
const path=(c:Context,id:string)=>root(c)+"/specialistAssignments/"+id;
const head=(c:Context,uid:string)=>root(c)+"/specialistAssignmentHeads/"+digest(uid);
const store=(c:Context)=>c.store??fail("Durable specialist review store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
const categories=["Originality","Evidence","Methods","Analysis","Limitations","Compliance"] as const;
type Category=typeof categories[number];
type Check={category:Category;sectionId:string;sectionTextSha256:string;provenanceDigest:string;decision:"Pass"|"Hold"|"Revise";comment:string;issue?:StructuredReviewIssue};
type Assignment={id:string;projectId:string;ownerUid:string;ownerEmail:string;reviewerUid:string;reviewerEmail:string;packageId:string;packageDigest:string;ownerReviewDigest:string;manifestSha256:string;manuscriptSha256:string;previousAssignmentId:string|null;confirmedScopedPublicDisclosure:true;rationale:string;createdAt:string};
async function project(c:Context,t:WorkflowTransaction,role:"Owner"|"Reviewer"){
 const raw=await t.get("projects/"+c.projectId);
 if(!obj(raw)||raw.id!==c.projectId||c.actor.role!==role||!c.actor.email||!obj(raw.members)||raw.members[c.actor.uid]!==role||((role==="Owner")!==(raw.ownerUid===c.actor.uid)))return fail("Exact authenticated project "+role+" required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;
 if(p.dataSensitivity!=="Public"||p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Public non-demo draft project with valid integrity required; confidential reviewer sharing not enabled.");
 try{assertTrustedBootstrap(p);}catch{return fail("Trusted project history required.");}return p;
}
function currentReviewer(p:ProjectState,uid:string){
 const m=(p.memberList||[]).filter(x=>x.uid===uid&&x.role==="Reviewer");
 if(uid===p.ownerUid||p.members?.[uid]!=="Reviewer"||m.length!==1||!text(m[0].email,300))return fail("Existing authorized distinct Reviewer membership required.","UNAUTHORIZED_SCOPE");
 return m[0];
}
function identity(a:Omit<Assignment,"id"|"createdAt"|"rationale">){return "specialist-"+digest(a).slice(0,48);}
function read(c:Context,v:unknown,id:string){
 if(!obj(v)||v.immutable!==true||!obj(v.assignment)||v.assignmentDigest!==digest(v.assignment))return fail("Immutable specialist assignment missing or invalid.");
 const a=v.assignment as unknown as Assignment;
 const {id:_,createdAt:__,rationale:___,...scope}=a;
 if(a.id!==id||a.projectId!==c.projectId||a.ownerUid===a.reviewerUid||identity(scope)!==a.id||a.confirmedScopedPublicDisclosure!==true||!reason(a.rationale))return fail("Assignment identity invalid.");return a;
}
const ownerCtx=(c:Context,a:Assignment):Context=>({...c,actor:{uid:a.ownerUid,email:a.ownerEmail,role:"Owner"}});
async function load(c:Context,t:WorkflowTransaction,id:string,role:"Owner"|"Reviewer",mustCurrent=true){
 const p=await project(c,t,role),a=read(c,await t.get(path(c,id)),id),h=await t.get(head(c,a.reviewerUid));
 let membershipValid=false;try{membershipValid=currentReviewer(p,a.reviewerUid).email===a.reviewerEmail;}catch{/* former reviewer denied; owner may inspect historical audit */}
 if(a.ownerUid!==p.ownerUid||(role==="Owner"?(a.ownerUid!==c.actor.uid||a.ownerEmail!==c.actor.email):(a.reviewerUid!==c.actor.uid||a.reviewerEmail!==c.actor.email))||(!membershipValid&&(role!=="Owner"||mustCurrent)))return fail("Assignment scope or reviewer membership changed.","UNAUTHORIZED_SCOPE");
 const latest=membershipValid&&obj(h)&&h.assignmentId===a.id&&h.assignmentDigest===digest(a)&&h.projectId===c.projectId&&h.reviewerUid===a.reviewerUid;
 if(mustCurrent&&!latest)return fail("Assignment superseded; current review scope required.");
 return {a,p,latest};
}
type SafePackage=Awaited<ReturnType<typeof resolveCurrentSpecialistPackage>>;
async function resolve(c:Context,t:WorkflowTransaction,a:Assignment){
 const pkg=await resolveCurrentSpecialistPackage(ownerCtx(c,a),t,a.packageId,a.packageDigest);
 if(pkg.reviewDigest!==a.ownerReviewDigest||pkg.manifestSha256!==a.manifestSha256||pkg.manuscriptSha256!==a.manuscriptSha256)return fail("Assigned exact review package changed.");return pkg;
}
async function readReview(c:Context,t:WorkflowTransaction,a:Assignment){
 const v=await t.get(path(c,a.id)+"/decisions/review");if(v===null)return null;
 if(!obj(v)||v.immutable!==true||!obj(v.review)||v.reviewDigest!==digest(v.review)||v.review.assignmentId!==a.id||v.review.projectId!==a.projectId||v.review.reviewerUid!==a.reviewerUid||v.review.reviewerEmail!==a.reviewerEmail||v.review.packageDigest!==a.packageDigest||v.review.publicationReady!==false||!Array.isArray(v.review.checks))return fail("Immutable specialist review invalid.");
 return v;
}
async function readResponse(c:Context,t:WorkflowTransaction,a:Assignment,review:Obj|null){
 const v=await t.get(path(c,a.id)+"/decisions/response");if(v===null)return null;
 if(!obj(v)||v.immutable!==true||!obj(v.response)||v.responseDigest!==digest(v.response)||v.response.assignmentId!==a.id||v.response.ownerUid!==a.ownerUid||v.response.projectId!==a.projectId||v.response.reviewDigest!==review?.reviewDigest||v.response.issuesClosed!==false)return fail("Immutable owner response invalid.");return v;
}
export async function assignSpecialistReview(c:Context,b:unknown){
 if(!exact(b,["packageId","packageDigest","reviewerUid","previousAssignmentId","confirmedScopedPublicDisclosure","rationale"])||typeof b.packageId!=="string"||!packagePattern.test(b.packageId)||typeof b.packageDigest!=="string"||!sha.test(b.packageDigest)||!text(b.reviewerUid,200)||!(b.previousAssignmentId===null||typeof b.previousAssignmentId==="string"&&assignmentPattern.test(b.previousAssignmentId))||b.confirmedScopedPublicDisclosure!==true||!reason(b.rationale))return fail("Exact separately Reviewed Public package and existing reviewer with explicit scoped disclosure required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t,"Owner"),m=currentReviewer(p,b.reviewerUid as string),pkg=await resolveCurrentSpecialistPackage(c,t,b.packageId as string,b.packageDigest as string),h=await t.get(head(c,m.uid));
 const sc={projectId:c.projectId,ownerUid:c.actor.uid,ownerEmail:c.actor.email!,reviewerUid:m.uid,reviewerEmail:m.email,packageId:pkg.id,packageDigest:pkg.packageDigest,ownerReviewDigest:pkg.reviewDigest,manifestSha256:pkg.manifestSha256,manuscriptSha256:pkg.manuscriptSha256,previousAssignmentId:b.previousAssignmentId as string|null,confirmedScopedPublicDisclosure:true as const},id=identity(sc),old=await t.get(path(c,id));
 if(old){const a=read(c,old,id);if(!obj(h)||h.assignmentId!==a.id||h.assignmentDigest!==digest(a)||a.rationale!==b.rationale)return fail("Assignment replay conflict or supersession.","OPERATION_IDENTITY_CONFLICT");return {status:"assigned",assignment:a,assignmentDigest:digest(a),replayed:true};}
 if((obj(h)?h.assignmentId:null)!==b.previousAssignmentId)return fail("Identify exact previous reviewer assignment before re-review.","OPERATION_IDENTITY_CONFLICT");
 if(h&&(!obj(h)||h.projectId!==c.projectId||h.reviewerUid!==m.uid))return fail("Reviewer assignment head invalid.");
 if(b.previousAssignmentId){const {a:prior}=await load(c,t,b.previousAssignmentId as string,"Owner"),review=await readReview(c,t,prior),response=await readResponse(c,t,prior,review);
  if(!review||!response)return fail("Previous reviewer decision and separate owner response required.");
  if(prior.reviewerUid!==m.uid||prior.packageId===pkg.id||prior.packageDigest===pkg.packageDigest||(prior.manuscriptSha256===pkg.manuscriptSha256&&prior.manifestSha256===pkg.manifestSha256))return fail("Re-review requires a genuinely changed current Reviewed package for the same reviewer.");
 }
 const a:Assignment={...sc,id,rationale:b.rationale as string,createdAt:new Date().toISOString()};t.create(path(c,id),{assignment:a,assignmentDigest:digest(a),immutable:true});t.set(head(c,m.uid),{projectId:c.projectId,reviewerUid:m.uid,assignmentId:id,assignmentDigest:digest(a)});return {status:"assigned",assignment:a,assignmentDigest:digest(a),replayed:false};});
}
const sectionRefs=(pkg:SafePackage)=>pkg.manifest.selectedSections.map(s=>({sectionId:s.sectionId,title:s.title,kind:s.kind,textSha256:s.textSha256,provenanceDigests:s.evidenceLinks.map(l=>digest(l))}));
async function previousContext(c:Context,t:WorkflowTransaction,a:Assignment){
 if(!a.previousAssignmentId)return null;
 const prior=read(c,await t.get(path(c,a.previousAssignmentId)),a.previousAssignmentId);
 if(prior.reviewerUid!==a.reviewerUid||prior.ownerUid!==a.ownerUid)return fail("Previous review scope invalid.");
 const r=await readReview(c,t,prior),response=await readResponse(c,t,prior,r);
 if(!r||!response)return fail("Previous review/response missing.");
 return {assignmentId:prior.id,packageId:prior.packageId,review:r.review,response:response.response};
}
export async function inspectSpecialistReviewer(c:Context,b:unknown){
 if(!exact(b,["assignmentId"])||!(b.assignmentId===null||typeof b.assignmentId==="string"&&assignmentPattern.test(b.assignmentId)))return fail("Exact assignment ID or current assignment lookup required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{await project(c,t,"Reviewer");const h=await t.get(head(c,c.actor.uid)),id=b.assignmentId||(obj(h)?h.assignmentId:null);
 if(!id)return {status:"none"};if(typeof id!=="string"||!assignmentPattern.test(id))return fail("Assignment head invalid.");
 const {a}=await load(c,t,id,"Reviewer"),pkg=await resolve(c,t,a),r=await readReview(c,t,a),response=await readResponse(c,t,a,r),previous=await previousContext(c,t,a);
 return {status:"ok",assignment:{id:a.id,packageId:a.packageId,packageDigest:a.packageDigest,manifestSha256:a.manifestSha256,manuscriptSha256:a.manuscriptSha256,previousAssignmentId:a.previousAssignmentId},package:pkg,sectionRefs:sectionRefs(pkg),categories,review:r,response,previous,publicationReady:false};});
}
/** Six model reviewer contracts are currently unavailable; never substitute human
 * assessments or canned output. Exact package authorization is checked first. */
export async function inspectSpecialistAvailability(c:Context,b:unknown){
 if(!exact(b,["packageId","packageDigest"])||typeof b.packageId!=="string"||!packagePattern.test(b.packageId)||typeof b.packageDigest!=="string"||!sha.test(b.packageDigest))return fail("Exact current package identity required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t,"Owner");const pkg=await resolveCurrentSpecialistPackage(c,t,b.packageId as string,b.packageDigest as string);
 return {status:"ok",projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity?.revision||0,packageId:pkg.id,packageDigest:pkg.packageDigest,manuscriptSha256:pkg.manuscriptSha256,ownerReviewDigest:pkg.reviewDigest,reviewers:SPECIALIST_REVIEWERS.map(r=>runSpecialistReview(r,false)),reason:"Independent model specialist reviews remain unavailable; no model called here. The separate local checklist proposal is only a priority suggestion, not a specialist assessment.",publicationReady:false};});
}
function validateChecks(raw:unknown,pkg:SafePackage):Check[]{
 if(!Array.isArray(raw)||raw.length!==categories.length||new Set(raw.map(x=>x?.category)).size!==categories.length)return fail("Exactly one disposition per specialist review category required.","INVALID_OPERATION_REQUEST");
 const refs=sectionRefs(pkg),checks=raw.map(x=>{
  if(!(exact(x,["category","sectionId","sectionTextSha256","provenanceDigest","decision","comment"])||exact(x,["category","sectionId","sectionTextSha256","provenanceDigest","decision","comment","issue"]))||!categories.includes(x.category as Category)||!text(x.sectionId,200)||!["Pass","Hold","Revise"].includes(String(x.decision))||!reason(x.comment))return fail("Bounded specific section-referenced disposition required.","INVALID_OPERATION_REQUEST");
  const s=refs.find(v=>v.sectionId===x.sectionId);
  if(!s||s.textSha256!==x.sectionTextSha256||!s.provenanceDigests.includes(String(x.provenanceDigest)))return fail("Exact current section/provenance reference required.");
  if((x.category==="Originality"||x.category==="Compliance")&&x.decision==="Pass")return fail("Independent originality and official journal/ethics compliance not verified; Hold or Revise required.");
  if("issue" in x){
   const i=x.issue;
   if(!exact(i,["severity","manuscriptLocation","problem","rationale","evidenceOrResultIds","suggestedCorrection","confidence"])||!["Critical","Major","Minor","Recommendation"].includes(String(i.severity))||!["High","Medium","Low"].includes(String(i.confidence))||i.manuscriptLocation!==s.sectionId||!reason(i.problem)||!reason(i.rationale)||!reason(i.suggestedCorrection)||!Array.isArray(i.evidenceOrResultIds)||i.evidenceOrResultIds.length!==1||i.evidenceOrResultIds[0]!==x.provenanceDigest)return fail("Structured issue must refer to exact current section and provenance; severity, rationale, correction and confidence required.","INVALID_OPERATION_REQUEST");
   if(x.decision==="Pass")return fail("A passing criterion cannot contain an unresolved structured issue.","INVALID_OPERATION_REQUEST");
  }
  return x as unknown as Check;
 });
 return checks.sort((a,b)=>categories.indexOf(a.category)-categories.indexOf(b.category));
}
export async function submitSpecialistReview(c:Context,b:unknown){
 if(!exact(b,["assignmentId","packageDigest","checks","confirmedIndependentHumanReview","confirmedNotPublicationReady"])||typeof b.assignmentId!=="string"||!assignmentPattern.test(b.assignmentId)||typeof b.packageDigest!=="string"||!sha.test(b.packageDigest)||b.confirmedIndependentHumanReview!==true||b.confirmedNotPublicationReady!==true)return fail("Separate exact human reviewer disposition and not-ready acknowledgement required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const {a}=await load(c,t,b.assignmentId as string,"Reviewer"),pkg=await resolve(c,t,a),old=await readReview(c,t,a);if(b.packageDigest!==a.packageDigest)return fail("Assigned package digest mismatch.");if(old)return fail("Immutable specialist review already exists.","OPERATION_IDENTITY_CONFLICT");
 const checks=validateChecks(b.checks,pkg),unresolved=checks.filter(x=>x.decision!=="Pass").map(x=>x.category),review={assignmentId:a.id,projectId:c.projectId,reviewerUid:c.actor.uid,reviewerEmail:c.actor.email!,packageDigest:a.packageDigest,manifestSha256:a.manifestSha256,manuscriptSha256:a.manuscriptSha256,checks,unresolved,overall:checks.some(x=>x.decision==="Hold")?"Hold":unresolved.length?"Revise":"Structural pass only",reviewScope:"Authenticated human Reviewer role; credentials, authorship, ethics, originality, official outlet and scientific validity not independently certified.",publicationReady:false,reviewedAt:new Date().toISOString()};
 const record={review,reviewDigest:digest(review),immutable:true};t.create(path(c,a.id)+"/decisions/review",record);return {status:"reviewed",...record};});
}
export async function inspectSpecialistOwner(c:Context,b:unknown){
 if(!exact(b,["assignmentId"])||typeof b.assignmentId!=="string"||!assignmentPattern.test(b.assignmentId))return fail("Exact assignment ID required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const {a,latest}=await load(c,t,b.assignmentId as string,"Owner",false),r=await readReview(c,t,a),response=await readResponse(c,t,a,r);let current=false;try{await resolve(c,t,a);current=latest;}catch{/* history only */}
 return {status:"ok",assignment:a,assignmentDigest:digest(a),current,review:r,response,readiness:{publicationReady:false,unresolved:obj(r?.review)?r!.review.unresolved:categories,requiresReviewerReReview:!!response,reason:"Independent authorship, ethics, originality, official journal compliance and final publication approval not established."}};});
}
export async function respondSpecialistReview(c:Context,b:unknown){
 if(!exact(b,["assignmentId","reviewDigest","responses","confirmedNoAutoClosure"])||typeof b.assignmentId!=="string"||!assignmentPattern.test(b.assignmentId)||typeof b.reviewDigest!=="string"||!sha.test(b.reviewDigest)||!Array.isArray(b.responses)||b.confirmedNoAutoClosure!==true)return fail("Exact specialist review response required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const {a}=await load(c,t,b.assignmentId as string,"Owner"),r=await readReview(c,t,a),old=await readResponse(c,t,a,r);if(!r||!obj(r.review)||r.reviewDigest!==b.reviewDigest||!Array.isArray(r.review.unresolved))return fail("Exact reviewer disposition required.");if(old)return fail("Immutable owner response already recorded.","OPERATION_IDENTITY_CONFLICT");
 const required=r.review.unresolved,responses=b.responses as unknown[];
 if(responses.length!==required.length||new Set(responses.map(x=>obj(x)?x.category:null)).size!==required.length||responses.some(x=>!exact(x,["category","action","comment"])||!required.includes(x.category)||!["Will revise","Clarify","Cannot resolve"].includes(String(x.action))||!reason(x.comment)))return fail("Respond separately to every unresolved category; no issue may be auto-closed.");
 const response={assignmentId:a.id,projectId:c.projectId,ownerUid:c.actor.uid,ownerEmail:c.actor.email!,reviewDigest:r.reviewDigest,responses,issuesClosed:false,publicationReady:false,requiresNewCurrentPackageAndReviewerReReview:true,respondedAt:new Date().toISOString()};
 const record={response,responseDigest:digest(response),immutable:true};t.create(path(c,a.id)+"/decisions/response",record);return {status:"responded",...record};});
}

// Export statuses only; no reviewer identities, confidential comments or owner response details.
export async function resolveSpecialistExportSummary(c:Context,t:WorkflowTransaction,packageId:string,packageDigest:string){
 const p=await project(c,t,"Owner"),reviewers=(p.memberList||[]).filter(m=>m.role==="Reviewer"&&p.members?.[m.uid]==="Reviewer");
 if(reviewers.length>20)return fail("Too many reviewer scopes for bounded export.");
 const reviews=[];
 for(const m of reviewers){const h=await t.get(head(c,m.uid));if(!h)continue;if(!obj(h)||typeof h.assignmentId!=="string")return fail("Reviewer assignment head invalid.");
  const {a,latest}=await load(c,t,h.assignmentId,"Owner",false);if(!latest||a.packageId!==packageId||a.packageDigest!==packageDigest)continue;
  await resolve(c,t,a);const r=await readReview(c,t,a),response=await readResponse(c,t,a,r);
  const review=r&&obj(r.review)?r.review:null;reviews.push({assignmentDigest:digest(a),reviewDigest:r?.reviewDigest||null,overall:review?.overall||"Review missing",unresolved:Array.isArray(review?.unresolved)?review.unresolved:[...categories],checks:review&&Array.isArray(review.checks)?review.checks.map((q:Obj)=>({category:q.category,decision:q.decision,sectionId:q.sectionId,sectionTextSha256:q.sectionTextSha256,provenanceDigest:q.provenanceDigest})):[],ownerResponseRecorded:!!response,issuesClosed:false});
 }
 return {status:reviews.length?"Current scoped human reviewer status; not independent external peer-review certification":"Hold — no current scoped separate specialist review",reviews,publicationReady:false};
}

// R28c: exact current human findings and immutable owner decisions. No model,
// synthetic comment, automated closure, or publication release is involved.
const revisionDecisionStates=["Addressed—Needs Recheck","Verified Resolved","Accepted Risk","Rejected Suggestion"] as const;
type DecisionState=typeof revisionDecisionStates[number];
type Finding={id:string;reviewerUid:string;assignmentId:string;reviewDigest:string;category:Category;sectionId:string;sectionTextSha256:string;provenanceDigest:string;statement:string;severity:"P0"|"Major"|"Moderate"|"Minor"|"Unclassified";scope:"Current"|"Prior";decision:string;responseDigest:string|null;revisionEvidence:{assignmentId:string;sectionTextSha256:string;provenanceDigests:string[];reviewDigest:string|null;reviewPass:boolean}|null;historicalDecisions:{packageDigest:string;state:DecisionState;decisionDigest:string}[];recordedState:"Open"|DecisionState;decisionDigest:string|null;available:DecisionState[]};
const revisionPath=(c:Context,f:string,p:string,stage:"addressed"|"final")=>root(c)+"/revisionDecisions/"+digest({findingId:f,packageDigest:p,stage});
function severityOf(q:Check):Finding["severity"]{
 if(q.category==="Originality"||q.category==="Compliance"||q.issue?.severity==="Critical")return "P0";
 return q.issue?.severity==="Major"?"Major":q.issue?.severity==="Minor"?"Moderate":q.issue?.severity==="Recommendation"?"Minor":"Unclassified";
}
async function readRevision(c:Context,t:WorkflowTransaction,f:Finding,pkg:Pick<SafePackage,"packageDigest">,stage:"addressed"|"final"){
 const val=await t.get(revisionPath(c,f.id,pkg.packageDigest,stage));if(val===null)return null;
 if(!obj(val)||val.immutable!==true||!obj(val.record)||val.decisionDigest!==digest(val.record)||val.record.findingId!==f.id||val.record.packageDigest!==pkg.packageDigest||val.record.projectId!==c.projectId||val.record.ownerUid!==c.actor.uid||val.record.reviewDigest!==f.reviewDigest||!revisionDecisionStates.includes(val.record.state as DecisionState)||val.record.publicationReady!==false||!reason(val.record.rationale)||(stage==="addressed")!==(val.record.state==="Addressed—Needs Recheck"))return fail("Immutable exact revision decision invalid.");
 return val;
}
async function revisionFindings(c:Context,t:WorkflowTransaction,pkg:SafePackage,p:ProjectState){
 const reviewers=(p.memberList||[]).filter(m=>m.role==="Reviewer"&&p.members?.[m.uid]==="Reviewer");if(reviewers.length>20)return fail("Too many reviewer scopes for bounded revision synthesis.");
 const rows:Finding[]=[];
 for(const m of reviewers){
  const h=await t.get(head(c,m.uid));if(!h)continue;if(!obj(h)||typeof h.assignmentId!=="string")return fail("Reviewer assignment head invalid.");
  const {a,latest}=await load(c,t,h.assignmentId,"Owner",false);
  if(!latest)continue;
  const headMatches=a.packageId===pkg.id&&a.packageDigest===pkg.packageDigest;
  if(headMatches)await resolve(c,t,a);const currentReview=await readReview(c,t,a),visited=new Set<string>();let item:Assignment|null=a,child:Assignment|null=null;
  while(item){
   if(visited.size>=8||visited.has(item.id))return fail("Reviewer revision history exceeds bounded supported depth or contains a cycle; no partial synthesis.");
   visited.add(item.id);
   const r=await readReview(c,t,item),response=await readResponse(c,t,item,r);
   if(r&&obj(r.review)&&Array.isArray(r.review.checks)){
    for(const q of r.review.checks as Check[]){
     if(q.decision==="Pass")continue;
     const current=headMatches&&item.id===a.id,immediate=headMatches&&item.id===a.previousAssignmentId,section=sectionRefs(pkg).find(s=>s.sectionId===q.sectionId);
     const ownerRevised=!!response&&obj(response.response)&&Array.isArray(response.response.responses)&&response.response.responses.some(x=>obj(x)&&x.category===q.category&&x.action==="Will revise");
     const actualChange=immediate&&ownerRevised&&section&&section.textSha256!==q.sectionTextSha256;
     const recheck=actualChange&&currentReview&&obj(currentReview.review)&&Array.isArray(currentReview.review.checks)?currentReview.review.checks.find(x=>obj(x)&&x.category===q.category&&x.sectionId===q.sectionId&&x.sectionTextSha256===section.textSha256&&x.decision==="Pass"):null;
     const f:Finding={id:digest({assignmentId:item.id,reviewDigest:r.reviewDigest,category:q.category}),reviewerUid:item.reviewerUid,assignmentId:item.id,reviewDigest:String(r.reviewDigest),category:q.category,sectionId:q.sectionId,sectionTextSha256:q.sectionTextSha256,provenanceDigest:q.provenanceDigest,statement:q.comment,severity:severityOf(q),scope:current?"Current":"Prior",decision:q.decision,responseDigest:response?String(response.responseDigest):null,revisionEvidence:actualChange?{assignmentId:a.id,sectionTextSha256:section.textSha256,provenanceDigests:section.provenanceDigests,reviewDigest:currentReview?String(currentReview.reviewDigest):null,reviewPass:!!recheck}:null,historicalDecisions:[],recordedState:"Open",decisionDigest:null,available:[]};
     for(const oldDigest of new Set([item.packageDigest,child?.packageDigest].filter((x):x is string=>!!x&&x!==pkg.packageDigest))){
      for(const phase of ["addressed","final"] as const){const old=await readRevision(c,t,f,{packageDigest:oldDigest},phase);if(old&&obj(old.record))f.historicalDecisions.push({packageDigest:oldDigest,state:old.record.state as DecisionState,decisionDigest:String(old.decisionDigest)});}
     }
     const addressed=await readRevision(c,t,f,pkg,"addressed"),final=await readRevision(c,t,f,pkg,"final");
     if(final&&obj(final.record)){
      f.recordedState=final.record.state as DecisionState;f.decisionDigest=String(final.decisionDigest);
      if(f.recordedState==="Verified Resolved"&&(!addressed||!f.revisionEvidence?.reviewPass||final.record.addressedDigest!==addressed.decisionDigest||final.record.recheckReviewDigest!==f.revisionEvidence.reviewDigest))return fail("Prior resolution no longer has exact current independent revalidation.");
     }else if(addressed){f.recordedState="Addressed—Needs Recheck";f.decisionDigest=String(addressed.decisionDigest);if(f.revisionEvidence?.reviewPass)f.available.push("Verified Resolved");}
     else{
      if(f.revisionEvidence)f.available.push("Addressed—Needs Recheck");
      if(current&&q.decision==="Revise"&&f.severity!=="P0"&&f.severity!=="Unclassified")f.available.push("Accepted Risk","Rejected Suggestion");
     }
     rows.push(f);
    }
   }
   if(!item.previousAssignmentId)break;
   const prior=read(c,await t.get(path(c,item.previousAssignmentId)),item.previousAssignmentId);
   if(prior.reviewerUid!==a.reviewerUid||prior.ownerUid!==a.ownerUid)return fail("Prior assignment scope invalid.");
   child=item;item=prior;
  }
 }
 return rows;
}
function revisionRequest(b:unknown){
 if(!obj(b)||typeof b.packageId!=="string"||!packagePattern.test(b.packageId)||typeof b.packageDigest!=="string"||!sha.test(b.packageDigest))return fail("Exact current reviewed package required.","INVALID_OPERATION_REQUEST");
 return {packageId:b.packageId,packageDigest:b.packageDigest};
}
export async function inspectRevisionWorkspace(c:Context,b:unknown){
 if(!exact(b,["packageId","packageDigest"]))return fail("Exact revision inspection request required.","INVALID_OPERATION_REQUEST");
 const input=revisionRequest(b);
 return store(c).transaction(async t=>{const p=await project(c,t,"Owner"),pkg=await resolveCurrentSpecialistPackage(c,t,input.packageId,input.packageDigest),rows=await revisionFindings(c,t,pkg,p);
 return {status:"ok",...input,rows,groups:["P0","Major","Moderate","Minor","Unclassified"].map(severity=>({severity,count:rows.filter(x=>x.severity===severity).length})),modelSynthesis:"Unavailable — human findings kept separate",publicationReady:false};});
}
export async function recordRevisionDecision(c:Context,b:unknown){
 if(!exact(b,["packageId","packageDigest","findingId","state","rationale","confirmedReviewOnly"])||typeof b.findingId!=="string"||!sha.test(b.findingId)||!revisionDecisionStates.includes(b.state as DecisionState)||!reason(b.rationale)||b.confirmedReviewOnly!==true)return fail("Exact researcher revision decision and review-only confirmation required.","INVALID_OPERATION_REQUEST");
 const input=revisionRequest(b);
 return store(c).transaction(async t=>{const p=await project(c,t,"Owner"),pkg=await resolveCurrentSpecialistPackage(c,t,input.packageId,input.packageDigest),rows=await revisionFindings(c,t,pkg,p),f=rows.find(x=>x.id===b.findingId),state=b.state as DecisionState;
 if(!f||!f.available.includes(state))return fail("Current exact finding and permitted revision stage required; no automatic closure.");
 const stage=state==="Addressed—Needs Recheck"?"addressed":"final",addressed=stage==="final"&&state==="Verified Resolved"?await readRevision(c,t,f,pkg,"addressed"):null;
 const record={projectId:c.projectId,ownerUid:c.actor.uid,ownerEmail:c.actor.email,packageId:pkg.id,packageDigest:pkg.packageDigest,findingId:f.id,reviewDigest:f.reviewDigest,assignmentId:f.assignmentId,category:f.category,sectionId:f.sectionId,priorSectionTextSha256:f.sectionTextSha256,priorProvenanceDigest:f.provenanceDigest,responseDigest:f.responseDigest,revisionEvidence:f.revisionEvidence,state,rationale:b.rationale,addressedDigest:addressed?.decisionDigest??null,recheckReviewDigest:state==="Verified Resolved"?f.revisionEvidence?.reviewDigest??null:null,publicationReady:false,decidedAt:new Date().toISOString()};
 const decisionDigest=digest(record);t.create(revisionPath(c,f.id,pkg.packageDigest,stage),{record,decisionDigest,immutable:true});return {status:"recorded",record,decisionDigest,publicationReady:false};});
}
