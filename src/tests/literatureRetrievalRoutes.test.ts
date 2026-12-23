import { jsPDF } from "jspdf";
import { createHash } from "node:crypto";
import { hashPrivilegedState } from "../server/trustedTransitions";
import type { ProjectState } from "../types";
import { describe, expect, it, vi } from "vitest";
import { approvePersistedLiteraturePlan, executePersistedLiteratureRetrieval, revokePersistedLiteraturePlan, inspectPersistedLiteratureWorkflow, recordLiteratureDisposition, importReviewedLiterature, uploadGovernedLiteratureDocument, inspectGovernedLiteratureDocument, queryGovernedLiteratureEvidence, reviewGovernedLiteraturePassage, proposePublicLiteraturePlan } from "../server/literatureRetrievalRoutes";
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
async function fixture() {
  const store = new Store();
  const projectId = "p1";
  const actor = { uid: "owner", email: "owner@example.org", role: "Owner" as const };
  const ctx = { projectId, actor, store };
  const project = { id: projectId, ownerUid: actor.uid, members: { owner: "Owner", collaborator: "Co-author" }, dataSensitivity:"Public", discipline:"Agronomy", projectType:"Systematic review", researchQuestions:[{id:"q1",question:"What is the crop response to irrigation?",isApproved:true,approvalDate:"2026-01-01",dataSensitivity:"Public"}] };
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
  const integrity={digest:hashPrivilegedState(sealed as unknown as ProjectState),revision:1};
  f.store.docs.set("projects/p1",{...sealed,trustedTransitionIntegrity:integrity});
  await f.approve();
  await executePersistedLiteratureRetrieval(f.ctx,f.request,{allowedTools:{Crossref:async()=>({results:[]}),OpenAlex:async()=>({results:[]})}});
  expect(await recordLiteratureDisposition(f.ctx,{...f.request,selectedSourceIds:[],rationale:"No eligible metadata"})).toMatchObject({importAllowed:false,status:"reviewed"});
  const persisted=f.store.docs.get("projects/p1")!;
  expect(persisted.sources).toEqual(sealed.sources);
  expect(persisted.trustedTransitionIntegrity).toEqual(integrity);
  expect(hashPrivilegedState(persisted as unknown as ProjectState)).toBe(integrity.digest);
});

async function importFixture(sealed=false){
  const f=await fixture();
  const state={...f.project,version:1,sources:[],ethicsInfo:{approvalRequired:false,consentObtained:false},claims:[],authors:[],datasets:[],analysisOutputs:[],sections:[],submissionState:"Draft"};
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

async function corpusFixture(){
  const f=await importFixture();await f.review();await importReviewedLiterature(f.ctx,f.body);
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
  await expect(queryGovernedLiteratureEvidence({...f.ctx,projectId:"other"},query)).rejects.toMatchObject({code:"PREREQUISITES_BLOCKED"});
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
