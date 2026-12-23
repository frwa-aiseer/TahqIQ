import { agentRegistry, type AgentId } from "./agentRegistry";

export type AiModelTier = "FAST" | "MAIN" | "REVIEW";
export type AiTaskMode = "Structured Output" | "Controlled Tools";
export interface AiModelRoute { provider: string; model: string; tier: AiModelTier; taskMode: AiTaskMode }
export interface AiModelRouter { route(agentId: AgentId, taskMode: AiTaskMode): AiModelRoute }
export interface AiModelConfiguration { provider: "gemini"; fast: string; main: string; review: string; openRouter?: Readonly<Partial<Record<AiModelTier, string>>> }

const DEFAULT_MODEL = "gemini-3.6-flash";
const REVIEW_AGENTS = new Set<AgentId>(["peer-review", "compliance", "integrity-review"]);

function configuredModel(value: string | undefined, fallback: string, variable: string): string {
  const model = value?.trim() || fallback;
  if (!model || model.length > 200 || /\s/.test(model)) throw new Error(`${variable} contains an invalid model ID.`);
  return model;
}

export function isExactOpenRouterModel(value: unknown): value is string {
  // No auto routers, model arrays, aliases, or routing modifiers.
  return typeof value === "string" && value.length <= 200 && /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*(?::free)?$/i.test(value) && !value.toLowerCase().startsWith("openrouter/");
}

export function readAiModelConfiguration(env: Record<string, string | undefined>): AiModelConfiguration {
  const base = { provider: "gemini" as const, fast: configuredModel(env.TEHQIQ_MODEL_FAST, DEFAULT_MODEL, "TEHQIQ_MODEL_FAST"), main: configuredModel(env.TEHQIQ_MODEL_MAIN, DEFAULT_MODEL, "TEHQIQ_MODEL_MAIN"), review: configuredModel(env.TEHQIQ_MODEL_REVIEW, DEFAULT_MODEL, "TEHQIQ_MODEL_REVIEW") };
  const enabled = env.TEHQIQ_OPENROUTER_ENABLED?.trim();
  if (enabled && enabled !== "true" && enabled !== "false") throw new Error("TEHQIQ_OPENROUTER_ENABLED must be true or false.");
  if (enabled !== "true") return Object.freeze(base);
  const openRouter: Partial<Record<AiModelTier, string>> = {};
  for (const tier of ["FAST", "MAIN", "REVIEW"] as const) {
    const model = env[`TEHQIQ_OPENROUTER_MODEL_${tier}`]?.trim();
    if (model) {
      if (!isExactOpenRouterModel(model)) throw new Error(`TEHQIQ_OPENROUTER_MODEL_${tier} must be an exact model slug, not a router or routing modifier.`);
      openRouter[tier] = model;
    }
  }
  if (!Object.keys(openRouter).length) throw new Error("OpenRouter enabled without a configured model tier.");
  return Object.freeze({ ...base, openRouter: Object.freeze(openRouter) });
}

export class ConfigurableModelRouter implements AiModelRouter {
  constructor(private readonly configuration: AiModelConfiguration) {}
  route(agentId: AgentId, taskMode: AiTaskMode): AiModelRoute {
    const contract = agentRegistry.get(agentId);
    if (!contract) throw new Error(`Agent '${agentId}' is not registered.`);
    const tier: AiModelTier = REVIEW_AGENTS.has(agentId) ? "REVIEW" : contract.modelTier === "Language—Standard" ? "FAST" : "MAIN";
    const key = tier.toLowerCase() as "fast" | "main" | "review";
    const openRouterModel = this.configuration.openRouter?.[tier];
    return Object.freeze({ provider: openRouterModel ? "openrouter" : this.configuration.provider, model: openRouterModel || this.configuration[key], tier, taskMode });
  }
}

export function createModelRouterFromEnv(env: Record<string, string | undefined> = process.env): ConfigurableModelRouter {
  return new ConfigurableModelRouter(readAiModelConfiguration(env));
}
