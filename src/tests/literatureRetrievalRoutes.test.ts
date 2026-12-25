import {reviewFactualCover,createFactualCoverText} from "../server/governedCoverLetter";
import {inspectJournalCompliance,inspectReviewLayoutPolicy,exportReviewLayout} from "../server/governedReviewFormats";
import {OUTLET_REQUIREMENT_FIELDS} from "../lib/outletRequirements";
import {saveEthicsScope,inspectEthicsScope,withdrawEthicsScope} from "../server/governedEthicsRoutes";
import {reviewComparisonVisuals} from "../server/governedResultVisuals";
import { validateClaimEvidenceGraph } from "../lib/claimEvidenceGraph";
import { jsPDF } from "jspdf";
import { createHash } from "node:crypto";
import { hashPrivilegedState,validateTrustedTransitionIntegrity,applyTrustedTransition } from "../server/trustedTransitions";
import type { ProjectState } from "../types";
import { describe, expect, it, vi } from "vitest";
import { previewEvidenceExtraction, executeEvidenceExtraction, previewLiteratureSynthesis, executeLiteratureSynthesis, reviewLiteratureSynthesis, previewImportedScreening, executeImportedScreening, approveAndRetrievePersistedLiterature, approvePersistedLiteraturePlan, executePersistedLiteratureRetrieval, revokePersistedLiteraturePlan, inspectPersistedLiteratureWorkflow, recordLiteratureDisposition, importReviewedLiterature, uploadGovernedLiteratureDocument, inspectGovernedLiteratureDocument, queryGovernedLiteratureEvidence, queryGovernedSemanticEvidence, reviewGovernedLiteraturePassage, checkGovernedSourceRegistry, approveGovernedSourceRegistry, approveGovernedPassageEvidence, proposeGovernedClaim, inspectGovernedClaim, decideGovernedClaim, createGovernedDraft, inspectGovernedDraft, reviewGovernedDraft, exportGovernedDraft, critiqueGovernedDraft, proposePublicLiteraturePlan } from "../server/literatureRetrievalRoutes";
import { digestWorkflowPayload as digest, deriveWorkflowOperationId, type AtomicWorkflowStore, type WorkflowTransaction } from "../server/durableWorkflowOrchestrator";
import { validateManualPublicSearchRequest } from "../server/apiSchemas";
import { runSearchStrategyAgent } from "../lib/searchStrategyAgent";

