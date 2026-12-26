import { validateWorkflowReasonRequest } from "./apiSchemas";
import {
  isValidWorkflowOperationId,
  deriveWorkflowOperationId,
  resolveSearchWorkflowKind,
  sanitizeWorkflowRunForClient,
  WorkflowOrchestrationError,
  type DurableWorkflowExecutor,
  type SanitizedWorkflowRunView,
  type WorkflowActorContext,
  type WorkflowOrchestrationErrorCode,
} from "./durableWorkflowOrchestrator";
import { resolvePersistedApprovedResearchQuestion } from "./openRouterInputClassifier";

export interface WorkflowRunRouteErrorPayload {
  status: "failed";
  error: string;
  failureCode: string;
  errors?: string[];
  details?: readonly string[];
}

export function workflowOrchestrationHttpStatus(code: WorkflowOrchestrationErrorCode): number {
  if (code === "DURABLE_ORCHESTRATION_NOT_CONFIGURED") return 503;
  if (code === "RUN_NOT_FOUND") return 404;
  if (code === "INVALID_OPERATION_REQUEST") return 400;
  if (code === "UNAUTHORIZED_SCOPE" || code === "PROJECT_INTEGRITY_INVALID" || code === "PREREQUISITES_BLOCKED" || code === "SELF_APPROVAL_PROHIBITED") {
    return 403;
  }
  return 409;
}

function requireExecutor(executor: DurableWorkflowExecutor | undefined): DurableWorkflowExecutor {
  if (!executor) {
    throw new WorkflowOrchestrationError(
      "Durable workflow orchestration store is Not Configured.",
      "DURABLE_ORCHESTRATION_NOT_CONFIGURED",
    );
  }
  return executor;
}

function requireValidOperationId(operationId: unknown): string {
  if (!isValidWorkflowOperationId(operationId)) {
    throw new WorkflowOrchestrationError(
      "operationId must be a valid workflow operation identifier.",
      "INVALID_OPERATION_REQUEST",
    );
  }
  return operationId;
}

export async function handleGetWorkflowRunStatus(params: {
  projectId: string;
  actor: WorkflowActorContext;
  project: Record<string, unknown>;
  operationId: unknown;
  executor?: DurableWorkflowExecutor;
}): Promise<{ status: "ok"; run: SanitizedWorkflowRunView }> {
  const executor = requireExecutor(params.executor);
  const operationId = requireValidOperationId(params.operationId);
  const run = await executor.getRunStatus({
    projectId: params.projectId,
    actor: params.actor,
    project: params.project,
    operationId,
  });
  return { status: "ok", run };
}

export async function handleCancelWorkflowRun(params: {
  projectId: string;
  actor: WorkflowActorContext;
  project: Record<string, unknown>;
  operationId: unknown;
  body: unknown;
  executor?: DurableWorkflowExecutor;
}): Promise<{ status: "cancelled"; run: SanitizedWorkflowRunView }> {
  const executor = requireExecutor(params.executor);
  const operationId = requireValidOperationId(params.operationId);
  const parsed = validateWorkflowReasonRequest(params.body, "Cancellation");
  if (!parsed.valid) {
    throw new WorkflowOrchestrationError(parsed.errors.join("; "), "INVALID_OPERATION_REQUEST", parsed.errors);
  }
  const cancelled = await executor.cancel({
    projectId: params.projectId,
    actor: params.actor,
    project: params.project,
    operationId,
    reason: parsed.value.reason,
  });
  return { status: "cancelled", run: sanitizeWorkflowRunForClient(cancelled) };
}

export async function handleResumeWorkflowRun(params: {
  projectId: string;
  actor: WorkflowActorContext;
  project: Record<string, unknown>;
  operationId: unknown;
  body: unknown;
  executor?: DurableWorkflowExecutor;
}): Promise<{ status: "resumed"; run: SanitizedWorkflowRunView }> {
  const executor = requireExecutor(params.executor);
  const operationId = requireValidOperationId(params.operationId);
  const parsed = validateWorkflowReasonRequest(params.body, "Resume");
  if (!parsed.valid) {
    throw new WorkflowOrchestrationError(parsed.errors.join("; "), "INVALID_OPERATION_REQUEST", parsed.errors);
  }

  // Re-verify persisted server-side prerequisites before queueing retry. No provider call is executed here.
  const run = await executor.queueResume({
    projectId: params.projectId,
    actor: params.actor,
    project: params.project,
    operationId,
    reason: parsed.value.reason,
    verifyPrerequisites: (existingRun) => {
      if (existingRun.agentId === "search-planning") {
        if (!existingRun.prerequisiteArtifactId) {
          throw new WorkflowOrchestrationError(
            "Persisted approved research question reference is missing for search-planning resume.",
            "PREREQUISITES_BLOCKED",
          );
        }
        const resolved = resolvePersistedApprovedResearchQuestion(params.project, existingRun.prerequisiteArtifactId);
        if (resolved.ok === false) {
          throw new WorkflowOrchestrationError(resolved.reason, "PREREQUISITES_BLOCKED");
        }
        return {
          workflowKind: resolveSearchWorkflowKind(resolved.studyType),
          stage: "Literature",
          artifacts: [
            { key: "approvedResearchQuestion", state: "Researcher Approved", source: "Researcher Input" },
            { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
            { key: "searchConstraints", state: "Available", source: "Researcher Input" },
          ],
        };
      }
      throw new WorkflowOrchestrationError(
        `Server-read persisted prerequisite resolver is Not Configured for agent '${existingRun.agentId}'.`,
        "PREREQUISITES_BLOCKED",
      );
    },
  });
  return { status: "resumed", run };
}

/** Discover only the caller's exact failed search run from its submitted key.
 * No execution, provider call, lease token or request content is returned. */
export async function recoverFailedSearchProposal(params:{projectId:string;actor:WorkflowActorContext;project:Record<string,unknown>;idempotencyKey:unknown;executor?:DurableWorkflowExecutor}){
 if(params.actor.role!=="Owner"||typeof params.idempotencyKey!=="string"||!params.executor)return null;
 try{const operationId=deriveWorkflowOperationId({projectId:params.projectId,actorUid:params.actor.uid,agentId:"search-planning",idempotencyKey:params.idempotencyKey});
 const run=await params.executor.getRunStatus({projectId:params.projectId,actor:params.actor,project:params.project,operationId});
 if(run.actorUid!==params.actor.uid||run.agentId!=="search-planning"||run.state!=="Failed"||run.attempt>=run.maxAttempts)return null;
 return {operationId,projectId:params.projectId,actorUid:params.actor.uid,state:"Failed" as const,attempt:run.attempt,maxAttempts:run.maxAttempts};}catch{return null;}
}
