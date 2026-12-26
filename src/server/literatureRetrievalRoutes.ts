import {runLiteratureScreeningAgent} from "../lib/literatureScreeningAgent";
import type {ScreeningCriterion} from "../types";
import {localProposalIdentity} from "./governedLocalProposalRecovery";
import {OPTIONAL_LITERATURE_REVIEW_ID,optionalLiteratureReviewSection,isDistinctLiteratureReview} from "../lib/optionalLiteratureReview";
import {deriveNumericEvidence,literatureNumericSpans} from "./governedNumericEvidence";
import {isLiteratureDraftSection,hasExactNumericStatementSupport} from "../lib/governedScientificText";
import {prepareAiDisposition,exactGatewayOutput,gatewayBinding,parseAiDisposition,dispositionPath,type AiReceiptBinding,type AiDispositionRecord} from "./governedAiDisposition";
import { configuredLocalSemanticAdapters, cosineScore, validateStoredUnitVector, semanticModelIdentity, type SemanticAdapter } from "./governedSemanticEmbedding";
import {requireCurrentIncludedSystematicReport,resolveCurrentIncludedSystematicReports} from "./governedSystematicReviewRoutes";
import {readPublicationDraftHead,setPublicationDraftHead} from "./publicationDraftHeads";
import {structuralDraftChecks,persistStructuralCritique} from "./governedDraftCritique";
import { checkCrossrefRegistry, registryIdentity, registryIdentityMatches, registryResultMatches, type RegistryCheck } from "./governedSourceRegistry";
import { hasPdfMagic, localPdfParser, MAX_PDF_BYTES } from "./localPdfParser";
import { createHash } from "node:crypto";
import { routeDocumentIngestion } from "../lib/documentIngestionRouter";
import { createFullTextChunks, traceChunkToDocumentLocation } from "../lib/fullTextChunks";
import { retrieveEvidence } from "../lib/evidenceRetrievalService";
import { normalizeDoi } from "../lib/metadataProviders";
import { normalizeArxivId } from "../lib/specialistDiscoveryProviders";
import { approveSearchStrategyProposal, type SearchStrategyProposal } from "../lib/searchStrategyAgent";
import { runLiteratureRetrievalAgent, type LiteratureRetrievalAgentOptions } from "../lib/literatureRetrievalAgent";
import type { ApprovedSearchPlan, LiteratureRetrievalAgentResult, ProjectState, SourceRecord, SearchExecutionSource, SearchExecution, DocumentIngestionJob, FullTextChunk, EvidenceRecord, TrustedTransitionIntegrity, ClaimItem, ClaimEvidenceLink, ClaimEvidenceRelationship, ClaimType } from "../types";
import { digestWorkflowPayload as digest, deriveWorkflowOperationId, DurableWorkflowExecutor, isValidWorkflowOperationId, resolveSearchWorkflowKind, WorkflowOrchestrationError, type AtomicWorkflowStore, type DurableWorkflowRun, type WorkflowActorContext, type WorkflowTransaction } from "./durableWorkflowOrchestrator";
import { executeSearchStrategyServerRoute, resolvePersistedApprovedResearchQuestion } from "./openRouterInputClassifier";
import {AiGatewayError,AiGateway,exactEmbeddingTerminal,type AiGatewayAttempt,type OpenRouterTrustBinding} from "./aiGateway";
import { assertTrustedBootstrap, hashPrivilegedState, validateTrustedTransitionIntegrity } from "./trustedTransitions";

type Context = { projectId: string; actor: WorkflowActorContext & { email: string | null }; store?: AtomicWorkflowStore };
type Approval = { projectId: string; proposalOperationId: string; proposalDigest: string; questionDigest: string; plan: ApprovedSearchPlan; planDigest: string; revokedAt: string | null; revokedByUid: string | null; revokeReason: string | null; externalSearchConfirmed: true };
const error = (message: string, code: "INVALID_OPERATION_REQUEST" | "PREREQUISITES_BLOCKED" | "UNAUTHORIZED_SCOPE" | "DURABLE_ORCHESTRATION_NOT_CONFIGURED" | "OPERATION_IDENTITY_CONFLICT" = "PREREQUISITES_BLOCKED"): never => { throw new WorkflowOrchestrationError(message, code); };
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> => obj(v) && Object.keys(v).sort().join("|") === [...keys].sort().join("|");
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length >= 5 && v.length <= 2000;
function root(projectId: string) { return `workflowOrchestrationProjects/${digest(projectId)}`; }
function rejectionPath(projectId:string,op:string){return `${root(projectId)}/literatureRejections/${digest(op)}`;}
function approvalPath(projectId: string, op: string) { return `${root(projectId)}/literatureApprovals/${digest(op)}`; }
function requireStore(ctx: Context): AtomicWorkflowStore { return ctx.store ?? error("Durable workflow store required.", "DURABLE_ORCHESTRATION_NOT_CONFIGURED"); }
function operation(v: unknown): string { return isValidWorkflowOperationId(v) ? v as string : error("Valid proposal operation ID required.", "INVALID_OPERATION_REQUEST"); }
async function currentProject(ctx: Context, tx: WorkflowTransaction) {
  const data = await tx.get(`projects/${ctx.projectId}`);
  if (!obj(data)) return error("Project is unavailable.", "UNAUTHORIZED_SCOPE");
  const project: Record<string, unknown> = { id: ctx.projectId, ...data };
  if (project.id !== ctx.projectId || ctx.actor.role !== "Owner" || project.ownerUid !== ctx.actor.uid || !obj(project.members) || project.members[ctx.actor.uid] !== "Owner" || !ctx.actor.email) return error("Only the current authenticated project owner can approve or execute public literature search.", "UNAUTHORIZED_SCOPE");
  if(project.isDemoProject===true||project.submissionState==="Submission Ready")return error("Only a non-demo draft can use governed research retrieval or writing.");
  if (project.dataSensitivity !== "Public") return error("External retrieval is limited to explicitly Public projects.");
  if (!validateTrustedTransitionIntegrity(project as unknown as ProjectState).valid) return error("Project integrity check failed; untrusted privileged history or altered seal.");
  return project;
}
async function verifiedProposal(ctx: Context, tx: WorkflowTransaction, project: Record<string, unknown>, op: string) {
  const raw = await tx.get(`${root(ctx.projectId)}/runs/${digest(op)}`);
  if (!obj(raw)) return error("Completed server search proposal required.");
  const run = raw as unknown as DurableWorkflowRun;
  const proposal = run.outputPayload as SearchStrategyProposal;
  if (run.projectId !== ctx.projectId || run.operationId !== op || run.agentId !== "search-planning" || run.state !== "Completed" || run.approvalState !== "Pending Researcher Review" || !run.prerequisiteArtifactId || !proposal || run.outputArtifactId !== proposal.proposalId || run.completionDigest !== digest({ outputArtifactId: run.outputArtifactId, outputPayload: proposal })) return error("Stored proposal provenance or digest is invalid.");
  const question = resolvePersistedApprovedResearchQuestion(project, run.prerequisiteArtifactId);
  if (!question.ok || question.question.question.trim() !== proposal.input?.researchQuestion || question.question.dataSensitivity !== "Public" || question.field !== proposal.input.field || question.studyType !== proposal.input.studyType) return error("Public approved research question no longer matches proposal.");
  const candidate={concepts:proposal.concepts,controlledVocabularySuggestions:proposal.controlledVocabularySuggestions.map(({scheme,term})=>({scheme,term})),inclusionConcepts:proposal.inclusionConcepts,exclusionConcepts:proposal.exclusionConcepts,ambiguities:proposal.ambiguities};
  if(proposal.gatewayBinding){const data=await exactGatewayOutput(tx,ctx.projectId,ctx.actor.uid,proposal.gatewayBinding,"search-planning");if(digest(data)!==digest(candidate))return error("Exact AI candidate differs from stored proposal.");}
  return { proposal, questionDigest: digest(question.question), proposalDigest: run.completionDigest,modelDataDigest:digest(candidate) };
}
async function verifyApproval(ctx: Context, tx: WorkflowTransaction, op: string) {
  const project = await currentProject(ctx, tx);
  const verified = await verifiedProposal(ctx, tx, project, op);
  const raw = await tx.get(approvalPath(ctx.projectId, op));
  if (!obj(raw)) return error("Attributable approval is required.");
  const approval = raw as unknown as Approval;
  if (approval.projectId !== ctx.projectId || approval.proposalOperationId !== op || approval.externalSearchConfirmed !== true || approval.revokedAt !== null || approval.plan?.approval?.researcherUid !== ctx.actor.uid || approval.plan.approval.researcherEmail !== ctx.actor.email || approval.proposalDigest !== verified.proposalDigest || approval.questionDigest !== verified.questionDigest || approval.planDigest !== digest(approval.plan)) return error("Approval is revoked, mutated, or no longer attributable.");
  // Recompile the exact stored proposal against approval metadata; never trust client plan fields.
  const expected = approveSearchStrategyProposal(ctx.projectId, verified.proposal, { uid: ctx.actor.uid, email: ctx.actor.email! }, { confirmedReviewed: true, rationale: approval.plan.approval.rationale }, () => approval.plan.approval.approvedAt);
  if (digest(expected) !== approval.planDigest) return error("Approved plan differs from compiled proposal.");
  return { project, approval };
}
export async function approvePersistedLiteraturePlan(ctx: Context, body: unknown, now = () => new Date().toISOString(), dispatchApproved=false) {
  if (!exact(body, ["proposalOperationId", "proposalId", "confirmedReviewed", "confirmedPublicExternalSearch", "rationale"]) || body.confirmedReviewed !== true || body.confirmedPublicExternalSearch !== true || !text(body.rationale)) return error("Explicit review and public external-search consent required.", "INVALID_OPERATION_REQUEST");
  const op = operation(body.proposalOperationId);
  return requireStore(ctx).transaction(async tx => {
    const project = await currentProject(ctx, tx);
    const v = await verifiedProposal(ctx, tx, project, op);
    if (body.proposalId !== v.proposal.proposalId) return error("Reviewed proposal ID mismatch.");
    const plan = approveSearchStrategyProposal(ctx.projectId, v.proposal, { uid: ctx.actor.uid, email: ctx.actor.email! }, { confirmedReviewed: true, rationale: body.rationale as string }, now);
    // A bounded provider limit is required for the durable Firestore output document.
    if (!plan.filters.maxResultsPerProvider || plan.filters.maxResultsPerProvider > 10) return error("Regenerate plan with explicit maxResultsPerProvider of 1–10.");
    const path = approvalPath(ctx.projectId, op);
    const old=await tx.get(path),intentPath=path+"/dispatch/intent",intent=await tx.get(intentPath);
    const requestDigest=digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,body});
    if(dispatchApproved&&old&&obj(intent)){
      const verified=await verifyApproval(ctx,tx,op);
      if(!obj(intent.record)||intent.immutable!==true||intent.digest!==digest(intent.record)||intent.record.requestDigest!==requestDigest||intent.record.approvalDigest!==digest(verified.approval)||intent.record.operationId!==op||intent.record.actorUid!==ctx.actor.uid||intent.record.projectId!==ctx.projectId)return error("Exact previously approved dispatch intent required.","OPERATION_IDENTITY_CONFLICT");
      return {status:"approved",proposalOperationId:op,plan:verified.approval.plan};
    }
    if (old !== null||intent!==null||await tx.get(rejectionPath(ctx.projectId,op))!==null) return error("A decision already exists for this proposal; use a new reviewed proposal.", "OPERATION_IDENTITY_CONFLICT");
    const approval: Approval = { projectId: ctx.projectId, proposalOperationId: op, proposalDigest: v.proposalDigest!, questionDigest: v.questionDigest, plan, planDigest: digest(plan), revokedAt: null, revokedByUid: null, revokeReason: null, externalSearchConfirmed: true };
    const binding=v.proposal.gatewayBinding,disposition=binding?await prepareAiDisposition(tx,{...binding,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,domain:"search",domainId:op,proposalDigest:v.proposalDigest!,humanDecisionDigest:digest(approval),decision:"Accepted",decidedAt:plan.approval.approvedAt,scientificApproval:false},"search-planning",v.modelDataDigest):null;
    tx.create(path, approval as unknown as Record<string, unknown>);if(disposition)tx.create(disposition.path,disposition.value);
    if(dispatchApproved){const record={projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,operationId:op,requestDigest,approvalDigest:digest(approval),authorizedAt:plan.approval.approvedAt,scientificApproval:false,sourceImportAuthorized:false};tx.create(intentPath,{record,digest:digest(record),immutable:true});}
    return { status: "approved", proposalOperationId: op, plan };
  });
}
export async function rejectPersistedLiteraturePlan(ctx:Context,b:unknown,now=()=>new Date().toISOString()){
 if(!exact(b,["proposalOperationId","proposalId","confirmedRejected","rationale"])||b.confirmedRejected!==true||!text(b.rationale))return error("Explicit exact proposal rejection required.","INVALID_OPERATION_REQUEST");
 const op=operation(b.proposalOperationId);return requireStore(ctx).transaction(async tx=>{
  const p=await currentProject(ctx,tx),v=await verifiedProposal(ctx,tx,p,op),path=rejectionPath(ctx.projectId,op);
  if(b.proposalId!==v.proposal.proposalId||await tx.get(path)!==null||await tx.get(approvalPath(ctx.projectId,op))!==null)return error("Exact undecided proposal required.");
  const record={projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,proposalOperationId:op,proposalDigest:v.proposalDigest!,questionDigest:v.questionDigest,rationale:b.rationale,decidedAt:now(),decision:"Rejected"};
  const binding=v.proposal.gatewayBinding,disposition=binding?await prepareAiDisposition(tx,{...binding,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,domain:"search",domainId:op,proposalDigest:v.proposalDigest!,humanDecisionDigest:digest(record),decision:"Rejected",decidedAt:record.decidedAt,scientificApproval:false},"search-planning",v.modelDataDigest):null;
  tx.create(path,record);if(disposition)tx.create(disposition.path,disposition.value);return {status:"rejected",proposalOperationId:op};
 });
}
export async function currentSearchAiDisposition(ctx:Context,t:WorkflowTransaction,r:AiDispositionRecord){
 try{const p=await currentProject(ctx,t),v=await verifiedProposal(ctx,t,p,r.domainId);if(v.proposalDigest!==r.proposalDigest||v.proposal.gatewayBinding?.traceId!==r.traceId)return false;
  if(r.decision==="Accepted"){const a=await verifyApproval(ctx,t,r.domainId);return digest(a.approval)===r.humanDecisionDigest;}
  const rejection=await t.get(rejectionPath(ctx.projectId,r.domainId));if(await t.get(approvalPath(ctx.projectId,r.domainId))!==null)return false;return r.decision==="Rejected"&&obj(rejection)&&rejection.actorUid===ctx.actor.uid&&rejection.actorEmail===ctx.actor.email&&rejection.proposalDigest===v.proposalDigest&&rejection.questionDigest===v.questionDigest&&digest(rejection)===r.humanDecisionDigest;
 }catch{return false;}
}
export async function revokePersistedLiteraturePlan(ctx: Context, body: unknown, now = () => new Date().toISOString()) {
  if (!exact(body, ["proposalOperationId", "reason"]) || !text(body.reason)) return error("Revocation requires an operation ID and reason.", "INVALID_OPERATION_REQUEST");
  const op = operation(body.proposalOperationId);
  return requireStore(ctx).transaction(async tx => {
    // Revocation remains available to the owner even if sensitivity has changed.
    const data = await tx.get(`projects/${ctx.projectId}`);
    if (!obj(data) || data.ownerUid !== ctx.actor.uid || ctx.actor.role !== "Owner") return error("Owner required.", "UNAUTHORIZED_SCOPE");
    const path = approvalPath(ctx.projectId, op);
    const raw = await tx.get(path);
    if (!obj(raw) || raw.projectId !== ctx.projectId || raw.proposalOperationId !== op || raw.revokedAt !== null) return error("Active approval not found.");
    tx.set(path, { ...raw, revokedAt: now(), revokedByUid: ctx.actor.uid, revokeReason: body.reason });
    return { status: "revoked", proposalOperationId: op };
  });
}
export async function executePersistedLiteratureRetrieval(ctx: Context, body: unknown, options: LiteratureRetrievalAgentOptions = {}) {
  if (!exact(body, ["proposalOperationId"])) return error("Only a server-approved proposal operation ID is accepted.", "INVALID_OPERATION_REQUEST");
  const op = operation(body.proposalOperationId);
  const store = requireStore(ctx);
  const { project, approval } = await store.transaction(tx => verifyApproval(ctx, tx, op));
  const execution = await new DurableWorkflowExecutor(store).executeWithLease({
    projectId: ctx.projectId, actor: ctx.actor, project, workflowKind: resolveSearchWorkflowKind(String(project.projectType)), stage: "Literature", agentId: "literature-retrieval",
    artifacts: [{ key: "approvedSearchPlan", state: "Researcher Approved", source: "Researcher Input" }],
    idempotencyKey: `retrieval:${digest(op)}`, payloadDigest: approval.planDigest, prerequisiteArtifactId: op, workerId: `tehqiq-server-${process.pid}`, maxAttempts: 1, leaseTtlMs: 600_000,
    verifyPersistedPrerequisites: async tx => { const latest = await verifyApproval(ctx, tx, op); if (latest.approval.planDigest !== approval.planDigest) error("Approval changed before claim."); },
  }, async () => {
    const rawResult = await runLiteratureRetrievalAgent(ctx.projectId, approval.plan, options);
    // Firestore cannot encode undefined optional provider fields. Materialize JSON wire representation.
    const result = JSON.parse(JSON.stringify(rawResult)) as LiteratureRetrievalAgentResult;
    if (Buffer.byteLength(JSON.stringify(result), "utf8") > 600_000) return error("Provider output exceeded bounded durable storage. No import performed.");
    return { outputArtifactId: `retrieval-${digest(op).slice(0, 48)}`, outputPayload: result, value: result };
  });
  const result = execution.run.outputPayload as LiteratureRetrievalAgentResult;
  return { status: result.status, result, orchestration: { operationId: execution.run.operationId, replayed: execution.replayed, approvalRequired: true, approvalState: execution.run.approvalState } };
}

/** Explicit owner-controlled checkpoint: atomically persist approval and intent, then
 * advance only the existing exact approved retrieval. No source review/import or
 * scientific approval. The existing deterministic retrieval operation is the sole
 * dispatch identity; claimed/terminal states are never re-dispatched. */
export async function approveAndRetrievePersistedLiterature(ctx:Context,b:unknown,options:LiteratureRetrievalAgentOptions={}){
 if(!exact(b,["proposalOperationId","proposalId","confirmedReviewed","confirmedPublicExternalSearch","rationale","confirmedRunNow"])||b.confirmedRunNow!==true)return error("Explicit approval AND run-now consent required.","INVALID_OPERATION_REQUEST");
 const {confirmedRunNow:_,...approvalBody}=b,op=operation(b.proposalOperationId);
 await approvePersistedLiteraturePlan(ctx,approvalBody,()=>new Date().toISOString(),true);
 const observed=await requireStore(ctx).transaction(async tx=>{await verifyApproval(ctx,tx,op);return readRetrievalRun(ctx,tx,op);});
 if(!observed){try{await executePersistedLiteratureRetrieval(ctx,{proposalOperationId:op},options);}catch(e){
   // Concurrent claim, provider failure or interrupted settlement: report only
   // a durable observed checkpoint. Never claim success from a thrown request.
   const saved=await requireStore(ctx).transaction(async tx=>{await verifyApproval(ctx,tx,op);return readRetrievalRun(ctx,tx,op);});if(!saved)throw e;
 }}
 const workflow=await inspectPersistedLiteratureWorkflow(ctx,op);
 if(workflow.approvalState!=="Approved")return error("Current approval changed; checkpoint output withheld.");
 const run=workflow.retrieval;
 const checkpoint=run?.result?.status==="Completed"||run?.result?.status==="Partial"?"Needs source disposition":run?.result?.status==="Failed"||run?.state==="Failed"||run?.state==="Cancelled"?"Terminal failure or cancellation":run?.state==="Claimed"?"Outcome unknown — inspect only":"Approved — not dispatched";
 return {status:"checkpoint",checkpoint,workflow,scientificApproval:false,sourceImportAuthorized:false};
}

function retrievalRunId(ctx: Context, op: string) {
  return deriveWorkflowOperationId({ projectId: ctx.projectId, actorUid: ctx.actor.uid, agentId: "literature-retrieval", idempotencyKey: `retrieval:${digest(op)}` });
}
function reviewPath(ctx: Context, op: string) { return `${root(ctx.projectId)}/literatureReviews/${digest(op)}`; }
type Disposition = { projectId: string; proposalOperationId: string; retrievalOperationId: string; resultDigest: string; selectedSourceIds: string[]; excludedSourceIds: string[]; rationale: string; actorUid: string; actorEmail: string; reviewedAt: string; state: "Reviewed for unverified metadata import" };
async function readRetrievalRun(ctx: Context, tx: WorkflowTransaction, op: string) {
  const operationId = retrievalRunId(ctx, op);
  const raw = await tx.get(`${root(ctx.projectId)}/runs/${digest(operationId)}`);
  if (raw === null) return null;
  if (!obj(raw) || raw.projectId !== ctx.projectId || raw.actorUid !== ctx.actor.uid || raw.operationId !== operationId || raw.agentId !== "literature-retrieval" || raw.prerequisiteArtifactId !== op || !["Pending","Claimed","Failed","Cancelled","Completed"].includes(String(raw.state))) return error("Retrieval run provenance is invalid.");
  const run = raw as unknown as DurableWorkflowRun;
  const result = run.state === "Completed" ? run.outputPayload as LiteratureRetrievalAgentResult : null;
  if (run.state === "Completed" && (!result || result.projectId !== ctx.projectId || run.completionDigest !== digest({ outputArtifactId: run.outputArtifactId, outputPayload: result }) || !Array.isArray(result.records) || result.createdSourceIds.length !== 0)) return error("Retrieval output provenance is invalid.");
  return { operationId, state: run.state, result, resultDigest: run.completionDigest };
}
export async function inspectPersistedLiteratureWorkflow(ctx: Context, input: unknown) {
  const op = operation(input);
  return requireStore(ctx).transaction(async tx => {
    const project = await currentProject(ctx, tx);
    const { proposal } = await verifiedProposal(ctx, tx, project, op);
    const rawApproval = await tx.get(approvalPath(ctx.projectId, op));
    let approvalState: "Pending" | "Approved" | "Revoked" | "Invalid" | "Rejected" = "Pending";
    const rejected=await tx.get(rejectionPath(ctx.projectId,op));if(rejected)approvalState="Rejected";
    let plan: ApprovedSearchPlan | null = null;
    if (obj(rawApproval)) {
      if (rawApproval.revokedAt !== null) approvalState = "Revoked";
      else {
        try { const verified = await verifyApproval(ctx, tx, op); approvalState = "Approved"; plan = verified.approval.plan; }
        catch { approvalState = "Invalid"; }
      }
    }
    const retrieval = await readRetrievalRun(ctx, tx, op);
    const rawReview = await tx.get(reviewPath(ctx, op));
    const disposition = obj(rawReview) && rawReview.resultDigest === retrieval?.resultDigest && rawReview.actorUid === ctx.actor.uid ? rawReview as unknown as Disposition : null;
    const rawReceipt = await tx.get(importPath(ctx, op));
    const importReceipt = obj(rawReceipt) && disposition && rawReceipt.projectId===ctx.projectId && rawReceipt.actorUid===ctx.actor.uid && rawReceipt.actorEmail===ctx.actor.email && rawReceipt.proposalOperationId===op && rawReceipt.resultDigest===retrieval?.resultDigest && rawReceipt.dispositionDigest===digest(disposition) ? rawReceipt : null;
    return { status: "ok", proposalOperationId: op, proposal, approvalState, plan, importReceipt, retrieval: retrieval ? { operationId: retrieval.operationId, state: retrieval.state, result: retrieval.result } : null, disposition };
  });
}
export async function recordLiteratureDisposition(ctx: Context, body: unknown, now = () => new Date().toISOString()) {
  if (!exact(body, ["proposalOperationId", "selectedSourceIds", "rationale"]) || !Array.isArray(body.selectedSourceIds) || body.selectedSourceIds.length > 60 || !body.selectedSourceIds.every(v => typeof v === "string" && v.length >= 1 && v.length <= 300) || new Set(body.selectedSourceIds).size !== body.selectedSourceIds.length || !text(body.rationale)) return error("Explicit bounded source selection and rationale required.", "INVALID_OPERATION_REQUEST");
  const op = operation(body.proposalOperationId);
  const selected = [...body.selectedSourceIds] as string[];
  selected.sort();
  return requireStore(ctx).transaction(async tx => {
    // Verify current actor and approval; revoked or mutated approvals cannot create a new review.
    await verifyApproval(ctx, tx, op);
    const retrieval = await readRetrievalRun(ctx, tx, op);
    if (!retrieval?.result || !retrieval.resultDigest || retrieval.result.status === "Failed") return error("Completed or partial provider results required for review.");
    const records = retrieval.result.records;
    const eligible = records.filter(record => record.title && record.year && record.journalOrVenue);
    if (selected.some(id => !eligible.some(record => record.sourceId === id))) return error("Selected metadata must be complete and returned by the exact durable retrieval.");
    const path = reviewPath(ctx, op);
    const prior = await tx.get(path);
    let disposition: Disposition;
    if (prior !== null) {
      const existing = prior as Disposition;
      if (existing.resultDigest !== retrieval.resultDigest || existing.actorUid !== ctx.actor.uid || digest(existing.selectedSourceIds) !== digest(selected) || existing.rationale !== String(body.rationale).trim()) return error("An immutable review already exists for this retrieval.", "OPERATION_IDENTITY_CONFLICT");
      disposition = existing;
    } else {
      disposition = { projectId: ctx.projectId, proposalOperationId: op, retrievalOperationId: retrieval.operationId, resultDigest: retrieval.resultDigest, selectedSourceIds: selected, excludedSourceIds: records.map(record => record.sourceId).filter(id => !selected.includes(id)), rationale: String(body.rationale).trim(), actorUid: ctx.actor.uid, actorEmail: ctx.actor.email!, reviewedAt: now(), state: "Reviewed for unverified metadata import" };
      tx.create(path, disposition as unknown as Record<string, unknown>);
    }
    return { status: "reviewed", disposition, importAllowed: selected.length > 0, execution: retrieval.result.searchExecution, selectedRecords: eligible.filter(record => selected.includes(record.sourceId)) };
  });
}

