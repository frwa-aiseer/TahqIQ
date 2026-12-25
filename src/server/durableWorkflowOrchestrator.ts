import { createHash, randomUUID } from "node:crypto";
import {buildGovernedAuditEvent,type AuditScope,type AuditMutation} from "./governedOperationAudit";
import type { Firestore } from "firebase-admin/firestore";
import type { ProjectRole, ProjectState } from "../types";
import type { AgentId } from "./agentRegistry";
import { validateTrustedTransitionIntegrity } from "./trustedTransitions";
import {
  workflowOrchestrator,
  type WorkflowArtifact,
  type WorkflowDispatchPlan,
  type WorkflowKind,
  type WorkflowOrchestrator,
  type WorkflowStage,
} from "./workflowOrchestrator";

export interface WorkflowTransaction {
  get(path: string): Promise<unknown | null>;
  list?(path:string,limit:number):Promise<Array<{id:string;data:unknown}>>;
  create(path: string, value: Record<string, unknown>): void;
  set(path: string, value: Record<string, unknown>): void;
}

export interface AtomicWorkflowStore {
  transaction<T>(work: (tx: WorkflowTransaction) => Promise<T>): Promise<T>;
}

/** Server-only Admin SDK transaction adapter. Client reads/writes are denied in firestore.rules. */
export class FirestoreAtomicWorkflowStore implements AtomicWorkflowStore {
  constructor(private readonly firestore: Firestore,private readonly audit?:AuditScope) {}
  transaction<T>(work: (tx: WorkflowTransaction) => Promise<T>): Promise<T> {
    const scope=this.audit,eventId=randomUUID(),timestamp=new Date().toISOString();
    return this.firestore.runTransaction(async (transaction) => {
      const pending:Array<{path:string,value:Record<string,unknown>,operation:"create"|"set"}>=[];
      // Each retry gets its own transaction snapshot cache; repeated reads of the same project
      // during multi-result exact validation otherwise repeatedly contend on the emulator lock.
      const reads=new Map<string,unknown|null>();
      let immediateWriteStarted=false;
      const snapshots=new Map<string,{exists:boolean;data:()=>unknown}>();
      const get=async(path:string)=>{
        if(immediateWriteStarted)throw new WorkflowOrchestrationError("Transaction reads must precede immediate writes.","PREREQUISITES_BLOCKED");
        if(!scope){let snapshot=snapshots.get(path);if(!snapshot){snapshot=await transaction.get(this.firestore.doc(path));snapshots.set(path,snapshot);}return snapshot.exists?snapshot.data():null;}
        if(reads.has(path))return reads.get(path)??null;
        const snapshot=await transaction.get(this.firestore.doc(path)),value=snapshot.exists?snapshot.data():null;reads.set(path,value);return value;
      };
      const result=await work({
        get,
        list: async(path,limit)=>{if(immediateWriteStarted)throw new WorkflowOrchestrationError("Transaction reads must precede immediate writes.","PREREQUISITES_BLOCKED");const snapshot=await transaction.get(this.firestore.collection(path).limit(limit));return snapshot.docs.map(d=>({id:d.id,data:d.data()}));},
        create: (path,value)=>{if(scope)pending.push({path,value,operation:"create"});else {immediateWriteStarted=true;transaction.create(this.firestore.doc(path),value);}},
        set: (path,value)=>{if(scope)pending.push({path,value,operation:"set"});else {immediateWriteStarted=true;transaction.set(this.firestore.doc(path),value);}},
      });
      if(!scope)return result;
      const exportStatus=String((result as any)?.status);
      const exportRead=scope.exportRead&&(["draft-export","review-package-export"].includes(exportStatus)||(["publication/editorial-export","publication/editorial-structure-export"].includes(scope.route)&&exportStatus==="review-copy"));
      if(!pending.length&&!exportRead)return result;
      if(pending.length>100||new Set(pending.map(p=>p.path)).size!==pending.length)throw new WorkflowOrchestrationError("Bounded distinct audited mutations required.","PREREQUISITES_BLOCKED");
      const projectPath="projects/"+scope.projectId,workflowPath="workflowOrchestrationProjects/"+digestWorkflowPayload(scope.projectId)+"/";
      const project=await get(projectPath) as any;
      if(!project||project.id!==scope.projectId||(project.ownerUid===scope.actorUid?"Owner":project.members?.[scope.actorUid])!==scope.actorRole)throw new WorkflowOrchestrationError("Current audited actor role changed.","UNAUTHORIZED_SCOPE");
      const mutations:AuditMutation[]=[];
      // Reads are deliberately completed before any Firestore writes. An audit
      // append failure aborts the entire original operation; no post-hoc logging.
      for(const p of pending){
        if(p.path!==projectPath&&!p.path.startsWith(projectPath+"/")&&!p.path.startsWith(workflowPath))throw new WorkflowOrchestrationError("Cross-project audited write denied.","UNAUTHORIZED_SCOPE");
        const before=p.operation==="create"?null:await get(p.path);
        mutations.push({path:p.path,before,after:p.value,operation:p.operation});
      }
      const validatedReads=exportRead&&scope.entityId?[...reads].filter(([path,value])=>value!==null&&path.endsWith("/"+scope.entityId)).map(([path,value])=>({path,value})):[];
      const event=buildGovernedAuditEvent(scope,mutations,exportRead?result:null,digestWorkflowPayload,eventId,timestamp,validatedReads);
      for(const p of pending){const ref=this.firestore.doc(p.path);if(p.operation==="create")transaction.create(ref,p.value);else transaction.set(ref,p.value);}
      transaction.create(this.firestore.doc(projectPath+"/trustedOperationAudits/"+eventId),event);
      return result;
    });
  }
}

export type DurableWorkflowRunState = "Pending" | "Claimed" | "Completed" | "Failed" | "Cancelled";

export type WorkflowAuditEventType =
  | "CLAIMED"
  | "LEASE_RECLAIMED"
  | "LEASE_EXPIRED"
  | "COMPLETED"
  | "FAILED"
  | "RESUMED"
  | "CANCELLED";

