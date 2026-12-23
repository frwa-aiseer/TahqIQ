import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { AiGateway, OpenRouterAiProvider, type AiProvider, type OpenRouterTrustBinding } from "../server/aiGateway";
import { AiBudgetGuard, InMemoryAiBudgetStore, type AiPricingConfiguration } from "../server/aiBudgetGuard";
import { createModelRouterFromEnv } from "../server/modelRouter";
import { DurableOpenRouterSpendGate, type OpenRouterSpendPolicy } from "../server/openRouterSpendGate";
import { PrivacyAwareTaskRouter } from "../server/privacyTaskRouter";
import { executeSearchStrategyServerRoute } from "../server/openRouterInputClassifier";
import {
  deriveWorkflowOperationId,
  digestWorkflowPayload,
  DurableWorkflowExecutor,
  WorkflowOrchestrationError,
  type AtomicWorkflowStore,
  type WorkflowClaimRequest,
  type WorkflowTransaction,
} from "../server/durableWorkflowOrchestrator";
import { SpendFixture } from "./openRouterSpendFixture";

/** Deterministic serializable in-memory transaction fixture (NOT a Firebase emulator). */
class WorkflowStoreFixture implements AtomicWorkflowStore {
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

  records() {
    return [...this.docs.entries()].map(([path, data]) => ({ path, data: structuredClone(data) }));
  }
}

