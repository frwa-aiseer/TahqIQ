import {gatewayBinding} from "./governedAiDisposition";
import { createHash } from "node:crypto";
import type { ProjectRole, ProjectState, ResearchQuestionItem } from "../types";
import { runSearchStrategyAgent, validateSearchStrategyCandidate, type SearchStrategyAgentInput, type SearchStrategyProposal } from "../lib/searchStrategyAgent";
import type { AgentId } from "./agentRegistry";
import type { AiGateway, AiGatewayActor, AiGatewayArtifactRef, AiGatewayResult, OpenRouterTrustBinding } from "./aiGateway";
import { validateSearchStrategyRouteRequest, type SearchStrategyRouteRequest } from "./apiSchemas";
import {
  digestWorkflowPayload,
  resolveSearchWorkflowKind,
  WorkflowOrchestrationError,
  type DurableWorkflowExecutor,
  type DurableWorkflowRunState,
  type WorkflowTransaction,
} from "./durableWorkflowOrchestrator";
import type { AiTaskSensitivity } from "./privacyTaskRouter";
import { validateTrustedTransitionIntegrity } from "./trustedTransitions";

export const SAFE_OPENROUTER_AGENTS: readonly AgentId[] = Object.freeze(["search-planning"]);

const VALID_SENSITIVITIES: readonly AiTaskSensitivity[] = ["Public", "Internal", "Confidential", "Restricted"];
const SENSITIVITY_RANK: Record<AiTaskSensitivity, number> = { Public: 0, Internal: 1, Confidential: 2, Restricted: 3 };
const SAFE_IDEMPOTENCY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const RAW_UPLOAD_ARTIFACT_TYPES = new Set(["Uploaded Document", "Dataset", "fullTextChunks", "rawUpload"]);

export type OpenRouterInputSourceDescriptor =
  | { kind: "persisted-approved-research-question"; researchQuestionId: string }
  | { kind: "client-free-text"; field?: string }
  | { kind: "raw-upload"; filename?: string };

export type OpenRouterClassificationDenialCode =
  | "AGENT_NOT_SCOPED_FOR_OPENROUTER"
  | "ACTOR_OR_PROJECT_MISMATCH"
  | "PROJECT_INTEGRITY_INVALID"
  | "UNTRUSTED_INPUT_KIND"
  | "RAW_UPLOAD_BLOCKED"
  | "UNKNOWN_DATA_SENSITIVITY"
  | "SENSITIVITY_NOT_PERMITTED"
  | "UNAPPROVED_OR_MISSING_ARTIFACT"
  | "DEMO_CONTAMINATION"
  | "INVALID_OPERATION_IDENTITY";

export interface OpenRouterClassificationRequest {
  projectId: string;
  actorUid: string;
  agentId: AgentId;
  project: Record<string, unknown>;
  sources: readonly OpenRouterInputSourceDescriptor[];
  includesRawUploads: boolean;
  idempotencyKey: string;
}

export interface OpenRouterSafeClassificationApproved {
  eligible: true;
  sensitivity: "Public" | "Internal";
  includesRawUploads: false;
  operationId: string;
  loopId: string;
  artifactDigest: string;
  artifactIds: string[];
  question: ResearchQuestionItem;
  field: string;
  studyType: string;
  verifyInput: NonNullable<OpenRouterTrustBinding["verifyInput"]>;
}

export interface OpenRouterSafeClassificationDenied {
  eligible: false;
  reasonCode: OpenRouterClassificationDenialCode;
  reason: string;
  fallbackSensitivity: "Confidential" | "Restricted";
}

export type OpenRouterSafeClassification =
  | OpenRouterSafeClassificationApproved
  | OpenRouterSafeClassificationDenied;

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function isBoundedText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max;
}

function parseExactSensitivity(value: unknown): AiTaskSensitivity | null {
  return typeof value === "string" && VALID_SENSITIVITIES.includes(value as AiTaskSensitivity)
    ? (value as AiTaskSensitivity)
    : null;
}