export interface WorkflowAuditEntry {
  type: WorkflowAuditEventType;
  at: string;
  actorUid: string;
  actorRole: ProjectRole;
  attempt: number;
  workerId?: string;
  reason: string;
  failureCode?: string;
}

export interface DurableWorkflowRun {
  operationId: string;
  projectId: string;
  actorUid: string;
  actorRole: ProjectRole;
  agentId: AgentId;
  workflowKind: WorkflowKind;
  stage: WorkflowStage;
  requestDigest: string;
  state: DurableWorkflowRunState;
  attempt: number;
  maxAttempts: number;
  workerId: string | null;
  leaseToken: string | null;
  leaseExpiresAt: number | null;
  inputArtifactKeys: string[];
  prerequisiteArtifactId?: string | null;
  outputStorage: string;
  outputStatus: "AI Suggested" | "Needs Researcher Review";
  /** Human-in-the-loop governance: orchestration runs never self-approve or chain another agent. */
  approvalRequired: true;
  approvalState: "Pending Researcher Review";
  approvedByUid: null;
  automaticNextAgent: null;
  outputArtifactId: string | null;
  outputPayload: unknown | null;
  completionDigest: string | null;
  failureCode: string | null;
  failureReason: string | null;
  cancellationReason: string | null;
  cancelledByUid: string | null;
  createdAt: string;
  updatedAt: string;
  auditTrail: WorkflowAuditEntry[];
}

export interface SanitizedWorkflowAuditEntry {
  type: WorkflowAuditEventType;
  at: string;
  actorUid: string;
  actorRole: ProjectRole;
  attempt: number;
  reason: string;
  failureCode?: string;
}

/** Client-safe operational projection: omits leaseToken, workerId, requestDigest, and raw outputPayload. */
export interface SanitizedWorkflowRunView {
  operationId: string;
  projectId: string;
  actorUid: string;
  actorRole: ProjectRole;
  agentId: AgentId;
  workflowKind: WorkflowKind;
  stage: WorkflowStage;
  state: DurableWorkflowRunState;
  attempt: number;
  maxAttempts: number;
  leaseActive: boolean;
  leaseExpiresAt: number | null;
  inputArtifactKeys: string[];
  outputStorage: string;
  outputStatus: "AI Suggested" | "Needs Researcher Review";
  approvalRequired: true;
  approvalState: "Pending Researcher Review";
  approvedByUid: null;
  automaticNextAgent: null;
  outputArtifactId: string | null;
  failureCode: string | null;
  failureReason: string | null;
  cancellationReason: string | null;
  cancelledByUid: string | null;
  createdAt: string;
  updatedAt: string;
  auditTrail: SanitizedWorkflowAuditEntry[];
}

export interface WorkflowActorContext {
  uid: string;
  role: ProjectRole;
}

export interface WorkflowClaimRequest {
  projectId: string;
  actor: WorkflowActorContext;
  project: Record<string, unknown>;
  workflowKind: WorkflowKind;
  stage: WorkflowStage;
  agentId: AgentId;
  artifacts: readonly WorkflowArtifact[];
  idempotencyKey: string;
  payloadDigest: string;
  prerequisiteArtifactId?: string;
  workerId: string;
  maxAttempts?: number;
  leaseTtlMs?: number;
  /** Server-only prerequisite check in the same transaction as claiming/replaying. */
  verifyPersistedPrerequisites?: (tx: WorkflowTransaction) => Promise<void>;
}

export interface WorkflowResumeRequest {
  projectId: string;
  actor: WorkflowActorContext;
  project: Record<string, unknown>;
  workflowKind: WorkflowKind;
  stage: WorkflowStage;
  agentId: AgentId;
  artifacts: readonly WorkflowArtifact[];
  payloadDigest?: string;
  operationId: string;
  workerId: string;
  reason: string;
  leaseTtlMs?: number;
}

export interface WorkflowQueueResumeRequest {
  projectId: string;
  actor: WorkflowActorContext;
  project: Record<string, unknown>;
  operationId: string;
  reason: string;
  /** Server-side prerequisite verifier invoked inside the authoritative resume path. */
  verifyPrerequisites: (run: DurableWorkflowRun) => {
    workflowKind: WorkflowKind;
    stage: WorkflowStage;
    artifacts: readonly WorkflowArtifact[];
    payloadDigest?: string;
  };
}

export interface WorkflowStatusRequest {
  projectId: string;
  actor: WorkflowActorContext;
  project: Record<string, unknown>;
  operationId: string;
}

export interface WorkflowCancelRequest {
  projectId: string;
  actor: WorkflowActorContext;
  project: Record<string, unknown>;
  operationId: string;
  reason: string;
}

export interface WorkflowCompleteRequest {
  projectId: string;
  actorUid: string;
  operationId: string;
  leaseToken: string;
  workerId: string;
  outputArtifactId: string;
  outputPayload?: unknown;
}

export interface WorkflowFailRequest {
  projectId: string;
  actorUid: string;
  operationId: string;
  leaseToken: string;
  workerId: string;
  failureCode: string;
  failureReason: string;
}

export type WorkflowOrchestrationErrorCode =
  | "UNAUTHORIZED_SCOPE"
  | "PROJECT_INTEGRITY_INVALID"
  | "PREREQUISITES_BLOCKED"
  | "INVALID_OPERATION_REQUEST"
  | "OPERATION_IDENTITY_CONFLICT"
  | "LEASE_ACTIVE"
  | "LEASE_EXPIRED"
  | "LEASE_MISMATCH"
  | "RUN_NOT_FOUND"
  | "RUN_CANCELLED"
  | "RUN_FAILED_REQUIRES_RESUME"
  | "RUN_ALREADY_COMPLETED"
  | "RUN_ALREADY_PENDING"
  | "MAX_RETRIES_EXCEEDED"
  | "COMPLETION_CONFLICT"
  | "SELF_APPROVAL_PROHIBITED"
  | "DURABLE_ORCHESTRATION_NOT_CONFIGURED";