type ImportReceipt = { projectId: string; proposalOperationId: string; retrievalOperationId: string; resultDigest: string; dispositionDigest: string; actorUid: string; actorEmail: string; importedAt: string; transitionId: string; beforeHash: string; afterHash: string; revision: number; projectVersion: number; addedSourceIds: string[]; matched: { returnedSourceId: string; existingSourceId: string }[] };
function importPath(ctx: Context, op: string) { return `${root(ctx.projectId)}/literatureImports/${digest(op)}`; }
function stableIds(source: SourceRecord) {
  const doi=normalizeDoi(source.doi || "").toLowerCase();
  const pmid=source.pmid?.trim().match(/^\d+$/)?.[0];
  const pmcid=source.pmcid?.trim().toUpperCase().match(/^PMC\d+$/)?.[0];
  const arxiv=normalizeArxivId(source.arxivId || "").toLowerCase();
  return {doi,pmid,pmcid,arxiv};
}
function exactSourceMatch(a: SourceRecord,b:SourceRecord) {
  const x=stableIds(a),y=stableIds(b);
  const keys=Object.keys(x) as (keyof typeof x)[];
  const shared=keys.some(k=>!!x[k] && x[k]===y[k]);
  const conflict=keys.some(k=>!!x[k] && !!y[k] && x[k]!==y[k]);
  const providerMatch=!!a.providerRecordId && a.providerRecordId===b.providerRecordId && a.metadataProvider===b.metadataProvider;
  if ((shared || providerMatch || a.id===b.id) && conflict) return error("Conflicting stable source identifiers; resolve before importing.");
  if(a.id===b.id && !shared && !providerMatch) return error("Source ID collision without matching stable identity.");
  return shared || providerMatch;
}
function sourceFromRecord(record: SearchExecutionSource, op: string): SourceRecord {
  return JSON.parse(JSON.stringify({id:record.sourceId,title:record.title,authors:record.authors || [],year:record.year,journalOrVenue:record.journalOrVenue,publisher:record.publisher,doi:record.doi,pmid:record.pmid,pmcid:record.pmcid,arxivId:record.arxivId,url:record.rawUrl,documentType:record.provider === "arXiv" ? "Preprint" : "Research Source",peerReviewStatus:record.provider === "arXiv" ? "Preprint" : "Unknown",verificationState:"Unverified",state:"Imported",stateHistory:[],metadataProvider:record.provider,providerRecordId:record.providerRecordId,provenance:{provider:record.provider,providerId:record.providerId,retrievedAt:record.retrievedAt,fieldProvenance:record.fieldProvenance},tags:[`Governed Retrieval ${op}`,record.provider]}));
}
export async function importReviewedLiterature(ctx: Context, body: unknown, now = () => new Date().toISOString()) {
  if (!exact(body,["proposalOperationId","expectedRevision","expectedVersion","confirmedImport"]) || body.confirmedImport!==true || !Number.isSafeInteger(body.expectedRevision) || Number(body.expectedRevision)<0 || !Number.isSafeInteger(body.expectedVersion) || Number(body.expectedVersion)<1) return error("Explicit import and current project revision/version are required.","INVALID_OPERATION_REQUEST");
  const op=operation(body.proposalOperationId);
  return requireStore(ctx).transaction(async tx=>{
    const {project:raw}=await verifyApproval(ctx,tx,op);
    const project=raw as unknown as ProjectState;
    const retrieval=await readRetrievalRun(ctx,tx,op);
    const review=await tx.get(reviewPath(ctx,op));
    const prior=await tx.get(importPath(ctx,op));
    if(project.trustedTransitionIntegrity){
      const seal=project.trustedTransitionIntegrity;
      if(seal.trustedServerCreated!==true || !seal.lastTransitionId || seal.lastTransitionId.includes("/"))return error("Trusted seal has no server transition reference.");
      const audit=await tx.get(`projects/${ctx.projectId}/stateTransitions/${seal.lastTransitionId}`);
      if(!obj(audit) || audit.projectId!==ctx.projectId || audit.id!==seal.lastTransitionId || audit.trustedServerCreated!==true || audit.immutable!==true || audit.afterHash!==seal.digest)return error("Trusted seal transition is missing or inconsistent.");
    }
    if(!retrieval?.result || !retrieval.resultDigest || retrieval.result.status==="Failed" || !obj(review) || review.projectId!==ctx.projectId || review.proposalOperationId!==op || review.retrievalOperationId!==retrieval.operationId || review.resultDigest!==retrieval.resultDigest || review.actorUid!==ctx.actor.uid || review.actorEmail!==ctx.actor.email || review.state!=="Reviewed for unverified metadata import" || !Array.isArray(review.selectedSourceIds) || !review.selectedSourceIds.length || new Set(review.selectedSourceIds).size!==review.selectedSourceIds.length || !text(review.rationale)) return error("Exact immutable owner disposition required.");
    const disposition=review as unknown as Disposition;
    const selected=retrieval.result.records.filter(r=>disposition.selectedSourceIds.includes(r.sourceId));
    if(new Set(retrieval.result.records.map(r=>r.sourceId)).size!==retrieval.result.records.length) return error("Ambiguous returned source IDs.");
    if(selected.length!==disposition.selectedSourceIds.length || selected.some(r=>!r.title || !r.year || !r.journalOrVenue || !r.provider || !r.retrievedAt)) return error("Reviewed source metadata is invalid.");
    if(prior!==null){
      const receipt=prior as unknown as ImportReceipt;
      if(receipt.projectId!==ctx.projectId || receipt.actorUid!==ctx.actor.uid || receipt.actorEmail!==ctx.actor.email || receipt.proposalOperationId!==op || receipt.retrievalOperationId!==retrieval.operationId || receipt.resultDigest!==retrieval.resultDigest || receipt.dispositionDigest!==digest(disposition))return error("Import receipt conflicts with current review.");
      return {status:"imported",receipt,replayed:true,projectVersion:project.version || 1};
    }
    if(project.submissionState==="Submission Ready") return error("Submission-ready project is locked.");
    try { assertTrustedBootstrap(project); } catch(e){return error(e instanceof Error?e.message:"Unsafe legacy privileged state.");}
    if(!Array.isArray(project.sources) || !project.ethicsInfo) return error("Project state incomplete; reload before import.");
    const revision=project.trustedTransitionIntegrity?.revision || 0, version=project.version || 1;
    if(revision!==body.expectedRevision || version!==body.expectedVersion) return error("Project revision/version changed. Reload then retry.","OPERATION_IDENTITY_CONFLICT");
    const beforeHash=hashPrivilegedState(project), sources=[...project.sources];
    const addedSourceIds:string[]=[], matched:ImportReceipt["matched"]= [];
    for(const record of selected){
      const incoming=sourceFromRecord(record,retrieval.operationId);
      const matches=sources.filter(s=>exactSourceMatch(s,incoming));
      if(matches.length>1) return error("Ambiguous stable source identity; resolve duplicates before importing.");
      if(matches.length===1) matched.push({returnedSourceId:record.sourceId,existingSourceId:matches[0].id});
      else { sources.push(incoming);addedSourceIds.push(incoming.id); }
    }
    const timestamp=now(), transitionId=`literature-import-${digest(op).slice(0,48)}`;
    const execution:SearchExecution=JSON.parse(JSON.stringify({...retrieval.result.searchExecution,status:"Imported",reviewedAt:disposition.reviewedAt,importedAt:timestamp,importedSourceIds:[...addedSourceIds,...matched.map(m=>m.existingSourceId)],governedReview:{proposalOperationId:op,retrievalOperationId:retrieval.operationId,resultDigest:retrieval.resultDigest,actorUid:ctx.actor.uid,reviewedAt:disposition.reviewedAt}}));
    const updated={...project,sources,searchExecutions:[execution,...(project.searchExecutions || []).filter(e=>e.searchId!==execution.searchId)],version:version+1,updatedAt:timestamp};
    const afterHash=hashPrivilegedState(updated);
    const receipt:ImportReceipt={projectId:ctx.projectId,proposalOperationId:op,retrievalOperationId:retrieval.operationId,resultDigest:retrieval.resultDigest,dispositionDigest:digest(disposition),actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,importedAt:timestamp,transitionId,beforeHash,afterHash,revision:revision+1,projectVersion:version+1,addedSourceIds,matched};
    const integrity={...(project.trustedTransitionIntegrity?.schemaVersion===2?{schemaVersion:2 as const}:{}),revision:revision+1,digest:afterHash,lastTransitionId:transitionId,updatedAt:timestamp,trustedServerCreated:true};
    tx.set(`projects/${ctx.projectId}`,{...updated,trustedTransitionIntegrity:integrity});
    tx.create(`projects/${ctx.projectId}/stateTransitions/${transitionId}`,{id:transitionId,projectId:ctx.projectId,transitionType:"LITERATURE_METADATA_IMPORTED",entityType:"Source",entityId:op,fromState:"Reviewed",toState:"Imported Unverified",actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,timestamp,reason:disposition.rationale,evidenceRecordIds:[],trustedServerCreated:true,immutable:true,beforeHash,afterHash});
    tx.create(`projects/${ctx.projectId}/versions/${transitionId}`,{id:transitionId,version:version+1,timestamp,createdByUid:ctx.actor.uid,createdByEmail:ctx.actor.email!,summary:"Governed unverified literature metadata import",titleSnapshot:project.title || "",sectionCountSnapshot:project.sections?.length || 0});
    tx.create(importPath(ctx,op),receipt as unknown as Record<string,unknown>);
    return {status:"imported",receipt,replayed:false,projectVersion:version+1};
  });
}

const MAX_DOCUMENT_BYTES=48*1024;
const SHA256=/^[a-f0-9]{64}$/;
const docIdPattern=/^doc-[a-f0-9]{48}$/;
const boundedId=(value:unknown):value is string=>typeof value==="string" && !!value.trim() && value.length<=300;
const hashBytes=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
function documentPath(ctx:Context,id:string){return `${root(ctx.projectId)}/literatureDocuments/${id}`;}
type CorpusDocument={documentId:string;projectId:string;proposalOperationId:string;sourceId:string;returnedSourceId:string;sourceTitle:string;sourceDigest:string;receiptDigest:string;actorUid:string;actorEmail:string;rightsBasis:string;documentVersion:string;documentHash:string;fileBase64:string;job:DocumentIngestionJob;chunks:FullTextChunk[];warnings:string[];createdAt:string;};
async function requireImportedSource(ctx:Context,tx:WorkflowTransaction,op:string,sourceId:string){
  const {project:raw}=await verifyApproval(ctx,tx,op);
  const project=raw as unknown as ProjectState;
  const retrieval=await readRetrievalRun(ctx,tx,op), review=await tx.get(reviewPath(ctx,op)), receipt=await tx.get(importPath(ctx,op));
  if(!retrieval?.result || !retrieval.resultDigest || retrieval.result.status==="Failed" || !obj(review) || !obj(receipt) || receipt.projectId!==ctx.projectId || receipt.proposalOperationId!==op || receipt.actorUid!==ctx.actor.uid || receipt.actorEmail!==ctx.actor.email || receipt.retrievalOperationId!==retrieval.operationId || receipt.resultDigest!==retrieval.resultDigest || receipt.dispositionDigest!==digest(review) || review.actorUid!==ctx.actor.uid || review.actorEmail!==ctx.actor.email || review.projectId!==ctx.projectId || review.retrievalOperationId!==retrieval.operationId || review.resultDigest!==retrieval.resultDigest || !Array.isArray(review.selectedSourceIds) || !Array.isArray(receipt.addedSourceIds) || !Array.isArray(receipt.matched) || !boundedId(receipt.transitionId) || String(receipt.transitionId).includes("/"))return error("Immutable owner import receipt and current approval required.");
  const audit=await tx.get(`projects/${ctx.projectId}/stateTransitions/${receipt.transitionId}`);
  if(!obj(audit) || audit.id!==receipt.transitionId || audit.projectId!==ctx.projectId || audit.actorUid!==ctx.actor.uid || audit.actorEmail!==ctx.actor.email || audit.entityId!==op || audit.transitionType!=="LITERATURE_METADATA_IMPORTED" || audit.trustedServerCreated!==true || audit.immutable!==true || audit.beforeHash!==receipt.beforeHash || audit.afterHash!==receipt.afterHash)return error("Import audit provenance is invalid.");
  const seal=project.trustedTransitionIntegrity;
  if(!seal || seal.trustedServerCreated!==true || !Number.isSafeInteger(receipt.revision) || seal.revision<Number(receipt.revision) || !seal.lastTransitionId || seal.lastTransitionId.includes("/"))return error("Current trusted seal is unavailable.");
  const sealAudit=await tx.get(`projects/${ctx.projectId}/stateTransitions/${seal.lastTransitionId}`);
  if(!obj(sealAudit) || sealAudit.projectId!==ctx.projectId || sealAudit.id!==seal.lastTransitionId || sealAudit.trustedServerCreated!==true || sealAudit.immutable!==true || sealAudit.afterHash!==seal.digest)return error("Trusted seal audit is invalid.");
  const sources=(project.sources || []).filter(s=>s.id===sourceId);
  if(sources.length!==1 || sources[0].isDemo || sources[0].isSynthetic || sources[0].state==="Retracted" || sources[0].retractionWarning)return error("Current source missing, synthetic, ambiguous or retracted.");
  const mapped=receipt.addedSourceIds.includes(sourceId)?[sourceId]:receipt.matched.filter(m=>obj(m)&&m.existingSourceId===sourceId).map(m=>m.returnedSourceId);
  const records=retrieval.result.records.filter(r=>mapped.includes(r.sourceId)&&(review.selectedSourceIds as unknown[]).includes(r.sourceId));
  if(records.length!==1)return error("Exact reviewed source mapping required.");
  const original=sourceFromRecord(records[0],retrieval.operationId);
  // New and matched sources must still correspond to the immutable provider identity;
  // the actual current title is not accepted as citation provenance.
  if(!exactSourceMatch(sources[0],original))return error("Current source no longer matches reviewed provider identity.");
  return {record:records[0],source:sources[0],project,receiptDigest:digest(receipt),sourceDigest:digest(records[0])};
}
/** Deterministic title-only checkpoint on the exact authoritative imported
 * source cohort. Saved criteria are not trusted approval merely because they
 * have client fields: the owner must separately affirm this exact input digest. */
