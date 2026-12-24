import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { AiGateway, OpenRouterAiProvider, type AiGatewayLedgerEvent, type AiProvider, type OpenRouterTrustBinding } from "../server/aiGateway";
import { AiBudgetGuard, InMemoryAiBudgetStore, type AiPricingConfiguration } from "../server/aiBudgetGuard";
import { createModelRouterFromEnv } from "../server/modelRouter";
import { DurableOpenRouterSpendGate, type OpenRouterSpendPolicy } from "../server/openRouterSpendGate";
import { PrivacyAwareTaskRouter, type AiPrivacyMode } from "../server/privacyTaskRouter";
import {
  classifyOpenRouterSafeInput,
  deriveStableOpenRouterLoopId,
  deriveStableOpenRouterOperationId,
  executeSearchStrategyServerRoute,
  SearchStrategyRouteValidationError,
} from "../server/openRouterInputClassifier";
import { validateSearchStrategyRouteRequest } from "../server/apiSchemas";
import { SpendFixture } from "./openRouterSpendFixture";

const MODEL = "fixture/search-fast-v1";
const PRICING: AiPricingConfiguration = {
  version: "synthetic-r01c-price-v1",
  effectiveAt: "2026-12-24T00:00:00Z",
  entries: [
    { provider: "openrouter", model: MODEL, inputUsdPerMillionTokens: 1, outputUsdPerMillionTokens: 2 },
    { provider: "gemini", model: "gemini-3.6-flash", inputUsdPerMillionTokens: 0.5, outputUsdPerMillionTokens: 1 },
    { provider: "local-general-llm", model: "local-fast", inputUsdPerMillionTokens: 0, outputUsdPerMillionTokens: 0 },
  ],
};
const POLICY: OpenRouterSpendPolicy = {
  projectHardUsd: 1,
  actorHardUsd: 1,
  projectSoftUsd: 0.5,
  maximumLoopIterations: 2,
  reservationTtlSeconds: 60,
};

const VALID_CANDIDATE = {
  concepts: [{ concept: "soil moisture sensing", synonyms: ["volumetric water content", "dielectric probe"] }],
  controlledVocabularySuggestions: [{ scheme: "CAB Thesaurus", term: "Soil water content" }],
  inclusionConcepts: ["field calibration"],
  exclusionConcepts: ["laboratory-only simulation"],
  ambiguities: ["Clarify whether remote-sensing proxies are in scope."],
};
const CANDIDATE_JSON = JSON.stringify(VALID_CANDIDATE);

