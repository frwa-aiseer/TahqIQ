import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { AiGateway, type AiProvider } from "../server/aiGateway";
import { AiBudgetGuard, InMemoryAiBudgetStore, type AiPricingConfiguration } from "../server/aiBudgetGuard";
import { createModelRouterFromEnv } from "../server/modelRouter";
import { PrivacyAwareTaskRouter } from "../server/privacyTaskRouter";
import { executeSearchStrategyServerRoute } from "../server/openRouterInputClassifier";
import {
  digestWorkflowPayload,
  DurableWorkflowExecutor,
  type AtomicWorkflowStore,
  type WorkflowTransaction,
} from "../server/durableWorkflowOrchestrator";
import {
  handleCancelWorkflowRun,
  handleGetWorkflowRunStatus,
  handleResumeWorkflowRun,
  workflowOrchestrationHttpStatus,
} from "../server/workflowRunRoutes";

class StoreFixture implements AtomicWorkflowStore {
  private docs = new Map<string, Record<string, unknown>>();
  private tail: Promise<unknown> = Promise.resolve();

  transaction<T>(work: (tx: WorkflowTransaction) => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      const snapshot = structuredClone(this.docs);
      const tx: WorkflowTransaction = {
        get: async (path) => (snapshot.has(path) ? structuredClone(snapshot.get(path)!) : null),
        create: (path, value) => {
          if (snapshot.has(path)) throw new Error("document already exists");
          snapshot.set(path, structuredClone(value));
        },
        set: (path, value) => {
          snapshot.set(path, structuredClone(value));
        },
      };
      const value = await work(tx);
      this.docs = snapshot;
      return value;
    });
    this.tail = result.catch(() => undefined);
    return result;
  }
}

function makeProject(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "proj-r02b-1",
    isDemoProject: false,
    ownerUid: "owner-1",
    members: { "owner-1": "Owner", "coauthor-1": "Co-author", "coauthor-2": "Co-author", "viewer-1": "Viewer" },
    discipline: "Agronomy",
    projectType: "Systematic review",
    dataSensitivity: "Confidential",
    researchQuestions: [
      {
        id: "rq-approved-1",
        question: "How does deficit irrigation affect wheat grain protein across semi-arid field trials?",
        type: "Primary",
        finerScore: { feasible: 4, interesting: 4, novel: 4, ethical: 5, relevant: 5, totalScore: 22 },
        hypotheses: [],
        isApproved: true,
        approvalDate: "2026-12-21T00:00:00.000Z",
      },
    ],
    ethicsInfo: { approvalRequired: false, consentObtained: false, approvalState: "Not Required" },
    sources: [],
    claims: [],
    datasets: [],
    analysisOutputs: [],
    sections: [],
    authors: [],
    ...overrides,
  };
}

const VALID_CANDIDATE_JSON = JSON.stringify({
  concepts: [{ concept: "deficit irrigation", synonyms: ["regulated deficit irrigation", "water stress"] }],
  controlledVocabularySuggestions: [{ scheme: "AGROVOC", term: "Deficit irrigation" }],
  inclusionConcepts: ["field trials"],
  exclusionConcepts: ["greenhouse pot studies"],
  ambiguities: ["Clarify winter vs spring wheat cultivars."],
});

const PRICING: AiPricingConfiguration = {
  version: "synthetic-r02b-v1",
  effectiveAt: "2026-12-24T00:00:00Z",
  entries: [{ provider: "gemini", model: "gemini-3.6-flash", inputUsdPerMillionTokens: 0.5, outputUsdPerMillionTokens: 1 }],
};