export class WorkflowOrchestrationError extends Error {
  constructor(
    message: string,
    readonly code: WorkflowOrchestrationErrorCode,
    readonly details?: readonly string[],
  ) {
    super(message);
  }
}

export type WorkflowClaimOutcome =
  | { outcome: "claimed"; run: DurableWorkflowRun; plan: WorkflowDispatchPlan; leaseToken: string }
  | { outcome: "replayed"; run: DurableWorkflowRun; plan: WorkflowDispatchPlan };

const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const OPERATION_ID_PATTERN = /^wf-op:[a-f0-9]{48}$/;
const DEFAULT_LEASE_TTL_MS = 60_000;

export function isValidWorkflowOperationId(value: unknown): value is string {
  return typeof value === "string" && OPERATION_ID_PATTERN.test(value);
}

/** Strip internal lease tokens, worker IDs, digests, and raw output payloads before returning to clients. */
export function sanitizeWorkflowRunForClient(run: DurableWorkflowRun, nowMs = Date.now()): SanitizedWorkflowRunView {
  return {
    operationId: run.operationId,
    projectId: run.projectId,
    actorUid: run.actorUid,
    actorRole: run.actorRole,
    agentId: run.agentId,
    workflowKind: run.workflowKind,
    stage: run.stage,
    state: run.state,
    attempt: run.attempt,
    maxAttempts: run.maxAttempts,
    leaseActive: run.state === "Claimed" && run.leaseExpiresAt !== null && nowMs < run.leaseExpiresAt,
    leaseExpiresAt: run.state === "Claimed" ? run.leaseExpiresAt : null,
    inputArtifactKeys: [...run.inputArtifactKeys],
    outputStorage: run.outputStorage,
    outputStatus: run.outputStatus,
    approvalRequired: true,
    approvalState: "Pending Researcher Review",
    approvedByUid: null,
    automaticNextAgent: null,
    outputArtifactId: run.outputArtifactId,
    failureCode: run.failureCode,
    failureReason: run.failureReason,
    cancellationReason: run.cancellationReason,
    cancelledByUid: run.cancelledByUid,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    auditTrail: run.auditTrail.map(({ type, at, actorUid, actorRole, attempt, reason, failureCode }) => ({
      type,
      at,
      actorUid,
      actorRole,
      attempt,
      reason,
      ...(failureCode ? { failureCode } : {}),
    })),
  };
}
const MIN_LEASE_TTL_MS = 1_000;
const MAX_LEASE_TTL_MS = 3_600_000;
const DEFAULT_MAX_ATTEMPTS = 3;
const MAX_ALLOWED_ATTEMPTS = 10;

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

function isBounded(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.trim().length >= min && value.length <= max;
}

function runPath(projectId: string, operationId: string): string {
  return `workflowOrchestrationProjects/${sha256(projectId)}/runs/${sha256(operationId)}`;
}

/** Deterministic server-minted workflow operation identity bound to project, actor, agent, and idempotencyKey. */
export function deriveWorkflowOperationId(input: {
  projectId: string;
  actorUid: string;
  agentId: AgentId;
  idempotencyKey: string;
}): string {
  if (!isBounded(input.projectId, 1, 200) || !isBounded(input.actorUid, 1, 200) || !IDEMPOTENCY_PATTERN.test(input.idempotencyKey)) {
    throw new WorkflowOrchestrationError("Valid projectId, actorUid, and idempotencyKey are required.", "INVALID_OPERATION_REQUEST");
  }
  return `wf-op:${sha256({
    v: "tehqiq-workflow-op-v1",
    projectId: input.projectId,
    actorUid: input.actorUid,
    agentId: input.agentId,
    idempotencyKey: input.idempotencyKey,
  }).slice(0, 48)}`;
}

export function digestWorkflowPayload(value: unknown): string {
  return sha256(value);
}

/** Map persisted projectType to one of WorkflowOrchestrator's RESEARCH_KINDS for search-planning. */
export function resolveSearchWorkflowKind(projectType: string): WorkflowKind {
  const normalized = projectType.trim().toLowerCase();
  if (normalized.includes("systematic review") || normalized.includes("scoping review") || normalized.includes("meta-analysis")) {
    return "Systematic Review";
  }
  if (normalized.includes("qualitative")) {
    return "Qualitative";
  }
  return "Empirical";
}

function resolvePersistedActorRole(project: Record<string, unknown>, actorUid: string): ProjectRole | null {
  if (!isBounded(actorUid, 1, 200)) return null;
  if (project.ownerUid === actorUid) return "Owner";
  const members = project.members;
  if (!members || typeof members !== "object" || Array.isArray(members)) return null;
  const role = (members as Record<string, unknown>)[actorUid];
  return typeof role === "string" && role.trim().length > 0 ? (role as ProjectRole) : null;
}

function verifyProjectAndActor(projectId: string, actor: WorkflowActorContext, project: Record<string, unknown>): ProjectRole {
  if (!isBounded(projectId, 1, 200) || project.id !== projectId) {
    throw new WorkflowOrchestrationError("Persisted project scope does not match request projectId.", "UNAUTHORIZED_SCOPE");
  }
  const persistedRole = resolvePersistedActorRole(project, actor.uid);
  if (!persistedRole || persistedRole !== actor.role) {
    throw new WorkflowOrchestrationError("Authenticated actor membership or role does not match persisted project state.", "UNAUTHORIZED_SCOPE");
  }
  if (project.trustedTransitionIntegrity !== undefined) {
    const integrity = validateTrustedTransitionIntegrity(project as unknown as ProjectState);
    if (!integrity.valid) {
      throw new WorkflowOrchestrationError(integrity.reason || "Persisted project trusted transition integrity check failed.", "PROJECT_INTEGRITY_INVALID");
    }
  }
  return persistedRole;
}

