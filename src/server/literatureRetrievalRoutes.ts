import { approveSearchStrategyProposal, type SearchStrategyProposal } from "../lib/searchStrategyAgent";
import { runLiteratureRetrievalAgent, type LiteratureRetrievalAgentOptions } from "../lib/literatureRetrievalAgent";
import type { ApprovedSearchPlan, LiteratureRetrievalAgentResult, ProjectState } from "../types";
import { digestWorkflowPayload as digest, DurableWorkflowExecutor, isValidWorkflowOperationId, resolveSearchWorkflowKind, WorkflowOrchestrationError, type AtomicWorkflowStore, type DurableWorkflowRun, type WorkflowActorContext, type WorkflowTransaction } from "./durableWorkflowOrchestrator";
import { resolvePersistedApprovedResearchQuestion } from "./openRouterInputClassifier";
import { validateTrustedTransitionIntegrity } from "./trustedTransitions";

type Context = { projectId: string; actor: WorkflowActorContext & { email: string | null }; store?: AtomicWorkflowStore };
type Approval = { projectId: string; proposalOperationId: string; proposalDigest: string; questionDigest: string; plan: ApprovedSearchPlan; planDigest: string; revokedAt: string | null; revokedByUid: string | null; revokeReason: string | null; externalSearchConfirmed: true };
const error = (message: string, code: "INVALID_OPERATION_REQUEST" | "PREREQUISITES_BLOCKED" | "UNAUTHORIZED_SCOPE" | "DURABLE_ORCHESTRATION_NOT_CONFIGURED" | "OPERATION_IDENTITY_CONFLICT" = "PREREQUISITES_BLOCKED"): never => { throw new WorkflowOrchestrationError(message, code); };
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> => obj(v) && Object.keys(v).sort().join("|") === [...keys].sort().join("|");
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length >= 5 && v.length <= 2000;
function root(projectId: string) { return `workflowOrchestrationProjects/${digest(projectId)}`; }
function approvalPath(projectId: string, op: string) { return `${root(projectId)}/literatureApprovals/${digest(op)}`; }
function requireStore(ctx: Context): AtomicWorkflowStore { return ctx.store ?? error("Durable workflow store required.", "DURABLE_ORCHESTRATION_NOT_CONFIGURED"); }
function operation(v: unknown): string { return isValidWorkflowOperationId(v) ? v as string : error("Valid proposal operation ID required.", "INVALID_OPERATION_REQUEST"); }
async function currentProject(ctx: Context, tx: WorkflowTransaction) {
  const data = await tx.get(`projects/${ctx.projectId}`);
  if (!obj(data)) return error("Project is unavailable.", "UNAUTHORIZED_SCOPE");
  const project: Record<string, unknown> = { id: ctx.projectId, ...data };
  if (project.id !== ctx.projectId || ctx.actor.role !== "Owner" || project.ownerUid !== ctx.actor.uid || !ctx.actor.email) return error("Only the current authenticated project owner can approve or execute public literature search.", "UNAUTHORIZED_SCOPE");
  if (project.dataSensitivity !== "Public") return error("External retrieval is limited to explicitly Public projects.");
  if (project.trustedTransitionIntegrity !== undefined && !validateTrustedTransitionIntegrity(project as unknown as ProjectState).valid) return error("Project integrity check failed.");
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
  return { proposal, questionDigest: digest(question.question), proposalDigest: run.completionDigest };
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
export async function approvePersistedLiteraturePlan(ctx: Context, body: unknown, now = () => new Date().toISOString()) {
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
    if (await tx.get(path) !== null) return error("A decision already exists for this proposal; use a new reviewed proposal.", "OPERATION_IDENTITY_CONFLICT");
    const approval: Approval = { projectId: ctx.projectId, proposalOperationId: op, proposalDigest: v.proposalDigest!, questionDigest: v.questionDigest, plan, planDigest: digest(plan), revokedAt: null, revokedByUid: null, revokeReason: null, externalSearchConfirmed: true };
    tx.create(path, approval as unknown as Record<string, unknown>);
    return { status: "approved", proposalOperationId: op, plan };
  });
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
