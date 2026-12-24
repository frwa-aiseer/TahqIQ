import {validateFirebaseClientEnv} from "../lib/firebaseConfig";
import {existsSync} from "node:fs";
import {createLocalSemanticAdapter} from "./governedSemanticEmbedding";
import {readAiModelConfiguration} from "./modelRouter";
import {parseAiPricingConfiguration,parseAiBudgetPolicy} from "./aiBudgetGuard";
import {parseOpenRouterSpendPolicy} from "./openRouterSpendGate";
import {readLocalProviderLocation} from "./privacyTaskRouter";
type Gate={name:string;status:"configured-unverified"|"disabled"|"blocked";reason:string;next:string};
const emulator=(env:NodeJS.ProcessEnv)=>!!(env.FIREBASE_AUTH_EMULATOR_HOST||env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_STORAGE_EMULATOR_HOST||env.VITE_TEHQIQ_LOCAL_EMULATORS==="1");
const check=(fn:()=>boolean)=>{try{return fn();}catch{return false;}};
/** Non-emulator privileged requests require one explicitly configured exact
 * project identity. No ADC/GCLOUD fallback may silently select another project. */
export function configuredFirebaseProjectId(env:NodeJS.ProcessEnv):string|null{
 if(emulator(env))return null;
 const client=validateFirebaseClientEnv(env);if(client.status!=="Configured")return null;
 const id=env.FIREBASE_ADMIN_PROJECT_ID;
 if(!id||id!==client.config.projectId||id.startsWith("demo-")||
  (env.GCLOUD_PROJECT!==undefined&&env.GCLOUD_PROJECT!==id)||
  (env.GOOGLE_CLOUD_PROJECT!==undefined&&env.GOOGLE_CLOUD_PROJECT!==id))return null;
 return id;
}
export function assertAdminProjectScope(id:string|null,existing?:string){
 if(!id||(existing!==undefined&&existing!==id))throw Error("Trusted Firebase project scope Not Configured or mismatched.");
 return id;
}
/** Vite-generated public filenames only. Encoded traversal, server files,
 * source maps and arbitrary paths are not a client asset. */
export function isPublicClientAssetPath(pathname:string){
 try{return /^\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{6,}\.(?:js|css|png|jpg|jpeg|svg|webp|woff2?|ttf|ico|avif)$/.test(decodeURIComponent(pathname))&&!decodeURIComponent(pathname).includes("..");}catch{return false;}
}
/** Only syntax/configured presence is inspected; never perform network probes,
 * access credentials, report secrets or infer deployed acceptance. */
