import {describe,it,expect} from "vitest";
import {productionReadiness} from "../server/productionReadiness";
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
});