function hasProjectMembership(project: Record<string, unknown>, actorUid: string): boolean {
  if (!isBoundedText(actorUid, 200)) return false;
  if (project.ownerUid === actorUid) return true;
  const members = project.members;
  if (!members || typeof members !== "object" || Array.isArray(members)) return false;
  const role = (members as Record<string, unknown>)[actorUid];
  return typeof role === "string" && role.trim().length > 0;
}

/** Deterministic server-minted operation identity scoped to verified project, actor, agent, and idempotency key. */
export function deriveStableOpenRouterOperationId(input: {
  projectId: string;
  actorUid: string;
  agentId: AgentId;
  idempotencyKey: string;
}): string {
  if (!isBoundedText(input.projectId, 200) || !isBoundedText(input.actorUid, 200) || !SAFE_IDEMPOTENCY_PATTERN.test(input.idempotencyKey)) {
    throw new Error("Stable OpenRouter operation identity requires valid projectId, actorUid, and idempotencyKey.");
  }
  return `or-op:${sha256({
    v: "tehqiq-openrouter-op-v1",
    projectId: input.projectId,
    actorUid: input.actorUid,
    agentId: input.agentId,
    idempotencyKey: input.idempotencyKey,
  }).slice(0, 48)}`;
}

/** Deterministic loop identity scoped to verified project, actor, agent, and persisted artifact IDs (never Date.now()). */
export function deriveStableOpenRouterLoopId(input: {
  projectId: string;
  actorUid: string;
  agentId: AgentId;
  artifactIds: readonly string[];
}): string {
  const sortedIds = [...new Set(input.artifactIds.map((id) => id.trim()).filter(Boolean))].sort();
  if (!isBoundedText(input.projectId, 200) || !isBoundedText(input.actorUid, 200) || !sortedIds.length) {
    throw new Error("Stable OpenRouter loop identity requires valid projectId, actorUid, and artifactIds.");
  }
  return `or-loop:${sha256({
    v: "tehqiq-openrouter-loop-v1",
    projectId: input.projectId,
    actorUid: input.actorUid,
    agentId: input.agentId,
    artifactIds: sortedIds,
  }).slice(0, 32)}`;
}

function deny(
  reasonCode: OpenRouterClassificationDenialCode,
  reason: string,
  fallbackSensitivity: "Confidential" | "Restricted" = "Confidential",
): OpenRouterSafeClassificationDenied {
  return Object.freeze({ eligible: false, reasonCode, reason, fallbackSensitivity });
}

/**
 * Resolve and validate a persisted approved ResearchQuestionItem from the server-loaded project document.
 * Rejects missing, unapproved, undated, synthetic-in-real-project, or raw-upload-backed records.
 */
