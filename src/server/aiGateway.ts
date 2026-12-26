import {normalizeVector,type SemanticAdapter} from "./governedSemanticEmbedding";
import {digestWorkflowPayload as digest,type AtomicWorkflowStore,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import type {RuntimeGuard} from "./agentRuntimeRegistry";
import { createHash, randomUUID } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import type { ProjectRole } from "../types";
import { agentRegistry, type AgentId } from "./agentRegistry";
import { isExactOpenRouterModel, type AiModelRouter, type AiTaskMode } from "./modelRouter";
import type { AiTaskPrivacyDeclaration, PrivacyAwareTaskRouter } from "./privacyTaskRouter";
import type { AiBudgetDeclaration, AiBudgetGuard, AiBudgetReservation } from "./aiBudgetGuard";
import { digestOpenRouterRequest, type OpenRouterSpendGate, type TrustedOpenRouterInput } from "./openRouterSpendGate";

export interface AiGatewayActor {
  uid: string;
  email: string | null;
  role: ProjectRole;
}

export interface AiGatewayArtifactRef {
  id: string;
  type: string;
}

export interface AiGatewayUsage {
  promptTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface AiGatewayLedgerEvent {
  id: string;
  traceId: string;
  timestamp: string;
  projectId: string;
  actorUid: string;
  actorEmail: string;
  actorRole: ProjectRole;
  agentId: AgentId;
  provider: string;
  model: string;
  promptVersion: string;
  responseSchemaId: string;
  inputArtifactIds: string[];
  outputArtifactId: string | null;
  status: "Succeeded" | "Failed";
  usage: AiGatewayUsage;
  failureCode?: string;
  /** Returned-response tokens are not necessarily total retry usage. */
  usageCompleteness?: "Reported single response" | "Unknown/Incomplete";
  privacyMode: string;
  sensitivity: string;
  includesRawUploads: boolean;
  pricingVersion: string;
  estimatedCostUsd: number;
  providerCalls: number;
  premiumReview: boolean;
  softBudgetReached: boolean;
  /** Complete AiLedger projection metadata. */
  feature?: string;
  section?: string;
  disposition?: "Proposed" | "Accepted" | "Edited & Accepted" | "Rejected";
}

export interface AiGatewayOutputArtifact<T> {
  id: string;
  projectId: string;
  agentId: AgentId;
  traceId: string;
  schemaId: string;
  status: "AI Suggested—Needs Researcher Review";
  createdAt: string;
  data: T;
}

export interface AiGatewayResult<T> {
  outputArtifact: AiGatewayOutputArtifact<T>;
  durableAttemptRecorded?: boolean;
  ledgerEvent: AiGatewayLedgerEvent;
  provider: string;
  model: string;
  promptVersion: string;
  traceId: string;
  usage: AiGatewayUsage;
  budget: { pricingVersion: string; estimatedCostUsd: number; providerCalls: number; premiumReview: boolean; softLimitReached: boolean };
}

export interface AiProviderRequest {
  model: string;
  contents: string;
  config: Record<string, unknown>;
}

export interface AiProviderResponse {
  text?: string;
  modelVersion?: string;
  usage?: Partial<AiGatewayUsage>;
}

export interface AiProvider {
  readonly id: string;
  generate(request: AiProviderRequest): Promise<AiProviderResponse>;
}

export interface AiGatewayRequest<T> {
  projectId: string;
  actor: AiGatewayActor;
  agentId: AgentId;
  promptVersion: string;
  responseSchemaId: string;
  responseSchema: unknown;
  systemInstruction: string;
  contents: string;
  inputArtifacts: readonly AiGatewayArtifactRef[];
  taskMode?: AiTaskMode;
  controlledTools?: readonly { registryToolId: string; name: string; description: string; parameters: Record<string, unknown> }[];
  temperature?: number;
  privacy: AiTaskPrivacyDeclaration;
  budget: AiBudgetDeclaration;
  feature?: string;
  section?: string;
  validateResponse(text: string): { valid: true; value: T } | { valid: false; errors: string[] };
}

export interface AiGatewayAttempt {
 traceId:string; timestamp:string; projectId:string; actorUid:string; actorRole:ProjectRole; agentId:AgentId;
 provider:string; model:string; promptVersion:string; responseSchemaId:string; inputArtifactIds:string[];
 requestDigest:string; sensitivity:string; includesRawUploads:boolean;
}
export type AiGatewayAttemptRecorder=(attempt:AiGatewayAttempt)=>Promise<void>;

export type AiGatewayEventRecorder = (event: AiGatewayLedgerEvent, outputArtifact?: AiGatewayOutputArtifact<unknown>) => Promise<void>;

export class AiGatewayError extends Error {
  constructor(message: string, readonly code: string, readonly ledgerEvent?: AiGatewayLedgerEvent) {
    super(message);
  }
}

const emptyUsage = (): AiGatewayUsage => ({ promptTokens: null, outputTokens: null, totalTokens: null });

export class GeminiAiProvider implements AiProvider {
  readonly id = "gemini";
  private readonly client: GoogleGenAI;
  constructor(apiKey: string) {
    if (!apiKey.trim()) throw new Error("GEMINI_API_KEY environment variable is missing.");
    this.client = new GoogleGenAI({ apiKey, httpOptions: { headers: { "User-Agent": "aistudio-build" } } });
  }
  async generate(request: AiProviderRequest): Promise<AiProviderResponse> {
    const response = await this.client.models.generateContent(request as Parameters<GoogleGenAI["models"]["generateContent"]>[0]);
    return {
      text: response.text,
      modelVersion: response.modelVersion,
      usage: {
        promptTokens: response.usageMetadata?.promptTokenCount,
        outputTokens: response.usageMetadata?.candidatesTokenCount,
        totalTokens: response.usageMetadata?.totalTokenCount,
      },
    };
  }
}

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const tokenCount = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

/** Translate only the bounded Gemini-style schema subset used by existing agents. */
export function strictProviderJsonSchema(schema: unknown, depth = 0): Record<string, unknown> {
  if (!record(schema) || depth > 12 || Object.keys(schema).some(k => !["type", "properties", "required", "items", "description", "enum", "additionalProperties", "minItems", "maxItems"].includes(k))) throw new AiGatewayError("Unsupported OpenRouter schema; configure an explicit supported JSON schema.", "INVALID_PROVIDER_SCHEMA");
  const type = typeof schema.type === "string" ? schema.type.toLowerCase() : "";
  if (!["object", "array", "string", "number", "integer", "boolean", "null"].includes(type)) throw new AiGatewayError("Unsupported OpenRouter schema type.", "INVALID_PROVIDER_SCHEMA");
  const result: Record<string, unknown> = { type };
  if (typeof schema.description === "string") result.description = schema.description;
  if (Array.isArray(schema.enum)) {
    if (schema.enum.some(v => !["string", "number", "boolean"].includes(typeof v) && v !== null)) throw new AiGatewayError("Unsupported schema enum.", "INVALID_PROVIDER_SCHEMA");
    result.enum = schema.enum;
  }
  if (type === "object") {
    if (!record(schema.properties) || Object.keys(schema.properties).length > 100 || schema.additionalProperties === true) throw new AiGatewayError("Object schema requires explicitly bounded properties.", "INVALID_PROVIDER_SCHEMA");
    const keys = Object.keys(schema.properties);
    if (!Array.isArray(schema.required) || schema.required.length !== keys.length || new Set(schema.required).size !== keys.length || !keys.every(key => (schema.required as unknown[]).includes(key))) throw new AiGatewayError("Strict OpenRouter schemas require all properties to be declared required.", "INVALID_PROVIDER_SCHEMA");
    result.properties = Object.fromEntries(Object.entries(schema.properties).map(([name, value]) => [name, strictProviderJsonSchema(value, depth + 1)]));
    result.required = [...keys]; result.additionalProperties = false;
  } else if (type === "array") {
    result.items = strictProviderJsonSchema(schema.items, depth + 1);
    for(const key of ["minItems","maxItems"] as const)if(schema[key]!==undefined){const count=schema[key];if(!Number.isSafeInteger(count)||Number(count)<0||Number(count)>200)throw new AiGatewayError("Unsupported array bounds.","INVALID_PROVIDER_SCHEMA");result[key]=count;}
    if(result.minItems!==undefined&&result.maxItems!==undefined&&Number(result.minItems)>Number(result.maxItems))throw new AiGatewayError("Invalid array bounds.","INVALID_PROVIDER_SCHEMA");
  } else if(schema.minItems!==undefined||schema.maxItems!==undefined)throw new AiGatewayError("Array bounds require an array schema.","INVALID_PROVIDER_SCHEMA");
  return result;
}

/** Server-only broker. The gateway is the only production caller; no tools are executed here. */
export class OpenRouterAiProvider implements AiProvider {
  readonly id = "openrouter";
  constructor(private readonly apiKey: string, private readonly fetchImpl: typeof fetch = fetch) {
    if (!apiKey.trim()) throw new AiGatewayError("OpenRouter API key is not configured.", "PROVIDER_NOT_CONFIGURED");
  }
  async generate(request: AiProviderRequest): Promise<AiProviderResponse> {
    const config = request.config;
    if (!isExactOpenRouterModel(request.model) || typeof config.systemInstruction !== "string" || !Number.isSafeInteger(config.maxOutputTokens) || Number(config.maxOutputTokens) < 1) throw new AiGatewayError("OpenRouter request is not configured correctly.", "INVALID_PROVIDER_REQUEST");
    // Existing gateway has no trusted external tool-result cycle. Reject before any provider call.
    if (config.tools !== undefined || config.toolConfig !== undefined) throw new AiGatewayError("OpenRouter controlled tools are not configured; no tool execution occurred.", "CONTROLLED_TOOLS_NOT_CONFIGURED");
    if (config.responseMimeType !== "application/json") throw new AiGatewayError("OpenRouter requires structured output mode.", "INVALID_PROVIDER_REQUEST");
    const schema = strictProviderJsonSchema(config.responseSchema);
    const body = { model: request.model, messages: [{ role: "system", content: config.systemInstruction }, { role: "user", content: request.contents }], stream: false,
      max_tokens: config.maxOutputTokens, ...(typeof config.temperature === "number" ? { temperature: config.temperature } : {}),
      response_format: { type: "json_schema", json_schema: { name: "tehqiq_proposal", strict: true, schema } },
      provider: { allow_fallbacks: false, require_parameters: true, data_collection: "deny", zdr: true } };
    let response: Response;
    try { response = await this.fetchImpl(OPENROUTER_ENDPOINT, { method: "POST", headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000), redirect: "error" }); }
    catch { throw new AiGatewayError("OpenRouter request failed or timed out.", "PROVIDER_NETWORK_ERROR"); }
    if (!response.ok) throw new AiGatewayError(`OpenRouter HTTP ${response.status}.`, response.status === 429 ? "PROVIDER_RATE_LIMITED" : "PROVIDER_HTTP_ERROR");
    let raw: unknown;
    try { raw = await response.json(); } catch { throw new AiGatewayError("OpenRouter returned malformed JSON.", "INVALID_PROVIDER_RESPONSE"); }
    if (!record(raw) || raw.error || raw.model !== request.model || !Array.isArray(raw.choices) || raw.choices.length !== 1 || !record(raw.choices[0])) throw new AiGatewayError("OpenRouter returned an unexpected model or malformed response.", "INVALID_PROVIDER_RESPONSE");
    const choice = raw.choices[0];
    if (choice.finish_reason !== "stop" || !record(choice.message) || choice.message.refusal || choice.message.tool_calls || typeof choice.message.content !== "string" || !choice.message.content.trim()) throw new AiGatewayError("OpenRouter returned incomplete output, a refusal or an unexecuted tool request.", "INVALID_PROVIDER_RESPONSE");
    if (!record(raw.usage) || !tokenCount(raw.usage.prompt_tokens) || !tokenCount(raw.usage.completion_tokens) || !tokenCount(raw.usage.total_tokens) || raw.usage.total_tokens !== raw.usage.prompt_tokens + raw.usage.completion_tokens) throw new AiGatewayError("OpenRouter token usage is missing or invalid.", "INVALID_PROVIDER_USAGE");
    return { text: choice.message.content, modelVersion: request.model, usage: { promptTokens: raw.usage.prompt_tokens, outputTokens: raw.usage.completion_tokens, totalTokens: raw.usage.total_tokens } };
  }
}

export interface OpenRouterTrustBinding {
  spendGate: OpenRouterSpendGate;
  // This callback must come from a trusted server classifier, not an HTTP request field.
  verifyInput?: (input: { projectId: string; actorUid: string; requestDigest: string; sensitivity: string }) => Promise<TrustedOpenRouterInput | null>;
}

/** A distinct non-generative capability of the central gateway. No model router
 * substitutes an LLM for local embeddings, no estimated tokens or scientific approval. */
export type EmbeddingGatewayAttempt={traceId:string;projectId:string;actorUid:string;actorRole:"Owner";timestamp:string;agentId:"literature-retrieval";feature:"Local semantic evidence";section:"Evidence retrieval (not manuscript authorship)";provider:string;model:string;modelVersion:string;modelKey:string;promptVersion:"local-embedding-v1";mode:"query"|"document";inputArtifactIds:string[];inputDigest:string;inputCount:number;dimension:number;selectionDigest:string};
export type EmbeddingGatewayTerminal={traceId:string;projectId:string;attemptDigest:string;timestamp:string;status:"Succeeded"|"Failed";providerCalls:1;usage:{inputCount:number;dimension:number;promptTokens:null;outputTokens:null;totalTokens:null};outputArtifactId:string|null;outputVectorDigests:string[];failureCode:string|null;scientificApproval:false;disposition:"Retrieval only—needs evidence review"|"No result"};
const embeddingPath=(p:string,collection:string,trace:string)=>`projects/${p}/${collection}/${trace}`;
export function exactEmbeddingTerminal(a:any,e:any){
 if(!a?.immutable||!a.attempt||a.digest!==digest(a.attempt)||!e?.immutable||!e.terminal||e.digest!==digest(e.terminal))return false;
 const v=a.attempt,t=e.terminal;
 return t.traceId===v.traceId&&t.projectId===v.projectId&&t.attemptDigest===a.digest&&t.providerCalls===1&&t.usage?.inputCount===v.inputCount&&t.usage.dimension===v.dimension&&t.scientificApproval===false&&t.usage?.promptTokens===null&&t.usage?.outputTokens===null&&t.usage?.totalTokens===null&&Array.isArray(t.outputVectorDigests)&&(t.status==="Succeeded"?t.outputArtifactId==="embedding-output-"+v.traceId&&t.outputVectorDigests.length===v.inputCount&&t.outputVectorDigests.every((h:unknown)=>typeof h==="string"&&/^[a-f0-9]{64}$/.test(h))&&t.failureCode===null&&t.disposition==="Retrieval only—needs evidence review":t.status==="Failed"&&t.outputArtifactId===null&&t.outputVectorDigests.length===0&&t.failureCode==="EMBEDDING_PROVIDER_FAILED"&&t.disposition==="No result");
}
export class AiGateway {
  static async executeEmbedding(input:{projectId:string;actor:{uid:string;role:string};store:AtomicWorkflowStore;adapter:SemanticAdapter;mode:"query"|"document";texts:readonly string[];inputArtifactIds:readonly string[];selectionDigest:string;authorize:(tx:WorkflowTransaction)=>Promise<void>}){
    const {projectId,actor,store,adapter,mode,texts,inputArtifactIds,selectionDigest}=input,model=adapter.model;
    if(actor.role!=="Owner"||!actor.uid||!projectId||!texts.length||texts.length>16||texts.some(t=>typeof t!=="string"||!t.trim()||t.length>2000)||inputArtifactIds.length<1||inputArtifactIds.length>64||new Set(inputArtifactIds).size!==inputArtifactIds.length||inputArtifactIds.some(id=>typeof id!=="string"||id.length>200||!id)||!(/^[a-f0-9]{64}$/).test(selectionDigest)||!Number.isSafeInteger(model.dimension)||model.dimension<2||model.dimension>2048||model.config.transport!=="loopback-v1")throw new AiGatewayError("Exact bounded local embedding scope required.","INVALID_EMBEDDING_SCOPE");
    const traceId=randomUUID(),attempt:EmbeddingGatewayAttempt={traceId,projectId,actorUid:actor.uid,actorRole:"Owner",timestamp:new Date().toISOString(),agentId:"literature-retrieval",feature:"Local semantic evidence",section:"Evidence retrieval (not manuscript authorship)",provider:model.providerId,model:model.modelId,modelVersion:model.modelVersion,modelKey:digest(model),promptVersion:"local-embedding-v1",mode,inputArtifactIds:[...inputArtifactIds],inputDigest:digest({mode,texts}),inputCount:texts.length,dimension:model.dimension,selectionDigest};
    const ap=embeddingPath(projectId,"aiEmbeddingAttempts",traceId),ep=embeddingPath(projectId,"aiEmbeddingEvents",traceId),attemptDigest=digest(attempt);
    await store.transaction(async tx=>{await input.authorize(tx);if(await tx.get(ap)!==null||await tx.get(ep)!==null)throw new AiGatewayError("Embedding trace replay.","LEDGER_ATTEMPT_UNAVAILABLE");tx.create(ap,{immutable:true,attempt,digest:attemptDigest});});
    let vectors:number[][]|null=null;
    try{const raw=await adapter.embed(texts,mode);if(!Array.isArray(raw)||raw.length!==texts.length)throw Error("Embedding count mismatch.");vectors=raw.map(v=>normalizeVector(v,model.dimension));}catch{/* No output, no fallback. */}
    const terminal:EmbeddingGatewayTerminal={traceId,projectId,attemptDigest,timestamp:new Date().toISOString(),status:vectors?"Succeeded":"Failed",providerCalls:1,usage:{inputCount:texts.length,dimension:model.dimension,promptTokens:null,outputTokens:null,totalTokens:null},outputArtifactId:vectors?"embedding-output-"+traceId:null,outputVectorDigests:vectors?vectors.map(v=>digest(v)):[],failureCode:vectors?null:"EMBEDDING_PROVIDER_FAILED",scientificApproval:false,disposition:vectors?"Retrieval only—needs evidence review":"No result"};
    // Even if access was revoked after dispatch, record the already-attempted
    // provider's terminal outcome; route revalidates current rights before use.
    await store.transaction(async tx=>{const a=await tx.get(ap);if(!exactEmbeddingTerminal(a,{immutable:true,terminal,digest:digest(terminal)})||await tx.get(ep)!==null)throw new AiGatewayError("Embedding terminal identity invalid.","LEDGER_WRITE_FAILED");tx.create(ep,{immutable:true,terminal,digest:digest(terminal)});});
    if(!vectors)throw new AiGatewayError("Local embedding provider failed safely.","EMBEDDING_PROVIDER_FAILED");
    return {traceId,vectors};
  }

  constructor(
    private readonly router: AiModelRouter,
    private readonly providers: ReadonlyMap<string, AiProvider>,
    private readonly privacyRouter: PrivacyAwareTaskRouter,
    private readonly budgetGuard: AiBudgetGuard,
    private readonly recordEvent: AiGatewayEventRecorder,
    private readonly now: () => string = () => new Date().toISOString(),
    private readonly createTraceId: () => string = () => randomUUID(),
    private readonly brokerTrust?: OpenRouterTrustBinding,
    private readonly recordAttempt?: AiGatewayAttemptRecorder,
    private readonly runtimeGuard?: RuntimeGuard,
  ) {}

  async execute<T>(request: AiGatewayRequest<T>): Promise<AiGatewayResult<T>> {
    const runtimeError=this.runtimeGuard?.(request);if(runtimeError)throw new AiGatewayError(runtimeError,"AGENT_RUNTIME_BLOCKED");
    const contract = agentRegistry.get(request.agentId);
    if (!contract || !request.projectId.trim() || !request.actor.uid.trim() || !contract.permissions.roles.includes(request.actor.role)) {
      throw new AiGatewayError("AI gateway authorization failed.", "AUTHORIZATION_FAILED");
    }
    if (contract.modelTier === "Deterministic") throw new AiGatewayError("Deterministic agents cannot use a language-model provider.", "AGENT_PROVIDER_MISMATCH");
    if (!request.promptVersion.trim() || !request.responseSchemaId.trim() || !request.systemInstruction.trim() || !request.contents.trim()) throw new AiGatewayError("AI gateway request metadata is incomplete.", "INVALID_REQUEST");
    const feature = request.feature?.trim() || request.agentId;
    const section = request.section?.trim() || "Unspecified (researcher input required)";
    const ids = new Set<string>();
    for (const artifact of request.inputArtifacts) {
      if (!artifact.id.trim() || !contract.allowedInputArtifacts.includes(artifact.type) || ids.has(artifact.id)) throw new AiGatewayError("AI gateway input artifacts are missing, duplicated, or outside the agent contract.", "INVALID_ARTIFACTS");
      ids.add(artifact.id);
    }
    const traceId = this.createTraceId();
    const timestamp = this.now();
    const taskMode = request.taskMode || "Structured Output";
    const controlledTools = request.controlledTools || [];
    if (taskMode === "Controlled Tools") {
      if (!controlledTools.length || controlledTools.some((tool) => !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(tool.name) || !tool.description.trim() || !contract.allowedTools.includes(tool.registryToolId))) throw new AiGatewayError("Controlled tool task contains an undeclared or malformed function.", "INVALID_TOOLS");
    } else if (controlledTools.length) {
      throw new AiGatewayError("Structured-output tasks cannot attach function tools.", "INVALID_TOOLS");
    }
    const baseRoute = this.router.route(request.agentId, taskMode);
    let route;
    try {
      route = this.privacyRouter.route(baseRoute, request.privacy, taskMode);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Cannot Run Under Current Privacy Mode";
      throw new AiGatewayError(message, message === "Cannot Run Under Current Privacy Mode" ? "PRIVACY_MODE_BLOCKED" : "INVALID_PRIVACY_DECLARATION");
    }
    const provider = this.providers.get(route.provider);
    if (!provider) throw new AiGatewayError(`AI provider '${route.provider}' is Not Configured.`, "PROVIDER_NOT_CONFIGURED");
    let trustedInput: TrustedOpenRouterInput | null = null;
    if (route.provider === "openrouter") {
      if (taskMode === "Controlled Tools") throw new AiGatewayError("OpenRouter controlled tools are not configured; no tool execution occurred.", "CONTROLLED_TOOLS_NOT_CONFIGURED");
      // Reject invalid preflight before a budget reservation or attempted provider call.
      strictProviderJsonSchema(request.responseSchema);
      if (!this.brokerTrust?.spendGate) throw new AiGatewayError("OpenRouter durable spend gate is Not Configured.", "DURABLE_BUDGET_NOT_CONFIGURED");
      if (!this.brokerTrust.verifyInput) throw new AiGatewayError("OpenRouter trusted input classification is Not Configured.", "TRUSTED_INPUT_REQUIRED");
      const requestDigest = digestOpenRouterRequest({ projectId: request.projectId, actorUid: request.actor.uid, agentId: request.agentId, model: route.model, promptVersion: request.promptVersion, responseSchemaId: request.responseSchemaId, responseSchema: request.responseSchema, systemInstruction: request.systemInstruction, contents: request.contents, artifacts: request.inputArtifacts, privacy: request.privacy, budget: request.budget });
      try { trustedInput = await this.brokerTrust.verifyInput({ projectId: request.projectId, actorUid: request.actor.uid, requestDigest, sensitivity: route.sensitivity }); }
      catch { throw new AiGatewayError("OpenRouter trusted input classification failed.", "TRUSTED_INPUT_REQUIRED"); }
      if (!trustedInput || trustedInput.source !== "TrustedServer" || trustedInput.projectId !== request.projectId || trustedInput.actorUid !== request.actor.uid || trustedInput.requestDigest !== requestDigest || trustedInput.sensitivity !== route.sensitivity || !["Public", "Internal"].includes(trustedInput.sensitivity) || trustedInput.includesRawUploads !== false || typeof trustedInput.operationId !== "string" || !trustedInput.operationId.trim() || trustedInput.operationId.length > 200) throw new AiGatewayError("OpenRouter requires exact trusted input classification and operation identity.", "TRUSTED_INPUT_REQUIRED");
    }
    let reservation: AiBudgetReservation;
    try {
      reservation = route.provider === "openrouter"
        ? await this.brokerTrust!.spendGate.reserve({ projectId: request.projectId, actorUid: request.actor.uid, model: route.model, tier: route.tier, declaration: request.budget, operationId: trustedInput!.operationId, requestDigest: trustedInput!.requestDigest })
        : this.budgetGuard.authorize({ projectId: request.projectId, actorUid: request.actor.uid, provider: route.provider, model: route.model, tier: route.tier, declaration: request.budget });
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI budget authorization failed.";
      const code = message.includes("replay") || message.includes("identity conflict") ? "BROKER_OPERATION_REPLAY" : message.includes("hard budget") ? "HARD_BUDGET_EXCEEDED" : message.includes("loop limit") ? "AGENT_LOOP_LIMIT_REACHED" : message.includes("routing threshold") ? "BUDGET_ROUTING_THRESHOLD" : "BUDGET_CONFIGURATION_ERROR";
      throw new AiGatewayError(message, code);
    }
    let usage = emptyUsage();
    let providerCalls = 0;
    let budgetResult: (ReturnType<AiBudgetGuard["settle"]> & { settlementState?: string }) | undefined;
    let durableSettlementAttempted = false;
    let attemptRecorded=false;
    const settleBudget = async () => {
      if (route.provider !== "openrouter") return this.budgetGuard.settle(reservation, { inputTokens: usage.promptTokens, outputTokens: usage.outputTokens }, providerCalls);
      // A failed/ambiguous transaction cannot permit a response or a retry of the provider.
      durableSettlementAttempted = true;
      try { return await this.brokerTrust!.spendGate.settle(reservation, { inputTokens: usage.promptTokens, outputTokens: usage.outputTokens }); }
      catch { throw new AiGatewayError("Durable OpenRouter settlement uncertain; reservation retained and proposal withheld.", "DURABLE_SETTLEMENT_UNCERTAIN"); }
    };
    try {
      if (route.provider === "openrouter" && (!Number.isSafeInteger(reservation.expiresAt) || Date.now() >= reservation.expiresAt!)) throw new AiGatewayError("OpenRouter reservation expired before provider use; proposal withheld.", "BUDGET_RESERVATION_EXPIRED");
      if(this.recordAttempt){
        const requestDigest=createHash("sha256").update(JSON.stringify({agentId:request.agentId,projectId:request.projectId,actorUid:request.actor.uid,promptVersion:request.promptVersion,responseSchemaId:request.responseSchemaId,responseSchema:request.responseSchema,systemInstruction:request.systemInstruction,contents:request.contents,artifacts:request.inputArtifacts,privacy:request.privacy,budget:request.budget,route})).digest("hex");
        try{await this.recordAttempt({traceId,timestamp,projectId:request.projectId,actorUid:request.actor.uid,actorRole:request.actor.role,agentId:request.agentId,provider:provider.id,model:route.model,promptVersion:request.promptVersion,responseSchemaId:request.responseSchemaId,inputArtifactIds:[...ids],requestDigest,sensitivity:route.sensitivity,includesRawUploads:route.includesRawUploads});attemptRecorded=true;}
        catch{throw new AiGatewayError("Durable pre-call attempt unavailable or replayed; no provider call made.","LEDGER_ATTEMPT_UNAVAILABLE");}
      }
      let response: AiProviderResponse | undefined;
      let lastProviderError: unknown;
      for (let attempt = 0; attempt < reservation.maxProviderCalls; attempt += 1) {
        providerCalls += 1;
        try {
          response = await provider.generate({
            model: route.model,
            contents: request.contents,
            config: taskMode === "Controlled Tools"
              ? { systemInstruction: request.systemInstruction, temperature: request.temperature, maxOutputTokens: request.budget.maxOutputTokens, tools: [{ functionDeclarations: controlledTools.map(({ name, description, parameters }) => ({ name, description, parameters })) }], toolConfig: { functionCallingConfig: { mode: "ANY", allowedFunctionNames: controlledTools.map(({ name }) => name) } } }
              : { systemInstruction: request.systemInstruction, temperature: request.temperature, maxOutputTokens: request.budget.maxOutputTokens, responseMimeType: "application/json", responseSchema: request.responseSchema },
          });
          break;
        } catch (error) { lastProviderError = error; }
      }
      if (!response) throw lastProviderError || new Error("AI provider execution failed.");
      usage = { promptTokens: response.usage?.promptTokens ?? null, outputTokens: response.usage?.outputTokens ?? null, totalTokens: response.usage?.totalTokens ?? null };
      if (!response.text) throw new AiGatewayError("AI provider returned no output.", "EMPTY_PROVIDER_OUTPUT");
      const validated = request.validateResponse(response.text);
      if (validated.valid === false) throw new AiGatewayError(`AI response validation failed: ${validated.errors.join("; ")}`, "SCHEMA_VALIDATION_FAILED");
      const budget = await settleBudget();
      budgetResult = budget;
      if ("settlementState" in budget && budget.settlementState === "ExpiredCharged") throw new AiGatewayError("OpenRouter reservation expired; proposal withheld.", "BUDGET_RESERVATION_EXPIRED");
      if (route.provider === "openrouter" && budget.estimatedCostUsd > reservation.estimatedMaximumCostUsd) throw new AiGatewayError("Measured token cost exceeded the reservation; proposal withheld.", "BUDGET_RESERVATION_OVERRUN");
      const outputArtifact: AiGatewayOutputArtifact<T> = {
        id: `ai-output-${traceId}`, projectId: request.projectId, agentId: request.agentId, traceId,
        schemaId: request.responseSchemaId, status: "AI Suggested—Needs Researcher Review", createdAt: timestamp, data: validated.value,
      };
      const ledgerEvent: AiGatewayLedgerEvent = {
        id: `ai-ledger-${traceId}`, traceId, timestamp, projectId: request.projectId, actorUid: request.actor.uid,
        actorEmail: request.actor.email || "Not available", actorRole: request.actor.role, agentId: request.agentId,
        provider: provider.id, model: response.modelVersion || route.model, promptVersion: request.promptVersion,
        responseSchemaId: request.responseSchemaId, inputArtifactIds: [...ids], outputArtifactId: outputArtifact.id,
        status: "Succeeded", usage, usageCompleteness:providerCalls===1&&[usage.promptTokens,usage.outputTokens,usage.totalTokens].every(tokenCount)&&usage.totalTokens===usage.promptTokens!+usage.outputTokens!?"Reported single response":"Unknown/Incomplete",
        privacyMode: route.privacyMode, sensitivity: route.sensitivity, includesRawUploads: route.includesRawUploads,
        pricingVersion: budget.pricingVersion, estimatedCostUsd: budget.estimatedCostUsd, providerCalls: budget.providerCalls,
        premiumReview: reservation.premiumReview, softBudgetReached: budget.softLimitReached,
        feature, section, disposition: "Proposed",
      };
      try{await this.recordEvent(ledgerEvent, outputArtifact);}catch{throw new AiGatewayError("Terminal ledger/output persistence uncertain; proposal withheld.","LEDGER_WRITE_FAILED");}
      return { outputArtifact, ledgerEvent, durableAttemptRecorded:attemptRecorded, provider: ledgerEvent.provider, model: ledgerEvent.model, promptVersion: request.promptVersion, traceId, usage, budget };
    } catch (error) {
      if (route.provider === "openrouter" && durableSettlementAttempted && !budgetResult) throw new AiGatewayError("Durable OpenRouter settlement uncertain; reservation retained and proposal withheld.", "DURABLE_SETTLEMENT_UNCERTAIN");
      const budget = budgetResult || await settleBudget();
      if(this.recordAttempt&&!attemptRecorded)throw new AiGatewayError("Durable pre-call attempt unavailable or replayed; no provider call made.","LEDGER_ATTEMPT_UNAVAILABLE");
      const gatewayError = error instanceof AiGatewayError ? error : new AiGatewayError("AI provider execution failed.", "PROVIDER_FAILURE");
      const ledgerEvent: AiGatewayLedgerEvent = {
        id: `ai-ledger-${traceId}`, traceId, timestamp, projectId: request.projectId, actorUid: request.actor.uid,
        actorEmail: request.actor.email || "Not available", actorRole: request.actor.role, agentId: request.agentId,
        provider: provider.id, model: route.model, promptVersion: request.promptVersion, responseSchemaId: request.responseSchemaId,
        inputArtifactIds: [...ids], outputArtifactId: null, status: "Failed", usage, usageCompleteness:"Unknown/Incomplete", failureCode: gatewayError.code,
        privacyMode: route.privacyMode, sensitivity: route.sensitivity, includesRawUploads: route.includesRawUploads,
        pricingVersion: budget.pricingVersion, estimatedCostUsd: budget.estimatedCostUsd, providerCalls: budget.providerCalls,
        premiumReview: reservation.premiumReview, softBudgetReached: budget.softLimitReached,
        feature, section, disposition: "Rejected",
      };
      try { await this.recordEvent(ledgerEvent); } catch { throw new AiGatewayError("AI gateway failure audit could not be recorded.", "LEDGER_WRITE_FAILED", ledgerEvent); }
      throw new AiGatewayError(gatewayError.message, gatewayError.code, ledgerEvent);
    }
  }
}