async function screeningInputs(ctx:Context,tx:WorkflowTransaction,op:string){
 const {project:raw}=await verifyApproval(ctx,tx,op),project=raw as unknown as ProjectState;
 if(project.projectType==="Systematic review")return error("Use the separate independent systematic title/full-text screening workflow.");
 const receipt=await tx.get(importPath(ctx,op));if(!obj(receipt)||!Array.isArray(receipt.addedSourceIds)||!Array.isArray(receipt.matched))return error("Exact reviewed metadata import must precede screening.");
 const ids=[...receipt.addedSourceIds,...receipt.matched.map(r=>obj(r)?r.existingSourceId:null)];
 if(!ids.length||ids.length>20||ids.some(id=>!boundedId(id))||new Set(ids).size!==ids.length)return error("Screening requires 1–20 unique imported sources; review the manual path for larger or ambiguous cohorts.");
 const criteria=project.screeningCriteria;
 if(!Array.isArray(criteria)||!criteria.length||criteria.length>20||new Set(criteria.map(c=>c.criterionId)).size!==criteria.length||criteria.some(c=>!exact(c,["criterionId","projectId","kind","description","keywords","keywordMatch","approval"])||!boundedId(c.criterionId)||c.projectId!==ctx.projectId||!["Include","Exclude"].includes(c.kind)||!text(c.description)||!Array.isArray(c.keywords)||!c.keywords.length||c.keywords.length>20||c.keywords.some(k=>typeof k!=="string"||!k.trim()||k.length>100)||!["Any","All"].includes(c.keywordMatch)||!exact(c.approval,["status","approvedByUid","approvedByEmail","approvedAt"])||c.approval.status!=="Approved"||c.approval.approvedByUid!==ctx.actor.uid||c.approval.approvedByEmail!==ctx.actor.email||typeof c.approval.approvedAt!=="string"||!Number.isFinite(Date.parse(c.approval.approvedAt))))return error("Save bounded exact owner-reviewed eligibility criteria first, then confirm the server-read criteria.");
 const sources=[] as {sourceId:string;title:string;sourceDigest:string;receiptDigest:string}[];
 for(const id of ids as string[]){const v=await requireImportedSource(ctx,tx,op,id);if(v.receiptDigest!==digest(receipt)||!v.record.title||v.record.title.length>2000)return error("Exact bounded imported title and receipt required.");sources.push({sourceId:id,title:v.record.title,sourceDigest:v.sourceDigest,receiptDigest:v.receiptDigest});}
 const scope={algorithm:"literal-title-screening-v1",projectId:ctx.projectId,actorUid:ctx.actor.uid,proposalOperationId:op,projectType:project.projectType,receiptDigest:digest(receipt),criteria:criteria as ScreeningCriterion[],sources};
 return {project:raw,scope,inputDigest:digest(scope)};
}
const screeningArtifacts=[{key:"retrievedSources",state:"Available",source:"TehqIQ Workflow"},{key:"approvedScreeningCriteria",state:"Researcher Approved",source:"Researcher Input"}] as const;
const screeningKey=(op:string,inputDigest:string)=>"screening:"+digest({op,inputDigest});
function screeningOperation(ctx:Context,op:string,inputDigest:string){return deriveWorkflowOperationId({projectId:ctx.projectId,actorUid:ctx.actor.uid,agentId:"screening",idempotencyKey:screeningKey(op,inputDigest)});}
async function readScreeningRun(ctx:Context,tx:WorkflowTransaction,op:string,inputDigest:string){
 const operationId=screeningOperation(ctx,op,inputDigest),raw=await tx.get(root(ctx.projectId)+"/runs/"+digest(operationId));if(raw===null)return null;
 if(!obj(raw)||raw.projectId!==ctx.projectId||raw.actorUid!==ctx.actor.uid||raw.agentId!=="screening"||raw.operationId!==operationId||raw.prerequisiteArtifactId!==op||!["Pending","Claimed","Failed","Cancelled","Completed"].includes(String(raw.state)))return error("Exact screening run provenance invalid.");
 const run=raw as unknown as DurableWorkflowRun,output=run.state==="Completed"?run.outputPayload as any:null;
 if(run.state==="Completed"&&(!obj(output)||output.inputDigest!==inputDigest||output.projectId!==ctx.projectId||output.proposalOperationId!==op||output.scientificApproval!==false||output.sourceMutation!==false||!obj(output.ownerConfirmation)||output.ownerConfirmation.actorUid!==ctx.actor.uid||output.ownerConfirmation.actorEmail!==ctx.actor.email||output.ownerConfirmation.inputDigest!==inputDigest||!obj(output.approvedScope)||digest(output.approvedScope)!==inputDigest||!text(output.ownerConfirmation.rationale)||run.requestDigest!==digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,workflowKind:run.workflowKind,stage:"Literature",agentId:"screening",artifacts:[...screeningArtifacts].sort((a,b)=>a.key.localeCompare(b.key)),payloadDigest:digest(output.ownerConfirmation)})||!Array.isArray(output.proposals)||run.approvalState!=="Pending Researcher Review"||run.completionDigest!==digest({outputArtifactId:run.outputArtifactId,outputPayload:output})))return error("Exact screening output provenance invalid.");
 return {operationId,state:run.state,output};
}
export async function previewImportedScreening(ctx:Context,b:unknown){
 if(!exact(b,["proposalOperationId"]))return error("Exact imported proposal ID only.","INVALID_OPERATION_REQUEST");
 const op=operation(b.proposalOperationId);
 return requireStore(ctx).transaction(async tx=>{const p=await screeningInputs(ctx,tx,op),run=await readScreeningRun(ctx,tx,op,p.inputDigest);return {status:"screening-preview",scope:p.scope,inputDigest:p.inputDigest,operationId:screeningOperation(ctx,op,p.inputDigest),run,scientificApproval:false,sourceMutation:false};});
}
export async function executeImportedScreening(ctx:Context,b:unknown){
 if(!exact(b,["proposalOperationId","expectedInputDigest","confirmedExactCriteriaAndTitles","rationale"])||typeof b.expectedInputDigest!=="string"||!SHA256.test(b.expectedInputDigest)||b.confirmedExactCriteriaAndTitles!==true||!text(b.rationale))return error("Explicit exact title-only criteria confirmation and rationale required.","INVALID_OPERATION_REQUEST");
 const op=operation(b.proposalOperationId),store=requireStore(ctx),p=await store.transaction(tx=>screeningInputs(ctx,tx,op));
 if(b.expectedInputDigest!==p.inputDigest)return error("Current screening input changed; preview and review again.","OPERATION_IDENTITY_CONFLICT");
 const confirmation={actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,rationale:String(b.rationale).trim(),inputDigest:p.inputDigest};
 const execution=await new DurableWorkflowExecutor(store).executeWithLease({projectId:ctx.projectId,actor:ctx.actor,project:p.project,workflowKind:resolveSearchWorkflowKind(String(p.project.projectType)),stage:"Literature",agentId:"screening",artifacts:screeningArtifacts,idempotencyKey:screeningKey(op,p.inputDigest),payloadDigest:digest(confirmation),prerequisiteArtifactId:op,workerId:"tehqiq-screening-"+process.pid,maxAttempts:1,leaseTtlMs:60000,verifyPersistedPrerequisites:async tx=>{const latest=await screeningInputs(ctx,tx,op);if(latest.inputDigest!==p.inputDigest)return error("Current import or criteria changed before dispatch.");}},async()=>{
   const createdAt=new Date().toISOString(),proposals=p.scope.sources.map(s=>{
      // No current user-entered abstract or whole document: only the immutable returned title.
      const result=runLiteratureScreeningAgent(ctx.projectId,{id:s.sourceId,title:s.title} as SourceRecord,p.scope.criteria,()=>createdAt);
      return {sourceId:s.sourceId,sourceDigest:s.sourceDigest,decision:result.outcome,criterionIds:result.criterionIds,rationale:result.reasons.join(" "),assessments:result.assessments,limitations:["Title metadata only; abstract/full-text eligibility unknown.","Literal substring term matching is not semantic assessment or scientific inclusion."],status:"Deterministic proposal — Researcher Review Required"};
   });
   const output={projectId:ctx.projectId,proposalOperationId:op,inputDigest:p.inputDigest,approvedScope:p.scope,ownerConfirmation:confirmation,createdAt,algorithm:p.scope.algorithm,proposals,scientificApproval:false,sourceMutation:false,screeningDecisionMade:false,providerCalls:0};
   if(Buffer.byteLength(JSON.stringify(output),"utf8")>450000)return error("Bounded screening output exceeds durable storage limit.");
   return {outputArtifactId:"screening-"+p.inputDigest.slice(0,48),outputPayload:output,value:output};
 });
 const current=await store.transaction(async tx=>{const a=await screeningInputs(ctx,tx,op);if(a.inputDigest!==p.inputDigest)return error("Screening scope changed before readback.");return readScreeningRun(ctx,tx,op,p.inputDigest);});
 if(!current||current.state!=="Completed")return error("Exact screening checkpoint completion not established.");
 return {status:"screening-prepared",run:current,replayed:execution.replayed,scientificApproval:false,sourceMutation:false};
}
function documentSummary(doc:CorpusDocument){return {documentId:doc.documentId,projectId:doc.projectId,sourceId:doc.sourceId,sourceTitle:doc.sourceTitle,documentHash:doc.documentHash,documentVersion:doc.documentVersion,filename:doc.job.filename,format:doc.job.formatCategory,chunkCount:doc.chunks.length,parser:doc.job.parserProvenance,rightsBasis:doc.rightsBasis,createdAt:doc.createdAt,warnings:doc.warnings};}
export async function uploadGovernedLiteratureDocument(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
  if(!exact(body,["proposalOperationId","sourceId","documentVersion","filename","fileBase64","expectedHash","rightsBasis","confirmedRights","confirmedSourceMatch"]) || !boundedId(body.sourceId) || typeof body.documentVersion!=="string" || !/^[a-zA-Z0-9._-]{1,60}$/.test(body.documentVersion) || typeof body.filename!=="string" || !/^[^\/\\\x00-\x1f]{1,120}\.(txt|md|pdf)$/i.test(body.filename) || typeof body.fileBase64!=="string" || body.fileBase64.length>Math.ceil(MAX_PDF_BYTES/3)*4 || typeof body.expectedHash!=="string" || !SHA256.test(body.expectedHash) || !text(body.rightsBasis) || body.confirmedRights!==true || body.confirmedSourceMatch!==true)return error("Provide a supported TXT/Markdown (48 KiB) or PDF (256 KiB), SHA-256, source/version and explicit rights/source confirmation.","INVALID_OPERATION_REQUEST");
  const op=operation(body.proposalOperationId),sourceId=body.sourceId as string,version=body.documentVersion as string,base64=body.fileBase64 as string;
  const bytes=Buffer.from(base64,"base64");
  const isPdf=body.filename.toLowerCase().endsWith(".pdf");
  if(!bytes.length || bytes.length>(isPdf?MAX_PDF_BYTES:MAX_DOCUMENT_BYTES) || bytes.toString("base64")!==base64 || hashBytes(bytes)!==body.expectedHash)return error("File bytes or SHA-256 do not match.","INVALID_OPERATION_REQUEST");
  if(isPdf){if(!hasPdfMagic(bytes))return error("PDF signature or end marker is invalid.","INVALID_OPERATION_REQUEST");}
  else {
    let decoded:string;try{decoded=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return error("Valid UTF-8 text required.","INVALID_OPERATION_REQUEST");}
    if(!decoded.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(decoded))return error("Nonempty UTF-8 text, not binary data, required.","INVALID_OPERATION_REQUEST");
  }
  const store=requireStore(ctx),timestamp=now(),documentId=`doc-${digest({op,sourceId,version}).slice(0,48)}`;
  const initial=await store.transaction(async tx=>{
    const binding=await requireImportedSource(ctx,tx,op,sourceId);
    const prior=await tx.get(documentPath(ctx,documentId));
    if(prior===null)return {...binding,existing:null};
    const existing=await validatedDocument(ctx,tx,op,documentId,prior);
    if(existing.documentHash!==body.expectedHash || existing.rightsBasis!==String(body.rightsBasis).trim() || existing.job.filename!==body.filename)return error("This immutable version exists with different bytes or rights; use a new version.","OPERATION_IDENTITY_CONFLICT");
    return {...binding,existing};
  });
  if(initial.existing)return {status:"indexed",document:documentSummary(initial.existing),replayed:true};
  const job=await routeDocumentIngestion({projectId:ctx.projectId,filename:body.filename,mimeType:isPdf?"application/pdf":body.filename.toLowerCase().endsWith(".md")?"text/markdown":"text/plain",content:bytes,createdByUid:ctx.actor.uid,artifactId:documentId}, isPdf?{PDF:localPdfParser}:{},()=>timestamp);
  if(job.status!=="Parsed" || job.sha256!==body.expectedHash || job.extractedBlocks.length>256)return error(job.errors[0] || "Document parsing failed or exceeded bounded section count.");
  const chunked=await createFullTextChunks({job,sourceId,documentVersion:version},()=>timestamp);
  if(!chunked.chunks.length || chunked.chunks.length>256 || chunked.chunks.some(chunk=>!traceChunkToDocumentLocation(chunk,job)))return error("No traceable bounded text chunks available.");
  const doc:CorpusDocument=JSON.parse(JSON.stringify({documentId,projectId:ctx.projectId,proposalOperationId:op,sourceId,returnedSourceId:initial.record.sourceId,sourceTitle:initial.record.title,sourceDigest:initial.sourceDigest,receiptDigest:initial.receiptDigest,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,rightsBasis:String(body.rightsBasis).trim(),documentVersion:version,documentHash:job.sha256,fileBase64:base64,job,chunks:chunked.chunks,warnings:[...job.warnings,...chunked.warnings],createdAt:timestamp}));
  if(Buffer.byteLength(JSON.stringify(doc))>600_000)return error("Document/chunk storage limit exceeded.");
  return store.transaction(async tx=>{
    const latest=await requireImportedSource(ctx,tx,op,sourceId);
    if(latest.receiptDigest!==initial.receiptDigest || latest.sourceDigest!==initial.sourceDigest)return error("Source receipt changed before storage.");
    const prior=await tx.get(documentPath(ctx,documentId));
    if(prior!==null){
      const existing=await validatedDocument(ctx,tx,op,documentId,prior);
      if(existing.documentHash!==doc.documentHash || existing.rightsBasis!==doc.rightsBasis || existing.job.filename!==doc.job.filename)return error("This immutable version exists with different bytes or rights; use a new version.","OPERATION_IDENTITY_CONFLICT");
      return {status:"indexed",document:documentSummary(existing),replayed:true};
    }
    tx.create(documentPath(ctx,documentId),{payload:doc,payloadDigest:digest(doc),immutable:true});
    return {status:"indexed",document:documentSummary(doc),replayed:false};
  });
}
async function validatedDocument(ctx:Context,tx:WorkflowTransaction,op:string,id:string,raw:unknown):Promise<CorpusDocument>{
  if(!obj(raw) || raw.immutable!==true || !obj(raw.payload) || raw.payloadDigest!==digest(raw.payload))return error("Document integrity check failed.");
  const doc=raw.payload as unknown as CorpusDocument;
  if(doc.documentId!==id || doc.projectId!==ctx.projectId || doc.proposalOperationId!==op || doc.actorUid!==ctx.actor.uid || doc.actorEmail!==ctx.actor.email || !text(doc.rightsBasis) || !SHA256.test(doc.documentHash) || hashBytes(Buffer.from(doc.fileBase64,"base64"))!==doc.documentHash || doc.job.projectId!==ctx.projectId || doc.job.sha256!==doc.documentHash || doc.job.artifactId!==id || doc.job.status!=="Parsed" || !Array.isArray(doc.chunks) || doc.chunks.length<1 || doc.chunks.length>256 || doc.chunks.some(c=>c.projectId!==ctx.projectId || c.sourceId!==doc.sourceId || c.documentVersion!==doc.documentVersion || c.documentHash!==doc.documentHash || (!traceChunkToDocumentLocation(c,doc.job) || (c.textSha256!==undefined && c.textSha256!==hashBytes(Buffer.from(c.text,"utf8"))) || (doc.job.formatCategory==="PDF" && (!c.textSha256 || !c.page || c.surroundingContext.sourceLocation!==`page:${c.page}`)))))return error("Document/chunk provenance invalid.");
  const binding=await requireImportedSource(ctx,tx,op,doc.sourceId);
  if(doc.receiptDigest!==binding.receiptDigest || doc.sourceDigest!==binding.sourceDigest || doc.returnedSourceId!==binding.record.sourceId)return error("Document source receipt no longer matches.");
  return doc;
}
export async function inspectGovernedLiteratureDocument(ctx:Context,body:unknown){
  if(!exact(body,["proposalOperationId","sourceId","documentVersion"]) || !boundedId(body.sourceId) || typeof body.documentVersion!=="string" || !/^[a-zA-Z0-9._-]{1,60}$/.test(body.documentVersion))return error("Exact source and indexed version required.","INVALID_OPERATION_REQUEST");
  const op=operation(body.proposalOperationId),id=`doc-${digest({op,sourceId:body.sourceId,version:body.documentVersion}).slice(0,48)}`;
  return requireStore(ctx).transaction(async tx=>{
    const doc=await validatedDocument(ctx,tx,op,id,await tx.get(documentPath(ctx,id)));
    if(doc.sourceId!==body.sourceId || doc.documentVersion!==body.documentVersion)return error("Document source/version mismatch.");
    return {status:"indexed",document:documentSummary(doc)};
  });
}
type SystematicProof=Awaited<ReturnType<typeof requireCurrentIncludedSystematicReport>>;
async function systematicProof(ctx:Context,tx:WorkflowTransaction,doc:CorpusDocument,timestamp:string):Promise<SystematicProof|null>{
 const p=await currentProject(ctx,tx);
 if(p.projectType!=="Systematic review")return null;
 const proof=await requireCurrentIncludedSystematicReport(ctx,tx,{proposalOperationId:doc.proposalOperationId,sourceId:doc.sourceId,returnedSourceId:doc.returnedSourceId,sourceDigest:doc.sourceDigest,receiptDigest:doc.receiptDigest,documentId:doc.documentId,documentHash:doc.documentHash,documentVersion:doc.documentVersion,chunkCount:doc.chunks.length});
 await verifyGovernedSourceApproval(ctx,tx,doc.proposalOperationId,doc.sourceId,timestamp);
 return proof;
}
const passageKey=(documentId:string,chunkId:string,proof:SystematicProof|null)=>digest({documentId,chunkId,...(proof?{systematicProof:proof}:{})});
type GovernedEvidenceFilters={sourceIds?:string[];yearFrom?:number;yearTo?:number;studyDesign?:string;sourceVerification?:"Registry verified"|"Not currently verified"};
type GovernedSourceFilterMetadata={sourceId:string;publicationYear:number|null;studyDesign:string|null;studyDesignBasis:"Researcher reported"|"Not recorded";sourceVerification:"Registry verified"|"Not currently verified"};
function readEvidenceFilters(body:Record<string,unknown>):GovernedEvidenceFilters{
 const f=body.filters;if(f===undefined)return {};
 if(!obj(f)||Object.keys(f).some(k=>!["sourceIds","yearFrom","yearTo","studyDesign","sourceVerification"].includes(k)))return error("Invalid source filters.","INVALID_OPERATION_REQUEST");
 if(f.sourceIds!==undefined&&(!Array.isArray(f.sourceIds)||f.sourceIds.length<1||f.sourceIds.length>8||!f.sourceIds.every(boundedId)||new Set(f.sourceIds).size!==f.sourceIds.length))return error("Invalid source ID filter.","INVALID_OPERATION_REQUEST");
 for(const key of ["yearFrom","yearTo"])if(f[key]!==undefined&&(!Number.isSafeInteger(f[key])||Number(f[key])<1000||Number(f[key])>2100))return error("Publication year filter must be 1000–2100.","INVALID_OPERATION_REQUEST");
 if(f.yearFrom!==undefined&&f.yearTo!==undefined&&Number(f.yearFrom)>Number(f.yearTo))return error("Publication year bounds reversed.","INVALID_OPERATION_REQUEST");
 if(f.studyDesign!==undefined&&(typeof f.studyDesign!=="string"||!f.studyDesign.trim()||f.studyDesign.length>120))return error("Invalid researcher-reported study design filter.","INVALID_OPERATION_REQUEST");
 if(f.sourceVerification!==undefined&&!["Registry verified","Not currently verified"].includes(String(f.sourceVerification)))return error("Invalid source verification filter.","INVALID_OPERATION_REQUEST");
 return f as GovernedEvidenceFilters;
}
function matchesEvidenceFilter(metadata:GovernedSourceFilterMetadata,f:GovernedEvidenceFilters){
 return (!f.sourceIds||f.sourceIds.includes(metadata.sourceId))&&(f.yearFrom===undefined||(metadata.publicationYear!==null&&metadata.publicationYear>=f.yearFrom))&&(f.yearTo===undefined||(metadata.publicationYear!==null&&metadata.publicationYear<=f.yearTo))&&(!f.studyDesign||(metadata.studyDesign!==null&&metadata.studyDesign.trim().toLowerCase()===f.studyDesign.trim().toLowerCase()))&&(!f.sourceVerification||metadata.sourceVerification===f.sourceVerification);
}
async function currentSourceFilterMetadata(ctx:Context,tx:WorkflowTransaction,op:string,doc:CorpusDocument,timestamp:string,registryRequired=false){
 const binding=await requireImportedSource(ctx,tx,op,doc.sourceId);
 let sourceCheckId:string|null=null;
 try{sourceCheckId=(await verifyGovernedSourceApproval(ctx,tx,op,doc.sourceId,timestamp)).checkId;}catch(e){if(registryRequired||!(e instanceof WorkflowOrchestrationError)||e.code!=="PREREQUISITES_BLOCKED")throw e;}
 const year=binding.record.year;
 // Date is immutable provider publication year, never file ingestion date. Design is explicitly researcher-reported current project metadata; no inference.
 const studyDesign=typeof binding.source.studyDesign==="string"&&binding.source.studyDesign.trim()&&!["unknown","not recorded","not available"].includes(binding.source.studyDesign.trim().toLowerCase())?binding.source.studyDesign.trim():null;
 const metadata:GovernedSourceFilterMetadata={sourceId:doc.sourceId,publicationYear:Number.isSafeInteger(year)?year!:null,studyDesign,studyDesignBasis:studyDesign?"Researcher reported":"Not recorded",sourceVerification:sourceCheckId?"Registry verified":"Not currently verified"};
 return {metadata,sourceCheckId,project:binding.project};
}
async function currentHitEvidence(ctx:Context,tx:WorkflowTransaction,project:ProjectState,doc:CorpusDocument,chunk:FullTextChunk,timestamp:string){
 const candidates=(project.evidenceRecords||[]).filter(e=>e.governedProvenance?.documentId===doc.documentId&&e.paragraphOrChunkRef===chunk.chunkId&&e.documentHash===doc.documentHash&&e.documentVersion===doc.documentVersion);
 if(candidates.length!==1)return {verification:"Needs Review",evidenceStatus:candidates.length?"Ambiguous; no current evidence ID":"Not approved"};
 try{
  const binding=await claimEvidenceBinding(ctx,tx,project,candidates[0].evidenceId,timestamp);
  if(binding.documentId!==doc.documentId||binding.chunkId!==chunk.chunkId||binding.sourceId!==doc.sourceId)return {verification:"Needs Review",evidenceStatus:"Current evidence proof mismatch"};
  return {verification:"Researcher Verified",evidenceStatus:"Current exact approval",evidenceId:binding.evidenceId};
 }catch(e){if(!(e instanceof WorkflowOrchestrationError)||e.code!=="PREREQUISITES_BLOCKED")throw e;return {verification:"Needs Review",evidenceStatus:"Historical approval; current proof unavailable"};}
}
export async function queryGovernedLiteratureEvidence(ctx:Context,body:unknown){
  if(!(exact(body,["proposalOperationId","documentIds","query","limit"])||exact(body,["proposalOperationId","documentIds","query","limit","filters"])) || !Array.isArray(body.documentIds) || body.documentIds.length<1 || body.documentIds.length>8 || !body.documentIds.every(id=>typeof id==="string"&&docIdPattern.test(id)) || new Set(body.documentIds).size!==body.documentIds.length || !text(body.query) || !Number.isSafeInteger(body.limit) || Number(body.limit)<1 || Number(body.limit)>10)return error("Provide up to eight indexed document IDs, query, and 1–10 result limit.","INVALID_OPERATION_REQUEST");
  const op=operation(body.proposalOperationId),filters=readEvidenceFilters(body);
  return requireStore(ctx).transaction(async tx=>{
    await currentProject(ctx,tx);
    const documents:CorpusDocument[]=[];
    for(const id of body.documentIds as string[])documents.push(await validatedDocument(ctx,tx,op,id,await tx.get(documentPath(ctx,id))));
    const timestamp=new Date().toISOString(),selected: {doc:CorpusDocument;metadata:GovernedSourceFilterMetadata;project:ProjectState}[]=[];
    for(const doc of documents){await systematicProof(ctx,tx,doc,timestamp);const meta=await currentSourceFilterMetadata(ctx,tx,op,doc,timestamp);if(matchesEvidenceFilter(meta.metadata,filters))selected.push({doc,...meta});}
    const chunks=selected.flatMap(row=>row.doc.chunks),hits=retrieveEvidence(body.query as string,chunks,[],{projectId:ctx.projectId},Number(body.limit));
    const results=await Promise.all(hits.map(async hit=>{
      const row=selected.find(d=>d.doc.chunks.some(c=>c.chunkId===hit.chunkId))!,doc=row.doc,chunk=doc.chunks.find(c=>c.chunkId===hit.chunkId)!;
      return {...hit,...row.metadata,documentId:doc.documentId,sourceTitle:doc.sourceTitle,sourceLocation:chunk.surroundingContext.sourceLocation,characterStart:chunk.surroundingContext.characterStart,characterEnd:chunk.surroundingContext.characterEnd,parserId:chunk.provenance.parserId,parserVersion:chunk.provenance.parserVersion,chunkHash:hashBytes(Buffer.from(chunk.text,"utf8")),...await currentHitEvidence(ctx,tx,row.project,doc,chunk,timestamp)};
    }));
    return {status:results.length?"Completed":"No Results",method:"Deterministic lexical term overlap",projectId:ctx.projectId,documents:documents.map(documentSummary),results,chunkCount:chunks.length,excludedDocumentCount:documents.length-selected.length,filters,externalCalls:0};
  });
}
/** Authenticated catalogue of configured local model identities; status is configuration only, not provider health. */
export async function listGovernedSemanticModels(ctx:Context,body:unknown){
 if(!exact(body,["proposalOperationId"]))return error("Exact approved workflow required.","INVALID_OPERATION_REQUEST");
 const op=operation(body.proposalOperationId);
 return requireStore(ctx).transaction(async tx=>{await verifyApproval(ctx,tx,op);const models=configuredLocalSemanticAdapters().map(a=>({modelKey:semanticModelIdentity(a.model),model:a.model}));return {status:"ok",projectId:ctx.projectId,models,defaultModelKey:models[0]?.modelKey??null,availability:models.length?"Configured — runtime not yet checked":"Not Configured",externalCalls:0};});
}
/** Versioned server-only semantic index; provenance remains owned by original document/chunk records. */
export async function queryGovernedSemanticEvidence(ctx:Context,body:unknown,adapter:SemanticAdapter|null|undefined=undefined){
 if(!(exact(body,["proposalOperationId","documentIds","query","limit","confirmedLocalProcessing"])||exact(body,["proposalOperationId","documentIds","query","limit","confirmedLocalProcessing","filters"])||exact(body,["proposalOperationId","documentIds","query","limit","confirmedLocalProcessing","modelKey"])||exact(body,["proposalOperationId","documentIds","query","limit","confirmedLocalProcessing","filters","modelKey"]))||("modelKey" in body&&(typeof body.modelKey!=="string"||!/^[a-f0-9]{64}$/.test(body.modelKey)))||body.confirmedLocalProcessing!==true||!Array.isArray(body.documentIds)||body.documentIds.length<1||body.documentIds.length>8||!body.documentIds.every(id=>typeof id==="string"&&docIdPattern.test(id))||new Set(body.documentIds).size!==body.documentIds.length||!text(body.query)||!Number.isSafeInteger(body.limit)||Number(body.limit)<1||Number(body.limit)>10)return error("Exact bounded document selection and explicit local processing consent required.","INVALID_OPERATION_REQUEST");
 const op=operation(body.proposalOperationId),store=requireStore(ctx),ids=body.documentIds as string[],filters=readEvidenceFilters(body);
 const load=async(tx:WorkflowTransaction)=>{
  await currentProject(ctx,tx);
  const rows: {doc:CorpusDocument;proof:SystematicProof|null;registry:string;metadata:GovernedSourceFilterMetadata;project:ProjectState}[]=[];
  for(const id of ids){
   const doc=await validatedDocument(ctx,tx,op,id,await tx.get(documentPath(ctx,id)));
   const timestamp=new Date().toISOString(),proof=await systematicProof(ctx,tx,doc,timestamp);
   const meta=await currentSourceFilterMetadata(ctx,tx,op,doc,timestamp,true);
   if(matchesEvidenceFilter(meta.metadata,filters))rows.push({doc,proof,registry:meta.sourceCheckId!,...meta});
  }
  if(rows.reduce((sum,row)=>sum+row.doc.chunks.length,0)>64)return error("Semantic selection limited to 64 exact chunks.");
  return rows;
 };
 // RBAC and current source validation precede provider status or processing.
 const snapshot=await store.transaction(load);
 const requested="modelKey" in body?String(body.modelKey):null;
 const configured=adapter===undefined;const choices=configured?configuredLocalSemanticAdapters():adapter?[adapter]:[];
 const selected=requested?choices.find(a=>semanticModelIdentity(a.model)===requested):choices[0];
 if(!selected)return error("Selected local semantic embedding model Not Configured or no longer allowed. Select a configured model or lexical search explicitly; no automatic fallback.");
 adapter=selected;
 const model=adapter.model,modelKey=semanticModelIdentity(model);
 if(!snapshot.length)return {status:"No Results",method:"Local embedding cosine similarity",projectId:ctx.projectId,model,modelKey,documents:[],results:[],chunkCount:0,excludedDocumentCount:ids.length,filters,externalCalls:0,limitations:"No documents meet source filters."};
 if(!Number.isSafeInteger(model.dimension)||model.dimension<2||model.dimension>2048)return error("Invalid semantic model dimension.");
 const bindings=(rows:typeof snapshot)=>rows.flatMap(({doc,proof,registry,metadata,project})=>doc.chunks.map(chunk=>({doc,chunk,metadata,project,binding:{projectId:ctx.projectId,proposalOperationId:op,sourceId:doc.sourceId,documentId:doc.documentId,documentHash:doc.documentHash,documentVersion:doc.documentVersion,chunkId:chunk.chunkId,chunkHash:hashBytes(Buffer.from(chunk.text,"utf8")),sourceDigest:doc.sourceDigest,receiptDigest:doc.receiptDigest,sourceCheckId:registry,systematicProof:proof,model}})));
 const initial=bindings(snapshot),signature=digest(initial.map(b=>({binding:b.binding,metadata:b.metadata})));
 const path=(binding:unknown)=>`${root(ctx.projectId)}/semanticEmbeddings/${digest(binding)}`;
 const read=async(tx:WorkflowTransaction,entries:typeof initial)=>{
  const vectors: (number[]|null)[]=[];
  for(const entry of entries){
   const raw=await tx.get(path(entry.binding));
   if(raw===null){vectors.push(null);continue;}
   if(!obj(raw)||raw.immutable!==true||!obj(raw.payload)||raw.payloadDigest!==digest(raw.payload)||digest(raw.payload.binding)!==digest(entry.binding)||typeof raw.payload.generatedAt!=="string")return error("Stored embedding integrity invalid.");
   const v=validateStoredUnitVector(raw.payload.vector,model.dimension);
   // Legacy indexes remain historically unbound. New indexes carry exact gateway proof.
   if(raw.payload.gateway!==undefined){const g=raw.payload.gateway as any;if(!g||typeof g.traceId!=="string"||!Number.isSafeInteger(g.vectorIndex))return error("Embedding gateway binding invalid.");const a=await tx.get(`projects/${ctx.projectId}/aiEmbeddingAttempts/${g.traceId}`) as any,e=await tx.get(`projects/${ctx.projectId}/aiEmbeddingEvents/${g.traceId}`) as any;if(!exactEmbeddingTerminal(a,e)||a.attempt.mode!=="document"||a.attempt.projectId!==ctx.projectId||a.attempt.modelKey!==modelKey||a.attempt.inputArtifactIds[g.vectorIndex]!==entry.chunk.chunkId||e.terminal.outputVectorDigests[g.vectorIndex]!==digest(v))return error("Embedding gateway output provenance invalid.");}
   vectors.push(v);
  }return vectors;
 };
 const existing=await store.transaction(async tx=>{const current=bindings(await load(tx));if(digest(current.map(b=>({binding:b.binding,metadata:b.metadata})))!==signature)return error("Semantic source selection changed.");return read(tx,current);});
 const vectors=existing.slice(),missing=existing.flatMap((v,i)=>v===null?[i]:[]);
 const traceRefs=new Map<number,{traceId:string;vectorIndex:number}>();
 const authorize=async(tx:WorkflowTransaction)=>{const current=bindings(await load(tx));if(configured&&!configuredLocalSemanticAdapters().some(a=>semanticModelIdentity(a.model)===modelKey)||digest(current.map(b=>({binding:b.binding,metadata:b.metadata})))!==signature)return error("Semantic source/model selection changed before provider call.");};
 let queryVector:number[];
 try{
  const execute=(texts:readonly string[],mode:"query"|"document",inputArtifactIds:string[])=>AiGateway.executeEmbedding({projectId:ctx.projectId,actor:ctx.actor,store,adapter:selected,mode,texts,inputArtifactIds,selectionDigest:signature,authorize});
  const q=await execute([String(body.query).trim()],"query",initial.map(e=>e.chunk.chunkId));queryVector=q.vectors[0];
  for(let start=0;start<missing.length;start+=16){const batch=missing.slice(start,start+16),result=await execute(batch.map(i=>initial[i].chunk.text),"document",batch.map(i=>initial[i].chunk.chunkId));batch.forEach((i,j)=>{vectors[i]=result.vectors[j];traceRefs.set(i,{traceId:result.traceId,vectorIndex:j});});}
 }catch{return error("Local semantic embedding failed safely; no results or fallback returned.");}
 return store.transaction(async tx=>{
  const current=bindings(await load(tx));if(configured&&!configuredLocalSemanticAdapters().some(a=>semanticModelIdentity(a.model)===modelKey))return error("Configured semantic model changed during processing.");if(digest(current.map(b=>({binding:b.binding,metadata:b.metadata})))!==signature)return error("Semantic source selection changed during processing.");
  const saved=await read(tx,current);
  for(let i=0;i<current.length;i++)if(saved[i])vectors[i]=saved[i];
  const ranked=current.map((entry,i)=>({entry,score:cosineScore(queryVector,vectors[i]!)})).filter(hit=>hit.score>0).sort((a,b)=>b.score-a.score||a.entry.chunk.chunkId.localeCompare(b.entry.chunk.chunkId)).slice(0,Number(body.limit));
  const timestamp=new Date().toISOString();
  const results=await Promise.all(ranked.map(async({entry:{doc,chunk,binding,metadata,project},score})=>({documentId:doc.documentId,sourceId:doc.sourceId,sourceTitle:doc.sourceTitle,...metadata,chunkId:chunk.chunkId,documentHash:doc.documentHash,documentVersion:doc.documentVersion,chunkHash:binding.chunkHash,text:chunk.text,...(chunk.page!==undefined?{page:chunk.page}:{}),...(chunk.section?{section:chunk.section}:{}),sourceLocation:chunk.surroundingContext.sourceLocation,characterStart:chunk.surroundingContext.characterStart,characterEnd:chunk.surroundingContext.characterEnd,parserId:chunk.provenance.parserId,parserVersion:chunk.provenance.parserVersion,score,...await currentHitEvidence(ctx,tx,project,doc,chunk,timestamp)})));
  // Firestore requires all transactional reads, including current evidence proofs, before writes.
  for(let i=0;i<current.length;i++)if(!saved[i]){const payload={binding:current[i].binding,vector:vectors[i],generatedAt:timestamp,gateway:traceRefs.get(i)!};tx.create(path(current[i].binding),{immutable:true,payload,payloadDigest:digest(payload)});}
  return {status:results.length?"Completed":"No Results",method:"Local embedding cosine similarity",projectId:ctx.projectId,model,modelKey,documents:snapshot.map(row=>documentSummary(row.doc)),results,chunkCount:current.length,excludedDocumentCount:ids.length-snapshot.length,filters,externalCalls:0,limitations:"Cosine similarity ranks relevance only; no truth, verification, or scientific support inferred. No calibrated threshold or external reranker."};
 });
}
export async function reviewGovernedLiteraturePassage(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
  if(!exact(body,["proposalOperationId","documentId","chunkId","decision","rationale"]) || typeof body.documentId!=="string" || !docIdPattern.test(body.documentId) || typeof body.chunkId!=="string" || !/^chunk-[a-f0-9]{24}$/.test(body.chunkId) || !["Relevant","Not relevant"].includes(String(body.decision)) || !text(body.rationale))return error("Explicit passage relevance review and rationale required.","INVALID_OPERATION_REQUEST");
  const op=operation(body.proposalOperationId),documentId=body.documentId as string;
  return requireStore(ctx).transaction(async tx=>{
    const doc=await validatedDocument(ctx,tx,op,documentId,await tx.get(documentPath(ctx,documentId)));
    const proof=await systematicProof(ctx,tx,doc,now());
    const chunk=doc.chunks.find(c=>c.chunkId===body.chunkId);if(!chunk)return error("Passage is not in the exact indexed document.");
    const path=`${root(ctx.projectId)}/literaturePassageReviews/${passageKey(documentId,chunk.chunkId,proof)}`;
    const prior=await tx.get(path);
    const record={projectId:ctx.projectId,proposalOperationId:op,documentId,sourceId:doc.sourceId,...(proof?{systematicProof:proof}:{}),chunkId:chunk.chunkId,documentHash:doc.documentHash,documentVersion:doc.documentVersion,exactPassage:chunk.text,chunkHash:hashBytes(Buffer.from(chunk.text,"utf8")),...(chunk.page!==undefined?{page:chunk.page}:{}),sourceLocation:chunk.surroundingContext.sourceLocation,characterStart:chunk.surroundingContext.characterStart,characterEnd:chunk.surroundingContext.characterEnd,receiptDigest:doc.receiptDigest,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,decision:body.decision,rationale:String(body.rationale).trim(),reviewedAt:now(),verification:"Needs Review",immutable:true};
    if(prior!==null){
      // R03d text reviews predate chunk hashes; compare a derived legacy hash
      // without rewriting the immutable prior record or promoting verification.
      if(!obj(prior))return error("Invalid immutable passage review.");
      const comparable={...prior,reviewedAt:record.reviewedAt,...(prior.chunkHash===undefined && doc.job.formatCategory!=="PDF"?{chunkHash:hashBytes(Buffer.from(String(prior.exactPassage),"utf8"))}:{})};
      if(digest(comparable)!==digest(record))return error("Conflicting immutable passage review.","OPERATION_IDENTITY_CONFLICT");return {status:"reviewed",record:prior,replayed:true};
    }
    tx.create(path,record);return {status:"reviewed",record,replayed:false};
  });
}