class Store implements AtomicWorkflowStore {
  docs = new Map<string, Record<string, unknown>>();
  tail: Promise<unknown> = Promise.resolve();
  transaction<T>(work: (tx: WorkflowTransaction) => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      const next = structuredClone(this.docs);
      const tx: WorkflowTransaction = { get: async p => next.has(p) ? structuredClone(next.get(p)!) : null, create: (p,v) => { if (next.has(p)) throw Error("exists"); next.set(p, structuredClone(v)); }, set: (p,v) => { next.set(p, structuredClone(v)); } };
      const result = await work(tx); this.docs = next; return result;
    });
    this.tail = result.catch(() => undefined); return result;
  }
}
async function fixture(qualitative=false) {
  const store = new Store();
  const projectId = "p1";
  const actor = { uid: "owner", email: "owner@example.org", role: "Owner" as const, emailVerified:true };
  const ctx = { projectId, actor, store };
  const project = { id: projectId, ownerUid: actor.uid, members: { owner: "Owner", collaborator: "Co-author" }, dataSensitivity:"Public", discipline:"Agronomy", projectType:qualitative?"Original qualitative research":"Original quantitative research", researchQuestions:[{id:"q1",question:"What is the crop response to irrigation?",isApproved:true,approvalDate:"2026-01-01",dataSensitivity:"Public",...(qualitative?{approvedByUid:actor.uid}:{})}] };
  store.docs.set("projects/p1", project);
  const proposal = await runSearchStrategyAgent(projectId, {projectId,researchQuestion:project.researchQuestions[0].question,field:project.discipline,studyType:project.projectType,existingKeywords:[],providers:["Crossref","OpenAlex"],filters:{maxResultsPerProvider:5}}, {
    attribution:{provider:"synthetic",model:"fixture",promptVersion:"test"},propose:async()=>({concepts:[{concept:"irrigation",synonyms:["watering"]}],controlledVocabularySuggestions:[],inclusionConcepts:[],exclusionConcepts:[],ambiguities:[]})
  }, () => "2026-01-02T00:00:00.000Z");
  const op = deriveWorkflowOperationId({projectId,actorUid:actor.uid,agentId:"search-planning",idempotencyKey:"test-plan-1"});
  const runPath = `workflowOrchestrationProjects/${digest(projectId)}/runs/${digest(op)}`;
  store.docs.set(runPath,{projectId,operationId:op,agentId:"search-planning",state:"Completed",approvalState:"Pending Researcher Review",prerequisiteArtifactId:"q1",outputArtifactId:proposal.proposalId,outputPayload:proposal,completionDigest:digest({outputArtifactId:proposal.proposalId,outputPayload:proposal})});
  const approvalBody = {proposalOperationId:op,proposalId:proposal.proposalId,confirmedReviewed:true,confirmedPublicExternalSearch:true,rationale:"Reviewed exact public queries and provider filters."};
  const request = { proposalOperationId:op };
  const approve = () => approvePersistedLiteraturePlan(ctx, approvalBody, () => "2026-01-03T00:00:00.000Z");
  return {store,ctx,project,proposal,op,runPath,request,approvalBody,approve};
}
describe("Persisted literature retrieval approval and execution", () => {
  it("real deterministic screening checkpoint binds immutable imported cohort and exact explicitly confirmed owner criteria without source or decision mutation",async()=>{
    const f=await importFixture(false,true);await f.review();await importReviewedLiterature(f.ctx,f.body);
    const path="projects/"+f.ctx.projectId,p=f.store.docs.get(path)!;
    const criteria=[{criterionId:"criterion-1",projectId:f.ctx.projectId,kind:"Include",description:"Synthetic title topic criterion",keywords:["Synthetic"],keywordMatch:"Any",approval:{status:"Approved",approvedByUid:f.ctx.actor.uid,approvedByEmail:f.ctx.actor.email,approvedAt:"2026-01-01T00:00:00Z"}}];
    await expect(previewImportedScreening(f.ctx,{proposalOperationId:f.op})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    f.store.docs.set(path,{...p,screeningCriteria:criteria});
    const prev=await previewImportedScreening(f.ctx,{proposalOperationId:f.op});expect(prev.run).toBeNull();
    const b={proposalOperationId:f.op,expectedInputDigest:prev.inputDigest,confirmedExactCriteriaAndTitles:true,rationale:"Exact synthetic criterion and title reviewed."};
    await expect(executeImportedScreening(f.ctx,{...b,confirmedExactCriteriaAndTitles:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
    await expect(executeImportedScreening(f.ctx,{...b,expectedInputDigest:"0".repeat(64)})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
    const before=structuredClone(f.store.docs.get(path)),r=await executeImportedScreening(f.ctx,b);expect(r.run.output).toMatchObject({scientificApproval:false,sourceMutation:false,screeningDecisionMade:false,providerCalls:0,proposals:[{sourceId:f.id,decision:expect.stringMatching(/^Suggested |^Uncertain$/),criterionIds:["criterion-1"]}]});
    expect(f.store.docs.get(path)).toEqual(before);expect((await executeImportedScreening(f.ctx,b)).replayed).toBe(true);
    expect((await previewImportedScreening(f.ctx,{proposalOperationId:f.op})).run).toEqual(r.run);
    await expect(executeImportedScreening(f.ctx,{...b,rationale:"Changed exact affirmation rationale."})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
    f.store.docs.set(path,{...before,screeningCriteria:[{...criteria[0],keywords:["changed"]}]});
    await expect(executeImportedScreening(f.ctx,b)).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
    expect((await previewImportedScreening(f.ctx,{proposalOperationId:f.op})).run).toBeNull();
  });

  it("advances exact owner approval and retrieval once, holds for disposition, replay and conflicting intent denied",async()=>{
    const f=await fixture(),provider=vi.fn(async()=>({results:[]})),options={allowedTools:{Crossref:provider,OpenAlex:provider}},b={...f.approvalBody,confirmedRunNow:true};
    await expect(approveAndRetrievePersistedLiterature(f.ctx,{...b,confirmedRunNow:false},options)).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
    const first=await approveAndRetrievePersistedLiterature(f.ctx,b,options);expect(first).toMatchObject({status:"checkpoint",checkpoint:"Needs source disposition",scientificApproval:false,sourceImportAuthorized:false,workflow:{approvalState:"Approved",disposition:null,importReceipt:null,retrieval:{state:"Completed"}}});
    expect(first.workflow.retrieval?.result?.createdSourceIds).toEqual([]);
    expect(await approveAndRetrievePersistedLiterature(f.ctx,b,options)).toEqual(first);expect(provider).toHaveBeenCalledTimes(2);
    await expect(approveAndRetrievePersistedLiterature(f.ctx,{...b,rationale:"Different approval reason."},options)).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
    await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Synthetic withdrawal."});
    await expect(approveAndRetrievePersistedLiterature(f.ctx,b,options)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});expect(provider).toHaveBeenCalledTimes(2);
  });
  it("competing exact request observes claimed checkpoint and never repeats providers",async()=>{
    const f=await fixture(),b={...f.approvalBody,confirmedRunNow:true};
    let start!:()=>void,release!:()=>void;const started=new Promise<void>(r=>start=r),hold=new Promise<void>(r=>release=r);
    const provider=vi.fn(async()=>{start();await hold;return {results:[]};}),options={allowedTools:{Crossref:provider,OpenAlex:provider}};
    const pending=approveAndRetrievePersistedLiterature(f.ctx,b,options);await started;
    const parallel=await approveAndRetrievePersistedLiterature(f.ctx,b,options);expect(parallel.checkpoint).toBe("Outcome unknown — inspect only");expect(parallel.workflow.retrieval?.result).toBeNull();
    release();await pending;expect(provider).toHaveBeenCalledTimes(2);
  });
  it("manual approval cannot be silently upgraded to combined dispatch, failed checkpoint stays terminal",async()=>{
    const f=await fixture(),provider=vi.fn(async()=>({results:[],error:{kind:"provider_error" as const,message:"Synthetic unavailable",statusCode:503}})),options={allowedTools:{Crossref:provider,OpenAlex:provider}};
    await f.approve();await expect(approveAndRetrievePersistedLiterature(f.ctx,{...f.approvalBody,confirmedRunNow:true},options)).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});expect(provider).not.toHaveBeenCalled();
    const g=await fixture(),b={...g.approvalBody,confirmedRunNow:true},r=await approveAndRetrievePersistedLiterature(g.ctx,b,options);expect(r.checkpoint).toBe("Terminal failure or cancellation");expect(r.workflow.retrieval?.result?.status).toBe("Failed");expect(await approveAndRetrievePersistedLiterature(g.ctx,b,options)).toEqual(r);expect(provider).toHaveBeenCalledTimes(2);
  });

  it("uses exactly the reviewed server plan, preserves partial provider outcome and does not import or repeat", async () => {
    const f = await fixture();
    const a = await f.approve();
    const crossref = vi.fn(async()=>({results:[{ success:true,providerId:"crossref" as const,providerName:"Crossref",providerRecordId:"synthetic-record",doi:"10.1234/example",title:"Synthetic provider response",authors:["Example, A."],rawUrl:"https://example.org",retrievedAt:"2026-01-02T00:00:00Z",identifiers:{doi:"10.1234/example"}}]}));
    const openAlex = vi.fn(async()=>({results:[],error:{kind:"provider_error" as const,message:"Synthetic unavailable",statusCode:503}}));
    const options = { allowedTools:{Crossref:crossref,OpenAlex:openAlex} };
    const result = await executePersistedLiteratureRetrieval(f.ctx,f.request,options);
    expect(crossref).toHaveBeenCalledWith(a.plan.providerSyntax.Crossref,a.plan.filters);
    expect(openAlex).toHaveBeenCalledWith(a.plan.providerSyntax.OpenAlex,a.plan.filters);
    expect(result.status).toBe("Partial");
    expect(result.result.providerFailures).toMatchObject([{provider:"OpenAlex",status:"Error"}]);
    expect(result.result.createdSourceIds).toEqual([]);
    expect(result.result.records).toHaveLength(1);
    expect(result.orchestration.approvalState).toBe("Pending Researcher Review");
    const again = await executePersistedLiteratureRetrieval(f.ctx,f.request,options);
    expect(again.orchestration.replayed).toBe(true);
    expect(again.result).toEqual(result.result);
    expect(crossref).toHaveBeenCalledTimes(1);
    expect(openAlex).toHaveBeenCalledTimes(1);
  });
  it("rejects forged fields, wrong identity, missing approval, non-Public and unavailable store before provider calls", async()=>{
    const f = await fixture();
    const provider = vi.fn(async()=>({results:[]}));
    const options = {allowedTools:{Crossref:provider}};
    await expect(executePersistedLiteratureRetrieval(f.ctx,{...f.request,plan:{}},options)).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
    await expect(executePersistedLiteratureRetrieval(f.ctx,f.request,options)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    await expect(f.approve()).resolves.toMatchObject({status:"approved"});
    await expect(executePersistedLiteratureRetrieval({...f.ctx,actor:{uid:"collaborator",email:"x@example.org",role:"Co-author"}},f.request,options)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
    await expect(executePersistedLiteratureRetrieval({...f.ctx,projectId:"elsewhere"},f.request,options)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
    await expect(executePersistedLiteratureRetrieval({...f.ctx,store:undefined},f.request,options)).rejects.toMatchObject({code:"DURABLE_ORCHESTRATION_NOT_CONFIGURED"});
    f.store.docs.set("projects/p1",{...f.project,dataSensitivity:"Confidential"});
    await expect(executePersistedLiteratureRetrieval(f.ctx,f.request,options)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    expect(provider).not.toHaveBeenCalled();
  });
  it("rejects revoked, mutated proposal, and mutated question",async()=>{
    const f = await fixture(); await f.approve();
    const provider = vi.fn(async()=>({results:[]}));
    const options = {allowedTools:{Crossref:provider}};
    f.store.docs.set("projects/p1",{...f.project,researchQuestions:[{...f.project.researchQuestions[0],question:"Changed public question"}]});
    await expect(executePersistedLiteratureRetrieval(f.ctx,f.request,options)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    f.store.docs.set("projects/p1",f.project);
    const run = f.store.docs.get(f.runPath)!;
    f.store.docs.set(f.runPath,{...run,outputPayload:{...f.proposal,context:"tampered"}});
    await expect(executePersistedLiteratureRetrieval(f.ctx,f.request,options)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    f.store.docs.set(f.runPath,run);
    await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Withdraw external search"});
    await expect(executePersistedLiteratureRetrieval(f.ctx,f.request,options)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    expect(provider).not.toHaveBeenCalled();
  });
  it("preserves a fully failed outcome and prohibits automatic retries",async()=>{
    const f = await fixture(); await f.approve();
    const provider = vi.fn(async()=>({results:[],error:{kind:"provider_error" as const,message:"Synthetic unavailable",statusCode:503}}));
    const options = {allowedTools:{Crossref:provider,OpenAlex:provider}};
    const first=await executePersistedLiteratureRetrieval(f.ctx,f.request,options);
    expect(first.status).toBe("Failed");
    expect(first.result.records).toEqual([]);
    expect(first.result.createdSourceIds).toEqual([]);
    const second=await executePersistedLiteratureRetrieval(f.ctx,f.request,options);
    expect(second.orchestration.replayed).toBe(true);
    expect(provider).toHaveBeenCalledTimes(2);
  });
  it("rejects duplicate human approval and concurrent executions without duplicate provider work",async()=>{
    const f = await fixture(); await f.approve();
    await expect(f.approve()).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
    const provider = vi.fn(async()=>({results:[]}));
    const options = {allowedTools:{Crossref:provider,OpenAlex:provider}};
    const outcomes=await Promise.allSettled([executePersistedLiteratureRetrieval(f.ctx,f.request,options),executePersistedLiteratureRetrieval(f.ctx,f.request,options)]);
    expect(outcomes.some(x=>x.status==="fulfilled")).toBe(true);
    expect(provider).toHaveBeenCalledTimes(2);
  });
});

it("requires separate explicit confirmation and Public classification for the legacy manual discovery route", () => {
  const body = {projectId:"p1", context:"Public crop study", concepts:[{concept:"irrigation",synonyms:[]}], providers:["Crossref"],filters:{maxResultsPerProvider:5},confirmedPublicExternalSearch:true};
  expect(validateManualPublicSearchRequest(body,"p1","Public").valid).toBe(true);
  expect(validateManualPublicSearchRequest(body,"p1","Confidential").valid).toBe(false);
  expect(validateManualPublicSearchRequest(body,"p1",undefined).valid).toBe(false);
  expect(validateManualPublicSearchRequest({...body,confirmedPublicExternalSearch:false},"p1","Public").valid).toBe(false);
  expect(validateManualPublicSearchRequest({...body,approval:{fake:true}},"p1","Public").valid).toBe(false);
});

describe("R03b inspection and immutable researcher disposition",()=>{
  const providerRecord = { success:true, providerId:"crossref" as const, providerName:"Crossref", providerRecordId:"synthetic-record", doi:"10.1234/example", title:"Synthetic provider response", authors:["Example, A."], year:2024, journalOrVenue:"Synthetic journal", rawUrl:"https://example.org", retrievedAt:"2026-01-02T00:00:00Z", identifiers:{doi:"10.1234/example"} };
  it("recovers exact approval/result without providers, records selected metadata once and rejects forged selections",async()=>{
    const f=await fixture(); await f.approve();
    const provider=vi.fn(async()=>({results:[providerRecord]}));
    await executePersistedLiteratureRetrieval(f.ctx,f.request,{allowedTools:{Crossref:provider,OpenAlex:async()=>({results:[]})}});
    const inspected=await inspectPersistedLiteratureWorkflow(f.ctx,f.op);
    expect(inspected.approvalState).toBe("Approved");
    expect(inspected.retrieval?.result?.records).toHaveLength(1);
    expect(inspected.disposition).toBeNull();
    const id=inspected.retrieval!.result!.records[0].sourceId;
    await expect(recordLiteratureDisposition(f.ctx,{...f.request,selectedSourceIds:["forged"],rationale:"Reviewed records"})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    const input={...f.request,selectedSourceIds:[id],rationale:"Relevant metadata checked"};
    const first=await recordLiteratureDisposition(f.ctx,input);
    expect(first.selectedRecords).toHaveLength(1);
    expect(first.disposition).toMatchObject({selectedSourceIds:[id],actorUid:"owner"});
    expect(await recordLiteratureDisposition(f.ctx,input)).toEqual(first);
    await expect(recordLiteratureDisposition(f.ctx,{...input,selectedSourceIds:[]})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
    const recovered=await inspectPersistedLiteratureWorkflow(f.ctx,f.op);
    expect(recovered.disposition).toEqual(first.disposition);
    expect(provider).toHaveBeenCalledTimes(1);
  });
  it("blocks inspection and disposition for a coauthor or revoked approval",async()=>{
    const f=await fixture(); await f.approve();
    const outsider={...f.ctx,actor:{uid:"collaborator",email:"x@example.org",role:"Co-author" as const}};
    await expect(inspectPersistedLiteratureWorkflow(outsider,f.op)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
    await executePersistedLiteratureRetrieval(f.ctx,f.request,{allowedTools:{Crossref:async()=>({results:[providerRecord]}),OpenAlex:async()=>({results:[]})}});
    await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Withdraw prior consent"});
    expect((await inspectPersistedLiteratureWorkflow(f.ctx,f.op)).approvalState).toBe("Revoked");
    await expect(recordLiteratureDisposition(f.ctx,{...f.request,selectedSourceIds:[],rationale:"Reviewed records"})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  });
  it("blocks public proposal model processing on missing consent, nonowner, private question or stale classification before the gateway",async()=>{
    const f=await fixture();
    const gateway=vi.fn(async()=>{throw Error("Provider must not run")});
    const input={researchQuestionId:"q1",providers:["Crossref"],filters:{maxResultsPerProvider:5},idempotencyKey:"r03b-proposal-1",confirmedPublicModelProcessing:true,expectedQuestionText:f.project.researchQuestions[0].question,expectedApprovalDate:f.project.researchQuestions[0].approvalDate};
    await expect(proposePublicLiteraturePlan(f.ctx,{...input,confirmedPublicModelProcessing:false},gateway)).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
    await expect(proposePublicLiteraturePlan(f.ctx,{...input,expectedQuestionText:"Stale browser question"},gateway)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    await expect(proposePublicLiteraturePlan({...f.ctx,actor:{uid:"collaborator",email:"x@example.org",role:"Co-author"}},input,gateway)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
    f.store.docs.set("projects/p1",{...f.project,researchQuestions:[{...f.project.researchQuestions[0],dataSensitivity:"Confidential"}]});
    await expect(proposePublicLiteraturePlan(f.ctx,input,gateway)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    f.store.docs.set("projects/p1",f.project);
    let calls=0;
    const original=f.store.transaction.bind(f.store);
    f.store.transaction=async work=>{ calls++; if(calls===2)f.store.docs.set("projects/p1",{...f.project,dataSensitivity:"Confidential"}); return original(work); };
    await expect(proposePublicLiteraturePlan(f.ctx,input,gateway)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    expect(gateway).not.toHaveBeenCalled();
  });
});

it("records disposition of a sealed project without altering its trusted digest or source IDs",async()=>{
  const f=await fixture();
  const sealed = {...f.project, sources:[{id:"existing-source",verificationState:"Unverified"}], ethicsInfo:{approvalRequired:false,consentObtained:false}, submissionState:"Draft"};
  const integrity={digest:hashPrivilegedState(sealed as unknown as ProjectState),revision:1,trustedServerCreated:true,lastTransitionId:"historical-fixture",updatedAt:"2026-01-01"};
  f.store.docs.set("projects/p1",{...sealed,trustedTransitionIntegrity:integrity});
  await f.approve();
  await executePersistedLiteratureRetrieval(f.ctx,f.request,{allowedTools:{Crossref:async()=>({results:[]}),OpenAlex:async()=>({results:[]})}});
  expect(await recordLiteratureDisposition(f.ctx,{...f.request,selectedSourceIds:[],rationale:"No eligible metadata"})).toMatchObject({importAllowed:false,status:"reviewed"});
  const persisted=f.store.docs.get("projects/p1")!;
  expect(persisted.sources).toEqual(sealed.sources);
  expect(persisted.trustedTransitionIntegrity).toEqual(integrity);
  expect(hashPrivilegedState(persisted as unknown as ProjectState)).toBe(integrity.digest);
});

async function importFixture(sealed=false,extended=false,qualitative=false){
  const f=await fixture(qualitative);
  const state={...f.project,version:1,sources:[],ethicsInfo:{approvalRequired:false,consentObtained:false},claims:[],authors:[],datasets:[],analysisOutputs:[],sections:[{id:"intro",title:"Introduction",order:1,version:1,state:"Draft",status:"Drafting",content:"",citationIds:[],currentWordCount:0,lastEditedBy:"owner",lastEditedTimestamp:"2026-01-01"},{id:"discussion",title:"Discussion",order:5,version:1,state:"Draft",status:"Drafting",content:"",citationIds:[],currentWordCount:0,lastEditedBy:"owner",lastEditedTimestamp:"2026-01-01"},{id:"results",title:"Results",order:4,version:1,state:"Draft",status:"Drafting",content:"",citationIds:[],currentWordCount:0,lastEditedBy:"owner",lastEditedTimestamp:"2026-01-01"}],submissionState:"Draft"};
  if(extended){
   state.sections.find(x=>x.id==="intro")!.order=2;
   for(const [id,title,order] of [["methods","Methods",3],["abstract","Abstract",1],["conclusion","Conclusion",6]] as const)state.sections.push({id,title,order,version:1,state:"Draft",status:"Drafting",content:"",citationIds:[],currentWordCount:0,lastEditedBy:"owner",lastEditedTimestamp:"2026-01-01"});
  }
  const project={...state,...(sealed?{trustedTransitionIntegrity:{revision:1,digest:hashPrivilegedState(state as unknown as ProjectState),trustedServerCreated:true,lastTransitionId:"prior-transition"}}:{})};
  f.store.docs.set("projects/p1",project);
  if(sealed) f.store.docs.set("projects/p1/stateTransitions/prior-transition",{id:"prior-transition",projectId:"p1",trustedServerCreated:true,immutable:true,afterHash:project.trustedTransitionIntegrity!.digest});
  await f.approve();
  await executePersistedLiteratureRetrieval(f.ctx,f.request,{allowedTools:{Crossref:async()=>({results:[{success:true,providerId:"crossref",providerName:"Crossref",providerRecordId:"synthetic-record",doi:"10.1234/example",title:"Synthetic provider response",authors:["Example, A."],year:2024,journalOrVenue:"Synthetic journal",retrievedAt:"2026-01-02T00:00:00Z",identifiers:{doi:"10.1234/example"}}]}),OpenAlex:async()=>({results:[]})}});
  const inspected=await inspectPersistedLiteratureWorkflow(f.ctx,f.op), id=inspected.retrieval!.result!.records[0].sourceId;
  const body={...f.request,expectedVersion:1,expectedRevision:sealed?1:0,confirmedImport:true};
  const review=()=>recordLiteratureDisposition(f.ctx,{...f.request,selectedSourceIds:[id],rationale:"Researcher selected metadata"});
  return {...f,project,body,id,review};
}
it.each([false,true])("atomically imports exact reviewed metadata, seal and receipt; sealed=%s",async sealed=>{
  const f=await importFixture(sealed);await f.review();
  const first=await importReviewedLiterature(f.ctx,f.body);
  expect(first.receipt.addedSourceIds).toEqual([f.id]);
  expect(first.replayed).toBe(false);
  const persisted=f.store.docs.get("projects/p1") as unknown as ProjectState;
  expect(persisted.sources).toMatchObject([{id:f.id,verificationState:"Unverified",state:"Imported"}]);
  expect(persisted.sources[0].provenance?.trustedServerRetrieved).toBeUndefined();
  expect(persisted.version).toBe(2);
  expect(persisted.trustedTransitionIntegrity?.digest).toBe(hashPrivilegedState(persisted));
  expect(f.store.docs.get(`projects/p1/stateTransitions/${first.receipt.transitionId}`)).toMatchObject({trustedServerCreated:true,immutable:true,beforeHash:first.receipt.beforeHash,afterHash:first.receipt.afterHash});
  expect(await importReviewedLiterature(f.ctx,f.body)).toMatchObject({replayed:true,receipt:first.receipt});
  expect(f.store.docs.get("projects/p1")).toEqual(persisted);
});
it("fails closed for forged, stale, missing review, changed role, revoked approval and forged legacy privileged state",async()=>{
  const f=await importFixture();
  await expect(importReviewedLiterature(f.ctx,f.body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  await f.review();
  await expect(importReviewedLiterature(f.ctx,{...f.body,selectedSourceIds:["forged"]})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(importReviewedLiterature(f.ctx,{...f.body,expectedVersion:2})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
  await expect(importReviewedLiterature({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},f.body)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  f.store.docs.set("projects/p1",{...f.project,sources:[{id:"forged",verificationState:"Verified"}]});
  await expect(importReviewedLiterature(f.ctx,f.body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  f.store.docs.set("projects/p1",f.project);
  await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Withdraw consent"});
  await expect(importReviewedLiterature(f.ctx,f.body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  expect(f.store.docs.get("projects/p1")).toEqual(f.project);
});
it("preserves exact existing stable match without merging or collapsing different DOI titles",async()=>{
  const f=await importFixture();await f.review();
  const existing=[{id:"existing",doi:"10.1234/example",title:"Different existing title",verificationState:"Unverified"},{id:"distinct",doi:"10.1234/other",title:"Synthetic provider response",verificationState:"Unverified"}];
  f.store.docs.set("projects/p1",{...f.project,sources:existing});
  const imported=await importReviewedLiterature(f.ctx,f.body);
  expect(imported.receipt.addedSourceIds).toEqual([]);
  expect(imported.receipt.matched).toEqual([{returnedSourceId:f.id,existingSourceId:"existing"}]);
  expect(f.store.docs.get("projects/p1")?.sources).toEqual(existing);
});

it("rejects stale seal and missing transition without changing project",async()=>{
  const f=await importFixture(true);await f.review();
  f.store.docs.delete("projects/p1/stateTransitions/prior-transition");
  await expect(importReviewedLiterature(f.ctx,f.body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  expect(f.store.docs.get("projects/p1")).toEqual(f.project);
  f.store.docs.set("projects/p1/stateTransitions/prior-transition",{id:"prior-transition",projectId:"p1",trustedServerCreated:true,immutable:true,afterHash:f.project.trustedTransitionIntegrity!.digest});
  f.store.docs.set("projects/p1",{...f.project,sources:[{id:"changed",verificationState:"Unverified"}]});
  await expect(importReviewedLiterature(f.ctx,f.body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});

it("does not merge the same title when stable DOI differs",async()=>{
  const f=await importFixture();await f.review();
  const existing={id:"distinct",doi:"10.1234/other",title:"Synthetic provider response",authors:["Example, A."],year:2024,verificationState:"Unverified"};
  f.store.docs.set("projects/p1",{...f.project,sources:[existing]});
  expect((await importReviewedLiterature(f.ctx,f.body)).receipt.addedSourceIds).toEqual([f.id]);
  expect((f.store.docs.get("projects/p1")?.sources as any[])[0]).toEqual(existing);
});

async function corpusFixture(extended=false,qualitative=false){
  const f=await importFixture(false,extended,qualitative);await f.review();await importReviewedLiterature(f.ctx,f.body);
  const content="Irrigation improves crop yield in the experimental field.\n\nThe control group used no fertilizer.";
  const bytes=Buffer.from(content,"utf8");
  const payload={...f.request,sourceId:f.id,documentVersion:"v1",filename:"author-copy.txt",fileBase64:bytes.toString("base64"),expectedHash:createHash("sha256").update(bytes).digest("hex"),rightsBasis:"Author retained manuscript rights",confirmedRights:true,confirmedSourceMatch:true};
  return {...f,content,payload};
}
it("indexes exact lawful text, immutable replay, term relevance, passage locators and explicit review without verification",async()=>{
  const f=await corpusFixture();const first=await uploadGovernedLiteratureDocument(f.ctx,f.payload);
  expect(first.status).toBe("indexed");expect(first.document).toMatchObject({documentHash:f.payload.expectedHash,sourceId:f.id,chunkCount:2});
  expect(await uploadGovernedLiteratureDocument(f.ctx,f.payload)).toMatchObject({replayed:true,document:first.document});
  expect(await inspectGovernedLiteratureDocument(f.ctx,{...f.request,sourceId:f.id,documentVersion:"v1"})).toEqual({status:"indexed",document:first.document});
  const query={...f.request,documentIds:[first.document.documentId],query:"irrigation crop yield",limit:10};
  const search=await queryGovernedLiteratureEvidence(f.ctx,query);
  expect(search).toMatchObject({status:"Completed",method:"Deterministic lexical term overlap",externalCalls:0,chunkCount:2});
  expect(search.results).toHaveLength(1);
  const hit=search.results[0];expect(hit).toMatchObject({sourceId:f.id,documentHash:f.payload.expectedHash,documentVersion:"v1",sourceLocation:"paragraph:1",characterStart:0,score:1,verification:"Needs Review"});
  expect(hit.text).toBe(f.content.split("\n\n")[0]);expect(hit.characterEnd).toBe(hit.text.length);expect(hit.page).toBeUndefined();
  expect(await queryGovernedLiteratureEvidence(f.ctx,{...query,query:"quantum superconductivity"})).toMatchObject({status:"No Results",results:[]});
  const review={...f.request,documentId:first.document.documentId,chunkId:hit.chunkId,decision:"Relevant",rationale:"Matches the experiment question"};
  const disposition=await reviewGovernedLiteraturePassage(f.ctx,review);
  expect(disposition.record).toMatchObject({exactPassage:hit.text,verification:"Needs Review",actorUid:"owner",sourceLocation:"paragraph:1"});
  expect(await reviewGovernedLiteraturePassage(f.ctx,review)).toMatchObject({replayed:true,record:disposition.record});
  // Legacy R03d review had no chunk hash; immutable exact replay remains compatible.
  const reviewPath=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/literaturePassageReviews/${digest({documentId:review.documentId,chunkId:review.chunkId})}`;
  const legacy={...f.store.docs.get(reviewPath)!};delete legacy.chunkHash;f.store.docs.set(reviewPath,legacy);
  expect(await reviewGovernedLiteraturePassage(f.ctx,review)).toMatchObject({replayed:true,record:legacy});
  expect(f.store.docs.get(reviewPath)).toEqual(legacy);
  await expect(reviewGovernedLiteraturePassage(f.ctx,{...review,decision:"Not relevant"})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
  expect(f.store.docs.get("projects/p1")?.evidenceRecords).toBeUndefined();
});
it("rejects arbitrary source, unlicensed bytes, wrong SHA, forged selection, private and cross-project access",async()=>{
  const f=await corpusFixture();
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...f.payload,confirmedRights:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...f.payload,confirmedSourceMatch:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...f.payload,expectedHash:"0".repeat(64)})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...f.payload,filename:"paper.pdf"})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...f.payload,sourceId:"forged"})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  await expect(uploadGovernedLiteratureDocument({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},f.payload)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  await expect(uploadGovernedLiteratureDocument({...f.ctx,projectId:"other"},f.payload)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  const indexed=await uploadGovernedLiteratureDocument(f.ctx,f.payload);
  const query={...f.request,documentIds:[indexed.document.documentId],query:"crop irrigation",limit:10};
  await expect(queryGovernedLiteratureEvidence({...f.ctx,projectId:"other"},query)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  await expect(queryGovernedLiteratureEvidence({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},query)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  const project=f.store.docs.get("projects/p1")!;f.store.docs.set("projects/p1",{...project,dataSensitivity:"Confidential"});
  await expect(queryGovernedLiteratureEvidence(f.ctx,query)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});
it("fails closed on forged receipt, source mutation, changed document bytes, and revoked consent",async()=>{
  const f=await corpusFixture();const indexed=await uploadGovernedLiteratureDocument(f.ctx,f.payload);
  const query={...f.request,documentIds:[indexed.document.documentId],query:"irrigation crop",limit:5};
  const receiptPath=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/literatureImports/${digest(f.op)}`;
  const receipt=f.store.docs.get(receiptPath)!;f.store.docs.delete(receiptPath);
  await expect(queryGovernedLiteratureEvidence(f.ctx,query)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  f.store.docs.set(receiptPath,{...receipt,resultDigest:"forged"});
  await expect(queryGovernedLiteratureEvidence(f.ctx,query)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  f.store.docs.set(receiptPath,receipt);
  const project=f.store.docs.get("projects/p1")!;
  f.store.docs.set("projects/p1",{...project,sources:(project.sources as any[]).map(s=>({...s,doi:"10.1234/wrong"}))});
  await expect(queryGovernedLiteratureEvidence(f.ctx,query)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  f.store.docs.set("projects/p1",project);
  const changed=Buffer.from("Different content entirely");
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...f.payload,fileBase64:changed.toString("base64"),expectedHash:createHash("sha256").update(changed).digest("hex")})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
  await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Withdraw consent"});
  await expect(queryGovernedLiteratureEvidence(f.ctx,query)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  await expect(uploadGovernedLiteratureDocument(f.ctx,f.payload)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});
it("rejects tampered corpus bytes and closes approval race before persistence",async()=>{
  const f=await corpusFixture();
  let count=0;const original=f.store.transaction.bind(f.store);
  f.store.transaction=async work=>{count++;if(count===2){const path=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/literatureApprovals/${digest(f.op)}`;f.store.docs.set(path,{...f.store.docs.get(path)!,revokedAt:"2026-12-24"});}return original(work);};
  await expect(uploadGovernedLiteratureDocument(f.ctx,f.payload)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  expect([...f.store.docs.keys()].filter(k=>k.includes("/literatureDocuments/"))).toEqual([]);
  const g=await corpusFixture();const indexed=await uploadGovernedLiteratureDocument(g.ctx,g.payload);
  const path=`workflowOrchestrationProjects/${digest(g.ctx.projectId)}/literatureDocuments/${indexed.document.documentId}`;
  const raw=g.store.docs.get(path)!;const payload={...raw.payload as Record<string,unknown>,fileBase64:Buffer.from("tampered bytes").toString("base64")};
  g.store.docs.set(path,{...raw,payload,payloadDigest:digest(payload)});
  await expect(queryGovernedLiteratureEvidence(g.ctx,{...g.request,documentIds:[indexed.document.documentId],query:"crop irrigation",limit:5})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});

function pdfFixture(lines:(string|null)[], encrypted=false){
  const doc=new jsPDF(encrypted?{encryption:{userPassword:"test-password",ownerPassword:"owner-password",userPermissions:["print"]}}:{});
  lines.forEach((line,i)=>{if(i)doc.addPage();if(line)doc.text(line,15,20);else doc.rect(10,10,20,20);});
  return Buffer.from(doc.output("arraybuffer"));
}
function withPdf(f:Awaited<ReturnType<typeof corpusFixture>>,bytes:Buffer,version="pdf-v1") {return {...f.payload,filename:"author-copy.pdf",documentVersion:version,fileBase64:bytes.toString("base64"),expectedHash:createHash("sha256").update(bytes).digest("hex")};}
it.skipIf(process.platform!=="linux" || process.arch!=="x64")("indexes a locally generated two-page PDF, exact second-page text/hash/locator and immutable recovery",async()=>{
  const f=await corpusFixture(),bytes=pdfFixture(["Control fertilizer observations", "Irrigation improves crop yield"]),payload=withPdf(f,bytes);
  const indexed=await uploadGovernedLiteratureDocument(f.ctx,payload);
  expect(indexed.document).toMatchObject({format:"PDF",chunkCount:2,documentHash:payload.expectedHash,parser:{parserId:"poppler-pdftotext-layout"}});
  expect(await uploadGovernedLiteratureDocument(f.ctx,payload)).toMatchObject({replayed:true,document:indexed.document});
  const query={...f.request,documentIds:[indexed.document.documentId],query:"irrigation crop yield",limit:10};
  const result=await queryGovernedLiteratureEvidence(f.ctx,query);expect(result.results).toHaveLength(1);const hit=result.results[0];
  expect(hit).toMatchObject({text:"Irrigation improves crop yield",page:2,sourceLocation:"page:2",characterStart:0,characterEnd:"Irrigation improves crop yield".length,documentHash:payload.expectedHash,chunkHash:createHash("sha256").update(hit.text).digest("hex"),verification:"Needs Review"});
  expect(await queryGovernedLiteratureEvidence(f.ctx,{...query,query:"quantum simulation"})).toMatchObject({status:"No Results",results:[]});
  const reviewed=await reviewGovernedLiteraturePassage(f.ctx,{...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,decision:"Relevant",rationale:"Relevant exact page"});
  expect(reviewed.record).toMatchObject({page:2,sourceLocation:"page:2",chunkHash:hit.chunkHash,verification:"Needs Review"});
  const path=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/literatureDocuments/${indexed.document.documentId}`,raw=f.store.docs.get(path)!;
  const altered=structuredClone(raw.payload as any);altered.chunks[1].page=1;
  f.store.docs.set(path,{...raw,payload:altered,payloadDigest:digest(altered)});
  await expect(queryGovernedLiteratureEvidence(f.ctx,query)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});
it.skipIf(process.platform!=="linux" || process.arch!=="x64")("rejects malformed, encrypted, scan-only, oversized, too many pages; reports mixed-page omission honestly",async()=>{
  const f=await corpusFixture();
  const malformed=Buffer.from("%PDF-1.7\nnot a PDF file\n%%EOF\n");
  await expect(uploadGovernedLiteratureDocument(f.ctx,withPdf(f,malformed))).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  await expect(uploadGovernedLiteratureDocument(f.ctx,withPdf(f,pdfFixture([null])))).rejects.toThrow(/No extractable PDF text/);
  await expect(uploadGovernedLiteratureDocument(f.ctx,withPdf(f,pdfFixture(["Encrypted fixture"],true)))).rejects.toThrow(/encrypted|Encrypted/);
  await expect(uploadGovernedLiteratureDocument(f.ctx,withPdf(f,pdfFixture(Array.from({length:21},()=>"Page fixture"))))).rejects.toThrow(/1–20 pages/);
  await expect(uploadGovernedLiteratureDocument(f.ctx,withPdf(f,Buffer.alloc(257*1024)))).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  const mixed=await uploadGovernedLiteratureDocument(f.ctx,withPdf(f,pdfFixture([null,"Irrigation evidence on second page"])));
  expect(mixed.document.chunkCount).toBe(1);expect(mixed.document.warnings).toEqual([expect.stringContaining("Page 1 contains no extractable text")]);
  const found=await queryGovernedLiteratureEvidence(f.ctx,{...f.request,documentIds:[mixed.document.documentId],query:"irrigation evidence",limit:10});expect(found.results[0]).toMatchObject({page:2,sourceLocation:"page:2"});
});
it.skipIf(process.platform!=="linux" || process.arch!=="x64")("PDF upload authorization and hash checks precede extraction; revocation race blocks commit",async()=>{
  const f=await corpusFixture(),payload=withPdf(f,pdfFixture(["Fixture text"]));
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...payload,confirmedRights:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...payload,expectedHash:"0".repeat(64)})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(uploadGovernedLiteratureDocument(f.ctx,{...payload,sourceId:"wrong"})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  let count=0;const original=f.store.transaction.bind(f.store);f.store.transaction=async work=>{count++;if(count===2){const path=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/literatureApprovals/${digest(f.op)}`;f.store.docs.set(path,{...f.store.docs.get(path)!,revokedAt:"2026-12-24"});}return original(work);};
  await expect(uploadGovernedLiteratureDocument(f.ctx,payload)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  expect([...f.store.docs.keys()].filter(k=>k.includes("/literatureDocuments/"))).toEqual([]);
});

const registryRecord={DOI:"10.1234/example",title:["Synthetic provider response"],author:[{family:"Example",given:"A."}],published:{"date-parts":[[2024]]},"container-title":["Synthetic journal"],relation:{},"update-to":[]};
const registryMock=(record:Record<string,unknown>=registryRecord)=>vi.fn(async()=>new Response(JSON.stringify({message:record}),{status:200}));
function checkInput(f:Pick<Awaited<ReturnType<typeof corpusFixture>>,"request"|"id">,key="fixture-check-1"){return {...f.request,sourceId:f.id,checkKey:key,confirmedPublicRegistryLookup:true};}
async function approvedRegistryFixture(extended=false,qualitative=false){
  const f=await corpusFixture(extended,qualitative),mock=registryMock();
  const checked=await checkGovernedSourceRegistry(f.ctx,checkInput(f),mock as unknown as typeof fetch);
  expect((f.store.docs.get("projects/p1")?.sources as any[])[0].verificationState).toBe("Unverified");
  const approve={...f.request,sourceId:f.id,checkId:checked.checkId,confirmedIdentity:true,rationale:"Reviewed exact immutable bibliographic identity",expectedVersion:2,expectedRevision:1};
  const approved=await approveGovernedSourceRegistry(f.ctx,approve);
  return {...f,mock,checked,approve,approved};
}
it("registered evidence extraction binds exact currently verified lawful chunks, explicit criteria; literal matches/no matches and replay, no scientific mutation",async()=>{
 const f=await approvedRegistryFixture(),indexed=await uploadGovernedLiteratureDocument(f.ctx,f.payload),found=await queryGovernedLiteratureEvidence(f.ctx,{...f.request,documentIds:[indexed.document.documentId],query:"irrigation crop yield",limit:5}),hit=found.results[0];
 const body={...f.request,question:"What is described about crop irrigation?",terms:["irrigation","crop yield"],match:"All",selections:[{documentId:hit.documentId,chunkId:hit.chunkId,documentHash:hit.documentHash,chunkHash:hit.chunkHash}]};
 const before=structuredClone(f.store.docs.get("projects/p1"));
 await expect(previewEvidenceExtraction({...f.ctx,actor:{uid:"collaborator",email:"other@example.org",role:"Co-author"}},body)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 await expect(previewEvidenceExtraction(f.ctx,{...body,selections:[{...body.selections[0],chunkHash:"0".repeat(64)}]})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
 const prev=await previewEvidenceExtraction(f.ctx,body);expect(prev.run).toBeNull();
 const req={...body,expectedInputDigest:prev.inputDigest,confirmedExactExtraction:true,rationale:"Exact synthetic extraction question and source chunk reviewed."};
 await expect(executeEvidenceExtraction(f.ctx,{...req,confirmedExactExtraction:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(executeEvidenceExtraction(f.ctx,{...req,expectedInputDigest:"0".repeat(64)})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
 const result=await executeEvidenceExtraction(f.ctx,req);expect(result.run.output).toMatchObject({status:"Proposals",sourceChunkIds:[hit.chunkId],exactPassages:[{exactPassage:hit.text,chunkHash:hit.chunkHash,sourceLocation:hit.sourceLocation,verification:"Needs Researcher Review"}],sourceMutation:false,evidenceApproved:false,scientificApproval:false,providerCalls:0});
 expect((await executeEvidenceExtraction(f.ctx,req)).replayed).toBe(true);expect((await previewEvidenceExtraction(f.ctx,body)).run).toEqual(result.run);
 await expect(executeEvidenceExtraction(f.ctx,{...req,rationale:"Different exact extraction affirmation."})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
 const none={...body,terms:["not-a-real-phrase-anywhere"]},np=await previewEvidenceExtraction(f.ctx,none);
 expect((await executeEvidenceExtraction(f.ctx,{...none,expectedInputDigest:np.inputDigest,confirmedExactExtraction:true,rationale:"Check explicit no-match outcome."})).run.output).toMatchObject({status:"No literal matches",sourceChunkIds:[],exactPassages:[]});
 expect(f.store.docs.get("projects/p1")).toEqual(before);
 await checkGovernedSourceRegistry(f.ctx,checkInput(f,"fixture-check-stale"),f.mock as unknown as typeof fetch);
 await expect(previewEvidenceExtraction(f.ctx,body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
 await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Withdraw exact synthetic approval."});
 await expect(executeEvidenceExtraction(f.ctx,req)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});

it("authoritative exact DOI registry plus explicit source and passage approval upgrades v2 seal atomically; no claims approved",async()=>{
  const f=await approvedRegistryFixture();
  expect(f.checked.result).toMatchObject({status:"Match",metadata:{doi:"10.1234/example"},integrity:{status:"Clear"},responseSha256:expect.stringMatching(/^[a-f0-9]{64}$/)});
  expect(f.mock).toHaveBeenCalledWith("https://api.crossref.org/works/10.1234%2Fexample",expect.objectContaining({redirect:"error"}));
  expect(await checkGovernedSourceRegistry(f.ctx,checkInput(f),f.mock as unknown as typeof fetch)).toMatchObject({replayed:true});expect(f.mock).toHaveBeenCalledTimes(1);
  expect(await approveGovernedSourceRegistry(f.ctx,f.approve)).toMatchObject({replayed:true});
  const sourceProject=f.store.docs.get("projects/p1") as unknown as ProjectState;
  expect(sourceProject.sources[0]).toMatchObject({state:"Metadata Verified",verificationState:"Verified",governedVerification:{checkId:f.checked.checkId}});
  expect(sourceProject.trustedTransitionIntegrity).toMatchObject({schemaVersion:2,revision:2});expect(validateTrustedTransitionIntegrity(sourceProject).valid).toBe(true);
  const indexed=await uploadGovernedLiteratureDocument(f.ctx,f.payload);
  const found=await queryGovernedLiteratureEvidence(f.ctx,{...f.request,documentIds:[indexed.document.documentId],query:"irrigation crop yield",limit:5}),hit=found.results[0];
  const approvePassage={...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,expectedDocumentHash:hit.documentHash,expectedChunkHash:hit.chunkHash,confirmedExactPassage:true,rationale:"Verified exact original text and location",expectedVersion:3,expectedRevision:2};
  await expect(approveGovernedPassageEvidence(f.ctx,approvePassage)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  await reviewGovernedLiteraturePassage(f.ctx,{...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,decision:"Relevant",rationale:"Relevant exact text"});
  const accepted=await approveGovernedPassageEvidence(f.ctx,approvePassage);
  expect(accepted.evidence).toMatchObject({verification:"Researcher Verified",exactPassage:hit.text,linkedClaimIds:[],governedProvenance:{chunkHash:hit.chunkHash,sourceLocation:"paragraph:1"}});
  expect(await approveGovernedPassageEvidence(f.ctx,approvePassage)).toMatchObject({replayed:true,evidence:accepted.evidence});
  const project=f.store.docs.get("projects/p1") as unknown as ProjectState;expect(project.claims).toEqual([]);expect(project.trustedTransitionIntegrity).toMatchObject({schemaVersion:2,revision:3});expect(validateTrustedTransitionIntegrity(project).valid).toBe(true);
  expect(validateTrustedTransitionIntegrity({...project,evidenceRecords:[{...project.evidenceRecords[0],exactPassage:"forged"}]}).valid).toBe(false);
  expect(validateTrustedTransitionIntegrity({...project,sources:[{...project.sources[0],title:"forged"}]}).valid).toBe(false);
  expect(()=>applyTrustedTransition(project,{transitionType:"ETHICS_APPROVED",entityId:"ethics",rationale:"Reviewed exemption",expectedRevision:3,evidenceIds:[]},f.ctx.actor)).toThrow(/governed declarations/);expect(project.trustedTransitionIntegrity?.schemaVersion).toBe(2);expect(validateTrustedTransitionIntegrity(project).valid).toBe(true);
});
it.each([
  [{...registryRecord,DOI:"10.1234/mismatch"},"Mismatch"],
  [{...registryRecord,DOI:undefined},"Mismatch"],
  [{...registryRecord,title:["Different title"]},"Mismatch"],
  [{...registryRecord,relation:undefined},"Hold"],
  [{...registryRecord,relation:{"is-retracted-by":[{id:"10.1234/retract"}]}},"Hold"],
  [{...registryRecord,"update-to":[{type:"correction",DOI:"10.1234/corr"}]},"Hold"],
] as const)("holds or rejects nonauthoritative registry response without source promotion",async(record,status)=>{
  const f=await corpusFixture(),checked=await checkGovernedSourceRegistry(f.ctx,checkInput(f),registryMock(record) as unknown as typeof fetch);
  expect(checked.result.status).toBe(status);
  await expect(approveGovernedSourceRegistry(f.ctx,{...f.request,sourceId:f.id,checkId:checked.checkId,confirmedIdentity:true,rationale:"Review source",expectedVersion:2,expectedRevision:1})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  expect((f.store.docs.get("projects/p1")?.sources as any[])[0].verificationState).toBe("Unverified");
});
it("registry authorization, stale checks, adverse new check and revoked source approval fail closed",async()=>{
  const f=await corpusFixture(),provider=registryMock();
  await expect(checkGovernedSourceRegistry(f.ctx,{...checkInput(f),confirmedPublicRegistryLookup:false},provider as unknown as typeof fetch)).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(checkGovernedSourceRegistry({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},checkInput(f),provider as unknown as typeof fetch)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  await expect(checkGovernedSourceRegistry({...f.ctx,projectId:"elsewhere"},checkInput(f),provider as unknown as typeof fetch)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});expect(provider).not.toHaveBeenCalled();
  const checked=await checkGovernedSourceRegistry(f.ctx,checkInput(f),provider as unknown as typeof fetch,()=>"2026-12-24T00:00:00Z");const approve={...f.request,sourceId:f.id,checkId:checked.checkId,confirmedIdentity:true,rationale:"Reviewed registry",expectedVersion:2,expectedRevision:1};
  await expect(approveGovernedSourceRegistry(f.ctx,approve,()=>"2026-12-26T00:00:00Z")).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  await expect(approveGovernedSourceRegistry(f.ctx,{...approve,expectedVersion:999},()=>"2026-12-24T01:00:00Z")).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
  await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Withdraw consent"});
  await expect(approveGovernedSourceRegistry(f.ctx,approve,()=>"2026-12-24T01:00:00Z")).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});
it("blocks evidence approval after an adverse or unavailable newer registry check; forged quote/hash blocked",async()=>{
  const f=await approvedRegistryFixture(),indexed=await uploadGovernedLiteratureDocument(f.ctx,f.payload);
  const hit=(await queryGovernedLiteratureEvidence(f.ctx,{...f.request,documentIds:[indexed.document.documentId],query:"crop irrigation",limit:5})).results[0];
  await reviewGovernedLiteraturePassage(f.ctx,{...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,decision:"Relevant",rationale:"Relevant exact quote"});
  const input={...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,expectedDocumentHash:hit.documentHash,expectedChunkHash:hit.chunkHash,confirmedExactPassage:true,rationale:"Checked exact original",expectedVersion:3,expectedRevision:2};
  await expect(approveGovernedPassageEvidence(f.ctx,{...input,expectedChunkHash:"0".repeat(64)})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  const unavailable=vi.fn(async()=>new Response("unavailable",{status:503}));const newCheck=await checkGovernedSourceRegistry(f.ctx,checkInput(f,"fixture-new-check"),unavailable as unknown as typeof fetch);expect(newCheck.result.status).toBe("Unavailable");
  await expect(approveGovernedPassageEvidence(f.ctx,input)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});expect(f.store.docs.get("projects/p1")?.evidenceRecords).toBeUndefined();
});

it("revocation between registry lookup and persistence leaves no completed check or source approval",async()=>{
  const f=await corpusFixture();const provider=vi.fn(async()=>{await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Revoke during exact lookup"});return new Response(JSON.stringify({message:registryRecord}),{status:200});});
  await expect(checkGovernedSourceRegistry(f.ctx,checkInput(f),provider as unknown as typeof fetch)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  expect([...f.store.docs.entries()].filter(([p])=>p.includes("/sourceRegistryChecks/")).map(([,v])=>v.state)).toEqual(["Pending"]);
  expect((f.store.docs.get("projects/p1")?.sources as any[])[0].verificationState).toBe("Unverified");
});
it("legacy v1 seal with client-forged verified evidence cannot silently migrate to v2",async()=>{
  const f=await corpusFixture();const old=f.store.docs.get("projects/p1")!;
  f.store.docs.set("projects/p1",{...old,evidenceRecords:[{evidenceId:"forged",verification:"Researcher Verified",researcherReview:{status:"Verified"}}]});
  const check=await checkGovernedSourceRegistry(f.ctx,checkInput(f),registryMock() as unknown as typeof fetch);
  await expect(approveGovernedSourceRegistry(f.ctx,{...f.request,sourceId:f.id,checkId:check.checkId,confirmedIdentity:true,rationale:"Review metadata",expectedVersion:2,expectedRevision:1})).rejects.toThrow(/Legacy verified state/);
  expect((f.store.docs.get("projects/p1")?.trustedTransitionIntegrity as any).schemaVersion).toBeUndefined();
});
it("R03c import preserves v2 verified source seal, audit ancestry and exact existing source while adding new unverified metadata",async()=>{
  const f=await approvedRegistryFixture(),before=f.store.docs.get("projects/p1") as unknown as ProjectState;
  const op=deriveWorkflowOperationId({projectId:f.ctx.projectId,actorUid:f.ctx.actor.uid,agentId:"search-planning",idempotencyKey:"second-reviewed-import"});
  const proposal={...f.proposal,proposalId:"proposal-second-import"};
  f.store.docs.set(`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/runs/${digest(op)}`,{projectId:f.ctx.projectId,operationId:op,agentId:"search-planning",state:"Completed",approvalState:"Pending Researcher Review",prerequisiteArtifactId:"q1",outputArtifactId:proposal.proposalId,outputPayload:proposal,completionDigest:digest({outputArtifactId:proposal.proposalId,outputPayload:proposal})});
  const request={proposalOperationId:op};await approvePersistedLiteraturePlan(f.ctx,{...f.approvalBody,proposalOperationId:op,proposalId:proposal.proposalId});
  const retrieval=await executePersistedLiteratureRetrieval(f.ctx,request,{allowedTools:{Crossref:async()=>({results:[{success:true,providerId:"crossref",providerName:"Crossref",providerRecordId:"second-fixture",doi:"10.1234/second",title:"Second synthetic response",authors:["Second, A."],year:2025,journalOrVenue:"Synthetic journal",retrievedAt:"2026-01-02T00:00:00Z",identifiers:{doi:"10.1234/second"}}]}),OpenAlex:async()=>({results:[]})}});
  await recordLiteratureDisposition(f.ctx,{...request,selectedSourceIds:[retrieval.result.records[0].sourceId],rationale:"Second distinct record"});
  await importReviewedLiterature(f.ctx,{...request,expectedRevision:2,expectedVersion:3,confirmedImport:true});
  const after=f.store.docs.get("projects/p1") as unknown as ProjectState;expect(after.sources[0]).toEqual(before.sources[0]);expect(after.sources[1].verificationState).toBe("Unverified");expect(after.trustedTransitionIntegrity).toMatchObject({schemaVersion:2,revision:3});expect(validateTrustedTransitionIntegrity(after).valid).toBe(true);
});

async function governedClaimFixture(extended=false,qualitative=false){
  const f=await approvedRegistryFixture(extended,qualitative),indexed=await uploadGovernedLiteratureDocument(f.ctx,f.payload);
  const found=await queryGovernedLiteratureEvidence(f.ctx,{...f.request,documentIds:[indexed.document.documentId],query:"crop irrigation fertilizer control",limit:5});
  const hits=found.results;expect(hits.length).toBe(2);const evidenceInputs:unknown[]=[], evidenceIds:string[]=[];
  for(let i=0;i<hits.length;i++){
    const hit=hits[i];await reviewGovernedLiteraturePassage(f.ctx,{...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,decision:"Relevant",rationale:"Relevant exact passage"});
    const input={...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,expectedDocumentHash:hit.documentHash,expectedChunkHash:hit.chunkHash,confirmedExactPassage:true,rationale:"Verified exact original passage",expectedVersion:3+i,expectedRevision:2+i};
    const approved=await approveGovernedPassageEvidence(f.ctx,input);evidenceInputs.push(input);evidenceIds.push((approved.evidence as any).evidenceId);
  }
  const claimBody={proposalKey:"claim-fixture-key",claimText:"The reported experiment concerns crop irrigation.",claimType:"Background fact",manuscriptSection:"Introduction",rationale:"Researcher proposes exact wording from reviewed records",evidenceLinks:[{evidenceId:evidenceIds[0],relationship:"Supports",rationale:"Researcher identified direct support"},{evidenceId:evidenceIds[1],relationship:"Contextual",rationale:"Researcher identified context"}],expectedVersion:5,expectedRevision:4};
  return {...f,indexed,hits,evidenceInputs,evidenceIds,claimBody};
}
function decideBody(proposalId:string,decision="Approve",expectedVersion=5,expectedRevision=4){return {proposalId,decision,confirmedExactClaim:true,confirmedEvidenceAssessment:true,rationale:"Independent researcher checked exact claim and selected evidence",expectedVersion,expectedRevision};}
it("persists proposed claim without autoapproval, atomically approves exact evidence links/backlinks and preserves v2 passage replay",async()=>{
  const f=await governedClaimFixture(),p=await proposeGovernedClaim(f.ctx,f.claimBody);
  expect(p.proposal).toMatchObject({state:"Researcher Proposed",assessment:{status:"Ready for human review",supports:1,contextual:1,contradicts:0}});
  expect(f.store.docs.get("projects/p1")?.claims).toEqual([]);
  expect(await proposeGovernedClaim(f.ctx,f.claimBody)).toMatchObject({replayed:true,proposal:p.proposal});
  expect(await inspectGovernedClaim(f.ctx,{proposalId:p.proposal.proposalId})).toMatchObject({currentStatus:"Current",disposition:null});
  const body=decideBody(p.proposal.proposalId),result=await decideGovernedClaim(f.ctx,body);
  expect(result.status).toBe("decided");expect(result.disposition).toMatchObject({decision:"Approve",claimId:expect.any(String)});
  const project=f.store.docs.get("projects/p1") as unknown as ProjectState;
  expect(project.claims[0]).toMatchObject({claimText:f.claimBody.claimText,state:"Verified",verificationStatus:"Verified",isResearcherApproved:true,governedApproval:{proposalId:p.proposal.proposalId}});
  expect(project.claimEvidenceLinks).toHaveLength(2);expect(project.evidenceRecords.every(e=>e.linkedClaimIds.includes(project.claims[0].id))).toBe(true);
  expect(validateClaimEvidenceGraph(project)).toEqual([]);expect(validateTrustedTransitionIntegrity(project).valid).toBe(true);expect(project.version).toBe(6);expect(project.submissionState).toBe("Draft");
  expect(await decideGovernedClaim(f.ctx,body)).toMatchObject({replayed:true});
  expect(await approveGovernedPassageEvidence(f.ctx,f.evidenceInputs[0])).toMatchObject({replayed:true});
  expect(validateTrustedTransitionIntegrity({...project,claims:[{...project.claims[0],claimText:"Forged claim"}]}).valid).toBe(false);
  expect(validateTrustedTransitionIntegrity({...project,claimEvidenceLinks:project.claimEvidenceLinks.map(l=>({...l,relationship:"Contradicts"}))}).valid).toBe(false);
});
it("contradictory, partial-only, contextual or unsupported selection cannot approve; explicit hold/reject preserves no claim",async()=>{
  const f=await governedClaimFixture();
  for(const [key,links,status] of [["no-help",[],"Unsupported"],["partial-only",[{evidenceId:f.evidenceIds[0],relationship:"Partially Supports",rationale:"Only partial evidence"}],"Unsupported"],["conflict",[{evidenceId:f.evidenceIds[0],relationship:"Supports",rationale:"Researcher marked supporting"},{evidenceId:f.evidenceIds[1],relationship:"Contradicts",rationale:"Researcher marked contradiction"}],"Contradiction reported"]] as const){
    const result=await proposeGovernedClaim(f.ctx,{...f.claimBody,proposalKey:`proposal-${key}`,evidenceLinks:links});expect(result.proposal.assessment.status).toBe(status);
    await expect(decideGovernedClaim(f.ctx,decideBody(result.proposal.proposalId))).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
    const held=await decideGovernedClaim(f.ctx,decideBody(result.proposal.proposalId,key==="conflict"?"Reject":"Hold"));expect(held.disposition).toMatchObject({decision:key==="conflict"?"Reject":"Hold"});
    expect(f.store.docs.get("projects/p1")?.claims).toEqual([]);
  }
});
it("rejects forged evidence, duplicate contradictory labels, wrong actor/project, stale version, altered proposal, and unconfirmed human review",async()=>{
  const f=await governedClaimFixture();
  await expect(proposeGovernedClaim(f.ctx,{...f.claimBody,evidenceLinks:[{evidenceId:"evidence-"+"0".repeat(48),relationship:"Supports",rationale:"Forged record"}]})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  await expect(proposeGovernedClaim(f.ctx,{...f.claimBody,evidenceLinks:[f.claimBody.evidenceLinks[0],{...f.claimBody.evidenceLinks[0],relationship:"Contradicts"}]})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(proposeGovernedClaim({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},f.claimBody)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  await expect(proposeGovernedClaim({...f.ctx,projectId:"elsewhere"},f.claimBody)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  const p=await proposeGovernedClaim(f.ctx,f.claimBody),body=decideBody(p.proposal.proposalId);
  await expect(decideGovernedClaim(f.ctx,{...body,confirmedEvidenceAssessment:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
  await expect(decideGovernedClaim(f.ctx,{...body,expectedVersion:99})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
  const path=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/claimProposals/${p.proposal.proposalId}`,raw=f.store.docs.get(path)!;f.store.docs.set(path,{...raw,proposal:{...raw.proposal as object,claimText:"Changed after review"}});
  await expect(decideGovernedClaim(f.ctx,body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});expect(f.store.docs.get("projects/p1")?.claims).toEqual([]);
});
it("source revocation after proposal forces Hold and no approval; negative disposition remains possible",async()=>{
  const f=await governedClaimFixture(),p=await proposeGovernedClaim(f.ctx,f.claimBody);
  await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Withdraw source consent"});
  expect(await inspectGovernedClaim(f.ctx,{proposalId:p.proposal.proposalId})).toMatchObject({currentStatus:expect.stringMatching(/Hold/)});
  await expect(decideGovernedClaim(f.ctx,decideBody(p.proposal.proposalId))).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  expect(await decideGovernedClaim(f.ctx,decideBody(p.proposal.proposalId,"Hold"))).toMatchObject({disposition:{decision:"Hold"}});expect(f.store.docs.get("projects/p1")?.claims).toEqual([]);
});
it("a newer unavailable registry check or missing approval receipt blocks exact claim disposition",async()=>{
  const f=await governedClaimFixture(),p=await proposeGovernedClaim(f.ctx,f.claimBody);
  const check=await checkGovernedSourceRegistry(f.ctx,{...checkInput(f,"new-check-claim")},vi.fn(async()=>new Response("unavailable",{status:503})) as unknown as typeof fetch);expect(check.result.status).toBe("Unavailable");
  await expect(decideGovernedClaim(f.ctx,decideBody(p.proposal.proposalId))).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
  const g=await governedClaimFixture(),q=await proposeGovernedClaim(g.ctx,g.claimBody),receiptPath=`workflowOrchestrationProjects/${digest(g.ctx.projectId)}/passageEvidenceApprovals/${g.evidenceIds[0]}`;g.store.docs.delete(receiptPath);
  await expect(decideGovernedClaim(g.ctx,decideBody(q.proposal.proposalId))).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});

it("known researcher-reported contradiction blocks same exact wording even if omitted or section changed in a later proposal",async()=>{
  const f=await governedClaimFixture(),first=await proposeGovernedClaim(f.ctx,f.claimBody);
  const conflicting=await proposeGovernedClaim(f.ctx,{...f.claimBody,proposalKey:"known-conflict-key",evidenceLinks:[{...f.claimBody.evidenceLinks[0],relationship:"Contradicts"}]});expect(conflicting.proposal.assessment.status).toBe("Contradiction reported");
  await expect(decideGovernedClaim(f.ctx,decideBody(first.proposal.proposalId))).rejects.toThrow(/Known researcher-reported contradiction/);
  const omitted=await proposeGovernedClaim(f.ctx,{...f.claimBody,proposalKey:"omitted-conflict-key",manuscriptSection:"Discussion"});expect(omitted.proposal.assessment.status).toBe("Contradiction previously reported");
  await expect(decideGovernedClaim(f.ctx,decideBody(omitted.proposal.proposalId))).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});

async function approvedDraftFixture(overrides:Record<string,unknown>={},extended=false,qualitative=false){
 const f=await governedClaimFixture(extended,qualitative);
 const p=await proposeGovernedClaim(f.ctx,{...f.claimBody,...overrides});
 const approved=await decideGovernedClaim(f.ctx,decideBody(p.proposal.proposalId));
 const claimId=String((approved.disposition as Record<string,unknown>).claimId);
 const request={draftKey:"draft-exact-fixture",sectionId:"intro",claimIds:[claimId],parentDraftId:null,confirmedExactAssembly:true,expectedVersion:6,expectedRevision:5};
 const create=()=>createGovernedDraft(f.ctx,request);
 return {...f,p,claimId,request,create};
}
function draftDecision(d:{draft:{id:string};draftDigest:string},decision="Reviewed"){return {draftId:d.draft.id,draftDigest:d.draftDigest,confirmedExactDraft:true,decision,rationale:"Independently reviewed claim wording, source evidence and limitations.",expectedVersion:6,expectedRevision:5};}
it("R05a assembles exact sentence spans and direct-only citations without altering project, requires separate review before export",async()=>{
 const f=await approvedDraftFixture({claimText:"The experiment concerns crop irrigation. The study mentions fertilizer."});
 const project=structuredClone(f.store.docs.get("projects/p1"));
 const d=await f.create();
 expect(d.status).toBe("drafted");expect(d.draft.text).toBe("The experiment concerns crop irrigation. The study mentions fertilizer. [S1]");
 expect(d.draft.spans).toHaveLength(2);for(const span of d.draft.spans){expect(d.draft.text.slice(span.start,span.end)).toBe(span.text);expect(span.claimId).toBe(f.claimId);expect(span.directEvidence).toHaveLength(1);expect(span.contextEvidence).toHaveLength(1);expect(span.directEvidence[0].documentHash).toBe(f.payload.expectedHash);}
 expect(d.draft.citations).toHaveLength(1);expect(d.draft.citations[0]).toMatchObject({doi:"10.1234/example",label:"S1",title:"Synthetic provider response"});
 expect(d.draft.state).toBe("Draft only");expect(f.store.docs.get("projects/p1")).toEqual(project);
 expect(await f.create()).toMatchObject({replayed:true,draftDigest:d.draftDigest});
 expect(await inspectGovernedDraft(f.ctx,{draftId:d.draft.id})).toMatchObject({current:true,review:null});
 await expect(exportGovernedDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).rejects.toThrow(/explicit researcher review/i);
 await expect(reviewGovernedDraft(f.ctx,{...draftDecision(d),confirmedExactDraft:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 const review=await reviewGovernedDraft(f.ctx,draftDecision(d));expect(review.review).toMatchObject({decision:"Reviewed",manuscriptApproved:false,publicationReady:false});
 expect(await reviewGovernedDraft(f.ctx,draftDecision(d))).toMatchObject({replayed:true});
 const exported=await exportGovernedDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest});expect(exported.export.draft).toEqual(d.draft);expect(exported.export.format).toMatch(/not manuscript approved/);
 const revised=await createGovernedDraft(f.ctx,{...f.request,draftKey:"new-revision-key",parentDraftId:d.draft.id});expect(revised.draft.parentDraftId).toBe(d.draft.id);expect(revised.draft.id).not.toBe(d.draft.id);expect(f.store.docs.get("projects/p1")).toEqual(project);
 expect(await inspectGovernedDraft(f.ctx,{draftId:d.draft.id})).toMatchObject({current:false,draftDigest:d.draftDigest,review:{decision:"Reviewed"}});
 await expect(createGovernedDraft(f.ctx,{...f.request,draftKey:"stale-revision",parentDraftId:d.draft.id})).rejects.toThrow(/current literature draft head/);
 await expect(createGovernedDraft(f.ctx,{...f.request,draftKey:"null-parent-revision",parentDraftId:null})).rejects.toThrow(/current literature draft head/);
 await expect(exportGovernedDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).rejects.toThrow(/superseded/);

});
it("R05a rejects forged claims, wrong section/project/actor, empirical results, unknown payload, duplicates and stale revision",async()=>{
 const f=await approvedDraftFixture();
 for(const [request,message] of [
 [{...f.request,claimIds:["claim-"+"0".repeat(48)]},/approved project claim/],
 [{...f.request,sectionId:"discussion"},/Downstream sections/],
 [{...f.request,sectionId:"results"},/Empirical Results/],
 [{...f.request,expectedVersion:99},/version/],
 [{...f.request,claimIds:[f.claimId,f.claimId]},/distinct/],
 [{...f.request,analysisOutputs:[{value:2}]},/Exact section/],
 ] as const)await expect(createGovernedDraft(f.ctx,request)).rejects.toThrow(message);
 await expect(createGovernedDraft({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},f.request)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 await expect(createGovernedDraft({...f.ctx,projectId:"other"},f.request)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 const d=await f.create();await expect(createGovernedDraft(f.ctx,{...f.request,draftKey:"unreviewed-revision",parentDraftId:d.draft.id})).rejects.toThrow(/Review or hold/);
 await expect(reviewGovernedDraft(f.ctx,{...draftDecision(d),draftDigest:"0".repeat(64)})).rejects.toThrow(/digest mismatch/);
});
it("R05a blocks numeric claims without exact supporting token and embedded unverified citations",async()=>{
 await expect(approvedDraftFixture({claimText:"The treatment increased yield by 120%."})).rejects.toThrow(/numeric token/);
 await expect(approvedDraftFixture({claimText:"The reported experiment concerns crop irrigation [3]."})).rejects.toThrow(/numeric token|embedded/);
 const h=await approvedDraftFixture({claimText:"See https://example.org for crop irrigation."});await expect(h.create()).rejects.toThrow(/embedded URL/);
});
it("R05a blocks drafting/review/export after source revocation, reports historical without content, allows hold",async()=>{
 const f=await approvedDraftFixture(),d=await f.create();
 await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw source consent"});
 const inspected=await inspectGovernedDraft(f.ctx,{draftId:d.draft.id});expect(inspected.current).toBe(false);expect(inspected.draft).not.toHaveProperty("text");
 await expect(f.create()).rejects.toThrow(/revoked/);await expect(reviewGovernedDraft(f.ctx,draftDecision(d))).rejects.toThrow(/revoked/);
 expect(await reviewGovernedDraft(f.ctx,draftDecision(d,"Hold"))).toMatchObject({review:{decision:"Hold",manuscriptApproved:false}});
 await expect(exportGovernedDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).rejects.toThrow(/review/);
});
it("R05a revalidates contradiction and latest adverse registry after prior reviewed draft, blocks export",async()=>{
 const f=await approvedDraftFixture(),d=await f.create();await reviewGovernedDraft(f.ctx,draftDecision(d));
 await proposeGovernedClaim(f.ctx,{...f.claimBody,proposalKey:"contradiction-after-draft",expectedVersion:6,expectedRevision:5,evidenceLinks:[{...f.claimBody.evidenceLinks[0],relationship:"Contradicts"}]});
 await expect(exportGovernedDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).rejects.toThrow(/contradiction/i);
 const g=await approvedDraftFixture(),e=await g.create();await reviewGovernedDraft(g.ctx,draftDecision(e));
 await checkGovernedSourceRegistry(g.ctx,checkInput({request:{proposalOperationId:g.op},id:g.id},"draft-after-check"),vi.fn(async()=>new Response("unavailable",{status:503})) as unknown as typeof fetch);
 await expect(exportGovernedDraft(g.ctx,{draftId:e.draft.id,draftDigest:e.draftDigest})).rejects.toThrow(/current|latest|check/i);
});
it("R05a immutable draft digest and claim disposition cannot be forged",async()=>{
 const f=await approvedDraftFixture(),d=await f.create();
 const path=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/manuscriptDrafts/${d.draft.id}`;
 const raw=f.store.docs.get(path)!;f.store.docs.set(path,{...raw,draft:{...raw.draft as object,text:"Forged content"}});
 await expect(inspectGovernedDraft(f.ctx,{draftId:d.draft.id})).rejects.toThrow(/corrupt/);
 const g=await approvedDraftFixture();g.store.docs.delete(`workflowOrchestrationProjects/${digest(g.ctx.projectId)}/claimDispositions/${g.p.proposal.proposalId}`);await expect(g.create()).rejects.toThrow(/disposition/);
});

it("R05b literature critique records current structural gaps and later stale evidence without scientific acceptance",async()=>{
 const f=await approvedDraftFixture(),d=await f.create();
 const c=await critiqueGovernedDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest});expect(c).toMatchObject({critique:{publicationReady:false,checks:expect.arrayContaining([expect.objectContaining({key:"current-evidence",status:"Pass"}),expect.objectContaining({key:"manuscript-coverage",status:"Needs action"})])}});
 expect(await critiqueGovernedDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).toMatchObject({replayed:true});
 await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw source consent"});
 const stale=await critiqueGovernedDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest});expect(stale).toMatchObject({replayed:false,critique:{checks:expect.arrayContaining([expect.objectContaining({key:"current-evidence",status:"Blocked"})])}});
});

import {savePublicationOutlet,inspectPublicationOutlet,listPublicationSections,inspectResearchProgress,inspectSubmissionPreflight,denySubmissionExport,createPublicationPackage,inspectPublicationPackage,reviewPublicationPackage,exportPublicationPackage} from "../server/governedPublicationRoutes";
import {proposeAnalysis,approveAnalysis,executeAnalysis,reviewAnalysis,revokeAnalysis,proposeResultWording,approveResultWording,createResultDraft,reviewResultDraft} from "../server/governedAnalysisRoutes";
import {BOOTSTRAP_METHOD} from "../lib/governedStatistics";
const outletInput={title:"Synthetic fixture outlet",type:"Journal",publisher:"Fixture publisher",sourceUrl:"https://www.nature.com/nature/for-authors",sourceDate:"2026-01-01",requiredSections:["Introduction","Results","Methods"],requirements:{articleType:"Synthetic test only",manuscriptWordLimit:10,abstractWordLimit:null,referenceStyle:null,aiPolicy:null,ethics:null,dataSharing:null,apc:null},confirmedReviewedSource:true,rationale:"Synthetic fixture metadata; no actual guideline verified."};
async function publicationFixture(includeResults=true,includeSynthesis=false){
 const f=await approvedDraftFixture({},includeSynthesis),d=await f.create();await reviewGovernedDraft(f.ctx,draftDecision(d));
 const selections=[{sectionId:"intro",kind:"Literature",draftId:d.draft.id,draftDigest:d.draftDigest}];
 let analysisId:string|undefined;
 if(includeResults){
  const p=f.store.docs.get("projects/p1")!;p.analysisPlans=[{id:"plan-results",title:"Synthetic fixture resampling",statisticalMethod:BOOTSTRAP_METHOD,bootstrapSimulation:{seed:7,replicates:100},outcomeVariable:"score",predictorVariables:["group"],significanceThreshold:.05,missingDataStrategy:"Complete cases",status:"Draft"}];
  if(includeSynthesis){
   (p.analysisPlans as any[])[0].researchQuestionId="q1";(p.analysisPlans as any[])[0].assumptions=["Independent supplied groups"];
   p.methodologyWorkspace={sourceMode:"Researcher Entered",reviewState:"Researcher Approved",researcherApproval:{approvedByUid:"owner",approvedAt:"2026-01-01"},fields:{...createBlankMethodologyFields(),design:"Planned synthetic comparison",populationOrDataSource:"Synthetic supplied fixture",analysisPlan:"Planned independent bootstrap"}};

  }
  const a=await proposeAnalysis(f.ctx,{planId:"plan-results",filename:"fixture.csv",csv:"score,group\n1,A\n2,A\n3,A\n4,B\n5,B\n6,B",dataKind:"Synthetic",confirmedDeidentified:true,rationale:"Synthetic fixture arbitrary score units"});
  analysisId=a.id;await approveAnalysis(f.ctx,{id:a.id,datasetHash:a.datasetHash,planHash:a.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Reviewed fixture data"});
  const executed=await executeAnalysis(f.ctx,{id:a.id});await reviewAnalysis(f.ctx,{id:a.id,resultHash:executed.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Reviewed exact numerical fixture"});
  const w=await proposeResultWording(f.ctx,{analysisId:a.id}),approval=await approveResultWording(f.ctx,{analysisId:a.id,wordingDigest:w.wordingDigest,resultHash:executed.resultHash,confirmedExactWording:true,confirmedOriginAndLimits:true,rationale:"Reviewed synthetic origin and resampling limits"});
  const aid=String((approval.approval as Record<string,unknown>).approvalId),r=await createResultDraft(f.ctx,{draftKey:"result-publication-fixture",sectionId:"results",approvalIds:[aid],parentDraftId:null,confirmedExactAssembly:true,expectedVersion:6,expectedRevision:5});
  await reviewResultDraft(f.ctx,{draftId:r.draft.id,draftDigest:r.draftDigest,confirmedExactDraft:true,decision:"Reviewed",rationale:"Reviewed exact synthetic draft provenance",expectedVersion:6,expectedRevision:5});selections.push({sectionId:"results",kind:"Results",draftId:r.draft.id,draftDigest:r.draftDigest});
  if(includeSynthesis){
   const ids={sectionId:"methods",questionId:"q1",analysisId:a.id},mp=await previewMethods(f.ctx,ids);
   const md=await createMethodsDraft(f.ctx,{...ids,inputDigest:mp.inputDigest,confirmedExactInputs:true,confirmedReportedNotPerformed:true,rationale:"Reviewed exact protocol input snapshot.",draftKey:"methods-synthesis-fixture",parentDraftId:null,expectedVersion:6,expectedRevision:5});
   await reviewMethodsDraft(f.ctx,{draftId:md.draft.id,draftDigest:md.draftDigest,confirmedExactDraft:true,decision:"Reviewed",rationale:"Reviewed exact planned protocol wording.",expectedVersion:6,expectedRevision:5});
   selections.push({sectionId:"methods",kind:"Methods",draftId:md.draft.id,draftDigest:md.draftDigest});
  }

 }
 const profile=await savePublicationOutlet(f.ctx,outletInput);
 const request={packageKey:"review-package-fixture",selections,profileId:profile.profile.id,confirmedDraftOnly:true,expectedVersion:6,expectedRevision:5};
 return {...f,d,analysisId,profile,packageRequest:request,createPackage:()=>createPublicationPackage(f.ctx,request)};
}
function packageDecision(pkg:{package:{id:string};packageDigest:string},decision="Reviewed"){return {packageId:pkg.package.id,packageDigest:pkg.packageDigest,confirmedExactPackage:true,confirmedNotReady:true,decision,rationale:"Reviewed exact draft package and blockers; not publication ready.",expectedVersion:6,expectedRevision:5};}
it("R06 builds reviewed literature+Results package, explicit blockers, safe markup and exact downloadable file hashes",async()=>{
 const f=await publicationFixture(),before=structuredClone(f.store.docs.get("projects/p1"));
 expect(f.profile.profile).toMatchObject({verifiedSource:false,authorConfirmed:true,sourceStatus:"Researcher-reported source; not independently verified"});
 expect(f.profile.profile.requirements.every(r=>r.state==="Unverified"||r.state==="Unavailable")).toBe(true);
 expect(await inspectPublicationOutlet(f.ctx,{profileId:f.profile.profile.id})).toMatchObject({profile:f.profile.profile});
 const heads=await listPublicationSections(f.ctx,{});expect(heads.sections).toMatchObject([{sectionId:"intro",head:{kind:"Literature"}},{sectionId:"results",head:{kind:"Results"}},{sectionId:"discussion",head:null}]);
 const pkg=await f.createPackage(),m=pkg.package.manifest;expect(m.publicationReady).toBe(false);expect(m.selectedSections).toHaveLength(2);expect(m.selectedSections[0].citations).toMatchObject([{doi:"10.1234/example",label:"S1"}]);
 expect(m.selectedSections[1].evidenceLinks).toMatchObject([{label:"A1",dataKind:"Synthetic",rawReplicateCount:100,rawReplicateDigest:expect.any(String)}]);
 expect(m.blockers.map(b=>b.key)).toEqual(expect.arrayContaining(["missing-section-discussion","outlet-unverified","reported-word-limit","synthetic-results","final-publication"]));expect(m.blockers.some(b=>b.detail.includes("Methods"))).toBe(true);
 const sortedJson=(value:any):any=>Array.isArray(value)?value.map(sortedJson):value&&typeof value==="object"?Object.fromEntries(Object.keys(value).sort().map(k=>[k,sortedJson(value[k])])):value;
 const markdown=pkg.package.markdown,manifest=JSON.stringify(sortedJson(m),null,2);expect(markdown).toContain("REVIEW PACKAGE ONLY");expect(markdown).toContain("DOI: 10.1234/example");expect(markdown).toContain("Synthetic input fixture only");expect(markdown).toContain("not additional collected observations");
 expect(manifest).not.toContain("exactPassage");expect(manifest).not.toContain("fileBase64");expect(manifest).not.toContain("replicateDifferences");expect(manifest).not.toContain("score,group");expect(manifest).not.toContain(f.content.split("\n\n")[0]);expect(markdown).not.toContain("score,group");
 expect(pkg.package.manifestSha256).toBe(createHash("sha256").update(manifest).digest("hex"));expect(pkg.package.manuscriptSha256).toBe(createHash("sha256").update(markdown).digest("hex"));expect(m.manuscriptSha256).toBe(pkg.package.manuscriptSha256);
 expect(await f.createPackage()).toMatchObject({replayed:true});
 const reordered=(v:any):any=>Array.isArray(v)?v.map(reordered):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).reverse().map(k=>[k,reordered(v[k])])):v;
 const pkgPath=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/publicationPackages/${pkg.package.id}`;f.store.docs.set(pkgPath,reordered(f.store.docs.get(pkgPath)));
 expect(await inspectPublicationPackage(f.ctx,{packageId:pkg.package.id})).toMatchObject({current:true});
 await expect(exportPublicationPackage(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest})).rejects.toThrow(/reviewed/);
 await expect(reviewPublicationPackage(f.ctx,{...packageDecision(pkg),confirmedNotReady:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 const review=await reviewPublicationPackage(f.ctx,packageDecision(pkg));expect(review.review).toMatchObject({publicationReady:false,decision:"Reviewed"});expect(await reviewPublicationPackage(f.ctx,packageDecision(pkg))).toMatchObject({replayed:true});
 const compliance=await inspectJournalCompliance(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest});
 expect(compliance.rows.find(x=>x.id==="manuscriptWordLimit")?.state).toBe("BLOCKER");expect(compliance.rows.find(x=>x.id==="canonical-sections")?.state).toBe("BLOCKER");expect(compliance.rows.find(x=>x.id==="outlet-source")?.state).toBe("NOT VERIFIED");
 await expect(inspectJournalCompliance(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest,wordCount:0})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 const exported=await exportPublicationPackage(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest});expect(exported.publicationReady).toBe(false);expect(exported.files.map(x=>x.filename)).toEqual(["manuscript-REVIEW-ONLY.md","manifest-REVIEW-ONLY.json"]);for(const file of exported.files)expect(createHash("sha256").update(file.content).digest("hex")).toBe(file.sha256);expect(JSON.parse(exported.files[1].content)).toEqual(m);expect(f.store.docs.get("projects/p1")).toEqual(before);
});
it("R06 refuses fake profile verification fields, placeholder source URL, wrong role/project, and unknown/null requirements remain held",async()=>{
 const f=await publicationFixture(false);
 await expect(savePublicationOutlet(f.ctx,{...outletInput,verifiedSource:true})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(savePublicationOutlet(f.ctx,{...outletInput,sourceUrl:"https://example.org/fake"})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(savePublicationOutlet(f.ctx,{...outletInput,sourceUrl:"https://user:pass@nature.com/"})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(createPublicationPackage({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},f.packageRequest)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 await expect(createPublicationPackage({...f.ctx,projectId:"other"},f.packageRequest)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 await expect(createPublicationPackage(f.ctx,{...f.packageRequest,selections:[{...f.packageRequest.selections[0],draftDigest:"0".repeat(64)}]})).rejects.toThrow(/latest reviewed/);
 await expect(createPublicationPackage(f.ctx,{...f.packageRequest,manuscript:"Fabricated"})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 const noOutlet=await createPublicationPackage(f.ctx,{...f.packageRequest,profileId:null});expect(noOutlet.package.manifest.blockers.some(b=>b.key==="outlet-missing")).toBe(true);
});
it("R06 replaced latest head and unreviewed new head cannot export or package older drafts; historical only",async()=>{
 const f=await publicationFixture(false),pkg=await f.createPackage();await reviewPublicationPackage(f.ctx,packageDecision(pkg));
 const newer=await createGovernedDraft(f.ctx,{...f.request,draftKey:"new-latest-revision",parentDraftId:f.d.draft.id});expect(newer.draft.id).not.toBe(f.d.draft.id);
 expect(await inspectPublicationPackage(f.ctx,{packageId:pkg.package.id})).toMatchObject({current:false,package:{id:pkg.package.id}});expect((await inspectPublicationPackage(f.ctx,{packageId:pkg.package.id})).package).not.toHaveProperty("markdown");
 await expect(exportPublicationPackage(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest})).rejects.toThrow(/latest reviewed/);
 await expect(createPublicationPackage(f.ctx,{...f.packageRequest,packageKey:"older-package"})).rejects.toThrow(/latest reviewed/);
 await expect(createPublicationPackage(f.ctx,{...f.packageRequest,packageKey:"unreviewed-package",selections:[{sectionId:"intro",kind:"Literature",draftId:newer.draft.id,draftDigest:newer.draftDigest}]})).rejects.toThrow(/latest reviewed/);
});
it("R06 stale revoked source, contradiction and revoked analysis prevent package current review/export",async()=>{
 const f=await publicationFixture(false),p=await f.createPackage();await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw source consent"});
 expect((await inspectPublicationPackage(f.ctx,{packageId:p.package.id})).current).toBe(false);await expect(reviewPublicationPackage(f.ctx,packageDecision(p))).rejects.toThrow(/revoked/);expect(await reviewPublicationPackage(f.ctx,packageDecision(p,"Hold"))).toMatchObject({review:{decision:"Hold",publicationReady:false}});
 const g=await publicationFixture(false),q=await g.createPackage();await reviewPublicationPackage(g.ctx,packageDecision(q));await proposeGovernedClaim(g.ctx,{...g.claimBody,proposalKey:"contradict-publication",expectedVersion:6,expectedRevision:5,evidenceLinks:[{...g.claimBody.evidenceLinks[0],relationship:"Contradicts"}]});await expect(exportPublicationPackage(g.ctx,{packageId:q.package.id,packageDigest:q.packageDigest})).rejects.toThrow(/contradiction/);
 const h=await publicationFixture(),r=await h.createPackage();await reviewPublicationPackage(h.ctx,packageDecision(r));(h.store.docs.get("projects/p1")!.analysisPlans as any[])[0].outcomeVariable="changed";await expect(exportPublicationPackage(h.ctx,{packageId:r.package.id,packageDigest:r.packageDigest})).rejects.toThrow(/changed/);
 const i=await publicationFixture(),s=await i.createPackage();await reviewPublicationPackage(i.ctx,packageDecision(s));await revokeAnalysis(i.ctx,{id:i.analysisId!,rationale:"Withdraw synthetic input approval"});await expect(exportPublicationPackage(i.ctx,{packageId:s.package.id,packageDigest:s.packageDigest})).rejects.toThrow(/nonrevoked/);
});

it("R18a missing analysis, official ethics, signoff and demo flags can never authorize submission; malformed/outsider denied",async()=>{
 const f=await publicationFixture(false),pkg=await f.createPackage(),body={packageId:pkg.package.id,packageDigest:pkg.packageDigest};
 await reviewPublicationPackage(f.ctx,packageDecision(pkg));
 const report=await inspectSubmissionPreflight(f.ctx,body);const by=Object.fromEntries(report.gates.map(g=>[g.category,g]));
 expect(report).toMatchObject({packageIdentityVerified:true,packageCurrent:false,publicationReady:false,submissionEnabled:false,releaseAuthorized:false,outlet:{state:"Blocked"}});
 expect(by["citation-validity"].state).toBe("Unknown");expect(by["analysis-approval"].state).toBe("Blocked");expect(by["applicable-ethics"].state).toBe("Blocked");expect(by["author-reviewer-signoff"].state).toBe("Blocked");
 const {reportDigest,...hashable}=report;expect(reportDigest).toBe(digest(hashable));expect(JSON.stringify(report)).not.toContain("exactPassage");expect(report).not.toHaveProperty("files");
 await expect(denySubmissionExport(f.ctx,body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
 await expect(inspectSubmissionPreflight(f.ctx,{...body,publicationReady:true})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(inspectSubmissionPreflight(f.ctx,{...body,packageDigest:"f".repeat(64)})).rejects.toThrow(/digest mismatch/);
 await expect(inspectSubmissionPreflight({...f.ctx,actor:{...f.ctx.actor,role:"Reviewer"}},body)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 const p=f.store.docs.get("projects/p1")!;p.isDemoProject=true;
 const contaminated=await inspectSubmissionPreflight(f.ctx,body);expect(contaminated.packageIdentityVerified).toBe(false);expect(contaminated.gates.find(g=>g.category==="demo-contamination")?.state).toBe("Blocked");expect(contaminated.publicationReady).toBe(false);
 await expect(denySubmissionExport(f.ctx,body)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});f.store.docs.get("projects/p1")!.isDemoProject=false;
 await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw source consent for preflight"});
 const revoked=await inspectSubmissionPreflight(f.ctx,body);expect(revoked.gates.find(g=>g.category==="citation-validity")?.state).toBe("Blocked");expect(revoked.publicationReady).toBe(false);
});

it("R06 legacy draft without authoritative latest head is never assumed current for packaging",async()=>{
 const f=await publicationFixture(false),headPath=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/manuscriptDraftHeads/${digest("intro")}`;
 f.store.docs.delete(headPath);expect((await listPublicationSections(f.ctx,{})).sections.find(s=>s.sectionId==="intro")?.head).toBeNull();
 await expect(f.createPackage()).rejects.toThrow(/latest reviewed/);
});

import {createBlankMethodologyFields} from "../lib/methodologyWorkspace";
import {previewMethods,createMethodsDraft,reviewMethodsDraft} from "../server/governedMethodsRoutes";
import {listSynthesisInputs,previewSynthesis,createSynthesisDraft,reviewSynthesisDraft,inspectSynthesisDraft} from "../server/governedSynthesisRoutes";
describe("governed downstream synthesis dependency chain",()=>{
 async function prepare(f:Awaited<ReturnType<typeof publicationFixture>>,kind:string){
  const inputs=await listSynthesisInputs(f.ctx,{kind});
  const selections=inputs.dependencies.map(x=>({sectionId:x.sectionId,excerptIndex:x.excerpts[0].index,excerptDigest:x.excerpts[0].digest}));
  const preview=await previewSynthesis(f.ctx,{kind,selections});
  const body={kind,selections,inputDigest:preview.inputDigest,authorChoice:preview.authorChoice,confirmedExactDraft:true,confirmedNoNewFindings:true,rationale:"Exact reviewed excerpt choices confirmed.",draftKey:"synthesis-"+kind+"-fixture",parentDraftId:null,expectedVersion:6,expectedRevision:5};
  return {inputs,selections,preview,body};
 }
 async function make(f:Awaited<ReturnType<typeof publicationFixture>>,kind:string){
  const p=await prepare(f,kind),d=await createSynthesisDraft(f.ctx,p.body);
  await reviewSynthesisDraft(f.ctx,{...draftDecision(d),rationale:"Exact downstream source wording separately reviewed."});
  return {...p,d};
 }
 it("blocks Abstract before all reviewed sections; exact three downstream receipts preserve source origin and all six ordered sections",async()=>{
  const f=await publicationFixture(true,true);
  await expect(listSynthesisInputs(f.ctx,{kind:"Abstract"})).rejects.toThrow(/Discussion/);
  const discussion=await make(f,"Discussion"),conclusion=await make(f,"Conclusion"),abstract=await make(f,"Abstract");
  for(const x of [discussion,conclusion,abstract]){
   expect(x.d.draft.assembly.origins.join(" ")).toContain("Synthetic input only");
   expect(x.d.draft.assembly.text).toContain("Author-selected");
   expect(x.d.draft.assembly.basis).toHaveLength(3);
   expect(JSON.stringify(x.d.draft)).not.toContain("replicateDifferences");
   for(const b of x.d.draft.assembly.blocks)expect(digest(b.exactText)).toBe(b.excerptDigest);
  }
  const picked=[...f.packageRequest.selections,...[discussion,conclusion,abstract].map(x=>({sectionId:x.d.draft.sectionId,kind:x.d.draft.kind,draftId:x.d.draft.id,draftDigest:x.d.draftDigest}))];
  const abstractOnly=await createPublicationPackage(f.ctx,{...f.packageRequest,selections:[picked.find(x=>x.kind==="Abstract")!],packageKey:"abstract-only-fixture"});
  expect(abstractOnly.package.manifest.blockers.some(x=>x.key==="synthetic-results")).toBe(true);
  const pkg=await createPublicationPackage(f.ctx,{...f.packageRequest,selections:picked,packageKey:"all-six-reviewed"});
  expect(pkg.package.manifest.selectedSections.map(x=>x.kind)).toEqual(["Abstract","Literature","Methods","Results","Discussion","Conclusion"]);
  expect(pkg.package.manifest.publicationReady).toBe(false);expect(JSON.stringify(pkg.package)).not.toContain("score,group");expect(JSON.stringify(pkg.package)).not.toContain("exactPassage");
  await reviewPublicationPackage(f.ctx,packageDecision(pkg));const output=await exportPublicationPackage(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest});expect(output.files).toHaveLength(2);expect(output.publicationReady).toBe(false);
  await revokeAnalysis(f.ctx,{id:f.analysisId!,rationale:"Withdraw exact analysis approval"});
  expect((await inspectSynthesisDraft(f.ctx,{draftId:abstract.d.draft.id})).current).toBe(false);
  await expect(exportPublicationPackage(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest})).rejects.toThrow();
 });
 it("rejects unrestricted author claims, fake excerpt, wrong role and recursive contradictory evidence",async()=>{
  const f=await publicationFixture(true,true),p=await prepare(f,"Discussion");
  await expect(createSynthesisDraft(f.ctx,{...p.body,authorChoice:"The study proves all treatments work"})).rejects.toThrow(/exact disclosed/);
  await expect(previewSynthesis(f.ctx,{kind:"Discussion",selections:[{...p.selections[0],excerptDigest:"a".repeat(64)},...p.selections.slice(1)]})).rejects.toThrow(/excerpt/);
  await expect(listSynthesisInputs({...f.ctx,actor:{...f.ctx.actor,role:"Viewer"}},{kind:"Discussion"})).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  const d=await make(f,"Discussion"),c=await make(f,"Conclusion");
  await proposeGovernedClaim(f.ctx,{...f.claimBody,proposalKey:"downstream-contradiction",expectedVersion:6,expectedRevision:5,evidenceLinks:[{...f.claimBody.evidenceLinks[0],relationship:"Contradicts"}]});
  expect((await inspectSynthesisDraft(f.ctx,{draftId:d.d.draft.id})).current).toBe(false);
  expect((await inspectSynthesisDraft(f.ctx,{draftId:c.d.draft.id})).current).toBe(false);
  await expect(listSynthesisInputs(f.ctx,{kind:"Abstract"})).rejects.toThrow(/contradiction/);
 });
});


import {proposeQualitative,approveQualitative,codeQualitative,reviewQualitative,revokeQualitative} from "../server/governedQualitativeRoutes";
import {previewQualitativeDraft,createQualitativeDraft,reviewQualitativeDraft} from "../server/governedQualitativeDraftRoutes";
it("R10b recursively resolves reviewed qualitative Methods/Findings through six-section literature-grounded package and blocks revoked coding",async()=>{
 const f=await approvedDraftFixture({},true,true),intro=await f.create();await reviewGovernedDraft(f.ctx,draftDecision(intro));
 const p=f.store.docs.get("projects/p1")!;p.methodologyWorkspace={sourceMode:"Researcher Entered",reviewState:"Researcher Approved",researcherApproval:{approvedByUid:"owner",approvedAt:"2026-01-01"},fields:{...createBlankMethodologyFields(),design:"Researcher-reported thematic workflow",populationOrDataSource:"Synthetic statements",analysisPlan:"Manual coding and negative case review"}};
 const v={expectedVersion:6,expectedRevision:5},corpus="Synthetic supportive description of irrigation.\nSynthetic conflicting observation of irrigation.";
 const q=await proposeQualitative(f.ctx,{questionId:"q1",parentId:null,filename:"synthetic.txt",corpus,dataKind:"Synthetic",confirmedLawfulAndDeidentified:true,provenance:"Synthetic fixture",method:"Human thematic reading",codes:[{label:"Description",definition:"Artificial description"}]});
 await approveQualitative(f.ctx,{id:q.receipt.id,corpusHash:q.receipt.corpusHash,planHash:q.receipt.planHash,confirmedExactInputs:true,confirmedRightsAndLimits:true,rationale:"Synthetic inputs reviewed."});
 const coding=await codeQualitative(f.ctx,{id:q.receipt.id,assignments:[{passageId:"p1",codeIds:["c1"]},{passageId:"p2",codeIds:["c1"]}],themes:[{label:"Fictional responses",interpretation:"Contrasting artificial descriptions.",supportingPassageIds:["p1"],negativePassageIds:["p2"],negativeCaseRationale:"Opposing fixture retained."}],reflexiveMemo:"Human reading of fictional material.",limitations:"No empirical findings.",confirmedHumanCoding:true});
 await reviewQualitative(f.ctx,{id:q.receipt.id,resultHash:coding.resultHash,decision:"Reviewed",confirmedExactCodingAndLimits:true,rationale:"Exact synthetic coding reviewed."});
 const picked=[{sectionId:"intro",kind:"Literature",draftId:intro.draft.id,draftDigest:intro.draftDigest}];
 for(const kind of ["Methods","Results"]){const ids={kind,sectionId:kind.toLowerCase(),receiptId:q.receipt.id},prev=await previewQualitativeDraft(f.ctx,ids),d=await createQualitativeDraft(f.ctx,{...ids,...v,inputDigest:prev.inputDigest,confirmedExactInputs:true,confirmedNoQuotesOrNewFindings:true,rationale:"Reviewed exact qualitative draft inputs.",draftKey:"qual-"+kind+"-fixture",parentDraftId:null});await reviewQualitativeDraft(f.ctx,{...v,draftId:d.draft.id,draftDigest:d.draftDigest,decision:"Reviewed",rationale:"Separate exact qualitative draft review.",confirmedExactDraft:true});picked.push({sectionId:d.draft.input.sectionId,kind,draftId:d.draft.id,draftDigest:d.draftDigest});}
 let abstractId="";
 for(const kind of ["Discussion","Conclusion","Abstract"]){const inputs=await listSynthesisInputs(f.ctx,{kind}),selections=inputs.dependencies.map(x=>({sectionId:x.sectionId,excerptIndex:x.excerpts[0].index,excerptDigest:x.excerpts[0].digest})),preview=await previewSynthesis(f.ctx,{kind,selections}),d=await createSynthesisDraft(f.ctx,{kind,selections,inputDigest:preview.inputDigest,authorChoice:preview.authorChoice,confirmedExactDraft:true,confirmedNoNewFindings:true,rationale:"Exact qualitative excerpt selection reviewed.",draftKey:"qual-synth-"+kind,parentDraftId:null,...v});await reviewSynthesisDraft(f.ctx,{...draftDecision(d),rationale:"Reviewed exact qualitative downstream draft."});picked.push({sectionId:d.draft.sectionId,kind,draftId:d.draft.id,draftDigest:d.draftDigest});abstractId=d.draft.id;expect(d.draft.assembly.origins.join(" ")).toContain("Synthetic corpus only");}
 const pkg=await createPublicationPackage(f.ctx,{packageKey:"qual-all-six-reviewed",selections:picked,profileId:null,confirmedDraftOnly:true,...v});expect(pkg.package.manifest.selectedSections.map(x=>x.kind)).toEqual(["Abstract","Literature","Methods","Results","Discussion","Conclusion"]);expect(pkg.package.manifest.publicationReady).toBe(false);expect(JSON.stringify(pkg.package)).not.toContain(corpus.split("\n")[0]);expect(pkg.package.manifest.blockers.some(x=>x.key==="synthetic-results")).toBe(true);
 await reviewPublicationPackage(f.ctx,packageDecision(pkg));expect((await exportPublicationPackage(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest})).publicationReady).toBe(false);
 await revokeQualitative(f.ctx,{id:q.receipt.id,rationale:"Synthetic correction"});expect((await inspectSynthesisDraft(f.ctx,{draftId:abstractId})).current).toBe(false);await expect(exportPublicationPackage(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest})).rejects.toThrow();
});

import {exportReviewFormats,listReviewExportOptions,inspectReviewExportJob,reviewZip,crc32,escapeReviewLatex} from "../server/governedReviewFormats";
import JSZip from "jszip";
import {saveDeclarations,inspectDeclarations,attestDeclarations,withdrawDeclarations} from "../server/governedDeclarationsRoutes";
import {assignSpecialistReview,inspectSpecialistReviewer,submitSpecialistReview,inspectSpecialistOwner,respondSpecialistReview,inspectSpecialistAvailability,inspectRevisionWorkspace,recordRevisionDecision} from "../server/governedSpecialistReviewRoutes";
it("R11a independently attributed scoped specialist review, exact provenance, owner response and re-review of genuinely changed package",async()=>{
 const f=await publicationFixture(true,true),p=f.store.docs.get("projects/p1")!;
 (p.members as Record<string,string>).reviewer="Reviewer";p.memberList=[{uid:"owner",email:"owner@example.org",role:"Owner"},{uid:"reviewer",email:"reviewer@example.invalid",role:"Reviewer"}];
 const reviewer={...f.ctx,actor:{uid:"reviewer",email:"reviewer@example.invalid",role:"Reviewer" as const}},outsider={...f.ctx,actor:{uid:"other",email:"other@example.invalid",role:"Reviewer" as const}};
 const incomplete=await f.createPackage();await reviewPublicationPackage(f.ctx,packageDecision(incomplete));
 const base={reviewerUid:"reviewer",previousAssignmentId:null,confirmedScopedPublicDisclosure:true,rationale:"Exact Public synthetic package scoped to existing reviewer."};
 await expect(assignSpecialistReview(f.ctx,{...base,packageId:incomplete.package.id,packageDigest:incomplete.packageDigest})).rejects.toThrow(/six canonical/);
 const picked=[...f.packageRequest.selections];
 for(const kind of ["Discussion","Conclusion","Abstract"]){const i=await listSynthesisInputs(f.ctx,{kind}),selections=i.dependencies.map(x=>({sectionId:x.sectionId,excerptIndex:x.excerpts[0].index,excerptDigest:x.excerpts[0].digest})),preview=await previewSynthesis(f.ctx,{kind,selections}),d=await createSynthesisDraft(f.ctx,{kind,selections,inputDigest:preview.inputDigest,authorChoice:preview.authorChoice,confirmedExactDraft:true,confirmedNoNewFindings:true,rationale:"Exact synthetic selected text.",draftKey:"specialist-"+kind,parentDraftId:null,expectedVersion:6,expectedRevision:5});await reviewSynthesisDraft(f.ctx,draftDecision(d));picked.push({sectionId:d.draft.sectionId,kind,draftId:d.draft.id,draftDigest:d.draftDigest});}
 const pkg=await createPublicationPackage(f.ctx,{...f.packageRequest,selections:picked,packageKey:"specialist-full-six"});await reviewPublicationPackage(f.ctx,packageDecision(pkg));
 const request={...base,packageId:pkg.package.id,packageDigest:pkg.packageDigest};
 const av=await inspectSpecialistAvailability(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest});expect(av.reviewers).toHaveLength(6);expect(av.reviewers.every(r=>r.status==="Reviewer Unavailable"&&!r.issues.length)).toBe(true);
 await expect(inspectSpecialistAvailability(reviewer,{packageId:pkg.package.id,packageDigest:pkg.packageDigest})).rejects.toThrow(/Owner/);
 await expect(inspectSpecialistAvailability(f.ctx,{packageId:pkg.package.id,packageDigest:"0".repeat(64)})).rejects.toThrow(/Current/);
 await expect(assignSpecialistReview(f.ctx,{...request,reviewerUid:"owner"})).rejects.toThrow(/Reviewer/);await expect(assignSpecialistReview(f.ctx,{...request,confirmedScopedPublicDisclosure:false})).rejects.toThrow();
 expect((await inspectSpecialistReviewer(reviewer,{assignmentId:null})).status).toBe("none");
 const a=await assignSpecialistReview(f.ctx,request);expect((await assignSpecialistReview(f.ctx,request)).replayed).toBe(true);
 await expect(inspectSpecialistReviewer(outsider,{assignmentId:a.assignment.id})).rejects.toThrow(/Reviewer/);await expect(inspectSpecialistReviewer(f.ctx,{assignmentId:a.assignment.id})).rejects.toThrow(/Reviewer/);
 const scoped=await inspectSpecialistReviewer(reviewer,{assignmentId:null});expect(scoped).toMatchObject({status:"ok",assignment:{id:a.assignment.id},publicationReady:false});
 expect(JSON.stringify(scoped)).not.toContain("score,group");expect(JSON.stringify(scoped)).not.toContain("exactPassage");
 const ref=(scoped as any).sectionRefs[0],checks=["Originality","Evidence","Methods","Analysis","Limitations","Compliance"].map(category=>{const q=category==="Limitations"?(scoped as any).sectionRefs.find((s:any)=>s.kind==="Conclusion"):ref;return {category,sectionId:q.sectionId,sectionTextSha256:q.textSha256,provenanceDigest:q.provenanceDigests[0],decision:category==="Originality"||category==="Compliance"?"Hold":["Methods","Limitations"].includes(category)?"Revise":"Pass",comment:"Specific synthetic section critique, scoped internal structural assessment."};});
 const structured=(q:any)=>({...q,issue:{severity:"Major",manuscriptLocation:q.sectionId,problem:q.comment,rationale:"Exact synthetic rationale for review.",evidenceOrResultIds:[q.provenanceDigest],suggestedCorrection:"Choose a clearer exact reviewed excerpt.",confidence:"Medium"}});
 const body={assignmentId:a.assignment.id,packageDigest:pkg.packageDigest,checks,confirmedIndependentHumanReview:true,confirmedNotPublicationReady:true};
 await expect(submitSpecialistReview(reviewer,{...body,checks:[{...checks[0],decision:"Pass"},...checks.slice(1)]})).rejects.toThrow(/not verified/);
 await expect(submitSpecialistReview(reviewer,{...body,checks:[{...checks[0],provenanceDigest:"forged"},...checks.slice(1)]})).rejects.toThrow(/provenance/);
 const issue={severity:"Major",manuscriptLocation:ref.sectionId,problem:"Exact synthetic issue.",rationale:"Exact synthetic rationale.",evidenceOrResultIds:[ref.provenanceDigests[0]],suggestedCorrection:"Obtain independent confirmation.",confidence:"Medium"};
 await expect(submitSpecialistReview(reviewer,{...body,checks:[{...checks[0],issue:{...issue,evidenceOrResultIds:["forged"]}},...checks.slice(1)]})).rejects.toThrow(/Structured issue/);
 const result=await submitSpecialistReview(reviewer,{...body,checks:[{...checks[0],issue},...checks.slice(1).map(q=>q.decision==="Revise"?structured(q):q)]});expect(result.review.checks[0].issue).toEqual(issue);expect(result.review).toMatchObject({reviewerUid:"reviewer",overall:"Hold",publicationReady:false,unresolved:["Originality","Methods","Limitations","Compliance"]});
 await expect(submitSpecialistReview(reviewer,body)).rejects.toThrow(/already exists/);
 const revisionScope={packageId:pkg.package.id,packageDigest:pkg.packageDigest};
 const rev=await inspectRevisionWorkspace(f.ctx,revisionScope),p0=rev.rows.find(x=>x.category==="Originality")!,methodFinding=rev.rows.find(x=>x.category==="Methods")!,limitFinding=rev.rows.find(x=>x.category==="Limitations")!;
 expect(rev.rows).toHaveLength(4);expect(p0.severity).toBe("P0");expect(p0.available).toEqual([]);expect(methodFinding.available).toContain("Accepted Risk");
 const decide=(scope:any,findingId:string,state:string)=>({...scope,findingId,state,rationale:"Exact synthetic documented researcher decision; no approval.",confirmedReviewOnly:true});
 await expect(recordRevisionDecision(reviewer,decide(revisionScope,methodFinding.id,"Accepted Risk"))).rejects.toThrow(/Owner/);
 await expect(recordRevisionDecision(f.ctx,decide(revisionScope,p0.id,"Rejected Suggestion"))).rejects.toThrow(/permitted/);
 await expect(recordRevisionDecision(f.ctx,decide(revisionScope,limitFinding.id,"Verified Resolved"))).rejects.toThrow(/permitted/);
 await recordRevisionDecision(f.ctx,decide(revisionScope,methodFinding.id,"Accepted Risk"));
 await expect(recordRevisionDecision(f.ctx,decide(revisionScope,methodFinding.id,"Rejected Suggestion"))).rejects.toThrow(/permitted/);
 expect((await inspectRevisionWorkspace(f.ctx,revisionScope)).rows.find(x=>x.id===methodFinding.id)?.recordedState).toBe("Accepted Risk");
 const inspect=await inspectSpecialistOwner(f.ctx,{assignmentId:a.assignment.id});expect(inspect.readiness.publicationReady).toBe(false);
 await expect(assignSpecialistReview(f.ctx,{...request,previousAssignmentId:a.assignment.id})).rejects.toThrow(/owner response/);
 await expect(respondSpecialistReview(f.ctx,{assignmentId:a.assignment.id,reviewDigest:result.reviewDigest,responses:[],confirmedNoAutoClosure:true})).rejects.toThrow(/every unresolved/);
 const responses=result.review.unresolved.map(category=>({category,action:"Will revise",comment:"Synthetic reviewer issue acknowledged; no closure yet."}));
 const response=await respondSpecialistReview(f.ctx,{assignmentId:a.assignment.id,reviewDigest:result.reviewDigest,responses,confirmedNoAutoClosure:true});expect(response.response.issuesClosed).toBe(false);
 await expect(assignSpecialistReview(f.ctx,{...request,previousAssignmentId:a.assignment.id})).rejects.toThrow(/genuinely changed/);
 const extended=Object.fromEntries(OUTLET_REQUIREMENT_FIELDS.map(field=>[field,({...outletInput.requirements,abstractWordLimit:100000,referenceLimit:0,figureLimit:0,tableLimit:0,referenceStyle:"IEEE",aiPolicy:"Synthetic policy disclosure required",dataSharing:"Synthetic data availability required"} as any)[field]??null]));
 const earlier=await listReviewExportOptions(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest});
 for(const kind of ["Conclusion","Abstract"]){const i=await listSynthesisInputs(f.ctx,{kind}),selections=i.dependencies.map((x,idx)=>{const e=idx===0&&x.excerpts.length>1?x.excerpts[1]:x.excerpts[0];return {sectionId:x.sectionId,excerptIndex:e.index,excerptDigest:e.digest};}),preview=await previewSynthesis(f.ctx,{kind,selections}),d=await createSynthesisDraft(f.ctx,{kind,selections,inputDigest:preview.inputDigest,authorChoice:preview.authorChoice,confirmedExactDraft:true,confirmedNoNewFindings:true,rationale:"Changed exact reviewed excerpt for synthetic revision.",draftKey:"specialist-revised-"+kind,parentDraftId:preview.latestHead!.draftId,expectedVersion:6,expectedRevision:5});await reviewSynthesisDraft(f.ctx,draftDecision(d));const at=picked.findIndex(x=>x.kind===kind);picked[at]={sectionId:d.draft.sectionId,kind,draftId:d.draft.id,draftDigest:d.draftDigest};}
 const profile=await savePublicationOutlet(f.ctx,{...outletInput,publisher:"Revised fixture publisher",requirements:extended}),newPkg=await createPublicationPackage(f.ctx,{...f.packageRequest,selections:picked,profileId:profile.profile.id,packageKey:"specialist-new-package"});await reviewPublicationPackage(f.ctx,packageDecision(newPkg));
 const next=await assignSpecialistReview(f.ctx,{...request,packageId:newPkg.package.id,packageDigest:newPkg.packageDigest,previousAssignmentId:a.assignment.id});
 await expect(inspectSpecialistReviewer(reviewer,{assignmentId:a.assignment.id})).rejects.toThrow(/superseded/);
 expect(await inspectSpecialistReviewer(reviewer,{assignmentId:null})).toMatchObject({assignment:{id:next.assignment.id},previous:{assignmentId:a.assignment.id,response:{issuesClosed:false}}});
 const newScope={packageId:newPkg.package.id,packageDigest:newPkg.packageDigest};
 const priorFinding=(await inspectRevisionWorkspace(f.ctx,newScope)).rows.find(x=>x.id===limitFinding.id)!;
 expect(priorFinding.revisionEvidence?.sectionTextSha256).not.toBe(limitFinding.sectionTextSha256);
 expect(priorFinding.available).toContain("Addressed—Needs Recheck");expect((await inspectRevisionWorkspace(f.ctx,newScope)).rows.find(x=>x.id===methodFinding.id)?.historicalDecisions[0].state).toBe("Accepted Risk");
 await recordRevisionDecision(f.ctx,decide(newScope,limitFinding.id,"Addressed—Needs Recheck"));
 await expect(recordRevisionDecision(f.ctx,decide(newScope,limitFinding.id,"Verified Resolved"))).rejects.toThrow(/permitted/);
 const newReview=await inspectSpecialistReviewer(reviewer,{assignmentId:next.assignment.id}),newChecks=checks.map(q=>{const r=(newReview as any).sectionRefs.find((s:any)=>s.sectionId===q.sectionId);return {...q,sectionTextSha256:r.textSha256,provenanceDigest:r.provenanceDigests[0],decision:q.category==="Limitations"?"Pass":q.decision};});
 const reReview=await submitSpecialistReview(reviewer,{...body,checks:newChecks,assignmentId:next.assignment.id,packageDigest:newPkg.packageDigest});expect(reReview.review.overall).toBe("Hold");
 await recordRevisionDecision(f.ctx,decide(newScope,limitFinding.id,"Verified Resolved"));
 expect((await inspectRevisionWorkspace(f.ctx,newScope)).rows.find(x=>x.id===limitFinding.id)?.recordedState).toBe("Verified Resolved");
 await expect(inspectRevisionWorkspace(f.ctx,revisionScope)).rejects.toThrow();

 const liveAuthors=f.store.docs.get("projects/p1")!;(liveAuthors.members as Record<string,string>).coauthor="Co-author";(liveAuthors.memberList as any[]).push({uid:"coauthor",email:"coauthor@example.invalid",role:"Co-author"});
 const coauthor={...f.ctx,actor:{uid:"coauthor",email:"coauthor@example.invalid",role:"Co-author" as const,emailVerified:true}},authorInput={packageId:newPkg.package.id,packageDigest:newPkg.packageDigest,priorDigest:null,authors:[{uid:"owner",publicationName:"Synthetic Owner",contribution:"Fixture study design",affiliation:"Synthetic affiliation",orcid:null,correspondingAuthor:true,creditRoles:["Conceptualization"]},{uid:"coauthor",publicationName:"Synthetic Coauthor",contribution:"Fixture data review",affiliation:"Other synthetic affiliation",orcid:null,correspondingAuthor:false,creditRoles:["Validation"]}],declarations:["Conflicts","Funding","Data availability","AI disclosure","Ethics","Consent"].map(category=>({category,state:"Unknown",rationale:"Unknown for synthetic fixture; no independent verification.",sectionId:null,sectionSha256:null})),confirmedPublicScope:true,confirmedReportedOnly:true};
 await expect(saveDeclarations(coauthor,authorInput)).rejects.toThrow(/Owner/);
 await expect(saveDeclarations(f.ctx,{...authorInput,authors:[...authorInput.authors,{uid:"reviewer",publicationName:"Synthetic Reviewer",contribution:"Not eligible author",affiliation:null,orcid:null,correspondingAuthor:false,creditRoles:[]}]})).rejects.toThrow(/eligible author/);
 await expect(saveDeclarations(f.ctx,{...authorInput,declarations:authorInput.declarations.map(x=>({...x,sectionId:"fake",sectionSha256:"f".repeat(64)}))})).rejects.toThrow(/accessible/);
 await expect(saveDeclarations(f.ctx,{...authorInput,authors:[{...authorInput.authors[0],orcid:"0000-0000-0000-0002"},authorInput.authors[1]]})).rejects.toThrow(/formal author profile/);
 await expect(saveDeclarations(f.ctx,{...authorInput,authors:[{...authorInput.authors[0],creditRoles:["Invented role"]},authorInput.authors[1]]})).rejects.toThrow(/formal author profile/);
 await expect(saveDeclarations({...f.ctx,actor:{...f.ctx.actor,emailVerified:false}},authorInput)).rejects.toThrow(/Verified authenticated account/);
 const declaration=await saveDeclarations(f.ctx,authorInput),attest={declarationDigest:declaration.declarationDigest,decision:"Reviewed",personalConflict:"No conflicts reported in synthetic fixture.",rationale:"Personally reviewed exact synthetic declaration.",confirmedOwnIdentity:true,confirmedReviewOnly:true};
 await expect(attestDeclarations(f.ctx,{...attest,actorUid:"coauthor"})).rejects.toThrow(/proxy/);
 await expect(inspectDeclarations(reviewer,{})).rejects.toThrow(/author role/);
 await expect(attestDeclarations({...coauthor,actor:{...coauthor.actor,emailVerified:false}},attest)).rejects.toThrow(/Verified authenticated account/);
 const personal=await attestDeclarations(f.ctx,attest);expect(personal.attestation).toMatchObject({actorUid:"owner",manuscriptSha256:declaration.declaration.manuscriptSha256,authorProfileDigest:digest(declaration.declaration.authors[0]),identityBasis:"Verified Firebase account; personal reported review only"});expect(await inspectDeclarations(coauthor,{})).toMatchObject({allAuthorsAttested:false,publicationReady:false});
 await attestDeclarations(coauthor,attest);expect(await inspectDeclarations(f.ctx,{})).toMatchObject({allAuthorsAttested:true,publicationReady:false});
 const exportInput={packageId:newPkg.package.id,packageDigest:newPkg.packageDigest};
 const eb={...exportInput,priorDigest:null,applicability:"Required",scope:"Primary human participants or identifiable records",rationale:"Synthetic test of required ethics; no official clearance.",committeeName:"Synthetic reported committee",institution:"Synthetic reported institution",approvalId:null,approvalDate:null,consentStatus:"Unknown",waiverStatus:"Unknown",waiverReference:null,registrationId:null,protocolId:null,privacyRationale:"Synthetic fixture only; no real participant material.",confirmedExactPackage:true,confirmedReportedOnly:true,confirmedNoPrimaryOrIdentifiableData:false};
 await expect(saveEthicsScope(f.ctx,{...eb,applicability:"Not applicable",scope:"Public secondary literature only",consentStatus:"Not applicable",waiverStatus:"Not applicable",confirmedNoPrimaryOrIdentifiableData:true})).rejects.toThrow(/Not applicable requires/);
 const ev=await saveEthicsScope(f.ctx,eb);expect(ev.receipt).toMatchObject({officialEthicsVerified:false,approvalId:null,publicationReady:false});
 expect((await inspectSubmissionPreflight(f.ctx,exportInput)).gates.find(g=>g.category==="applicable-ethics")).toMatchObject({state:"Blocked"});
 await withdrawEthicsScope(f.ctx,{receiptDigest:ev.receiptDigest,rationale:"Reported required scope withdrawn.",confirmedWithdrawal:true});expect(await inspectEthicsScope(f.ctx,{})).toMatchObject({status:"withdrawn"});
 const layoutPolicy=await inspectReviewLayoutPolicy(f.ctx,exportInput);
 expect(layoutPolicy.sections).toHaveLength(6);expect(layoutPolicy.rows).toHaveLength(11);expect(layoutPolicy.rows.every(r=>["Unverified","Unavailable"].includes(r.requirementState))).toBe(true);expect(layoutPolicy.source?.verifiedSource).toBe(false);
 const layoutChoice={spacing:2,sectionOrder:layoutPolicy.sections.map(x=>x.id).reverse(),titleMetadata:"Include reported authors",styleId:"ieee"},layoutBody={...exportInput,choice:layoutChoice,rationale:"Synthetic researcher explicitly selects custom review layout.",confirmedReviewOnly:true};
 await expect(exportReviewLayout(coauthor,layoutBody)).rejects.toThrow();
 await expect(exportReviewLayout(f.ctx,{...layoutBody,choice:{...layoutChoice,sectionOrder:["forged",...layoutChoice.sectionOrder.slice(1)]}})).rejects.toThrow(/exact six/i);
 await expect(exportReviewLayout(f.ctx,{...layoutBody,choice:{...layoutChoice,titleMetadata:"Blinded"}})).rejects.toThrow(/bounded/);
 await expect(exportReviewLayout(f.ctx,{...layoutBody,rationale:""})).rejects.toThrow(/rationale/);
 const layout=await exportReviewLayout(f.ctx,layoutBody);expect(layout.receiptDigest).toBe(digest(layout.receipt));expect(layout.receipt.officialOutletVerified).toBe(false);expect(layout.receipt.anonymityVerified).toBe(false);expect(layout.receipt.choice).toEqual(layoutChoice);expect(layout.receipt.style?.status).toBe("Rendered review-only CSL");
 const layoutBytes=Buffer.from(layout.file.contentBase64,"base64");expect(createHash("sha256").update(layoutBytes).digest("hex")).toBe(layout.file.sha256);
 const layoutZip=await JSZip.loadAsync(layoutBytes,{checkCRC32:true});const layoutXml=await layoutZip.file("word/document.xml")!.async("string");expect(layoutXml).toContain('w:line="480"');expect(layoutXml).toContain("Synthetic Owner");expect(layoutXml).toContain("Synthetic affiliation");expect(layoutXml).not.toContain("coauthor@example.invalid");expect(layoutXml).toContain("NOT VERIFIED");expect(layoutXml).toContain("not a blinded");expect(layoutXml).toContain("Explicit CSL citation");
 const positions=layout.receipt.sectionHashes.map(x=>layoutXml.indexOf(x.textSha256));expect(positions.every((v,i)=>v>0&&(!i||v>positions[i-1]))).toBe(true);
 const omitted=await exportReviewLayout(f.ctx,{...layoutBody,choice:{...layoutChoice,spacing:1.5,titleMetadata:"Omit",styleId:null}});const omittedXml=await (await JSZip.loadAsync(Buffer.from(omitted.file.contentBase64,"base64"),{checkCRC32:true})).file("word/document.xml")!.async("string");expect(omittedXml).toContain('w:line="360"');expect(omittedXml).not.toContain("Synthetic Owner");expect(omittedXml).toContain("anonymity is NOT established");
 const jc=await inspectJournalCompliance(f.ctx,exportInput),jr=(id:string)=>jc.rows.find(x=>x.id===id)!;
 expect(jr("referenceLimit").state).toBe("BLOCKER");expect(jr("abstractWordLimit").state).toBe("WARNING");expect(jr("figureLimit").observed).toBe("0 explicitly selected reviewed figure files");expect(jr("outlet-source").state).toBe("NOT VERIFIED");expect(jc.officialOutletVerified).toBe(false);
 const pf=await inspectSubmissionPreflight(f.ctx,exportInput);expect(pf.packageCurrent).toBe(true);expect(pf.gates.find(g=>g.category==="citation-validity")?.state).toBe("Current review evidence");expect(pf.gates.find(g=>g.category==="analysis-approval")?.state).toBe("Current review evidence");expect(pf.gates.find(g=>g.category==="author-reviewer-signoff")?.state).toBe("Blocked");expect(pf.gates.find(g=>g.category==="applicable-ethics")?.state).toBe("Blocked");expect(pf.gates.find(g=>g.category==="demo-contamination")?.state).toBe("Blocked");expect(pf.publicationReady).toBe(false);

 const binary=await exportReviewFormats(f.ctx,exportInput);expect(binary.publicationReady).toBe(false);
 const zipFile=binary.files.find(x=>x.filename.endsWith(".zip"))!,zip=await JSZip.loadAsync(Buffer.from(zipFile.contentBase64,"base64"),{checkCRC32:true});
 expect(Object.keys(zip.files).sort()).toEqual(binary.files.filter(x=>!x.filename.endsWith(".zip")).map(x=>x.filename).sort());
 const index=JSON.parse(await zip.file("archive-manifest-REVIEW-ONLY.json")!.async("string"));
 expect(index).toMatchObject({exportId:binary.exportJob.exportId,projectId:"p1",manuscriptVersion:newPkg.package.projectVersion,targetOutlet:{id:profile.profile.id,version:1,verifiedSource:false},selectedArtifactIds:[]});expect(index.gateSnapshot).toHaveLength(5);
 const receipt=await inspectReviewExportJob(f.ctx,{exportId:binary.exportJob.exportId});expect(receipt).toMatchObject({historicalOnly:true,publicationReady:false,jobDigest:binary.exportJob.jobDigest,job:{archive:{sha256:zipFile.sha256,size:zipFile.size},deliveryConfirmed:false}});
 expect(receipt.jobDigest).toBe(digest(receipt.job));expect(JSON.stringify(receipt)).not.toContain("contentBase64");expect(receipt.job.archiveManifest.sha256).toBe(binary.files.find(x=>x.filename==="archive-manifest-REVIEW-ONLY.json")!.sha256);
 expect(zip.file("results-provenance-REVIEW-ONLY.json")).toBeNull();expect(zip.file("cover-letter-REVIEW-ONLY.md")).toBeNull();
 const checklist=JSON.parse(await zip.file("review-checklist-REVIEW-ONLY.json")!.async("string"));expect(checklist.preflight.reportDigest).toBe(index.preflightReportDigest);expect(checklist.journalCompliance.rows.find((r:any)=>r.id==="referenceLimit").state).toBe("BLOCKER");const {reportDigest,...reportBody}=checklist.journalCompliance;expect(reportDigest).toBe(digest(reportBody));expect(checklist.publicationReady).toBe(false);
 const ai=JSON.parse(await zip.file("ai-disclosure-REVIEW-ONLY.json")!.async("string"));expect(ai.authorReported.state).toBe("Unknown");expect(ai.ledgerCompleteness).toContain("Unknown");
 const integrity=JSON.parse(await zip.file("integrity-report-REVIEW-ONLY.json")!.async("string"));expect(integrity.reportDigest).toBe(index.preflightReportDigest);expect(integrity.publicationReady).toBe(false);
 const opts=await listReviewExportOptions(f.ctx,exportInput);expect(opts.options).toHaveLength(1);expect(opts.visual?.reviewed).toBe(false);const id=opts.options[0].id;expect(opts.availability.map(x=>[x.kind,x.state])).toEqual([["Reviewed Results provenance supplement","Eligible"],["Scientific table and figure","Needs review"],["Cover letter","Needs review"],["Optional Literature Review","Unavailable"]]);expect(opts.availability.filter(x=>x.state!=="Eligible").every(x=>!x.filenames.length)).toBe(true);
 const cover=opts.cover!;expect(cover.reviewed).toBe(false);expect(cover.file.sha256).toBe(createHash("sha256").update(cover.content).digest("hex"));expect(cover.content).toContain("NOT FOR SUBMISSION");expect(cover.content).toContain(profile.profile.title);expect(cover.content).not.toContain("coauthor@example.invalid");expect(createFactualCoverText("<b>Title</b>","[Outlet]")).not.toContain("<b>");
 const cb={...exportInput,artifactId:cover.id,artifactDigest:cover.artifactDigest,confirmedExact:true,decision:"Reviewed",rationale:"Checked exact factual unsigned cover draft; no submission authorized."};
 await expect(exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[cover.id]})).rejects.toThrow(/outside/);
 await expect(reviewFactualCover(coauthor,cb)).rejects.toThrow();
 await expect(reviewFactualCover(f.ctx,{...cb,artifactDigest:"0".repeat(64)})).rejects.toThrow(/exact/);
 const cr=await reviewFactualCover(f.ctx,cb);expect(cr.publicationReady).toBe(false);
 await expect(reviewFactualCover(f.ctx,cb)).rejects.toThrow(/already recorded/);
 expect((await listReviewExportOptions(f.ctx,exportInput)).options.some(x=>x.id===cover.id)).toBe(true);
 const coverComp=await inspectJournalCompliance(f.ctx,{...exportInput,selectedArtifactIds:[cover.id]});expect(coverComp.selectedArtifactIds).toEqual([cover.id]);expect(coverComp.publicationReady).toBe(false);

 const vis=opts.visual!;expect(vis.summary.dataKind).toContain("Synthetic");
 await expect(exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[vis.id]})).rejects.toThrow(/outside/);
 const vb={...exportInput,artifactId:vis.id,artifactDigest:vis.artifactDigest,confirmedExact:true,decision:"Reviewed",rationale:"Checked exact synthetic estimates and confidence interval."};
 await expect(reviewComparisonVisuals(coauthor,vb)).rejects.toThrow();
 await expect(reviewComparisonVisuals(f.ctx,{...vb,artifactDigest:"f".repeat(64)})).rejects.toThrow();
 await reviewComparisonVisuals(f.ctx,vb);
 const vc=await inspectJournalCompliance(f.ctx,{...exportInput,selectedArtifactIds:[vis.id]});expect(vc.rows.find(x=>x.id==="figureLimit")?.state).toBe("BLOCKER");expect(vc.rows.find(x=>x.id==="tableLimit")?.state).toBe("BLOCKER");
 const vo=await listReviewExportOptions(f.ctx,exportInput);expect(vo.options.some(x=>x.id===vis.id)).toBe(true);
 const va=await exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[vis.id,id]});for(const f of vis.files){const item=va.files.find(x=>x.filename===f.filename)!;expect(item.sha256).toBe(f.sha256);expect(item.size).toBe(f.size);}
 expect(va.files.some(x=>x.filename===cover.file.filename)).toBe(false);
 const all=await exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[vis.id,id,cover.id]});
 const allZip=await JSZip.loadAsync(Buffer.from(all.files.find(f=>f.filename.endsWith(".zip"))!.contentBase64,"base64"),{checkCRC32:true});
 expect(Object.keys(allZip.files)).toHaveLength(19);const coverBytes=await allZip.file(cover.file.filename)!.async("nodebuffer");expect(coverBytes.toString()).toBe(cover.content);expect(createHash("sha256").update(coverBytes).digest("hex")).toBe(cover.file.sha256);
 const aiManifest=JSON.parse(await allZip.file("archive-manifest-REVIEW-ONLY.json")!.async("string"));
 expect(aiManifest.selectedArtifactBindings.find((x:any)=>x.file?.filename===cover.file.filename)).toMatchObject({packageDigest:newPkg.packageDigest,reviewReceiptDigest:cr.receiptDigest,outlet:{verifiedSource:false},file:cover.file});expect(aiManifest.publicationReady).toBe(false);
 for(const info of aiManifest.files){const bytes=await allZip.file(info.filename)!.async("nodebuffer");expect(bytes.length).toBe(info.size);expect(createHash("sha256").update(bytes).digest("hex")).toBe(info.sha256);}

 await reviewFactualCover(f.ctx,{...cb,decision:"Withdraw"});await expect(exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[cover.id]})).rejects.toThrow(/outside/);await expect(inspectJournalCompliance(f.ctx,{...exportInput,selectedArtifactIds:[cover.id]})).rejects.toThrow(/withdrawn/);expect((await listReviewExportOptions(f.ctx,exportInput)).cover?.withdrawn).toBe(true);

 await reviewComparisonVisuals(f.ctx,{...vb,decision:"Withdraw"});await expect(inspectJournalCompliance(f.ctx,{...exportInput,selectedArtifactIds:[vis.id]})).rejects.toThrow(/stale|withdrawn/);await expect(exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[vis.id]})).rejects.toThrow(/outside/);
 const selected=await exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[id]});const selectedZip=await JSZip.loadAsync(Buffer.from(selected.files.find(x=>x.filename.endsWith(".zip"))!.contentBase64,"base64"),{checkCRC32:true});
 const si=JSON.parse(await selectedZip.file("archive-manifest-REVIEW-ONLY.json")!.async("string")),sr=JSON.parse(await selectedZip.file("results-provenance-REVIEW-ONLY.json")!.async("string"));expect(si.selectedArtifactIds).toEqual([id]);expect(sr.artifactId).toBe(id);expect(sr.binding.packageDigest).toBe(newPkg.packageDigest);expect(sr.binding.evidenceDigest).toBe(digest(sr.links));expect(JSON.stringify(sr)).not.toContain("score,group");expect(selected.exportJob.exportId).not.toBe(binary.exportJob.exportId);expect(si.optionalArtifactAvailability.filter((r:any)=>r.state==="Withdrawn").map((r:any)=>r.kind)).toEqual(["Scientific table and figure","Cover letter"]);expect(si.omissions.filter((r:any)=>r.reason.startsWith("Withdrawn")).length).toBe(2);
 await expect(listReviewExportOptions(f.ctx,{packageId:pkg.package.id,packageDigest:pkg.packageDigest})).rejects.toThrow();await expect(exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[earlier.options[0].id]})).rejects.toThrow(/outside/);await expect(exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:["reviewresults-"+"f".repeat(48)]})).rejects.toThrow(/absent|outside/);await expect(exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[id,id]})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(inspectReviewExportJob(coauthor,{exportId:binary.exportJob.exportId})).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 const jp=[...f.store.docs.keys()].find(k=>k.endsWith("/reviewExportJobs/"+binary.exportJob.exportId))!,savedJob=f.store.docs.get(jp)!;f.store.docs.set(jp,{...savedJob,job:{...(savedJob.job as object),publicationReady:true}});await expect(inspectReviewExportJob(f.ctx,{exportId:binary.exportJob.exportId})).rejects.toThrow(/invalid/);f.store.docs.set(jp,savedJob);

 for(const info of index.files){const bytes=await zip.file(info.filename)!.async("nodebuffer");expect(bytes.length).toBe(info.size);expect(createHash("sha256").update(bytes).digest("hex")).toBe(info.sha256);}
 const gov=JSON.parse(await zip.file("governance-REVIEW-ONLY.json")!.async("string"));
 expect(gov.declarations.allAuthorsAttested).toBe(true);expect(gov.declarations.authorMetadataComplete).toBe(true);expect(gov.declarations.authors[0]).toMatchObject({affiliation:"Synthetic affiliation",orcid:null,correspondingAuthor:true,creditRoles:["Conceptualization"],identityVerified:true});expect(gov.specialist.reviews[0].overall).toBe("Hold");expect(JSON.stringify(gov)).not.toContain("Specific synthetic section critique");
 expect(JSON.stringify(gov)).not.toContain("coauthor@example.invalid");
 const doc=await JSZip.loadAsync(await zip.file("manuscript-REVIEW-ONLY.docx")!.async("nodebuffer"),{checkCRC32:true});
 const xml=await doc.file("word/document.xml")!.async("string");expect(xml).toContain("REVIEW ONLY");expect(xml).toContain("10.1234/example");expect(xml).not.toContain("score,group");
 expect(await zip.file("references-REVIEW-ONLY.bib")!.async("string")).toContain("10.1234/example");
 expect(await zip.file("manuscript-REVIEW-ONLY.tex")!.async("string")).toContain("\\bibliography{references-REVIEW-ONLY}");
 expect(index.formatValidation.jats).toEqual({structure:"Structural Check Passed",schema:"Validator Not Configured",publicationReady:false});
 expect(index.formatValidation.pdf.status).toBe("Generated review-only PDF");
 expect(index.formatValidation.pdf.pageCount).toBeGreaterThan(0);
 const pdf=await zip.file("manuscript-REVIEW-ONLY.pdf")!.async("nodebuffer");expect(pdf.subarray(0,5).toString()).toBe("%PDF-");expect(pdf.length).toBeGreaterThan(1000);
 const ris=await zip.file("references-REVIEW-ONLY.ris")!.async("string");expect(ris).toContain("TY  - GEN");expect(ris).toContain("DO  - 10.1234/example");
 const csl=JSON.parse(await zip.file("references-CSL-REVIEW-ONLY.json")!.async("string"));expect(csl).toHaveLength(1);expect(csl[0]).toMatchObject({type:"document",DOI:"10.1234/example"});expect(csl[0].author[0]).toHaveProperty("literal");
 const jats=await zip.file("manuscript-REVIEW-ONLY.xml")!.async("string");const parsed=new DOMParser().parseFromString(jats,"application/xml");
 expect(parsed.querySelector("parsererror")).toBeNull();expect(parsed.querySelectorAll("p[content-type='reviewed-section-text']")).toHaveLength(6);
 expect(parsed.querySelector("pub-id")?.textContent).toBe("10.1234/example");expect(jats).not.toContain("score,group");expect(jats).not.toContain("<!DOCTYPE");expect(jats).toContain("Schema Validator Not Configured");
 await expect(exportReviewFormats(coauthor,exportInput)).rejects.toThrow(/owner/);
 await expect(exportReviewFormats(f.ctx,{...exportInput,packageDigest:"f".repeat(64)})).rejects.toThrow(/current|Current/);
 const packagePath=[...f.store.docs.keys()].find(k=>k.endsWith("/publicationPackages/"+newPkg.package.id))!;
 const original=f.store.docs.get(packagePath)!;f.store.docs.set(packagePath,{...original,package:{...(original.package as object),markdown:"Client tampered manuscript"}});
 await expect(exportReviewFormats(f.ctx,exportInput)).rejects.toThrow(/corrupted/);f.store.docs.set(packagePath,original);
 await withdrawDeclarations(coauthor,{declarationDigest:declaration.declarationDigest,rationale:"Withdraw synthetic personal attestation.",confirmedWithdrawal:true});
 expect(await inspectDeclarations(f.ctx,{})).toMatchObject({allAuthorsAttested:false,publicationReady:false});
 const revised=await saveDeclarations(f.ctx,{...authorInput,priorDigest:declaration.declarationDigest});
 await expect(attestDeclarations(coauthor,attest)).rejects.toThrow(/version changed/);expect(await inspectDeclarations(coauthor,{})).toMatchObject({declarationDigest:revised.declarationDigest,allAuthorsAttested:false});
 (f.store.docs.get("projects/p1")!.members as Record<string,string>).coauthor="Viewer";await expect(inspectDeclarations(coauthor,{})).rejects.toThrow(/role/);
 let live=f.store.docs.get("projects/p1")!;live.dataSensitivity="Confidential";await expect(inspectSpecialistReviewer(reviewer,{assignmentId:next.assignment.id})).rejects.toThrow(/Public/);
 live=f.store.docs.get("projects/p1")!;live.dataSensitivity="Public";(live.members as Record<string,string>).reviewer="Viewer";
 await expect(inspectSpecialistReviewer(reviewer,{assignmentId:next.assignment.id})).rejects.toThrow(/Reviewer/);
 expect((await inspectSpecialistOwner(f.ctx,{assignmentId:next.assignment.id})).current).toBe(false);
 live=f.store.docs.get("projects/p1")!;(live.members as Record<string,string>).reviewer="Reviewer";

 await revokeAnalysis(f.ctx,{id:f.analysisId!,rationale:"Withdraw synthetic analysis"});await expect(exportReviewLayout(f.ctx,layoutBody)).rejects.toThrow();await expect(inspectSpecialistReviewer(reviewer,{assignmentId:next.assignment.id})).rejects.toThrow();
 expect((await inspectSpecialistOwner(f.ctx,{assignmentId:next.assignment.id})).current).toBe(false);
 expect(await inspectDeclarations(f.ctx,{})).toMatchObject({status:"stale",publicationReady:false});
 await expect(exportReviewFormats(f.ctx,exportInput)).rejects.toThrow();
 await expect(exportReviewFormats(f.ctx,{...exportInput,selectedArtifactIds:[id]})).rejects.toThrow();
 expect(await inspectReviewExportJob(f.ctx,{exportId:binary.exportJob.exportId})).toMatchObject({historicalOnly:true,publicationReady:false});
 const stale=await inspectSubmissionPreflight(f.ctx,exportInput);expect(stale.packageCurrent).toBe(false);expect(stale.gates.find(g=>g.category==="analysis-approval")?.state).toBe("Blocked");expect(stale.publicationReady).toBe(false);
// This single fixture exercises 188 lines of cryptographic provenance, PDF/DOCX/ZIP
 // generation and revision gates; retain every assertion with a bounded slow-CI allowance.
},60000);

it("R44a exhausts all eight eligible Results, comparison and cover selections against actual archive bytes",async()=>{
 const f=await publicationFixture(true,true),picked=[...f.packageRequest.selections];const project=f.store.docs.get("projects/p1")!;project.memberList=[{uid:"owner",email:"owner@example.org",role:"Owner"}];
 for(const kind of ["Discussion","Conclusion","Abstract"]){const i=await listSynthesisInputs(f.ctx,{kind}),selections=i.dependencies.map(x=>({sectionId:x.sectionId,excerptIndex:x.excerpts[0].index,excerptDigest:x.excerpts[0].digest})),preview=await previewSynthesis(f.ctx,{kind,selections}),d=await createSynthesisDraft(f.ctx,{kind,selections,inputDigest:preview.inputDigest,authorChoice:preview.authorChoice,confirmedExactDraft:true,confirmedNoNewFindings:true,rationale:"Exact synthetic selected text for archive matrix.",draftKey:"archive-matrix-"+kind,parentDraftId:null,expectedVersion:6,expectedRevision:5});await reviewSynthesisDraft(f.ctx,draftDecision(d));picked.push({sectionId:d.draft.sectionId,kind,draftId:d.draft.id,draftDigest:d.draftDigest});}
 const profile=await savePublicationOutlet(f.ctx,outletInput),pkg=await createPublicationPackage(f.ctx,{...f.packageRequest,selections:picked,profileId:profile.profile.id,packageKey:"archive-matrix-six"});await reviewPublicationPackage(f.ctx,packageDecision(pkg));const input={packageId:pkg.package.id,packageDigest:pkg.packageDigest},opts=await listReviewExportOptions(f.ctx,input),cover=opts.cover!,vis=opts.visual!,id=opts.options[0].id;
 expect(cover.reviewed).toBe(false);expect(vis.reviewed).toBe(false);
 await reviewFactualCover(f.ctx,{...input,artifactId:cover.id,artifactDigest:cover.artifactDigest,confirmedExact:true,decision:"Reviewed",rationale:"Exact synthetic factual unsigned cover reviewed."});await reviewComparisonVisuals(f.ctx,{...input,artifactId:vis.id,artifactDigest:vis.artifactDigest,confirmedExact:true,decision:"Reviewed",rationale:"Exact synthetic comparison and digest reviewed."});
 for(let mask=0;mask<8;mask++){const candidates=[{id,names:["results-provenance-REVIEW-ONLY.json"]},{id:vis.id,names:vis.files.map(x=>x.filename)},{id:cover.id,names:[cover.file.filename]}],chosen=candidates.filter((_,i)=>mask&(1<<i)),out=await exportReviewFormats(f.ctx,{...input,selectedArtifactIds:chosen.map(x=>x.id)}),z=await JSZip.loadAsync(Buffer.from(out.files.find(x=>x.filename.endsWith(".zip"))!.contentBase64,"base64"),{checkCRC32:true}),ix=JSON.parse(await z.file("archive-manifest-REVIEW-ONLY.json")!.async("string"));expect(ix.selectedArtifactIds).toEqual(chosen.map(x=>x.id));expect(ix.optionalArtifactAvailability.filter((r:any)=>r.selected).map((r:any)=>r.id)).toEqual(chosen.map(x=>x.id));expect(Object.keys(z.files).sort()).toEqual([...ix.files.map((f:any)=>f.filename),"archive-manifest-REVIEW-ONLY.json"].sort());for(const c of candidates)for(const name of c.names)expect(!!z.file(name)).toBe(chosen.includes(c));for(const f of ix.files){const b=await z.file(f.filename)!.async("nodebuffer");expect(b.length).toBeGreaterThan(0);expect(b.length).toBe(f.size);expect(createHash("sha256").update(b).digest("hex")).toBe(f.sha256);}expect(ix.publicationReady).toBe(false);}
},15000);

it("review format ZIP rejects unsafe names and duplicates; CRC known vector and LaTeX escaping",()=>{expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);const f={filename:"../unsafe.txt",mime:"text/plain",bytes:Buffer.from("x")};expect(()=>reviewZip([f])).toThrow(/Unsafe/);const safe={...f,filename:"safe.txt"};expect(()=>reviewZip([safe,safe])).toThrow(/duplicate/);expect(escapeReviewLatex("\\input{evil}%")).toBe("\\textbackslash{}input\\{evil\\}\\%");});


it("semantic query indexes exact current registry-approved chunks across model swaps; rejects no configuration, outsider and revocation",async()=>{
 const f=await approvedRegistryFixture(),indexed=await uploadGovernedLiteratureDocument(f.ctx,f.payload);
 const query={...f.request,documentIds:[indexed.document.documentId],query:"water supply to plants",limit:5,confirmedLocalProcessing:true};
 const model={providerId:"fixture-only",modelId:"synthetic-vector-fixture",modelVersion:"v1",dimension:3,kind:"Scientific" as const,config:{transport:"loopback-v1" as const,inputMode:"query-document" as const,metric:"cosine" as const}};
 const embed=vi.fn(async(texts:readonly string[],mode:"query"|"document")=>texts.map(t=>mode==="query"||/irrigation/i.test(t)?[1,0,0]:[0,1,0]));
 const adapter={model,embed};
 await expect(queryGovernedSemanticEvidence(f.ctx,query,null)).rejects.toThrow(/Not Configured/);
 await expect(queryGovernedSemanticEvidence({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},query,adapter)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 expect(embed).not.toHaveBeenCalled();
 const a=await queryGovernedSemanticEvidence(f.ctx,query,adapter);expect(a.method).toBe("Local embedding cosine similarity");expect(a.results[0]).toMatchObject({sourceId:f.id,documentHash:indexed.document.documentHash,verification:"Needs Review",score:1});
 const stored=()=>[...f.store.docs.keys()].filter(x=>x.includes("/semanticEmbeddings/"));
 const count=stored().length;expect(count).toBeGreaterThan(0);expect(embed).toHaveBeenCalledTimes(2);
 const at=()=>[...f.store.docs.entries()].filter(([k])=>k.includes("/aiEmbeddingAttempts/")),events=()=>[...f.store.docs.entries()].filter(([k])=>k.includes("/aiEmbeddingEvents/"));expect(at()).toHaveLength(2);expect(events()).toHaveLength(2);expect(JSON.stringify(at())).not.toContain(query.query);expect(JSON.stringify(events())).not.toContain("Irrigation improves");
 const ix=f.store.docs.get(stored()[0])! as any;expect(ix.payload.gateway.traceId).toBeTruthy();const eventKey="projects/p1/aiEmbeddingEvents/"+ix.payload.gateway.traceId,original=f.store.docs.get(eventKey)!;f.store.docs.delete(eventKey);await expect(queryGovernedSemanticEvidence(f.ctx,query,adapter)).rejects.toThrow(/provenance invalid/);expect(embed).toHaveBeenCalledTimes(2);f.store.docs.set(eventKey,original);

 const b=await queryGovernedSemanticEvidence(f.ctx,query,adapter);expect(b.results).toEqual(a.results);expect(embed).toHaveBeenCalledTimes(3);expect(stored()).toHaveLength(count);
 await expect(queryGovernedSemanticEvidence(f.ctx,{...query,modelKey:"0".repeat(64)},adapter)).rejects.toThrow(/Not Configured/);expect(embed).toHaveBeenCalledTimes(3);
 const explicit=await queryGovernedSemanticEvidence(f.ctx,{...query,modelKey:a.modelKey},adapter);expect(explicit.results).toEqual(a.results);expect(embed).toHaveBeenCalledTimes(4);
 const c=await queryGovernedSemanticEvidence(f.ctx,query,{model:{...model,modelVersion:"v2"},embed});expect(c.modelKey).not.toEqual(a.modelKey);expect(c.results).toEqual(a.results);expect(stored()).toHaveLength(count*2);
 await revokePersistedLiteraturePlan(f.ctx,{...f.request,reason:"Withdraw semantic source consent"});await expect(queryGovernedSemanticEvidence(f.ctx,query,adapter)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
});

it("filters immutable publication year, reported design and current registry without using file date; returns exact approved evidence ID only",async()=>{
 const f=await approvedRegistryFixture(),indexed=await uploadGovernedLiteratureDocument(f.ctx,f.payload);
 const query={...f.request,documentIds:[indexed.document.documentId],query:"crop irrigation",limit:5};
 const first=await queryGovernedLiteratureEvidence(f.ctx,{...query,filters:{yearFrom:2024,yearTo:2024,sourceVerification:"Registry verified",sourceIds:[f.id]}});
 const hit=first.results[0];expect(hit).toMatchObject({publicationYear:2024,studyDesign:null,studyDesignBasis:"Not recorded",sourceVerification:"Registry verified",verification:"Needs Review",evidenceStatus:"Not approved"});
 expect(hit).not.toHaveProperty("evidenceId");
 for(const filters of [{yearFrom:2026},{studyDesign:"randomized trial"},{sourceVerification:"Not currently verified"},{sourceIds:["other"]}]){
  expect(await queryGovernedLiteratureEvidence(f.ctx,{...query,filters})).toMatchObject({status:"No Results",excludedDocumentCount:1,results:[]});
 }
 const current=f.store.docs.get("projects/p1")!;f.store.docs.set("projects/p1",{...current,sources:(current.sources as any[]).map(x=>({...x,studyDesign:"Randomized trial"}))});
 const design=await queryGovernedLiteratureEvidence(f.ctx,{...query,filters:{studyDesign:"randomized trial"}});expect(design.results[0]).toMatchObject({studyDesign:"Randomized trial",studyDesignBasis:"Researcher reported"});
 await expect(queryGovernedLiteratureEvidence(f.ctx,{...query,filters:{yearFrom:2025,yearTo:2024}})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(queryGovernedLiteratureEvidence(f.ctx,{...query,filters:{dateFrom:"2025-01-01"}})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await reviewGovernedLiteraturePassage(f.ctx,{...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,decision:"Relevant",rationale:"Reviewed exact fixture passage"});
 const approved=await approveGovernedPassageEvidence(f.ctx,{...f.request,documentId:indexed.document.documentId,chunkId:hit.chunkId,expectedDocumentHash:hit.documentHash,expectedChunkHash:hit.chunkHash,confirmedExactPassage:true,rationale:"Exact source passage confirmed",expectedVersion:3,expectedRevision:2});
 const found=await queryGovernedLiteratureEvidence(f.ctx,query);expect(found.results[0]).toMatchObject({evidenceId:approved.evidence.evidenceId,evidenceStatus:"Current exact approval",verification:"Researcher Verified",chunkHash:hit.chunkHash,sourceLocation:hit.sourceLocation});
 const mock=vi.fn(async()=>new Response("unavailable",{status:503}));await checkGovernedSourceRegistry(f.ctx,checkInput(f,"newer-check-fixture"),mock as unknown as typeof fetch);
 const historical=await queryGovernedLiteratureEvidence(f.ctx,{...query,filters:{sourceVerification:"Not currently verified"}});expect(historical.results[0]).toMatchObject({evidenceStatus:"Historical approval; current proof unavailable",verification:"Needs Review"});
 expect(historical.results[0]).not.toHaveProperty("evidenceId");
});

it("R16a reports only current reviewed manuscript sections and never publication readiness; revoked dependency loses progress",async()=>{
 const f=await publicationFixture(),before=await inspectResearchProgress(f.ctx,{});
 expect(before).toMatchObject({status:"ok",reviewed:2,total:6,publicationReady:false,sourceRecords:1});
 expect(before.sections.find(s=>s.kind==="Literature")).toMatchObject({status:"Current reviewed"});
 expect(before.sections.find(s=>s.kind==="Results")).toMatchObject({status:"Current reviewed"});
 expect(before.sections.find(s=>s.kind==="Methods")).not.toMatchObject({status:"Current reviewed"});
 await expect(inspectResearchProgress(f.ctx,{reviewed:6})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(inspectResearchProgress({...f.ctx,actor:{...f.ctx.actor,role:"Reviewer"}},{})).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 await expect(inspectResearchProgress({...f.ctx,projectId:"other"},{})).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw source consent"});
 const after=await inspectResearchProgress(f.ctx,{});expect(after.reviewed).toBe(1);expect(after.sections.find(s=>s.kind==="Literature")).toMatchObject({status:"Hold — review or dependency required"});
 await revokeAnalysis(f.ctx,{id:f.analysisId!,rationale:"Withdraw result approval"});
 const final=await inspectResearchProgress(f.ctx,{});expect(final.reviewed).toBe(0);expect(final.publicationReady).toBe(false);
});

it("R32a recovered exact reported guideline excerpt: literal value, immutable source, hold and no raw quote in package",async()=>{
 const f=await publicationFixture(false),input={...outletInput,sourceExcerpts:[{field:"manuscriptWordLimit",quote:"Synthetic fixture wording: maximum 10 words."}],confirmedPublicExcerpts:true};
 const q=await savePublicationOutlet(f.ctx,input);expect(q.profile.version).toBe(2);expect(q.profile.id).not.toBe(f.profile.profile.id);const e=q.profile.sourceExcerpts![0];expect(e).toMatchObject({quoteSha256:createHash("sha256").update(input.sourceExcerpts[0].quote).digest("hex"),valueDigest:digest(10),sourceUrl:input.sourceUrl,sourceDate:input.sourceDate});expect(q.profile.verifiedSource).toBe(false);
 expect(await savePublicationOutlet(f.ctx,input)).toMatchObject({replayed:true});expect(await inspectPublicationOutlet(f.ctx,{profileId:q.profile.id})).toMatchObject({profile:q.profile});
 for(const sourceExcerpts of [[{field:"manuscriptWordLimit",quote:"Synthetic maximum 100 words."}],[{field:"manuscriptWordLimit",quote:"Synthetic maximum 10.5 words."}],[{field:"abstractWordLimit",quote:"Unknown 10 words."}],[...input.sourceExcerpts,...input.sourceExcerpts]])await expect(savePublicationOutlet(f.ctx,{...input,sourceExcerpts})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(savePublicationOutlet(f.ctx,{...input,confirmedPublicExcerpts:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});await expect(inspectPublicationOutlet({...f.ctx,actor:{...f.ctx.actor,role:"Reviewer"}},{profileId:q.profile.id})).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 const pkg=await createPublicationPackage(f.ctx,{...f.packageRequest,profileId:q.profile.id});expect(pkg.package.manifest.outlet).toMatchObject({verifiedSource:false,sourceExcerptBindings:[{field:e.field,quoteSha256:e.quoteSha256,valueDigest:e.valueDigest}]});expect(JSON.stringify(pkg.package.manifest)).not.toContain(e.quote);
 const path=`workflowOrchestrationProjects/${digest(f.ctx.projectId)}/publicationOutletProfiles/${q.profile.id}`;const changed=structuredClone(f.store.docs.get(path)) as any;changed.profile.sourceExcerpts[0].quote="Changed 10 words";changed.profileDigest=digest(changed.profile);f.store.docs.set(path,changed);await expect(inspectPublicationOutlet(f.ctx,{profileId:q.profile.id})).rejects.toThrow(/excerpt binding/i);
});

import {compareEditorialCopy,previewEditorialCopy,proposeEditorialCopy,inspectEditorialCopy,decideEditorialCopy,exportEditorialCopy} from "../server/governedEditorialRoutes";
it("R33a editorial comparer catches unsupported new fact, same-word reorder, changed numeric labels, uncertainty deletion and paragraph rearrangement",()=>{
 const before="A may not increase 10 points [S1].\n\nB was 10 points [A1].";
 expect(compareEditorialCopy(before,"A may not increase\n10 points [S1].\n\nB was 10 points [A1].")).toMatchObject({factChange:false,sourceMutation:false,paragraphCount:2});
 for(const bad of ["A may increase not 10 points [S1].\n\nB was 10 points [A1].",before.replace("may ",""),before.replace("10 points","10 kg"),before.replace("[S1]","[A1]"),before.split("\n\n").reverse().join("\n\n"),before+" New unsupported finding.",before.replace("\n\n","\n")])expect(()=>compareEditorialCopy(before,bad)).toThrow(/Unsupported edit/);
});
it("R33a owner current exact literary, Methods and Results editorial review only; stale source, forbidden candidate, review/withdrawal and export gates",async()=>{
 const f=await publicationFixture(true,true),before=structuredClone(f.store.docs.get("projects/p1"));
 const intro=await previewEditorialCopy(f.ctx,{sectionId:"intro"}),methods=await previewEditorialCopy(f.ctx,{sectionId:"methods"}),result=await previewEditorialCopy(f.ctx,{sectionId:"results"});
 expect([intro.binding.kind,methods.binding.kind,result.binding.kind]).toEqual(["Literature","Methods","Results"]);expect(result.comparison.factChange).toBe(false);
 const body={sectionId:"intro",draftDigest:intro.binding.draftDigest,reviewDigest:intro.binding.reviewDigest,candidateText:intro.candidateText,confirmedExactSource:true,rationale:"Review-only fixture formatting."};
 await expect(proposeEditorialCopy(f.ctx,{...body,candidateText:body.candidateText+" Invented finding."})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});
 await expect(proposeEditorialCopy(f.ctx,{...body,reviewDigest:"0".repeat(64)})).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
 await expect(previewEditorialCopy({...f.ctx,actor:{...f.ctx.actor,role:"Reviewer"}},{sectionId:"intro"})).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 const p=await proposeEditorialCopy(f.ctx,body);expect(p.proposal).toMatchObject({sourceMutation:false,publicationReady:false});expect(await proposeEditorialCopy(f.ctx,body)).toMatchObject({replayed:true});
 const id=String(p.proposal.id),req={proposalId:id,proposalDigest:p.proposalDigest};expect(await inspectEditorialCopy(f.ctx,{proposalId:id})).toMatchObject({current:true,sourceText:intro.sourceText});await expect(exportEditorialCopy(f.ctx,req)).rejects.toThrow(/reviewed Public/);
 const rv={...req,decision:"Reviewed",confirmedExactCopy:true,rationale:"Checked exact original wording and review copy."};await decideEditorialCopy(f.ctx,rv);expect(await decideEditorialCopy(f.ctx,rv)).toMatchObject({replayed:true});
 const file=await exportEditorialCopy(f.ctx,req);expect(file.file.sha256).toBe(createHash("sha256").update(file.file.content).digest("hex"));expect(file.file.content).toContain(body.candidateText);expect(f.store.docs.get("projects/p1")).toEqual(before);
 await decideEditorialCopy(f.ctx,{...rv,decision:"Withdraw",rationale:"Withdraw this review-only copy."});await expect(exportEditorialCopy(f.ctx,req)).rejects.toThrow(/reviewed Public/);
 const other=await proposeEditorialCopy(f.ctx,{...body,rationale:"A separate current formatting test."});await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw exact source for test"});
 const stale=await inspectEditorialCopy(f.ctx,{proposalId:String(other.proposal.id)});expect(stale).toMatchObject({current:false,status:"historical"});expect(stale).not.toHaveProperty("sourceText");expect(stale).not.toHaveProperty("proposal");
});

import {OPTIONAL_LITERATURE_REVIEW_ID,optionalLiteratureReviewSection} from "../lib/optionalLiteratureReview";
import {withdrawOptionalLiteratureReview,currentOptionalLiteratureSupplement} from "../server/literatureRetrievalRoutes";
it("R33b distinct optional reviewed literature uses exact section claims; current supplement has no raw passages, no canonical mutation, withdrawal and stale source block",async()=>{
 const f=await approvedDraftFixture(),d=await f.create();await reviewGovernedDraft(f.ctx,draftDecision(d));const initial=structuredClone(f.store.docs.get("projects/p1")!.sections),slot=OPTIONAL_LITERATURE_REVIEW_ID;
 const pkg={id:"review-package-fixture",packageDigest:"a".repeat(64),manifest:{selectedSections:[{sectionId:"intro"}]}};
 const supplement=()=>f.store.transaction(t=>currentOptionalLiteratureSupplement(f.ctx,t,pkg));expect(await supplement()).toBeNull();
 const request={...f.request,sectionId:slot,draftKey:"optional-literature-first"};await expect(createGovernedDraft(f.ctx,request)).rejects.toThrow(/exact section/);
 const p=await proposeGovernedClaim(f.ctx,{...f.claimBody,proposalKey:"optional-review-claim",manuscriptSection:"Literature Review",claimText:"The reviewed synthetic source concerns crop irrigation.",expectedVersion:6,expectedRevision:5});
 const approved=await decideGovernedClaim(f.ctx,decideBody(p.proposal.proposalId,"Approve",6,5)),aid=String((approved.disposition as any).claimId);expect(aid).not.toBe(f.claimId);
 const body={...request,claimIds:[aid],expectedVersion:7,expectedRevision:6},lr=await createGovernedDraft(f.ctx,body);expect(lr.draft).toMatchObject({sectionId:slot,sectionTitle:"Literature Review",claimIds:[aid],state:"Draft only"});expect(await supplement()).toBeNull();
 await expect(reviewGovernedDraft({...f.ctx,actor:{...f.ctx.actor,role:"Reviewer"}}, {...draftDecision(lr),expectedVersion:7,expectedRevision:6})).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
 await reviewGovernedDraft(f.ctx,{...draftDecision(lr),expectedVersion:7,expectedRevision:6});const s=await supplement();expect(s).toMatchObject({filename:"literature-review-REVIEW-ONLY.json",text:lr.draft.text,binding:{sectionId:slot,draftId:lr.draft.id,draftDigest:lr.draftDigest},citations:[{label:"S1",doi:"10.1234/example"}]});expect(s?.spans[0].directEvidence).toHaveLength(1);expect(s?.spans[0].contextEvidence).toHaveLength(1);expect(JSON.stringify(s)).not.toContain('"exactPassage"');expect(f.store.docs.get("projects/p1")!.sections).toEqual(initial);expect((await listPublicationSections(f.ctx,{})).sections.some(x=>x.sectionId===slot)).toBe(false);expect((await inspectGovernedDraft(f.ctx,{draftId:d.draft.id})).current).toBe(true);
 const w={draftId:lr.draft.id,draftDigest:lr.draftDigest,confirmedWithdraw:true,rationale:"Withdraw exact optional review."};await expect(withdrawOptionalLiteratureReview(f.ctx,{...w,confirmedWithdraw:false})).rejects.toMatchObject({code:"INVALID_OPERATION_REQUEST"});await withdrawOptionalLiteratureReview(f.ctx,w);expect(await withdrawOptionalLiteratureReview(f.ctx,w)).toMatchObject({replayed:true});expect(await supplement()).toBeNull();await expect(exportGovernedDraft(f.ctx,{draftId:lr.draft.id,draftDigest:lr.draftDigest})).rejects.toThrow(/withdrawn/i);expect(await inspectGovernedDraft(f.ctx,{draftId:lr.draft.id})).toMatchObject({current:false,withdrawn:true});
 const next=await createGovernedDraft(f.ctx,{...body,draftKey:"optional-review-revision",parentDraftId:lr.draft.id});await reviewGovernedDraft(f.ctx,{...draftDecision(next),expectedVersion:7,expectedRevision:6});expect((await supplement())?.binding.draftId).toBe(next.draft.id);
 await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw source consent"});expect(await supplement()).toBeNull();
});
it("R33b optional reserved slot refuses client collision and ambiguous distinct saved section",()=>{const v=optionalLiteratureReviewSection([])!;expect(v.id).toBe(OPTIONAL_LITERATURE_REVIEW_ID);expect(optionalLiteratureReviewSection([v])).toBeNull();const real={...v,id:"existing"};expect(optionalLiteratureReviewSection([real])).toEqual(real);expect(optionalLiteratureReviewSection([real,{...real,id:"other"}])).toBeNull();});

it("R33b complete canonical review format cannot substitute distinct Literature Review for Introduction",async()=>{const {hasCanonicalSixReviewSections}=await import("../server/governedPublicationRoutes"),sections=[{kind:"Literature",title:"Introduction"},...(["Abstract","Methods","Results","Discussion","Conclusion"].map(x=>({kind:x,title:x})))];expect(hasCanonicalSixReviewSections(sections)).toBe(true);expect(hasCanonicalSixReviewSections([{kind:"Literature",title:"Literature Review"},...sections.slice(1)])).toBe(false);expect(hasCanonicalSixReviewSections([...sections,{kind:"Literature",title:"Literature Review"}])).toBe(false);});

it("R51a registered synthesis exact reviewed links, separate immutable review, recovery and conflicting/stale/forged fail closed",async()=>{
 const f=await approvedDraftFixture(),ids={claimIds:[f.claimId]},preview=await previewLiteratureSynthesis(f.ctx,ids);
 expect(preview.run).toBeNull();
 const request={...ids,expectedInputDigest:preview.inputDigest,confirmedExactSynthesis:true,rationale:"Explicit synthetic relationship table review."};
 await expect(executeLiteratureSynthesis(f.ctx,{...request,confirmedExactSynthesis:false})).rejects.toThrow(/confirmation/);
 const saved=await executeLiteratureSynthesis(f.ctx,request);expect(saved.run.output).toMatchObject({scientificApproval:false,claimMutation:false,providerCalls:0,themes:[{claimId:f.claimId,Supports:[{evidenceId:f.claimBody.evidenceLinks[0].evidenceId}],Contradicts:[],Contextual:[expect.any(Object)]}]});
 expect(saved.run.review).toBeNull();expect((await executeLiteratureSynthesis(f.ctx,request)).replayed).toBe(true);expect((await previewLiteratureSynthesis(f.ctx,ids)).run).toEqual(saved.run);
 await expect(executeLiteratureSynthesis(f.ctx,{...request,rationale:"Changed confirmed scope rationale."})).rejects.toThrow(/conflict|identity|different/i);
 const rev={...ids,expectedInputDigest:preview.inputDigest,operationId:saved.run.operationId,confirmedExactSynthesisReview:true,decision:"Reviewed",rationale:"Separately reviewed exact table limitations."};
 expect((await reviewLiteratureSynthesis(f.ctx,rev)).review).toMatchObject({decision:"Reviewed",scientificApproval:false});
 expect((await reviewLiteratureSynthesis(f.ctx,rev)).replayed).toBe(true);await expect(reviewLiteratureSynthesis(f.ctx,{...rev,decision:"Hold"})).rejects.toThrow(/conflicting/);
 await expect(previewLiteratureSynthesis(f.ctx,{claimIds:["claim-"+"0".repeat(48)]})).rejects.toThrow(/approved claim/);
 await proposeGovernedClaim(f.ctx,{...f.claimBody,proposalKey:"r51a-contradiction",expectedVersion:6,expectedRevision:5,evidenceLinks:[{...f.claimBody.evidenceLinks[0],relationship:"Contradicts"}]});
 await expect(previewLiteratureSynthesis(f.ctx,ids)).rejects.toThrow(/contradiction/);await expect(reviewLiteratureSynthesis(f.ctx,rev)).rejects.toThrow(/contradiction/);
});