function assertValidStoredRun(raw: unknown): DurableWorkflowRun {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new WorkflowOrchestrationError("Stored workflow run record is malformed.", "OPERATION_IDENTITY_CONFLICT");
  }
  const r = raw as Record<string, unknown>;
  if (
    !isBounded(r.operationId, 1, 200) ||
    !isBounded(r.projectId, 1, 200) ||
    !isBounded(r.actorUid, 1, 200) ||
    !isBounded(r.requestDigest, 64, 64) ||
    !["Pending", "Claimed", "Completed", "Failed", "Cancelled"].includes(String(r.state)) ||
    !Number.isSafeInteger(r.attempt) ||
    !Number.isSafeInteger(r.maxAttempts) ||
    r.approvalRequired !== true ||
    r.approvalState !== "Pending Researcher Review" ||
    r.approvedByUid !== null ||
    r.automaticNextAgent !== null
  ) {
    throw new WorkflowOrchestrationError("Stored workflow run record violates governance invariants.", "SELF_APPROVAL_PROHIBITED");
  }
  return raw as DurableWorkflowRun;
}

function containsForbiddenSelfApproval(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  const record = payload as Record<string, unknown>;
  if (record.approved === true || record.isApproved === true || record.status === "Approved" || record.reviewState === "Researcher Approved") {
    return true;
  }
  return false;
}

/**
 * Durable server orchestration state and atomic transition executor.
 * Enforces persisted project/actor scoping, explicit WorkflowOrchestrator prerequisites,
 * atomic claim/lease with expiry, idempotent replay, explicit audited retry/resume and cancellation,
 * and strict no-self-approval governance.
 */
export class DurableWorkflowExecutor {
  constructor(
    private readonly store: AtomicWorkflowStore,
    private readonly planner: WorkflowOrchestrator = workflowOrchestrator,
    private readonly nowMs: () => number = () => Date.now(),
    private readonly createLeaseToken: () => string = () => randomUUID(),
  ) {}

  private planOrThrow(input: {
    projectId: string;
    workflowKind: WorkflowKind;
    stage: WorkflowStage;
    agentId: AgentId;
    role: ProjectRole;
    artifacts: readonly WorkflowArtifact[];
  }): WorkflowDispatchPlan {
    const planned = this.planner.plan(input);
    if (planned.permitted === false) {
      throw new WorkflowOrchestrationError(
        `Workflow prerequisites not met for '${input.agentId}': ${planned.missingPrerequisites.join("; ")}`,
        "PREREQUISITES_BLOCKED",
        planned.missingPrerequisites,
      );
    }
    return planned;
  }

  async claim(request: WorkflowClaimRequest): Promise<WorkflowClaimOutcome> {
    const persistedRole = verifyProjectAndActor(request.projectId, request.actor, request.project);
    if (!isBounded(request.workerId, 1, 200) || !/^[a-f0-9]{64}$/.test(request.payloadDigest)) {
      throw new WorkflowOrchestrationError("Valid workerId and 64-hex payloadDigest are required.", "INVALID_OPERATION_REQUEST");
    }
    const maxAttempts = request.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    const leaseTtlMs = request.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
    if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > MAX_ALLOWED_ATTEMPTS) {
      throw new WorkflowOrchestrationError("maxAttempts must be between 1 and 10.", "INVALID_OPERATION_REQUEST");
    }
    if (!Number.isSafeInteger(leaseTtlMs) || leaseTtlMs < MIN_LEASE_TTL_MS || leaseTtlMs > MAX_LEASE_TTL_MS) {
      throw new WorkflowOrchestrationError("leaseTtlMs must be between 1,000 and 3,600,000 ms.", "INVALID_OPERATION_REQUEST");
    }

    const plan = this.planOrThrow({
      projectId: request.projectId,
      workflowKind: request.workflowKind,
      stage: request.stage,
      agentId: request.agentId,
      role: persistedRole,
      artifacts: request.artifacts,
    });

    const operationId = deriveWorkflowOperationId({
      projectId: request.projectId,
      actorUid: request.actor.uid,
      agentId: request.agentId,
      idempotencyKey: request.idempotencyKey,
    });
    const requestDigest = sha256({
      projectId: request.projectId,
      actorUid: request.actor.uid,
      workflowKind: request.workflowKind,
      stage: request.stage,
      agentId: request.agentId,
      artifacts: [...request.artifacts].sort((a, b) => a.key.localeCompare(b.key)),
      payloadDigest: request.payloadDigest,
    });

    const path = runPath(request.projectId, operationId);
    const now = this.nowMs();
    const nowIso = new Date(now).toISOString();
    const leaseToken = this.createLeaseToken();

