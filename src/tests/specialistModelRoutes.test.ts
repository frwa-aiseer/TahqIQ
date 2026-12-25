import {describe,it,expect} from "vitest";
import {validateSpecialistPriority,assertSpecialistModelConsent} from "../server/governedSpecialistModelRoutes";
describe("bounded specialist checklist model",()=>{
 const ids=["methods","statistics","domain","citations","journal","language"];
 it("accepts only exact known priority keys, not findings or severity",()=>{
  expect(validateSpecialistPriority({priorityCheckIds:["citations","methods"]},ids)).toEqual({priorityCheckIds:["citations","methods"]});
  for(const x of [{priorityCheckIds:[]},{priorityCheckIds:["invented"]},{priorityCheckIds:["methods","methods"]},{priorityCheckIds:["methods"],severity:"Critical"},{priorityCheckIds:[{key:"methods"}]}])expect(()=>validateSpecialistPriority(x,ids)).toThrow();
 });
 it("requires exact consent, project revision, local provider and artifact",()=>{
  const p={dataSensitivity:"Public",version:4,trustedTransitionIntegrity:{revision:2}},b={packageId:"pkg",packageDigest:"hash",expectedVersion:4,expectedRevision:2,confirmedLocalProcessing:true};
  const a:any={agentId:"peer-review",promptVersion:"specialist-priority-v1",provider:"local-general-llm",includesRawUploads:false,sensitivity:"Public",inputArtifactIds:["reviewed-specialist:hash:pkg"]};
  expect(()=>assertSpecialistModelConsent(p,a,b)).not.toThrow();
  for(const q of [{...b,confirmedLocalProcessing:false},{...b,expectedVersion:3},{...b,packageDigest:"forged"}])expect(()=>assertSpecialistModelConsent(p,a,q)).toThrow();
  expect(()=>assertSpecialistModelConsent({...p,dataSensitivity:"Confidential"},a,b)).toThrow();
  expect(()=>assertSpecialistModelConsent(p,{...a,provider:"openrouter"},b)).toThrow();
 });
});
