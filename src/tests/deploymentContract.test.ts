import {describe,it,expect} from "vitest";
import {deploymentPort,deploymentHost,clientBuildBinding,railwayServiceAccount,railwayPreviewStatus} from "../server/deploymentContract";
import {generateKeyPairSync} from "node:crypto";
const project="synthetic-railway-fixture",env={NODE_ENV:"production",TEHQIQ_DEPLOYMENT_MODE:"railway-preview",VITE_FIREBASE_API_KEY:"AIza"+"x".repeat(35),VITE_FIREBASE_AUTH_DOMAIN:project+".firebaseapp.com",VITE_FIREBASE_PROJECT_ID:project,VITE_FIREBASE_STORAGE_BUCKET:project+".firebasestorage.app",VITE_FIREBASE_MESSAGING_SENDER_ID:"123456789",VITE_FIREBASE_APP_ID:"1:123456789:web:abcdef",FIREBASE_ADMIN_PROJECT_ID:project};
describe("Railway preview deployment configuration contract",()=>{
 it("honors strict injected port and loopback fixtures, rejects invalid hosts or ports",()=>{
  expect(deploymentPort({PORT:"18439"})).toBe(18439);expect(deploymentPort({})).toBe(3000);
  for(const p of ["0","3000x"," 3000","65536","-3","01"])expect(()=>deploymentPort({PORT:p})).toThrow();
  expect(()=>deploymentPort({PORT:"18439"},true)).toThrow();expect(deploymentHost({},true)).toBe("127.0.0.1");expect(()=>deploymentHost({TEHQIQ_BIND_HOST:"0.0.0.0"},true)).toThrow();
 });
 it("build manifest hashes six public values, not plaintext; rejects accidental browser secrets",()=>{
  const a=clientBuildBinding(env,"production");expect(a.configStatus).toBe("Configured");expect(JSON.stringify(a)).not.toContain(env.VITE_FIREBASE_API_KEY);
  expect(clientBuildBinding({...env,VITE_FIREBASE_API_KEY:"AIza"+"y".repeat(35)},"production").publicConfigDigest).not.toBe(a.publicConfigDigest);
  for(const extra of [{VITE_OPENROUTER_API_KEY:"secret-fixture"},{VITE_TEHQIQ_LOCAL_EMULATORS:"1"}])expect(()=>clientBuildBinding({...env,...extra},"production")).toThrow(/Unexpected public build variable/);
 });
 it("exact synthetic ephemeral server-only credential parses without provider call and mismatches fail closed",()=>{
  const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048}),json=JSON.stringify({type:"service_account",project_id:project,client_email:"test@"+project+".iam.gserviceaccount.com",private_key:privateKey.export({format:"pem",type:"pkcs8"})});
  const configured={...env,TEHQIQ_FIREBASE_ADMIN_CREDENTIAL_MODE:"service-account-json",TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON:json};
  expect(railwayServiceAccount(configured,project).projectId).toBe(project);
  expect(()=>railwayServiceAccount(configured,"wrong-project")).toThrow(/unavailable or invalid/);
  expect(()=>railwayServiceAccount({...configured,GOOGLE_APPLICATION_CREDENTIALS:"/unapproved/path"},project)).toThrow();
  const blocked=railwayPreviewStatus({...configured,TEHQIQ_OPENROUTER_ENABLED:"true"},"/unavailable-artifact");
  expect(blocked.configurationReady).toBe(false);expect(blocked.productionReady).toBe(false);expect(JSON.stringify(blocked)).not.toContain("BEGIN PRIVATE KEY");
 });
});
