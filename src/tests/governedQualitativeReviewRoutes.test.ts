import {describe,it,expect,vi} from "vitest";
import {type AtomicWorkflowStore,type WorkflowTransaction,digestWorkflowPayload as digest} from "../server/durableWorkflowOrchestrator";
import {AiGateway,type AiProvider} from "../server/aiGateway";
import {createModelRouterFromEnv} from "../server/modelRouter";
import {PrivacyAwareTaskRouter} from "../server/privacyTaskRouter";
import {AiBudgetGuard,InMemoryAiBudgetStore} from "../server/aiBudgetGuard";
import {proposeQualitative,approveQualitative,codeQualitative,reviewQualitative,suggestQualitative,disposeQualitativeSuggestions,inspectQualitativeComparison,compareQualitative,resolveQualitativeComparison,resolveReviewedQualitative,suggestQualitativeTheme,validateThemeCandidates,disposeQualitativeTheme} from "../server/governedQualitativeRoutes";
class Store implements AtomicWorkflowStore{
 docs=new Map<string,Record<string,unknown>>();
 async transaction<T>(work:(t:WorkflowTransaction)=>Promise<T>):Promise<T>{const next=structuredClone(this.docs);const out=await work({get:async p=>next.get(p)||null,create:(p,v)=>{if(next.has(p))throw Error("exists");next.set(p,v);},set:(p,v)=>next.set(p,v)});this.docs=next;return out;}
}
async function fixture(kind="Synthetic",classification="Public"){
 const store=new Store(),ctx={projectId:"p",store,actor:{uid:"owner",email:"owner@example.invalid",role:"Owner" as const}},reviewer={...ctx,actor:{uid:"reviewer",email:"reviewer@example.invalid",role:"Reviewer" as const}};
 store.docs.set("projects/p",{id:"p",ownerUid:"owner",members:{owner:"Owner",reviewer:"Reviewer"},projectType:"Original qualitative research",dataSensitivity:classification,researchQuestions:[{id:"q",question:"How is fictional content described?",isApproved:true,approvedByUid:"owner",approvalDate:"2026-01-01",dataSensitivity:classification}]});
 const r=(await proposeQualitative(ctx,{questionId:"q",parentId:null,filename:"fixture.txt",corpus:"Synthetic statement.\nSynthetic contrary case.",dataKind:kind,provenance:"Fictional fixture",method:"Researcher reading",confirmedLawfulAndDeidentified:true,codes:[{label:"Description",definition:"Fictional statement"}]})).receipt;
 await approveQualitative(ctx,{id:r.id,corpusHash:r.corpusHash,planHash:r.planHash,confirmedExactInputs:true,confirmedRightsAndLimits:true,rationale:"Exact fixture reviewed"});
 const code=()=>codeQualitative(ctx,{id:r.id,assignments:[{passageId:"p1",codeIds:["c1"]},{passageId:"p2",codeIds:["c1"]}],themes:[{label:"Fictional experience",interpretation:"Artificial contrasting remarks.",supportingPassageIds:["p1"],negativePassageIds:["p2"],negativeCaseRationale:"Both retained."}],reflexiveMemo:"Synthetic reading.",limitations:"No real inference.",confirmedHumanCoding:true});
 return {ctx,reviewer,r,code};
}
function gateway(raw:unknown){
 const generate=vi.fn(async()=>({text:JSON.stringify(raw),modelVersion:"fixture-local",usage:{promptTokens:50,outputTokens:20,totalTokens:70}})),provider:AiProvider={id:"local-general-llm",generate},events=vi.fn(async()=>{});
 const g=new AiGateway(createModelRouterFromEnv({TEHQIQ_OPENROUTER_ENABLED:"false"}),new Map([[provider.id,provider]]),new PrivacyAwareTaskRouter("Local-Only",[{providerId:provider.id,location:"Local",available:true,models:{FAST:"fixture-local",MAIN:"fixture-local",REVIEW:"fixture-local"}}]),new AiBudgetGuard({version:"fixture",effectiveAt:"2026-01-01",entries:[{provider:provider.id,model:"fixture-local",inputUsdPerMillionTokens:0,outputUsdPerMillionTokens:0}]},{softLimitUsd:1,hardLimitUsd:1,maxProviderCallsPerRequest:2,maxAgentLoopIterations:3,minimumRemainingUsdByTier:{}},new InMemoryAiBudgetStore()),events);
 return {g,generate,events};
}
describe("R10c optional local suggestions and separate coder comparison",()=>{
 it("local gateway fixture exact bounded IDs, no duplicate calls, separate candidate review, no auto coding",async()=>{const f=await fixture(),{g,generate}=gateway({suggestions:[{passageId:"p1",codeId:"c1"}]});
 await expect(suggestQualitative(f.ctx,{id:f.r.id,confirmedSyntheticPublicLocal:true})).rejects.toThrow(/Not Configured/);
 const s=await suggestQualitative(f.ctx,{id:f.r.id,confirmedSyntheticPublicLocal:true},g);expect(s.result).toMatchObject({state:"Completed",output:{origin:"Synthetic local-gateway fixture; not a live model run",suggestions:[{passageId:"p1",codeId:"c1"}]}});
 expect((await suggestQualitative(f.ctx,{id:f.r.id,confirmedSyntheticPublicLocal:true},g)).replayed).toBe(true);expect(generate).toHaveBeenCalledTimes(1);
 await expect(f.code()).rejects.toThrow(/Dispose every/);await expect(disposeQualitativeSuggestions(f.ctx,{id:f.r.id,resultDigest:digest(s.result),decisions:[],rationale:"Missing decision",confirmedNoAutomaticCoding:true})).rejects.toThrow();
 const d=await disposeQualitativeSuggestions(f.ctx,{id:f.r.id,resultDigest:digest(s.result),decisions:[{passageId:"p1",codeId:"c1",decision:"Accept"}],rationale:"Researcher accepted candidate as consideration.",confirmedNoAutomaticCoding:true});expect(d.review.autoCoding).toBe(false);expect((await f.code()).result.manuscriptApproved).toBe(false);
 });
 it("rejects private/deidentified and malformed invented suggestion IDs; no external fallback",async()=>{for(const [kind,classification] of [["Researcher-deidentified","Public"],["Synthetic","Confidential"]]){const f=await fixture(kind,classification),{g,generate}=gateway({suggestions:[]});await expect(suggestQualitative(f.ctx,{id:f.r.id,confirmedSyntheticPublicLocal:true},g)).rejects.toThrow(/Synthetic|synthetic Public/);expect(generate).not.toHaveBeenCalled();}
 const f=await fixture(),{g,generate}=gateway({suggestions:[{passageId:"fake",codeId:"c1"}]});const result=await suggestQualitative(f.ctx,{id:f.r.id,confirmedSyntheticPublicLocal:true},g);expect(result.result).toMatchObject({state:"Failed"});expect(generate).toHaveBeenCalledTimes(1);expect((await f.code()).status).toBe("coded");
 });
 it("different Reviewer files exact disagreement, owner cannot self-review or approve before resolution, no auto alteration",async()=>{const f=await fixture(),coded=await f.code();await expect(inspectQualitativeComparison(f.ctx,{id:f.r.id})).rejects.toThrow(/Reviewer/);
 const v=await inspectQualitativeComparison(f.reviewer,{id:f.r.id});expect(v.assignments).toHaveLength(2);
 const cmp=await compareQualitative(f.reviewer,{id:f.r.id,resultHash:coded.resultHash,passageId:"p2",proposedCodeIds:[],rationale:"Separate reviewer found a negative case.",confirmedSeparateCoder:true});expect(cmp.comparison.details.outcome).toBe("Disagreement");
 const review={id:f.r.id,resultHash:coded.resultHash,decision:"Reviewed",confirmedExactCodingAndLimits:true,rationale:"Exact synthetic coding review"};
 await expect(reviewQualitative(f.ctx,review)).rejects.toThrow(/unresolved/);await expect(resolveQualitativeComparison(f.reviewer,{id:f.r.id,comparisonDigest:digest(cmp.comparison),decision:"Retain coding",rationale:"Unauthorized",confirmedNoAutomaticCoding:true})).rejects.toThrow(/owner/);
 await resolveQualitativeComparison(f.ctx,{id:f.r.id,comparisonDigest:digest(cmp.comparison),decision:"Retain coding",rationale:"Owner reviewed and retained negative case.",confirmedNoAutomaticCoding:true});await reviewQualitative(f.ctx,review);
 const resolved=await f.ctx.store.transaction(t=>resolveReviewedQualitative(f.ctx,t,f.r.id));expect(resolved.binding).toMatchObject({coderComparisonDigest:digest(cmp.comparison),resultHash:coded.resultHash});expect(resolved.binding.themes[0].negative[0].passageId).toBe("p2");
 });
 it("reviewer private/deidentified input and revision disposition remain fail-closed",async()=>{const privateF=await fixture("Researcher-deidentified","Public");await privateF.code();await expect(inspectQualitativeComparison(privateF.reviewer,{id:privateF.r.id})).rejects.toThrow(/synthetic Public/);
 const f=await fixture(),coded=await f.code(),cmp=await compareQualitative(f.reviewer,{id:f.r.id,resultHash:coded.resultHash,passageId:"p2",proposedCodeIds:[],rationale:"Reviewer disagreement",confirmedSeparateCoder:true});await resolveQualitativeComparison(f.ctx,{id:f.r.id,comparisonDigest:digest(cmp.comparison),decision:"Revise separately",rationale:"Owner requires new receipt",confirmedNoAutomaticCoding:true});await expect(reviewQualitative(f.ctx,{id:f.r.id,resultHash:coded.resultHash,decision:"Reviewed",confirmedExactCodingAndLimits:true,rationale:"Cannot approve revised coding"})).rejects.toThrow(/revision required/);
 });
});