const CHECK_TTL_MS=24*60*60*1000;
const sourceCheckPath=(ctx:Context,id:string)=>`${root(ctx.projectId)}/sourceRegistryChecks/${id}`;
const sourceLatestPath=(ctx:Context,op:string,sourceId:string)=>`${root(ctx.projectId)}/latestSourceRegistryChecks/${digest({op,sourceId})}`;
const sourceApprovalPath=(ctx:Context,id:string)=>`${root(ctx.projectId)}/sourceRegistryApprovals/${id}`;
function checkIdValid(value:unknown):value is string{return typeof value==="string" && /^srcchk-[a-f0-9]{48}$/.test(value);}
function revisions(body:Record<string,unknown>){return Number.isSafeInteger(body.expectedRevision)&&Number(body.expectedRevision)>=0&&Number.isSafeInteger(body.expectedVersion)&&Number(body.expectedVersion)>=1;}
function requireVersion(project:ProjectState,body:Record<string,unknown>){if(project.submissionState==="Submission Ready" || (project.version||1)!==body.expectedVersion || (project.trustedTransitionIntegrity?.revision||0)!==body.expectedRevision)return error("Project version/revision changed or locked. Reload before approval.","OPERATION_IDENTITY_CONFLICT");}
function checkIdentity(binding:Awaited<ReturnType<typeof requireImportedSource>>){
  const expected=registryIdentity(binding.record),current=registryIdentity(binding.source);
  if(!registryIdentityMatches(expected,current))return error("Exact current bibliographic identity must match the imported receipt and include DOI, title, authors, year and venue.");
  return expected!;
}
export async function checkGovernedSourceRegistry(ctx:Context,body:unknown,fetchImpl:typeof fetch=fetch,now=()=>new Date().toISOString()){
  if(!(exact(body,["proposalOperationId","sourceId","checkKey","confirmedPublicRegistryLookup"])||exact(body,["proposalOperationId","sourceId","checkKey","confirmedPublicRegistryLookup","confirmedPublicReconciliation"])&&body.confirmedPublicReconciliation===true)||!boundedId(body.sourceId)||typeof body.checkKey!=="string"||! /^(?:[a-zA-Z0-9_-]{8,100})$/.test(body.checkKey)||body.confirmedPublicRegistryLookup!==true)return error("Explicit public exact DOI lookup consent and operation key required.","INVALID_OPERATION_REQUEST");
  const op=operation(body.proposalOperationId),sourceId=body.sourceId as string,id=`srcchk-${digest({op,sourceId,key:body.checkKey,actorUid:ctx.actor.uid}).slice(0,48)}`,store=requireStore(ctx);
  const claimed=await store.transaction(async tx=>{
    const binding=await requireImportedSource(ctx,tx,op,sourceId),identity=checkIdentity(binding),path=sourceCheckPath(ctx,id);
    const old=await tx.get(path);
    if(old!==null){
      if(!obj(old)||old.projectId!==ctx.projectId||old.actorUid!==ctx.actor.uid||old.actorEmail!==ctx.actor.email||old.proposalOperationId!==op||old.sourceId!==sourceId||old.sourceDigest!==binding.sourceDigest||old.receiptDigest!==binding.receiptDigest||old.identityDigest!==digest(identity))return error("Registry check operation conflicts with current source.","OPERATION_IDENTITY_CONFLICT");
      if(old.state!=="Completed"||!obj(old.result)||old.resultDigest!==digest(old.result))return error("Registry operation is incomplete; start a new explicitly authorized check.","OPERATION_IDENTITY_CONFLICT");
      return {binding,identity,prior:old};
    }
    const record={projectId:ctx.projectId,proposalOperationId:op,sourceId,checkId:id,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,sourceDigest:binding.sourceDigest,receiptDigest:binding.receiptDigest,identityDigest:digest(identity),state:"Pending",createdAt:now()};
    tx.create(path,record);tx.set(sourceLatestPath(ctx,op,sourceId),{checkId:id,actorUid:ctx.actor.uid,state:"Pending"});
    return {binding,identity,prior:null};
  });
  if(claimed.prior)return {status:"checked",checkId:id,result:claimed.prior.result as unknown as RegistryCheck,replayed:true};
  const result=JSON.parse(JSON.stringify(await checkCrossrefRegistry(claimed.identity,fetchImpl,now,body.confirmedPublicReconciliation===true))) as RegistryCheck;
  return store.transaction(async tx=>{
    const binding=await requireImportedSource(ctx,tx,op,sourceId),current=checkIdentity(binding);
    const path=sourceCheckPath(ctx,id),old=await tx.get(path),latest=await tx.get(sourceLatestPath(ctx,op,sourceId));
    if(!obj(old)||old.state!=="Pending"||!obj(latest)||latest.checkId!==id||binding.sourceDigest!==claimed.binding.sourceDigest||binding.receiptDigest!==claimed.binding.receiptDigest||digest(current)!==digest(claimed.identity))return error("Registry check became stale before recording result.","OPERATION_IDENTITY_CONFLICT");
    tx.set(path,{...old,state:"Completed",result,resultDigest:digest(result),completedAt:now()});tx.set(sourceLatestPath(ctx,op,sourceId),{checkId:id,actorUid:ctx.actor.uid,state:"Completed"});
    return {status:"checked",checkId:id,result,replayed:false};
  });
}
async function verifiedRegistryCheck(ctx:Context,tx:WorkflowTransaction,op:string,sourceId:string,id:string,binding:Awaited<ReturnType<typeof requireImportedSource>>,now:string){
  const check=await tx.get(sourceCheckPath(ctx,id)),latest=await tx.get(sourceLatestPath(ctx,op,sourceId));
  if(!obj(check)||check.state!=="Completed"||check.projectId!==ctx.projectId||check.checkId!==id||check.actorUid!==ctx.actor.uid||check.actorEmail!==ctx.actor.email||check.proposalOperationId!==op||check.sourceId!==sourceId||check.receiptDigest!==binding.receiptDigest||check.sourceDigest!==binding.sourceDigest||check.identityDigest!==digest(checkIdentity(binding))||!obj(check.result)||check.resultDigest!==digest(check.result)||!obj(latest)||latest.checkId!==id||latest.state!=="Completed")return error("Current attributable completed registry check required.");
  const result=check.result as unknown as RegistryCheck,age=Date.parse(now)-Date.parse(result.retrievedAt);
  if(result.status!=="Match"||!result.responseSha256||!SHA256.test(result.responseSha256)||result.integrity?.status!=="Clear"||!registryResultMatches(checkIdentity(binding),result)||!Number.isFinite(age)||age<0||age>CHECK_TTL_MS)return error("Registry check is stale, mismatched, or adverse. Source remains pending.");
  return result;
}
function upgradeSeal(project:ProjectState,updated:ProjectState,id:string,timestamp:string):ProjectState{
  const prior=project.trustedTransitionIntegrity;
  if(!prior||!prior.trustedServerCreated)return error("Existing audited import seal required.");
  if(prior.schemaVersion!==2 && ((project.sources||[]).some(s=>s.verificationState==="Verified"||s.state==="Metadata Verified")||(project.evidenceRecords||[]).some(e=>e.verification==="Researcher Verified"||e.researcherReview?.status==="Verified")||(project.claims||[]).some(c=>c.verificationStatus==="Verified"||c.state==="Verified")))return error("Legacy verified state lacks authoritative literature receipts; cannot silently migrate.");
  const integrity:TrustedTransitionIntegrity={schemaVersion:2,revision:prior.revision+1,digest:"",lastTransitionId:id,updatedAt:timestamp,trustedServerCreated:true};
  const sealed={...updated,version:(project.version||1)+1,updatedAt:timestamp,trustedTransitionIntegrity:integrity};
  return {...sealed,trustedTransitionIntegrity:{...integrity,digest:hashPrivilegedState(sealed)}};
}
function persistGovernedTransition(ctx:Context,tx:WorkflowTransaction,project:ProjectState,sealed:ProjectState,id:string,entityId:string,kind:"GOVERNED_SOURCE_VERIFIED"|"GOVERNED_PASSAGE_VERIFIED"|"GOVERNED_CLAIM_VERIFIED",rationale:string,evidenceIds:string[]=[]){
  const timestamp=sealed.updatedAt;
  tx.set(`projects/${ctx.projectId}`,sealed as unknown as Record<string,unknown>);
  tx.create(`projects/${ctx.projectId}/stateTransitions/${id}`,{id,projectId:ctx.projectId,transitionType:kind,entityType:kind==="GOVERNED_SOURCE_VERIFIED"?"Source":kind==="GOVERNED_CLAIM_VERIFIED"?"Claim":"Evidence",entityId,fromState:"Pending Review",toState:kind==="GOVERNED_SOURCE_VERIFIED"?"Metadata Verified":"Researcher Verified",actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,timestamp,reason:rationale,evidenceRecordIds:kind==="GOVERNED_PASSAGE_VERIFIED"?[entityId]:evidenceIds,trustedServerCreated:true,immutable:true,beforeHash:hashPrivilegedState(project),afterHash:sealed.trustedTransitionIntegrity!.digest});
  tx.create(`projects/${ctx.projectId}/versions/${id}`,{id,version:sealed.version!,timestamp,createdByUid:ctx.actor.uid,createdByEmail:ctx.actor.email!,summary:kind,titleSnapshot:project.title||"",sectionCountSnapshot:project.sections?.length||0});
}
export async function approveGovernedSourceRegistry(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
  if(!exact(body,["proposalOperationId","sourceId","checkId","confirmedIdentity","rationale","expectedRevision","expectedVersion"])||!boundedId(body.sourceId)||!checkIdValid(body.checkId)||body.confirmedIdentity!==true||!text(body.rationale)||!revisions(body))return error("Explicit identity review, exact check and current revision/version required.","INVALID_OPERATION_REQUEST");
  const op=operation(body.proposalOperationId),sourceId=body.sourceId as string,id=body.checkId as string,timestamp=now();
  return requireStore(ctx).transaction(async tx=>{
    const binding=await requireImportedSource(ctx,tx,op,sourceId),project=binding.project,result=await verifiedRegistryCheck(ctx,tx,op,sourceId,id,binding,timestamp);
    const path=sourceApprovalPath(ctx,id),prior=await tx.get(path),transitionId=`source-verified-${digest(id).slice(0,48)}`;
    if(prior!==null){if(!obj(prior)||prior.projectId!==ctx.projectId||prior.sourceId!==sourceId||prior.actorUid!==ctx.actor.uid||prior.rationale!==String(body.rationale).trim()||binding.source.governedVerification?.checkId!==id||binding.source.verificationState!=="Verified")return error("Conflicting source approval receipt.","OPERATION_IDENTITY_CONFLICT");await verifyGovernedSourceApproval(ctx,tx,op,sourceId,timestamp);return {status:"verified",receipt:prior,replayed:true,projectVersion:project.version||1};}
    requireVersion(project,body);
    const governedVerification={checkId:id,transitionId,receiptDigest:binding.receiptDigest,sourceDigest:binding.sourceDigest,registryResponseHash:result.responseSha256!,actorUid:ctx.actor.uid,approvedAt:timestamp};
    const source:SourceRecord={...binding.source,state:"Metadata Verified",verificationState:"Verified",verificationDate:timestamp,integrityVerification:result.integrity,governedVerification};
    const sealed=upgradeSeal(project,{...project,sources:project.sources.map(s=>s.id===sourceId?source:s)},transitionId,timestamp);
    const receipt={projectId:ctx.projectId,proposalOperationId:op,sourceId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,checkId:id,transitionId,sourceDigest:binding.sourceDigest,receiptDigest:binding.receiptDigest,registryResponseHash:result.responseSha256!,rationale:String(body.rationale).trim(),approvedAt:timestamp};
    persistGovernedTransition(ctx,tx,project,sealed,transitionId,sourceId,"GOVERNED_SOURCE_VERIFIED",receipt.rationale);tx.create(path,receipt);
    return {status:"verified",receipt,replayed:false,projectVersion:sealed.version};
  });
}
async function verifyGovernedSourceApproval(ctx:Context,tx:WorkflowTransaction,op:string,sourceId:string,now:string){
  const binding=await requireImportedSource(ctx,tx,op,sourceId),s=binding.source,v=s.governedVerification;
  if(binding.project.trustedTransitionIntegrity?.schemaVersion!==2||s.verificationState!=="Verified"||s.state!=="Metadata Verified"||!v||!checkIdValid(v.checkId)||v.actorUid!==ctx.actor.uid||v.receiptDigest!==binding.receiptDigest||v.sourceDigest!==binding.sourceDigest)return error("Source remains pending authoritative registry approval.");
  const approved=await tx.get(sourceApprovalPath(ctx,v.checkId)),audit=await tx.get(`projects/${ctx.projectId}/stateTransitions/${v.transitionId}`);
  const result=await verifiedRegistryCheck(ctx,tx,op,sourceId,v.checkId,binding,now);
  if(!obj(approved)||approved.projectId!==ctx.projectId||approved.proposalOperationId!==op||approved.sourceId!==sourceId||approved.actorUid!==ctx.actor.uid||approved.actorEmail!==ctx.actor.email||approved.checkId!==v.checkId||approved.transitionId!==v.transitionId||approved.sourceDigest!==v.sourceDigest||approved.receiptDigest!==v.receiptDigest||approved.registryResponseHash!==v.registryResponseHash||result.responseSha256!==v.registryResponseHash||!obj(audit)||audit.projectId!==ctx.projectId||audit.actorUid!==ctx.actor.uid||audit.entityId!==sourceId||audit.transitionType!=="GOVERNED_SOURCE_VERIFIED"||audit.immutable!==true||audit.trustedServerCreated!==true)return error("Authoritative source approval audit is invalid.");
  return {...binding,checkId:v.checkId};
}
/** Registered literal evidence extraction: exact current verified source, lawful
 * indexed chunks and explicit extraction question/criteria. Whole chunks only
 * preserve original wording and qualification; candidates are not approvals. */
const extractionArtifacts=[{key:"verifiedSource",state:"Verified",source:"TehqIQ Workflow"},{key:"fullTextChunks",state:"Verified",source:"TehqIQ Workflow"},{key:"extractionQuestion",state:"Available",source:"Researcher Input"}] as const;
type ExtractionSelection={documentId:string;chunkId:string;documentHash:string;chunkHash:string};
type ExtractionRequest={op:string;question:string;terms:string[];match:"Any"|"All";selections:ExtractionSelection[]};
function parseExtractionRequest(b:Record<string,unknown>):ExtractionRequest{
 if(!text(b.question)||b.question.length>500||!Array.isArray(b.terms)||b.terms.length<1||b.terms.length>8||b.terms.some(t=>typeof t!=="string"||!t.trim()||t.trim().length>100)||new Set(b.terms.map(t=>String(t).normalize("NFKC").trim().toLowerCase())).size!==b.terms.length||!["Any","All"].includes(String(b.match))||!Array.isArray(b.selections)||b.selections.length<1||b.selections.length>8)return error("Explicit bounded extraction question, literal terms and 1–8 exact selected passages required.","INVALID_OPERATION_REQUEST");
 const selections=b.selections as unknown[];
 if(selections.some(s=>!exact(s,["documentId","chunkId","documentHash","chunkHash"])||typeof s.documentId!=="string"||!docIdPattern.test(s.documentId)||typeof s.chunkId!=="string"||!/^chunk-[a-f0-9]{24}$/.test(s.chunkId)||typeof s.documentHash!=="string"||!SHA256.test(s.documentHash)||typeof s.chunkHash!=="string"||!SHA256.test(s.chunkHash)))return error("Exact selected document and chunk hashes required.","INVALID_OPERATION_REQUEST");
 const rows=selections as ExtractionSelection[];if(new Set(rows.map(s=>s.documentId+":"+s.chunkId)).size!==rows.length)return error("Duplicate selected passage.","INVALID_OPERATION_REQUEST");
 return {op:operation(b.proposalOperationId),question:b.question.trim(),terms:b.terms.map(t=>String(t).trim()),match:b.match as "Any"|"All",selections:rows};
}
async function extractionInputs(ctx:Context,tx:WorkflowTransaction,r:ExtractionRequest,now:string){
 const {project,approval}=await verifyApproval(ctx,tx,r.op),rows=[];
 for(const selected of r.selections){
  const doc=await validatedDocument(ctx,tx,r.op,selected.documentId,await tx.get(documentPath(ctx,selected.documentId))),chunks=doc.chunks.filter(c=>c.chunkId===selected.chunkId),chunk=chunks[0];
  if(chunks.length!==1||doc.documentHash!==selected.documentHash||!chunk.text||chunk.text.length>24000||hashBytes(Buffer.from(chunk.text,"utf8"))!==selected.chunkHash)return error("Exact indexed document/chunk/hash mismatch.");
  const source=await verifyGovernedSourceApproval(ctx,tx,r.op,doc.sourceId,now),proof=await systematicProof(ctx,tx,doc,now);
  const binding={...selected,sourceId:doc.sourceId,sourceDigest:doc.sourceDigest,receiptDigest:doc.receiptDigest,sourceCheckId:source.checkId,registryResponseHash:source.source.governedVerification!.registryResponseHash,documentVersion:doc.documentVersion,sourceLocation:chunk.surroundingContext.sourceLocation,characterStart:chunk.surroundingContext.characterStart,characterEnd:chunk.surroundingContext.characterEnd,parserId:chunk.provenance.parserId,parserVersion:chunk.provenance.parserVersion,page:chunk.page??null,systematicProof:proof};
  rows.push({binding,text:chunk.text});
 }
 const scope={algorithm:"literal-whole-chunk-extraction-v1",projectId:ctx.projectId,actorUid:ctx.actor.uid,proposalOperationId:r.op,projectType:project.projectType,approvedQuestionDigest:approval.questionDigest,question:r.question,terms:r.terms,match:r.match,passages:rows.map(x=>x.binding)};
 if(Buffer.byteLength(JSON.stringify(rows),"utf8")>200000)return error("Selected exact passage scope exceeds safe checkpoint size.");
 return {project,scope,rows,inputDigest:digest(scope)};
}
type ExtractionInputs=Awaited<ReturnType<typeof extractionInputs>>;
function literalExtraction(p:ExtractionInputs){
 const normalize=(s:string)=>s.normalize("NFKC").toLowerCase();
 const fields=p.rows.map(row=>{const matchedTerms=p.scope.terms.filter(t=>normalize(row.text).includes(normalize(t))),matched=p.scope.match==="All"?matchedTerms.length===p.scope.terms.length:matchedTerms.length>0;return {sourceId:row.binding.sourceId,sourceChunkId:row.binding.chunkId,matchedTerms,status:matched?"Literal terms matched":"No literal match"};});
 const exactPassages=p.rows.filter((_,i)=>fields[i].status==="Literal terms matched").map(row=>({...row.binding,exactPassage:row.text,verification:"Needs Researcher Review"}));
 return {fields,sourceChunkIds:exactPassages.map(x=>x.chunkId),exactPassages,status:exactPassages.length?"Proposals":"No literal matches",limitations:["Exact whole indexed passages only; no inference, summarization, interpretation or scientific evidence acceptance.","Literal term matching does not establish relevance, completeness or claim support. Separate researcher passage relevance and exact evidence approval required."]};
}
const extractionKey=(op:string,inputDigest:string)=>"extraction:"+digest({op,inputDigest});
const extractionOperation=(ctx:Context,op:string,inputDigest:string)=>deriveWorkflowOperationId({projectId:ctx.projectId,actorUid:ctx.actor.uid,agentId:"evidence-extraction",idempotencyKey:extractionKey(op,inputDigest)});
async function readExtractionRun(ctx:Context,tx:WorkflowTransaction,r:ExtractionRequest,p:ExtractionInputs){
 const operationId=extractionOperation(ctx,r.op,p.inputDigest),raw=await tx.get(root(ctx.projectId)+"/runs/"+digest(operationId));if(raw===null)return null;
 if(!obj(raw)||raw.projectId!==ctx.projectId||raw.actorUid!==ctx.actor.uid||raw.agentId!=="evidence-extraction"||raw.operationId!==operationId||raw.prerequisiteArtifactId!==r.op||!["Pending","Claimed","Failed","Cancelled","Completed"].includes(String(raw.state)))return error("Exact extraction receipt provenance invalid.");
 const run=raw as unknown as DurableWorkflowRun,output=run.state==="Completed"?run.outputPayload as any:null;
 if(run.state==="Completed"){const expected=literalExtraction(p);if(!obj(output)||output.projectId!==ctx.projectId||output.proposalOperationId!==r.op||output.inputDigest!==p.inputDigest||!obj(output.approvedScope)||digest(output.approvedScope)!==p.inputDigest||output.scientificApproval!==false||output.evidenceApproved!==false||output.sourceMutation!==false||output.providerCalls!==0||!obj(output.ownerConfirmation)||output.ownerConfirmation.actorUid!==ctx.actor.uid||output.ownerConfirmation.actorEmail!==ctx.actor.email||output.ownerConfirmation.inputDigest!==p.inputDigest||!text(output.ownerConfirmation.rationale)||run.requestDigest!==digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,workflowKind:run.workflowKind,stage:"Evidence",agentId:"evidence-extraction",artifacts:[...extractionArtifacts].sort((a,b)=>a.key.localeCompare(b.key)),payloadDigest:digest(output.ownerConfirmation)})||run.approvalState!=="Pending Researcher Review"||run.completionDigest!==digest({outputArtifactId:run.outputArtifactId,outputPayload:output})||Object.keys(expected).some(k=>digest(output[k])!==digest((expected as any)[k])))return error("Exact current literal extraction receipt or deterministic output invalid.");}
 return {operationId,state:run.state,output};
}
export async function previewEvidenceExtraction(ctx:Context,b:unknown){
 if(!exact(b,["proposalOperationId","question","terms","match","selections"]))return error("Exact extraction criteria and selected passage IDs required.","INVALID_OPERATION_REQUEST");
 const r=parseExtractionRequest(b);
 return requireStore(ctx).transaction(async tx=>{const p=await extractionInputs(ctx,tx,r,new Date().toISOString()),run=await readExtractionRun(ctx,tx,r,p);return {status:"extraction-preview",scope:p.scope,inputDigest:p.inputDigest,passages:p.rows,operationId:extractionOperation(ctx,r.op,p.inputDigest),run,scientificApproval:false,evidenceApproved:false};});
}
export async function executeEvidenceExtraction(ctx:Context,b:unknown){
 if(!exact(b,["proposalOperationId","question","terms","match","selections","expectedInputDigest","confirmedExactExtraction","rationale"])||typeof b.expectedInputDigest!=="string"||!SHA256.test(b.expectedInputDigest)||b.confirmedExactExtraction!==true||!text(b.rationale))return error("Explicit exact extraction scope confirmation and rationale required.","INVALID_OPERATION_REQUEST");
 const r=parseExtractionRequest(b),store=requireStore(ctx),p=await store.transaction(tx=>extractionInputs(ctx,tx,r,new Date().toISOString()));
 if(b.expectedInputDigest!==p.inputDigest)return error("Current extraction source or criteria changed; preview again.","OPERATION_IDENTITY_CONFLICT");
 const confirmation={actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,inputDigest:p.inputDigest,rationale:String(b.rationale).trim()};
 const execution=await new DurableWorkflowExecutor(store).executeWithLease({projectId:ctx.projectId,actor:ctx.actor,project:p.project,workflowKind:resolveSearchWorkflowKind(String(p.project.projectType)),stage:"Evidence",agentId:"evidence-extraction",artifacts:extractionArtifacts,idempotencyKey:extractionKey(r.op,p.inputDigest),payloadDigest:digest(confirmation),prerequisiteArtifactId:r.op,workerId:"tehqiq-extraction-"+process.pid,maxAttempts:1,leaseTtlMs:60000,verifyPersistedPrerequisites:async tx=>{const latest=await extractionInputs(ctx,tx,r,new Date().toISOString());if(latest.inputDigest!==p.inputDigest)return error("Current extraction source/criteria changed before dispatch.");}},async()=>{
   const output={projectId:ctx.projectId,proposalOperationId:r.op,inputDigest:p.inputDigest,approvedScope:p.scope,ownerConfirmation:confirmation,createdAt:new Date().toISOString(),...literalExtraction(p),scientificApproval:false,evidenceApproved:false,sourceMutation:false,providerCalls:0};
   if(Buffer.byteLength(JSON.stringify(output),"utf8")>450000)return error("Extraction output exceeds safe durable size.");return {outputArtifactId:"extraction-"+p.inputDigest.slice(0,48),outputPayload:output,value:output};
 });
 const current=await store.transaction(async tx=>{const a=await extractionInputs(ctx,tx,r,new Date().toISOString());if(a.inputDigest!==p.inputDigest)return error("Current extraction scope changed before readback.");return readExtractionRun(ctx,tx,r,a);});
 if(!current||current.state!=="Completed")return error("Exact extraction checkpoint completion not established.");
 return {status:"extraction-prepared",run:current,replayed:execution.replayed,scientificApproval:false,evidenceApproved:false};
}
export async function approveGovernedPassageEvidence(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
  if(!exact(body,["proposalOperationId","documentId","chunkId","expectedDocumentHash","expectedChunkHash","confirmedExactPassage","rationale","expectedRevision","expectedVersion"])||typeof body.documentId!=="string"||!docIdPattern.test(body.documentId)||typeof body.chunkId!=="string"||!/^chunk-[a-f0-9]{24}$/.test(body.chunkId)||typeof body.expectedDocumentHash!=="string"||!SHA256.test(body.expectedDocumentHash)||typeof body.expectedChunkHash!=="string"||!SHA256.test(body.expectedChunkHash)||body.confirmedExactPassage!==true||!text(body.rationale)||!revisions(body))return error("Explicit exact passage/hash review and current revision/version required.","INVALID_OPERATION_REQUEST");
  const op=operation(body.proposalOperationId),documentId=body.documentId as string,timestamp=now();
  return requireStore(ctx).transaction(async tx=>{
    const doc=await validatedDocument(ctx,tx,op,documentId,await tx.get(documentPath(ctx,documentId))),chunk=doc.chunks.find(c=>c.chunkId===body.chunkId);
    if(!chunk||body.expectedDocumentHash!==doc.documentHash||body.expectedChunkHash!==hashBytes(Buffer.from(chunk.text,"utf8")))return error("Exact indexed passage/document hash mismatch.");
    const source=await verifyGovernedSourceApproval(ctx,tx,op,doc.sourceId,timestamp),project=source.project,proof=await systematicProof(ctx,tx,doc,timestamp);
    const review=await tx.get(`${root(ctx.projectId)}/literaturePassageReviews/${passageKey(documentId,chunk.chunkId,proof)}`);
    if(!obj(review)||review.projectId!==ctx.projectId||review.proposalOperationId!==op||review.documentId!==documentId||review.sourceId!==doc.sourceId||review.actorUid!==ctx.actor.uid||review.actorEmail!==ctx.actor.email||review.decision!=="Relevant"||review.documentHash!==doc.documentHash||review.documentVersion!==doc.documentVersion||review.chunkId!==chunk.chunkId||review.exactPassage!==chunk.text||review.sourceLocation!==chunk.surroundingContext.sourceLocation||review.characterStart!==chunk.surroundingContext.characterStart||review.characterEnd!==chunk.surroundingContext.characterEnd||review.receiptDigest!==doc.receiptDigest||digest(review.systematicProof??null)!==digest(proof)||review.immutable!==true || (review.chunkHash!==undefined&&review.chunkHash!==body.expectedChunkHash))return error("Exact immutable positive relevance review required.");
    const evidenceId=`evidence-${digest({projectId:ctx.projectId,documentId,chunkId:chunk.chunkId,...(proof?{systematicProof:proof}:{})}).slice(0,48)}`,path=`${root(ctx.projectId)}/passageEvidenceApprovals/${evidenceId}`,prior=await tx.get(path),transitionId=`passage-verified-${digest(evidenceId).slice(0,48)}`;
    if(prior!==null){const existing=(project.evidenceRecords||[]).find(e=>e.evidenceId===evidenceId);if(!obj(prior)||prior.projectId!==ctx.projectId||prior.actorUid!==ctx.actor.uid||prior.rationale!==String(body.rationale).trim()||digest(prior.systematicProof??null)!==digest(proof)||!existing||prior.evidenceDigest!==digest({...existing,linkedClaimIds:[]})||existing.verification!=="Researcher Verified")return error("Conflicting evidence approval receipt.","OPERATION_IDENTITY_CONFLICT");const audit=await tx.get(`projects/${ctx.projectId}/stateTransitions/${transitionId}`);if(!obj(audit)||audit.projectId!==ctx.projectId||audit.entityId!==evidenceId||audit.actorUid!==ctx.actor.uid||audit.transitionType!=="GOVERNED_PASSAGE_VERIFIED"||audit.immutable!==true||audit.trustedServerCreated!==true)return error("Evidence approval audit invalid.");return {status:"verified",evidence:existing,replayed:true,projectVersion:project.version||1};}
    requireVersion(project,body);
    if((project.evidenceRecords||[]).some(e=>e.evidenceId===evidenceId))return error("Existing evidence ID lacks immutable approval receipt.");
    const evidence:EvidenceRecord=JSON.parse(JSON.stringify({evidenceId,sourceId:doc.sourceId,documentVersion:doc.documentVersion,documentHash:doc.documentHash,exactPassage:chunk.text,page:chunk.page!==undefined?String(chunk.page):undefined,section:chunk.section,paragraphOrChunkRef:chunk.chunkId,extractionMethod:"Researcher Selected",extractedBy:ctx.actor.uid,confidence:1,verification:"Researcher Verified",researcherReview:{status:"Verified",reviewedBy:ctx.actor.uid,reviewedAt:timestamp,notes:String(body.rationale).trim()},linkedClaimIds:[],createdAt:timestamp,updatedAt:timestamp,governedProvenance:{documentId,chunkHash:body.expectedChunkHash,sourceLocation:chunk.surroundingContext.sourceLocation,characterStart:chunk.surroundingContext.characterStart,characterEnd:chunk.surroundingContext.characterEnd,sourceCheckId:source.checkId,receiptDigest:doc.receiptDigest,transitionId}}));
    const sealed=upgradeSeal(project,{...project,evidenceRecords:[...(project.evidenceRecords||[]),evidence]},transitionId,timestamp);
    persistGovernedTransition(ctx,tx,project,sealed,transitionId,evidenceId,"GOVERNED_PASSAGE_VERIFIED",String(body.rationale).trim());tx.create(path,{projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,proposalOperationId:op,documentId,evidenceId,sourceId:doc.sourceId,...(proof?{systematicProof:proof}:{}),transitionId,evidenceDigest:digest(evidence),rationale:String(body.rationale).trim(),approvedAt:timestamp});
    return {status:"verified",evidence,replayed:false,projectVersion:sealed.version};
  });
}

