import {deploymentPort,deploymentHost,railwayPreviewStatus,railwayServiceAccount,compiledClientMatchesRuntime} from "./src/server/deploymentContract";
import {recoverLocalProposal} from "./src/server/governedLocalProposalRecovery";
import {generateSpecialistModel,inspectSpecialistModel,decideSpecialistModel,assertSpecialistModelConsent} from "./src/server/governedSpecialistModelRoutes";
import {previewEditorialCopy,proposeEditorialCopy,inspectEditorialCopy,decideEditorialCopy,exportEditorialCopy,generateEditorialCritic,inspectEditorialCritic,decideEditorialCritic,assertEditorialModelConsent,exportEditorialStructure} from "./src/server/governedEditorialRoutes";
import {productionReadiness,configuredFirebaseProjectId,assertAdminProjectScope,isPublicClientAssetPath} from "./src/server/productionReadiness";
import {reviewFactualCover} from "./src/server/governedCoverLetter";
import {inspectEmpiricalGap,saveEmpiricalGap} from "./src/server/governedEmpiricalGapRoutes";
import {INGESTION_BODY_LIMIT,IngestionError,createIngestionPreview} from "./src/server/governedDocumentIngestion";
import {boundAgentRuntime,listAgentRuntime} from "./src/server/agentRuntimeRegistry";
import {generateGenericProposal,inspectGenericProposal,decideGenericProposal,assertGenericConsent} from "./src/server/governedGenericAiRoutes";
import {rejectPersistedLiteraturePlan} from "./src/server/literatureRetrievalRoutes";
import {createGovernedAiLedger,inspectGovernedAiLedger,assertPublicModelConsent} from "./src/server/governedAiLedger";
import {reviewComparisonVisuals} from "./src/server/governedResultVisuals";
import {inspectSystematicGap,saveSystematicGap} from "./src/server/governedSystematicGapRoutes";
import {inspectSystematicReporting} from "./src/server/governedSystematicReportingRoutes";
import {previewSystematicDraft,createSystematicDraft,inspectSystematicDraft,reviewSystematicDraft} from "./src/server/governedSystematicDraftRoutes";
import {prepareSystematicFullText,submitSystematicFullText,resolveSystematicFullText,createSystematicReview,submitSystematicTitleScreen,resolveSystematicTitleScreen,inspectSystematicReview,exportSystematicSearchAppendix,currentSystematicReview,revokeSystematicReview} from "./src/server/governedSystematicReviewRoutes";
import {inspectJournalCompliance,exportReviewFormats,listReviewExportOptions,inspectReviewExportJob,previewReviewCitationStyle,inspectReviewLayoutPolicy,exportReviewLayout} from "./src/server/governedReviewFormats";
import {saveDeclarations,inspectDeclarations,attestDeclarations,withdrawDeclarations} from "./src/server/governedDeclarationsRoutes";
import {saveEthicsScope,inspectEthicsScope,withdrawEthicsScope} from "./src/server/governedEthicsRoutes";
import {assignSpecialistReview,inspectSpecialistReviewer,submitSpecialistReview,inspectSpecialistOwner,respondSpecialistReview,inspectSpecialistAvailability,inspectRevisionWorkspace,recordRevisionDecision} from "./src/server/governedSpecialistReviewRoutes";
import {previewQualitativeDraft,createQualitativeDraft,inspectQualitativeDraft,reviewQualitativeDraft} from "./src/server/governedQualitativeDraftRoutes";
import {proposeQualitative,approveQualitative,codeQualitative,reviewQualitative,inspectQualitative,inspectCurrentQualitative,revokeQualitative,suggestQualitative,disposeQualitativeSuggestions,suggestQualitativeTheme,disposeQualitativeTheme,approveQualitativeQuote,revokeQualitativeQuote,inspectQualitativeComparison,compareQualitative,resolveQualitativeComparison} from "./src/server/governedQualitativeRoutes";
import {listSynthesisInputs,previewSynthesis,createSynthesisDraft,inspectSynthesisDraft,reviewSynthesisDraft,generateDiscussionWriter,inspectDiscussionWriter,decideDiscussionWriter,assertDiscussionWriterConsent,isDownstreamWriterSchema} from "./src/server/governedSynthesisRoutes";
import {previewMethods,createMethodsDraft,inspectMethodsDraft,reviewMethodsDraft} from "./src/server/governedMethodsRoutes";
import {getStorage as getAdminStorage} from "firebase-admin/storage";
import {PRIVATE_FILE_BODY_LIMIT,PrivateFileError,uploadPrivateFile,readPrivateFile,readLegacyProjectFile} from "./src/server/privateProjectFiles";
import {assertLocalEmulatorEnvironment} from "./src/server/localEmulatorPolicy";
import {pathToFileURL} from "node:url";
import type {LiteratureRetrievalAgentOptions} from "./src/lib/literatureRetrievalAgent";
import {savePublicationOutlet,inspectPublicationOutlet,listPublicationSections,inspectResearchProgress,inspectSubmissionPreflight,denySubmissionExport,createPublicationPackage,inspectPublicationPackage,reviewPublicationPackage,exportPublicationPackage} from "./src/server/governedPublicationRoutes";
import {proposeAnalysis,approveAnalysis,executeAnalysis,inspectAnalysis,reviewAnalysis,revokeAnalysis,proposeResultWording,approveResultWording,createResultDraft,inspectResultDraft,reviewResultDraft,exportResultDraft,critiqueResultDraft,inspectResultWordingApproval} from "./src/server/governedAnalysisRoutes";
import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { Type } from "@google/genai";
import dotenv from "dotenv";
import { lookupDoiMetadata } from "./src/lib/metadataProviders";
import { createSearchExecution, executeSearchExecution, manualSearchOutcome } from "./src/lib/searchExecution";
import { inspectSystematicEvidenceCoverage, previewEvidenceExtraction, executeEvidenceExtraction, previewLiteratureSynthesis, executeLiteratureSynthesis, reviewLiteratureSynthesis, previewImportedScreening, executeImportedScreening, approveAndRetrievePersistedLiterature, approvePersistedLiteraturePlan, executePersistedLiteratureRetrieval, revokePersistedLiteraturePlan, inspectPersistedLiteratureWorkflow, recordLiteratureDisposition, importReviewedLiterature, uploadGovernedLiteratureDocument, inspectGovernedLiteratureDocument, queryGovernedLiteratureEvidence, queryGovernedSemanticEvidence, listGovernedSemanticModels, reviewGovernedLiteraturePassage, checkGovernedSourceRegistry, approveGovernedSourceRegistry, approveGovernedPassageEvidence, proposeGovernedClaim, inspectGovernedClaim, decideGovernedClaim, createGovernedDraft, inspectGovernedDraft, reviewGovernedDraft, exportGovernedDraft, critiqueGovernedDraft, withdrawOptionalLiteratureReview, proposePublicLiteraturePlan,generateLocalWriter,inspectLocalWriter,decideLocalWriter,assertLocalWriterConsent } from "./src/server/literatureRetrievalRoutes";
import { executeRegisteredAnalysisMethod, generateAnalysisFiguresAndTables, resolveAnalysisMethod } from "./src/lib/statsEngine";
import { hasAttributableManuscriptApproval } from "./src/lib/analysisLifecycle";
import { applicationDefault, cert, getApps as getAdminApps, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore, FieldPath } from "firebase-admin/firestore";
import {governedAuditScope} from "./src/server/governedOperationAudit";
import {updateGovernedMembership} from "./src/server/governedMembership";
import type { ProjectRole } from "./src/types";
import type { ProjectState } from "./src/types";
import { applyTrustedTransition, validateTrustedTransitionRequest, assessTrustedIntegrity } from "./src/server/trustedTransitions";
import {
  ALL_PROJECT_ROLES,
  AuthenticatedProjectRequest,
  AuthenticatedProjectContext,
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
import { DurableWorkflowExecutor, FirestoreAtomicWorkflowStore, WorkflowOrchestrationError,digestWorkflowPayload } from "./src/server/durableWorkflowOrchestrator";
import {
  handleCancelWorkflowRun,
  handleGetWorkflowRunStatus,
  handleResumeWorkflowRun,
  workflowOrchestrationHttpStatus,
  recoverFailedSearchProposal,
} from "./src/server/workflowRunRoutes";

dotenv.config();

export interface LocalUatFixtures {
 searchGateway:(req:AuthenticatedProjectRequest,verify?:OpenRouterTrustBinding["verifyInput"])=>Promise<AiGateway>;
 retrieval:LiteratureRetrievalAgentOptions;
 registryFetch:typeof fetch;
 qualitativeGateway?:(req:AuthenticatedProjectRequest)=>Promise<AiGateway>;
 genericGateway?:(req:AuthenticatedProjectRequest)=>Promise<AiGateway>;
}
export async function startServer(fixtures?:LocalUatFixtures) {
  if(fixtures){assertLocalEmulatorEnvironment(process.env);if(process.env.NODE_ENV!=="test")throw Error("Fixture providers are test-only.");}
  // Never initialize Admin with emulator trust unless the full loopback demo configuration is exact.
  if(process.env.FIREBASE_AUTH_EMULATOR_HOST||process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_STORAGE_EMULATOR_HOST)assertLocalEmulatorEnvironment(process.env);

  const port=deploymentPort(process.env,!!fixtures),host=deploymentHost(process.env,!!fixtures);
  const railwayMode=!!(process.env.TEHQIQ_DEPLOYMENT_MODE||process.env.RAILWAY_PROJECT_ID||process.env.RAILWAY_ENVIRONMENT_ID);
  const preview=railwayMode?railwayPreviewStatus(process.env):null;
  const app = express();
  if(preview){
    // A broken build/configuration must not expose the SPA or any protected API.
    app.use((req,res,next)=>{if(req.path==="/api/health"||req.path==="/api/deployment-health"||preview.configurationReady)return next();return res.status(503).set("Cache-Control","no-store").json({status:"blocked",productionReady:false,error:"Preview configuration gate blocked."});});
  }

  app.use((req,res,next)=>{
    if(/^\/api\/projects\/[^/]+\/qualitative(?:\/|$)/.test(req.path))return express.json({limit:"128kb"})(req,res,(error?:unknown)=>{
      if(error){const tooLarge=(error as {type?:string}).type==="entity.too.large";return res.status(tooLarge?413:400).json({status:"failed",error:tooLarge?"Qualitative request too large.":"Invalid qualitative request."});}
      next();
    });
    if(/^\/api\/projects\/[^/]+\/document-ingestion$/.test(req.path))return express.json({limit:INGESTION_BODY_LIMIT})(req,res,(e?:unknown)=>{if(e)return res.status((e as {type?:string}).type==="entity.too.large"?413:400).json({status:"failed",error:"Invalid or oversized ingestion request."});next();});
    if(!/^\/api\/projects\/[^/]+\/private-files(?:\/|$)/.test(req.path))return express.json({limit:"25mb"})(req,res,next);
    return express.json({limit:PRIVATE_FILE_BODY_LIMIT})(req,res,(error?:unknown)=>{
      if(error){const tooLarge=(error as {type?:string}).type==="entity.too.large";return res.status(tooLarge?413:400).json({status:"failed",error:tooLarge?"Private file request too large.":"Invalid private file request."});}
      next();
    });
  });
  if(fixtures)app.use("/api",(req,res,next)=>{
    const localAllowed=/^\/projects\/[a-zA-Z0-9_-]+\/(?:agents\/literature-retrieval(?:\/|$)|analysis(?:\/|$)|empirical(?:\/|$)|qualitative(?:\/|$)|systematic-review(?:\/|$)|manuscript(?:\/|$)|publication(?:\/|$)|private-files(?:\/|$)|legacy-files(?:\/|$)|membership\/role$|trusted-audit$|document-ingestion$|trusted-integrity$|transitions$|audit-events$|ai-ledger\/inspect$|agent-runtime\/inspect$|local-proposal-recovery$|operational-readiness$|ai-proposals\/(?:generate|inspect|decide)$|agents\/search-strategy$)/.test(req.path)||req.path==="/health";
    if(!localAllowed)return res.status(409).json({status:"failed",error:"Non-fixture API disabled in isolated UAT."});
    next();
  });
  const aiBudgetStore = new InMemoryAiBudgetStore();

  async function getAiGateway(
    req: AuthenticatedProjectRequest,
    verifyOpenRouterInput?: OpenRouterTrustBinding["verifyInput"],
  ) {
    if(fixtures)throw Error("Live/provider gateway disabled in fixture UAT.");
    const apiKey = process.env.GEMINI_API_KEY;
    const providers = new Map<string, import("./src/server/aiGateway").AiProvider>();
    if (apiKey) {
      const gemini = new GeminiAiProvider(apiKey);
      providers.set(gemini.id, gemini);
    }
    const endpointRegistry = createEndpointProviderRegistryFromEnv(process.env);
    const localEndpoint=process.env.TEHQIQ_LOCAL_LLM_ENDPOINT?.trim();
    const localAllowed=(()=>{try{const u=new URL(localEndpoint||"");return ["http:","https:"].includes(u.protocol)&&["127.0.0.1","[::1]"].includes(u.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash;}catch{return false;}})();
    if(localAllowed)await endpointRegistry.checkHealth("General LLM");
    const localLlm = endpointRegistry.route("General LLM");
    const localLocation = readLocalProviderLocation(process.env);
    if (localAllowed && localLocation==="Local" && localLlm instanceof LocalGeneralLlmEndpointAdapter) providers.set(localLlm.id, localLlm);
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
    const ledger=createGovernedAiLedger(projectRef,(p,a)=>{assertPublicModelConsent(p,a,req.body);assertGenericConsent(p,a,req.body);assertEditorialModelConsent(p,a,req.body);assertSpecialistModelConsent(p,a,req.body);if(isDownstreamWriterSchema(a.responseSchemaId))assertDiscussionWriterConsent(p,a,req.body);else if(a.responseSchemaId!=="local-methods-structure-v1")assertLocalWriterConsent(p,a,req.body);});
    return new AiGateway(
      createModelRouterFromEnv(process.env),
      providers,
      privacyRouter,
      budgetGuard,
      ledger.record,
      undefined, undefined, brokerTrust, ledger.begin,boundAgentRuntime({projectId:req.projectAuth!.projectId,actorUid:req.projectAuth!.actor.uid,actorEmail:req.projectAuth!.actor.email,role:req.projectAuth!.role}),
    );
  }

  const taskPrivacy = (preferredTier: AiTaskPrivacyDeclaration["preferredTier"], sensitivity: AiTaskPrivacyDeclaration["sensitivity"] = "Confidential", includesRawUploads = false): AiTaskPrivacyDeclaration => ({
    sensitivity, includesRawUploads, permittedProviders: ["local-general-llm"], preferredTier,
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
    const selected=fixtures?"demo-tehqiq":configuredFirebaseProjectId(process.env);
    const existing=getAdminApps()[0];
    const projectId=assertAdminProjectScope(selected,existing?existing.options.projectId??"":undefined);
    if(process.env.NODE_ENV==="production"&&!compiledClientMatchesRuntime(process.env))throw Error("Compiled Firebase Web configuration does not match the configured Admin scope.");
    const adminApp = existing || initializeAdminApp(process.env.FIREBASE_AUTH_EMULATOR_HOST?{projectId}:{credential:railwayMode?cert(railwayServiceAccount(process.env,projectId)):applicationDefault(),projectId});
    return { adminAuth: getAdminAuth(adminApp), adminDb: getAdminFirestore(adminApp) };
  }

  const apiRateLimit = createInMemoryRateLimitHook(60, 60_000);
  const protectedProjectRoute = (
    allowedRoles: readonly ProjectRole[],
    maxBodyBytes: number,
    requireEmail = false, requireVerifiedEmail = false
  ) => createAuthenticatedProjectMiddleware({
    getAdminServices: getTrustedFirebaseAdmin,
    allowedRoles,
    maxBodyBytes,
    requireEmail,requireVerifiedEmail,
    rateLimitHook: apiRateLimit,
    auditHook: (record) => console.info("[TehqIQ API Audit]", JSON.stringify(record)),
  });

  function rejectInvalidRequest(res: express.Response, errors: string[]) {
    return res.status(400).json({ status: "failed", error: "Request validation failed.", errors });
  }

  function workflowStoreFor(firestore:any,auth:AuthenticatedProjectContext,req:express.Request){
    return firestore?.runTransaction?new FirestoreAtomicWorkflowStore(firestore,governedAuditScope(auth.projectId,{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},req.path,req.body)):undefined;
  }
  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", app: "TehqIQ", version: "2.4.0", scope:"Process liveness only",productionReady:false });
  });

  app.get("/api/deployment-health",(_req,res)=>{
    const configured=preview?.configurationReady===true;
    res.status(configured?200:503).set("Cache-Control","no-store").json({status:configured?"configuration-ready":"blocked",configurationReady:configured,productionReady:false,scope:"Offline preview configuration only"});
  });

  app.get("/api/projects/:projectId/operational-readiness",protectedProjectRoute(["Owner"],2048,true),(_request,res)=>{
    res.set("Cache-Control","no-store").json({status:"operational-prerequisites",...productionReadiness(process.env)});
  });

  // Private-file service remains disabled outside the exact isolated demo until
  // actual target-bucket IAM and token lifecycle acceptance has independently passed.
  function privateFileServices(){
    if(!fixtures)throw new PrivateFileError(503,"Private storage deployment is Not Configured.");
    assertLocalEmulatorEnvironment(process.env);
    const app=getAdminApps()[0];if(!app)throw new PrivateFileError(503,"Storage service Not Configured.");
    if(process.env.STORAGE_EMULATOR_HOST&&process.env.STORAGE_EMULATOR_HOST!=="http://127.0.0.1:9199")throw new PrivateFileError(503,"Storage fixture host invalid.");
    return {db:getAdminFirestore(app),bucket:getAdminStorage(app).bucket("demo-tehqiq.appspot.com")};
  }
  const privateFileFailure=(res:express.Response,e:unknown)=>res.status(e instanceof PrivateFileError?e.status:503).json({status:"failed",error:e instanceof PrivateFileError?e.message:"Private storage operation failed safely."});
  app.post("/api/projects/:projectId/document-ingestion",protectedProjectRoute(["Owner"],INGESTION_BODY_LIMIT,true),async(request,res)=>{
    try{const auth=(request as AuthenticatedProjectRequest).projectAuth!,{adminDb}=getTrustedFirebaseAdmin();const result=await createIngestionPreview(auth,request.body,adminDb);res.set("Cache-Control","no-store").status(201).json(result);}catch(e){res.status(e instanceof IngestionError?e.status:503).json({status:"failed",error:e instanceof IngestionError?e.message:"Secure document preview unavailable; no success receipt returned."});}
  });
  app.post("/api/projects/:projectId/private-files",protectedProjectRoute(["Owner"],PRIVATE_FILE_BODY_LIMIT,true),async(request,res)=>{
    try{const {db,bucket}=privateFileServices();const receipt=await uploadPrivateFile((request as AuthenticatedProjectRequest).projectAuth!,request.body,db,bucket);res.set("Cache-Control","no-store").status(201).json(receipt);}catch(e){privateFileFailure(res,e);}
  });
  app.get("/api/projects/:projectId/private-files/:fileId",protectedProjectRoute(["Owner"],2048,true),async(request,res)=>{
    try{const {db,bucket}=privateFileServices();const result=await readPrivateFile((request as AuthenticatedProjectRequest).projectAuth!,request.params.fileId,db,bucket);res.set("Cache-Control","no-store").set("X-Content-Type-Options","nosniff").json({receipt:result.receipt,contentBase64:result.bytes.toString("base64")});}catch(e){privateFileFailure(res,e);}
  });

  app.get("/api/projects/:projectId/legacy-files/:fileId",protectedProjectRoute(ALL_PROJECT_ROLES,2048,true),async(request,res)=>{
    try{const {db,bucket}=privateFileServices();const result=await readLegacyProjectFile((request as AuthenticatedProjectRequest).projectAuth!,request.params.fileId,db,bucket);res.set("Cache-Control","no-store").set("X-Content-Type-Options","nosniff").json({receipt:result.receipt,contentBase64:result.bytes.toString("base64")});}catch(e){privateFileFailure(res,e);}
  });

  // Legacy client assertions are not historical evidence. Only a committed actual
  // governed operation can create a new trusted event.
  app.post("/api/projects/:projectId/audit-events", protectedProjectRoute(PROJECT_WRITER_ROLES, 64 * 1024, true),(_req,res)=>res.status(409).json({status:"failed",error:"Legacy self-reported privileged audit append disabled; use current governed operations."}));
  app.post("/api/projects/:projectId/transitions", protectedProjectRoute(PROJECT_WRITER_ROLES, 64 * 1024, true),(_req,res)=>res.status(409).json({status:"failed",error:"Legacy privileged transitions disabled; use current governed operation and separate human review."}));
  app.post("/api/projects/:projectId/membership/role",protectedProjectRoute(["Owner"],8*1024,true),async(request,res)=>{
    const auth=(request as AuthenticatedProjectRequest).projectAuth!;
    try{const {adminAuth,adminDb}=getTrustedFirebaseAdmin(),store=workflowStoreFor(adminDb,auth,request);if(!store)return res.status(503).json({status:"failed",error:"Durable membership audit unavailable."});res.json(await updateGovernedMembership(auth,request.body,adminAuth,store));}
    catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Membership change failed safely."});}
  });
  // Diagnostic only: read authoritative current project and role, not client
  // claims. A consistent seal is never receipt approval or publication release.
  app.get("/api/projects/:projectId/trusted-integrity",protectedProjectRoute(ALL_PROJECT_ROLES,2048,true),async(request,res)=>{
    const auth=(request as AuthenticatedProjectRequest).projectAuth!;
    try{const {adminDb}=getTrustedFirebaseAdmin();const result=await adminDb.runTransaction(async tx=>{
      const snap=await tx.get(adminDb.doc("projects/"+auth.projectId)),p=snap.data();
      if(!snap.exists||!p||p.id!==auth.projectId||p.members?.[auth.actor.uid]!==auth.role)throw Error("Current member required.");
      return {status:"trusted-integrity-diagnostic",projectId:auth.projectId,projectVersion:p.version||1,actorUid:auth.actor.uid,assessment:assessTrustedIntegrity(p as any),publicationReady:false};
    });res.set("Cache-Control","no-store").json(result);}catch{return res.status(503).json({status:"failed",error:"Current integrity diagnostic unavailable. No trust or approval inferred."});}
  });
  app.get("/api/projects/:projectId/trusted-audit",protectedProjectRoute(["Owner"],2048,true),async(request,res)=>{
    const auth=(request as AuthenticatedProjectRequest).projectAuth!,cursor=request.query.cursor;
    if(Object.keys(request.query).some(k=>k!=="cursor")||cursor!==undefined&&(typeof cursor!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor)))return res.status(400).json({status:"failed",error:"Exact bounded audit cursor required."});
    try{const {adminDb}=getTrustedFirebaseAdmin();const result=await adminDb.runTransaction(async tx=>{
      const p=await tx.get(adminDb.doc("projects/"+auth.projectId));if(!p.exists||p.data()?.ownerUid!==auth.actor.uid||p.data()?.members?.[auth.actor.uid]!=="Owner")throw Error("Current owner required.");
      const collection=adminDb.collection("projects/"+auth.projectId+"/trustedOperationAudits"),validate=(d:any)=>{const {eventDigest,...event}=d.data()||{};if(!d.exists||event.id!==d.id||event.projectId!==auth.projectId||event.immutable!==true||event.trustedServerCreated!==true||typeof event.timestamp!=="string"||digestWorkflowPayload(event)!==eventDigest)throw Error("Invalid audit receipt.");return {...event,eventDigest};};
      let query=collection.orderBy("timestamp","desc").orderBy(FieldPath.documentId(),"desc");
      if(typeof cursor==="string"){const anchor=await tx.get(collection.doc(cursor));validate(anchor);query=query.startAfter(anchor);}
      const docs=await tx.get(query.limit(101)),events=docs.docs.slice(0,100).map(validate),hasMore=docs.size>100;
      return {status:"ok",projectId:auth.projectId,events,nextCursor:hasMore?events.at(-1)!.id:null,scope:"Up to 100 committed governed-operation events per exact owner-scoped page. New events may arrive; historical completeness and scientific truth not established.",historicalComplete:false};
    });res.set("Cache-Control","no-store").json(result);}catch{return res.status(503).json({status:"failed",error:"Current trusted audit history or exact scoped cursor unavailable; no success inferred."});}
  });

  // Legacy arbitrary client-context model routes are deny-only. Use saved Public project proposal receipts.
  app.post("/api/gemini/agent", protectedProjectRoute(PROJECT_WRITER_ROLES, 1024 * 1024),(_req,res)=>res.status(409).json({status:"failed",error:"Use exact saved local AI intake proposal workflow."}));
  app.post("/api/gemini/draft-section", protectedProjectRoute(PROJECT_WRITER_ROLES, 5 * 1024 * 1024), (_req,res)=>res.status(409).json({status:"failed",error:"Use the governed exact-claim draft workflow. Client content and approval flags are not accepted."}));
  app.post("/api/gemini/peer-review", protectedProjectRoute([...PROJECT_WRITER_ROLES,"Reviewer"], 5 * 1024 * 1024), (_req,res)=>res.status(409).json({status:"failed",error:"Freeform peer review is disabled pending governed critique and exact draft provenance."}));
  app.post("/api/gemini/methodology-proposal", protectedProjectRoute(PROJECT_WRITER_ROLES, 512 * 1024),(_req,res)=>res.status(409).json({status:"failed",error:"Use exact saved local methodology proposal and separate human adoption workflow."}));
  app.post("/api/projects/:projectId/local-proposal-recovery",protectedProjectRoute(["Owner"],16*1024,true),async(request,res)=>{
    const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!,db=(auth.projectRef as any).firestore,ctx={projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(db,auth,req)};
    try{res.json(await recoverLocalProposal(ctx,req.body));}catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Local proposal recovery failed safely."});}
  });
  for(const name of ["generate","inspect","decide"]){
    app.post("/api/projects/:projectId/ai-proposals/"+name,protectedProjectRoute(["Owner"],64*1024,true),async(request,res)=>{
      const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!,db=(auth.projectRef as any).firestore,ctx={projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(db,auth,req)};
      try{const result=name==="generate"?await generateGenericProposal(ctx,req.body,()=>fixtures?.genericGateway?fixtures.genericGateway(req):getAiGateway(req)):name==="inspect"?await inspectGenericProposal(ctx,req.body):await decideGenericProposal(ctx,req.body);res.json(result);}
      catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Local proposal operation failed safely; no fallback."});}
    });
  }

  // 4. DOI Lookup Proxy Endpoint (Authoritative Registries)
  app.post("/api/sources/doi", protectedProjectRoute(ALL_PROJECT_ROLES, 16 * 1024), async (req, res) => {
    try {
      if(!assessTrustedIntegrity((req as AuthenticatedProjectRequest).projectAuth!.project as any).valid)return res.status(403).json({status:"failed",error:"Project integrity check failed; no external lookup dispatched."});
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
      if(!assessTrustedIntegrity((req as AuthenticatedProjectRequest).projectAuth!.project as any).valid)return res.status(403).json({status:"failed",error:"Project integrity check failed; no external search dispatched."});
      const validation = validateManualPublicSearchRequest(req.body, req.params.projectId, (req as AuthenticatedProjectRequest).projectAuth!.project.dataSensitivity);
      if (!validation.valid) return rejectInvalidRequest(res, validation.errors);
      const design = createSearchExecution(validation.value);
      const execution = await executeSearchExecution(design);
      const outcome=manualSearchOutcome(execution);
      res.json({ status: outcome==="Needs Review"?"completed":outcome==="Partial"?"partial":"failed", outcome, execution });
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

  app.post("/api/projects/:projectId/agents/search-strategy", protectedProjectRoute(PROJECT_WRITER_ROLES, 64 * 1024), (_request,res)=>res.status(409).json({status:"failed",error:"Use governed literature proposal with exact saved Public question and explicit model-processing consent."}));
  app.post("/api/projects/:projectId/agent-runtime/inspect",protectedProjectRoute(["Owner"],16*1024,true),(request,res)=>{
    const auth=(request as AuthenticatedProjectRequest).projectAuth!;
    if(!request.body||typeof request.body!=="object"||Array.isArray(request.body)||Object.keys(request.body).length)return res.status(400).json({status:"failed",error:"Read-only runtime inventory; no agent invocation or client metadata accepted."});
    return res.json({status:"server-agent-runtime",projectId:auth.projectId,actorUid:auth.actor.uid,agents:listAgentRuntime(),providerAvailability:"Not established by inventory",scientificApproval:false});
  });
  app.post("/api/projects/:projectId/ai-ledger/inspect",protectedProjectRoute(["Owner"],16*1024,true),async(request,res)=>{
    const auth=(request as AuthenticatedProjectRequest).projectAuth!;
    if(!request.body||typeof request.body!=="object"||Array.isArray(request.body)||Object.keys(request.body).length)return res.status(400).json({status:"failed",error:"No client ledger filters or metadata accepted."});
    try{return res.json(await inspectGovernedAiLedger(auth.projectRef,auth.projectId,{uid:auth.actor.uid,role:auth.role,email:auth.actor.email}));}
    catch{return res.status(503).json({status:"failed",error:"Current authoritative AI ledger unavailable; history remains Unknown/Incomplete."});}
  });

  const literatureRoute = (action: typeof approvePersistedLiteraturePlan | typeof executePersistedLiteratureRetrieval | typeof revokePersistedLiteraturePlan | typeof recordLiteratureDisposition | typeof importReviewedLiterature | typeof uploadGovernedLiteratureDocument | typeof inspectGovernedLiteratureDocument | typeof queryGovernedLiteratureEvidence | typeof queryGovernedSemanticEvidence | typeof listGovernedSemanticModels | typeof reviewGovernedLiteraturePassage | typeof checkGovernedSourceRegistry | typeof approveGovernedSourceRegistry | typeof approveGovernedPassageEvidence | typeof proposeGovernedClaim | typeof inspectGovernedClaim | typeof decideGovernedClaim | typeof createGovernedDraft | typeof inspectGovernedDraft | typeof reviewGovernedDraft | typeof exportGovernedDraft | typeof critiqueGovernedDraft | typeof withdrawOptionalLiteratureReview | typeof previewMethods | typeof createMethodsDraft | typeof inspectMethodsDraft | typeof reviewMethodsDraft | typeof listSynthesisInputs | typeof previewSynthesis | typeof createSynthesisDraft | typeof inspectSynthesisDraft | typeof reviewSynthesisDraft | typeof proposeQualitative | typeof approveQualitative | typeof codeQualitative | typeof reviewQualitative | typeof inspectQualitative | typeof inspectCurrentQualitative | typeof revokeQualitative | typeof disposeQualitativeSuggestions | typeof inspectQualitativeComparison | typeof compareQualitative | typeof resolveQualitativeComparison | typeof previewQualitativeDraft | typeof createQualitativeDraft | typeof inspectQualitativeDraft | typeof reviewQualitativeDraft | typeof assignSpecialistReview | typeof inspectSpecialistReviewer | typeof submitSpecialistReview | typeof inspectSpecialistOwner | typeof respondSpecialistReview | typeof saveDeclarations | typeof inspectDeclarations | typeof attestDeclarations | typeof withdrawDeclarations | typeof exportReviewFormats | typeof inspectJournalCompliance | typeof previewReviewCitationStyle | typeof listReviewExportOptions | typeof inspectReviewExportJob | typeof createSystematicReview | typeof submitSystematicTitleScreen | typeof resolveSystematicTitleScreen | typeof inspectSystematicReview | typeof exportSystematicSearchAppendix | typeof currentSystematicReview | typeof revokeSystematicReview | typeof prepareSystematicFullText | typeof submitSystematicFullText | typeof resolveSystematicFullText | typeof inspectSystematicEvidenceCoverage | typeof previewSystematicDraft | typeof createSystematicDraft | typeof inspectSystematicDraft | typeof reviewSystematicDraft | typeof inspectSystematicGap | typeof saveSystematicGap | typeof inspectSystematicReporting) => async (request: express.Request, res: express.Response) => {
    const req = request as AuthenticatedProjectRequest;
    const auth = req.projectAuth!;
    try {
      const firestore = (auth.projectRef as any).firestore;
      const result = await action({ projectId: auth.projectId, actor: { uid: auth.actor.uid, email: auth.actor.email, role: auth.role, ...([saveDeclarations,attestDeclarations,withdrawDeclarations,inspectDeclarations].some(fn=>fn===action)?{emailVerified:auth.actor.emailVerified}:{}) }, store: workflowStoreFor(firestore,auth,req) }, req.body);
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
      const result = await proposePublicLiteraturePlan({ projectId: auth.projectId, actor: { uid: auth.actor.uid, email: auth.actor.email, role: auth.role }, store: workflowStoreFor(firestore,auth,req) }, req.body, verify => fixtures?fixtures.searchGateway(req,verify):getAiGateway(req, verify), Math.max(1, Number.parseInt(process.env.TEHQIQ_AI_MAX_OUTPUT_TOKENS || "4096", 10) || 4096));
      res.json(result);
    } catch (error) {
      const recovery=error instanceof SearchStrategyRouteValidationError||error instanceof WorkflowOrchestrationError&&error.code!=="RUN_FAILED_REQUIRES_RESUME"?null:await recoverFailedSearchProposal({projectId:auth.projectId,actor:{uid:auth.actor.uid,role:auth.role},project:auth.project,idempotencyKey:req.body?.idempotencyKey,executor:getDurableWorkflowExecutor(req)});
      if(recovery)return res.status(409).json({status:"failed",error:"Search proposal failed safely. An audited retry is available.",failureCode:"RUN_FAILED_REQUIRES_RESUME",recovery});
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      if (error instanceof SearchStrategyRouteValidationError) return res.status(error.statusCode).json({ status: "failed", error: error.message, errors: error.errors });
      res.status(500).json({ status: "failed", error: "Public literature proposal failed safely." });
    }
  });
  app.post("/api/projects/:projectId/agents/literature-retrieval/approve-and-run", protectedProjectRoute(["Owner"],16*1024,true),literatureRoute((ctx,body)=>approveAndRetrievePersistedLiterature(ctx,body,fixtures?.retrieval)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/approve", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(approvePersistedLiteraturePlan));
  app.post("/api/projects/:projectId/agents/literature-retrieval/reject", protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(rejectPersistedLiteraturePlan));
  app.post("/api/projects/:projectId/agents/literature-retrieval/revoke", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(revokePersistedLiteraturePlan));
  app.post("/api/projects/:projectId/agents/literature-retrieval", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute((ctx,body)=>executePersistedLiteratureRetrieval(ctx,body,fixtures?.retrieval)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/review", protectedProjectRoute(["Owner"], 32 * 1024, true), literatureRoute(recordLiteratureDisposition));
  app.post("/api/projects/:projectId/agents/literature-retrieval/import", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(importReviewedLiterature));
  app.post("/api/projects/:projectId/agents/literature-retrieval/screening-preview",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute((ctx,body)=>previewImportedScreening(ctx,body)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/screening-prepare",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute((ctx,body)=>executeImportedScreening(ctx,body)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/documents", protectedProjectRoute(["Owner"], 400 * 1024, true), literatureRoute(uploadGovernedLiteratureDocument));
  app.post("/api/projects/:projectId/agents/literature-retrieval/document-inspect", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(inspectGovernedLiteratureDocument));
  app.post("/api/projects/:projectId/agents/literature-retrieval/extraction-preview",protectedProjectRoute(["Owner"],32*1024,true),literatureRoute((ctx,body)=>previewEvidenceExtraction(ctx,body)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/extraction-prepare",protectedProjectRoute(["Owner"],32*1024,true),literatureRoute((ctx,body)=>executeEvidenceExtraction(ctx,body)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/evidence-query", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(queryGovernedLiteratureEvidence));
  app.post("/api/projects/:projectId/agents/literature-retrieval/evidence-semantic-models", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(listGovernedSemanticModels));
  app.post("/api/projects/:projectId/agents/literature-retrieval/evidence-semantic", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(queryGovernedSemanticEvidence));
  app.post("/api/projects/:projectId/agents/literature-retrieval/passage-review", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(reviewGovernedLiteraturePassage));
  app.post("/api/projects/:projectId/agents/literature-retrieval/source-check", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute((ctx,body)=>checkGovernedSourceRegistry(ctx,body,fixtures?.registryFetch)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/source-approve", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(approveGovernedSourceRegistry));
  app.post("/api/projects/:projectId/agents/literature-retrieval/evidence-approve", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(approveGovernedPassageEvidence));
  for(const [name,action] of Object.entries({"gap-inspect":inspectSystematicGap,"gap-save":saveSystematicGap,reporting:inspectSystematicReporting}))app.post("/api/projects/:projectId/systematic-review/"+name,protectedProjectRoute(["Owner"],64*1024,true),literatureRoute(action));
  app.post("/api/projects/:projectId/systematic-review/evidence-coverage", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(inspectSystematicEvidenceCoverage));
  app.post("/api/projects/:projectId/agents/literature-retrieval/synthesis-preview",protectedProjectRoute(["Owner"],32*1024,true),literatureRoute((ctx,body)=>previewLiteratureSynthesis(ctx,body)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/synthesis-prepare",protectedProjectRoute(["Owner"],32*1024,true),literatureRoute((ctx,body)=>executeLiteratureSynthesis(ctx,body)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/synthesis-review",protectedProjectRoute(["Owner"],32*1024,true),literatureRoute((ctx,body)=>reviewLiteratureSynthesis(ctx,body)));
  app.post("/api/projects/:projectId/agents/literature-retrieval/claim-propose", protectedProjectRoute(["Owner"], 64 * 1024, true), literatureRoute(proposeGovernedClaim));
  app.post("/api/projects/:projectId/agents/literature-retrieval/claim-inspect", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(inspectGovernedClaim));
  app.post("/api/projects/:projectId/agents/literature-retrieval/claim-decide", protectedProjectRoute(["Owner"], 16 * 1024, true), literatureRoute(decideGovernedClaim));
  app.post("/api/projects/:projectId/manuscript/draft",protectedProjectRoute(["Owner"],32*1024,true),literatureRoute(createGovernedDraft));
  app.post("/api/projects/:projectId/manuscript/inspect",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(inspectGovernedDraft));
  app.post("/api/projects/:projectId/manuscript/review",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(reviewGovernedDraft));
  app.post("/api/projects/:projectId/manuscript/critique",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(critiqueGovernedDraft));
  app.post("/api/projects/:projectId/manuscript/literature-review-withdraw",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(withdrawOptionalLiteratureReview));
  app.post("/api/projects/:projectId/manuscript/export-draft",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(exportGovernedDraft));
  app.get("/api/projects/:projectId/agents/literature-retrieval/inspect/:operationId", protectedProjectRoute(["Owner"], 16 * 1024, true), async (request, res) => {
    const req = request as AuthenticatedProjectRequest;
    const auth = req.projectAuth!;
    try {
      const firestore = (auth.projectRef as any).firestore;
      const result = await inspectPersistedLiteratureWorkflow({ projectId: auth.projectId, actor: { uid: auth.actor.uid, email: auth.actor.email, role: auth.role }, store: workflowStoreFor(firestore,auth,req) }, req.params.operationId);
      res.json(result);
    } catch (error) {
      if (error instanceof WorkflowOrchestrationError) return respondWorkflowOrchestrationError(res, error);
      res.status(500).json({ status: "failed", error: "Literature workflow inspection failed safely." });
    }
  });


  for(const [name,action] of Object.entries({create:createSystematicReview,resolve:resolveSystematicTitleScreen,revoke:revokeSystematicReview,"prepare-fulltext":prepareSystematicFullText,"resolve-fulltext":resolveSystematicFullText}))app.post("/api/projects/:projectId/systematic-review/"+name,protectedProjectRoute(["Owner"],128*1024,true),literatureRoute(action));
  for(const [name,action] of Object.entries({screen:submitSystematicTitleScreen,inspect:inspectSystematicReview,current:currentSystematicReview,"search-appendix":exportSystematicSearchAppendix,"screen-fulltext":submitSystematicFullText}))app.post("/api/projects/:projectId/systematic-review/"+name,protectedProjectRoute(["Owner","Reviewer"],128*1024,true),literatureRoute(action));
  // Legacy client-payload execution is disabled: no raw data reaches an external service.
  app.post("/api/analysis/execute", protectedProjectRoute(PROJECT_WRITER_ROLES, 25 * 1024 * 1024), (_req, res) => res.status(409).json({status:"failed",error:"Use governed local statistical execution with an exact persisted dataset and plan."}));
  for(const [name,action] of Object.entries({propose:proposeAnalysis,approve:approveAnalysis,execute:executeAnalysis,inspect:inspectAnalysis,review:reviewAnalysis,revoke:revokeAnalysis,"result-wording":proposeResultWording,"result-approve":approveResultWording,"result-approval-inspect":inspectResultWordingApproval,"result-draft":createResultDraft,"result-inspect":inspectResultDraft,"result-review":reviewResultDraft,"result-export":exportResultDraft,"result-critique":critiqueResultDraft})){
    app.post("/api/projects/:projectId/analysis/"+name,protectedProjectRoute(["Owner"],128*1024,true),async(request,res)=>{
      const auth=(request as AuthenticatedProjectRequest).projectAuth!;
      try{
        const firestore=(auth.projectRef as any).firestore;
        const result=await action({projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(firestore,auth,request)},request.body);
        res.json(result);
      }catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Governed local analysis failed safely."});}
    });
  }

  for(const [name,action] of Object.entries({propose:proposeQualitative,approve:approveQualitative,code:codeQualitative,review:reviewQualitative,inspect:inspectQualitative,current:inspectCurrentQualitative,revoke:revokeQualitative,"suggestion-review":disposeQualitativeSuggestions,"theme-review":disposeQualitativeTheme,"quote-approve":approveQualitativeQuote,"quote-revoke":revokeQualitativeQuote,"comparison-resolve":resolveQualitativeComparison})){
    app.post("/api/projects/:projectId/qualitative/"+name,protectedProjectRoute(["Owner"],128*1024,true),literatureRoute(action));
  }
  for(const [name,action] of Object.entries({"comparison-inspect":inspectQualitativeComparison,"comparison-submit":compareQualitative})){
    app.post("/api/projects/:projectId/qualitative/"+name,protectedProjectRoute(["Reviewer"],32*1024,true),literatureRoute(action));
  }
  app.post("/api/projects/:projectId/empirical/gap-inspect",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(inspectEmpiricalGap));
  app.post("/api/projects/:projectId/empirical/gap-save",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(saveEmpiricalGap));
  app.post("/api/projects/:projectId/qualitative/theme-suggest",protectedProjectRoute(["Owner"],32*1024,true),async(request,res)=>{
    const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!;
    try{const firestore=(auth.projectRef as any).firestore;const gateway=fixtures?.qualitativeGateway?await fixtures.qualitativeGateway(req):undefined;res.json(await suggestQualitativeTheme({projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(firestore,auth,request)},request.body,gateway));}catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Optional local qualitative theme proposal failed safely."});}
  });
  app.post("/api/projects/:projectId/qualitative/suggest",protectedProjectRoute(["Owner"],32*1024,true),async(request,res)=>{
    const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!;
    try{const firestore=(auth.projectRef as any).firestore;const gateway=fixtures?.qualitativeGateway?await fixtures.qualitativeGateway(req):undefined;const result=await suggestQualitative({projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(firestore,auth,request)},request.body,gateway);res.json(result);}
    catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Optional local qualitative suggestion failed safely."});}
  });
  for(const [name,action] of Object.entries({"systematic-preview":previewSystematicDraft,"systematic-draft":createSystematicDraft,"systematic-inspect":inspectSystematicDraft,"systematic-review":reviewSystematicDraft}))app.post("/api/projects/:projectId/manuscript/"+name,protectedProjectRoute(["Owner"],64*1024,true),literatureRoute(action));
  for(const [name,action] of Object.entries({"qualitative-preview":previewQualitativeDraft,"qualitative-draft":createQualitativeDraft,"qualitative-inspect":inspectQualitativeDraft,"qualitative-review":reviewQualitativeDraft})){
    app.post("/api/projects/:projectId/manuscript/"+name,protectedProjectRoute(["Owner"],32*1024,true),literatureRoute(action));
  }
  for(const [name,action] of Object.entries({"methods-preview":previewMethods,"methods-draft":createMethodsDraft,"methods-inspect":inspectMethodsDraft,"methods-review":reviewMethodsDraft})){
    app.post("/api/projects/:projectId/manuscript/"+name,protectedProjectRoute(["Owner"],32*1024,true),literatureRoute(action));
  }
  for(const [name,action] of Object.entries({"synthesis-inputs":listSynthesisInputs,"synthesis-preview":previewSynthesis,"synthesis-draft":createSynthesisDraft,"synthesis-inspect":inspectSynthesisDraft,"synthesis-review":reviewSynthesisDraft})){
    app.post("/api/projects/:projectId/manuscript/"+name,protectedProjectRoute(["Owner"],32*1024,true),literatureRoute(action));
  }
  for(const [name,action] of Object.entries({"revision-inspect":inspectRevisionWorkspace,"revision-decide":recordRevisionDecision,"specialist-availability":inspectSpecialistAvailability,"specialist-assign":assignSpecialistReview,"specialist-owner-inspect":inspectSpecialistOwner,"specialist-respond":respondSpecialistReview})){
    app.post("/api/projects/:projectId/publication/"+name,protectedProjectRoute(["Owner"],64*1024,true),literatureRoute(action));
  }
  for(const [name,action] of Object.entries({"specialist-reviewer-inspect":inspectSpecialistReviewer,"specialist-reviewer-submit":submitSpecialistReview})){
    app.post("/api/projects/:projectId/publication/"+name,protectedProjectRoute(["Reviewer"],64*1024,true),literatureRoute(action));
  }
  app.post("/api/projects/:projectId/publication/review-layout-policy",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(inspectReviewLayoutPolicy));
  app.post("/api/projects/:projectId/publication/review-layout-export",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(exportReviewLayout));
  app.post("/api/projects/:projectId/publication/citation-style-preview",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(previewReviewCitationStyle));
  app.post("/api/projects/:projectId/publication/journal-compliance",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(inspectJournalCompliance));
  app.post("/api/projects/:projectId/publication/formats",protectedProjectRoute(["Owner"],64*1024,true),literatureRoute(exportReviewFormats));
  app.post("/api/projects/:projectId/publication/cover-review",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(reviewFactualCover));
  app.post("/api/projects/:projectId/publication/visual-review",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(reviewComparisonVisuals));
  app.post("/api/projects/:projectId/publication/format-options",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(listReviewExportOptions));
  app.post("/api/projects/:projectId/publication/export-job-inspect",protectedProjectRoute(["Owner"],16*1024,true),literatureRoute(inspectReviewExportJob));
  for(const [name,action] of Object.entries({"ethics-save":saveEthicsScope,"ethics-inspect":inspectEthicsScope,"ethics-withdraw":withdrawEthicsScope})){
    app.post("/api/projects/:projectId/publication/"+name,protectedProjectRoute(["Owner"],32*1024,true,true),async(request,res)=>{
      const auth=(request as AuthenticatedProjectRequest).projectAuth!;
      try{const firestore=(auth.projectRef as any).firestore;res.json(await action({projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role,emailVerified:auth.actor.emailVerified},store:workflowStoreFor(firestore,auth,request)},request.body));}
      catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Governed ethics scope failed safely."});}
    });
  }
  app.post("/api/projects/:projectId/publication/declarations-save",protectedProjectRoute(["Owner"],64*1024,true,true),literatureRoute(saveDeclarations));
  for(const [name,action] of Object.entries({"declarations-inspect":inspectDeclarations,"declarations-attest":attestDeclarations,"declarations-withdraw":withdrawDeclarations})){
    app.post("/api/projects/:projectId/publication/"+name,protectedProjectRoute(["Owner","Co-author","Corresponding Author"],64*1024,true,true),literatureRoute(action));
  }
  for(const [name,action] of Object.entries({"outlet-save":savePublicationOutlet,"outlet-inspect":inspectPublicationOutlet,sections:listPublicationSections,progress:inspectResearchProgress,package:createPublicationPackage,inspect:inspectPublicationPackage,review:reviewPublicationPackage,export:exportPublicationPackage,"submission-preflight":inspectSubmissionPreflight,"submission-export":denySubmissionExport})){
    app.post("/api/projects/:projectId/publication/"+name,protectedProjectRoute(["Owner"],64*1024,true),async(request,res)=>{
      const auth=(request as AuthenticatedProjectRequest).projectAuth!;
      try{const firestore=(auth.projectRef as any).firestore;const result=await action({projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(firestore,auth,request)},request.body);res.json(result);}
      catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Governed publication review failed safely."});}
    });
  }

  for(const [name,action] of Object.entries({preview:previewEditorialCopy,propose:proposeEditorialCopy,inspect:inspectEditorialCopy,decide:decideEditorialCopy,export:exportEditorialCopy})){
    app.post("/api/projects/:projectId/publication/editorial-"+name,protectedProjectRoute(["Owner"],256*1024,true),async(request,res)=>{
      const auth=(request as AuthenticatedProjectRequest).projectAuth!;
      try{const firestore=(auth.projectRef as any).firestore;const result=await action({projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(firestore,auth,request)},request.body);res.json(result);}
      catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Editorial review operation failed safely."});}
    });
  }

  app.post("/api/projects/:projectId/publication/editorial-structure-export",protectedProjectRoute(["Owner"],16*1024,true),async(request,res)=>{const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!,db=(auth.projectRef as any).firestore;try{res.json(await exportEditorialStructure({projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(db,auth,req)},req.body));}catch(e){if(e instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,e);res.status(500).json({status:"failed",error:"Structural review copy withheld."});}});
  for(const name of ["generate","inspect","decide"]){
    app.post("/api/projects/:projectId/publication/editorial-critic-"+name,protectedProjectRoute(["Owner"],64*1024,true),async(request,res)=>{
      const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!,db=(auth.projectRef as any).firestore,ctx={projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(db,auth,req)};
      try{res.json(name==="generate"?await generateEditorialCritic(ctx,req.body,()=>fixtures?.genericGateway?fixtures.genericGateway(req):getAiGateway(req)):name==="inspect"?await inspectEditorialCritic(ctx,req.body):await decideEditorialCritic(ctx,req.body));}
      catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Editorial priority proposal failed safely; no fallback."});}
    });
  }

  for(const name of ["generate","inspect","decide"]){
    app.post("/api/projects/:projectId/publication/specialist-model-"+name,protectedProjectRoute(["Owner"],64*1024,true),async(request,res)=>{
      const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!,db=(auth.projectRef as any).firestore,ctx={projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(db,auth,req)};
      try{res.json(name==="generate"?await generateSpecialistModel(ctx,req.body,()=>fixtures?.genericGateway?fixtures.genericGateway(req):getAiGateway(req)):name==="inspect"?await inspectSpecialistModel(ctx,req.body):await decideSpecialistModel(ctx,req.body));}
      catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Specialist priority proposal failed safely; no fallback."});}
    });
  }

  for(const name of ["generate","inspect","decide"]){
    app.post("/api/projects/:projectId/manuscript/local-writer-"+name,protectedProjectRoute(["Owner"],64*1024,true),async(request,res)=>{
      const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!,db=(auth.projectRef as any).firestore,ctx={projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor(db,auth,req)};
      try{res.json(name==="generate"?await generateLocalWriter(ctx,req.body,()=>fixtures?.genericGateway?fixtures.genericGateway(req):getAiGateway(req)):name==="inspect"?await inspectLocalWriter(ctx,req.body):await decideLocalWriter(ctx,req.body));}
      catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Local literature arrangement failed safely; no fallback."});}
    });
  }

  for(const kind of ["Discussion","Conclusion","Abstract"] as const){const route=kind.toLowerCase()+"-writer-";
    for(const [name,action] of Object.entries({inspect:inspectDiscussionWriter,decide:decideDiscussionWriter}))app.post("/api/projects/:projectId/manuscript/"+route+name,protectedProjectRoute(["Owner"],32*1024,true),literatureRoute((ctx,body)=>action(ctx,body,kind)));
    app.post("/api/projects/:projectId/manuscript/"+route+"generate",protectedProjectRoute(["Owner"],32*1024,true),async(request,res)=>{const req=request as AuthenticatedProjectRequest,auth=req.projectAuth!;try{res.json(await generateDiscussionWriter({projectId:auth.projectId,actor:{uid:auth.actor.uid,email:auth.actor.email,role:auth.role},store:workflowStoreFor((auth.projectRef as any).firestore,auth,req)},req.body,()=>fixtures?.genericGateway?fixtures.genericGateway(req):getAiGateway(req),kind));}catch(error){if(error instanceof WorkflowOrchestrationError)return respondWorkflowOrchestrationError(res,error);res.status(500).json({status:"failed",error:"Local downstream framing failed safely; no fallback."});}});
  }
  app.use("/api", safeApiErrorHandler);
  // Unknown API and wrong method must never fall through to HTTP 200 SPA HTML.
  app.use("/api",(_req,res)=>res.status(404).json({status:"failed",error:"API route or method not available."}));

  // Serve static or Vite dev middleware
  let closeDevMiddleware:(()=>Promise<void>)|undefined;
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      ...(fixtures?{mode:"tehqiq-uat"}:{}),
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    closeDevMiddleware=()=>vite.close();
  } else {
    const distPath = path.join(process.cwd(), "dist");
    // Build output also contains server.cjs and its source map: never serve the
    // whole dist directory. Only Vite client assets plus the actual root are public.
    app.use("/assets",(req,res,next)=>{if(!isPublicClientAssetPath(req.path))return res.status(404).end();next();},express.static(path.join(distPath,"assets"),{dotfiles:"deny",index:false}));
    app.get("/",(_req,res)=>res.sendFile(path.join(distPath,"index.html")));
    app.get("*",(_req,res)=>res.status(404).end());
  }

  const server=app.listen(port, host, () => {
    console.log(`[TehqIQ Server] Running on port ${port}${fixtures?" (isolated fixture UAT)":""}`);
  });
  if(closeDevMiddleware)server.once("close",()=>{void closeDevMiddleware?.();});
  return server;
}

if(typeof require!=="undefined"&&typeof module!=="undefined"?require.main===module:(!!process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)){
 if(process.argv.includes("--railway-preflight")){
  const status=railwayPreviewStatus(process.env);console.log(JSON.stringify(status,null,2));process.exitCode=status.configurationReady?0:1;
 }else void startServer().then(server=>{
  let closing=false;const shutdown=()=>{if(closing)return;closing=true;const timer=setTimeout(()=>{server.closeAllConnections();process.exit(1);},15000);timer.unref();server.closeIdleConnections();server.close(()=>{clearTimeout(timer);process.exitCode=0;});};
  process.once("SIGTERM",shutdown);process.once("SIGINT",shutdown);
 }).catch(()=>{console.error("Service failed safely before startup.");process.exitCode=1;});
}