export function resolvePersistedApprovedResearchQuestion(
  project: Record<string, unknown>,
  researchQuestionId: string,
): { ok: true; question: ResearchQuestionItem; field: string; studyType: string } | { ok: false; code: OpenRouterClassificationDenialCode; reason: string } {
  if (!isBoundedText(researchQuestionId, 200)) {
    return { ok: false, code: "UNAPPROVED_OR_MISSING_ARTIFACT", reason: "A valid persisted researchQuestionId is required." };
  }
  if (!isBoundedText(project.discipline, 300) || !isBoundedText(project.projectType, 300)) {
    return { ok: false, code: "UNAPPROVED_OR_MISSING_ARTIFACT", reason: "Persisted project discipline and projectType are required." };
  }
  const questions = Array.isArray(project.researchQuestions) ? project.researchQuestions : [];
  const raw = questions.find((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && (item as Record<string, unknown>).id === researchQuestionId);
  if (!raw) {
    return { ok: false, code: "UNAPPROVED_OR_MISSING_ARTIFACT", reason: "Referenced research question does not exist in persisted project state." };
  }
  if (raw.isApproved !== true || !isBoundedText(raw.approvalDate, 100) || !isBoundedText(raw.question, 2000)) {
    return { ok: false, code: "UNAPPROVED_OR_MISSING_ARTIFACT", reason: "Referenced research question is not researcher-approved with persisted approval metadata." };
  }
  const isDemoProject = project.isDemoProject === true;
  if (!isDemoProject && (raw.isDemo === true || raw.isSynthetic === true)) {
    return { ok: false, code: "DEMO_CONTAMINATION", reason: "Synthetic or demo research question cannot be used in a real project." };
  }
  const artifacts = Array.isArray(project.researchArtifacts) ? project.researchArtifacts : [];
  const matchingArtifact = artifacts.find(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && (item as Record<string, unknown>).id === researchQuestionId,
  );
  if (matchingArtifact) {
    const provenance = matchingArtifact.provenance && typeof matchingArtifact.provenance === "object"
      ? (matchingArtifact.provenance as Record<string, unknown>)
      : null;
    if (RAW_UPLOAD_ARTIFACT_TYPES.has(String(matchingArtifact.artifactType || "")) || provenance?.origin === "Researcher Upload") {
      return { ok: false, code: "RAW_UPLOAD_BLOCKED", reason: "Uploaded file or dataset provenance cannot be classified safe for OpenRouter." };
    }
    if (matchingArtifact.approvalState === "Not Approved" || matchingArtifact.approvalState === "Rejected" || matchingArtifact.verificationState === "Rejected") {
      return { ok: false, code: "UNAPPROVED_OR_MISSING_ARTIFACT", reason: "Canonical artifact record is not approved." };
    }
    if (!isDemoProject && (matchingArtifact.isDemo === true || matchingArtifact.isSynthetic === true)) {
      return { ok: false, code: "DEMO_CONTAMINATION", reason: "Synthetic or demo canonical artifact cannot be used in a real project." };
    }
  }
  return {
    ok: true,
    question: raw as unknown as ResearchQuestionItem,
    field: project.discipline.trim(),
    studyType: project.projectType.trim(),
  };
}

/**
 * Trusted server safe-input classifier for OpenRouter.
 * Never marks arbitrary client free text, raw uploaded files, unknown sensitivity,
 * or Confidential/Restricted data as Public or Internal.
 */
export function classifyOpenRouterSafeInput(input: OpenRouterClassificationRequest): OpenRouterSafeClassification {
  if (input.includesRawUploads) {
    return deny("RAW_UPLOAD_BLOCKED", "Raw uploaded files are never eligible for OpenRouter.");
  }
  if (!SAFE_OPENROUTER_AGENTS.includes(input.agentId)) {
    return deny("AGENT_NOT_SCOPED_FOR_OPENROUTER", `Agent '${input.agentId}' is not scoped for trusted OpenRouter routing.`);
  }
  if (!input.sources.length) {
    return deny("UNTRUSTED_INPUT_KIND", "At least one persisted approved artifact is required.");
  }
  for (const source of input.sources) {
    if (source.kind === "raw-upload") {
      return deny("RAW_UPLOAD_BLOCKED", "Raw uploaded files are never eligible for OpenRouter.");
    }
    if (source.kind === "client-free-text") {
      return deny("UNTRUSTED_INPUT_KIND", "Arbitrary client free text is never classified Public or Internal for OpenRouter.");
    }
  }
  if (!isBoundedText(input.projectId, 200) || input.project.id !== input.projectId || !hasProjectMembership(input.project, input.actorUid)) {
    return deny("ACTOR_OR_PROJECT_MISMATCH", "Persisted project scope or actor membership could not be verified.");
  }
  if (!SAFE_IDEMPOTENCY_PATTERN.test(input.idempotencyKey)) {
    return deny("INVALID_OPERATION_IDENTITY", "A valid bounded idempotencyKey is required for stable OpenRouter operation identity.");
  }
  {
    const integrity = validateTrustedTransitionIntegrity(input.project as unknown as ProjectState);
    if (!integrity.valid) {
      return deny("PROJECT_INTEGRITY_INVALID", integrity.reason || "Persisted project trusted transition integrity check failed.");
    }
  }

  const projectSensitivity = parseExactSensitivity(input.project.dataSensitivity);
  if (!projectSensitivity) {
    return deny("UNKNOWN_DATA_SENSITIVITY", "Project dataSensitivity is missing or unrecognized; defaulting fail-closed.");
  }
  if (projectSensitivity === "Confidential" || projectSensitivity === "Restricted") {
    return deny("SENSITIVITY_NOT_PERMITTED", `Project dataSensitivity '${projectSensitivity}' is not permitted for OpenRouter.`, projectSensitivity);
  }

  const questionSource = input.sources.find((s) => s.kind === "persisted-approved-research-question");
  if (!questionSource || input.sources.length !== 1) {
    return deny("UNTRUSTED_INPUT_KIND", "Only a single persisted approved research question artifact is permitted for search-planning.");
  }
  const resolved = resolvePersistedApprovedResearchQuestion(input.project, questionSource.researchQuestionId);
  if (resolved.ok === false) {
    return deny(resolved.code, resolved.reason);
  }

  let effectiveSensitivity: "Public" | "Internal" = projectSensitivity;
  if (resolved.question.dataSensitivity !== undefined) {
    const artifactSensitivity = parseExactSensitivity(resolved.question.dataSensitivity);
    if (!artifactSensitivity) {
      return deny("UNKNOWN_DATA_SENSITIVITY", "Artifact dataSensitivity is invalid; failing closed.");
    }
    if (artifactSensitivity === "Confidential" || artifactSensitivity === "Restricted") {
      return deny("SENSITIVITY_NOT_PERMITTED", `Artifact dataSensitivity '${artifactSensitivity}' is not permitted for OpenRouter.`, artifactSensitivity);
    }
    if (SENSITIVITY_RANK[artifactSensitivity] > SENSITIVITY_RANK[effectiveSensitivity]) {
      effectiveSensitivity = artifactSensitivity;
    }
  }

  const artifactIds = [`research-question:${resolved.question.id}`];
  const operationId = deriveStableOpenRouterOperationId({
    projectId: input.projectId,
    actorUid: input.actorUid,
    agentId: input.agentId,
    idempotencyKey: input.idempotencyKey,
  });
  const loopId = deriveStableOpenRouterLoopId({
    projectId: input.projectId,
    actorUid: input.actorUid,
    agentId: input.agentId,
    artifactIds,
  });
  const artifactDigest = sha256({
    projectId: input.projectId,
    questionId: resolved.question.id,
    question: resolved.question.question.trim(),
    approvalDate: resolved.question.approvalDate,
    field: resolved.field,
    studyType: resolved.studyType,
    sensitivity: effectiveSensitivity,
  });

  const verifyInput: NonNullable<OpenRouterTrustBinding["verifyInput"]> = async (check) => {
    if (
      check.projectId !== input.projectId ||
      check.actorUid !== input.actorUid ||
      check.sensitivity !== effectiveSensitivity ||
      !/^[a-f0-9]{64}$/.test(check.requestDigest)
    ) {
      return null;
    }
    return {
      operationId,
      projectId: input.projectId,
      actorUid: input.actorUid,
      requestDigest: check.requestDigest,
      sensitivity: effectiveSensitivity,
      includesRawUploads: false,
      source: "TrustedServer",
    };
  };

  return Object.freeze({
    eligible: true,
    sensitivity: effectiveSensitivity,
    includesRawUploads: false,
    operationId,
    loopId,
    artifactDigest,
    artifactIds,
    question: resolved.question,
    field: resolved.field,
    studyType: resolved.studyType,
    verifyInput,
  });
}

export const SEARCH_STRATEGY_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    concepts: {
      type: "ARRAY",
      minItems: 1,
      maxItems: 4,
      items: {
        type: "OBJECT",
        properties: {
          concept: { type: "STRING" },
          synonyms: { type: "ARRAY", maxItems: 5, items: { type: "STRING" } },
        },
        required: ["concept", "synonyms"],
      },
    },
    controlledVocabularySuggestions: {
      type: "ARRAY",
      maxItems: 4,
      items: {
        type: "OBJECT",
        properties: {
          scheme: { type: "STRING" },
          term: { type: "STRING" },
        },
        required: ["scheme", "term"],
      },
    },
    inclusionConcepts: { type: "ARRAY", maxItems: 6, items: { type: "STRING" } },
    exclusionConcepts: { type: "ARRAY", maxItems: 6, items: { type: "STRING" } },
    ambiguities: { type: "ARRAY", maxItems: 4, items: { type: "STRING" } },
  },
  required: ["concepts", "controlledVocabularySuggestions", "inclusionConcepts", "exclusionConcepts", "ambiguities"],
} as const;

