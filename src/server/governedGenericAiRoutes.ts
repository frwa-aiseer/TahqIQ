import {localProposalIdentity} from "./governedLocalProposalRecovery";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type WorkflowTransaction,type AtomicWorkflowStore,type WorkflowActorContext} from "./durableWorkflowOrchestrator";
import {gatewayBinding,exactGatewayOutput,prepareAiDisposition,parseAiDisposition,dispositionPath,type AiDispositionRecord,type AiReceiptBinding} from "./governedAiDisposition";
import {AiGatewayError,type AiGateway,type AiGatewayAttempt} from "./aiGateway";
import {METHODOLOGY_FIELD_KEYS,createBlankMethodologyFields} from "../lib/methodologyWorkspace";
import {validateTrustedTransitionIntegrity} from "./trustedTransitions";
import type {ProjectState,MethodologyWorkspace,MethodologyFields} from "../types";
type Kind="intake"|"methodology";
type Ctx={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
const obj=(v:unknown):v is Record<string,any>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Record<string,any>=>obj(v)&&Object.keys(v).sort().join("|")===[...keys].sort().join("|");
const fail=(m:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"OPERATION_IDENTITY_CONFLICT"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(m,code);};
const idPattern=/^generic-[a-f0-9]{48}$/;
const path=(c:Ctx,id:string)=>"projects/"+c.projectId+"/aiGenericProposals/"+id;
const store=(c:Ctx)=>c.store??fail("Durable proposal store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
const missing="Researcher input required";
const clean=(v:unknown)=>typeof v==="string"&&v.trim()&&v.length<=1000&&!v.includes("\0")?v.trim():missing;
const kindOf=(v:unknown):Kind=>v==="intake"||v==="methodology"?v:fail("Unsupported generic proposal kind.","INVALID_OPERATION_REQUEST");
const agent=(k:Kind)=>k==="intake"?"research-intake" as const:"methodology-design" as const;
async function project(c:Ctx,t:WorkflowTransaction){
 const p=await t.get("projects/"+c.projectId);
 if(!obj(p)||p.id!==c.projectId||p.ownerUid!==c.actor.uid||p.members?.[c.actor.uid]!=="Owner"||c.actor.role!=="Owner"||!c.actor.email)return fail("Current authenticated owner required.","UNAUTHORIZED_SCOPE");
 if(p.isDemoProject||p.dataSensitivity!=="Public"||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p as unknown as ProjectState).valid)return fail("Only a current, explicitly Public, non-demo draft project is eligible for this bounded local proposal.");
 return p;
}
function facts(p:Record<string,any>){
 const canvas=p.canvas||{};
 const question=Array.isArray(p.researchQuestions)?p.researchQuestions.find((q:any)=>q?.isApproved===true&&q.dataSensitivity==="Public"&&!q.isDemo&&!q.isSynthetic):null;
 return {title:clean(p.title),discipline:clean(p.discipline),projectType:clean(p.projectType),topic:clean(canvas.broadTopic),problem:clean(canvas.practicalProblem),population:clean(canvas.population),intervention:clean(canvas.intervention),exposure:clean(canvas.exposure),comparator:clean(canvas.comparator),outcome:clean(canvas.outcome),question:clean(question?.question)};
}
const version=(p:Record<string,any>)=>p.version||1;
const revision=(p:Record<string,any>)=>p.trustedTransitionIntegrity?.revision||0;
function checkVersion(p:Record<string,any>,b:Record<string,any>){if(b.expectedVersion!==version(p)||b.expectedRevision!==revision(p))return fail("Current saved project version has changed. Reload.","OPERATION_IDENTITY_CONFLICT");}
function allowed(p:Record<string,any>,k:Kind){
 const f=facts(p);
 if(k==="intake"){
  const prompts=["Clarify the research question.","Review whether the population is defined.","Review the outcome and feasibility.","Verify the literature gap with actual evidence.","Confirm applicable ethics requirements."];
  return {summary:f.topic,proposals:prompts,missingInformationFlags:Object.keys(f).filter(k=>f[k as keyof typeof f]===missing),evidenceIds:[]};
 }
 const fields=Object.fromEntries(METHODOLOGY_FIELD_KEYS.map(k=>[k,missing])) as unknown as MethodologyFields;
 const prior=p.methodologyWorkspace;if(obj(prior)&&["Researcher Entered","Protocol Upload"].includes(prior.sourceMode)&&prior.reviewState==="Researcher Approved"&&prior.researcherApproval?.approvedByUid===p.ownerUid&&obj(prior.fields))for(const key of METHODOLOGY_FIELD_KEYS)fields[key]=clean(prior.fields[key]);
 if(fields.populationOrDataSource===missing)fields.populationOrDataSource=f.population;
 if(fields.variablesOrOutcomes===missing)fields.variablesOrOutcomes=f.outcome;
 if(fields.interventionExposureComparator===missing){const parts=[["Intervention",f.intervention],["Exposure",f.exposure],["Comparator",f.comparator]].filter(x=>x[1]!==missing);if(parts.length)fields.interventionExposureComparator=parts.map(x=>x.join(": ")).join("; ");}
 return fields;
}
const schemas={intake:{type:"object",properties:{summary:{type:"string"},proposals:{type:"array",items:{type:"string"}},missingInformationFlags:{type:"array",items:{type:"string"}},evidenceIds:{type:"array",items:{type:"string"}}},required:["summary","proposals","missingInformationFlags","evidenceIds"],additionalProperties:false},methodology:{type:"object",properties:Object.fromEntries(METHODOLOGY_FIELD_KEYS.map(key=>[key,{type:"string"}])),required:METHODOLOGY_FIELD_KEYS,additionalProperties:false}};
const str=(x:unknown)=>typeof x==="string"&&x.trim().length>0&&x.length<=2000&&!x.includes("\0");
function adoptedShape(k:Kind,v:unknown){
 if(k==="methodology"){if(!exact(v,[...METHODOLOGY_FIELD_KEYS])||METHODOLOGY_FIELD_KEYS.some(key=>!str(v[key])))return fail("Every reviewed methodology field must contain exact bounded text or Researcher input required.","INVALID_OPERATION_REQUEST");return v;}
 if(!exact(v,["summary","proposals","missingInformationFlags","evidenceIds"])||!str(v.summary)||!Array.isArray(v.proposals)||v.proposals.length>20||!v.proposals.every(str)||!Array.isArray(v.missingInformationFlags)||v.missingInformationFlags.length>20||!v.missingInformationFlags.every(str)||!Array.isArray(v.evidenceIds)||v.evidenceIds.length)return fail("Bounded planning note only; no evidence claims.","INVALID_OPERATION_REQUEST");
 return v;
}
function candidate(k:Kind,v:unknown,a:any){
 const shape=adoptedShape(k,v);
 if(k==="methodology"){if(METHODOLOGY_FIELD_KEYS.some(key=>shape[key]!==a[key]&&shape[key]!==missing))return fail("Unsupported AI methodology fact.");}
 else if((shape.summary!==a.summary&&shape.summary!==missing)||shape.proposals.some((x:string)=>!a.proposals.includes(x))||shape.missingInformationFlags.some((x:string)=>!a.missingInformationFlags.includes(x)))return fail("Unsupported AI intake content.");
 return shape;
}
export function assertGenericConsent(p:Record<string,any>,attempt:AiGatewayAttempt,b:any){
 if(!["research-intake","methodology-design"].includes(attempt.agentId))return;
 if(!b||b.confirmedLocalProcessing!==true||p.dataSensitivity!=="Public"||attempt.provider!=="local-general-llm"||attempt.includesRawUploads||attempt.agentId!==agent(kindOf(b.kind)))return fail("Explicit saved Public local-only processing required.");
 checkVersion(p,b);
}
export async function generateGenericProposal(c:Ctx,b:unknown,makeGateway:()=>Promise<AiGateway>){
 if(!exact(b,["kind","requestKey","expectedVersion","expectedRevision","confirmedLocalProcessing"])||b.confirmedLocalProcessing!==true||typeof b.requestKey!=="string"||! /^[a-zA-Z0-9_-]{8,100}$/.test(b.requestKey))return fail("Exact saved version and explicit local processing confirmation required.","INVALID_OPERATION_REQUEST");
 const kind=kindOf(b.kind),{id,base}=localProposalIdentity(c,kind,String(b.requestKey));
 const prepared=await store(c).transaction(async t=>{
  const p=await project(c,t);checkVersion(p,b);
  const prior=await t.get(base),claim=await t.get(base+"/decisions/claim");
  if(prior||claim)return fail("Proposal key already claimed; inspect existing receipt. No automatic provider retry.","OPERATION_IDENTITY_CONFLICT");
  const a=allowed(p,kind),snapshot={projectVersion:version(p),projectRevision:revision(p),factsDigest:digest(facts(p)),workspaceDigest:digest(p.methodologyWorkspace??null),allowedDigest:digest(a)};
  t.create(base+"/decisions/claim",{id,projectId:c.projectId,actorUid:c.actor.uid,kind,snapshot,claimedAt:new Date().toISOString()});return {a,snapshot};
 });
 let output:Record<string,any>|null=null,binding:AiReceiptBinding|undefined,model:string|null=null,promptVersion:string|null=null,failed="Local proposal unavailable or invalid; no fallback content.";
 try{
  const gateway=await makeGateway(),contents=JSON.stringify({kind,allowed:prepared.a}),systemInstruction="Return only exact supplied options or Researcher input required. This is a planning proposal not evidence, approval, performed methodology or scientific claim. No other facts or external tools.";
  const g=await gateway.execute({projectId:c.projectId,actor:c.actor,agentId:agent(kind),promptVersion:"governed-generic-local-v1",responseSchemaId:kind+"-bounded-v1",responseSchema:schemas[kind],systemInstruction,contents,inputArtifacts:kind==="methodology"?[{id:id+"-saved-facts",type:"researcherFacts"}]:[{id:id+"-saved-canvas",type:"researchDescription"},{id:id+"-saved-classification",type:"statedClassification"}],privacy:{sensitivity:"Public",includesRawUploads:false,permittedProviders:["local-general-llm"],preferredTier:kind==="intake"?"FAST":"MAIN"},budget:{estimatedInputTokens:Math.ceil((contents.length+systemInstruction.length)/4),maxOutputTokens:1200,loopId:id,loopIteration:1,premiumReview:false},validateResponse:(raw)=>{try{return {valid:true as const,value:candidate(kind,JSON.parse(raw),prepared.a)};}catch{return {valid:false as const,errors:["Unsupported or malformed local planning proposal; no output accepted."]};}}});
  binding=gatewayBinding(g);if(!binding||g.provider!=="local-general-llm")return fail("Exact attributable local gateway output required.");
  output=g.outputArtifact.data;model=g.model;promptVersion=g.promptVersion;
 }catch(error){
  // Persist only allowlisted diagnostic categories, never provider response, key,
  // endpoint, raw exception, user prompt or stack trace.
  const code=error instanceof AiGatewayError?error.code:"";
  if(code==="PROVIDER_NOT_CONFIGURED"||error instanceof Error&&/\bnot configured\b/i.test(error.message))failed="Local model Not Configured. Check the approved local service configuration; no fallback content.";
  else if(code==="PRIVACY_MODE_BLOCKED")failed="Local proposal blocked by current privacy/provider policy. Review saved classification and configured local service.";
  else if(code==="PROVIDER_RATE_LIMITED")failed="Local provider rate limited. Inspect this failed receipt before creating a new proposal.";
  else if(["INVALID_PROVIDER_RESPONSE","SCHEMA_VALIDATION_FAILED","EMPTY_PROVIDER_OUTPUT","INVALID_PROVIDER_USAGE"].includes(code))failed="Local model returned incomplete or invalid bounded output. No proposal accepted.";
  else if(["LEDGER_ATTEMPT_UNAVAILABLE","LEDGER_WRITE_FAILED","DURABLE_SETTLEMENT_UNCERTAIN"].includes(code))failed="Durable AI audit outcome unavailable. No proposal accepted; inspect the saved attempt before retrying.";
  else if(["HARD_BUDGET_EXCEEDED","BUDGET_ROUTING_THRESHOLD","BUDGET_CONFIGURATION_ERROR","AGENT_LOOP_LIMIT_REACHED"].includes(code))failed="Local AI budget or run policy blocked this request. No proposal accepted.";
  else if(code==="PROVIDER_NETWORK_ERROR")failed="Local provider connection failed or timed out. No proposal accepted.";
 }
 return store(c).transaction(async t=>{
  const p=await project(c,t),claim=await t.get(base+"/decisions/claim"),prior=await t.get(base);if(!obj(claim)||claim.actorUid!==c.actor.uid||digest(claim.snapshot)!==digest(prepared.snapshot)||prior)return fail("Exact unique proposal claim invalid.");
  if(version(p)!==prepared.snapshot.projectVersion||revision(p)!==prepared.snapshot.projectRevision||digest(facts(p))!==prepared.snapshot.factsDigest||digest(p.methodologyWorkspace??null)!==prepared.snapshot.workspaceDigest){output=null;binding=undefined;failed="Saved project changed while generating; proposal withheld.";}
  if(output&&binding){const data=await exactGatewayOutput(t,c.projectId,c.actor.uid,binding,agent(kind));if(digest(data)!==digest(output))return fail("Exact model output mismatch.");}
  const record={id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,kind,snapshot:prepared.snapshot,state:output&&binding?"Proposed":"Failed",proposal:output&&binding?output:null,binding:output&&binding?binding:null,model:output?model:null,promptVersion:output?promptVersion:null,createdAt:new Date().toISOString(),failure:output?null:failed,scientificApproval:false};
  const proposalDigest=digest(record);t.create(base,{record,proposalDigest,immutable:true});return {status:record.state==="Proposed"?"proposed":"failed",id,proposalDigest,proposal:record.proposal,model:record.model,failure:record.failure,scientificApproval:false};
 });
}
async function load(c:Ctx,t:WorkflowTransaction,id:string){
 if(!idPattern.test(id))return fail("Exact proposal ID required.","INVALID_OPERATION_REQUEST");
 const raw=await t.get(path(c,id));if(!obj(raw)||raw.immutable!==true||!obj(raw.record)||raw.proposalDigest!==digest(raw.record)||raw.record.id!==id||raw.record.projectId!==c.projectId||raw.record.actorUid!==c.actor.uid||raw.record.actorEmail!==c.actor.email)return fail("Exact immutable model proposal receipt missing.");
 const r=raw.record;return {r,proposalDigest:raw.proposalDigest as string};
}
export async function inspectGenericProposal(c:Ctx,b:unknown){
 if(!exact(b,["id"])||typeof b.id!=="string")return fail("Exact proposal ID required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{const p=await project(c,t),{r,proposalDigest}=await load(c,t,b.id),decision=await t.get(path(c,b.id)+"/decisions/review"),pendingCurrent=version(p)===r.snapshot.projectVersion&&revision(p)===r.snapshot.projectRevision&&digest(facts(p))===r.snapshot.factsDigest&&digest(p.methodologyWorkspace??null)===r.snapshot.workspaceDigest;const disposition=r.binding?.traceId?parseAiDisposition(await t.get(dispositionPath(c.projectId,r.binding.traceId))):null,current=decision?!!disposition&&await currentGenericAiDisposition(c,t,disposition):pendingCurrent;return {status:"ok",id:r.id,kind:r.kind,proposalDigest,state:r.state,proposal:current&&!decision?r.proposal:null,current,decision:obj(decision)?{decision:decision.decision,adopted:decision.adopted,reviewedAt:decision.reviewedAt,scientificApproval:false}:null,model:r.model,failure:r.failure,scientificApproval:false};});
}
export async function decideGenericProposal(c:Ctx,b:unknown){
 if(!exact(b,["id","proposalDigest","decision","adopted","confirmedExact","confirmedReportedOnly","rationale","expectedVersion","expectedRevision"])||typeof b.id!=="string"||!["Adopt","Reject"].includes(b.decision)||b.confirmedExact!==true||b.confirmedReportedOnly!==true||!str(b.rationale)||b.rationale.trim().length<8)return fail("Explicit exact planning-only human disposition required.","INVALID_OPERATION_REQUEST");
 return store(c).transaction(async t=>{
  const p=await project(c,t);checkVersion(p,b);const {r,proposalDigest}=await load(c,t,b.id),kind=kindOf(r.kind),base=path(c,r.id),prior=await t.get(base+"/decisions/review");
  if(prior||r.state!=="Proposed"||!obj(r.binding)||proposalDigest!==b.proposalDigest||version(p)!==r.snapshot.projectVersion||revision(p)!==r.snapshot.projectRevision||digest(facts(p))!==r.snapshot.factsDigest||digest(p.methodologyWorkspace??null)!==r.snapshot.workspaceDigest)return fail("Exact current undecided model proposal required.","OPERATION_IDENTITY_CONFLICT");
  const adopted=b.decision==="Reject"?(b.adopted===null?null:fail("Rejected proposal cannot adopt content.")):adoptedShape(kind,b.adopted),decision=b.decision==="Reject"?"Rejected":digest(adopted)===digest(r.proposal)?"Accepted":"Edited & Accepted",reviewedAt=new Date().toISOString();
  let workspace:MethodologyWorkspace|null=null;
  if(kind==="methodology"&&adopted)workspace={sourceMode:"AI Proposal",reviewState:"Researcher Approved",fields:adopted as unknown as MethodologyFields,aiProposal:{generatedAt:r.createdAt,model:r.model,promptVersion:r.promptVersion,receiptId:r.id,proposalDigest},researcherApproval:{approvedByUid:c.actor.uid,approvedAt:reviewedAt},updatedAt:reviewedAt};
  const review={id:r.id,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,proposalDigest,decision,adopted,workspaceDigest:workspace?digest(workspace):null,rationale:b.rationale,reviewedAt,scientificApproval:false};
  const binding=r.binding as AiReceiptBinding,disp=await prepareAiDisposition(t,{...binding,projectId:c.projectId,actorUid:c.actor.uid,actorEmail:c.actor.email!,domain:kind==="intake"?"generic-intake":"generic-methodology",domainId:r.id,proposalDigest,humanDecisionDigest:digest(review),decision,decidedAt:reviewedAt,scientificApproval:false},agent(kind),digest(r.proposal));
  t.create(base+"/decisions/review",review);t.create(disp.path,disp.value);if(workspace)t.set("projects/"+c.projectId,{...p,methodologyWorkspace:workspace,version:version(p)+1,updatedAt:reviewedAt});
  return {status:"disposed",id:r.id,decision,projectVersion:version(p)+(workspace?1:0),scientificApproval:false};
 });
}
export async function currentGenericAiDisposition(c:Ctx,t:WorkflowTransaction,d:AiDispositionRecord){
 try{const p=await project(c,t),{r,proposalDigest}=await load(c,t,d.domainId),review=await t.get(path(c,r.id)+"/decisions/review");if(!obj(review)||digest(review)!==d.humanDecisionDigest||review.actorUid!==c.actor.uid||review.actorEmail!==c.actor.email||review.decision!==d.decision||review.scientificApproval!==false||proposalDigest!==d.proposalDigest||r.binding?.traceId!==d.traceId||digest(facts(p))!==r.snapshot.factsDigest)return false;
  const output=await exactGatewayOutput(t,c.projectId,c.actor.uid,r.binding,agent(kindOf(r.kind)));if(digest(output)!==digest(r.proposal))return false;
  if(r.kind==="methodology")return digest(p.methodologyWorkspace??null)===(d.decision==="Rejected"?r.snapshot.workspaceDigest:review.workspaceDigest);
  return true;
 }catch{return false;}
}
export async function requireAdoptedAiMethodology(c:Ctx,t:WorkflowTransaction,p:ProjectState){
 if(p.methodologyWorkspace?.sourceMode!=="AI Proposal")return;
 const meta=p.methodologyWorkspace.aiProposal;if(!meta?.receiptId||!meta.proposalDigest)return fail("AI methodology requires exact server-adopted planning receipt; client approval flags cannot authorize Methods.");
 const {r,proposalDigest}=await load(c,t,meta.receiptId),review=await t.get(path(c,r.id)+"/decisions/review");
 if(r.kind!=="methodology"||r.state!=="Proposed"||proposalDigest!==meta.proposalDigest||!obj(review)||review.actorUid!==c.actor.uid||review.actorEmail!==c.actor.email||!["Accepted","Edited & Accepted"].includes(review.decision)||review.workspaceDigest!==digest(p.methodologyWorkspace)||review.scientificApproval!==false||digest(facts(p))!==r.snapshot.factsDigest)return fail("Current exact human-adopted AI methodology receipt required.");
 await project(c,t);
 const disposition=parseAiDisposition(await t.get(dispositionPath(c.projectId,r.binding.traceId)));if(!disposition||!await currentGenericAiDisposition(c,t,disposition))return fail("Current attributable AI disposition required.");
 const output=await exactGatewayOutput(t,c.projectId,c.actor.uid,r.binding,agent("methodology"));if(digest(output)!==digest(r.proposal))return fail("Exact model output mismatch.");
}
