import {createHash,createPrivateKey} from "node:crypto";
import {existsSync,lstatSync,readFileSync,readdirSync} from "node:fs";
import {isAbsolute,resolve} from "node:path";
import {FIREBASE_CLIENT_ENV_KEYS,validateFirebaseClientEnv} from "../lib/firebaseConfig";
import {configuredFirebaseProjectId,isPublicClientAssetPath} from "./productionReadiness";
const sha=(b:string|Buffer)=>createHash("sha256").update(b).digest("hex");
const digest=(v:unknown)=>sha(JSON.stringify(v));
const obj=(v:unknown):v is Record<string,any>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function deploymentPort(env:Record<string,string|undefined>,fixture=false){
 const raw=env.PORT??"3000";
 if(!/^[1-9][0-9]{0,4}$/.test(raw)||Number(raw)>65535||fixture&&raw!=="3000")throw Error("Invalid configured service port.");
 return Number(raw);
}
export function deploymentHost(env:Record<string,string|undefined>,fixture=false){
 const host=env.TEHQIQ_BIND_HOST??(fixture?"127.0.0.1":"0.0.0.0");
 if(!["127.0.0.1","0.0.0.0"].includes(host)||fixture&&host!=="127.0.0.1")throw Error("Invalid configured service binding.");
 return host;
}
/** Only six public Firebase Web identifiers. Vite must not embed arbitrary prefixed secrets. */
export function clientBuildBinding(env:Record<string,unknown>,mode:string){
 const allowed=new Set<string>(FIREBASE_CLIENT_ENV_KEYS);
 if(mode==="production"&&Object.keys(env).some(k=>k.startsWith("VITE_")&&!allowed.has(k)))throw Error("Unexpected public build variable; only explicit Firebase Web fields are permitted.");
 const values=FIREBASE_CLIENT_ENV_KEYS.map(key=>[key,typeof env[key]==="string"?String(env[key]).trim():""]);
 return {schema:"client-config-binding-v1",mode,configStatus:validateFirebaseClientEnv(env).status,publicConfigDigest:digest(values),emulatorRequested:env.VITE_TEHQIQ_LOCAL_EMULATORS==="1"};
}
function regularFile(root:string,path:string,max=25_000_000){
 const full=resolve(root,path),info=lstatSync(full);if(!info.isFile()||info.isSymbolicLink()||info.size<1||info.size>max)throw Error("Release artifact invalid.");
 return readFileSync(full);
}
export function createReleaseArtifactManifest(root=process.cwd()){
 const dir=resolve(root,"dist/assets"),entries=readdirSync(dir).sort();
 if(!entries.length||entries.length>200||entries.some(x=>!isPublicClientAssetPath("/"+x)))throw Error("Release client assets outside bounded allowlist.");
 const paths=["dist/index.html","dist/server.cjs","dist/client-config-binding.json","assets/csl/chicago-author-date.csl","assets/csl/ieee.csl",...entries.map(x=>"dist/assets/"+x)].sort();
 const files=paths.map(path=>{const b=regularFile(root,path);return {path,size:b.length,sha256:sha(b)};});
 const index=regularFile(root,"dist/index.html").toString("utf8");
 const links=[...index.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1]);
 if(!links.length||links.some(x=>!entries.includes(x.slice("/assets/".length))))throw Error("Release index asset reference invalid.");
 return {schema:"release-artifact-v1",files,artifactDigest:digest(files)};
}
export function verifyReleaseArtifact(root=process.cwd()){
 try{
  const declared=JSON.parse(regularFile(root,"dist/release-artifact.json",200_000).toString("utf8"));
  return digest(declared)===digest(createReleaseArtifactManifest(root));
 }catch{return false;}
}
type ServiceAccount={projectId:string;clientEmail:string;privateKey:string};
/** Railway preview requires an explicit server-only credential source. No ambient ADC fallback,
 * no secrets in Vite/build arguments or response diagnostics. Credential validation is offline. */