export interface SearchStrategyServerRouteResult {
  status: "completed";
  proposal: SearchStrategyProposal;
  aiGateway?: AiGatewayResult<ReturnType<typeof validateSearchStrategyCandidate>>;
  classification: {
    openRouterEligible: boolean;
    sensitivity: AiTaskSensitivity;
    reasonCode?: OpenRouterClassificationDenialCode;
    operationId?: string;
  };
  orchestration?: {
    operationId: string;
    state: DurableWorkflowRunState;
    attempt: number;
    replayed: boolean;
    approvalRequired: true;
    approvalState: "Pending Researcher Review";
  };
}

export class SearchStrategyRouteValidationError extends Error {
  constructor(message: string, readonly statusCode: 400 | 403, readonly errors?: string[]) {
    super(message);
  }
}

/**
 * Safely scoped server workflow for `search-planning`.
 * Reads ONLY persisted approved research-question provenance from the server-loaded project,
 * rejects arbitrary client free text, wires OpenRouter trusted verification ONLY when exact
 * Public/Internal classification succeeds, and preserves Gemini/local behavior otherwise.
 */
export async function executeSearchStrategyServerRoute(params: {
  projectId: string;
  actor: AiGatewayActor;
  project: Record<string, unknown>;
  body: unknown;
  maxOutputTokens?: number;
  getGateway: (verifyOpenRouterInput?: OpenRouterTrustBinding["verifyInput"]) => Promise<AiGateway>;
  orchestrationExecutor?: DurableWorkflowExecutor;
  /** When true (production server route), fails closed if no durable orchestration store is configured. */
  requireOrchestration?: boolean;
  verifyPersistedPrerequisites?: (tx: WorkflowTransaction) => Promise<void>;
  workerId?: string;
  now?: () => string;
}): Promise<SearchStrategyServerRouteResult> {
  const parsed = validateSearchStrategyRouteRequest(params.body);
  if (!parsed.valid) {
    throw new SearchStrategyRouteValidationError("Request validation failed.", 400, parsed.errors);
  }
  const reqBody: SearchStrategyRouteRequest = parsed.value;

  {
    const integrity = validateTrustedTransitionIntegrity(params.project as unknown as ProjectState);
    if (!integrity.valid) {
      throw new SearchStrategyRouteValidationError(integrity.reason || "Persisted project integrity check failed.", 403);
    }
  }

  const resolvedQuestion = resolvePersistedApprovedResearchQuestion(params.project, reqBody.researchQuestionId);
  if (resolvedQuestion.ok === false) {
    throw new SearchStrategyRouteValidationError(resolvedQuestion.reason, 403);
  }

  const classification = classifyOpenRouterSafeInput({
    projectId: params.projectId,
    actorUid: params.actor.uid,
    agentId: "search-planning",
    project: params.project,
    sources: [{ kind: "persisted-approved-research-question", researchQuestionId: reqBody.researchQuestionId }],
    includesRawUploads: false,
    idempotencyKey: reqBody.idempotencyKey,
  });

  const sensitivity: AiTaskSensitivity = classification.eligible === true
    ? classification.sensitivity
    : (classification as OpenRouterSafeClassificationDenied).fallbackSensitivity;
  const loopId = classification.eligible === true
    ? classification.loopId
    : deriveStableOpenRouterLoopId({
        projectId: params.projectId,
        actorUid: params.actor.uid,
        agentId: "search-planning",
        artifactIds: [`research-question:${resolvedQuestion.question.id}`],
      });

  const runProposal = async () => {
    const gateway = await params.getGateway(classification.eligible ? classification.verifyInput : undefined);

    const systemInstruction = [
      "You are TehqIQ's registered search-planning agent.",
      "Propose structured literature search concepts, synonyms, unverified controlled-vocabulary suggestions, screening inclusion/exclusion concepts, and ambiguities.",
      "Use ONLY the supplied persisted approved research question, discipline, study type, providers, and structured filters.",
      "Return no more than FOUR concept objects. For an exposure/intervention review, return ONLY population, exposure/intervention, and essential context if required. The compiler joins groups with AND and synonyms within a group with OR.",
      "Do not make every outcome a separate AND group or repeat the intervention/exposure in multiple groups. Distinct alternative outcomes, comparators and study-design requirements are normally screening criteria, not mandatory search blocks; if an outcome block is essential, group alternatives with OR.",
      "Use compact terms (at most five synonyms per concept, four vocabulary suggestions, six inclusion and six exclusion criteria, four ambiguities). Keep every term short. A narrow search can miss relevant studies; never imply comprehensiveness.",
      "NEVER invent citations, DOIs, retrieved records, or claim that a search was executed.",
      "Output strictly valid JSON matching the required schema.",
    ].join("\n");

    const agentInput: SearchStrategyAgentInput = {
      projectId: params.projectId,
      researchQuestion: resolvedQuestion.question.question.trim(),
      field: resolvedQuestion.field,
      studyType: resolvedQuestion.studyType,
      existingKeywords: [],
      providers: reqBody.providers,
      filters: reqBody.filters,
    };

    const userMessage = `Persisted approved search-planning input:\n${JSON.stringify({
      researchQuestionId: resolvedQuestion.question.id,
      researchQuestion: agentInput.researchQuestion,
      field: agentInput.field,
      studyType: agentInput.studyType,
      providers: agentInput.providers,
      filters: agentInput.filters,
    })}`;

    const inputArtifacts: AiGatewayArtifactRef[] = [
      { id: `research-question:${resolvedQuestion.question.id}`, type: "approvedResearchQuestion" },
      { id: `search-constraints:${agentInput.providers.join(",")}`, type: "searchConstraints" },
    ];

    const maxOutputTokens = Math.max(1, params.maxOutputTokens ?? 4096);
    const gatewayResult = await gateway.execute({
      projectId: params.projectId,
      actor: params.actor,
      agentId: "search-planning",
      promptVersion: "search-planning-recall-v4",
      responseSchemaId: "SearchStrategyCandidate-v1",
      responseSchema: SEARCH_STRATEGY_RESPONSE_SCHEMA,
      systemInstruction,
      contents: userMessage,
      inputArtifacts,
      temperature: 0.1,
      privacy: {
        sensitivity,
        includesRawUploads: false,
        permittedProviders: ["gemini", "openrouter", "local-general-llm"],
        preferredTier: "FAST",
      },
      budget: {
        estimatedInputTokens: Math.max(1, Math.ceil(`${systemInstruction}\n${userMessage}`.length / 4)),
        maxOutputTokens,
        loopId,
        loopIteration: 1,
        premiumReview: false,
      },
      feature: "search-planning",
      section: "Literature Search Strategy",
      validateResponse: (rawText) => {
        try {
          const candidate=validateSearchStrategyCandidate(JSON.parse(rawText));if(candidate.concepts.length>4||candidate.concepts.some(c=>c.synonyms.length>5)||candidate.controlledVocabularySuggestions.length>4||candidate.inclusionConcepts.length>6||candidate.exclusionConcepts.length>6||candidate.ambiguities.length>4)throw Error("Search proposal exceeds bounded concept or screening limits; no plan accepted.");return { valid: true as const, value: candidate };
        } catch (error) {
          return { valid: false as const, errors: [error instanceof Error ? error.message : "Invalid search strategy candidate."] };
        }
      },
    });

    const proposal = await runSearchStrategyAgent(
      params.projectId,
      agentInput,
      {
        attribution: {
          provider: gatewayResult.provider,
          model: gatewayResult.model,
          promptVersion: gatewayResult.promptVersion,
        },
        propose: async () => gatewayResult.outputArtifact.data,
      },
      params.now,
    );

    const binding=gatewayBinding(gatewayResult);if(binding)proposal.gatewayBinding=binding;
    return { proposal, gatewayResult };
  };

  const classificationSummary = classification.eligible === true
    ? { openRouterEligible: true, sensitivity: classification.sensitivity, operationId: classification.operationId }
    : { openRouterEligible: false, sensitivity, reasonCode: (classification as OpenRouterSafeClassificationDenied).reasonCode };

  if (params.requireOrchestration && !params.orchestrationExecutor) {
    throw new WorkflowOrchestrationError(
      "Durable workflow orchestration store is Not Configured; refusing fail-open execution.",
      "DURABLE_ORCHESTRATION_NOT_CONFIGURED",
    );
  }

  if (params.orchestrationExecutor) {
    const workflowKind = resolveSearchWorkflowKind(resolvedQuestion.studyType);
    const payloadDigest = digestWorkflowPayload({
      researchQuestionId: resolvedQuestion.question.id,
      researchQuestion: resolvedQuestion.question.question.trim(),
      field: resolvedQuestion.field,
      studyType: resolvedQuestion.studyType,
      providers: reqBody.providers,
      filters: reqBody.filters,
    });
    const orchestrated = await params.orchestrationExecutor.executeWithLease(
      {
        projectId: params.projectId,
        actor: { uid: params.actor.uid, role: params.actor.role },
        project: params.project,
        workflowKind,
        stage: "Literature",
        agentId: "search-planning",
        artifacts: [
          { key: "approvedResearchQuestion", state: "Researcher Approved", source: "Researcher Input" },
          { key: "searchConcepts", state: "Available", source: "TehqIQ Workflow" },
          { key: "searchConstraints", state: "Available", source: "Researcher Input" },
        ],
        idempotencyKey: reqBody.idempotencyKey,
        payloadDigest,
        prerequisiteArtifactId: resolvedQuestion.question.id,
        workerId: params.workerId || `tehqiq-server-${process.pid}`,
        // Health, up to four bounded 120s provider attempts and durable settlement must complete before another lease can reclaim.
        leaseTtlMs: 660_000,
        verifyPersistedPrerequisites: params.verifyPersistedPrerequisites,
      },
      async () => {
        const executed = await runProposal();
        return {
          outputArtifactId: executed.proposal.proposalId,
          outputPayload: executed.proposal,
          value: executed,
        };
      },
    );

    if (orchestrated.replayed === true || !("value" in orchestrated)) {
      return {
        status: "completed",
        proposal: orchestrated.run.outputPayload as SearchStrategyProposal,
        classification: classificationSummary,
        orchestration: {
          operationId: orchestrated.run.operationId,
          state: orchestrated.run.state,
          attempt: orchestrated.run.attempt,
          replayed: true,
          approvalRequired: true,
          approvalState: orchestrated.run.approvalState,
        },
      };
    }

    return {
      status: "completed",
      proposal: orchestrated.value.proposal,
      aiGateway: orchestrated.value.gatewayResult,
      classification: classificationSummary,
      orchestration: {
        operationId: orchestrated.run.operationId,
        state: orchestrated.run.state,
        attempt: orchestrated.run.attempt,
        replayed: false,
        approvalRequired: true,
        approvalState: orchestrated.run.approvalState,
      },
    };
  }

  const executed = await runProposal();
  return {
    status: "completed",
    proposal: executed.proposal,
    aiGateway: executed.gatewayResult,
    classification: classificationSummary,
  };
}