const claimProposalPattern=/^claimprop-[a-f0-9]{48}$/;
const evidencePattern=/^evidence-[a-f0-9]{48}$/;
const claimTypes:ClaimType[]=["Background fact","Theoretical claim","Prevalence claim","Methodological claim","Causal claim","Associational claim","Interpretation","Researcher result","Recommendation","Limitation"];
const relationships:ClaimEvidenceRelationship[]=["Supports","Partially Supports","Contextual","Contradicts"];
const claimProposalPath=(ctx:Context,id:string)=>`${root(ctx.projectId)}/claimProposals/${id}`;
const claimDispositionPath=(ctx:Context,id:string)=>`${root(ctx.projectId)}/claimDispositions/${id}`;
const claimConflictPath=(ctx:Context,claimText:string)=>`${root(ctx.projectId)}/claimConflictIndex/${digest(claimText.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("en-US"))}`;
type ProposedLink={evidenceId:string;relationship:ClaimEvidenceRelationship;rationale:string};
type EvidenceBinding={evidenceId:string;sourceId:string;sourceTitle:string;sourceDoi?:string;documentId:string;documentHash:string;documentVersion:string;chunkId:string;chunkHash:string;sourceLocation:string;page?:string;section?:string;exactPassage:string;evidenceDigest:string;sourceCheckId:string;receiptDigest:string;systematicProof?:SystematicProof};
async function claimEvidenceBinding(ctx:Context,tx:WorkflowTransaction,project:ProjectState,id:string,timestamp:string):Promise<EvidenceBinding>{
  if(project.trustedTransitionIntegrity?.schemaVersion!==2||!validateTrustedTransitionIntegrity(project).valid)return error("A valid v2 evidence integrity seal is required.");
  const evidence=(project.evidenceRecords||[]).filter(e=>e.evidenceId===id);
  if(evidence.length!==1)return error("Exact project evidence record unavailable.");
  const e=evidence[0],v=e.governedProvenance;
  const receipt=await tx.get(`${root(ctx.projectId)}/passageEvidenceApprovals/${id}`);
  if(e.verification!=="Researcher Verified"||e.researcherReview?.status!=="Verified"||e.isDemo||e.isSynthetic||!v||!obj(receipt)||receipt.projectId!==ctx.projectId||receipt.actorUid!==ctx.actor.uid||receipt.actorEmail!==ctx.actor.email||receipt.evidenceId!==id||receipt.sourceId!==e.sourceId||receipt.documentId!==v.documentId||receipt.transitionId!==v.transitionId||receipt.evidenceDigest!==digest({...e,linkedClaimIds:[]})||!isValidWorkflowOperationId(receipt.proposalOperationId))return error("Exact immutable passage approval receipt required.");
  const op=receipt.proposalOperationId as string;
  const audit=await tx.get(`projects/${ctx.projectId}/stateTransitions/${v.transitionId}`);
  if(!obj(audit)||audit.projectId!==ctx.projectId||audit.id!==v.transitionId||audit.entityId!==id||audit.actorUid!==ctx.actor.uid||audit.transitionType!=="GOVERNED_PASSAGE_VERIFIED"||audit.immutable!==true||audit.trustedServerCreated!==true)return error("Evidence approval audit unavailable.");
  const doc=await validatedDocument(ctx,tx,op,v.documentId,await tx.get(documentPath(ctx,v.documentId)));
  const chunk=doc.chunks.find(c=>c.chunkId===e.paragraphOrChunkRef);
  if(!chunk||doc.sourceId!==e.sourceId||doc.documentHash!==e.documentHash||doc.documentVersion!==e.documentVersion||chunk.text!==e.exactPassage||hashBytes(Buffer.from(chunk.text,"utf8"))!==v.chunkHash||chunk.surroundingContext.sourceLocation!==v.sourceLocation||chunk.surroundingContext.characterStart!==v.characterStart||chunk.surroundingContext.characterEnd!==v.characterEnd||doc.receiptDigest!==v.receiptDigest||(chunk.page!==undefined?String(chunk.page):undefined)!==e.page||chunk.section!==e.section)return error("Exact original document, passage hash or location mismatch.");
  const source=await verifyGovernedSourceApproval(ctx,tx,op,e.sourceId,timestamp),proof=await systematicProof(ctx,tx,doc,timestamp);
  if(digest(receipt.systematicProof??null)!==digest(proof))return error("Systematic evidence approval is not bound to the current included report decision; review and approve again.");
  return JSON.parse(JSON.stringify({evidenceId:id,sourceId:e.sourceId,sourceTitle:source.record.title,sourceDoi:source.record.doi,documentId:doc.documentId,documentHash:e.documentHash,documentVersion:e.documentVersion,chunkId:chunk.chunkId,chunkHash:v.chunkHash,sourceLocation:v.sourceLocation,page:e.page,section:e.section,exactPassage:e.exactPassage,evidenceDigest:receipt.evidenceDigest,sourceCheckId:source.checkId,receiptDigest:v.receiptDigest,...(proof?{systematicProof:proof}:{})}));
}
function assessProposedLinks(links:ProposedLink[]){
  const supports=links.filter(l=>l.relationship==="Supports").length,contradicts=links.filter(l=>l.relationship==="Contradicts").length,partial=links.filter(l=>l.relationship==="Partially Supports").length,contextual=links.filter(l=>l.relationship==="Contextual").length;
  return {status:contradicts?"Contradiction reported":supports?"Ready for human review":"Unsupported",supports,contradicts,partial,contextual,method:"Researcher-supplied relationship labels; deterministic conflict/coverage check, not independent scientific inference"};
}
type ClaimProposal={projectId:string;proposalId:string;actorUid:string;actorEmail:string;claimText:string;claimType:ClaimType;manuscriptSection:string;rationale:string;links:Array<ProposedLink&{binding:EvidenceBinding}>;assessment:ReturnType<typeof assessProposedLinks>;requestDigest:string;createdAt:string;state:"Researcher Proposed"};
function readClaimProposal(ctx:Context,raw:unknown,id:string):ClaimProposal{
  if(!obj(raw)||!obj(raw.proposal)||raw.immutable!==true||raw.proposalDigest!==digest(raw.proposal))return error("Immutable claim proposal unavailable or corrupted.");
  const p=raw.proposal as unknown as ClaimProposal;
  if(p.projectId!==ctx.projectId||p.proposalId!==id||p.actorUid!==ctx.actor.uid||p.actorEmail!==ctx.actor.email||p.state!=="Researcher Proposed"||!Array.isArray(p.links))return error("Claim proposal scope invalid.","UNAUTHORIZED_SCOPE");
  return p;
}
export async function proposeGovernedClaim(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
  if(!exact(body,["proposalKey","claimText","claimType","manuscriptSection","rationale","evidenceLinks","expectedRevision","expectedVersion"])||typeof body.proposalKey!=="string"||! /^[a-zA-Z0-9_-]{8,100}$/.test(body.proposalKey)||!text(body.claimText)||!claimTypes.includes(body.claimType as ClaimType)||!boundedId(body.manuscriptSection)||String(body.manuscriptSection).length>100||!text(body.rationale)||!Array.isArray(body.evidenceLinks)||body.evidenceLinks.length>12||!revisions(body))return error("Bounded researcher claim proposal, section, rationale, evidence selections and project version required.","INVALID_OPERATION_REQUEST");
  const input=body.evidenceLinks;
  if(input.some(l=>!exact(l,["evidenceId","relationship","rationale"])||typeof l.evidenceId!=="string"||!evidencePattern.test(l.evidenceId)||!relationships.includes(l.relationship as ClaimEvidenceRelationship)||!text(l.rationale))||new Set(input.map(l=>(l as ProposedLink).evidenceId)).size!==input.length)return error("Each evidence ID requires one explicit human relationship and rationale.","INVALID_OPERATION_REQUEST");
  const links=(input as ProposedLink[]).map(l=>({...l,rationale:l.rationale.trim()})).sort((a,b)=>a.evidenceId.localeCompare(b.evidenceId));
  const proposalId=`claimprop-${digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,key:body.proposalKey}).slice(0,48)}`,timestamp=now();
  const requestDigest=digest({claimText:String(body.claimText).trim(),claimType:body.claimType,manuscriptSection:String(body.manuscriptSection).trim(),rationale:String(body.rationale).trim(),links});
  return requireStore(ctx).transaction(async tx=>{
    const project=await currentProject(ctx,tx) as unknown as ProjectState;
    const path=claimProposalPath(ctx,proposalId),prior=await tx.get(path);
    if(prior!==null){const p=readClaimProposal(ctx,prior,proposalId);if(p.requestDigest!==requestDigest)return error("Proposal operation conflicts with existing claim proposal.","OPERATION_IDENTITY_CONFLICT");if(project.projectType==="Systematic review")await revalidateClaimProposal(ctx,tx,project,p,timestamp);return {status:"proposed",proposal:p,replayed:true};}
    requireVersion(project,body);
    const bound:ClaimProposal["links"]=[];for(const link of links)bound.push({...link,binding:await claimEvidenceBinding(ctx,tx,project,link.evidenceId,timestamp)});
    const reference=claimConflictPath(ctx,String(body.claimText)),existingConflict=await tx.get(reference);
    const assessment=assessProposedLinks(links);
    if(existingConflict!==null && !assessment.contradicts)assessment.status="Contradiction previously reported";
    const p:ClaimProposal={projectId:ctx.projectId,proposalId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,claimText:String(body.claimText).trim(),claimType:body.claimType as ClaimType,manuscriptSection:String(body.manuscriptSection).trim(),rationale:String(body.rationale).trim(),links:bound,assessment,requestDigest,createdAt:timestamp,state:"Researcher Proposed"};
    tx.create(path,{proposal:p,proposalDigest:digest(p),immutable:true});
    if(assessment.contradicts && existingConflict===null)tx.create(reference,{projectId:ctx.projectId,proposalId,proposalDigest:digest(p),actorUid:ctx.actor.uid,createdAt:timestamp,immutable:true});
    return {status:"proposed",proposal:p,replayed:false};
  });
}
async function revalidateClaimProposal(ctx:Context,tx:WorkflowTransaction,project:ProjectState,p:ClaimProposal,timestamp:string){
  for(const link of p.links){const current=await claimEvidenceBinding(ctx,tx,project,link.evidenceId,timestamp);if(digest(current)!==digest(link.binding))return error("Claim evidence or authoritative source check changed; create a new reviewed proposal.");}
}
async function validateClaimDisposition(ctx:Context,tx:WorkflowTransaction,project:ProjectState,p:ClaimProposal,raw:unknown){
  if(!obj(raw)||raw.projectId!==ctx.projectId||raw.proposalId!==p.proposalId||raw.actorUid!==ctx.actor.uid||raw.actorEmail!==ctx.actor.email||raw.proposalDigest!==digest(p)||raw.immutable!==true||!["Approve","Hold","Reject"].includes(String(raw.decision)))return error("Immutable claim disposition provenance invalid.");
  if(raw.decision==="Approve"){
    const claim=(project.claims||[]).find(c=>c.id===raw.claimId);
    const links=(project.claimEvidenceLinks||[]).filter(l=>l.claimId===raw.claimId);
    const audit=typeof raw.transitionId==="string"&&!raw.transitionId.includes("/")?await tx.get(`projects/${ctx.projectId}/stateTransitions/${raw.transitionId}`):null;
    if(!claim||claim.governedApproval?.proposalId!==p.proposalId||raw.claimDigest!==digest(claim)||!Array.isArray(raw.linkIds)||links.length!==raw.linkIds.length||raw.linksDigest!==digest(links)||!obj(audit)||audit.projectId!==ctx.projectId||audit.id!==raw.transitionId||audit.actorUid!==ctx.actor.uid||audit.entityId!==claim.id||audit.transitionType!=="GOVERNED_CLAIM_VERIFIED"||audit.immutable!==true||audit.trustedServerCreated!==true)return error("Approved claim, audited graph links or disposition provenance mismatch.");
  }
  return raw;
}
export async function inspectGovernedClaim(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
  if(!exact(body,["proposalId"])||typeof body.proposalId!=="string"||!claimProposalPattern.test(body.proposalId))return error("Exact claim proposal ID required.","INVALID_OPERATION_REQUEST");
  const id=body.proposalId as string;
  return requireStore(ctx).transaction(async tx=>{
    const project=await currentProject(ctx,tx) as unknown as ProjectState,p=readClaimProposal(ctx,await tx.get(claimProposalPath(ctx,id)),id),rawDisposition=await tx.get(claimDispositionPath(ctx,id));
    const disposition=rawDisposition===null?null:await validateClaimDisposition(ctx,tx,project,p,rawDisposition);
    let currentStatus="Current";try{await revalidateClaimProposal(ctx,tx,project,p,now());}catch{currentStatus="Hold: source or evidence approval no longer current";}
    if(await tx.get(claimConflictPath(ctx,p.claimText))!==null)currentStatus="Hold: contradiction reported for this exact claim wording";
    return {status:"ok",proposal:p,disposition,currentStatus};
  });
}
export async function decideGovernedClaim(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
  if(!exact(body,["proposalId","decision","confirmedExactClaim","confirmedEvidenceAssessment","rationale","expectedRevision","expectedVersion"])||typeof body.proposalId!=="string"||!claimProposalPattern.test(body.proposalId)||!["Approve","Hold","Reject"].includes(String(body.decision))||body.confirmedExactClaim!==true||body.confirmedEvidenceAssessment!==true||!text(body.rationale)||!revisions(body))return error("Separate explicit claim and evidence assessment review, decision, rationale and current version required.","INVALID_OPERATION_REQUEST");
  const id=body.proposalId as string,timestamp=now();
  return requireStore(ctx).transaction(async tx=>{
    const project=await currentProject(ctx,tx) as unknown as ProjectState,p=readClaimProposal(ctx,await tx.get(claimProposalPath(ctx,id)),id),path=claimDispositionPath(ctx,id),prior=await tx.get(path);
    const decision=String(body.decision),rationale=String(body.rationale).trim();
    const assessment=assessProposedLinks(p.links);
    if(decision==="Approve"){
      if(await tx.get(claimConflictPath(ctx,p.claimText))!==null)return error("Known researcher-reported contradiction for exact claim wording; hold or revise the claim, cannot silently omit it.");
      if(assessment.status!=="Ready for human review"||digest(assessment)!==digest(p.assessment))return error("Unsupported, partial-only, context-only or contradictory claim cannot be approved; hold or reject and revise.");
      await revalidateClaimProposal(ctx,tx,project,p,timestamp);
      if(!hasExactNumericStatementSupport(p.claimText,p.links.filter(l=>l.relationship==="Supports").map(l=>l.binding.exactPassage)))return error("A numeric token or quantitative wording requires an exact whole directly supported source statement; no numeric value-only match.");
    }
    if(prior!==null){
      if(!obj(prior)||prior.projectId!==ctx.projectId||prior.proposalId!==id||prior.actorUid!==ctx.actor.uid||prior.actorEmail!==ctx.actor.email||prior.proposalDigest!==digest(p)||prior.decision!==decision||prior.rationale!==rationale)return error("Immutable claim disposition already exists.","OPERATION_IDENTITY_CONFLICT");
      await validateClaimDisposition(ctx,tx,project,p,prior);
      return {status:"decided",disposition:prior,replayed:true,projectVersion:project.version||1};
    }
    requireVersion(project,body);
    const disposition={projectId:ctx.projectId,proposalId:id,proposalDigest:digest(p),actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,decision,rationale,decidedAt:timestamp,immutable:true};
    if(decision!=="Approve"){tx.create(path,disposition);return {status:"decided",disposition,replayed:false,projectVersion:project.version||1};}
    const claimId=`claim-${digest(id).slice(0,48)}`,transitionId=`claim-verified-${digest(id).slice(0,48)}`;
    if((project.claims||[]).some(c=>c.id===claimId))return error("Claim ID collision without authoritative disposition.");
    const claim:ClaimItem={id:claimId,claimText:p.claimText,claimType:p.claimType,manuscriptSection:p.manuscriptSection,importance:"Medium",linkedSourceIds:[...new Set(p.links.map(l=>l.binding.sourceId))],evidenceRelationship:"Direct support",verificationStatus:"Verified",approvalStatus:"Approved",state:"Verified",isResearcherApproved:true,governedApproval:{proposalId:id,proposalDigest:digest(p),transitionId,actorUid:ctx.actor.uid,approvedAt:timestamp}};
    const approvedLinks:ClaimEvidenceLink[]=p.links.map(l=>({id:`edge-${digest({claimId,evidenceId:l.evidenceId}).slice(0,48)}`,claimId,evidenceId:l.evidenceId,relationship:l.relationship,confidence:1,verificationState:"Verified",approvalState:"Approved",manuscriptSentenceIds:[],createdBy:ctx.actor.uid,reviewedBy:ctx.actor.uid,reviewedAt:timestamp,reviewRationale:l.rationale,createdAt:timestamp,updatedAt:timestamp,governedApproval:{proposalId:id,transitionId,evidenceDigest:l.binding.evidenceDigest,sourceCheckId:l.binding.sourceCheckId,actorUid:ctx.actor.uid,approvedAt:timestamp}}));
    const selected=new Set(p.links.map(l=>l.evidenceId));
    const updated={...project,claims:[...(project.claims||[]),claim],claimEvidenceLinks:[...(project.claimEvidenceLinks||[]),...approvedLinks],evidenceRecords:(project.evidenceRecords||[]).map(e=>selected.has(e.evidenceId)?{...e,linkedClaimIds:[...new Set([...e.linkedClaimIds,claimId])]}:e)};
    const sealed=upgradeSeal(project,updated,transitionId,timestamp);
    const receipt={...disposition,claimId,transitionId,claimDigest:digest(claim),linkIds:approvedLinks.map(l=>l.id),linksDigest:digest(approvedLinks)};
    persistGovernedTransition(ctx,tx,project,sealed,transitionId,claimId,"GOVERNED_CLAIM_VERIFIED",rationale,[...selected]);tx.create(path,receipt);
    return {status:"decided",disposition:receipt,replayed:false,projectVersion:sealed.version};
  });
}

export async function proposePublicLiteraturePlan(ctx: Context, body: unknown, getGateway: (verifyInput?: OpenRouterTrustBinding["verifyInput"]) => Promise<AiGateway>, maxOutputTokens?: number) {
  if (!exact(body, ["researchQuestionId","providers","filters","idempotencyKey","confirmedPublicModelProcessing","expectedQuestionText","expectedApprovalDate"]) || body.confirmedPublicModelProcessing !== true || typeof body.researchQuestionId !== "string" || !text(body.expectedQuestionText) || typeof body.expectedApprovalDate !== "string" || body.expectedApprovalDate.length>100) return error("Explicit public model-processing confirmation and bounded search design are required.", "INVALID_OPERATION_REQUEST");
  const store = requireStore(ctx);
  const resolve = async (tx: WorkflowTransaction) => {
    const project = await currentProject(ctx, tx);
    const q = resolvePersistedApprovedResearchQuestion(project, body.researchQuestionId as string);
    if (!q.ok || q.question.dataSensitivity !== "Public" || q.question.question.trim() !== body.expectedQuestionText || q.question.approvalDate !== body.expectedApprovalDate) return error("Saved approved Public question differs from the reviewed browser question. Reload and confirm again.");
    return { project, fingerprint: digest({ question:q.question, field:q.field, studyType:q.studyType }) };
  };
  const initial = await store.transaction(resolve);
  const { confirmedPublicModelProcessing: _consent, expectedQuestionText: _question, expectedApprovalDate: _date, ...request } = body;
  return executeSearchStrategyServerRoute({
    projectId:ctx.projectId, actor:{uid:ctx.actor.uid, email:ctx.actor.email!, role:ctx.actor.role},
    project:initial.project, body:request, getGateway, maxOutputTokens, orchestrationExecutor:new DurableWorkflowExecutor(store), requireOrchestration:true,
    verifyPersistedPrerequisites: async tx => { const current = await resolve(tx); if (current.fingerprint !== initial.fingerprint) error("Saved classification or question changed before claim."); },
  });
}

