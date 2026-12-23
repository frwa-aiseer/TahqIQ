import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { Type } from "@google/genai";
import dotenv from "dotenv";
import { lookupDoiMetadata } from "./src/lib/metadataProviders";
import { createSearchExecution, executeSearchExecution } from "./src/lib/searchExecution";
import { approvePersistedLiteraturePlan, executePersistedLiteratureRetrieval, revokePersistedLiteraturePlan, inspectPersistedLiteratureWorkflow, recordLiteratureDisposition, importReviewedLiterature, uploadGovernedLiteratureDocument, inspectGovernedLiteratureDocument, queryGovernedLiteratureEvidence, reviewGovernedLiteraturePassage, checkGovernedSourceRegistry, approveGovernedSourceRegistry, approveGovernedPassageEvidence, proposeGovernedClaim, inspectGovernedClaim, decideGovernedClaim, proposePublicLiteraturePlan } from "./src/server/literatureRetrievalRoutes";
import { executeRegisteredAnalysisMethod, generateAnalysisFiguresAndTables, resolveAnalysisMethod } from "./src/lib/statsEngine";
import { hasAttributableManuscriptApproval } from "./src/lib/analysisLifecycle";
import { applicationDefault, getApps as getAdminApps, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import { createTrustedAuditEvent, validateTrustedAuditRequest } from "./src/server/trustedAudit";
import type { ProjectRole, TrustedAuditEntityType } from "./src/types";
import type { ProjectState } from "./src/types";
import { applyTrustedTransition, validateTrustedTransitionRequest } from "./src/server/trustedTransitions";
import {
  ALL_PROJECT_ROLES,
  AuthenticatedProjectRequest,
  createAuthenticatedProjectMiddleware,
  createInMemoryRateLimitHook,
  PROJECT_WRITER_ROLES,
  safeApiErrorHandler,
} from "./src/server/authMiddleware";
import {
  METHODOLOGY_KEYS,
  parseAndValidateModelJson,
  validateAgentModelOutput,
  validateAgentRequest,
  validateAnalysisRequest,
  validateDraftSectionModelOutput,
  validateDraftSectionRequest,
  validateDoiRequest,
  validateExternalAnalysisResponse,
  validateMethodologyModelOutput,
  validateMethodologyRequest,
  validatePeerReviewModelOutput,
  validatePeerReviewRequest,
  validateManualPublicSearchRequest,
} from "./src/server/apiSchemas";
import { agentRegistry, type AgentContract } from "./src/server/agentRegistry";
import { AiGateway, AiGatewayError, GeminiAiProvider, OpenRouterAiProvider, type AiGatewayArtifactRef, type OpenRouterTrustBinding } from "./src/server/aiGateway";
import { createEndpointProviderRegistryFromEnv, LocalGeneralLlmEndpointAdapter } from "./src/server/localModelProviders";
import { createModelRouterFromEnv, readAiModelConfiguration } from "./src/server/modelRouter";
import { PrivacyAwareTaskRouter, readAiPrivacyMode, readLocalProviderLocation, type AiTaskPrivacyDeclaration } from "./src/server/privacyTaskRouter";
import { AiBudgetGuard, InMemoryAiBudgetStore, parseAiBudgetPolicy, parseAiPricingConfiguration, validateAiBudgetPolicy } from "./src/server/aiBudgetGuard";
import { DurableOpenRouterSpendGate, FirestoreAtomicSpendStore, parseOpenRouterSpendPolicy } from "./src/server/openRouterSpendGate";
import { executeSearchStrategyServerRoute, SearchStrategyRouteValidationError } from "./src/server/openRouterInputClassifier";
import { DurableWorkflowExecutor, FirestoreAtomicWorkflowStore, WorkflowOrchestrationError } from "./src/server/durableWorkflowOrchestrator";
import {
  handleCancelWorkflowRun,
  handleGetWorkflowRunStatus,
  handleResumeWorkflowRun,
  workflowOrchestrationHttpStatus,
} from "./src/server/workflowRunRoutes";

dotenv.config();

const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));
  const aiBudgetStore = new InMemoryAiBudgetStore();

  async function getAiGateway(
    req: AuthenticatedProjectRequest,
    verifyOpenRouterInput?: OpenRouterTrustBinding["verifyInput"],
  ) {
    const apiKey = process.env.GEMINI_API_KEY;
    const providers = new Map<string, import("./src/server/aiGateway").AiProvider>();
    if (apiKey) {
      const gemini = new GeminiAiProvider(apiKey);
      providers.set(gemini.id, gemini);
    }
    const endpointRegistry = createEndpointProviderRegistryFromEnv(process.env);
    await endpointRegistry.checkHealth("General LLM");
    const localLlm = endpointRegistry.route("General LLM");
    const localLocation = readLocalProviderLocation(process.env);
    if (localLocation && localLlm instanceof LocalGeneralLlmEndpointAdapter) providers.set(localLlm.id, localLlm);
    const models = readAiModelConfiguration(process.env);
    const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
    if (models.openRouter && openRouterKey) providers.set("openrouter", new OpenRouterAiProvider(openRouterKey));
    const localModel = process.env.TEHQIQ_LOCAL_LLM_MODEL?.trim() || "Local-general-compatible";
    const privacyRouter = new PrivacyAwareTaskRouter(readAiPrivacyMode(req.projectAuth!.project, process.env), [
      { providerId: "gemini", location: "Cloud", available: providers.has("gemini"), models: { FAST: models.fast, MAIN: models.main, REVIEW: models.review } },
      { providerId: "openrouter", location: "Cloud", available: providers.has("openrouter"), models: { FAST: models.openRouter?.FAST || "", MAIN: models.openRouter?.MAIN || "", REVIEW: models.openRouter?.REVIEW || "" } },
      { providerId: "local-general-llm", location: localLocation || "Private", available: providers.has("local-general-llm"), models: { FAST: localModel, MAIN: localModel, REVIEW: localModel } },
    ]);
    const projectBudgetPolicy = req.projectAuth!.project.aiBudgetPolicy;
    const budgetPolicy = projectBudgetPolicy === undefined ? parseAiBudgetPolicy(process.env.TEHQIQ_AI_BUDGET_POLICY_JSON) : validateAiBudgetPolicy(projectBudgetPolicy);
    const pricing = parseAiPricingConfiguration(process.env.TEHQIQ_AI_PRICING_CONFIG_JSON);
    const budgetGuard = new AiBudgetGuard(pricing, budgetPolicy, aiBudgetStore);
    const projectRef = req.projectAuth!.projectRef as any;
    // Admin-only server policy (project document policy is currently client-editable).
    // verifyInput is wired ONLY when a safely scoped route passes a trusted server classifier callback.
    const brokerTrust: OpenRouterTrustBinding | undefined = models.openRouter && process.env.TEHQIQ_OPENROUTER_SPEND_POLICY_JSON?.trim() && projectRef.firestore?.runTransaction
      ? {
          spendGate: new DurableOpenRouterSpendGate(new FirestoreAtomicSpendStore(projectRef.firestore), pricing, parseOpenRouterSpendPolicy(process.env.TEHQIQ_OPENROUTER_SPEND_POLICY_JSON)),
          ...(verifyOpenRouterInput ? { verifyInput: verifyOpenRouterInput } : {}),
        }
      : undefined;
    return new AiGateway(
      createModelRouterFromEnv(process.env),
      providers,
      privacyRouter,
      budgetGuard,
      async (event, outputArtifact) => {
        const batch = projectRef.firestore.batch();
        batch.create(projectRef.collection("aiGatewayEvents").doc(event.id), event);
        if (outputArtifact) batch.create(projectRef.collection("aiOutputArtifacts").doc(outputArtifact.id), outputArtifact);
        await batch.commit();
      },
      undefined, undefined, brokerTrust,
    );
  }

  const taskPrivacy = (preferredTier: AiTaskPrivacyDeclaration["preferredTier"], sensitivity: AiTaskPrivacyDeclaration["sensitivity"] = "Confidential", includesRawUploads = false): AiTaskPrivacyDeclaration => ({
    sensitivity, includesRawUploads, permittedProviders: ["gemini", "openrouter", "local-general-llm"], preferredTier,
  });
  const taskBudget = (contents: string, loopId: string, premiumReview = false) => ({
    estimatedInputTokens: Math.max(1, Math.ceil(contents.length / 4)),
    maxOutputTokens: Math.max(1, Number.parseInt(process.env.TEHQIQ_AI_MAX_OUTPUT_TOKENS || "4096", 10) || 4096),
    loopId, loopIteration: 1, premiumReview,
  });

  const artifactRefs = (type: string, values: Record<string, unknown>[], prefix: string): AiGatewayArtifactRef[] =>
    values.map((value, index) => ({ id: `${prefix}:${typeof value.id === "string" && value.id.trim() ? value.id : `unidentified-${index}`}`, type }));

  function gatewayActor(req: AuthenticatedProjectRequest) {
    const auth = req.projectAuth!;
    return { uid: auth.actor.uid, email: auth.actor.email, role: auth.role };
  }

  function gatewayFailure(res: express.Response, error: unknown, fallback: string) {
    const gatewayError = error instanceof AiGatewayError ? error : undefined;
    const schemaFailure = gatewayError?.code === "SCHEMA_VALIDATION_FAILED" || gatewayError?.code === "EMPTY_PROVIDER_OUTPUT";
    const privacyBlocked = gatewayError?.code === "PRIVACY_MODE_BLOCKED";
    const trustBlocked = gatewayError?.code === "TRUSTED_INPUT_REQUIRED";
    const replayBlocked = gatewayError?.code === "BROKER_OPERATION_REPLAY";
    const durableUnavailable = gatewayError?.code === "DURABLE_BUDGET_NOT_CONFIGURED";
    const budgetBlocked = gatewayError?.code === "HARD_BUDGET_EXCEEDED" || gatewayError?.code === "BUDGET_ROUTING_THRESHOLD";
    const loopBlocked = gatewayError?.code === "AGENT_LOOP_LIMIT_REACHED";
    const status = budgetBlocked ? 402 : trustBlocked ? 403 : privacyBlocked || loopBlocked || replayBlocked ? 409 : schemaFailure ? 502 : durableUnavailable ? 503 : 500;
    return res.status(status).json({
      status: "failed", error: privacyBlocked ? "Cannot Run Under Current Privacy Mode" : budgetBlocked || loopBlocked || trustBlocked || replayBlocked || durableUnavailable ? gatewayError?.message : fallback, traceId: gatewayError?.ledgerEvent?.traceId,
      failureCode: gatewayError?.code || "GATEWAY_FAILURE", ledgerEvent: gatewayError?.ledgerEvent,
    });
  }

  function getTrustedFirebaseAdmin() {
    const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.GCLOUD_PROJECT;
    if (!projectId) throw new Error("Trusted Firebase service Not Configured: FIREBASE_ADMIN_PROJECT_ID is missing.");
    const adminApp = getAdminApps()[0] || initializeAdminApp({ credential: applicationDefault(), projectId });
    return { adminAuth: getAdminAuth(adminApp), adminDb: getAdminFirestore(adminApp) };
  }

  const apiRateLimit = createInMemoryRateLimitHook(60, 60_000);
  const protectedProjectRoute = (
    allowedRoles: readonly ProjectRole[],
    maxBodyBytes: number,
    requireEmail = false
  ) => createAuthenticatedProjectMiddleware({
    getAdminServices: getTrustedFirebaseAdmin,
    allowedRoles,
    maxBodyBytes,
    requireEmail,
    rateLimitHook: apiRateLimit,
    auditHook: (record) => console.info("[TehqIQ API Audit]", JSON.stringify(record)),
  });

  function rejectInvalidRequest(res: express.Response, errors: string[]) {
    return res.status(400).json({ status: "failed", error: "Request validation failed.", errors });
  }

  function getAuditedEntity(project: Record<string, any>, entityType: TrustedAuditEntityType, entityId: string): Record<string, any> | null {
    const collectionByType: Partial<Record<TrustedAuditEntityType, string>> = {
      ManuscriptSection: "sections", Dataset: "datasets", AnalysisOutput: "analysisOutputs", AiArtifact: "aiLedger",
      Source: "sources", Claim: "claims", Author: "authors", ExportJob: "exportHistory",
    };
    if (entityType === "ProjectMember") return project.members?.[entityId] ? { uid: entityId, role: project.members[entityId] } : null;
    if (entityType === "Ethics") return entityId === "ethics" || entityId === project.id ? project.ethicsInfo || {} : null;
    const collectionName = collectionByType[entityType];
    return collectionName && Array.isArray(project[collectionName])
      ? project[collectionName].find((item: any) => item?.id === entityId) || null
      : null;
  }

  function actionMatchesEntity(action: string, entity: Record<string, any>): boolean {
    if (action === "ARTIFACT_APPROVED") return entity.state === "Approved" || entity.state === "Locked";
    if (action === "DATASET_APPROVED") return entity.state === "Approved for Analysis" || entity.state === "Locked";
    if (action === "ANALYSIS_APPROVED") return entity.state === "Approved for Manuscript" || entity.state === "Locked";
    if (action === "AI_ARTIFACT_DISPOSITIONED") return ["Accepted", "Modified", "Rejected"].includes(entity.researcherDecision);
    if (action === "AUTHOR_SIGNED_OFF") return entity.finalApproval === true;
    return true;
  }

  function priorStateSnapshot(entity: Record<string, any>): Record<string, unknown> | null {
    const history = Array.isArray(entity.stateHistory) ? entity.stateHistory : [];
    const last = history[history.length - 1];
    return last && typeof last.fromState === "string" ? { state: last.fromState, transitionId: last.id || null } : null;
  }

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", app: "TehqIQ", version: "2.4.0" });
  });

  // Trusted, append-only privileged audit path. Actor and timestamp are never accepted from the client.
  app.post("/api/projects/:projectId/audit-events", protectedProjectRoute(PROJECT_WRITER_ROLES, 64 * 1024, true), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    try {
      const auth = req.projectAuth!;
      const projectId = auth.projectId;
      const projectRef = auth.projectRef as any;
      const project = auth.project as Record<string, any>;

      const validation = validateTrustedAuditRequest(req.body, auth.role);
      if (!validation.valid || !validation.request) return res.status(400).json({ status: "failed", errors: validation.errors });
      const auditedEntity = getAuditedEntity(project, validation.request.entityType, validation.request.entityId);
      if (!auditedEntity) {
        return res.status(400).json({ status: "failed", error: "Audited entity does not exist in the project." });
      }
      if (!actionMatchesEntity(validation.request.action, auditedEntity)) {
        return res.status(409).json({ status: "failed", error: "Current entity state does not support the requested audit action." });
      }
      if (JSON.stringify(auditedEntity).length > 50_000) return res.status(413).json({ status: "failed", error: "Audited entity snapshot exceeds the size limit." });

      const eventRef = projectRef.collection("auditEvents").doc();
      const event = createTrustedAuditEvent(
        projectId,
        { uid: auth.actor.uid, email: auth.actor.email! },
        validation.request,
        priorStateSnapshot(auditedEntity),
        auditedEntity,
        new Date().toISOString(),
        eventRef.id
      );
      await eventRef.create(event);
      return res.status(201).json({ status: "recorded", event });
    } catch (error: any) {
      console.error("Trusted audit append error:", error);
      const unavailable = String(error?.message || "").includes("Not Configured");
      return res.status(unavailable ? 503 : 500).json({ status: "failed", error: unavailable ? error.message : "Trusted audit append failed." });
    }
  });

  // Privileged project state is changed only inside this Admin SDK transaction.
  app.post("/api/projects/:projectId/transitions", protectedProjectRoute(PROJECT_WRITER_ROLES, 64 * 1024, true), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    try {
      const auth = req.projectAuth!;
      const validation = validateTrustedTransitionRequest(req.body, auth.role);
      if (!validation.valid || !validation.request) return res.status(400).json({ status: "failed", errors: validation.errors });
      if (["SOURCE_VERIFIED","CLAIM_VERIFIED","SUBMISSION_READY"].includes(validation.request.transitionType)) return res.status(409).json({status:"failed",error:"Use governed source and passage review; trusted claim linkage remains pending. Client verification flags cannot authorize this transition."});
      const projectRef = auth.projectRef as any;
      const transitionRef = projectRef.collection("stateTransitions").doc();
      const { adminDb } = getTrustedFirebaseAdmin();
      const result = await adminDb.runTransaction(async (transaction: any) => {
        const snapshot = await transaction.get(projectRef);
        if (!snapshot.exists) throw new Error("Project not found.");
        const applied = applyTrustedTransition(
          snapshot.data() as ProjectState,
          validation.request!,
          { uid: auth.actor.uid, email: auth.actor.email!, role: auth.role },
          new Date().toISOString(),
          transitionRef.id
        );
        transaction.update(projectRef, {
          sources: applied.project.sources,
          claims: applied.project.claims,
          datasets: applied.project.datasets,
          analysisOutputs: applied.project.analysisOutputs,
          figures: applied.project.figures,
          tables: applied.project.tables,
          sections: applied.project.sections,
          ethicsInfo: applied.project.ethicsInfo,
          authors: applied.project.authors,
          submissionState: applied.project.submissionState || "Draft",
          trustedTransitionIntegrity: applied.project.trustedTransitionIntegrity,
          updatedAt: applied.project.updatedAt,
        });
        transaction.create(transitionRef, applied.record);
        return applied;
      });
      return res.status(201).json({ status: "transitioned", project: result.project, transition: result.record });
    } catch (error: any) {
      console.error("Trusted transition error:", error);
      const message = String(error?.message || "");
      const conflict = /revision conflict|digest mismatch|already locked/i.test(message);
      const unavailable = message.includes("Not Configured");
      return res.status(unavailable ? 503 : conflict ? 409 : 400).json({ status: "failed", error: unavailable ? message : message || "Trusted transition failed." });
    }
  });

  // 1. AI Agent Orchestrator Endpoint
  app.post("/api/gemini/agent", protectedProjectRoute(PROJECT_WRITER_ROLES, 1024 * 1024), async (req, res) => {
    const authenticatedRequest = req as AuthenticatedProjectRequest;
    try {
      const requestValidation = validateAgentRequest(req.body);
      if (!requestValidation.valid) return rejectInvalidRequest(res, requestValidation.errors);
      const { agentId, context } = requestValidation.value;
      let agentContract: AgentContract;
      try {
        agentContract = agentRegistry.authorizeFrontend(agentId, authenticatedRequest.projectAuth!.role, Object.keys(context));
      } catch (error: any) {
        const message = String(error?.message || "Agent invocation is not permitted.");
        return res.status(message.includes("not registered") ? 404 : 403).json({ status: "failed", error: message });
      }
      if (agentContract.modelTier === "Deterministic" || !agentContract.allowedTools.includes("structured-language-model")) {
        return res.status(403).json({ status: "failed", error: `Agent '${agentId}' is not available through the language-model endpoint.` });
      }
      const systemInstruction = `You are TehqIQ's registered ${agentContract.id} agent.
Purpose: ${agentContract.purpose}
Allowed tools: ${agentContract.allowedTools.join(", ")}.
Required workflow state: ${agentContract.requiredWorkflowStates.join("; ")}.
Output contract: ${agentContract.outputSchema.id} v${agentContract.outputSchema.version}; required fields: ${agentContract.outputSchema.requiredFields.join(", ")}.
Human review: ${agentContract.humanReviewRequirement}. Output is a proposal and must not represent itself as approved.
Prohibited behavior: ${agentContract.prohibitedBehavior.join("; ")}.
Use only the supplied allowed artifacts. Preserve missing information explicitly and do not infer missing research facts.

Notice: TehqIQ assists researchers but does not replace subject expertise, ethical approval, statistical review, scholarly judgment or author responsibility.`;

      const userMessage = `Allowed input artifacts: ${JSON.stringify(context)}\n\nPerform only the registered purpose stated in the system instruction.`;

      const gatewayResult = await (await getAiGateway(authenticatedRequest)).execute({
        projectId: authenticatedRequest.projectAuth!.projectId, actor: gatewayActor(authenticatedRequest), agentId: agentContract.id,
        promptVersion: "registered-agent-v1", responseSchemaId: "AgentSuggestionEnvelope-v1", systemInstruction, contents: userMessage,
        inputArtifacts: Object.keys(context).map((type) => ({ id: `context:${type}`, type })), temperature: 0.2,
        privacy: taskPrivacy("FAST"),
        budget: taskBudget(`${systemInstruction}\n${userMessage}`, `request:${authenticatedRequest.projectAuth!.projectId}:research-intake:${Date.now()}`),
        responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              proposals: { type: Type.ARRAY, items: { type: Type.STRING } },
              missingInformationFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
              evidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["summary", "proposals", "missingInformationFlags", "evidenceIds"],
        },
        validateResponse: (text) => parseAndValidateModelJson(text, validateAgentModelOutput),
      });

      res.json({
        status: "completed",
        result: gatewayResult.outputArtifact.data,
        agentId,
        timestamp: gatewayResult.ledgerEvent.timestamp,
        aiGateway: gatewayResult,
      });
    } catch (error: any) {
      console.error("Gemini Agent Error:", error);
      gatewayFailure(res, error, "AI agent request failed safely.");
    }
  });

  // 2. Structured Section Drafting Endpoint (Phase 6 Evidence-First Section Generation)
  app.post("/api/gemini/draft-section", protectedProjectRoute(PROJECT_WRITER_ROLES, 5 * 1024 * 1024), async (req, res) => {
    const authenticatedRequest = req as AuthenticatedProjectRequest;
    try {
      const requestValidation = validateDraftSectionRequest(req.body);
      if (!requestValidation.valid) return rejectInvalidRequest(res, requestValidation.errors);
      const { sectionTitle, canvas, sources, claims, analysisOutputs, targetWordCount, focusStyle } = requestValidation.value;
      const titleLower = (sectionTitle || "").toLowerCase();
      if ((sources||[]).length || (claims||[]).length) return res.status(409).json({status:"failed",error:"Literature-backed drafting is pending trusted claim linkage. Client-supplied verified flags cannot authorize source or claim content."});

      // Rule 9: Results section blocked without approved analysis outputs
      if (titleLower.includes("result")) {
        const hasApprovedAnalysis =
          analysisOutputs &&
          analysisOutputs.length > 0 &&
          analysisOutputs.some((out: any) => hasAttributableManuscriptApproval(out));

        if (!hasApprovedAnalysis) {
          return res.status(400).json({
            status: "failed",
            executionStatus: "Failed",
            error: "Drafting Results section blocked: No approved analysis outputs exist in project. Upload dataset and execute an approved analysis plan first.",
          });
        }
      }

      const systemInstruction = `You are an expert scholarly manuscript assistant for TehqIQ.
STRICT EVIDENCE RULES:
1. ONLY use approved project facts, provided sources, and verified analysis outputs.
2. NEVER invent citations, DOIs, author surnames, sample sizes, or p-values.
3. Any missing information MUST become a visible placeholder (e.g., [MISSING SOURCE: ...], [DATA REQUIRED: ...]).
4. Return valid JSON adhering strictly to the responseSchema.`;

      const promptText = `Draft section "${sectionTitle}" (Target words: ${targetWordCount || 1200}, Focus: ${focusStyle || "General Scholarly Investigation"}).
Canvas Context: ${JSON.stringify(canvas || {})}
Available Verified Sources: ${JSON.stringify(sources || [])}
Verified Claims: ${JSON.stringify(claims || [])}
Approved Analysis Outputs: ${JSON.stringify((analysisOutputs || []).filter((out: any) => hasAttributableManuscriptApproval(out)))}`;

      const gatewayResult = await (await getAiGateway(authenticatedRequest)).execute({
        projectId: authenticatedRequest.projectAuth!.projectId, actor: gatewayActor(authenticatedRequest), agentId: "section-writer",
        promptVersion: "v2.4-phase6", responseSchemaId: "DraftSectionModelOutput-v1", systemInstruction, contents: promptText,
        inputArtifacts: [
          { id: `section:${sectionTitle}`, type: "sectionRequest" }, { id: `canvas:${authenticatedRequest.projectAuth!.projectId}`, type: "approvedProjectFacts" },
          ...artifactRefs("approvedProjectFacts", claims, "claim"), ...artifactRefs("verifiedSources", sources, "source"),
          ...artifactRefs("approvedAnalysisOutputs", analysisOutputs.filter((out: any) => hasAttributableManuscriptApproval(out)), "analysis"),
        ],
        privacy: taskPrivacy("MAIN"),
        budget: taskBudget(`${systemInstruction}\n${promptText}`, `request:${authenticatedRequest.projectAuth!.projectId}:section-writer:${Date.now()}`),
        responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              content: { type: Type.STRING },
              citationsUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
              evidenceUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
              numbersUsed: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              missingInformationFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["title", "content", "citationsUsed", "evidenceUsed", "numbersUsed", "missingInformationFlags"],
        },
        validateResponse: (text) => parseAndValidateModelJson(text, validateDraftSectionModelOutput),
      });

      res.json({
        status: "completed",
        draft: gatewayResult.outputArtifact.data,
        promptVersion: gatewayResult.promptVersion,
        model: gatewayResult.model,
        timestamp: gatewayResult.ledgerEvent.timestamp,
        aiGateway: gatewayResult,
      });
    } catch (error: any) {
      console.error("Gemini Section Drafting Error:", error);
      gatewayFailure(res, error, "AI section drafting failed safely.");
    }
  });

  // 3. Structured Multi-Agent Peer Review Endpoint
  app.post("/api/gemini/peer-review", protectedProjectRoute([...PROJECT_WRITER_ROLES, "Reviewer"], 5 * 1024 * 1024), async (req, res) => {
    const authenticatedRequest = req as AuthenticatedProjectRequest;
    try {
      const requestValidation = validatePeerReviewRequest(req.body);
      if (!requestValidation.valid) return rejectInvalidRequest(res, requestValidation.errors);
      const { sections, sources, analysisOutputs, reviewerRole } = requestValidation.value;

      const systemInstruction = `You are a peer reviewer specialized as: ${reviewerRole}.
Provide 1 to 2 schema-validated, critical, constructive reviewer comments on the manuscript text and empirical data.
Strict rules: Output structured JSON matching the responseSchema. Never make generic compliment comments.`;

      const promptText = `Manuscript Sections: ${JSON.stringify(sections || [])}\nSources: ${JSON.stringify(sources || [])}\nAnalysis: ${JSON.stringify(analysisOutputs || [])}`;

      const gatewayResult = await (await getAiGateway(authenticatedRequest)).execute({
        projectId: authenticatedRequest.projectAuth!.projectId, actor: gatewayActor(authenticatedRequest), agentId: "peer-review",
        promptVersion: "v2.4-phase6", responseSchemaId: "PeerReviewModelOutput-v1", systemInstruction, contents: promptText,
        inputArtifacts: [
          { id: `reviewer-role:${reviewerRole}`, type: "reviewerRole" }, ...artifactRefs("manuscriptSections", sections, "section"),
          ...artifactRefs("verifiedSources", sources, "source"), ...artifactRefs("approvedAnalysisOutputs", analysisOutputs, "analysis"),
        ],
        privacy: taskPrivacy("REVIEW"),
        budget: taskBudget(`${systemInstruction}\n${promptText}`, `request:${authenticatedRequest.projectAuth!.projectId}:peer-review:${Date.now()}`, true),
        responseSchema: {
            type: Type.OBJECT,
            properties: {
              comments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    agentRole: { type: Type.STRING },
                    severity: { type: Type.STRING },
                    manuscriptSection: { type: Type.STRING },
                    commentText: { type: Type.STRING },
                    suggestedAction: { type: Type.STRING },
                  },
                  required: ["agentRole", "severity", "manuscriptSection", "commentText", "suggestedAction"],
                },
              },
            },
            required: ["comments"],
        },
        validateResponse: (text) => parseAndValidateModelJson(text, validatePeerReviewModelOutput),
      });
      res.json({
        status: "completed",
        reviewerRole,
        comments: gatewayResult.outputArtifact.data.comments,
        timestamp: gatewayResult.ledgerEvent.timestamp,
        aiGateway: gatewayResult,
      });
    } catch (error: any) {
      console.error("Gemini Peer Review Error:", error);
      gatewayFailure(res, error, "Reviewer agent call failed safely.");
    }
  });

  // Domain-neutral methodology proposal. Output remains AI Suggested until a researcher approves it.
  app.post("/api/gemini/methodology-proposal", protectedProjectRoute(PROJECT_WRITER_ROLES, 512 * 1024), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    try {
      const requestValidation = validateMethodologyRequest(req.body, req.projectAuth!.projectId);
      if (!requestValidation.valid) return rejectInvalidRequest(res, requestValidation.errors);
      const { projectId, projectContext } = requestValidation.value;

      const methodologyProperties = {
        design: { type: Type.STRING },
        populationOrDataSource: { type: Type.STRING },
        sampling: { type: Type.STRING },
        eligibility: { type: Type.STRING },
        interventionExposureComparator: { type: Type.STRING },
        variablesOrOutcomes: { type: Type.STRING },
        instruments: { type: Type.STRING },
        dataCollection: { type: Type.STRING },
        analysisPlan: { type: Type.STRING },
        ethics: { type: Type.STRING },
        limitations: { type: Type.STRING },
      };

      const systemInstruction = `You are a methodology proposal assistant. Return a reviewable proposal, never an approved protocol.
Use only facts explicitly present in the supplied project context.
Do not invent participants, sample sizes, power assumptions, instruments, timings, ethics approvals, statistical values, interventions, exposures, comparators, or data sources.
For every unsupported field, return exactly "Researcher input required".
Intervention, exposure, and comparator are optional and must remain "Researcher input required" when not supplied.`;
      const gatewayResult = await (await getAiGateway(req)).execute({
        projectId, actor: gatewayActor(req), agentId: "methodology-design", promptVersion: "tq-vsc-003-v1",
        responseSchemaId: "MethodologyProposalOutput-v1", systemInstruction,
        contents: `Create a domain-neutral methodology proposal using only this researcher-provided project context:\n${JSON.stringify(projectContext)}`,
        inputArtifacts: [{ id: `project-context:${projectId}`, type: "researcherFacts" }], temperature: 0.1,
        privacy: taskPrivacy("MAIN"),
        budget: taskBudget(`${systemInstruction}\n${JSON.stringify(projectContext)}`, `request:${projectId}:methodology-design:${Date.now()}`),
        responseSchema: {
            type: Type.OBJECT,
            properties: methodologyProperties,
            required: [...METHODOLOGY_KEYS],
        },
        validateResponse: (text) => parseAndValidateModelJson(text, validateMethodologyModelOutput),
      });

      res.json({
        status: "completed",
        projectId,
        reviewState: "AI Suggested",
        proposal: gatewayResult.outputArtifact.data,
        model: gatewayResult.model,
        promptVersion: gatewayResult.promptVersion,
        timestamp: gatewayResult.ledgerEvent.timestamp,
        aiGateway: gatewayResult,
      });
    } catch (error: any) {
      console.error("Gemini Methodology Proposal Error:", error);
      gatewayFailure(res, error, "AI methodology proposal failed safely. No fallback content was generated.");
    }
  });

  // 4. DOI Lookup Proxy Endpoint (Authoritative Registries)
  app.post("/api/sources/doi", protectedProjectRoute(ALL_PROJECT_ROLES, 16 * 1024), async (req, res) => {
    try {
      const requestValidation = validateDoiRequest(req.body);
      if (!requestValidation.valid) return rejectInvalidRequest(res, requestValidation.errors);
      const { doi } = requestValidation.value;

      const lookup = await lookupDoiMetadata(doi, {
        pubMed: {
          apiKey: process.env.NCBI_API_KEY,
          email: process.env.NCBI_EMAIL,
          tool: "tehqiq",
        },
      });
      if (!lookup.success) {
        return res.status(404).json({
          error: lookup.error || "DOI not found in authoritative registries.",
          resolved: false,
        });
      }

      res.json({
        doi: lookup.doi,
        pmid: lookup.pmid,
        pmcid: lookup.pmcid,
        title: lookup.title,
        authors: lookup.authors,
        year: lookup.year,
        journalOrVenue: lookup.journalOrVenue,
        volume: lookup.volume,
        issue: lookup.issue,
        pages: lookup.pages,
        publisher: lookup.publisher,
        verificationState: "Unverified",
        metadataProvider: lookup.providerName,
        metadataProviderId: lookup.providerId,
        providerRecordId: lookup.providerRecordId,
        identifiers: lookup.identifiers,
        verificationDate: lookup.retrievedAt,
        disclaimer: lookup.disclaimer,
        fieldProvenance: lookup.fieldProvenance,
        provenance: {
          providerId: lookup.providerId,
          provider: lookup.providerName,
          retrievedAt: lookup.retrievedAt,
          trustedServerRetrieved: true,
          fieldProvenance: lookup.fieldProvenance,
          disclaimer: lookup.disclaimer,
        },
      });
    } catch (error: any) {
      console.error("DOI Lookup Error:", error);
      res.status(500).json({ error: "Failed to resolve DOI metadata." });
    }
  });

  app.post("/api/projects/:projectId/search-executions", protectedProjectRoute(PROJECT_WRITER_ROLES, 128 * 1024), async (req, res) => {
    try {
      const validation = validateManualPublicSearchRequest(req.body, req.params.projectId, (req as AuthenticatedProjectRequest).projectAuth!.project.dataSensitivity);
      if (!validation.valid) return rejectInvalidRequest(res, validation.errors);
      const design = createSearchExecution(validation.value);
      const execution = await executeSearchExecution(design);
      res.json({ status: "completed", execution });
    } catch (error: any) {
      console.error("Search Execution Error:", error);
      res.status(500).json({ status: "failed", error: "Search execution failed safely." });
    }
  });

  function getDurableWorkflowExecutor(req: AuthenticatedProjectRequest): DurableWorkflowExecutor | undefined {
    const projectRef = req.projectAuth!.projectRef as any;
    return projectRef.firestore?.runTransaction
      ? new DurableWorkflowExecutor(new FirestoreAtomicWorkflowStore(projectRef.firestore))
      : undefined;
  }

  function respondWorkflowOrchestrationError(res: express.Response, error: WorkflowOrchestrationError) {
    return res.status(workflowOrchestrationHttpStatus(error.code)).json({
      status: "failed",
      error: error.message,
      failureCode: error.code,
      ...(error.details ? { details: error.details } : {}),
    });
  }

  app.get("/api/projects/:projectId/workflow-runs/:operationId", protectedProjectRoute(ALL_PROJECT_ROLES, 16 * 1024), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    try {
      const result = await handleGetWorkflowRunStatus({
        projectId: req.projectAuth!.projectId,
        actor: { uid: req.projectAuth!.actor.uid, role: req.projectAuth!.role },
        project: req.projectAuth!.project,
        operationId: req.params.operationId,
        executor: getDurableWorkflowExecutor(req),
      });
      res.json(result);
    } catch (error: any) {
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      console.error("Workflow Run Status Error:", error);
      res.status(500).json({ status: "failed", error: "Workflow run status lookup failed safely." });
    }
  });

  app.post("/api/projects/:projectId/workflow-runs/:operationId/cancel", protectedProjectRoute(PROJECT_WRITER_ROLES, 16 * 1024), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    try {
      const result = await handleCancelWorkflowRun({
        projectId: req.projectAuth!.projectId,
        actor: { uid: req.projectAuth!.actor.uid, role: req.projectAuth!.role },
        project: req.projectAuth!.project,
        operationId: req.params.operationId,
        body: req.body,
        executor: getDurableWorkflowExecutor(req),
      });
      res.json(result);
    } catch (error: any) {
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      console.error("Workflow Run Cancel Error:", error);
      res.status(500).json({ status: "failed", error: "Workflow run cancellation failed safely." });
    }
  });

  app.post("/api/projects/:projectId/workflow-runs/:operationId/resume", protectedProjectRoute(PROJECT_WRITER_ROLES, 16 * 1024), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    try {
      const result = await handleResumeWorkflowRun({
        projectId: req.projectAuth!.projectId,
        actor: { uid: req.projectAuth!.actor.uid, role: req.projectAuth!.role },
        project: req.projectAuth!.project,
        operationId: req.params.operationId,
        body: req.body,
        executor: getDurableWorkflowExecutor(req),
      });
      res.json(result);
    } catch (error: any) {
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      console.error("Workflow Run Resume Error:", error);
      res.status(500).json({ status: "failed", error: "Workflow run resume failed safely." });
    }
  });

  app.post("/api/projects/:projectId/agents/search-strategy", protectedProjectRoute(PROJECT_WRITER_ROLES, 64 * 1024), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    try {
      const result = await executeSearchStrategyServerRoute({
        projectId: req.projectAuth!.projectId,
        actor: gatewayActor(req),
        project: req.projectAuth!.project,
        body: req.body,
        maxOutputTokens: Math.max(1, Number.parseInt(process.env.TEHQIQ_AI_MAX_OUTPUT_TOKENS || "4096", 10) || 4096),
        getGateway: (verifyOpenRouterInput) => getAiGateway(req, verifyOpenRouterInput),
        orchestrationExecutor: getDurableWorkflowExecutor(req),
        requireOrchestration: true,
      });
      res.json(result);
    } catch (error: any) {
      if (error instanceof SearchStrategyRouteValidationError) {
        return res.status(error.statusCode).json({
          status: "failed",
          error: error.message,
          ...(error.errors ? { errors: error.errors } : {}),
        });
      }
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      console.error("Search Strategy Agent Error:", error);
      gatewayFailure(res, error, "Search strategy proposal failed safely. No search was executed.");
    }
  });

  const literatureRoute = (action: typeof approvePersistedLiteraturePlan | typeof executePersistedLiteratureRetrieval | typeof revokePersistedLiteraturePlan | typeof recordLiteratureDisposition | typeof importReviewedLiterature | typeof uploadGovernedLiteratureDocument | typeof inspectGovernedLiteratureDocument | typeof queryGovernedLiteratureEvidence | typeof reviewGovernedLiteraturePassage | typeof checkGovernedSourceRegistry | typeof approveGovernedSourceRegistry | typeof approveGovernedPassageEvidence | typeof proposeGovernedClaim | typeof inspectGovernedClaim | typeof decideGovernedClaim) => async (request: express.Request, res: express.Response) => {
    const req = request as AuthenticatedProjectRequest;
    const auth = req.projectAuth!;
    try {
      const firestore = (auth.projectRef as any).firestore;
      const result = await action({ projectId: auth.projectId, actor: { uid: auth.actor.uid, email: auth.actor.email, role: auth.role }, store: firestore?.runTransaction ? new FirestoreAtomicWorkflowStore(firestore) : undefined }, req.body);
      res.status(result.status === "Failed" ? 502 : 200).json(result);
    } catch (error) {
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      res.status(500).json({ status: "Failed", error: "Literature retrieval operation failed safely." });
    }
  };
  app.post("/api/projects/:projectId/agents/literature-retrieval/propose", protectedProjectRoute(["Owner"], 64 * 1024, true), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    const auth = req.projectAuth!;
    try {
      const firestore = (auth.projectRef as any).firestore;
      const result = await proposePublicLiteraturePlan({ projectId: auth.projectId, actor: { uid: auth.actor.uid, email: auth.actor.email, role: auth.role }, store: firestore?.runTransaction ? new FirestoreAtomicWorkflowStore(firestore) : undefined }, req.body, verify => getAiGateway(req, verify), Math.max(1, Number.parseInt(process.env.TEHQIQ_AI_MAX_OUTPUT_TOKENS || "4096", 10) || 4096));
      res.json(result);
    } catch (error) {
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      if (error instanceof SearchStrategyRouteValidationError) return res.status(error.statusCode).json({ status: "failed", error: error.message, errors: error.errors });
      res.status(500).json({ status: "failed", error: "Public literature proposal failed safely." });
    }
  });
  app.post("/api/projects/:projectId/agents/literature-retrieval/approve", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(approvePersistedLiteraturePlan));
  app.post("/api/projects/:projectId/agents/literature-retrieval/revoke", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(revokePersistedLiteraturePlan));
  app.post("/api/projects/:projectId/agents/literature-retrieval", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(executePersistedLiteratureRetrieval));
  app.post("/api/projects/:projectId/agents/literature-retrieval/review", protectedProjectRoute(["Owner"], 32 * 1024, true), literatureRoute(recordLiteratureDisposition));
  app.post("/api/projects/:projectId/agents/literature-retrieval/import", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(importReviewedLiterature));
  app.post("/api/projects/:projectId/agents/literature-retrieval/documents", protectedProjectRoute(["Owner"], 400 * 1024, true), literatureRoute(uploadGovernedLiteratureDocument));
  app.post("/api/projects/:projectId/agents/literature-retrieval/document-inspect", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(inspectGovernedLiteratureDocument));
  app.post("/api/projects/:projectId/agents/literature-retrieval/evidence-query", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(queryGovernedLiteratureEvidence));
  app.post("/api/projects/:projectId/agents/literature-retrieval/passage-review", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(reviewGovernedLiteraturePassage));
  app.post("/api/projects/:projectId/agents/literature-retrieval/source-check", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(checkGovernedSourceRegistry));
  app.post("/api/projects/:projectId/agents/literature-retrieval/source-approve", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(approveGovernedSourceRegistry));
  app.post("/api/projects/:projectId/agents/literature-retrieval/evidence-approve", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(approveGovernedPassageEvidence));
  app.post("/api/projects/:projectId/agents/literature-retrieval/claim-propose", protectedProjectRoute(["Owner"], 64 * 1024, true), literatureRoute(proposeGovernedClaim));
  app.post("/api/projects/:projectId/agents/literature-retrieval/claim-inspect", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(inspectGovernedClaim));
  app.post("/api/projects/:projectId/agents/literature-retrieval/claim-decide", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(decideGovernedClaim));
  app.get("/api/projects/:projectId/agents/literature-retrieval/inspect/:operationId", protectedProjectRoute(["Owner"], 16 * 1024, true), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    const auth = req.projectAuth!;
    try {
      const firestore = (auth.projectRef as any).firestore;
      const result = await inspectPersistedLiteratureWorkflow({ projectId: auth.projectId, actor: { uid: auth.actor.uid, email: auth.actor.email, role: auth.role }, store: firestore?.runTransaction ? new FirestoreAtomicWorkflowStore(firestore) : undefined }, req.params.operationId);
      res.json(result);
    } catch (error) {
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      res.status(500).json({ status: "failed", error: "Literature workflow inspection failed safely." });
    }
  });


  // 5. Statistical Analysis Execution Endpoint (Phase 5 Secure Server Execution)
  app.post("/api/analysis/execute", protectedProjectRoute(PROJECT_WRITER_ROLES, 25 * 1024 * 1024), async (req, res) => {
    try {
      const requestValidation = validateAnalysisRequest(req.body);
      if (!requestValidation.valid) return rejectInvalidRequest(res, requestValidation.errors);
      const { dataset, plan, options } = requestValidation.value;

      const selectedMethod = resolveAnalysisMethod(plan.statisticalMethod);
      if (!selectedMethod || selectedMethod.availability !== "Enabled") {
        return res.status(422).json({
          status: "failed",
          executionStatus: "Failed",
          error: selectedMethod
            ? `Analysis method '${plan.statisticalMethod}' is ${selectedMethod.availability.toLowerCase()}: ${selectedMethod.availabilityReason}`
            : `Analysis method '${plan.statisticalMethod}' is not configured. Researcher input required.`,
        });
      }

      // Check external Python Cloud Run Service Interface
      if (process.env.ANALYSIS_SERVICE_URL) {
        try {
          const serviceResponse = await fetch(process.env.ANALYSIS_SERVICE_URL + "/execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dataset, plan, options }),
          });
          const result = await serviceResponse.json();
          const responseValidation = validateExternalAnalysisResponse(result);
          if (!responseValidation.valid) {
            console.error("External analysis response validation failed:", responseValidation.errors);
          } else {
            const externalOutput = responseValidation.value.output as Record<string, unknown>;
            return res.json({
              ...responseValidation.value,
              output: { ...externalOutput, trustedServerCreated: true },
            });
          }
        } catch (serviceErr: any) {
          console.error("Cloud Run Analysis Service Error:", serviceErr);
          // Fall through to native statistical engine execution
        }
      }

      // Execute real statistical analysis from raw dataset records
      const output = executeRegisteredAnalysisMethod(plan.statisticalMethod, {
        dataset,
        plan,
        outcomeVariable: options?.outcomeVariable || plan.outcomeVariable,
        conditionVariable: options?.conditionVariable || (plan.predictorVariables && plan.predictorVariables[0]),
        participantIdVariable: options?.participantIdVariable || "id",
        periodVariable: options?.periodVariable,
        sequenceVariable: options?.sequenceVariable,
        alpha: options?.alpha || plan.significanceThreshold || 0.05,
        isResearcherSuppliedLog: options?.isResearcherSuppliedLog || false,
      });

      if (output.executionStatus === "Failed") {
        return res.status(400).json({
          status: "failed",
          executionStatus: "Failed",
          output,
          error: output.summaryText,
        });
      }

      // Generate associated figures and tables using stored analysis output numbers ONLY
      const { figures, tables } = generateAnalysisFiguresAndTables(output, dataset, plan);

      res.json({
        status: "completed",
        executionStatus: "Completed",
        output: { ...output, trustedServerCreated: true },
        figures,
        tables,
        datasetHash: output.datasetHash,
        planId: output.planId,
        reproducibilityHash: output.reproducibilityHash,
      });
    } catch (error: any) {
      console.error("Analysis Execution Error:", error);
      res.status(500).json({
        status: "failed",
        executionStatus: "Failed",
        error: "Statistical analysis execution failed safely.",
      });
    }
  });

  app.use("/api", safeApiErrorHandler);

  // Serve static or Vite dev middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[TehqIQ Server] Running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