export function productionReadiness(env:NodeJS.ProcessEnv,platform=process.platform,arch=process.arch,hasFile=existsSync){
 const gates:Gate[]=[];
 const add=(name:string,status:Gate["status"],reason:string,next:string)=>gates.push({name,status,reason,next});
 add("Environment",env.NODE_ENV==="production"&&!emulator(env)?"configured-unverified":"blocked","Production mode without emulator/fixture trust required. Local UAT does not establish hosted acceptance.","Verify exact target release environment and disabled fixture trust.");
 add("Compiled client and server",["dist/index.html","dist/server.cjs"].every(hasFile)?"configured-unverified":"blocked","File presence is not a build, route, integrity or release test.","Build exact commit and verify protected compiled routes on target.");
 add("Firebase configuration",configuredFirebaseProjectId(env)?"configured-unverified":"blocked","Valid matching explicit non-demo client/Admin project IDs and no contradictory cloud project scope required.","Configure one exact approved project; verify target named-user Auth and Admin scope.");
 add("Firebase Auth, IAM and deployed rules","blocked","Credential presence does not verify target Auth, IAM, Firestore or Storage rules.","Run authorized target two-user and denied cross-project checks; independently inspect deployed rules.");
 add("Confidential storage","blocked","New private-file service remains disabled outside isolated acceptance; historical distributed bearer tokens are not revoked by rules.","Verify target bucket IAM and native token-free upload/read; administrator-reviewed historical token remediation before enabling.");
 add("Recovery and rollback","blocked","Local synthetic transaction rollback and recovery exercises are not a target backup, restore drill or migration acceptance.","Record independently recoverable target backup, tested isolation, exact scope/version restore and rollback plan before release.");
 add("Local PDF sandbox",platform==="linux"&&arch==="x64"&&["/usr/bin/bwrap","/usr/bin/prlimit","/usr/bin/pdfinfo","/usr/bin/pdftotext"].every(hasFile)?"configured-unverified":"blocked","Executable presence and supported host shape only; not actual sandbox acceptance.","Run bounded parser isolation probe on target; otherwise PDF ingestion remains unavailable.");
 add("Local semantic retrieval",env.TEHQIQ_SEMANTIC_LOCAL_ENABLED!=="true"?"disabled":createLocalSemanticAdapter(env)?"configured-unverified":"blocked","Explicit numeric-loopback adapter, exact model/version/dimension/kind; no model call performed.","Verify actual target model identity, lawful local setup and evidence-based retrieval benchmark.");
 const localConfigured=check(()=>{const u=new URL(env.TEHQIQ_LOCAL_LLM_ENDPOINT||""),model=env.TEHQIQ_LOCAL_LLM_MODEL?.trim(),pricing=parseAiPricingConfiguration(env.TEHQIQ_AI_PRICING_CONFIG_JSON);parseAiBudgetPolicy(env.TEHQIQ_AI_BUDGET_POLICY_JSON);return ["http:","https:"].includes(u.protocol)&&["127.0.0.1","[::1]"].includes(u.hostname)&&!u.username&&!u.password&&!u.search&&!u.hash&&readLocalProviderLocation(env)==="Local"&&!!model&&pricing.entries.some(e=>e.provider==="local-general-llm"&&e.model===model);});
 add("Local language model",!env.TEHQIQ_LOCAL_LLM_ENDPOINT?"disabled":localConfigured?"configured-unverified":"blocked","Numeric loopback, explicit local location/model identity, matching prices and valid policy syntax required; provider health not checked.","Configure and validate authorized local-only model with bounded synthetic proposals.");
 const enabled=env.TEHQIQ_OPENROUTER_ENABLED?.trim();
 const openRouterValid=check(()=>{const config=readAiModelConfiguration(env),pricing=parseAiPricingConfiguration(env.TEHQIQ_AI_PRICING_CONFIG_JSON);parseOpenRouterSpendPolicy(env.TEHQIQ_OPENROUTER_SPEND_POLICY_JSON);parseAiBudgetPolicy(env.TEHQIQ_AI_BUDGET_POLICY_JSON);return !!env.OPENROUTER_API_KEY?.trim()&&!!config.openRouter&&Object.values(config.openRouter).every(model=>pricing.entries.some(e=>e.provider==="openrouter"&&e.model===model));});
 add("OpenRouter",!enabled||enabled==="false"?"disabled":enabled==="true"&&openRouterValid?"configured-unverified":"blocked","Explicit opt-in, exact tier model IDs, matching price entries and valid durable spend and request policies required. No external request performed.","Verify authorized scoped budget, current model availability and exact Public consent before any real provider acceptance.");
 const gemini=check(()=>{const m=readAiModelConfiguration(env),p=parseAiPricingConfiguration(env.TEHQIQ_AI_PRICING_CONFIG_JSON);parseAiBudgetPolicy(env.TEHQIQ_AI_BUDGET_POLICY_JSON);return !!env.GEMINI_API_KEY?.trim()&&[m.fast,m.main,m.review].every(model=>p.entries.some(e=>e.provider==="gemini"&&e.model===model));});
 add("Gemini",!env.GEMINI_API_KEY?"disabled":gemini?"configured-unverified":"blocked","Key presence plus valid model/pricing/request policy syntax only; no live provider or privacy acceptance.","Verify current authorized provider, exact approved input and actual ledger before use.");
 add("Other providers and registries","blocked","Official registry and model/provider acceptance, verified source and privacy remain unverified; synthetic fixtures are not evidence.","Validate real authorized official provider responses and source provenance separately.");
 add("Publication readiness","blocked","External outlet requirements, author and human final review and production deployment acceptance are separate.","Resolve exact current scientific, author, ethics, outlet and final release gates; no automatic submission.");
 return {ready:false as const,scope:"Configuration-only diagnostics; no network, live credentials, provider calls, backup or production acceptance.",gates};
}