const openRouterResponse = () =>
  new Response(
    JSON.stringify({
      model: MODEL,
      choices: [{ finish_reason: "stop", message: { content: CANDIDATE_JSON } }],
      usage: { prompt_tokens: 120, completion_tokens: 40, total_tokens: 160 },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );

function persistedProject(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "proj-safe-1",
    isDemoProject: false,
    ownerUid: "owner-1",
    members: { "owner-1": "Owner", "coauthor-1": "Co-author" },
    discipline: "Environmental Engineering",
    projectType: "Systematic review",
    dataSensitivity: "Internal",
    researchQuestions: [
      {
        id: "rq-approved-1",
        question: "How accurate are low-cost capacitive soil moisture sensors across clay and sandy loam soils?",
        type: "Primary",
        finerScore: { feasible: 4, interesting: 4, novel: 4, ethical: 5, relevant: 5, totalScore: 22 },
        hypotheses: [],
        isApproved: true,
        approvalDate: "2026-12-20T10:00:00.000Z",
      },
      {
        id: "rq-draft-2",
        question: "Unapproved draft question",
        type: "Secondary",
        finerScore: { feasible: null, interesting: null, novel: null, ethical: null, relevant: null, totalScore: null },
        hypotheses: [],
        isApproved: false,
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

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    researchQuestionId: "rq-approved-1",
    providers: ["OpenAlex", "Crossref"],
    filters: { dateFrom: "2020-01-01", peerReviewedOnly: true, maxResultsPerProvider: 25 },
    idempotencyKey: "search-op-0001",
    ...overrides,
  };
}

function createRouteHarness(opts: {
  openRouterEnabled?: boolean;
  privacyMode?: AiPrivacyMode;
  localAvailable?: boolean;
  fetchImpl?: typeof fetch;
  durable?: SpendFixture;
} = {}) {
  const events: AiGatewayLedgerEvent[] = [];
  const fetchMock = opts.fetchImpl || vi.fn().mockImplementation(async () => openRouterResponse());
  const gemini = { id: "gemini", generate: vi.fn().mockResolvedValue({ text: CANDIDATE_JSON, modelVersion: "gemini-3.6-flash", usage: { promptTokens: 90, outputTokens: 30, totalTokens: 120 } }) } satisfies AiProvider;
  const local = { id: "local-general-llm", generate: vi.fn().mockResolvedValue({ text: CANDIDATE_JSON, modelVersion: "local-fast", usage: { promptTokens: 80, outputTokens: 25, totalTokens: 105 } }) } satisfies AiProvider;
  const openRouter = new OpenRouterAiProvider("fixture-not-a-real-key", fetchMock);
  const durable = opts.durable || new SpendFixture();
  const memoryStore = new InMemoryAiBudgetStore();
  const spendGate = new DurableOpenRouterSpendGate(durable, PRICING, POLICY);
  const env = opts.openRouterEnabled !== false
    ? { TEHQIQ_OPENROUTER_ENABLED: "true", TEHQIQ_OPENROUTER_MODEL_FAST: MODEL }
    : { TEHQIQ_OPENROUTER_ENABLED: "false" };

  const getGateway = async (verifyOpenRouterInput?: OpenRouterTrustBinding["verifyInput"]) =>
    new AiGateway(
      createModelRouterFromEnv(env),
      new Map<string, AiProvider>([
        ["openrouter", openRouter],
        ["gemini", gemini],
        ...(opts.localAvailable ? [["local-general-llm", local] as [string, AiProvider]] : []),
      ]),
      new PrivacyAwareTaskRouter(opts.privacyMode || "Standard Cloud", [
        { providerId: "openrouter", location: "Cloud", available: opts.openRouterEnabled !== false, models: { FAST: MODEL, MAIN: "", REVIEW: "" } },
        { providerId: "gemini", location: "Cloud", available: true, models: { FAST: "gemini-3.6-flash", MAIN: "gemini-3.6-flash", REVIEW: "gemini-3.6-flash" } },
        { providerId: "local-general-llm", location: "Local", available: Boolean(opts.localAvailable), models: { FAST: "local-fast", MAIN: "local-fast", REVIEW: "local-fast" } },
      ]),
      new AiBudgetGuard(PRICING, { softLimitUsd: 5, hardLimitUsd: 10, maxProviderCallsPerRequest: 2, maxAgentLoopIterations: 3, minimumRemainingUsdByTier: {} }, memoryStore),
      async (event) => { events.push(event); },
      () => "2026-12-24T00:00:00.000Z",
      () => "trace-r01c",
      opts.openRouterEnabled !== false ? { spendGate, ...(verifyOpenRouterInput ? { verifyInput: verifyOpenRouterInput } : {}) } : undefined,
    );

  return { getGateway, fetchMock, gemini, local, durable, events };
}

describe("R01c trusted server safe-input classification and stable operation identity", () => {
  it("classifies persisted approved Public/Internal research questions and tightens sensitivity to the stricter artifact label", async () => {
    const publicProject = persistedProject({ dataSensitivity: "Public" });
    const pub = classifyOpenRouterSafeInput({
      projectId: "proj-safe-1", actorUid: "owner-1", agentId: "search-planning", project: publicProject,
      sources: [{ kind: "persisted-approved-research-question", researchQuestionId: "rq-approved-1" }],
      includesRawUploads: false, idempotencyKey: "stable-key-01",
    });
    expect(pub.eligible).toBe(true);
    if (!pub.eligible) throw new Error("expected eligible");
    expect(pub.sensitivity).toBe("Public");
    expect(pub.includesRawUploads).toBe(false);
    expect(pub.operationId).toMatch(/^or-op:[a-f0-9]{48}$/);
    expect(pub.loopId).toMatch(/^or-loop:[a-f0-9]{32}$/);

    // Artifact-level Internal overrides project-level Public.
    const internalArtifactProject = persistedProject({
      dataSensitivity: "Public",
      researchQuestions: [{ ...(publicProject.researchQuestions as any[])[0], dataSensitivity: "Internal" }],
    });
    const tightened = classifyOpenRouterSafeInput({
      projectId: "proj-safe-1", actorUid: "owner-1", agentId: "search-planning", project: internalArtifactProject,
      sources: [{ kind: "persisted-approved-research-question", researchQuestionId: "rq-approved-1" }],
      includesRawUploads: false, idempotencyKey: "stable-key-01",
    });
    expect(tightened.eligible).toBe(true);
    if (tightened.eligible) expect(tightened.sensitivity).toBe("Internal");
  });

  it("derives deterministic project/actor-scoped operation and loop IDs without cross-actor or cross-project collisions", () => {
    const a1 = deriveStableOpenRouterOperationId({ projectId: "p1", actorUid: "u1", agentId: "search-planning", idempotencyKey: "same-key-001" });
    const a2 = deriveStableOpenRouterOperationId({ projectId: "p1", actorUid: "u1", agentId: "search-planning", idempotencyKey: "same-key-001" });
    const otherActor = deriveStableOpenRouterOperationId({ projectId: "p1", actorUid: "u2", agentId: "search-planning", idempotencyKey: "same-key-001" });
    const otherProject = deriveStableOpenRouterOperationId({ projectId: "p2", actorUid: "u1", agentId: "search-planning", idempotencyKey: "same-key-001" });
    expect(a1).toBe(a2);
    expect(a1).not.toBe(otherActor);
    expect(a1).not.toBe(otherProject);

    const l1 = deriveStableOpenRouterLoopId({ projectId: "p1", actorUid: "u1", agentId: "search-planning", artifactIds: ["rq-1", "rq-2"] });
    const l2 = deriveStableOpenRouterLoopId({ projectId: "p1", actorUid: "u1", agentId: "search-planning", artifactIds: ["rq-2", "rq-1"] });
    expect(l1).toBe(l2);
  });

  it("never marks arbitrary client free text, raw uploaded files, unknown sensitivity, or Confidential/Restricted data as Public/Internal", () => {
    const base = {
      projectId: "proj-safe-1", actorUid: "owner-1", agentId: "search-planning" as const, project: persistedProject(),
      sources: [{ kind: "persisted-approved-research-question" as const, researchQuestionId: "rq-approved-1" }],
      includesRawUploads: false, idempotencyKey: "stable-key-01",
    };

    const freeText = classifyOpenRouterSafeInput({ ...base, sources: [{ kind: "client-free-text", field: "prompt" }] });
    expect(freeText).toMatchObject({ eligible: false, reasonCode: "UNTRUSTED_INPUT_KIND", fallbackSensitivity: "Confidential" });

    const rawUploadFlag = classifyOpenRouterSafeInput({ ...base, includesRawUploads: true });
    expect(rawUploadFlag).toMatchObject({ eligible: false, reasonCode: "RAW_UPLOAD_BLOCKED" });

    const rawUploadSource = classifyOpenRouterSafeInput({ ...base, sources: [{ kind: "raw-upload", filename: "notes.pdf" }] });
    expect(rawUploadSource).toMatchObject({ eligible: false, reasonCode: "RAW_UPLOAD_BLOCKED" });

    for (const badSensitivity of [undefined, null, "", "Safe", "Low", 123]) {
      const unknown = classifyOpenRouterSafeInput({ ...base, project: persistedProject({ dataSensitivity: badSensitivity }) });
      expect(unknown).toMatchObject({ eligible: false, reasonCode: "UNKNOWN_DATA_SENSITIVITY", fallbackSensitivity: "Confidential" });
    }

    for (const blocked of ["Confidential", "Restricted"] as const) {
      const denied = classifyOpenRouterSafeInput({ ...base, project: persistedProject({ dataSensitivity: blocked }) });
      expect(denied).toMatchObject({ eligible: false, reasonCode: "SENSITIVITY_NOT_PERMITTED", fallbackSensitivity: blocked });

      const artifactDenied = classifyOpenRouterSafeInput({
        ...base,
        project: persistedProject({
          dataSensitivity: "Public",
          researchQuestions: [{ ...(persistedProject().researchQuestions as any[])[0], dataSensitivity: blocked }],
        }),
      });
      expect(artifactDenied).toMatchObject({ eligible: false, reasonCode: "SENSITIVITY_NOT_PERMITTED", fallbackSensitivity: blocked });
    }
  });

  it("denies unapproved/missing artifacts, raw-upload provenance, demo contamination, tampered integrity, non-scoped agents, and actor/project mismatches", () => {
    const base = {
      projectId: "proj-safe-1", actorUid: "owner-1", agentId: "search-planning" as const, project: persistedProject(),
      sources: [{ kind: "persisted-approved-research-question" as const, researchQuestionId: "rq-approved-1" }],
      includesRawUploads: false, idempotencyKey: "stable-key-01",
    };

    expect(classifyOpenRouterSafeInput({ ...base, sources: [{ kind: "persisted-approved-research-question", researchQuestionId: "rq-draft-2" }] })).toMatchObject({ eligible: false, reasonCode: "UNAPPROVED_OR_MISSING_ARTIFACT" });
    expect(classifyOpenRouterSafeInput({ ...base, sources: [{ kind: "persisted-approved-research-question", researchQuestionId: "does-not-exist" }] })).toMatchObject({ eligible: false, reasonCode: "UNAPPROVED_OR_MISSING_ARTIFACT" });

    const uploadedArtifact = persistedProject({
      researchArtifacts: [{ id: "rq-approved-1", artifactType: "Uploaded Document", provenance: { origin: "Researcher Upload" }, approvalState: "Approved" }],
    });
    expect(classifyOpenRouterSafeInput({ ...base, project: uploadedArtifact })).toMatchObject({ eligible: false, reasonCode: "RAW_UPLOAD_BLOCKED" });

    const demoInReal = persistedProject({
      researchQuestions: [{ ...(persistedProject().researchQuestions as any[])[0], isSynthetic: true }],
    });
    expect(classifyOpenRouterSafeInput({ ...base, project: demoInReal })).toMatchObject({ eligible: false, reasonCode: "DEMO_CONTAMINATION" });

    const tamperedIntegrity = persistedProject({
      trustedTransitionIntegrity: { revision: 1, digest: "0".repeat(64), lastTransitionId: "t1", updatedAt: "2026-12-24T00:00:00Z", trustedServerCreated: true },
    });
    expect(classifyOpenRouterSafeInput({ ...base, project: tamperedIntegrity })).toMatchObject({ eligible: false, reasonCode: "PROJECT_INTEGRITY_INVALID" });

    for (const agentId of ["research-intake", "section-writer", "peer-review", "methodology-design"] as const) {
      expect(classifyOpenRouterSafeInput({ ...base, agentId })).toMatchObject({ eligible: false, reasonCode: "AGENT_NOT_SCOPED_FOR_OPENROUTER" });
    }

    expect(classifyOpenRouterSafeInput({ ...base, actorUid: "outsider-9" })).toMatchObject({ eligible: false, reasonCode: "ACTOR_OR_PROJECT_MISMATCH" });
    expect(classifyOpenRouterSafeInput({ ...base, projectId: "wrong-project" })).toMatchObject({ eligible: false, reasonCode: "ACTOR_OR_PROJECT_MISMATCH" });
    expect(classifyOpenRouterSafeInput({ ...base, idempotencyKey: "short" })).toMatchObject({ eligible: false, reasonCode: "INVALID_OPERATION_IDENTITY" });
  });

  it("rejects verifyInput callback mismatches on projectId, actorUid, sensitivity, or digest", async () => {
    const classified = classifyOpenRouterSafeInput({
      projectId: "proj-safe-1", actorUid: "owner-1", agentId: "search-planning", project: persistedProject(),
      sources: [{ kind: "persisted-approved-research-question", researchQuestionId: "rq-approved-1" }],
      includesRawUploads: false, idempotencyKey: "stable-key-01",
    });
    if (!classified.eligible) throw new Error("expected eligible");
    const validDigest = "a".repeat(64);
    expect(await classified.verifyInput({ projectId: "proj-safe-1", actorUid: "owner-1", requestDigest: validDigest, sensitivity: "Internal" })).toMatchObject({
      operationId: classified.operationId, source: "TrustedServer", includesRawUploads: false, sensitivity: "Internal",
    });
    expect(await classified.verifyInput({ projectId: "other-proj", actorUid: "owner-1", requestDigest: validDigest, sensitivity: "Internal" })).toBeNull();
    expect(await classified.verifyInput({ projectId: "proj-safe-1", actorUid: "other-actor", requestDigest: validDigest, sensitivity: "Internal" })).toBeNull();
    expect(await classified.verifyInput({ projectId: "proj-safe-1", actorUid: "owner-1", requestDigest: validDigest, sensitivity: "Public" })).toBeNull();
    expect(await classified.verifyInput({ projectId: "proj-safe-1", actorUid: "owner-1", requestDigest: "not-a-sha256", sensitivity: "Internal" })).toBeNull();
  });

  it("executes safely scoped search-strategy through OpenRouter + durable spend gate, blocks replay/mutation, and enforces persistent loop limit", async () => {
    const harness = createRouteHarness({ openRouterEnabled: true });
    const project = persistedProject({ dataSensitivity: "Internal" });
    const actor = { uid: "owner-1", email: "owner@example.test", role: "Owner" as const };

    const first = await executeSearchStrategyServerRoute({
      projectId: "proj-safe-1", actor, project, body: validBody({ idempotencyKey: "op-stable-001" }),
      getGateway: harness.getGateway, now: () => "2026-12-24T00:00:00.000Z",
    });
    expect(first.status).toBe("completed");
    expect(first.classification.openRouterEligible).toBe(true);
    expect(first.classification.sensitivity).toBe("Internal");
    expect(first.proposal.status).toBe("AI Suggested");
    expect(first.proposal.reviewState).toBe("Needs Researcher Review");
    expect(first.proposal.executionPerformed).toBe(false);
    expect(first.proposal.createdSourceIds).toEqual([]);
    expect(first.aiGateway.provider).toBe("openrouter");
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
    expect(harness.durable.project()).toMatchObject({ reservations: 1, providerCalls: 1, reservedNano: 0 });

    // Exact replay with same idempotencyKey -> blocked before provider.
    await expect(
      executeSearchStrategyServerRoute({
        projectId: "proj-safe-1", actor, project, body: validBody({ idempotencyKey: "op-stable-001" }),
        getGateway: harness.getGateway,
      }),
    ).rejects.toMatchObject({ code: "BROKER_OPERATION_REPLAY" });
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);

    // Same idempotencyKey with mutated providers -> identity conflict blocked before provider.
    await expect(
      executeSearchStrategyServerRoute({
        projectId: "proj-safe-1", actor, project, body: validBody({ idempotencyKey: "op-stable-001", providers: ["PubMed"] }),
        getGateway: harness.getGateway,
      }),
    ).rejects.toMatchObject({ code: "BROKER_OPERATION_REPLAY" });
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);

    // Second distinct operation on same artifact succeeds (loop count = 2); third hits durable loop limit (max = 2).
    await executeSearchStrategyServerRoute({
      projectId: "proj-safe-1", actor, project, body: validBody({ idempotencyKey: "op-stable-002" }),
      getGateway: harness.getGateway,
    });
    expect(harness.fetchMock).toHaveBeenCalledTimes(2);
    await expect(
      executeSearchStrategyServerRoute({
        projectId: "proj-safe-1", actor, project, body: validBody({ idempotencyKey: "op-stable-003" }),
        getGateway: harness.getGateway,
      }),
    ).rejects.toMatchObject({ code: "AGENT_LOOP_LIMIT_REACHED" });
    expect(harness.fetchMock).toHaveBeenCalledTimes(2);
  });

  it("blocks OpenRouter when project sensitivity is unknown or Confidential, while preserving Gemini and Local-Only behavior", async () => {
    const actor = { uid: "owner-1", email: "owner@example.test", role: "Owner" as const };
    const unclassified = persistedProject({ dataSensitivity: undefined });

    // When OpenRouter is enabled for FAST tier, unclassified project MUST fail closed (no OpenRouter call, no Gemini substitution).
    const openRouterHarness = createRouteHarness({ openRouterEnabled: true });
    await expect(
      executeSearchStrategyServerRoute({ projectId: "proj-safe-1", actor, project: unclassified, body: validBody(), getGateway: openRouterHarness.getGateway }),
    ).rejects.toMatchObject({ code: "PRIVACY_MODE_BLOCKED" });
    expect(openRouterHarness.fetchMock).not.toHaveBeenCalled();
    expect(openRouterHarness.gemini.generate).not.toHaveBeenCalled();
    expect(openRouterHarness.durable.records()).toEqual([]);

    // When OpenRouter is disabled (default), Gemini behavior is preserved with fail-closed Confidential sensitivity.
    const geminiHarness = createRouteHarness({ openRouterEnabled: false });
    const geminiResult = await executeSearchStrategyServerRoute({
      projectId: "proj-safe-1", actor, project: unclassified, body: validBody(), getGateway: geminiHarness.getGateway,
    });
    expect(geminiResult.aiGateway.provider).toBe("gemini");
    expect(geminiResult.classification).toMatchObject({ openRouterEligible: false, sensitivity: "Confidential", reasonCode: "UNKNOWN_DATA_SENSITIVITY" });
    expect(geminiHarness.fetchMock).not.toHaveBeenCalled();

    // Local-Only privacy mode preserves local-general-llm routing and never touches OpenRouter.
    const localHarness = createRouteHarness({ openRouterEnabled: true, privacyMode: "Local-Only", localAvailable: true });
    const localResult = await executeSearchStrategyServerRoute({
      projectId: "proj-safe-1", actor, project: persistedProject({ dataSensitivity: "Internal" }), body: validBody(), getGateway: localHarness.getGateway,
    });
    expect(localResult.aiGateway.provider).toBe("local-general-llm");
    expect(localHarness.fetchMock).not.toHaveBeenCalled();
  });

  it("rejects arbitrary client free text, forged sensitivity/operationId fields, and unapproved questions at the route boundary", async () => {
    for (const badBody of [
      validBody({ researchQuestion: "Injected client free text" }),
      validBody({ sensitivity: "Public" }),
      validBody({ operationId: "forged-op-id" }),
      validBody({ existingKeywords: ["arbitrary free text"] }),
      validBody({ filters: { publicationTypes: ["arbitrary free text"] } }),
      validBody({ idempotencyKey: "bad key with spaces" }),
    ]) {
      expect(validateSearchStrategyRouteRequest(badBody).valid).toBe(false);
    }

    const harness = createRouteHarness({ openRouterEnabled: true });
    const actor = { uid: "owner-1", email: "owner@example.test", role: "Owner" as const };
    await expect(
      executeSearchStrategyServerRoute({
        projectId: "proj-safe-1", actor, project: persistedProject(), body: validBody({ researchQuestion: "forged" }),
        getGateway: harness.getGateway,
      }),
    ).rejects.toBeInstanceOf(SearchStrategyRouteValidationError);
    await expect(
      executeSearchStrategyServerRoute({
        projectId: "proj-safe-1", actor, project: persistedProject(), body: validBody({ researchQuestionId: "rq-draft-2" }),
        getGateway: harness.getGateway,
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(harness.fetchMock).not.toHaveBeenCalled();
    expect(harness.gemini.generate).not.toHaveBeenCalled();
  });

  it("keeps all legacy /api/gemini/* routes Confidential without OpenRouter verifyInput and protects dataSensitivity in firestore.rules", () => {
    const server = readFileSync(resolve(process.cwd(), "server.ts"), "utf8");
    const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8");

    expect(server).toContain('app.post("/api/projects/:projectId/agents/search-strategy", protectedProjectRoute(PROJECT_WRITER_ROLES, 64 * 1024)');
    expect(server).toContain("Use governed literature proposal with exact saved Public question and explicit model-processing consent.");
    expect(server).toContain('permittedProviders: ["local-general-llm"], preferredTier');
    // Existing routes call getAiGateway(...) with only 1 argument (no verifyOpenRouterInput) and default Confidential privacy.
    expect(server).toContain("Use exact saved local AI intake proposal workflow.");
    expect(server).toContain("Use exact saved local methodology proposal and separate human adoption workflow.");
    expect(server).toContain('sensitivity: AiTaskPrivacyDeclaration["sensitivity"] = "Confidential"');
    expect(rules).toContain("request.resource.data.get('dataSensitivity', null) == resource.data.get('dataSensitivity', null)");
  });
});