// R05a: deterministic owner-reviewed literature drafting. No external model/tool,
// manuscript mutation, automated claim rewriting or inferred numeric evidence.
const draftPattern=/^draft-[a-f0-9]{48}$/;
const actualClaimPattern=/^claim-[a-f0-9]{48}$/;
const draftPath=(ctx:Context,id:string)=>`${root(ctx.projectId)}/manuscriptDrafts/${id}`;
const draftReviewPath=(ctx:Context,id:string)=>`${root(ctx.projectId)}/manuscriptDraftReviews/${id}`;
const draftVersion="exact-claim-spans-v1";
const sectionName=(s:string)=>s.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("en-US");
type DraftCitation={label:string;sourceId:string;title:string;authors:string[];year?:number;venue:string;doi:string;sourceCheckId:string;sourceDigest:string};
type DraftSpan={sentenceId:string;text:string;start:number;end:number;claimId:string;claimDigest:string;claimProposalId:string;directEvidence:EvidenceBinding[];contextEvidence:Array<{relationship:ClaimEvidenceRelationship;binding:EvidenceBinding}>;citationLabels:string[]};
export type LocalWriterUseProvenance={version:"accepted-local-arrangement-use-v1";proposalId:string;proposalDigest:string;acceptanceDigest:string;dispositionDigest:string;sourceSnapshotDigest:string;orderedClaimIds:string[];sectionId:string;draftId:string;parentDraftId:string|null;assemblyDigest:string;gateway:{traceId:string;eventId:string;artifactId:string;artifactDigest:string;requestDigest:string;eventDigest:string;model:string;provider:"local-general-llm";promptVersion:string;responseSchemaId:string;usage:{promptTokens:number;outputTokens:number;totalTokens:number}};actorUid:string;acceptedAt:string;usedAt:string;scientificApproval:false};
type DraftDocument={id:string;projectId:string;actorUid:string;actorEmail:string;sectionId:string;sectionTitle:string;sectionVersion:number;parentDraftId:string|null;claimIds:string[];spans:DraftSpan[];citations:DraftCitation[];text:string;limitations:string[];algorithmVersion:string;createdAt:string;projectVersion:number;sealRevision:number;sealDigest:string;requestDigest:string;state:"Draft only";localWriterProvenance?:LocalWriterUseProvenance};
async function draftingProject(ctx:Context,tx:WorkflowTransaction){
 const project=await currentProject(ctx,tx) as unknown as ProjectState;
 if(project.trustedTransitionIntegrity?.schemaVersion!==2||project.trustedTransitionIntegrity.trustedServerCreated!==true||!validateTrustedTransitionIntegrity(project).valid||project.submissionState==="Submission Ready")return error("Current verified v2 evidence seal and draft project required.");
 return project;
}
function draftingSection(project:ProjectState,id:string){
 const optional=optionalLiteratureReviewSection(project.sections||[]);
 const sections=id===OPTIONAL_LITERATURE_REVIEW_ID?(optional?.id===id?[optional]:[]):(project.sections||[]).filter(s=>s.id===id);
 if(sections.length!==1||!boundedId(sections[0].title)||sections[0].state==="Locked"||sections[0].status==="Approved"||sections[0].isDemo||sections[0].isSynthetic)return error("Exact unlocked manuscript section required.");
 const section=sections[0];
 if(/\b(results?|findings)\b/i.test(section.title))return error("Empirical Results drafting requires separately governed analysis-to-manuscript approval; not enabled here.");
 if(/^(methods|materials and methods|methodology)$/i.test(section.title.trim()))return error("Methods requires separately governed protocol and analysis approval; use Methods workflow.");
 if(/^(discussion|conclusion|abstract)$/i.test(section.title.trim()))return error("Downstream sections require current reviewed source-section dependencies; use synthesis workflow.");
 if(!isLiteratureDraftSection(section.title))return error("Unrecognized or non-literature section; use its exact governed section workflow.");
 return section;
}
async function approvedDraftClaim(ctx:Context,tx:WorkflowTransaction,project:ProjectState,id:string,sectionTitle:string,timestamp:string){
 const matches=(project.claims||[]).filter(c=>c.id===id);
 if(matches.length!==1)return error("Exact approved project claim required.");
 const claim=matches[0],v=claim.governedApproval;
 if(claim.state!=="Verified"||claim.verificationStatus!=="Verified"||claim.isResearcherApproved!==true||claim.approvalStatus!=="Approved"||claim.isDemo||claim.isSynthetic||claim.claimType==="Researcher result"||!v||!claimProposalPattern.test(v.proposalId)||v.actorUid!==ctx.actor.uid||sectionName(claim.manuscriptSection)!==sectionName(sectionTitle))return error("Claim is not an approved literature claim for this exact section.");
 const p=readClaimProposal(ctx,await tx.get(claimProposalPath(ctx,v.proposalId)),v.proposalId),raw=await tx.get(claimDispositionPath(ctx,v.proposalId));
 const disposition=await validateClaimDisposition(ctx,tx,project,p,raw);
 if(disposition.decision!=="Approve"||disposition.claimId!==id||v.proposalDigest!==digest(p)||claim.claimText!==p.claimText||claim.claimType!==p.claimType||sectionName(p.manuscriptSection)!==sectionName(sectionTitle)||claim.id!==`claim-${digest(p.proposalId).slice(0,48)}`)return error("Immutable exact reviewed claim disposition required.");
 if(await tx.get(claimConflictPath(ctx,p.claimText))!==null||assessProposedLinks(p.links).status!=="Ready for human review"||digest(assessProposedLinks(p.links))!==digest(p.assessment))return error("Known contradiction or unsupported claim prevents drafting.");
 await revalidateClaimProposal(ctx,tx,project,p,timestamp);
 const direct=p.links.filter(l=>l.relationship==="Supports").map(l=>l.binding);
 // Literal full statement guard, never a matching-number allowlist.
 if(!hasExactNumericStatementSupport(claim.claimText,direct.map(e=>e.exactPassage)))return error("A numeric token or quantitative wording requires an exact whole directly supported source statement; no numeric value-only match.");
 // Disallow researcher text that attempts to embed citations/links in the generated citation field.
 if(/https?:\/\/|\b10\.\d{4,9}\//i.test(claim.claimText)||/\[\s*(?:S?\d+\s*(?:[,;–-]\s*S?\d+\s*)*)\]/i.test(claim.claimText))return error("Claim already contains an embedded URL, DOI or numbered citation; revise as plain exact claim wording.");
 return {claim,p,direct,context:p.links.filter(l=>l.relationship!=="Supports").map(l=>({relationship:l.relationship,binding:l.binding}))};
}
// R51a: registered synthesis describes the exact owner-reviewed evidence graph.
const synthesisArtifacts=[{key:"reviewedEvidenceRecords",state:"Researcher Approved",source:"TehqIQ Workflow"}] as const;
function synthesisIds(b:Record<string,unknown>){
 if(!Array.isArray(b.claimIds)||b.claimIds.length<1||b.claimIds.length>8||b.claimIds.some(id=>typeof id!=="string"||!actualClaimPattern.test(id))||new Set(b.claimIds).size!==b.claimIds.length)return error("Select 1–8 distinct exact reviewed claim IDs.","INVALID_OPERATION_REQUEST");
 return [...b.claimIds as string[]].sort();
}
async function literatureSynthesisInputs(ctx:Context,tx:WorkflowTransaction,ids:string[],now:string){
 const project=await draftingProject(ctx,tx);
 if(project.dataSensitivity!=="Public")return error("Public reviewed evidence scope required.");
 const rows=[];
 for(const id of ids){
  const claim=project.claims?.find(c=>c.id===id);
  if(!claim)return error("Exact approved claim unavailable.");
  const c=await approvedDraftClaim(ctx,tx,project,id,claim.manuscriptSection,now);
  rows.push({claimId:id,claimText:c.claim.claimText,claimDigest:digest(c.claim),claimProposalId:c.p.proposalId,claimProposalDigest:digest(c.p),section:c.claim.manuscriptSection,relationships:c.p.links.map(l=>({relationship:l.relationship,rationale:l.rationale,binding:l.binding}))});
 }
 const scope={algorithm:"reviewed-evidence-relationship-table-v1",projectId:ctx.projectId,actorUid:ctx.actor.uid,projectType:project.projectType,claimIds:ids,rows};
 if(Buffer.byteLength(JSON.stringify(scope),"utf8")>200000)return error("Selected reviewed evidence exceeds safe checkpoint size.");
 return {project,scope,inputDigest:digest(scope)};
}
type LiteratureSynthesisInputs=Awaited<ReturnType<typeof literatureSynthesisInputs>>;
function synthesisTable(p:LiteratureSynthesisInputs){
 const rows=p.scope.rows.map(c=>({claimId:c.claimId,claimText:c.claimText,section:c.section,...Object.fromEntries(relationships.map(label=>[label,c.relationships.filter(l=>l.relationship===label).map(l=>({evidenceId:l.binding.evidenceId,sourceId:l.binding.sourceId,sourceTitle:l.binding.sourceTitle,documentHash:l.binding.documentHash,chunkHash:l.binding.chunkHash,sourceLocation:l.binding.sourceLocation,exactPassage:l.binding.exactPassage,rationale:l.rationale}))]))}));
 return {themes:rows,evidenceIds:[...new Set(p.scope.rows.flatMap(c=>c.relationships.map(l=>l.binding.evidenceId)))].sort(),limitations:["Descriptive table of researcher-assigned claim relationships only, not independent scientific synthesis or truth assessment.","Known contradictions block current approved claims; empty contradiction cells do not establish absence of conflicting literature."],unresolvedQuestions:["Coverage and unselected or conflicting evidence require separate researcher assessment. No novel findings inferred."]};
}
const synthesisKey=(inputDigest:string)=>"literature-synthesis:"+inputDigest;
const synthesisOperation=(ctx:Context,inputDigest:string)=>deriveWorkflowOperationId({projectId:ctx.projectId,actorUid:ctx.actor.uid,agentId:"literature-synthesis",idempotencyKey:synthesisKey(inputDigest)});
async function readLiteratureSynthesis(ctx:Context,tx:WorkflowTransaction,p:LiteratureSynthesisInputs){
 const operationId=synthesisOperation(ctx,p.inputDigest),raw=await tx.get(root(ctx.projectId)+"/runs/"+digest(operationId));if(raw===null)return null;
 if(!obj(raw)||raw.projectId!==ctx.projectId||raw.actorUid!==ctx.actor.uid||raw.agentId!=="literature-synthesis"||raw.operationId!==operationId||raw.prerequisiteArtifactId!==p.inputDigest||!["Pending","Claimed","Failed","Cancelled","Completed"].includes(String(raw.state)))return error("Exact synthesis receipt provenance invalid.");
 const run=raw as unknown as DurableWorkflowRun,output=run.state==="Completed"?run.outputPayload as any:null;
 let review=null;
 if(run.state==="Completed"){
  const expected=synthesisTable(p);
  if(!obj(output)||output.projectId!==ctx.projectId||output.inputDigest!==p.inputDigest||!obj(output.approvedScope)||digest(output.approvedScope)!==p.inputDigest||output.scientificApproval!==false||output.claimMutation!==false||output.providerCalls!==0||!obj(output.ownerConfirmation)||output.ownerConfirmation.actorUid!==ctx.actor.uid||output.ownerConfirmation.actorEmail!==ctx.actor.email||output.ownerConfirmation.inputDigest!==p.inputDigest||!text(output.ownerConfirmation.rationale)||run.requestDigest!==digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,workflowKind:run.workflowKind,stage:"Evidence",agentId:"literature-synthesis",artifacts:synthesisArtifacts,payloadDigest:digest(output.ownerConfirmation)})||run.approvalState!=="Pending Researcher Review"||run.completionDigest!==digest({outputArtifactId:run.outputArtifactId,outputPayload:output})||Object.keys(expected).some(k=>digest(output[k])!==digest((expected as any)[k])))return error("Exact current synthesis output invalid.");
  const item=await tx.get(root(ctx.projectId)+"/literatureSynthesisReviews/"+digest(operationId));
  if(item!==null){if(!obj(item)||!obj(item.receipt)||item.receiptDigest!==digest(item.receipt)||item.immutable!==true||item.receipt.projectId!==ctx.projectId||item.receipt.actorUid!==ctx.actor.uid||item.receipt.actorEmail!==ctx.actor.email||item.receipt.operationId!==operationId||item.receipt.inputDigest!==p.inputDigest||item.receipt.outputDigest!==digest(output)||!["Reviewed","Hold","Reject"].includes(String(item.receipt.decision))||!text(item.receipt.rationale)||item.receipt.scientificApproval!==false)return error("Exact synthesis review receipt invalid.");review=item.receipt;}
 }
 return {operationId,state:run.state,output,review};
}
export async function previewLiteratureSynthesis(ctx:Context,b:unknown){
 if(!exact(b,["claimIds"]))return error("Exact reviewed claim IDs required.","INVALID_OPERATION_REQUEST");
 const ids=synthesisIds(b);
 return requireStore(ctx).transaction(async tx=>{const p=await literatureSynthesisInputs(ctx,tx,ids,new Date().toISOString());return {status:"synthesis-preview",inputDigest:p.inputDigest,scope:p.scope,operationId:synthesisOperation(ctx,p.inputDigest),run:await readLiteratureSynthesis(ctx,tx,p),scientificApproval:false};});
}
export async function executeLiteratureSynthesis(ctx:Context,b:unknown){
 if(!exact(b,["claimIds","expectedInputDigest","confirmedExactSynthesis","rationale"])||typeof b.expectedInputDigest!=="string"||!SHA256.test(b.expectedInputDigest)||b.confirmedExactSynthesis!==true||!text(b.rationale))return error("Explicit exact synthesis confirmation and rationale required.","INVALID_OPERATION_REQUEST");
 const ids=synthesisIds(b),store=requireStore(ctx),p=await store.transaction(tx=>literatureSynthesisInputs(ctx,tx,ids,new Date().toISOString()));
 if(b.expectedInputDigest!==p.inputDigest)return error("Current reviewed claim scope changed.","OPERATION_IDENTITY_CONFLICT");
 const confirmation={actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,inputDigest:p.inputDigest,rationale:String(b.rationale).trim()};
 const execution=await new DurableWorkflowExecutor(store).executeWithLease({projectId:ctx.projectId,actor:ctx.actor,project:p.project as unknown as Record<string,unknown>,workflowKind:resolveSearchWorkflowKind(String(p.project.projectType)),stage:"Evidence",agentId:"literature-synthesis",artifacts:synthesisArtifacts,idempotencyKey:synthesisKey(p.inputDigest),payloadDigest:digest(confirmation),prerequisiteArtifactId:p.inputDigest,workerId:"tehqiq-synthesis-"+process.pid,maxAttempts:1,leaseTtlMs:60000,verifyPersistedPrerequisites:async tx=>{const latest=await literatureSynthesisInputs(ctx,tx,ids,new Date().toISOString());if(latest.inputDigest!==p.inputDigest)return error("Current synthesis scope changed before dispatch.");}},async()=>{
  const output={projectId:ctx.projectId,inputDigest:p.inputDigest,approvedScope:p.scope,ownerConfirmation:confirmation,createdAt:new Date().toISOString(),...synthesisTable(p),scientificApproval:false,claimMutation:false,providerCalls:0};
  if(Buffer.byteLength(JSON.stringify(output),"utf8")>450000)return error("Synthesis output exceeds safe durable size.");
  return {outputArtifactId:"literature-synthesis-"+p.inputDigest.slice(0,48),outputPayload:output,value:output};
 });
 const current=await store.transaction(async tx=>{const a=await literatureSynthesisInputs(ctx,tx,ids,new Date().toISOString());if(a.inputDigest!==p.inputDigest)return error("Current synthesis scope changed before readback.");return readLiteratureSynthesis(ctx,tx,a);});
 if(!current||current.state!=="Completed")return error("Exact synthesis checkpoint completion not established.");
 return {status:"synthesis-prepared",run:current,replayed:execution.replayed,scientificApproval:false};
}
export async function reviewLiteratureSynthesis(ctx:Context,b:unknown){
 if(!exact(b,["claimIds","expectedInputDigest","operationId","confirmedExactSynthesisReview","decision","rationale"])||typeof b.expectedInputDigest!=="string"||!SHA256.test(b.expectedInputDigest)||!isValidWorkflowOperationId(b.operationId)||b.confirmedExactSynthesisReview!==true||!["Reviewed","Hold","Reject"].includes(String(b.decision))||!text(b.rationale))return error("Separate exact synthesis review and decision required.","INVALID_OPERATION_REQUEST");
 const ids=synthesisIds(b);
 return requireStore(ctx).transaction(async tx=>{
  const p=await literatureSynthesisInputs(ctx,tx,ids,new Date().toISOString()),run=await readLiteratureSynthesis(ctx,tx,p);
  if(p.inputDigest!==b.expectedInputDigest||!run||run.operationId!==b.operationId||run.state!=="Completed")return error("Exact current synthesis completion required.");
  const facts={projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,operationId:run.operationId,inputDigest:p.inputDigest,outputDigest:digest(run.output),decision:b.decision,rationale:String(b.rationale).trim(),scientificApproval:false};
  if(run.review){if(Object.entries(facts).some(([k,v])=>digest((run.review as any)[k])!==digest(v)))return error("Synthesis review already recorded; conflicting replacement denied.","OPERATION_IDENTITY_CONFLICT");return {status:"synthesis-reviewed",review:run.review,replayed:true,scientificApproval:false};}
  const receipt={...facts,createdAt:new Date().toISOString()};tx.create(root(ctx.projectId)+"/literatureSynthesisReviews/"+digest(run.operationId),{receipt,receiptDigest:digest(receipt),immutable:true});
  return {status:"synthesis-reviewed",review:receipt,replayed:false,scientificApproval:false};
 });
}
// Bounded descriptive coverage only. Uncovered included reports are workflow gaps, not research-literature gaps.
export async function inspectSystematicEvidenceCoverage(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,[]))return error("No client evidence or claim input accepted.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{
 const p=await currentProject(ctx,tx) as unknown as ProjectState,review=await resolveCurrentIncludedSystematicReports(ctx,tx),timestamp=now();
 const candidates=review.included.map(x=>({candidateId:x.proof.candidateId,documentId:x.document.documentId,documentHash:x.document.documentHash,sourceId:x.document.sourceId,registryCurrent:false,verifiedEvidenceIds:[] as string[],approvedClaimIds:[] as string[]}));
 if(candidates.length>12||(p.evidenceRecords||[]).length>50||(p.claims||[]).length>30)return error("Coverage inspection bounded to 12 included reports, 50 evidence records and 30 claims; narrow the reviewed cohort.");
 for(let i=0;i<candidates.length;i++){const x=candidates[i],doc=review.included[i].document;try{await verifyGovernedSourceApproval(ctx,tx,doc.proposalOperationId,doc.sourceId,timestamp);x.registryCurrent=true;}catch{/* held */}}
 const currentEvidence=new Map<string,string>();
 for(const e of p.evidenceRecords||[]){try{const b=await claimEvidenceBinding(ctx,tx,p,e.evidenceId,timestamp),x=candidates.find(v=>v.candidateId===b.systematicProof?.candidateId);if(x){x.verifiedEvidenceIds.push(e.evidenceId);currentEvidence.set(e.evidenceId,x.candidateId);}}catch{/* held, not counted */}}
 const heldClaims:string[]=[];
 for(const claim of p.claims||[]){try{const c=await approvedDraftClaim(ctx,tx,p,claim.id,claim.manuscriptSection,timestamp);for(const e of c.direct){const x=candidates.find(v=>v.candidateId===currentEvidence.get(e.evidenceId));if(x&&!x.approvedClaimIds.includes(claim.id))x.approvedClaimIds.push(claim.id);}}catch{heldClaims.push(claim.id);}}
 return {status:"ok",reviewId:review.reviewId,stageDigest:review.stageDigest,resolutionDigest:review.resolutionDigest,reports:candidates,heldClaimIds:heldClaims,uncoveredReportCount:candidates.filter(x=>!x.verifiedEvidenceIds.length).length,unlinkedReportCount:candidates.filter(x=>!x.approvedClaimIds.length).length,method:"Deterministic workflow coverage of current included reports and exact approved claims; not scientific gap discovery or independent contradiction inference.",publicationReady:false};
 });
}
async function assembleDraft(ctx:Context,tx:WorkflowTransaction,project:ProjectState,sectionId:string,claimIds:string[],timestamp:string){
 const section=draftingSection(project,sectionId),citations:DraftCitation[]=[],spans:DraftSpan[]=[],blocks:string[]=[];
 for(const id of claimIds){
  const {claim,p,direct,context}=await approvedDraftClaim(ctx,tx,project,id,section.title,timestamp);
  const labels:string[]=[];
  for(const e of direct){
   let citation=citations.find(c=>c.sourceId===e.sourceId);
   if(!citation){
    const source=(project.sources||[]).find(s=>s.id===e.sourceId);
    if(!source||!source.doi||normalizeDoi(source.doi)!==normalizeDoi(e.sourceDoi||"")||!normalizeDoi(source.doi)||source.title!==e.sourceTitle||!source.governedVerification||source.governedVerification.checkId!==e.sourceCheckId)return error("Current verified DOI and source metadata required for citation.");
    citation=JSON.parse(JSON.stringify({label:`S${citations.length+1}`,sourceId:source.id,title:source.title,authors:source.authors,year:source.year,venue:source.journalOrVenue,doi:normalizeDoi(source.doi),sourceCheckId:e.sourceCheckId,sourceDigest:source.governedVerification.sourceDigest}));
    citations.push(citation!);
   }
   if(!labels.includes(citation!.label))labels.push(citation!.label);
  }
  const base=blocks.join("\n\n").length+(blocks.length?2:0);
  // Segment exact approved text, preserving original offsets; no paraphrasing.
  const segments=[...new Intl.Segmenter("en",{granularity:"sentence"}).segment(claim.claimText)];
  for(const s of segments){
   if(!s.segment.trim())continue;
   const start=base+s.index,end=start+s.segment.length;
   spans.push({sentenceId:`sentence-${digest({sectionId,claimId:id,start,end,text:s.segment}).slice(0,48)}`,text:s.segment,start,end,claimId:id,claimDigest:digest(claim),claimProposalId:p.proposalId,directEvidence:direct,contextEvidence:context,citationLabels:labels});
  }
  blocks.push(claim.claimText+` [${labels.join(", ")}]`);
 }
 const assembledText=blocks.join("\n\n");
 if(!spans.length||spans.some(s=>assembledText.slice(s.start,s.end)!==s.text))return error("Sentence provenance assembly failed.");
 const limitations=["Draft only: exact researcher-approved claim wording, no AI paraphrase or independent scientific validation.","Citations are internal source labels for direct support; contextual and partially supporting passages remain separate in provenance. Not an exact journal citation style.","Numeric token matching is lexical only, not independent verification of scientific interpretation.","Only selected claims are assembled; missing evidence, methods, results, transitions and other section requirements may remain. No experimental results or manuscript-ready status."];
 const result={sectionId,sectionTitle:section.title,sectionVersion:section.version,claimIds,spans,citations,text:assembledText,limitations};
 if(Buffer.byteLength(JSON.stringify(result),"utf8")>560_000)return error("Draft exceeds safe storage bounds. Choose fewer exact claims.");
 return result;
}
const draftRequest=(b:Record<string,unknown>)=>({sectionId:b.sectionId,claimIds:b.claimIds,parentDraftId:b.parentDraftId,...(typeof b.writerProposalId==="string"?{writerProposalId:b.writerProposalId,writerProposalDigest:b.writerProposalDigest}:{})});
function readDraft(ctx:Context,raw:unknown,id:string):DraftDocument{
 if(!obj(raw)||!obj(raw.draft)||raw.immutable!==true||raw.draftDigest!==digest(raw.draft))return error("Immutable draft missing or corrupt.");
 const d=raw.draft as unknown as DraftDocument;
 if(d.id!==id||d.projectId!==ctx.projectId||d.actorUid!==ctx.actor.uid||d.actorEmail!==ctx.actor.email||d.algorithmVersion!==draftVersion||d.state!=="Draft only")return error("Exact draft scope or version invalid.","UNAUTHORIZED_SCOPE");
 return d;
}
const optionalWithdrawalPath=(ctx:Context,id:string)=>`${root(ctx.projectId)}/optionalLiteratureReviewWithdrawals/${id}`;
async function readOptionalWithdrawal(ctx:Context,tx:WorkflowTransaction,d:DraftDocument){
 if(!isDistinctLiteratureReview(d.sectionTitle))return null;
 const raw=await tx.get(optionalWithdrawalPath(ctx,d.id));if(raw===null)return null;
 const review=await getDraftReview(ctx,tx,d);if(!obj(raw)||raw.immutable!==true||!obj(raw.withdrawal)||raw.withdrawalDigest!==digest(raw.withdrawal)||raw.withdrawal.draftId!==d.id||raw.withdrawal.draftDigest!==digest(d)||!review||review.decision!=="Reviewed"||raw.withdrawal.reviewDigest!==digest(review)||raw.withdrawal.projectId!==ctx.projectId||raw.withdrawal.actorUid!==ctx.actor.uid||raw.withdrawal.actorEmail!==ctx.actor.email||raw.withdrawal.publicationReady!==false||raw.withdrawal.decision!=="Withdrawn")return error("Optional literature review withdrawal integrity invalid.");return raw.withdrawal;
}
async function verifyDraftCurrent(ctx:Context,tx:WorkflowTransaction,project:ProjectState,d:DraftDocument,timestamp:string){
 if(await readOptionalWithdrawal(ctx,tx,d))return error("Optional Literature Review was withdrawn; create a separately reviewed revision.");
 const head=await readPublicationDraftHead(ctx,tx,d.sectionId);if(head?.kind!=="Literature"||head.draftId!==d.id||head.draftDigest!==digest(d))return error("Draft superseded; select latest reviewed version.");
 const next=await assembleDraft(ctx,tx,project,d.sectionId,d.claimIds,timestamp);
 const recorded={sectionId:d.sectionId,sectionTitle:d.sectionTitle,sectionVersion:d.sectionVersion,claimIds:d.claimIds,spans:d.spans,citations:d.citations,text:d.text,limitations:d.limitations};
 if(digest(next)!==digest(recorded))return error("Draft inputs changed; a new reviewed draft version is required.");
 if(d.localWriterProvenance)await verifyConsumedLocalWriter(ctx,tx,d,next);
 return next;
}
async function getDraftReview(ctx:Context,tx:WorkflowTransaction,d:DraftDocument){
 const existing=await tx.get(draftReviewPath(ctx,d.id));
 if(existing===null)return null;
 if(!obj(existing)||existing.projectId!==ctx.projectId||existing.draftId!==d.id||existing.draftDigest!==digest(d)||existing.actorUid!==ctx.actor.uid||existing.actorEmail!==ctx.actor.email||existing.immutable!==true||!["Reviewed","Hold","Reject"].includes(String(existing.decision))||existing.manuscriptApproved!==false)return error("Draft review provenance invalid.");
 return existing;
}
export async function createGovernedDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 const fields=["draftKey","sectionId","claimIds","parentDraftId","confirmedExactAssembly","expectedRevision","expectedVersion"];
 if((!exact(body,fields)&&!exact(body,[...fields,"writerProposalId","writerProposalDigest"]))||typeof body.draftKey!=="string"||! /^[a-zA-Z0-9_-]{8,100}$/.test(body.draftKey)||!boundedId(body.sectionId)||!Array.isArray(body.claimIds)||body.claimIds.length<1||body.claimIds.length>8||body.claimIds.some(c=>typeof c!=="string"||!actualClaimPattern.test(c))||new Set(body.claimIds).size!==body.claimIds.length||!(body.parentDraftId===null||typeof body.parentDraftId==="string"&&draftPattern.test(body.parentDraftId))||body.confirmedExactAssembly!==true||!revisions(body))return error("Exact section, 1–8 distinct approved claim IDs, explicit assembly confirmation and current version required.","INVALID_OPERATION_REQUEST");
 const aiUse=Object.hasOwn(body,"writerProposalId");
 if(aiUse&&(typeof body.writerProposalId!=="string"||!localWriterPattern.test(body.writerProposalId)||typeof body.writerProposalDigest!=="string"||!SHA256.test(body.writerProposalDigest)))return error("Exact accepted writer proposal ID and digest required.","INVALID_OPERATION_REQUEST");
 const id=`draft-${digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,key:body.draftKey}).slice(0,48)}`,timestamp=now(),requestDigest=digest(draftRequest(body));
 return requireStore(ctx).transaction(async tx=>{
  const project=await draftingProject(ctx,tx),path=draftPath(ctx,id),prior=await tx.get(path);
  if(prior!==null){const d=readDraft(ctx,prior,id);if(d.requestDigest!==requestDigest)return error("Draft key already bound to different exact inputs.","OPERATION_IDENTITY_CONFLICT");await verifyDraftCurrent(ctx,tx,project,d,timestamp);return {status:"drafted",draft:d,draftDigest:digest(d),replayed:true};}
  requireVersion(project,body);
  const parentId=body.parentDraftId as string|null;
  if(parentId){const parent=readDraft(ctx,await tx.get(draftPath(ctx,parentId)),parentId);if(parent.sectionId!==body.sectionId||parent.id===id)return error("Revision must reference an existing draft for the same section.");const review=await getDraftReview(ctx,tx,parent);if(!review)return error("Review or hold/reject the previous draft before producing a revision.");}
  const previousHead=await readPublicationDraftHead(ctx,tx,body.sectionId as string);
  if(previousHead?(previousHead.kind!=="Literature"||parentId!==previousHead.draftId):parentId!==null)return error("Revision must identify the current literature draft head.","OPERATION_IDENTITY_CONFLICT");
  const assembled=await assembleDraft(ctx,tx,project,body.sectionId as string,body.claimIds as string[],timestamp);
  const localWriterProvenance=aiUse?await authorizeLocalWriterUse(ctx,tx,String(body.writerProposalId),String(body.writerProposalDigest),id,parentId,assembled,timestamp):undefined;
  const d:DraftDocument={...assembled,...(localWriterProvenance?{localWriterProvenance}:{}),id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,parentDraftId:parentId,algorithmVersion:draftVersion,createdAt:timestamp,projectVersion:project.version||1,sealRevision:project.trustedTransitionIntegrity!.revision,sealDigest:project.trustedTransitionIntegrity!.digest,requestDigest,state:"Draft only"};
  if(localWriterProvenance){const use={projectId:ctx.projectId,actorUid:ctx.actor.uid,proposalId:localWriterProvenance.proposalId,proposalDigest:localWriterProvenance.proposalDigest,draftId:d.id,draftDigest:digest(d),parentDraftId:parentId,proofDigest:digest(localWriterProvenance),usedAt:timestamp,scientificApproval:false};tx.create(localWriterUsePath(ctx,localWriterProvenance.proposalId),{use,useDigest:digest(use),immutable:true});}
  tx.create(path,{draft:d,draftDigest:digest(d),immutable:true});
  setPublicationDraftHead(ctx,tx,d.sectionId,"Literature",d.id,digest(d),d.createdAt,previousHead);
  return {status:"drafted",draft:d,draftDigest:digest(d),replayed:false};
 });
}
export async function inspectGovernedDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["draftId"])||typeof body.draftId!=="string"||!draftPattern.test(body.draftId))return error("Exact draft ID required.","INVALID_OPERATION_REQUEST");
 const id=body.draftId as string;return requireStore(ctx).transaction(async tx=>{
 const project=await draftingProject(ctx,tx),d=readDraft(ctx,await tx.get(draftPath(ctx,id)),id),review=await getDraftReview(ctx,tx,d);
 try{await verifyDraftCurrent(ctx,tx,project,d,now());return {status:"ok",current:true,draft:d,draftDigest:digest(d),review};}catch{const withdrawn=!!await readOptionalWithdrawal(ctx,tx,d);return {status:"ok",current:false,draft:{id:d.id,sectionId:d.sectionId,sectionTitle:d.sectionTitle,parentDraftId:d.parentDraftId,claimIds:d.claimIds,state:"Draft only"},draftDigest:digest(d),review,...(withdrawn?{withdrawn:true}:{}),reason:withdrawn?"Optional Literature Review withdrawn; create a separate reviewed revision.":"Draft evidence, registry or section no longer current. Review/hold or revise; export blocked."};}
 });
}
export async function reviewGovernedDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["draftId","draftDigest","confirmedExactDraft","decision","rationale","expectedRevision","expectedVersion"])||typeof body.draftId!=="string"||!draftPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!SHA256.test(body.draftDigest)||body.confirmedExactDraft!==true||!["Reviewed","Hold","Reject"].includes(String(body.decision))||!text(body.rationale)||!revisions(body))return error("Explicit separate exact draft review, decision, rationale and project revision required.","INVALID_OPERATION_REQUEST");
 const id=body.draftId as string,timestamp=now();return requireStore(ctx).transaction(async tx=>{
 const project=await draftingProject(ctx,tx),d=readDraft(ctx,await tx.get(draftPath(ctx,id)),id),old=await getDraftReview(ctx,tx,d);
 if(body.draftDigest!==digest(d))return error("Exact draft digest mismatch.");
 if(body.decision==="Reviewed")await verifyDraftCurrent(ctx,tx,project,d,timestamp);
 const rationale=String(body.rationale).trim();
 if(old){if(old.decision!==body.decision||old.rationale!==rationale)return error("Immutable draft disposition already exists.","OPERATION_IDENTITY_CONFLICT");return {status:"reviewed",review:old,replayed:true};}
 requireVersion(project,body);
 const review={projectId:ctx.projectId,draftId:id,draftDigest:digest(d),actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,decision:body.decision,rationale,reviewedAt:timestamp,immutable:true,manuscriptApproved:false,publicationReady:false};
 tx.create(draftReviewPath(ctx,id),review);return {status:"reviewed",review,replayed:false};
 });
}
export async function exportGovernedDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["draftId","draftDigest"])||typeof body.draftId!=="string"||!draftPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!SHA256.test(body.draftDigest))return error("Exact draft ID and digest required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{
 const project=await draftingProject(ctx,tx),d=readDraft(ctx,await tx.get(draftPath(ctx,body.draftId as string)),body.draftId as string);
 if(body.draftDigest!==digest(d))return error("Exact draft digest mismatch.");
 const review=await getDraftReview(ctx,tx,d);if(review?.decision!=="Reviewed")return error("Explicit researcher review of the draft required before export.");
 await verifyDraftCurrent(ctx,tx,project,d,now());
 return {status:"draft-export",export:{format:"Reviewed draft only — not manuscript approved or publication ready",draft:d,draftDigest:digest(d),review,exportedAt:now()}};
 });
}