    const txResult = await this.store.transaction(async (tx) => {
      await request.verifyPersistedPrerequisites?.(tx);
      const existingRaw = await tx.get(path);
      if (existingRaw === null) {
        const created: DurableWorkflowRun = {
          operationId,
          projectId: request.projectId,
          actorUid: request.actor.uid,
          actorRole: persistedRole,
          agentId: request.agentId,
          workflowKind: request.workflowKind,
          stage: request.stage,
          requestDigest,
          state: "Claimed",
          attempt: 1,
          maxAttempts,
          workerId: request.workerId,
          leaseToken,
          leaseExpiresAt: now + leaseTtlMs,
          inputArtifactKeys: [...plan.inputArtifactKeys],
          prerequisiteArtifactId: request.prerequisiteArtifactId ?? null,
          outputStorage: plan.outputStorage,
          outputStatus: plan.outputStatus,
          approvalRequired: true,
          approvalState: "Pending Researcher Review",
          approvedByUid: null,
          automaticNextAgent: null,
          outputArtifactId: null,
          outputPayload: null,
          completionDigest: null,
          failureCode: null,
          failureReason: null,
          cancellationReason: null,
          cancelledByUid: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          auditTrail: [
            {
              type: "CLAIMED",
              at: nowIso,
              actorUid: request.actor.uid,
              actorRole: persistedRole,
              attempt: 1,
              workerId: request.workerId,
              reason: "Initial atomic claim after prerequisite verification.",
            },
          ],
        };
        tx.create(path, created as unknown as Record<string, unknown>);
        return { outcome: "claimed" as const, run: created, plan, leaseToken };
      }

      const existing = assertValidStoredRun(existingRaw);
      if (
        existing.projectId !== request.projectId ||
        existing.actorUid !== request.actor.uid ||
        existing.agentId !== request.agentId ||
        existing.requestDigest !== requestDigest
      ) {
        throw new WorkflowOrchestrationError("Workflow operation identity conflict with existing persisted run.", "OPERATION_IDENTITY_CONFLICT");
      }

      if (existing.state === "Completed") {
        return { outcome: "replayed" as const, run: existing, plan };
      }
      if (existing.state === "Cancelled") {
        throw new WorkflowOrchestrationError("Workflow run was cancelled and cannot be re-claimed.", "RUN_CANCELLED");
      }
      if (existing.state === "Failed") {
        throw new WorkflowOrchestrationError("Workflow run previously failed; use explicit audited resume to retry.", "RUN_FAILED_REQUIRES_RESUME");
      }
      if (existing.state === "Pending") {
        if (existing.attempt >= existing.maxAttempts) {
          throw new WorkflowOrchestrationError("Maximum workflow retry attempts reached.", "MAX_RETRIES_EXCEEDED");
        }
        const nextAttempt = existing.attempt + 1;
        const reclaimedFromPending: DurableWorkflowRun = {
          ...existing,
          state: "Claimed",
          attempt: nextAttempt,
          workerId: request.workerId,
          leaseToken,
          leaseExpiresAt: now + leaseTtlMs,
          failureCode: null,
          failureReason: null,
          updatedAt: nowIso,
          auditTrail: [
            ...existing.auditTrail,
            {
              type: "CLAIMED",
              at: nowIso,
              actorUid: request.actor.uid,
              actorRole: persistedRole,
              attempt: nextAttempt,
              workerId: request.workerId,
              reason: "Atomically claimed explicitly resumed run.",
            },
          ],
        };
        tx.set(path, reclaimedFromPending as unknown as Record<string, unknown>);
        return { outcome: "claimed" as const, run: reclaimedFromPending, plan, leaseToken };
      }
      if (existing.state === "Claimed") {
        if (existing.leaseExpiresAt !== null && now < existing.leaseExpiresAt) {
          throw new WorkflowOrchestrationError("Workflow run already has an active lease.", "LEASE_ACTIVE");
        }
        if (existing.attempt >= existing.maxAttempts) {
          const exhausted: DurableWorkflowRun = {
            ...existing,
            state: "Failed",
            workerId: null,
            leaseToken: null,
            leaseExpiresAt: null,
            failureCode: "LEASE_EXPIRED_MAX_ATTEMPTS",
            failureReason: "Lease expired and maximum attempts reached.",
            updatedAt: nowIso,
            auditTrail: [
              ...existing.auditTrail,
              {
                type: "LEASE_EXPIRED",
                at: nowIso,
                actorUid: request.actor.uid,
                actorRole: persistedRole,
                attempt: existing.attempt,
                workerId: request.workerId,
                reason: "Lease expired and maximum attempts reached.",
                failureCode: "LEASE_EXPIRED_MAX_ATTEMPTS",
              },
            ],
          };
          tx.set(path, exhausted as unknown as Record<string, unknown>);
          // Return so the transaction commits the terminal Failed state before throwing.
          return { outcome: "exhausted" as const };
        }
        const nextAttempt = existing.attempt + 1;
        const reclaimed: DurableWorkflowRun = {
          ...existing,
          state: "Claimed",
          attempt: nextAttempt,
          workerId: request.workerId,
          leaseToken,
          leaseExpiresAt: now + leaseTtlMs,
          updatedAt: nowIso,
          auditTrail: [
            ...existing.auditTrail,
            {
              type: "LEASE_RECLAIMED",
              at: nowIso,
              actorUid: request.actor.uid,
              actorRole: persistedRole,
              attempt: nextAttempt,
              workerId: request.workerId,
              reason: "Previous lease expired; atomically reclaimed for retry.",
            },
          ],
        };
        tx.set(path, reclaimed as unknown as Record<string, unknown>);
        return { outcome: "claimed" as const, run: reclaimed, plan, leaseToken };
      }

      throw new WorkflowOrchestrationError("Unsupported workflow run state for claim.", "INVALID_OPERATION_REQUEST");
    });

