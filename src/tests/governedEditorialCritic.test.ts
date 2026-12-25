import {expect,it} from "vitest";
import {assertEditorialModelConsent,validateCriticPriority} from "../server/governedEditorialRoutes";
it("priority schema rejects arbitrary critique, duplicate, unlisted and empty IDs",()=>{
 expect(validateCriticPriority({priorityCheckIds:["b","a"]},["a","b"])).toEqual({priorityCheckIds:["b","a"]});
 for(const x of [{priorityCheckIds:["a","a"]},{priorityCheckIds:[]},{priorityCheckIds:[" invented "]},{priorityCheckIds:["a"],text:"scientific claim"},{priorityCheckIds:[1]}])expect(()=>validateCriticPriority(x,["a","b"])).toThrow();
});
it("local pre-call consent binds exact Public project version and reviewed artifacts, denies cloud and raw",()=>{
 const b={confirmedLocalProcessing:true,expectedVersion:2,expectedRevision:3,draftDigest:"a".repeat(64),reviewDigest:"b".repeat(64)},p={dataSensitivity:"Public",version:2,trustedTransitionIntegrity:{revision:3}},a={agentId:"manuscript-editor",promptVersion:"editorial-priority-v2",provider:"local-general-llm",includesRawUploads:false,sensitivity:"Public",inputArtifactIds:["reviewed-checklist:"+b.draftDigest+":"+b.reviewDigest]} as any;
 expect(()=>assertEditorialModelConsent(p,a,b)).not.toThrow();
 for(const x of [{...b,confirmedLocalProcessing:false},{...b,expectedVersion:1},{...b,expectedRevision:2},{...b,reviewDigest:"c".repeat(64)}])expect(()=>assertEditorialModelConsent(p,a,x)).toThrow();
 for(const x of [{...a,provider:"openrouter"},{...a,includesRawUploads:true},{...a,inputArtifactIds:[]}])expect(()=>assertEditorialModelConsent(p,x,b)).toThrow();
 expect(()=>assertEditorialModelConsent({...p,dataSensitivity:"Confidential"},a,b)).toThrow();
});
