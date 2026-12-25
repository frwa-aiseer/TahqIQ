import {describe,it,expect} from "vitest";
import {agentRegistry,type AgentId} from "../server/agentRegistry";
import {boundAgentRuntime,listAgentRuntime} from "../server/agentRuntimeRegistry";
import {workflowOrchestrator,type WorkflowRunRequest,type WorkflowStage} from "../server/workflowOrchestrator";
import type {ProjectRole} from "../types";
import type {AiGatewayRequest} from "../server/aiGateway";

const stageById:Record<AgentId,WorkflowStage>={
 "research-intake":"Intake","outlet-matching":"Outlet Selection","search-planning":"Literature","literature-retrieval":"Literature","screening":"Literature","evidence-extraction":"Evidence","literature-synthesis":"Evidence","contradiction-detection":"Evidence","research-gap":"Research Design","question-hypothesis":"Research Design","methodology-design":"Methodology","analysis-planning":"Analysis","qualitative-code-suggestion":"Analysis","qualitative-theme-suggestion":"Analysis","results-interpretation-writing":"Results","section-writer":"Writing","peer-review":"Review","compliance":"Review","integrity-review":"Review","manuscript-editor":"Writing","export":"Export",
};
const roles:ProjectRole[]=["Owner","Corresponding Author","Co-author","Supervisor","Statistician","Reviewer","Viewer"];
const byId=listAgentRuntime();
const actor={uid:"synthetic-owner",email:"synthetic@example.invalid",role:"Owner" as const};
const auth={projectId:"synthetic-project",actorUid:actor.uid,actorEmail:actor.email,role:actor.role};
function request(id:AgentId):AiGatewayRequest<unknown>{
 const row=byId.find(x=>x.id===id)!,m=row.modelContract;
 const providers=id==="search-planning"?["gemini","openrouter","local-general-llm"]:["local-general-llm"];
 return {projectId:auth.projectId,actor,agentId:id,promptVersion:m?.prompt||"unavailable",responseSchemaId:m?.schema||"unavailable",responseSchema:{type:"object",required:m?.requiredFields||[],properties:Object.fromEntries((m?.requiredFields||[]).map(f=>[f,{type:"string"}]))},systemInstruction:"Fixture only.",contents:"Fixture only.",inputArtifacts:(m?.inputArtifacts||[]).map((type,i)=>({type,id:"synthetic-"+i})),privacy:{sensitivity:"Public",includesRawUploads:["qualitative-code-suggestion","qualitative-theme-suggestion"].includes(id),permittedProviders:providers,preferredTier:"FAST"},budget:{estimatedInputTokens:100,maxOutputTokens:100,loopId:"fixture",loopIteration:1,premiumReview:false},validateResponse:()=>({valid:false,errors:["Fixture; no provider call"]})};
}
describe("complete registered agent runtime and planner inventory",()=>{
 it("has exactly all 21 named contracts, only eight bounded model route bindings and no implied provider availability",()=>{
  expect(byId.map(x=>x.id).sort()).toEqual(Object.keys(stageById).sort());
  expect(byId.filter(x=>x.modelContract).map(x=>x.id).sort()).toEqual(["research-intake","search-planning","methodology-design","qualitative-code-suggestion","qualitative-theme-suggestion","manuscript-editor","section-writer","peer-review"].sort());
  expect(byId.filter(x=>x.status==="Scoped deterministic route").map(x=>x.id).sort()).toEqual(["literature-retrieval","screening","evidence-extraction","literature-synthesis","compliance","integrity-review"].sort());
  expect(byId.every(x=>x.proposalOnly&&x.scientificApproval===false&&x.automaticNextAgent===null&&Boolean(x.note))).toBe(true);
 });
 for(const contract of agentRegistry.list()){
  const id=contract.id,stage=stageById[id];
  it(id+" blocks missing, wrong-role, extra/duplicate inputs, wrong stage/kind, empty project; outputs pending only",()=>{
   const artifacts=contract.allowedInputArtifacts.map(key=>({key,state:"Approved for Manuscript" as const,source:"Researcher Input" as const}));
   const base:WorkflowRunRequest={agentId:id,stage,projectId:"synthetic-project",role:"Owner",workflowKind:"Qualitative",artifacts};
   const plan=workflowOrchestrator.plan(base);expect(plan).toMatchObject({permitted:true,approvalRequired:true,automaticNextAgent:null,outputStatus:contract.modelTier==="Deterministic"?"Needs Researcher Review":"AI Suggested"});
   for(const role of roles)expect(workflowOrchestrator.plan({...base,role}).permitted).toBe(contract.permissions.roles.includes(role));
   const wrong:WorkflowStage=stage==="Intake"?"Export":"Intake";
   for(const bad of [{...base,artifacts:[]},{...base,projectId:""},{...base,stage:wrong},{...base,workflowKind:"invalid" as any},{...base,artifacts:[...artifacts,artifacts[0]]},{...base,artifacts:[...artifacts,{key:"forgedScope",state:"Approved for Manuscript" as const,source:"Researcher Input" as const}]}])expect(workflowOrchestrator.plan(bad).permitted).toBe(false);
   expect(new Set(contract.allowedTools).size).toBe(contract.allowedTools.length);expect(contract.prohibitedBehavior.join(" ")).toMatch(/Fabricate.*Self-approve/);
  });
  it(id+" has explicitly unavailable language runtime or exact closed proposal binding",()=>{
   const r=request(id),model=byId.find(x=>x.id===id)!.modelContract,gate=boundAgentRuntime(auth,true);
   if(!model){expect(gate(r)).toMatch(/unavailable/);return;}
   expect(gate(r)).toBeNull();
   for(const bad of [{...r,projectId:"other"},{...r,actor:{...actor,uid:"other"}},{...r,actor:{...actor,role:"Reviewer" as const}},{...r,responseSchemaId:"wrong"},{...r,promptVersion:"wrong"},{...r,responseSchema:{type:"object",required:[],properties:{}}},{...r,inputArtifacts:[]},{...r,inputArtifacts:[...r.inputArtifacts,r.inputArtifacts[0]]},{...r,controlledTools:[{registryToolId:"fake",name:"fake",description:"fake",parameters:{}}]},{...r,privacy:{...r.privacy,sensitivity:"Confidential" as const}},{...r,privacy:{...r.privacy,permittedProviders:["fake"]}}])expect(gate(bad)).not.toBeNull();
   expect(boundAgentRuntime(auth)(r)===null).toBe(!["qualitative-code-suggestion","qualitative-theme-suggestion"].includes(id));
  });
 }
});

it("binds a separate exact Literature Review output contract, rejects swapped prompt/schema and prohibited tools",()=>{
 const lr=byId.find(x=>x.id==="section-writer")?.additionalDownstreamContracts?.find(x=>x.schema==="local-literature-review-permutation-v1")!;
 expect(lr).toBeTruthy();
 const r={...request("section-writer"),promptVersion:lr.prompt,responseSchemaId:lr.schema};
 const gate=boundAgentRuntime(auth);
 expect(gate(r)).toBeNull();
 expect(gate({...r,promptVersion:"local-exact-claim-arrangement-v1"})).not.toBeNull();
 expect(gate({...r,responseSchemaId:"local-claim-permutation-v1"})).not.toBeNull();
 expect(gate({...r,privacy:{...r.privacy,sensitivity:"Confidential"}})).not.toBeNull();
});