function makeProject(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "proj-orch-1",
    isDemoProject: false,
    ownerUid: "owner-1",
    members: { "owner-1": "Owner", "coauthor-1": "Co-author", "coauthor-2": "Co-author", "viewer-1": "Viewer" },
    discipline: "Hydrology",
    projectType: "Systematic review",
    dataSensitivity: "Internal",
    researchQuestions: [
      {
        id: "rq-1",
        question: "What is the predictive accuracy of satellite soil moisture products in semi-arid catchments?",
        type: "Primary",
        finerScore: { feasible: 4, interesting: 4, novel: 4, ethical: 5, relevant: 5, totalScore: 22 },
        hypotheses: [],
        isApproved: true,
        approvalDate: "2026-12-20T00:00:00.000Z",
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

function makeClaim(overrides: Partial<WorkflowClaimRequest> = {}): WorkflowClaimRequest {
  return {
    projectId: "proj-orch-1",
    actor: { uid: "coauthor-1", role: "Co-author" },
    project: makeProject(),
    workflowKind: "Systematic Review",
    stage: "Literature",
    agentId: "search-planning",
    artifacts: [
      { key: "approvedResearchQuestion", state: "Researcher Approved", source: "Researcher Input" },
      { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
      { key: "searchConstraints", state: "Available", source: "Researcher Input" },
    ],
    idempotencyKey: "wf-key-0001",
    payloadDigest: digestWorkflowPayload({ rq: "rq-1", providers: ["OpenAlex"] }),
    workerId: "worker-a",
    maxAttempts: 2,
    leaseTtlMs: 30_000,
    ...overrides,
  };
}

describe("R02a durable server workflow orchestration state and transition executor", () => {
  it("performs a valid claim -> complete transition with explicit prerequisites, deterministic ID, audit trail, and no self-approval", async () => {
    let now = 1_700_000_000_000;
    const store = new WorkflowStoreFixture();
    const executor = new DurableWorkflowExecutor(store, undefined, () => now, () => "lease-1");

    const claimed = await executor.claim(makeClaim());
    expect(claimed.outcome).toBe("claimed");
    if (claimed.outcome !== "claimed") throw new Error("expected claimed");
    expect(claimed.run.operationId).toBe(
      deriveWorkflowOperationId({ projectId: "proj-orch-1", actorUid: "coauthor-1", agentId: "search-planning", idempotencyKey: "wf-key-0001" }),
    );
    expect(claimed.run.state).toBe("Claimed");
    expect(claimed.run.attempt).toBe(1);
    expect(claimed.run.approvalRequired).toBe(true);
    expect(claimed.run.approvalState).toBe("Pending Researcher Review");
    expect(claimed.run.approvedByUid).toBeNull();
    expect(claimed.run.automaticNextAgent).toBeNull();

    now += 5_000;
    const completed = await executor.complete({
      projectId: "proj-orch-1",
      actorUid: "coauthor-1",
      operationId: claimed.run.operationId,
      leaseToken: claimed.leaseToken,
      workerId: "worker-a",
      outputArtifactId: "strategy-001",
      outputPayload: { status: "AI Suggested", reviewState: "Needs Researcher Review" },
    });
    expect(completed.state).toBe("Completed");
    expect(completed.leaseToken).toBeNull();
    expect(completed.approvalRequired).toBe(true);
    expect(completed.approvalState).toBe("Pending Researcher Review");
    expect(completed.approvedByUid).toBeNull();
    expect(completed.automaticNextAgent).toBeNull();
    expect(completed.auditTrail.map((e) => e.type)).toEqual(["CLAIMED", "COMPLETED"]);

    // Idempotent replay returns completed run without re-claiming.
    const replay = await executor.claim(makeClaim());
    expect(replay.outcome).toBe("replayed");
    expect(replay.run.outputArtifactId).toBe("strategy-001");

    // Conflicting completion replay is rejected.
    await expect(
      executor.complete({
        projectId: "proj-orch-1",
        actorUid: "coauthor-1",
        operationId: claimed.run.operationId,
        leaseToken: claimed.leaseToken,
        workerId: "worker-a",
        outputArtifactId: "different-artifact",
      }),
    ).rejects.toMatchObject({ code: "COMPLETION_CONFLICT" });
  });

  it("blocks missing/unapproved prerequisites and unauthorized project/actor/role/integrity without writing durable state", async () => {
    const store = new WorkflowStoreFixture();
    const executor = new DurableWorkflowExecutor(store);

    // Unapproved prerequisite artifact
    await expect(
      executor.claim(
        makeClaim({
          artifacts: [
            { key: "approvedResearchQuestion", state: "Available", source: "Researcher Input" },
            { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
            { key: "searchConstraints", state: "Available", source: "Researcher Input" },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: "PREREQUISITES_BLOCKED" });

    // Unauthorized role / non-member / project mismatch / tampered integrity
    await expect(executor.claim(makeClaim({ actor: { uid: "viewer-1", role: "Viewer" } }))).rejects.toMatchObject({ code: "PREREQUISITES_BLOCKED" });
    await expect(executor.claim(makeClaim({ actor: { uid: "outsider-1", role: "Owner" } }))).rejects.toMatchObject({ code: "UNAUTHORIZED_SCOPE" });
    await expect(executor.claim(makeClaim({ actor: { uid: "coauthor-1", role: "Owner" } }))).rejects.toMatchObject({ code: "UNAUTHORIZED_SCOPE" });
    await expect(executor.claim(makeClaim({ projectId: "wrong-project" }))).rejects.toMatchObject({ code: "UNAUTHORIZED_SCOPE" });
    await expect(
      executor.claim(
        makeClaim({
          project: makeProject({
            trustedTransitionIntegrity: { revision: 1, digest: "0".repeat(64), lastTransitionId: "t1", updatedAt: "2026-12-24T00:00:00Z", trustedServerCreated: true },
          }),
        }),
      ),
    ).rejects.toMatchObject({ code: "PROJECT_INTEGRITY_INVALID" });

    expect(store.records()).toEqual([]);
  });

  it("prevents duplicate concurrent claims and rejects mutated payload digest on same operationId", async () => {
    const store = new WorkflowStoreFixture();
    const executor = new DurableWorkflowExecutor(store, undefined, () => 10_000);

    const results = await Promise.allSettled([
      executor.claim(makeClaim({ workerId: "worker-1" })),
      executor.claim(makeClaim({ workerId: "worker-2" })),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(rejected?.reason).toBeInstanceOf(WorkflowOrchestrationError);
    expect((rejected?.reason as WorkflowOrchestrationError).code).toBe("LEASE_ACTIVE");

    // Mutated payload digest on same idempotencyKey -> identity conflict
    await expect(
      executor.claim(makeClaim({ payloadDigest: digestWorkflowPayload({ mutated: true }) })),
    ).rejects.toMatchObject({ code: "OPERATION_IDENTITY_CONFLICT" });
  });

  it("handles lease expiry, atomic reclaim, stale-worker rejection, and maxAttempts exhaustion", async () => {
    let now = 50_000;
    let leaseSeq = 0;
    const store = new WorkflowStoreFixture();
    const executor = new DurableWorkflowExecutor(store, undefined, () => now, () => `lease-${++leaseSeq}`);

    const first = await executor.claim(makeClaim({ workerId: "worker-a", maxAttempts: 2, leaseTtlMs: 10_000 }));
    if (first.outcome !== "claimed") throw new Error("expected claimed");

    // Advance past lease expiry
    now += 10_000;
    // Stale worker cannot complete after expiry
    await expect(
      executor.complete({
        projectId: "proj-orch-1",
        actorUid: "coauthor-1",
        operationId: first.run.operationId,
        leaseToken: first.leaseToken,
        workerId: "worker-a",
        outputArtifactId: "stale-out",
      }),
    ).rejects.toMatchObject({ code: "LEASE_EXPIRED" });

    // Worker B reclaims expired lease (attempt 2 of 2)
    const reclaimed = await executor.claim(makeClaim({ workerId: "worker-b", maxAttempts: 2, leaseTtlMs: 10_000 }));
    expect(reclaimed.outcome).toBe("claimed");
    if (reclaimed.outcome !== "claimed") throw new Error("expected claimed");
    expect(reclaimed.run.attempt).toBe(2);
    expect(reclaimed.run.auditTrail.map((e) => e.type)).toEqual(["CLAIMED", "LEASE_RECLAIMED"]);

    // Advance past second lease expiry -> maxAttempts exhausted
    now += 10_000;
    await expect(executor.claim(makeClaim({ workerId: "worker-c", maxAttempts: 2, leaseTtlMs: 10_000 }))).rejects.toMatchObject({
      code: "MAX_RETRIES_EXCEEDED",
    });
    expect(store.records()[0].data).toMatchObject({ state: "Failed", failureCode: "LEASE_EXPIRED_MAX_ATTEMPTS" });
  });

  it("records failure and requires explicit audited resume with re-checked prerequisites", async () => {
    let now = 100_000;
    let leaseSeq = 0;
    const store = new WorkflowStoreFixture();
    const executor = new DurableWorkflowExecutor(store, undefined, () => now, () => `lease-${++leaseSeq}`);

    const claimed = await executor.claim(makeClaim({ maxAttempts: 2 }));
    if (claimed.outcome !== "claimed") throw new Error("expected claimed");

    const failed = await executor.fail({
      projectId: "proj-orch-1",
      actorUid: "coauthor-1",
      operationId: claimed.run.operationId,
      leaseToken: claimed.leaseToken,
      workerId: "worker-a",
      failureCode: "PROVIDER_TIMEOUT",
      failureReason: "Upstream provider timed out safely.",
    });
    expect(failed.state).toBe("Failed");
    expect(failed.failureCode).toBe("PROVIDER_TIMEOUT");

    // Raw duplicate claim cannot silently retry a failed run
    await expect(executor.claim(makeClaim({ maxAttempts: 2 }))).rejects.toMatchObject({ code: "RUN_FAILED_REQUIRES_RESUME" });

    // Resume fails if prerequisites are no longer approved
    await expect(
      executor.resume({
        projectId: "proj-orch-1",
        actor: { uid: "coauthor-1", role: "Co-author" },
        project: makeProject(),
        workflowKind: "Systematic Review",
        stage: "Literature",
        agentId: "search-planning",
        artifacts: [
          { key: "approvedResearchQuestion", state: "Available", source: "Researcher Input" },
          { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
          { key: "searchConstraints", state: "Available", source: "Researcher Input" },
        ],
        operationId: claimed.run.operationId,
        workerId: "worker-b",
        reason: "Retry after transient timeout",
      }),
    ).rejects.toMatchObject({ code: "PREREQUISITES_BLOCKED" });

    // Explicit audited resume succeeds and completes
    const resumed = await executor.resume({
      projectId: "proj-orch-1",
      actor: { uid: "coauthor-1", role: "Co-author" },
      project: makeProject(),
      workflowKind: "Systematic Review",
      stage: "Literature",
      agentId: "search-planning",
      artifacts: makeClaim().artifacts,
      operationId: claimed.run.operationId,
      workerId: "worker-b",
      reason: "Retry after transient provider timeout",
    });
    expect(resumed.run.state).toBe("Claimed");
    expect(resumed.run.attempt).toBe(2);

    const completed = await executor.complete({
      projectId: "proj-orch-1",
      actorUid: "coauthor-1",
      operationId: resumed.run.operationId,
      leaseToken: resumed.leaseToken,
      workerId: "worker-b",
      outputArtifactId: "strategy-resumed-001",
    });
    expect(completed.state).toBe("Completed");
    expect(completed.auditTrail.map((e) => e.type)).toEqual(["CLAIMED", "FAILED", "RESUMED", "COMPLETED"]);
  });

  it("enforces cancellation authorization, audited reason, terminal immutability, and prohibits self-approval", async () => {
    const store = new WorkflowStoreFixture();
    const executor = new DurableWorkflowExecutor(store, undefined, () => 200_000, () => "lease-cancel");

    const claimed = await executor.claim(makeClaim());
    if (claimed.outcome !== "claimed") throw new Error("expected claimed");

    // Self-approval payload is strictly prohibited
    await expect(
      executor.complete({
        projectId: "proj-orch-1",
        actorUid: "coauthor-1",
        operationId: claimed.run.operationId,
        leaseToken: claimed.leaseToken,
        workerId: "worker-a",
        outputArtifactId: "bad-self-approved",
        outputPayload: { status: "Approved", isApproved: true },
      }),
    ).rejects.toMatchObject({ code: "SELF_APPROVAL_PROHIBITED" });

    // Unrelated Co-author cannot cancel another actor's run; short reason rejected
    await expect(
      executor.cancel({
        projectId: "proj-orch-1",
        actor: { uid: "coauthor-2", role: "Co-author" },
        project: makeProject(),
        operationId: claimed.run.operationId,
        reason: "Attempted unauthorized cancellation",
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED_SCOPE" });
    await expect(
      executor.cancel({
        projectId: "proj-orch-1",
        actor: { uid: "owner-1", role: "Owner" },
        project: makeProject(),
        operationId: claimed.run.operationId,
        reason: "no",
      }),
    ).rejects.toMatchObject({ code: "INVALID_OPERATION_REQUEST" });

    // Project Owner cancels with audited reason
    const cancelled = await executor.cancel({
      projectId: "proj-orch-1",
      actor: { uid: "owner-1", role: "Owner" },
      project: makeProject(),
      operationId: claimed.run.operationId,
      reason: "Research question scope updated before proposal completion.",
    });
    expect(cancelled.state).toBe("Cancelled");
    expect(cancelled.cancelledByUid).toBe("owner-1");
    expect(cancelled.cancellationReason).toBe("Research question scope updated before proposal completion.");
    expect(cancelled.auditTrail.at(-1)?.type).toBe("CANCELLED");

    // Cancelled run cannot be completed, claimed, or resumed
    await expect(
      executor.complete({
        projectId: "proj-orch-1",
        actorUid: "coauthor-1",
        operationId: claimed.run.operationId,
        leaseToken: claimed.leaseToken,
        workerId: "worker-a",
        outputArtifactId: "late-after-cancel",
      }),
    ).rejects.toMatchObject({ code: "RUN_CANCELLED" });
    await expect(executor.claim(makeClaim())).rejects.toMatchObject({ code: "RUN_CANCELLED" });
  });

  it("wires search-strategy end-to-end with durable orchestration, idempotent replay, spend gate, and server-only Firestore rules", async () => {
    const model = "fixture/search-fast-v1";
    const pricing: AiPricingConfiguration = {
      version: "synthetic-r02a-price-v1",
      effectiveAt: "2026-12-24T00:00:00Z",
      entries: [{ provider: "openrouter", model, inputUsdPerMillionTokens: 1, outputUsdPerMillionTokens: 2 }],
    };
    const policy: OpenRouterSpendPolicy = {
      projectHardUsd: 1,
      actorHardUsd: 1,
      projectSoftUsd: 0.5,
      maximumLoopIterations: 3,
      reservationTtlSeconds: 60,
    };
    const candidateJson = JSON.stringify({
      concepts: [{ concept: "satellite soil moisture", synonyms: ["SMAP", "microwave radiometry"] }],
      controlledVocabularySuggestions: [{ scheme: "INSPEC", term: "Soil moisture" }],
      inclusionConcepts: ["semi-arid validation"],
      exclusionConcepts: ["synthetic-only benchmark"],
      ambiguities: ["Confirm temporal resolution requirement."],
    });
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(
        JSON.stringify({
          model,
          choices: [{ finish_reason: "stop", message: { content: candidateJson } }],
          usage: { prompt_tokens: 100, completion_tokens: 30, total_tokens: 130 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const spendFixture = new SpendFixture();
    const workflowStore = new WorkflowStoreFixture();
    const executor = new DurableWorkflowExecutor(workflowStore, undefined, () => 300_000, () => "lease-e2e");
    const spendGate = new DurableOpenRouterSpendGate(spendFixture, pricing, policy);
    const openRouter = new OpenRouterAiProvider("fixture-not-a-real-key", fetchMock);
    const getGateway = async (verifyOpenRouterInput?: OpenRouterTrustBinding["verifyInput"]) =>
      new AiGateway(
        createModelRouterFromEnv({ TEHQIQ_OPENROUTER_ENABLED: "true", TEHQIQ_OPENROUTER_MODEL_FAST: model }),
        new Map<string, AiProvider>([["openrouter", openRouter]]),
        new PrivacyAwareTaskRouter("Standard Cloud", [
          { providerId: "openrouter", location: "Cloud", available: true, models: { FAST: model, MAIN: "", REVIEW: "" } },
        ]),
        new AiBudgetGuard(pricing, { softLimitUsd: 5, hardLimitUsd: 10, maxProviderCallsPerRequest: 1, maxAgentLoopIterations: 3, minimumRemainingUsdByTier: {} }, new InMemoryAiBudgetStore()),
        async () => undefined,
        () => "2026-12-24T00:00:00.000Z",
        () => "trace-r02a",
        { spendGate, ...(verifyOpenRouterInput ? { verifyInput: verifyOpenRouterInput } : {}) },
      );

    const project = makeProject();
    const actor = { uid: "owner-1", email: "owner@example.test", role: "Owner" as const };
    const body = {
      researchQuestionId: "rq-1",
      providers: ["OpenAlex", "Crossref"],
      filters: { dateFrom: "2020-01-01", peerReviewedOnly: true, maxResultsPerProvider: 20 },
      idempotencyKey: "e2e-orch-op-01",
    };

    const first = await executeSearchStrategyServerRoute({
      projectId: "proj-orch-1",
      actor,
      project,
      body,
      getGateway,
      orchestrationExecutor: executor,
      workerId: "worker-e2e",
      now: () => "2026-12-24T00:00:00.000Z",
    });
    expect(first.orchestration).toMatchObject({
      state: "Completed",
      attempt: 1,
      replayed: false,
      approvalRequired: true,
      approvalState: "Pending Researcher Review",
    });
    expect(first.proposal.status).toBe("AI Suggested");
    expect(first.proposal.reviewState).toBe("Needs Researcher Review");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(spendFixture.project()).toMatchObject({ reservations: 1, providerCalls: 1, reservedNano: 0 });

    // Idempotent replay returns stored proposal without calling provider or spend gate a second time.
    const second = await executeSearchStrategyServerRoute({
      projectId: "proj-orch-1",
      actor,
      project,
      body,
      getGateway,
      orchestrationExecutor: executor,
      workerId: "worker-e2e-2",
    });
    expect(second.orchestration).toMatchObject({ state: "Completed", replayed: true, approvalRequired: true });
    expect(second.proposal.proposalId).toBe(first.proposal.proposalId);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(spendFixture.project()).toMatchObject({ reservations: 1, providerCalls: 1 });

    // Verify server-only Firestore rule protects durable orchestration collection.
    const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8");
    expect(rules).toMatch(/match \/workflowOrchestrationProjects\/\{document=\*\*\}[\s\S]*?allow read, write: if false;/);
  });
});