    if (txResult.outcome === "exhausted") {
      throw new WorkflowOrchestrationError("Lease expired and maximum retry attempts reached.", "MAX_RETRIES_EXCEEDED");
    }
    return txResult;
  }

  async complete(request: WorkflowCompleteRequest): Promise<DurableWorkflowRun> {
    if (!isBounded(request.projectId, 1, 200) || !isBounded(request.actorUid, 1, 200) || !isBounded(request.operationId, 1, 200) || !isBounded(request.leaseToken, 1, 200) || !isBounded(request.workerId, 1, 200) || !isBounded(request.outputArtifactId, 1, 200)) {
      throw new WorkflowOrchestrationError("Invalid workflow completion parameters.", "INVALID_OPERATION_REQUEST");
    }
    if (containsForbiddenSelfApproval(request.outputPayload)) {
      throw new WorkflowOrchestrationError("Workflow outputs cannot self-approve or bypass researcher review.", "SELF_APPROVAL_PROHIBITED");
    }
    const path = runPath(request.projectId, request.operationId);
    const now = this.nowMs();
    const nowIso = new Date(now).toISOString();
    const completionDigest = sha256({ outputArtifactId: request.outputArtifactId, outputPayload: request.outputPayload ?? null });

    return this.store.transaction(async (tx) => {
      const existingRaw = await tx.get(path);
      if (existingRaw === null) throw new WorkflowOrchestrationError("Workflow run not found.", "RUN_NOT_FOUND");
      const existing = assertValidStoredRun(existingRaw);
      if (existing.projectId !== request.projectId || existing.actorUid !== request.actorUid || existing.operationId !== request.operationId) {
        throw new WorkflowOrchestrationError("Workflow completion scope mismatch.", "UNAUTHORIZED_SCOPE");
      }
      if (existing.state === "Completed") {
        if (existing.completionDigest === completionDigest) return existing;
        throw new WorkflowOrchestrationError("Conflicting completion replay for already completed run.", "COMPLETION_CONFLICT");
      }
      if (existing.state === "Cancelled") {
        throw new WorkflowOrchestrationError("Cancelled workflow run cannot be completed.", "RUN_CANCELLED");
      }
      if (existing.state !== "Claimed") {
        throw new WorkflowOrchestrationError("Only a claimed workflow run can be completed.", "LEASE_MISMATCH");
      }
      if (existing.leaseToken !== request.leaseToken || existing.workerId !== request.workerId) {
        throw new WorkflowOrchestrationError("Lease token or worker identity does not match active claim.", "LEASE_MISMATCH");
      }
      if (existing.leaseExpiresAt === null || now >= existing.leaseExpiresAt) {
        throw new WorkflowOrchestrationError("Workflow lease expired before completion.", "LEASE_EXPIRED");
      }

      const completed: DurableWorkflowRun = {
        ...existing,
        state: "Completed",
        workerId: null,
        leaseToken: null,
        leaseExpiresAt: null,
        approvalRequired: true,
        approvalState: "Pending Researcher Review",
        approvedByUid: null,
        automaticNextAgent: null,
        outputArtifactId: request.outputArtifactId,
        outputPayload: request.outputPayload ?? null,
        completionDigest,
        failureCode: null,
        failureReason: null,
        updatedAt: nowIso,
        auditTrail: [
          ...existing.auditTrail,
          {
            type: "COMPLETED",
            at: nowIso,
            actorUid: existing.actorUid,
            actorRole: existing.actorRole,
            attempt: existing.attempt,
            workerId: request.workerId,
            reason: `Completed proposal '${request.outputArtifactId}'; awaiting researcher review.`,
          },
        ],
      };
      tx.set(path, completed as unknown as Record<string, unknown>);
      return completed;
    });
  }

  async fail(request: WorkflowFailRequest): Promise<DurableWorkflowRun> {
    if (!isBounded(request.projectId, 1, 200) || !isBounded(request.actorUid, 1, 200) || !isBounded(request.operationId, 1, 200) || !isBounded(request.leaseToken, 1, 200) || !isBounded(request.workerId, 1, 200) || !isBounded(request.failureCode, 1, 120) || !isBounded(request.failureReason, 1, 500)) {
      throw new WorkflowOrchestrationError("Invalid workflow failure parameters.", "INVALID_OPERATION_REQUEST");
    }
    const path = runPath(request.projectId, request.operationId);
    const now = this.nowMs();
    const nowIso = new Date(now).toISOString();

    return this.store.transaction(async (tx) => {
      const existingRaw = await tx.get(path);
      if (existingRaw === null) throw new WorkflowOrchestrationError("Workflow run not found.", "RUN_NOT_FOUND");
      const existing = assertValidStoredRun(existingRaw);
      if (existing.projectId !== request.projectId || existing.actorUid !== request.actorUid || existing.operationId !== request.operationId) {
        throw new WorkflowOrchestrationError("Workflow failure scope mismatch.", "UNAUTHORIZED_SCOPE");
      }
      if (existing.state === "Cancelled") return existing;
      if (existing.state === "Completed") {
        throw new WorkflowOrchestrationError("Completed workflow run cannot be marked failed.", "RUN_ALREADY_COMPLETED");
      }
      if (existing.state !== "Claimed" || existing.leaseToken !== request.leaseToken || existing.workerId !== request.workerId) {
        throw new WorkflowOrchestrationError("Lease token or worker identity does not match active claim.", "LEASE_MISMATCH");
      }
      if (existing.leaseExpiresAt === null || now >= existing.leaseExpiresAt) {
        throw new WorkflowOrchestrationError("Workflow lease expired before failure could be recorded.", "LEASE_EXPIRED");
      }

      const failed: DurableWorkflowRun = {
        ...existing,
        state: "Failed",
        workerId: null,
        leaseToken: null,
        leaseExpiresAt: null,
        failureCode: request.failureCode.trim(),
        failureReason: request.failureReason.trim(),
        updatedAt: nowIso,
        auditTrail: [
          ...existing.auditTrail,
          {
            type: "FAILED",
            at: nowIso,
            actorUid: existing.actorUid,
            actorRole: existing.actorRole,
            attempt: existing.attempt,
            workerId: request.workerId,
            reason: request.failureReason.trim(),
            failureCode: request.failureCode.trim(),
          },
        ],
      };
      tx.set(path, failed as unknown as Record<string, unknown>);
      return failed;
    });
  }

  async resume(request: WorkflowResumeRequest): Promise<{ run: DurableWorkflowRun; plan: WorkflowDispatchPlan; leaseToken: string }> {
    const persistedRole = verifyProjectAndActor(request.projectId, request.actor, request.project);
    if (!isBounded(request.operationId, 1, 200) || !isBounded(request.workerId, 1, 200) || !isBounded(request.reason, 5, 500)) {
      throw new WorkflowOrchestrationError("Resume requires valid operationId, workerId, and audited reason (5-500 chars).", "INVALID_OPERATION_REQUEST");
    }
    const leaseTtlMs = request.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
    if (!Number.isSafeInteger(leaseTtlMs) || leaseTtlMs < MIN_LEASE_TTL_MS || leaseTtlMs > MAX_LEASE_TTL_MS) {
      throw new WorkflowOrchestrationError("leaseTtlMs must be between 1,000 and 3,600,000 ms.", "INVALID_OPERATION_REQUEST");
    }

    // Re-validate prerequisites against current persisted project state before resuming.
    const plan = this.planOrThrow({
      projectId: request.projectId,
      workflowKind: request.workflowKind,
      stage: request.stage,
      agentId: request.agentId,
      role: persistedRole,
      artifacts: request.artifacts,
    });

    const path = runPath(request.projectId, request.operationId);
    const now = this.nowMs();
    const nowIso = new Date(now).toISOString();
    const leaseToken = this.createLeaseToken();

    return this.store.transaction(async (tx) => {
      const existingRaw = await tx.get(path);
      if (existingRaw === null) throw new WorkflowOrchestrationError("Workflow run not found.", "RUN_NOT_FOUND");
      const existing = assertValidStoredRun(existingRaw);
      if (existing.projectId !== request.projectId || existing.actorUid !== request.actor.uid || existing.agentId !== request.agentId) {
        throw new WorkflowOrchestrationError("Resume scope or actor mismatch.", "UNAUTHORIZED_SCOPE");
      }
      if (request.payloadDigest !== undefined) {
        const expectedDigest = sha256({
          projectId: request.projectId,
          actorUid: request.actor.uid,
          workflowKind: request.workflowKind,
          stage: request.stage,
          agentId: request.agentId,
          artifacts: [...request.artifacts].sort((a, b) => a.key.localeCompare(b.key)),
          payloadDigest: request.payloadDigest,
        });
        if (existing.requestDigest !== expectedDigest) {
          throw new WorkflowOrchestrationError("Persisted prerequisites or payload changed since original claim; start a new operation.", "OPERATION_IDENTITY_CONFLICT");
        }
      }
      if (existing.state === "Completed") {
        throw new WorkflowOrchestrationError("Completed workflow run cannot be resumed.", "RUN_ALREADY_COMPLETED");
      }
      if (existing.state === "Cancelled") {
        throw new WorkflowOrchestrationError("Cancelled workflow run cannot be resumed.", "RUN_CANCELLED");
      }
      if (existing.state === "Claimed" && existing.leaseExpiresAt !== null && now < existing.leaseExpiresAt) {
        throw new WorkflowOrchestrationError("Workflow run still has an active lease.", "LEASE_ACTIVE");
      }
      if (existing.attempt >= existing.maxAttempts) {
        throw new WorkflowOrchestrationError("Maximum workflow retry attempts reached.", "MAX_RETRIES_EXCEEDED");
      }

      const nextAttempt = existing.attempt + 1;
      const resumed: DurableWorkflowRun = {
        ...existing,
        state: "Claimed",
        attempt: nextAttempt,
        workerId: request.workerId,
        leaseToken,
        leaseExpiresAt: now + leaseTtlMs,
        failureCode: null,
        failureReason: null,
        updatedAt: nowIso,
        auditTrail: [
          ...existing.auditTrail,
          {
            type: "RESUMED",
            at: nowIso,
            actorUid: request.actor.uid,
            actorRole: persistedRole,
            attempt: nextAttempt,
            workerId: request.workerId,
            reason: request.reason.trim(),
          },
        ],
      };
      tx.set(path, resumed as unknown as Record<string, unknown>);
      return { run: resumed, plan, leaseToken };
    });
  }

  async cancel(request: WorkflowCancelRequest): Promise<DurableWorkflowRun> {
    const persistedRole = verifyProjectAndActor(request.projectId, request.actor, request.project);
    if (!isBounded(request.operationId, 1, 200) || !isBounded(request.reason, 5, 500)) {
      throw new WorkflowOrchestrationError("Cancellation requires a valid operationId and audited reason (5-500 chars).", "INVALID_OPERATION_REQUEST");
    }
    const path = runPath(request.projectId, request.operationId);
    const nowIso = new Date(this.nowMs()).toISOString();

    return this.store.transaction(async (tx) => {
      const existingRaw = await tx.get(path);
      if (existingRaw === null) throw new WorkflowOrchestrationError("Workflow run not found.", "RUN_NOT_FOUND");
      const existing = assertValidStoredRun(existingRaw);
      if (existing.projectId !== request.projectId) {
        throw new WorkflowOrchestrationError("Cancellation project scope mismatch.", "UNAUTHORIZED_SCOPE");
      }
      if (existing.actorUid !== request.actor.uid && persistedRole !== "Owner") {
        throw new WorkflowOrchestrationError("Only the originating actor or project Owner can cancel a workflow run.", "UNAUTHORIZED_SCOPE");
      }
      if (existing.state === "Cancelled") return existing;
      if (existing.state === "Completed") {
        throw new WorkflowOrchestrationError("Completed workflow run cannot be cancelled.", "RUN_ALREADY_COMPLETED");
      }

      const cancelled: DurableWorkflowRun = {
        ...existing,
        state: "Cancelled",
        workerId: null,
        leaseToken: null,
        leaseExpiresAt: null,
        cancellationReason: request.reason.trim(),
        cancelledByUid: request.actor.uid,
        updatedAt: nowIso,
        auditTrail: [
          ...existing.auditTrail,
          {
            type: "CANCELLED",
            at: nowIso,
            actorUid: request.actor.uid,
            actorRole: persistedRole,
            attempt: existing.attempt,
            reason: request.reason.trim(),
          },
        ],
      };
      tx.set(path, cancelled as unknown as Record<string, unknown>);
      return cancelled;
    });
  }

  /** Authenticated project-scoped run status inspection (never exposes lease tokens or raw payloads). */
  async getRunStatus(request: WorkflowStatusRequest): Promise<SanitizedWorkflowRunView> {
    verifyProjectAndActor(request.projectId, request.actor, request.project);
    if (!isValidWorkflowOperationId(request.operationId)) {
      throw new WorkflowOrchestrationError("operationId must be a valid workflow operation identifier.", "INVALID_OPERATION_REQUEST");
    }
    const path = runPath(request.projectId, request.operationId);
    const now = this.nowMs();
    return this.store.transaction(async (tx) => {
      const existingRaw = await tx.get(path);
      if (existingRaw === null) throw new WorkflowOrchestrationError("Workflow run not found.", "RUN_NOT_FOUND");
      const existing = assertValidStoredRun(existingRaw);
      if (existing.projectId !== request.projectId) {
        throw new WorkflowOrchestrationError("Workflow run does not belong to this project.", "UNAUTHORIZED_SCOPE");
      }
      return sanitizeWorkflowRunForClient(existing, now);
    });
  }

  /**
   * Explicit audited HTTP resume: re-verifies persisted prerequisites and transitions a Failed or
   * expired-Claimed run to Pending without making any provider call or leaking a lease token.
   */
  async queueResume(request: WorkflowQueueResumeRequest): Promise<SanitizedWorkflowRunView> {
    const persistedRole = verifyProjectAndActor(request.projectId, request.actor, request.project);
    if (!isValidWorkflowOperationId(request.operationId) || !isBounded(request.reason, 5, 500)) {
      throw new WorkflowOrchestrationError("Resume requires a valid operationId and audited reason (5-500 chars).", "INVALID_OPERATION_REQUEST");
    }
    const path = runPath(request.projectId, request.operationId);
    const now = this.nowMs();
    const nowIso = new Date(now).toISOString();

    return this.store.transaction(async (tx) => {
      const existingRaw = await tx.get(path);
      if (existingRaw === null) throw new WorkflowOrchestrationError("Workflow run not found.", "RUN_NOT_FOUND");
      const existing = assertValidStoredRun(existingRaw);
      if (existing.projectId !== request.projectId) {
        throw new WorkflowOrchestrationError("Resume project scope mismatch.", "UNAUTHORIZED_SCOPE");
      }
      if (existing.actorUid !== request.actor.uid && persistedRole !== "Owner") {
        throw new WorkflowOrchestrationError("Only the originating actor or project Owner can resume a workflow run.", "UNAUTHORIZED_SCOPE");
      }
      if (existing.state === "Completed") {
        throw new WorkflowOrchestrationError("Completed workflow run cannot be resumed.", "RUN_ALREADY_COMPLETED");
      }
      if (existing.state === "Cancelled") {
        throw new WorkflowOrchestrationError("Cancelled workflow run cannot be resumed.", "RUN_CANCELLED");
      }
      if (existing.state === "Pending") {
        throw new WorkflowOrchestrationError("Workflow run is already queued for retry.", "RUN_ALREADY_PENDING");
      }
      if (existing.state === "Claimed" && existing.leaseExpiresAt !== null && now < existing.leaseExpiresAt) {
        throw new WorkflowOrchestrationError("Workflow run still has an active lease.", "LEASE_ACTIVE");
      }
      if (existing.attempt >= existing.maxAttempts) {
        throw new WorkflowOrchestrationError("Maximum workflow retry attempts reached.", "MAX_RETRIES_EXCEEDED");
      }

      const verified = request.verifyPrerequisites(existing);
      this.planOrThrow({
        projectId: request.projectId,
        workflowKind: verified.workflowKind,
        stage: verified.stage,
        agentId: existing.agentId,
        role: persistedRole,
        artifacts: verified.artifacts,
      });
      if (verified.payloadDigest !== undefined) {
        const expectedDigest = sha256({
          projectId: existing.projectId,
          actorUid: existing.actorUid,
          workflowKind: verified.workflowKind,
          stage: verified.stage,
          agentId: existing.agentId,
          artifacts: [...verified.artifacts].sort((a, b) => a.key.localeCompare(b.key)),
          payloadDigest: verified.payloadDigest,
        });
        if (existing.requestDigest !== expectedDigest) {
          throw new WorkflowOrchestrationError("Persisted prerequisite content changed since original claim; start a new operation.", "OPERATION_IDENTITY_CONFLICT");
        }
      }

      const queued: DurableWorkflowRun = {
        ...existing,
        state: "Pending",
        workerId: null,
        leaseToken: null,
        leaseExpiresAt: null,
        failureCode: null,
        failureReason: null,
        updatedAt: nowIso,
        auditTrail: [
          ...existing.auditTrail,
          {
            type: "RESUMED",
            at: nowIso,
            actorUid: request.actor.uid,
            actorRole: persistedRole,
            attempt: existing.attempt,
            reason: request.reason.trim(),
          },
        ],
      };
      tx.set(path, queued as unknown as Record<string, unknown>);
      return sanitizeWorkflowRunForClient(queued, now);
    });
  }

  /**
   * Atomic claim -> execute -> complete/fail wrapper with idempotent replay.
   * Never executes work if prerequisites fail, a lease is active, or the run already completed/cancelled.
   */
  async executeWithLease<T>(
    claimRequest: WorkflowClaimRequest,
    work: (context: { plan: WorkflowDispatchPlan; run: DurableWorkflowRun; leaseToken: string }) => Promise<{ outputArtifactId: string; outputPayload?: unknown; value: T }>,
  ): Promise<{ replayed: true; run: DurableWorkflowRun; plan: WorkflowDispatchPlan } | { replayed: false; run: DurableWorkflowRun; plan: WorkflowDispatchPlan; value: T }> {
    const claimed = await this.claim(claimRequest);
    if (claimed.outcome === "replayed") {
      return { replayed: true, run: claimed.run, plan: claimed.plan };
    }
    try {
      const result = await work({ plan: claimed.plan, run: claimed.run, leaseToken: claimed.leaseToken });
      const completed = await this.complete({
        projectId: claimRequest.projectId,
        actorUid: claimRequest.actor.uid,
        operationId: claimed.run.operationId,
        leaseToken: claimed.leaseToken,
        workerId: claimRequest.workerId,
        outputArtifactId: result.outputArtifactId,
        outputPayload: result.outputPayload,
      });
      return { replayed: false, run: completed, plan: claimed.plan, value: result.value };
    } catch (error) {
      const failureCode = error && typeof error === "object" && "code" in error && typeof (error as { code?: unknown }).code === "string"
        ? (error as { code: string }).code
        : "WORKFLOW_EXECUTION_FAILED";
      const failureReason = error instanceof Error && error.message.trim()
        ? error.message.trim().slice(0, 500)
        : "Workflow execution failed safely.";
      try {
        await this.fail({
          projectId: claimRequest.projectId,
          actorUid: claimRequest.actor.uid,
          operationId: claimed.run.operationId,
          leaseToken: claimed.leaseToken,
          workerId: claimRequest.workerId,
          failureCode,
          failureReason,
        });
      } catch {
        // Preserve original execution error even if lease already expired or was cancelled.
      }
      throw error;
    }
  }
}