export function railwayServiceAccount(env:NodeJS.ProcessEnv,projectId:string):ServiceAccount{
 try{
  const mode=env.TEHQIQ_FIREBASE_ADMIN_CREDENTIAL_MODE;
  let raw:string;
  if(mode==="service-account-json"){
   if(!env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON||env.GOOGLE_APPLICATION_CREDENTIALS||env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON.length>32_000)throw Error();
   raw=env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
  }else if(mode==="service-account-file"){
   const path=env.GOOGLE_APPLICATION_CREDENTIALS;if(!path||!isAbsolute(path)||env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON)throw Error();
   if(!existsSync(path)||lstatSync(path).isSymbolicLink()||!lstatSync(path).isFile()||lstatSync(path).size>32_000)throw Error();
   raw=readFileSync(path,"utf8");
  }else throw Error();
  const x=JSON.parse(raw);
  if(!obj(x)||x.type!=="service_account"||x.project_id!==projectId||typeof x.client_email!=="string"||! /^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/.test(x.client_email)||typeof x.private_key!=="string"||x.private_key.length>16000||!x.private_key.startsWith("-----BEGIN PRIVATE KEY-----"))throw Error();
  if(createPrivateKey(x.private_key).asymmetricKeyType!=="rsa")throw Error();
  return {projectId,clientEmail:x.client_email,privateKey:x.private_key};
 }catch{throw Error("Explicit exact-project server-only Firebase service account is unavailable or invalid.");}
}
export function compiledClientMatchesRuntime(env:NodeJS.ProcessEnv,root=process.cwd()){
 try{const build=JSON.parse(regularFile(root,"dist/client-config-binding.json",2000).toString("utf8")),runtime=clientBuildBinding(env,"production");return runtime.configStatus==="Configured"&&!runtime.emulatorRequested&&digest(build)===digest(runtime);}catch{return false;}
}
export function railwayPreviewStatus(env:NodeJS.ProcessEnv,root=process.cwd()){
 const reasons:string[]=[];
 if(env.TEHQIQ_DEPLOYMENT_MODE!=="railway-preview"||env.NODE_ENV!=="production")reasons.push("Preview mode and production runtime required.");
 if(env.FIREBASE_AUTH_EMULATOR_HOST||env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_STORAGE_EMULATOR_HOST||env.VITE_TEHQIQ_LOCAL_EMULATORS==="1"||env.FIREBASE_TOKEN)reasons.push("Emulator or CLI credential trust is not allowed.");
 try{deploymentPort(env);deploymentHost(env);}catch{reasons.push("Invalid service port or binding.");}
 if(!verifyReleaseArtifact(root))reasons.push("Compiled artifact integrity not established.");
 if(!compiledClientMatchesRuntime(env,root))reasons.push("Compiled Firebase Web configuration and runtime do not match exactly.");
 const projectId=configuredFirebaseProjectId(env),client=validateFirebaseClientEnv(env);
 if(!projectId||client.status!=="Configured"||client.config.authDomain!==projectId+".firebaseapp.com"||![projectId+".appspot.com",projectId+".firebasestorage.app"].includes(client.config.storageBucket)||!client.config.appId.startsWith("1:"+client.config.messagingSenderId+":web:"))reasons.push("Exact standard Firebase Web/Admin project configuration required.");
 if(projectId){try{railwayServiceAccount(env,projectId);}catch{reasons.push("Explicit exact-project Firebase Admin credential required.");}}else reasons.push("Explicit Firebase Admin project not established.");
 // This initial preview intentionally makes no hosted model/provider claims or accidental calls.
 if(env.TEHQIQ_OPENROUTER_ENABLED&&env.TEHQIQ_OPENROUTER_ENABLED!=="false"||env.OPENROUTER_API_KEY||env.GEMINI_API_KEY||env.TEHQIQ_LOCAL_LLM_ENDPOINT||env.TEHQIQ_SEMANTIC_LOCAL_ENABLED==="true"||env.TEHQIQ_SEMANTIC_ALTERNATE_ENABLED==="true"||env.DOCUMENT_PARSER_SERVICE_URL||env.TRANSCRIPTION_SERVICE_URL||env.TEHQIQ_SCIENTIFIC_EMBEDDING_ENDPOINT||env.TEHQIQ_GENERAL_EMBEDDING_ENDPOINT||env.TEHQIQ_WHISPER_ENDPOINT||env.TEHQIQ_VISION_DOCUMENT_ENDPOINT)reasons.push("Optional model and parser providers must remain disabled in this initial hosted preview.");
 return {configurationReady:reasons.length===0,productionReady:false as const,scope:"Offline artifact/configuration gate only; not live Firebase, scientific or production acceptance.",reasons};
}