describe("R02b workflow run endpoints, flaw remediations, and security invariants", () => {
  it("fails closed with 503 DURABLE_ORCHESTRATION_NOT_CONFIGURED when durable store is unavailable (no fail-open fallback)", async () => {
    const project = makeProject();
    const actor = { uid: "owner-1", role: "Owner" as const };
    const opId = `wf-op:${"a".repeat(48)}`;

    await expect(handleGetWorkflowRunStatus({ projectId: "proj-r02b-1", actor, project, operationId: opId, executor: undefined })).rejects.toMatchObject({
      code: "DURABLE_ORCHESTRATION_NOT_CONFIGURED",
    });
    await expect(handleCancelWorkflowRun({ projectId: "proj-r02b-1", actor, project, operationId: opId, body: { reason: "Cancel test reason" }, executor: undefined })).rejects.toMatchObject({
      code: "DURABLE_ORCHESTRATION_NOT_CONFIGURED",
    });
    await expect(handleResumeWorkflowRun({ projectId: "proj-r02b-1", actor, project, operationId: opId, body: { reason: "Resume test reason" }, executor: undefined })).rejects.toMatchObject({
      code: "DURABLE_ORCHESTRATION_NOT_CONFIGURED",
    });
    expect(workflowOrchestrationHttpStatus("DURABLE_ORCHESTRATION_NOT_CONFIGURED")).toBe(503);

    const getGateway = vi.fn();
    await expect(
      executeSearchStrategyServerRoute({
        projectId: "proj-r02b-1",
        actor: { uid: "owner-1", email: "owner@example.test", role: "Owner" },
        project,
        body: { researchQuestionId: "rq-approved-1", providers: ["OpenAlex"], filters: {}, idempotencyKey: "no-store-001" },
        getGateway,
        orchestrationExecutor: undefined,
        requireOrchestration: true,
      }),
    ).rejects.toMatchObject({ code: "DURABLE_ORCHESTRATION_NOT_CONFIGURED" });
    expect(getGateway).not.toHaveBeenCalled();
  });

  it("sanitizes run status/cancel/resume views so lease tokens, worker IDs, digests, and confidential payloads are never leaked", async () => {
    const store = new StoreFixture();
    const executor = new DurableWorkflowExecutor(store, undefined, () => 1_000_000, () => "secret-lease-token-xyz");
    const project = makeProject();
    const claimed = await executor.claim({
      projectId: "proj-r02b-1",
      actor: { uid: "coauthor-1", role: "Co-author" },
      project,
      workflowKind: "Systematic Review",
      stage: "Literature",
      agentId: "search-planning",
      artifacts: [
        { key: "approvedResearchQuestion", state: "Researcher Approved", source: "Researcher Input" },
        { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
        { key: "searchConstraints", state: "Available", source: "Researcher Input" },
      ],
      idempotencyKey: "sanitize-op-01",
      payloadDigest: digestWorkflowPayload({ rq: "rq-approved-1" }),
      prerequisiteArtifactId: "rq-approved-1",
      workerId: "internal-worker-secret-42",
    });
    if (claimed.outcome !== "claimed") throw new Error("expected claimed");

    await executor.complete({
      projectId: "proj-r02b-1",
      actorUid: "coauthor-1",
      operationId: claimed.run.operationId,
      leaseToken: claimed.leaseToken,
      workerId: "internal-worker-secret-42",
      outputArtifactId: "proposal-confidential-1",
      outputPayload: { confidentialMarker: "TOP_SECRET_CONFIDENTIAL_CONTENT" },
    });

    const status = await handleGetWorkflowRunStatus({
      projectId: "proj-r02b-1",
      actor: { uid: "viewer-1", role: "Viewer" },
      project,
      operationId: claimed.run.operationId,
      executor,
    });
    const serialized = JSON.stringify(status);
    expect(status.status).toBe("ok");
    expect(status.run).toMatchObject({
      operationId: claimed.run.operationId,
      state: "Completed",
      approvalRequired: true,
      approvalState: "Pending Researcher Review",
      approvedByUid: null,
      automaticNextAgent: null,
      outputArtifactId: "proposal-confidential-1",
      leaseActive: false,
    });
    expect(serialized).not.toContain("secret-lease-token-xyz");
    expect(serialized).not.toContain("internal-worker-secret-42");
    expect(serialized).not.toContain("TOP_SECRET_CONFIDENTIAL_CONTENT");
    expect(status.run).not.toHaveProperty("leaseToken");
    expect(status.run).not.toHaveProperty("workerId");
    expect(status.run).not.toHaveProperty("outputPayload");
    expect(status.run).not.toHaveProperty("requestDigest");
  });

  it("enforces bounded operation IDs, strict body schemas, project/actor isolation, and immutable terminal states", async () => {
    const store = new StoreFixture();
    const executor = new DurableWorkflowExecutor(store, undefined, () => 2_000_000, () => "lease-iso");
    const project = makeProject();

    for (const badId of ["", "not-valid", "wf-op:1234", "../traversal", `wf-op:${"g".repeat(48)}`]) {
      await expect(
        handleGetWorkflowRunStatus({ projectId: "proj-r02b-1", actor: { uid: "owner-1", role: "Owner" }, project, operationId: badId, executor }),
      ).rejects.toMatchObject({ code: "INVALID_OPERATION_REQUEST" });
    }

    const claimed = await executor.claim({
      projectId: "proj-r02b-1",
      actor: { uid: "coauthor-1", role: "Co-author" },
      project,
      workflowKind: "Systematic Review",
      stage: "Literature",
      agentId: "search-planning",
      artifacts: [
        { key: "approvedResearchQuestion", state: "Researcher Approved", source: "Researcher Input" },
        { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
        { key: "searchConstraints", state: "Available", source: "Researcher Input" },
      ],
      idempotencyKey: "iso-op-0001",
      payloadDigest: digestWorkflowPayload({ rq: "rq-approved-1" }),
      prerequisiteArtifactId: "rq-approved-1",
      workerId: "worker-iso",
    });
    if (claimed.outcome !== "claimed") throw new Error("expected claimed");

    // Cross-project lookup denied (404 RUN_NOT_FOUND due to project-scoped path)
    await expect(
      handleGetWorkflowRunStatus({
        projectId: "other-project",
        actor: { uid: "owner-1", role: "Owner" },
        project: makeProject({ id: "other-project" }),
        operationId: claimed.run.operationId,
        executor,
      }),
    ).rejects.toMatchObject({ code: "RUN_NOT_FOUND" });

    // Non-member or forged role denied
    await expect(
      handleGetWorkflowRunStatus({ projectId: "proj-r02b-1", actor: { uid: "outsider", role: "Owner" }, project, operationId: claimed.run.operationId, executor }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED_SCOPE" });

    // Extra body fields on cancel/resume rejected
    await expect(
      handleCancelWorkflowRun({
        projectId: "proj-r02b-1",
        actor: { uid: "owner-1", role: "Owner" },
        project,
        operationId: claimed.run.operationId,
        body: { reason: "Valid reason", leaseToken: "forged" },
        executor,
      }),
    ).rejects.toMatchObject({ code: "INVALID_OPERATION_REQUEST" });

    // Unrelated Co-author cannot cancel another actor's run; Owner can
    await expect(
      handleCancelWorkflowRun({
        projectId: "proj-r02b-1",
        actor: { uid: "coauthor-2", role: "Co-author" },
        project,
        operationId: claimed.run.operationId,
        body: { reason: "Unauthorized cancel attempt" },
        executor,
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED_SCOPE" });

    const cancelled = await handleCancelWorkflowRun({
      projectId: "proj-r02b-1",
      actor: { uid: "owner-1", role: "Owner" },
      project,
      operationId: claimed.run.operationId,
      body: { reason: "Owner halted run due to protocol update." },
      executor,
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.run.state).toBe("Cancelled");
    expect(cancelled.run).not.toHaveProperty("leaseToken");

    // Cancelled run cannot be resumed
    await expect(
      handleResumeWorkflowRun({
        projectId: "proj-r02b-1",
        actor: { uid: "owner-1", role: "Owner" },
        project,
        operationId: claimed.run.operationId,
        body: { reason: "Attempt to resume cancelled run" },
        executor,
      }),
    ).rejects.toMatchObject({ code: "RUN_CANCELLED" });
  });

  it("blocks stale-lease fail(), mutated payloadDigest on resume(), and revoked approval on handleResumeWorkflowRun()", async () => {
    let now = 3_000_000;
    const store = new StoreFixture();
    const executor = new DurableWorkflowExecutor(store, undefined, () => now, () => "lease-stale");
    const project = makeProject();

    const claimed = await executor.claim({
      projectId: "proj-r02b-1",
      actor: { uid: "coauthor-1", role: "Co-author" },
      project,
      workflowKind: "Systematic Review",
      stage: "Literature",
      agentId: "search-planning",
      artifacts: [
        { key: "approvedResearchQuestion", state: "Researcher Approved", source: "Researcher Input" },
        { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
        { key: "searchConstraints", state: "Available", source: "Researcher Input" },
      ],
      idempotencyKey: "stale-op-001",
      payloadDigest: digestWorkflowPayload({ rq: "rq-approved-1", v: 1 }),
      prerequisiteArtifactId: "rq-approved-1",
      workerId: "worker-1",
      leaseTtlMs: 5_000,
    });
    if (claimed.outcome !== "claimed") throw new Error("expected claimed");

    // Advance past lease expiry -> stale worker fail() is rejected with LEASE_EXPIRED
    now += 5_000;
    await expect(
      executor.fail({
        projectId: "proj-r02b-1",
        actorUid: "coauthor-1",
        operationId: claimed.run.operationId,
        leaseToken: claimed.leaseToken,
        workerId: "worker-1",
        failureCode: "LATE_ERROR",
        failureReason: "Stale worker late error.",
      }),
    ).rejects.toMatchObject({ code: "LEASE_EXPIRED" });

    // Worker resume with mutated payloadDigest is blocked with OPERATION_IDENTITY_CONFLICT
    await expect(
      executor.resume({
        projectId: "proj-r02b-1",
        actor: { uid: "coauthor-1", role: "Co-author" },
        project,
        workflowKind: "Systematic Review",
        stage: "Literature",
        agentId: "search-planning",
        artifacts: [
          { key: "approvedResearchQuestion", state: "Researcher Approved", source: "Researcher Input" },
          { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
          { key: "searchConstraints", state: "Available", source: "Researcher Input" },
        ],
        payloadDigest: digestWorkflowPayload({ rq: "rq-approved-1", v: 2 }),
        operationId: claimed.run.operationId,
        workerId: "worker-2",
        reason: "Attempt resume with mutated prerequisite content",
      }),
    ).rejects.toMatchObject({ code: "OPERATION_IDENTITY_CONFLICT" });

    // HTTP resume fails closed if approval on the persisted research question was revoked
    const revokedProject = makeProject({
      researchQuestions: [{ ...(makeProject().researchQuestions as any[])[0], isApproved: false }],
    });
    await expect(
      handleResumeWorkflowRun({
        projectId: "proj-r02b-1",
        actor: { uid: "coauthor-1", role: "Co-author" },
        project: revokedProject,
        operationId: claimed.run.operationId,
        body: { reason: "Attempt resume after approval revocation" },
        executor,
      }),
    ).rejects.toMatchObject({ code: "PREREQUISITES_BLOCKED" });
  });

  it("supports end-to-end search-strategy failure -> audited HTTP resume (zero provider calls) -> retry attempt 2 -> idempotent replay", async () => {
    const store = new StoreFixture();
    let leaseCounter = 0;
    const executor = new DurableWorkflowExecutor(store, undefined, () => 4_000_000, () => `lease-retry-${++leaseCounter}`);
    const project = makeProject({ dataSensitivity: "Confidential" });
    const actor = { uid: "owner-1", email: "owner@example.test", role: "Owner" as const };
    const body = {
      researchQuestionId: "rq-approved-1",
      providers: ["OpenAlex"],
      filters: { dateFrom: "2020-01-01" },
      idempotencyKey: "e2e-resume-op-01",
    };

    const geminiGenerate = vi
      .fn()
      .mockRejectedValueOnce(new Error("Synthetic transient provider failure"))
      .mockResolvedValue({ text: VALID_CANDIDATE_JSON, modelVersion: "gemini-3.6-flash", usage: { promptTokens: 50, outputTokens: 20, totalTokens: 70 } });
    const gemini: AiProvider = { id: "gemini", generate: geminiGenerate };
    const memoryStore = new InMemoryAiBudgetStore();
    const getGateway = async () =>
      new AiGateway(
        createModelRouterFromEnv({ TEHQIQ_OPENROUTER_ENABLED: "false" }),
        new Map<string, AiProvider>([["gemini", gemini]]),
        new PrivacyAwareTaskRouter("Standard Cloud", [
          { providerId: "gemini", location: "Cloud", available: true, models: { FAST: "gemini-3.6-flash", MAIN: "gemini-3.6-flash", REVIEW: "gemini-3.6-flash" } },
        ]),
        new AiBudgetGuard(PRICING, { softLimitUsd: 5, hardLimitUsd: 10, maxProviderCallsPerRequest: 1, maxAgentLoopIterations: 3, minimumRemainingUsdByTier: {} }, memoryStore),
        async () => undefined,
        () => "2026-12-24T00:00:00.000Z",
        () => "trace-r02b",
      );

    // Attempt 1 fails transiently -> durable run marked Failed
    await expect(
      executeSearchStrategyServerRoute({
        projectId: "proj-r02b-1",
        actor,
        project,
        body,
        getGateway,
        orchestrationExecutor: executor,
        requireOrchestration: true,
        workerId: "worker-1",
      }),
    ).rejects.toThrow();
    expect(geminiGenerate).toHaveBeenCalledTimes(1);

    // Raw duplicate call cannot silently retry a Failed run
    await expect(
      executeSearchStrategyServerRoute({
        projectId: "proj-r02b-1",
        actor,
        project,
        body,
        getGateway,
        orchestrationExecutor: executor,
        requireOrchestration: true,
        workerId: "worker-2",
      }),
    ).rejects.toMatchObject({ code: "RUN_FAILED_REQUIRES_RESUME" });
    expect(geminiGenerate).toHaveBeenCalledTimes(1);

    // Explicit audited HTTP resume queues Pending with ZERO provider calls and NO lease token
    const opId = (await store.transaction(async () => null)) ?? (await import("../server/durableWorkflowOrchestrator")).deriveWorkflowOperationId({
      projectId: "proj-r02b-1",
      actorUid: "owner-1",
      agentId: "search-planning",
      idempotencyKey: "e2e-resume-op-01",
    });
    const resumed = await handleResumeWorkflowRun({
      projectId: "proj-r02b-1",
      actor: { uid: "owner-1", role: "Owner" },
      project,
      operationId: opId,
      body: { reason: "Retry after transient Gemini provider error." },
      executor,
    });
    expect(resumed.status).toBe("resumed");
    expect(resumed.run.state).toBe("Pending");
    expect(resumed.run).not.toHaveProperty("leaseToken");
    expect(geminiGenerate).toHaveBeenCalledTimes(1);

    // Attempt 2 claims Pending run, succeeds, and records Completed
    const second = await executeSearchStrategyServerRoute({
      projectId: "proj-r02b-1",
      actor,
      project,
      body,
      getGateway,
      orchestrationExecutor: executor,
      requireOrchestration: true,
      workerId: "worker-2",
      now: () => "2026-12-24T00:00:00.000Z",
    });
    expect(second.orchestration).toMatchObject({ state: "Completed", attempt: 2, replayed: false, approvalRequired: true });
    expect(geminiGenerate).toHaveBeenCalledTimes(2);

    // Replay returns Completed proposal with zero third provider call
    const third = await executeSearchStrategyServerRoute({
      projectId: "proj-r02b-1",
      actor,
      project,
      body,
      getGateway,
      orchestrationExecutor: executor,
      requireOrchestration: true,
      workerId: "worker-3",
    });
    expect(third.orchestration).toMatchObject({ state: "Completed", attempt: 2, replayed: true });
    expect(geminiGenerate).toHaveBeenCalledTimes(2);
  });

  it("mounts all three R02b workflow-run endpoints behind protectedProjectRoute and enforces fail-closed orchestration in server.ts", () => {
    const server = readFileSync(resolve(process.cwd(), "server.ts"), "utf8");
    expect(server).toContain('app.get("/api/projects/:projectId/workflow-runs/:operationId", protectedProjectRoute(ALL_PROJECT_ROLES, 16 * 1024)');
    expect(server).toContain('app.post("/api/projects/:projectId/workflow-runs/:operationId/cancel", protectedProjectRoute(PROJECT_WRITER_ROLES, 16 * 1024)');
    expect(server).toContain('app.post("/api/projects/:projectId/workflow-runs/:operationId/resume", protectedProjectRoute(PROJECT_WRITER_ROLES, 16 * 1024)');
    expect(server).toContain("proposePublicLiteraturePlan(");
    const governed=readFileSync(resolve(process.cwd(), "src/server/literatureRetrievalRoutes.ts"),"utf8");
    expect(governed).toContain("requireOrchestration:true");
    expect(server).toContain("Use governed literature proposal with exact saved Public question and explicit model-processing consent.");
  });
});