describe("R25a bounded theme proposals",()=>{
 it("rejects unknown, duplicate, overlapping or absent negative IDs and invented quotation fields",()=>{const good={label:"Fictional feedback",supportingPassageIds:["p1"],negativePassageIds:["p2"]};expect(validateThemeCandidates({themes:[good]},["p1","p2"])).toEqual([good]);for(const x of [{...good,negativePassageIds:[]},{...good,negativePassageIds:["p1"]},{...good,supportingPassageIds:["unknown"]},{...good,quote:"invented"}])expect(()=>validateThemeCandidates({themes:[x]},["p1","p2"])).toThrow();});
 it("unconfigured, nonpublic/deidentified and role requests cannot invoke theme proposals",async()=>{const f=await fixture();await expect(suggestQualitativeTheme(f.ctx,{id:f.r.id,confirmedSyntheticPublicLocal:true})).rejects.toThrow(/Not Configured/);const {g,generate}=gateway({themes:[]});await expect(suggestQualitativeTheme(f.reviewer,{id:f.r.id,confirmedSyntheticPublicLocal:true},g)).rejects.toThrow(/owner/);for(const pair of [["Researcher-deidentified","Public"],["Synthetic","Confidential"]]){const x=await fixture(...pair as [string,string]);await expect(suggestQualitativeTheme(x.ctx,{id:x.r.id,confirmedSyntheticPublicLocal:true},g)).rejects.toThrow(/synthetic Public/);}expect(generate).not.toHaveBeenCalled();});
 it("undurable or malformed gateway proposal is Failed, no adjudication or auto-adoption; manual coding remains possible",async()=>{const f=await fixture(),{g,generate}=gateway({themes:[{label:"Fictional feedback",supportingPassageIds:["p1"],negativePassageIds:["p2"]}]});const s=await suggestQualitativeTheme(f.ctx,{id:f.r.id,confirmedSyntheticPublicLocal:true},g);expect(s.result?.state).toBe("Failed");expect((await suggestQualitativeTheme(f.ctx,{id:f.r.id,confirmedSyntheticPublicLocal:true},g)).replayed).toBe(true);expect(generate).toHaveBeenCalledTimes(1);await expect(disposeQualitativeTheme(f.ctx,{id:f.r.id,resultDigest:digest(s.result),decisions:[],rationale:"No approved candidate",confirmedNoAutomaticAdoption:true})).rejects.toThrow();expect((await f.code()).result.manuscriptApproved).toBe(false);});
});
