import {validateFirebaseClientEnv} from "../lib/firebaseConfig";
import {existsSync} from "node:fs";
type Gate={name:string;status:"configured-unverified"|"disabled"|"blocked";reason:string};
export function productionReadiness(env:NodeJS.ProcessEnv,platform=process.platform,arch=process.arch,hasFile=existsSync){
 const gates:Gate[]=[];
 const add=(name:string,status:Gate["status"],reason:string)=>gates.push({name,status,reason});
 const emulator=!!(env.FIREBASE_AUTH_EMULATOR_HOST||env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_STORAGE_EMULATOR_HOST||env.VITE_TEHQIQ_LOCAL_EMULATORS==="1");
 add("Environment",env.NODE_ENV==="production"&&!emulator?"configured-unverified":"blocked","Production build and no emulator/fixture trust required; local UAT is not production acceptance.");
 const configured=validateFirebaseClientEnv(env).status==="Configured";
 const same=!!env.FIREBASE_ADMIN_PROJECT_ID&&env.FIREBASE_ADMIN_PROJECT_ID===env.VITE_FIREBASE_PROJECT_ID&&!env.FIREBASE_ADMIN_PROJECT_ID.startsWith("demo-");
 add("Firebase configuration",configured&&same?"configured-unverified":"blocked","Matching non-demo client and Admin project required; actual ADC/IAM, deployed rules and named-user Auth are not verified by presence of settings.");
 add("Confidential storage","blocked","All raw object and legacy metadata access is denied by proposed local-tested rules; server-only reads never return bearer URLs. Historical distributed tokens are not revoked by rules. Actual target-bucket IAM/token lifecycle, administrator-reviewed remediation and deployment migration order remain unverified.");
 add("Local PDF sandbox",platform==="linux"&&arch==="x64"&&["/usr/bin/bwrap","/usr/bin/prlimit","/usr/bin/pdfinfo","/usr/bin/pdftotext"].every(hasFile)?"configured-unverified":"blocked","Actual deployed sandbox probe and resource isolation must pass; executable existence is not acceptance.");
 const openRouter=env.TEHQIQ_OPENROUTER_ENABLED==="true";
 add("OpenRouter",!openRouter?"disabled":env.OPENROUTER_API_KEY&&env.TEHQIQ_OPENROUTER_SPEND_POLICY_JSON&&env.TEHQIQ_AI_PRICING_CONFIG_JSON?"configured-unverified":"blocked","Explicit opt-in, exact provider/model prices, durable scoped budget, approved Public input and live acceptance are required; no credentials printed.");
 add("Other providers and registries","blocked","Live official registry and model/provider acceptance, privacy and approved budget remain unverified; synthetic fixtures are not evidence.");
 add("Publication readiness","blocked","External outlet requirements, author and human final review and production deployment acceptance remain separate.");
 return {ready:false,gates};
}
