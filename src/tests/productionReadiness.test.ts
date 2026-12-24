import {describe,it,expect} from "vitest";
import {productionReadiness,configuredFirebaseProjectId,assertAdminProjectScope,isPublicClientAssetPath} from "../server/productionReadiness";
describe("production readiness",()=>{
 it("holds all production completion even with configured model key; does not disclose settings",()=>{
  const r=productionReadiness({NODE_ENV:"production",TEHQIQ_OPENROUTER_ENABLED:"true",OPENROUTER_API_KEY:"synthetic-secret",TEHQIQ_OPENROUTER_SPEND_POLICY_JSON:"{}",TEHQIQ_AI_PRICING_CONFIG_JSON:"{}"},"linux","x64",()=>true);
  expect(r.ready).toBe(false);expect(JSON.stringify(r)).not.toContain("synthetic-secret");
  expect(r.gates.find(x=>x.name==="Confidential storage")?.status).toBe("blocked");
 });
 it("rejects emulator mode, holds absent credentials and reports OpenRouter disabled",()=>{
  const r=productionReadiness({NODE_ENV:"production",FIREBASE_AUTH_EMULATOR_HOST:"127.0.0.1:9099"},"darwin","arm64",()=>false);
  expect(r.gates.find(x=>x.name==="Environment")?.status).toBe("blocked");
  expect(r.gates.find(x=>x.name==="OpenRouter")?.status).toBe("disabled");
  expect(r.gates.find(x=>x.name==="Local PDF sandbox")?.status).toBe("blocked");
 });
 it("requires exact explicit Firebase non-demo client/Admin project and rejects contradictory scopes",()=>{
  const env={NODE_ENV:"production",VITE_FIREBASE_API_KEY:"AIza"+("x".repeat(30)),VITE_FIREBASE_AUTH_DOMAIN:"synthetic-research.firebaseapp.com",VITE_FIREBASE_PROJECT_ID:"synthetic-research",VITE_FIREBASE_STORAGE_BUCKET:"synthetic-research.appspot.com",VITE_FIREBASE_MESSAGING_SENDER_ID:"123",VITE_FIREBASE_APP_ID:"1:123:web:abcdef",FIREBASE_ADMIN_PROJECT_ID:"synthetic-research"};
  expect(configuredFirebaseProjectId(env)).toBe("synthetic-research");
  for(const bad of [{FIREBASE_ADMIN_PROJECT_ID:undefined,GCLOUD_PROJECT:"synthetic-research"},{FIREBASE_ADMIN_PROJECT_ID:"different-project"},{GCLOUD_PROJECT:"different-project"},{GOOGLE_CLOUD_PROJECT:"different-project"},{FIRESTORE_EMULATOR_HOST:"127.0.0.1:8080"},{VITE_FIREBASE_API_KEY:"bad"}])expect(configuredFirebaseProjectId({...env,...bad})).toBeNull();
  expect(()=>assertAdminProjectScope("synthetic-research","different-project")).toThrow(/mismatched/);
  expect(()=>assertAdminProjectScope(null)).toThrow(/Not Configured/);
  expect(productionReadiness(env,"linux","x64",()=>true).gates.find(g=>g.name==="Firebase configuration")?.status).toBe("configured-unverified");
 });
 it("blocks malformed configured provider values without revealing them; valid syntax remains unverified",()=>{
  const pricing={version:"fixture",effectiveAt:"2026-01-01",entries:[{provider:"openrouter",model:"fixture/model:free",inputUsdPerMillionTokens:0,outputUsdPerMillionTokens:0}]};
  const budget={softLimitUsd:0,hardLimitUsd:0,maxProviderCallsPerRequest:1,maxAgentLoopIterations:1};
  const spend={projectHardUsd:0,actorHardUsd:0,projectSoftUsd:0,maximumLoopIterations:1,reservationTtlSeconds:60};
  const env={NODE_ENV:"production",TEHQIQ_OPENROUTER_ENABLED:"true",OPENROUTER_API_KEY:"do-not-disclose-fixture-secret",TEHQIQ_OPENROUTER_MODEL_FAST:"fixture/model:free",TEHQIQ_AI_PRICING_CONFIG_JSON:JSON.stringify(pricing),TEHQIQ_AI_BUDGET_POLICY_JSON:JSON.stringify(budget),TEHQIQ_OPENROUTER_SPEND_POLICY_JSON:JSON.stringify(spend),TEHQIQ_SEMANTIC_LOCAL_ENABLED:"true",TEHQIQ_SEMANTIC_LOCAL_ENDPOINT:"http://127.0.0.1:1234",TEHQIQ_SEMANTIC_MODEL_ID:"fixture-model",TEHQIQ_SEMANTIC_MODEL_VERSION:"fixture-version",TEHQIQ_SEMANTIC_DIMENSION:"384",TEHQIQ_SEMANTIC_KIND:"General"};
  const r=productionReadiness(env);expect(r.gates.find(g=>g.name==="OpenRouter")?.status).toBe("configured-unverified");expect(r.gates.find(g=>g.name==="Local semantic retrieval")?.status).toBe("configured-unverified");expect(r.ready).toBe(false);
  const bad=productionReadiness({...env,TEHQIQ_OPENROUTER_MODEL_FAST:"openrouter/auto",TEHQIQ_SEMANTIC_LOCAL_ENDPOINT:"https://external.example.invalid"});expect(bad.gates.find(g=>g.name==="OpenRouter")?.status).toBe("blocked");expect(bad.gates.find(g=>g.name==="Local semantic retrieval")?.status).toBe("blocked");
  expect(JSON.stringify(r)).not.toMatch(/do-not-disclose|fixture\/model|fixture-model|127\.0\.0\.1/);expect(r.gates.find(g=>g.name==="Recovery and rollback")?.status).toBe("blocked");
 });
 it("public client allowlist excludes server bundles, source maps and encoded traversal",()=>{
  for(const ok of ["/index-ABCDE123.js","/index-ABCDE123.css","/__vite-browser-external-ABCDE123.js"])expect(isPublicClientAssetPath(ok)).toBe(true);
  for(const bad of ["/server.cjs","/server.cjs.map","/index-ABCDE123.js.map","/index-ABCDE123.js%2Emap","/%2e%2e/server.cjs","/../index-ABCDE123.js","/nested/index-ABCDE123.js","/unhashed.js","/%invalid"])expect(isPublicClientAssetPath(bad)).toBe(false);
 });
});