export async function critiqueGovernedDraft(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["draftId","draftDigest"])||typeof body.draftId!=="string"||!draftPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!SHA256.test(body.draftDigest))return error("Exact draft ID and digest required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{
  const p=await draftingProject(ctx,tx),d=readDraft(ctx,await tx.get(draftPath(ctx,body.draftId as string)),body.draftId as string);
  if(body.draftDigest!==digest(d))return error("Draft digest mismatch.");
  let current=true;try{await verifyDraftCurrent(ctx,tx,p,d,now());}catch{current=false;}
  const unselected=(p.claims||[]).filter(c=>sectionName(c.manuscriptSection)===sectionName(d.sectionTitle)&&!d.claimIds.includes(c.id)).length;
  const checks=structuralDraftChecks("Literature",{sectionId:d.sectionId,text:current?d.text:"",limitations:d.limitations,current,provenanceCount:current?d.spans.length:0,unselectedClaims:unselected},d.sectionId===OPTIONAL_LITERATURE_REVIEW_ID?[...(p.sections||[]),draftingSection(p,d.sectionId)]:p.sections||[]);
  return persistStructuralCritique(tx,root(ctx.projectId)+"/manuscriptCritiques",{projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,draftId:d.id,draftDigest:digest(d),kind:"Literature",projectVersion:p.version||1,projectRevision:p.trustedTransitionIntegrity!.revision,checks},now());
 });
}

/** Server-only, same-transaction publication boundary. No browser-provided text or source objects. */
export async function resolvePublicationLiteratureDraft(ctx:Context,tx:WorkflowTransaction,id:string,expectedDigest:string,timestamp:string){
 if(!draftPattern.test(id)||!SHA256.test(expectedDigest))return error("Exact literature draft ID and digest required.","INVALID_OPERATION_REQUEST");
 const p=await draftingProject(ctx,tx),d=readDraft(ctx,await tx.get(draftPath(ctx,id)),id),review=await getDraftReview(ctx,tx,d),head=await readPublicationDraftHead(ctx,tx,d.sectionId);
 if(digest(d)!==expectedDigest||review?.decision!=="Reviewed"||head?.kind!=="Literature"||head.draftId!==d.id||head.draftDigest!==expectedDigest)return error("Current latest reviewed literature draft required; create a new reviewed revision if no latest pointer exists.");
 await verifyDraftCurrent(ctx,tx,p,d,timestamp);
 return {draft:d,draftDigest:expectedDigest,reviewDigest:digest(review),head};
}

