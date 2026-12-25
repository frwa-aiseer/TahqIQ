import {isReviewerKey,buildSpecialistIssues,validateSpecialistIssueSelection,type ReviewerKey} from "./governedSpecialistChecks";
import {localProposalIdentity} from "./governedLocalProposalRecovery";
import type {ProjectState} from "../types";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {assertTrustedBootstrap,validateTrustedTransitionIntegrity} from "./trustedTransitions";
import {publicationRoot} from "./publicationDraftHeads";
import {resolveCurrentSpecialistPackage} from "./governedPublicationRoutes";
type Ctx={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
const fail=(message:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code);};
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>obj(x)&&Object.keys(x).sort().join("|")===[...keys].sort().join("|");
const hash=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const key=(v:unknown)=>typeof v==="string"&&v.trim().length>0&&v.length<=200;
const rationale=(x:unknown)=>typeof x==="string"&&x.trim().length>=8&&x.length<=2000;
const store=(c:Ctx)=>c.store??fail("Durable specialist proposal store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
async function project(c:Ctx,t:WorkflowTransaction){
 const raw=await t.get("projects/"+c.projectId);if(!obj(raw)||raw.id!==c.projectId||raw.ownerUid!==c.actor.uid||c.actor.role!=="Owner"||!obj(raw.members)||raw.members[c.actor.uid]!=="Owner"||!c.actor.email)return fail("Authenticated current owner required.","UNAUTHORIZED_SCOPE");
 const p=raw as unknown as ProjectState;if(p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Valid current non-demo draft project required.");try{assertTrustedBootstrap(p);}catch{return fail("Legacy privileged state cannot establish specialist evidence.");}return p;
}
// A bounded configured-local model priority proposal, not a semantic peer review.
// Only predetermined check IDs/statuses cross the provider boundary.
import type {AiGateway,AiGatewayAttempt} from "./aiGateway";
import {AiGatewayError} from "./aiGateway";
import {gatewayBinding,exactGatewayOutput,prepareAiDisposition,type AiDispositionRecord,type AiReceiptBinding} from "./governedAiDisposition";
const specialistPattern=/^specialistmodel-[a-f0-9]{48}$/;
const specialistPath=(c:Ctx,id:string)=>publicationRoot(c.projectId)+"/specialistModelProposals/"+id;
const versionOf=(p:any)=>p.version||1,revisionOf=(p:any)=>p.trustedTransitionIntegrity?.revision||0;
const specialistArtifact=(b:any)=>(isReviewerKey(b.reviewerKey)?"reviewed-specialist-"+b.reviewerKey+":":"reviewed-specialist:")+b.packageDigest+":"+b.packageId;
export function assertSpecialistModelConsent(p:Record<string,any>,a:AiGatewayAttempt,b:any){
 if(a.agentId!=="peer-review")return;
 if(!b||b.confirmedLocalProcessing!==true||p.dataSensitivity!=="Public"||a.provider!=="local-general-llm"||a.includesRawUploads||a.sensitivity!=="Public"||a.inputArtifactIds.length!==1||a.inputArtifactIds[0]!==specialistArtifact(b)||(isReviewerKey(b.reviewerKey)?a.promptVersion!=="specialist-category-v1":a.promptVersion!=="specialist-priority-v1")||versionOf(p)!==b.expectedVersion||revisionOf(p)!==b.expectedRevision)throw Error("Exact current Public review checklist and explicit local-only processing required.");
}
export function validateSpecialistPriority(v:unknown,allowed:readonly string[]){
 if(!exact(v,["priorityCheckIds"])||!Array.isArray(v.priorityCheckIds)||!v.priorityCheckIds.length||v.priorityCheckIds.length>allowed.length||new Set(v.priorityCheckIds).size!==v.priorityCheckIds.length||v.priorityCheckIds.some(x=>typeof x!=="string"||!allowed.includes(x)))return fail("Only exact supplied checklist IDs may be prioritized.","INVALID_OPERATION_REQUEST");
 return {priorityCheckIds:v.priorityCheckIds as string[]};
}
async function specialistSource(c:Ctx,t:WorkflowTransaction,packageId:string,packageDigest:string,reviewerKey?:ReviewerKey){
 const p=await project(c,t);
 if(p.dataSensitivity!=="Public")return fail("Only explicitly Public reviewed package checklist metadata may be processed.");
 const pkg=await resolveCurrentSpecialistPackage(c,t,packageId,packageDigest);
 const mapping=[["methods","Methods","MethodologicalReviewAgent","Check reported methods against the approved protocol; no methodological validity certified."],["statistics","Results","StatisticalReviewAgent","Check whether reported results and uncertainty match approved evidence; no independent inference."],["domain","Discussion","DomainReviewAgent","Check scope, contradictions and limitations with a domain expert; no novelty or causal claim."],["citations","Literature","CitationAuditAgent","Check the exact current citations and supporting evidence, not independent external originality."],["journal","Conclusion","JournalEditorReviewAgent","Check official outlet and ethics requirements separately; certification unavailable."],["language","Abstract","LanguageClarityReviewAgent","Check clarity and qualifications without changing scientific claims."]] as const;
 const checks=mapping.map(([key,kind,reviewer,action])=>{const sec=pkg.manifest.selectedSections.find(s=>s.kind===kind);if(!sec)return fail("Required exact reviewed section missing.");return {key,state:"Needs human review",reviewer,sectionId:sec.sectionId,sectionTextSha256:sec.textSha256,provenanceDigests:sec.evidenceLinks.map(l=>digest(l)),action,severity:"Recommendation"};});
 const selected=reviewerKey?checks.find(q=>q.key===reviewerKey):null,issues=selected?buildSpecialistIssues(reviewerKey!,pkg.manifest.selectedSections.find(s=>s.sectionId===selected.sectionId),pkg.manifest):undefined;return {binding:{packageId:pkg.id,packageDigest:pkg.packageDigest,reviewDigest:pkg.reviewDigest,manifestSha256:pkg.manifestSha256,manuscriptSha256:pkg.manuscriptSha256},checks:selected?[selected]:checks,projectVersion:versionOf(p),projectRevision:revisionOf(p),...(selected?{reviewerKey,issues}: {})};
}
export async function generateSpecialistModel(c:Ctx,b:unknown,makeGateway:()=>Promise<AiGateway>){
 if(!(exact(b,["packageId","packageDigest","requestKey","expectedVersion","expectedRevision","confirmedLocalProcessing"])||exact(b,["packageId","packageDigest","requestKey","expectedVersion","expectedRevision","confirmedLocalProcessing","reviewerKey"])&&isReviewerKey(b.reviewerKey))||!key(b.packageId)||!hash(b.packageDigest)||typeof b.requestKey!=="string"||! /^[a-zA-Z0-9_-]{8,100}$/.test(b.requestKey)||b.confirmedLocalProcessing!==true)return fail("Exact reviewed source and explicit local-only processing consent required.","INVALID_OPERATION_REQUEST");
 const reviewerKey=isReviewerKey(b.reviewerKey)?b.reviewerKey:undefined;
 const {id,base}=localProposalIdentity(c,reviewerKey?`specialist-${reviewerKey}`:"specialist",String(b.requestKey));
 const snapshot=await store(c).transaction(async t=>{
  const s=await specialistSource(c,t,String(b.packageId),String(b.packageDigest),reviewerKey);if(s.binding.packageDigest!==b.packageDigest||s.binding.packageId!==b.packageId||s.projectVersion!==b.expectedVersion||s.projectRevision!==b.expectedRevision)return fail("Reviewed package or project version changed; reload.");
  if(await t.get(base)!==null||await t.get(base+"/decisions/claim")!==null)return fail("Already claimed; recover exact receipt. No automatic retry.","OPERATION_IDENTITY_CONFLICT");
  t.create(base+"/decisions/claim",{id,actorUid:c.actor.uid,snapshotDigest:digest(s),claimedAt:new Date().toISOString()});return s;
 });
 let candidate:ReturnType<typeof validateSpecialistPriority>|ReturnType<typeof validateSpecialistIssueSelection>|null=null,binding:AiReceiptBinding|null=null,model:string|null=null,failure="Local specialist checklist priority proposal failed safely; no fallback.";
 const eligible=reviewerKey?snapshot.issues!.map(({key,state,severity})=>({key,state,severity})):snapshot.checks.map(({key,state})=>({key,state})),allowed=eligible.map(x=>x.key);
 try{
  const gateway=await makeGateway(),contents=JSON.stringify({kind:reviewerKey?"specialist-category-"+reviewerKey:"specialist-priority",allowed:eligible}),field=reviewerKey?"issueIds":"priorityCheckIds",systemInstruction=reviewerKey?"You are the bounded "+snapshot.checks[0].reviewer+". Select one or more exact allowed issue keys for human attention based on the recorded state/severity. Return only a JSON object with issueIds containing at least one exact key, for example {\"issueIds\":[\""+allowed[0]+"\"]}. Do not write new issues, facts, findings, confidence, numbers, citations, tools, or approval.":"Select one or more exact key strings from allowed. Return a JSON object with priorityCheckIds containing at least one valid key. Never return an empty array. The first key is your highest priority. Do not add claims, explanations, numbers, tools or manuscript changes.";
  const g=await gateway.execute({projectId:c.projectId,actor:c.actor,agentId:"peer-review",promptVersion:reviewerKey?"specialist-category-v1":"specialist-priority-v1",responseSchemaId:reviewerKey?"specialist-category-v1":"specialist-priority-v1",feature:reviewerKey?snapshot.checks[0].reviewer:"Specialist priorities",section:reviewerKey?snapshot.checks[0].sectionId:"Full reviewed package",responseSchema:{type:"object",required:[field],properties:{[field]:{type:"array",minItems:1,maxItems:allowed.length,items:{type:"string",enum:allowed}}},additionalProperties:false},temperature:0,systemInstruction,contents,inputArtifacts:[{id:specialistArtifact(b),type:"manuscriptSections"}],privacy:{sensitivity:"Public",includesRawUploads:false,permittedProviders:["local-general-llm"],preferredTier:"REVIEW"},budget:{estimatedInputTokens:Math.ceil((contents.length+systemInstruction.length)/4),maxOutputTokens:128,loopId:id,loopIteration:1,premiumReview:false},validateResponse:raw=>{try{return {valid:true as const,value:reviewerKey?validateSpecialistIssueSelection(JSON.parse(raw),snapshot.issues!):validateSpecialistPriority(JSON.parse(raw),allowed)};}catch{return {valid:false as const,errors:["Invalid exact checklist priority output."]};}}});
  binding=gatewayBinding(g)??null;if(!binding||g.provider!=="local-general-llm")return fail("Exact attributable local gateway receipt required.");candidate=g.outputArtifact.data;model=g.model;
 }catch(e){const code=e instanceof AiGatewayError?e.code:"";if(code==="PROVIDER_NOT_CONFIGURED"||e instanceof Error&&/not configured/i.test(e.message))failure="Local model Not Configured; no proposal generated.";else if(code==="SCHEMA_VALIDATION_FAILED"||code==="INVALID_PROVIDER_RESPONSE")failure="Invalid bounded model output; no proposal generated.";else if(code==="LEDGER_WRITE_FAILED"||code==="LEDGER_ATTEMPT_UNAVAILABLE")failure="Durable model audit unavailable; no proposal accepted.";}
 return store(c).transaction(async t=>{
  const p=await project(c,t),claim=await t.get(base+"/decisions/claim");if(!obj(claim)||claim.actorUid!==c.actor.uid||claim.snapshotDigest!==digest(snapshot)||await t.get(base)!==null)return fail("Exact unique priority claim invalid.");
  let current=false;try{current=digest(await specialistSource(c,t,String(b.packageId),String(b.packageDigest),reviewerKey))===digest(snapshot);}catch{/* stale source withheld */}
  if(!current){candidate=null;binding=null;failure="Reviewed package or project changed before settlement; proposal withheld.";}
  if(candidate&&binding){const output=await exactGatewayOutput(t,c.projectId,c.actor.uid,binding,"peer-review");if(digest(output)!==digest(candidate))return fail("Exact priority output mismatch.");}
  const selectedIssues=reviewerKey&&candidate&&binding?snapshot.issues!.filter(i=>(candidate as any).issueIds.includes(i.key)):[];
  const record={id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email,snapshot,...(reviewerKey?{selectedIssues}:{}),state:candidate&&binding?"Proposed":"Failed",candidate:candidate&&binding?candidate:null,binding:candidate&&binding?binding:null,model:candidate?model:null,failure:candidate?null:failure,scientificApproval:false,sourceMutation:false,createdAt:new Date().toISOString()};
  const proposalDigest=digest(record);t.create(base,{record,proposalDigest,immutable:true});return {status:record.state==="Proposed"?"proposed":"failed",id,proposalDigest,candidate:record.candidate,model:record.model,failure:record.failure,scientificApproval:false,sourceMutation:false,binding:snapshot.binding,checks:snapshot.checks,...(reviewerKey?{reviewerKey,reviewerStatus:record.state==="Proposed"?"AI Suggested—Needs Researcher Review":"Reviewer Unavailable",issues:selectedIssues}: {})};
 });
}
async function loadSpecialist(c:Ctx,t:WorkflowTransaction,id:string){
 if(!specialistPattern.test(id))return fail("Exact priority proposal ID required.","INVALID_OPERATION_REQUEST");
 const raw=await t.get(specialistPath(c,id));if(!obj(raw)||raw.immutable!==true||!obj(raw.record)||raw.proposalDigest!==digest(raw.record))return fail("Exact immutable priority proposal required.");
 const r=raw.record as any;if(r.id!==id||r.projectId!==c.projectId||r.actorUid!==c.actor.uid||r.actorEmail!==c.actor.email||r.scientificApproval!==false||r.sourceMutation!==false||!obj(r.snapshot)||!Array.isArray(r.snapshot.checks)||r.snapshot.checks.length!==(isReviewerKey(r.snapshot.reviewerKey)?1:6)||!["Proposed","Failed"].includes(r.state))return fail("Priority proposal scope invalid.");
 if(r.state==="Proposed"){if(!r.binding||!r.candidate||typeof r.model!=="string"||digest(isReviewerKey(r.snapshot.reviewerKey)?validateSpecialistIssueSelection(r.candidate,r.snapshot.issues):validateSpecialistPriority(r.candidate,r.snapshot.checks.map((q:any)=>q.key)))!==digest(await exactGatewayOutput(t,c.projectId,c.actor.uid,r.binding,"peer-review")))return fail("Exact model output binding invalid.");}else if(r.candidate!==null||r.binding!==null||r.model!==null||typeof r.failure!=="string")return fail("Failed proposal cannot contain output.");
 if(isReviewerKey(r.snapshot.reviewerKey)){if(r.state==="Proposed"?digest(r.selectedIssues)!==digest(r.snapshot.issues.filter((i:any)=>r.candidate.issueIds.includes(i.key))):!Array.isArray(r.selectedIssues)||r.selectedIssues.length)return fail("Exact category selected issues invalid.");}
 return {r,proposalDigest:String(raw.proposalDigest)};
}
async function specialistCurrent(c:Ctx,t:WorkflowTransaction,r:any){try{return digest(await specialistSource(c,t,r.snapshot.binding.packageId,r.snapshot.binding.packageDigest,r.snapshot.reviewerKey))===digest(r.snapshot);}catch{return false;}}
export async function inspectSpecialistModel(c:Ctx,b:unknown){
 if(!exact(b,["id"])||typeof b.id!=="string")return fail("Exact priority proposal ID required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{await project(c,t);const {r,proposalDigest}=await loadSpecialist(c,t,String(b.id)),current=await specialistCurrent(c,t,r),review=await t.get(specialistPath(c,r.id)+"/decisions/review");return {status:"ok",id:r.id,proposalDigest,state:r.state,current,candidate:current?r.candidate:null,model:r.model,failure:r.failure,decision:obj(review)?review.decision:null,scientificApproval:false,sourceMutation:false,binding:current?r.snapshot.binding:null,checks:current?r.snapshot.checks:[],...(isReviewerKey(r.snapshot.reviewerKey)?{reviewerKey:r.snapshot.reviewerKey,reviewerStatus:current&&r.state==="Proposed"?"AI Suggested—Needs Researcher Review":"Reviewer Unavailable",issues:current&&r.state==="Proposed"?r.selectedIssues:[]}: {})};});
}
export async function decideSpecialistModel(c:Ctx,b:unknown){
 if(!(exact(b,["id","proposalDigest","decision","confirmedPriorityOnly","rationale"])&&b.confirmedPriorityOnly===true||exact(b,["id","proposalDigest","decision","confirmedCategoryOnly","rationale"])&&b.confirmedCategoryOnly===true)||typeof b.id!=="string"||!hash(b.proposalDigest)||!["Accepted","Rejected"].includes(String(b.decision))||!rationale(b.rationale))return fail("Separate checklist-priority-only disposition required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{await project(c,t);const {r,proposalDigest}=await loadSpecialist(c,t,String(b.id)),base=specialistPath(c,r.id);if((isReviewerKey(r.snapshot.reviewerKey)?b.confirmedCategoryOnly!==true:b.confirmedPriorityOnly!==true)||proposalDigest!==b.proposalDigest||r.state!=="Proposed"||!r.binding||!await specialistCurrent(c,t,r)||await t.get(base+"/decisions/review")!==null)return fail("Exact current undecided priority proposal required.");
 const review={id:r.id,...(isReviewerKey(r.snapshot.reviewerKey)?{reviewerKey:r.snapshot.reviewerKey,issueDigest:digest(r.selectedIssues)}:{}),projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,proposalDigest,decision:b.decision as "Accepted"|"Rejected",rationale:String(b.rationale).trim(),reviewedAt:new Date().toISOString(),scientificApproval:false,sourceMutation:false};
 const disp=await prepareAiDisposition(t,{...r.binding,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,domain:isReviewerKey(r.snapshot.reviewerKey)?"specialist-category":"specialist-priority",domainId:r.id,proposalDigest,humanDecisionDigest:digest(review),decision:review.decision,decidedAt:review.reviewedAt,scientificApproval:false},"peer-review",digest(r.candidate));
 t.create(base+"/decisions/review",review);t.create(disp.path,disp.value);return {status:"disposed",id:r.id,decision:review.decision,scientificApproval:false,sourceMutation:false};
 });
}
export async function currentSpecialistModelDisposition(c:Ctx,t:WorkflowTransaction,d:AiDispositionRecord){
 try{const {r,proposalDigest}=await loadSpecialist(c,t,d.domainId),review=await t.get(specialistPath(c,r.id)+"/decisions/review");return (isReviewerKey(r.snapshot.reviewerKey)?d.domain==="specialist-category":d.domain==="specialist-priority")&&proposalDigest===d.proposalDigest&&obj(review)&&digest(review)===d.humanDecisionDigest&&review.decision===d.decision&&review.actorUid===c.actor.uid&&r.binding?.traceId===d.traceId&&await specialistCurrent(c,t,r)&&digest(await exactGatewayOutput(t,c.projectId,c.actor.uid,r.binding,"peer-review"))===digest(r.candidate);}catch{return false;}
}