/** Explicit owner withdrawal never rewrites the original Reviewed receipt. */
export async function withdrawOptionalLiteratureReview(ctx:Context,body:unknown,now=()=>new Date().toISOString()){
 if(!exact(body,["draftId","draftDigest","confirmedWithdraw","rationale"])||typeof body.draftId!=="string"||!draftPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!SHA256.test(body.draftDigest)||body.confirmedWithdraw!==true||!text(body.rationale))return error("Exact optional literature review withdrawal confirmation required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{await draftingProject(ctx,tx);const d=readDraft(ctx,await tx.get(draftPath(ctx,body.draftId as string)),body.draftId as string),review=await getDraftReview(ctx,tx,d);if(!isDistinctLiteratureReview(d.sectionTitle)||body.draftDigest!==digest(d)||review?.decision!=="Reviewed")return error("Only an exact separately Reviewed Literature Review draft can be withdrawn.");const old=await readOptionalWithdrawal(ctx,tx,d);if(old){if(old.rationale!==String(body.rationale).trim())return error("Immutable withdrawal conflict.","OPERATION_IDENTITY_CONFLICT");return {status:"withdrawn",withdrawal:old,withdrawalDigest:digest(old),replayed:true};}const withdrawal={projectId:ctx.projectId,draftId:d.id,draftDigest:digest(d),reviewDigest:digest(review),actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,rationale:String(body.rationale).trim(),decision:"Withdrawn",withdrawnAt:now(),publicationReady:false,immutable:true};const withdrawalDigest=digest(withdrawal);tx.create(optionalWithdrawalPath(ctx,d.id),{withdrawal,withdrawalDigest,immutable:true});return {status:"withdrawn",withdrawal,withdrawalDigest,replayed:false};});
}
/** Current, separately owner-reviewed optional Literature Review supplement. No original source passages or raw documents.
 * It is not one of the six canonical manuscript sections and has not received package-level specialist review. */
export async function currentOptionalLiteratureSupplement(ctx:Context,tx:WorkflowTransaction,pkg:{id:string;packageDigest:string;manifest:{selectedSections:{sectionId:string}[]}},timestamp=new Date().toISOString()){
 const project=await draftingProject(ctx,tx),section=optionalLiteratureReviewSection(project.sections||[]);if(!section||pkg.manifest.selectedSections.some(s=>s.sectionId===section.id))return null;
 const head=await readPublicationDraftHead(ctx,tx,section.id);if(!head||head.kind!=="Literature")return null;
 try{
  const r=await resolvePublicationLiteratureDraft(ctx,tx,head.draftId,head.draftDigest,timestamp),d=r.draft;if(d.sectionId!==section.id||!isDistinctLiteratureReview(d.sectionTitle))return null;
  const safe=(e:EvidenceBinding)=>({evidenceId:e.evidenceId,sourceId:e.sourceId,documentId:e.documentId,documentHash:e.documentHash,documentVersion:e.documentVersion,chunkId:e.chunkId,chunkHash:e.chunkHash,sourceLocation:e.sourceLocation,evidenceDigest:e.evidenceDigest,sourceCheckId:e.sourceCheckId,receiptDigest:e.receiptDigest,...(e.systematicProof?{systematicProof:e.systematicProof}:{})});
  const spans=d.spans.map(s=>({sentenceId:s.sentenceId,start:s.start,end:s.end,claimId:s.claimId,claimDigest:s.claimDigest,claimProposalId:s.claimProposalId,citationLabels:s.citationLabels,directEvidence:s.directEvidence.map(safe),contextEvidence:s.contextEvidence.map(c=>({relationship:c.relationship,binding:safe(c.binding)}))}));
  const numericEvidence=deriveNumericEvidence({coverageAudit:true,draftId:d.id,draftDigest:r.draftDigest,createdAt:d.createdAt,text:d.text,spans:literatureNumericSpans(d)});
  const binding={projectId:ctx.projectId,packageId:pkg.id,packageDigest:pkg.packageDigest,sectionId:d.sectionId,draftId:d.id,draftDigest:r.draftDigest,reviewDigest:r.reviewDigest,textSha256:createHash("sha256").update(d.text,"utf8").digest("hex"),citationDigest:digest(d.citations),evidenceDigest:digest(spans),numericEvidenceDigest:digest(numericEvidence),...(d.localWriterProvenance?{localWriterProvenanceDigest:digest(d.localWriterProvenance)}:{})},id="reviewliterature-"+digest(binding).slice(0,48);
  return {id,filename:"literature-review-REVIEW-ONLY.json",label:"Separately owner-reviewed Literature Review (JSON supplement)",binding,text:d.text,citations:d.citations,spans,numericEvidence,...(d.localWriterProvenance?{localWriterProvenance:d.localWriterProvenance}:{}),limitations:[...d.limitations,"Optional owner-reviewed supplement, not part of the canonical six-section manuscript or specialist-reviewed package; no independent synthesis, scientific or publication approval."]};
 }catch(e){if(e instanceof WorkflowOrchestrationError&&["PREREQUISITES_BLOCKED","OPERATION_IDENTITY_CONFLICT"].includes(e.code))return null;throw e;}
}

/** Read-only authoritative review input; callers must independently authorize current owner/reviewer scope.
 * No provider call, import or source verification. Never returns raw full text. */
export async function resolveSystematicRetrievalSnapshot(ctx:Context,tx:WorkflowTransaction,proposalOperationId:string){
 const op=operation(proposalOperationId),{project,approval}=await verifyApproval(ctx,tx,op);
 const retrieval=await readRetrievalRun(ctx,tx,op),raw=await tx.get(`${root(ctx.projectId)}/runs/${digest(op)}`);
 if(!retrieval?.result||!retrieval.resultDigest||retrieval.state!=="Completed"||!obj(raw)||!boundedId(raw.prerequisiteArtifactId)||project.projectType!=="Systematic review")return error("Exact completed systematic-review retrieval receipt required.");
 const result=retrieval.result;
 if(result.records.length>60||new Set(result.records.map(r=>r.sourceId)).size!==result.records.length)return error("Ambiguous returned source IDs or bounded retrieval exceeded.");
 const records=result.records.map(r=>({sourceId:r.sourceId,provider:r.provider,providerId:r.providerId,providerRecordId:r.providerRecordId??null,title:r.title??null,year:r.year??null,journal:r.journalOrVenue??null,authors:r.authors??[],identifiers:{doi:normalizeDoi(r.doi||"").toLowerCase()||null,pmid:r.pmid?.trim().match(/^\d+$/)?.[0]??null,pmcid:r.pmcid?.trim().toUpperCase().match(/^PMC\d+$/)?.[0]??null,arxiv:normalizeArxivId(r.arxivId||"").toLowerCase()||null},recordDigest:digest(r)}));
 return {proposalOperationId:op,retrievalOperationId:retrieval.operationId,questionId:raw.prerequisiteArtifactId,questionDigest:approval.questionDigest,planDigest:approval.planDigest,resultDigest:retrieval.resultDigest,status:result.status,providerExecutions:result.searchExecution.providerExecutions.map(x=>({provider:x.provider,status:x.status,reportedNormalizedCount:x.count,errors:x.errors.map(e=>e.slice(0,500)),warnings:x.warnings.map(e=>e.slice(0,500))})),records};
}


// Read-only exact executed-search evidence for reproducibility appendix. This does not modify
// the historical retrieval/screening identity or contact any provider.
export async function resolveSystematicSearchAudit(ctx:Context,tx:WorkflowTransaction,proposalOperationId:string){
 const op=operation(proposalOperationId),{approval,project}=await verifyApproval(ctx,tx,op),run=await readRetrievalRun(ctx,tx,op);
 if(project.projectType!=="Systematic review"||!run?.result||!run.resultDigest||run.state!=="Completed")return error("Current completed systematic retrieval required.");
 const result=run.result,ex=result.searchExecution,expected=approval.plan.providers;
 const isTime=(x:unknown):x is string=>typeof x==="string"&&Number.isFinite(Date.parse(x));
 if(!ex||!Array.isArray(ex.providerExecutions)||!Array.isArray(ex.results)||!Array.isArray(ex.returnedSourceIds)||ex.providerExecutions.length!==expected.length||new Set(ex.providerExecutions.map(x=>x.provider)).size!==expected.length||ex.providerExecutions.some(x=>!expected.includes(x.provider))||!isTime(result.startedAt)||!isTime(result.completedAt)||Date.parse(result.completedAt)<Date.parse(result.startedAt))return error("Exact search execution audit is unavailable.");
 const executions=ex.providerExecutions.map(x=>{
  const actual=ex.results.filter(y=>y.provider===x.provider),retained=result.records.filter(y=>y.provider===x.provider);
  if(typeof x.syntax!=="string"||x.syntax!==approval.plan.providerSyntax[x.provider]||!isTime(x.startedAt)||!isTime(x.completedAt)||Date.parse(x.completedAt)<Date.parse(x.startedAt)||!Array.isArray(x.returnedSourceIds)||!Number.isSafeInteger(x.count)||x.count<0||x.count!==x.returnedSourceIds.length||x.count!==actual.length||digest(x.returnedSourceIds)!==digest(actual.map(y=>y.sourceId))||retained.some(y=>!x.returnedSourceIds.includes(y.sourceId))||!["Completed","Not Found","Rate Limited","Not Configured","Error"].includes(x.status))return error("Provider syntax, timing or normalized count audit does not reconcile.");
  const completed=x.status==="Completed"||x.status==="Not Found";
  if(!completed&&retained.length!==0||completed&&retained.length!==actual.length)return error("Retained candidate records do not reconcile with provider status.");
  return {provider:x.provider,executedSyntax:x.syntax,startedAt:x.startedAt,completedAt:x.completedAt,status:x.status,reportedNormalizedCount:x.count,retainedForCohort:retained.length,discardedAlongsideFailure:actual.length-retained.length,limit:approval.plan.filters.maxResultsPerProvider??null,limitReached:typeof approval.plan.filters.maxResultsPerProvider==="number"&&x.count>=approval.plan.filters.maxResultsPerProvider,returnedSourceIds:[...x.returnedSourceIds],retainedSourceIds:retained.map(y=>y.sourceId),successfulEmpty:x.status==="Not Found"||x.status==="Completed"&&x.count===0};
 });
 if(executions.reduce((n,x)=>n+x.reportedNormalizedCount,0)!==ex.results.length||executions.reduce((n,x)=>n+x.retainedForCohort,0)!==result.records.length||ex.counts?.total!==ex.results.length||digest(ex.returnedSourceIds)!==digest(ex.results.map(x=>x.sourceId)))return error("Search execution total does not reconcile.");
 return {proposalOperationId:op,retrievalOperationId:run.operationId,planDigest:approval.planDigest,resultDigest:run.resultDigest,executedAt:ex.executedAt??null,startedAt:result.startedAt,completedAt:result.completedAt,filters:approval.plan.filters,status:result.status,executions,normalizedBeforeFailureDiscard:ex.results.length,retainedForScreening:result.records.length,coverageScope:"Bounded normalized records; not total database hits, and not an exhaustive search."};
}

// Server-only full-text identity, never returns bytes, passages or rights disclosures to reviewer.
export async function resolveSystematicDocument(ctx:Context,tx:WorkflowTransaction,op:string,sourceId:string,documentId:string){
 if(!docIdPattern.test(documentId)||!boundedId(sourceId))return error("Exact imported source and indexed document ID required.");
 const doc=await validatedDocument(ctx,tx,op,documentId,await tx.get(documentPath(ctx,documentId)));
 if(doc.sourceId!==sourceId)return error("Document belongs to a different source.");
 return {proposalOperationId:op,sourceId,returnedSourceId:doc.returnedSourceId,sourceDigest:doc.sourceDigest,receiptDigest:doc.receiptDigest,documentId,documentHash:doc.documentHash,documentVersion:doc.documentVersion,chunkCount:doc.chunks.length};
}


// Exact public search methods and current accepted finding provenance, no raw passage export.
export async function resolveSystematicSearchMethods(ctx:Context,tx:WorkflowTransaction,op:string){
 const {approval,project}=await verifyApproval(ctx,tx,op),run=await readRetrievalRun(ctx,tx,op);
 if(project.projectType!=="Systematic review"||!run?.result||!run.resultDigest||run.state!=="Completed")return error("Current systematic retrieval required.");
 return JSON.parse(JSON.stringify({proposalOperationId:op,planDigest:approval.planDigest,providers:approval.plan.providers,providerSyntax:approval.plan.providerSyntax,filters:approval.plan.filters,startedAt:run.result.startedAt,completedAt:run.result.completedAt,resultDigest:run.resultDigest,providerStatuses:run.result.searchExecution.providerExecutions.map(x=>({provider:x.provider,status:x.status,count:x.count}))}));
}
export async function resolveSystematicFindingClaim(ctx:Context,tx:WorkflowTransaction,project:ProjectState,claimId:string,sectionTitle:string,timestamp:string){
 if(project.projectType!=="Systematic review")return error("Systematic review project required.");
 const {claim,p,direct,context}=await approvedDraftClaim(ctx,tx,project,claimId,sectionTitle,timestamp);
 if(!direct.length||direct.some(x=>!x.systematicProof)||context.some(x=>!x.binding.systematicProof))return error("Exact systematic included report proof required.");
 if(/\b(?:p\s*[<=>]\s*\d|statistically significant|meta-analysis (?:showed|found|proved)|causal(?:ly)? proves|proves causation|generaliz(?:able|es) to)\b/i.test(claim.claimText))return error("No unsupported meta-analytic, causal or generalization claim in review findings.");
 const safe=(x:EvidenceBinding)=>{const {exactPassage,...rest}=x;return rest;};
 const citations=direct.map(e=>{const s=project.sources.find(x=>x.id===e.sourceId);if(!s||!s.governedVerification||!s.doi||normalizeDoi(s.doi)!==normalizeDoi(e.sourceDoi||""))return error("Current exact source citation required.");return {sourceId:s.id,title:s.title,authors:s.authors,year:s.year??null,venue:s.journalOrVenue,doi:normalizeDoi(s.doi),sourceCheckId:e.sourceCheckId,sourceDigest:s.governedVerification.sourceDigest};});
 return {claimId:claim.id,claimDigest:digest(claim),claimProposalId:p.proposalId,text:claim.claimText,directEvidence:direct.map(safe),contextEvidence:context.map(x=>({relationship:x.relationship,binding:safe(x.binding)})),citations};
}

/** Exact current evidence scope for empirical gap judgement; never returns raw passages. */
export async function resolveEmpiricalGapEvidence(ctx:Context,tx:WorkflowTransaction,project:ProjectState,evidenceId:string,timestamp:string){
 if(project.projectType!=="Original quantitative research"||project.dataSensitivity!=="Public"||!evidencePattern.test(evidenceId))return error("Exact Public empirical reviewed evidence required.");const b=await claimEvidenceBinding(ctx,tx,project,evidenceId,timestamp),{exactPassage,...safe}=b;return safe;
}

// R35a: local model can arrange whole approved claim paragraphs; the trusted
// deterministic assembler owns every word, number, citation and evidence span.
// R53a: separate newly generated Literature Review arrangement from the
// historical general literature contract. The exact-key output remains identical.
const genericWriterContract={schema:"local-claim-permutation-v1",prompt:"local-exact-claim-arrangement-v1",kind:"literature-arrangement",feature:"section-writer"} as const;
const distinctReviewWriterContract={schema:"local-literature-review-permutation-v1",prompt:"local-literature-review-arrangement-v1",kind:"literature-review-arrangement",feature:"LiteratureReviewWriter"} as const;
export function localLiteratureWriterContract(sectionTitle:string){
 return isDistinctLiteratureReview(sectionTitle)?distinctReviewWriterContract:genericWriterContract;
}
export function validLocalLiteratureWriterReceipt(sectionTitle:string,event:Record<string,unknown>){
 // Preserve exact historical V1 receipts, including already existing Review drafts.
 if(event.promptVersion===genericWriterContract.prompt&&event.responseSchemaId===genericWriterContract.schema)return true;
 return isDistinctLiteratureReview(sectionTitle)&&event.promptVersion===distinctReviewWriterContract.prompt&&event.responseSchemaId===distinctReviewWriterContract.schema&&event.feature===distinctReviewWriterContract.feature&&event.section==="Literature Review";
}
const localWriterPattern=/^writer-[a-f0-9]{48}$/;
const localWriterPath=(ctx:Context,id:string)=>root(ctx.projectId)+"/localWriterProposals/"+id;
const writerArtifact=(b:any)=>"approved-claims:"+digest({sectionId:b.sectionId,claimIds:b.claimIds,expectedVersion:b.expectedVersion,expectedRevision:b.expectedRevision});
export function validateLocalWriterOrder(raw:unknown,keys:readonly string[]){
 if(!exact(raw,["orderedClaimKeys"])||!Array.isArray(raw.orderedClaimKeys)||raw.orderedClaimKeys.length!==keys.length||new Set(raw.orderedClaimKeys).size!==keys.length||raw.orderedClaimKeys.some(x=>typeof x!=="string"||!keys.includes(x)))return error("Only a complete permutation of exact approved claim keys is permitted; invented or omitted content rejected.","INVALID_OPERATION_REQUEST");
 return {orderedClaimKeys:raw.orderedClaimKeys as string[]};
}
export function assertLocalWriterConsent(p:Record<string,any>,a:AiGatewayAttempt,b:any){
 if(a.agentId!=="section-writer")return;
 if(!b||b.confirmedLocalProcessing!==true||p.dataSensitivity!=="Public"||p.isDemoProject||p.submissionState==="Submission Ready"||a.provider!=="local-general-llm"||a.includesRawUploads||a.sensitivity!=="Public"||a.inputArtifactIds.length!==1||a.inputArtifactIds[0]!==writerArtifact(b)||(p.version||1)!==b.expectedVersion||p.trustedTransitionIntegrity?.revision!==b.expectedRevision||!validateTrustedTransitionIntegrity(p as ProjectState).valid||!Array.isArray(b.claimIds)||b.claimIds.some((id:string)=>!(p.claims||[]).some((c:any)=>c.id===id&&c.state==="Verified"&&c.isResearcherApproved===true&&c.governedApproval?.actorUid===a.actorUid)))throw Error("Exact current Public approved claims and explicit local-only processing consent required.");
 const section=draftingSection(p as ProjectState,b.sectionId),contract=localLiteratureWriterContract(section.title);
 if(a.responseSchemaId!==contract.schema||a.promptVersion!==contract.prompt||b.claimIds.some((id:string)=>!(p.claims||[]).some((c:any)=>c.id===id&&sectionName(c.manuscriptSection)===sectionName(section.title))))throw Error("Exact section-specific writer contract and claim scope required.");
}
async function localWriterInput(ctx:Context,tx:WorkflowTransaction,sectionId:string,claimIds:string[],timestamp:string){
 const project=await draftingProject(ctx,tx),assembled=await assembleDraft(ctx,tx,project,sectionId,claimIds,timestamp),head=await readPublicationDraftHead(ctx,tx,sectionId);
 const allowed=claimIds.map((id,i)=>{const claim=project.claims!.find(c=>c.id===id)!,spans=assembled.spans.filter(s=>s.claimId===id);return {key:"c"+(i+1),claimText:claim.claimText,citationLabels:[...new Set(spans.flatMap(s=>s.citationLabels))]};});
 // Claim wording is explicitly approved Public text, not a raw upload or passage.
 if(allowed.some(x=>!x.claimText.trim()||x.claimText.length>1000||!x.citationLabels.length)||Buffer.byteLength(JSON.stringify(allowed),"utf8")>3600)return error("Choose fewer or shorter exact approved claims for the bounded local model.");
 const snapshot={sectionId,sectionTitle:assembled.sectionTitle,claimIds,projectVersion:project.version||1,projectRevision:project.trustedTransitionIntegrity!.revision,sealDigest:project.trustedTransitionIntegrity!.digest,headDigest:digest(head??null),assemblyDigest:digest(assembled),allowedDigest:digest(allowed)};
 return {project,snapshot,allowed};
}
function safeWriterAssembly(a:Awaited<ReturnType<typeof assembleDraft>>){
 const safe=(e:EvidenceBinding)=>({evidenceId:e.evidenceId,sourceId:e.sourceId,documentId:e.documentId,documentHash:e.documentHash,chunkHash:e.chunkHash,sourceLocation:e.sourceLocation,evidenceDigest:e.evidenceDigest,sourceCheckId:e.sourceCheckId,receiptDigest:e.receiptDigest});
 return {sectionId:a.sectionId,sectionTitle:a.sectionTitle,claimIds:a.claimIds,text:a.text,citations:a.citations,spans:a.spans.map(s=>({sentenceId:s.sentenceId,text:s.text,start:s.start,end:s.end,claimId:s.claimId,claimDigest:s.claimDigest,claimProposalId:s.claimProposalId,citationLabels:s.citationLabels,directEvidence:s.directEvidence.map(safe),contextEvidence:s.contextEvidence.map(x=>({relationship:x.relationship,binding:safe(x.binding)}))})),limitations:[...a.limitations,"Local model arranged only whole approved claim keys. Exact text and citations assembled by server. Separate proposal only; canonical draft and scientific approval unchanged."]};
}
type LocalWriterSnapshot=Awaited<ReturnType<typeof localWriterInput>>["snapshot"];
async function currentWriterAssembly(ctx:Context,tx:WorkflowTransaction,snapshot:LocalWriterSnapshot,candidate:ReturnType<typeof validateLocalWriterOrder>){
 const s=await localWriterInput(ctx,tx,snapshot.sectionId,snapshot.claimIds,new Date().toISOString());
 if(digest(s.snapshot)!==digest(snapshot))return error("Current approved claim, source, draft head or project version changed; proposal withheld.");
 const order=validateLocalWriterOrder(candidate,s.allowed.map(x=>x.key)).orderedClaimKeys.map(key=>snapshot.claimIds[Number(key.slice(1))-1]);
 return safeWriterAssembly(await assembleDraft(ctx,tx,s.project,snapshot.sectionId,order,new Date().toISOString()));
}
export async function generateLocalWriter(ctx:Context,body:unknown,makeGateway:()=>Promise<AiGateway>){
 if(!exact(body,["sectionId","claimIds","requestKey","confirmedLocalProcessing","expectedVersion","expectedRevision"])||!boundedId(body.sectionId)||!Array.isArray(body.claimIds)||body.claimIds.length<2||body.claimIds.length>6||body.claimIds.some(c=>typeof c!=="string"||!actualClaimPattern.test(c))||new Set(body.claimIds).size!==body.claimIds.length||typeof body.requestKey!=="string"||! /^[a-zA-Z0-9_-]{8,100}$/.test(body.requestKey)||body.confirmedLocalProcessing!==true||!revisions(body))return error("Select 2–6 distinct exact approved literature claims, current saved version and explicit Public local-only consent.","INVALID_OPERATION_REQUEST");
 const {id,base}=localProposalIdentity(ctx,"writer",String(body.requestKey));
 const {snapshot,allowed}=await requireStore(ctx).transaction(async tx=>{
  const s=await localWriterInput(ctx,tx,String(body.sectionId),body.claimIds as string[],new Date().toISOString());requireVersion(s.project,body);
  if(await tx.get(base)!==null||await tx.get(base+"/decisions/claim")!==null)return error("Request key already claimed; inspect known receipt, no automatic model retry.","OPERATION_IDENTITY_CONFLICT");
  tx.create(base+"/decisions/claim",{id,projectId:ctx.projectId,actorUid:ctx.actor.uid,snapshotDigest:digest(s.snapshot),claimedAt:new Date().toISOString()});return {snapshot:s.snapshot,allowed:s.allowed};
 });
 let candidate:ReturnType<typeof validateLocalWriterOrder>|null=null,binding:AiReceiptBinding|null=null,model:string|null=null,failure="Local writing arrangement failed safely; no generated fallback.";
 try{
  const contract=localLiteratureWriterContract(snapshot.sectionTitle),gateway=await makeGateway(),keys=allowed.map(x=>x.key),contents=JSON.stringify({kind:contract.kind,allowed}),systemInstruction='Return exactly one JSON property orderedClaimKeys, an array of all supplied keys in desired reading order. Example for two different supplied keys: {"orderedClaimKeys":["x2","x1"]}. Do not copy claimText or citationLabels. '+(contract===distinctReviewWriterContract?'Group related observations in a coherent literature-review order. Never resolve conflicts or infer agreement or findings. ':'Broad background before specific observations. ')+'Use every supplied key once, no others.';
  const g=await gateway.execute({projectId:ctx.projectId,actor:ctx.actor,agentId:"section-writer",...(contract===distinctReviewWriterContract?{feature:contract.feature,section:"Literature Review"}:{}),promptVersion:contract.prompt,responseSchemaId:contract.schema,responseSchema:{type:"object",required:["orderedClaimKeys"],properties:{orderedClaimKeys:{type:"array",minItems:keys.length,maxItems:keys.length,items:{type:"string",enum:keys}}},additionalProperties:false},systemInstruction,contents,temperature:0,inputArtifacts:[{id:writerArtifact(body),type:"approvedProjectFacts"}],privacy:{sensitivity:"Public",includesRawUploads:false,permittedProviders:["local-general-llm"],preferredTier:"MAIN"},budget:{estimatedInputTokens:Math.ceil((contents.length+systemInstruction.length)/4),maxOutputTokens:128,loopId:id,loopIteration:1,premiumReview:false},validateResponse:raw=>{try{return {valid:true as const,value:validateLocalWriterOrder(JSON.parse(raw),keys)};}catch{return {valid:false as const,errors:["Invalid exact approved-claim permutation."]};}}});
  binding=gatewayBinding(g)??null;if(!binding||g.provider!=="local-general-llm")return error("Exact durable local model receipt required.");
  candidate=g.outputArtifact.data;model=g.model;
 }catch(e){const code=e instanceof AiGatewayError?e.code:"";if(code==="PROVIDER_NOT_CONFIGURED"||e instanceof Error&&/not configured/i.test(e.message))failure="Local model Not Configured; no proposal generated.";else if(["SCHEMA_VALIDATION_FAILED","INVALID_PROVIDER_RESPONSE"].includes(code))failure="Local model returned invalid exact-key ordering; no candidate accepted.";else if(["LEDGER_WRITE_FAILED","LEDGER_ATTEMPT_UNAVAILABLE"].includes(code))failure="Durable model audit unavailable; no proposal accepted.";}
 return requireStore(ctx).transaction(async tx=>{
  await draftingProject(ctx,tx);const claim=await tx.get(base+"/decisions/claim");if(!obj(claim)||claim.projectId!==ctx.projectId||claim.actorUid!==ctx.actor.uid||claim.snapshotDigest!==digest(snapshot)||await tx.get(base)!==null)return error("Exact unique claim receipt invalid.");
  let assembly:ReturnType<typeof safeWriterAssembly>|null=null;
  if(candidate&&binding){try{assembly=await currentWriterAssembly(ctx,tx,snapshot,candidate);}catch{candidate=null;binding=null;failure="Approved evidence or project changed before settlement; proposal withheld.";}if(candidate&&binding&&digest(await exactGatewayOutput(tx,ctx.projectId,ctx.actor.uid,binding,"section-writer"))!==digest(candidate))return error("Exact model ordering output mismatch.");}
  const record={id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email,snapshot,state:candidate&&binding&&assembly?"Proposed":"Failed",candidate:candidate&&binding&&assembly?candidate:null,assembly:candidate&&binding&&assembly?assembly:null,binding:candidate&&binding&&assembly?binding:null,model:candidate&&binding&&assembly?model:null,failure:candidate&&binding&&assembly?null:failure,scientificApproval:false,sourceMutation:false,createdAt:new Date().toISOString()};
  const proposalDigest=digest(record);tx.create(base,{record,proposalDigest,immutable:true});return {status:record.state==="Proposed"?"proposed":"failed",id,proposalDigest,assembly:record.assembly,model:record.model,failure:record.failure,scientificApproval:false,sourceMutation:false};
 });
}
async function loadLocalWriter(ctx:Context,tx:WorkflowTransaction,id:string){
 if(!localWriterPattern.test(id))return error("Exact writer proposal ID required.","INVALID_OPERATION_REQUEST");
 const raw=await tx.get(localWriterPath(ctx,id));if(!obj(raw)||raw.immutable!==true||!obj(raw.record)||raw.proposalDigest!==digest(raw.record))return error("Immutable exact writer proposal required.");
 const r=raw.record as any;if(r.id!==id||r.projectId!==ctx.projectId||r.actorUid!==ctx.actor.uid||r.actorEmail!==ctx.actor.email||r.scientificApproval!==false||r.sourceMutation!==false)return error("Writer proposal scope invalid.");
 return {r,proposalDigest:String(raw.proposalDigest)};
}
async function verifyLocalWriter(ctx:Context,tx:WorkflowTransaction,r:any){
 if(r.state!=="Proposed"||!r.binding||!r.candidate||!r.assembly)return error("Exact successful writer proposal required.");
 if(digest(await exactGatewayOutput(tx,ctx.projectId,ctx.actor.uid,r.binding,"section-writer"))!==digest(r.candidate)||digest(await currentWriterAssembly(ctx,tx,r.snapshot,r.candidate))!==digest(r.assembly))return error("Exact current writer proposal provenance invalid.");
}
export async function inspectLocalWriter(ctx:Context,b:unknown){
 if(!exact(b,["id"])||typeof b.id!=="string")return error("Exact writer proposal ID required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{const project=await draftingProject(ctx,tx),{r,proposalDigest}=await loadLocalWriter(ctx,tx,String(b.id)),review=await tx.get(localWriterPath(ctx,r.id)+"/decisions/review");const use=await readLocalWriterUse(ctx,tx,r.id);let current=false;try{if(use){const d=readDraft(ctx,await tx.get(draftPath(ctx,use.draftId)),use.draftId);await verifyDraftCurrent(ctx,tx,project,d,new Date().toISOString());}else await verifyLocalWriter(ctx,tx,r);current=true;}catch{/* historical or failed: no content */}return {status:"ok",id:r.id,proposalDigest,state:use?"Consumed":r.state,current,assembly:current&&!use?r.assembly:null,usedDraftId:use?.draftId??null,model:r.model,failure:r.failure,decision:obj(review)?review.decision:null,scientificApproval:false,sourceMutation:false};});
}
export async function decideLocalWriter(ctx:Context,b:unknown){
 if(!exact(b,["id","proposalDigest","decision","confirmedArrangementOnly","rationale"])||typeof b.id!=="string"||typeof b.proposalDigest!=="string"||!SHA256.test(b.proposalDigest)||!["Accepted","Rejected"].includes(String(b.decision))||b.confirmedArrangementOnly!==true||!text(b.rationale))return error("Separate exact arrangement-only human disposition required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{await draftingProject(ctx,tx);const {r,proposalDigest}=await loadLocalWriter(ctx,tx,String(b.id)),base=localWriterPath(ctx,r.id);if(proposalDigest!==b.proposalDigest||await tx.get(base+"/decisions/review")!==null)return error("Exact undecided writer proposal required.");await verifyLocalWriter(ctx,tx,r);
  const review={id:r.id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,proposalDigest,decision:b.decision as "Accepted"|"Rejected",rationale:String(b.rationale).trim(),reviewedAt:new Date().toISOString(),scientificApproval:false,sourceMutation:false};
  const d=await prepareAiDisposition(tx,{...r.binding,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,domain:"literature-arrangement",domainId:r.id,proposalDigest,humanDecisionDigest:digest(review),decision:review.decision,decidedAt:review.reviewedAt,scientificApproval:false},"section-writer",digest(r.candidate));
  tx.create(base+"/decisions/review",review);tx.create(d.path,d.value);return {status:"disposed",id:r.id,decision:review.decision,scientificApproval:false,sourceMutation:false};
 });
}
export async function currentLocalWriterDisposition(ctx:Context,tx:WorkflowTransaction,d:AiDispositionRecord){try{const {r,proposalDigest}=await loadLocalWriter(ctx,tx,d.domainId),review=await tx.get(localWriterPath(ctx,r.id)+"/decisions/review");if(proposalDigest!==d.proposalDigest||!obj(review)||digest(review)!==d.humanDecisionDigest||review.decision!==d.decision||review.actorUid!==ctx.actor.uid||r.binding?.traceId!==d.traceId)return false;const use=await readLocalWriterUse(ctx,tx,r.id);if(use){const p=await draftingProject(ctx,tx),draft=readDraft(ctx,await tx.get(draftPath(ctx,use.draftId)),use.draftId);await verifyDraftCurrent(ctx,tx,p,draft,new Date().toISOString());}else await verifyLocalWriter(ctx,tx,r);return true;}catch{return false;}}

// R35b: immutable single-use link, read before all draft/head writes.
const localWriterUsePath=(ctx:Context,id:string)=>localWriterPath(ctx,id)+"/decisions/use";
async function readLocalWriterUse(ctx:Context,tx:WorkflowTransaction,id:string){
 const raw=await tx.get(localWriterUsePath(ctx,id));if(raw===null)return null;
 if(!obj(raw)||raw.immutable!==true||!obj(raw.use)||raw.useDigest!==digest(raw.use))return error("Immutable writer use receipt missing or invalid.");
 const u=raw.use as any;if(u.projectId!==ctx.projectId||u.actorUid!==ctx.actor.uid||u.proposalId!==id||!draftPattern.test(u.draftId)||!SHA256.test(u.draftDigest)||!SHA256.test(u.proofDigest)||u.scientificApproval!==false)return error("Writer use scope or digest invalid.");
 return u as {projectId:string;actorUid:string;proposalId:string;proposalDigest:string;draftId:string;draftDigest:string;parentDraftId:string|null;proofDigest:string;usedAt:string;scientificApproval:false};
}
async function acceptedLocalWriterProof(ctx:Context,tx:WorkflowTransaction,r:any,proposalDigest:string,draftId:string,parentDraftId:string|null,assembled:Awaited<ReturnType<typeof assembleDraft>>,usedAt:string):Promise<LocalWriterUseProvenance>{
 if(r.state!=="Proposed"||!r.binding||!r.candidate||!r.assembly||r.snapshot.sectionId!==assembled.sectionId||digest(safeWriterAssembly(assembled))!==digest(r.assembly))return error("Selected draft does not match exact accepted writer arrangement and evidence.");
 const data=await exactGatewayOutput(tx,ctx.projectId,ctx.actor.uid,r.binding,"section-writer");
 if(digest(data)!==digest(r.candidate))return error("Exact writer gateway output no longer valid.");
 const keys=r.snapshot.claimIds.map((_:unknown,i:number)=>"c"+(i+1)),ordered=validateLocalWriterOrder(data,keys).orderedClaimKeys.map(k=>r.snapshot.claimIds[Number(k.slice(1))-1]);
 if(digest(ordered)!==digest(assembled.claimIds))return error("Exact model-ordered approved claim selection required.");
 const review=await tx.get(localWriterPath(ctx,r.id)+"/decisions/review");
 if(!obj(review)||review.id!==r.id||review.projectId!==ctx.projectId||review.actorUid!==ctx.actor.uid||review.actorEmail!==ctx.actor.email||review.proposalDigest!==proposalDigest||review.decision!=="Accepted"||review.scientificApproval!==false||review.sourceMutation!==false||typeof review.reviewedAt!=="string")return error("Separate current owner acceptance of exact arrangement required.");
 const rawDisp=await tx.get(dispositionPath(ctx.projectId,r.binding.traceId)),disp=parseAiDisposition(rawDisp);
 if(!disp||disp.projectId!==ctx.projectId||disp.actorUid!==ctx.actor.uid||disp.actorEmail!==ctx.actor.email||disp.domain!=="literature-arrangement"||disp.domainId!==r.id||disp.proposalDigest!==proposalDigest||disp.humanDecisionDigest!==digest(review)||disp.decision!=="Accepted"||disp.traceId!==r.binding.traceId||disp.eventId!==r.binding.eventId||disp.artifactId!==r.binding.artifactId||disp.artifactDigest!==r.binding.artifactDigest)return error("Exact attributable arrangement acceptance receipt required.");
 const event=await tx.get("projects/"+ctx.projectId+"/aiGatewayEvents/"+r.binding.eventId),attempt=await tx.get("projects/"+ctx.projectId+"/aiGatewayAttempts/"+r.binding.traceId);
 if(!obj(event)||!obj(attempt)||!obj(attempt.attempt)||event.provider!=="local-general-llm"||event.model!==r.model||!validLocalLiteratureWriterReceipt(assembled.sectionTitle,event)||typeof event.eventDigest!=="string"||typeof attempt.attempt.requestDigest!=="string"||!obj(event.usage))return error("Exact local model/prompt/usage record required.");
 const {promptTokens,outputTokens,totalTokens}=event.usage as any;
 if(![promptTokens,outputTokens,totalTokens].every(x=>Number.isSafeInteger(x)&&x>=0)||outputTokens<1||promptTokens+outputTokens!==totalTokens)return error("Actual complete local token usage required for AI-linked draft.");
 return {version:"accepted-local-arrangement-use-v1",proposalId:r.id,proposalDigest,acceptanceDigest:digest(review),dispositionDigest:digest(disp),sourceSnapshotDigest:digest(r.snapshot),orderedClaimIds:ordered,sectionId:assembled.sectionId,draftId,parentDraftId,assemblyDigest:digest(assembled),gateway:{traceId:r.binding.traceId,eventId:r.binding.eventId,artifactId:r.binding.artifactId,artifactDigest:r.binding.artifactDigest,requestDigest:String(attempt.attempt.requestDigest),eventDigest:String(event.eventDigest),model:String(event.model),provider:"local-general-llm",promptVersion:String(event.promptVersion),responseSchemaId:String(event.responseSchemaId),usage:{promptTokens,outputTokens,totalTokens}},actorUid:ctx.actor.uid,acceptedAt:String(review.reviewedAt),usedAt,scientificApproval:false};
}
async function authorizeLocalWriterUse(ctx:Context,tx:WorkflowTransaction,id:string,expectedDigest:string,draftId:string,parentDraftId:string|null,assembled:Awaited<ReturnType<typeof assembleDraft>>,usedAt:string){
 const {r,proposalDigest}=await loadLocalWriter(ctx,tx,id);if(proposalDigest!==expectedDigest)return error("Exact writer proposal digest mismatch.");
 if(await readLocalWriterUse(ctx,tx,id))return error("Accepted writer arrangement already used; create a fresh proposal.","OPERATION_IDENTITY_CONFLICT");
 await verifyLocalWriter(ctx,tx,r);
 return acceptedLocalWriterProof(ctx,tx,r,proposalDigest,draftId,parentDraftId,assembled,usedAt);
}
async function verifyConsumedLocalWriter(ctx:Context,tx:WorkflowTransaction,d:DraftDocument,assembled:Awaited<ReturnType<typeof assembleDraft>>){
 const proof=d.localWriterProvenance;if(!proof||proof.version!=="accepted-local-arrangement-use-v1"||proof.draftId!==d.id||proof.parentDraftId!==d.parentDraftId||proof.sectionId!==d.sectionId||proof.usedAt!==d.createdAt)return error("AI-linked draft use proof scope invalid.");
 const {r,proposalDigest}=await loadLocalWriter(ctx,tx,proof.proposalId),use=await readLocalWriterUse(ctx,tx,proof.proposalId);
 if(!use||use.draftId!==d.id||use.draftDigest!==digest(d)||use.proposalDigest!==proposalDigest||proof.proposalDigest!==proposalDigest||use.parentDraftId!==d.parentDraftId||use.usedAt!==d.createdAt||use.proofDigest!==digest(proof))return error("Exact immutable writer use receipt no longer matches draft.");
 // The proposal's original head is intentionally superseded by this draft.
 // Revalidate actual assembled evidence and exact model/acceptance proof instead.
 const current=await acceptedLocalWriterProof(ctx,tx,r,proposalDigest,d.id,d.parentDraftId,assembled,d.createdAt);
 if(digest(proof)!==digest(current))return error("AI-linked draft writer provenance changed.");
}

export async function inspectLocalWriterUseBinding(ctx:Context,tx:WorkflowTransaction,d:AiDispositionRecord){
 try{const use=await readLocalWriterUse(ctx,tx,d.domainId);if(!use||use.proposalDigest!==d.proposalDigest||d.decision!=="Accepted")return null;return {usedDraftId:use.draftId,usedDraftDigest:use.draftDigest,useProofDigest:use.proofDigest};}catch{return null;}
}
