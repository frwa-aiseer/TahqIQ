import {expect,it} from "vitest";
import {validateLocalWriterOrder,assertLocalWriterConsent} from "../server/literatureRetrievalRoutes";
it("only an exact complete permutation of approved keys is accepted, no prose, numbers or citation changes",()=>{
 const allowed=["c1","c2","c3"];
 expect(validateLocalWriterOrder({orderedClaimKeys:["c3","c1","c2"]},allowed)).toEqual({orderedClaimKeys:["c3","c1","c2"]});
 for(const bad of [{orderedClaimKeys:["c1","c2","c2"]},{orderedClaimKeys:["c1","c2"]},{orderedClaimKeys:["c1","c2","c4"]},{orderedClaimKeys:["c1","c2","c3"],text:"Invented result 99%"},{orderedClaimKeys:["c1","c2",3]},{c1:{claimText:"unsupported"}}])expect(()=>validateLocalWriterOrder(bad,allowed)).toThrow();
});
it("writer pre-call consent rejects private scope, raw upload, cloud and wrong input artifact",()=>{
 const body={confirmedLocalProcessing:true,sectionId:"sec-2",claimIds:["claim-a","claim-b"],expectedVersion:1,expectedRevision:2};
 const a={agentId:"section-writer",provider:"local-general-llm",sensitivity:"Public",includesRawUploads:false,inputArtifactIds:["forged"],actorUid:"owner"} as any;
 const p={dataSensitivity:"Public",version:1,trustedTransitionIntegrity:{revision:2}};
 expect(()=>assertLocalWriterConsent(p,a,body)).toThrow();
 for(const x of [{...a,provider:"openrouter"},{...a,includesRawUploads:true},{...a,sensitivity:"Confidential"}])expect(()=>assertLocalWriterConsent(p,x,body)).toThrow();
 expect(()=>assertLocalWriterConsent({...p,dataSensitivity:"Confidential"},a,body)).toThrow();
 expect(()=>assertLocalWriterConsent(p,a,{...body,confirmedLocalProcessing:false})).toThrow();
});

import {governedAuditScope} from "../server/governedOperationAudit";
it("AI-linked manuscript draft creates scoped audit only when explicit writer proposal selected; manual request unchanged",()=>{
 const actor={uid:"owner",email:"owner@example.invalid",role:"Owner" as const},route="/api/projects/p/manuscript/draft";
 expect(governedAuditScope("p",actor,route,{draftKey:"manual-key"})).toBeUndefined();
 expect(governedAuditScope("p",actor,route,{writerProposalId:"writer-"+ "a".repeat(48)})).toMatchObject({projectId:"p",actorUid:"owner",action:"AI_ARRANGEMENT_USED_IN_DRAFT",entityType:"LiteratureDraft",route:"manuscript/draft"});
});

import {validateDiscussionWriterKey,validateDownstreamWriterKey,assertDiscussionWriterConsent,isDownstreamWriterSchema} from "../server/governedSynthesisRoutes";
import {localProposalIdentity} from "../server/governedLocalProposalRecovery";
it("Discussion framing permits only one exact approved Introduction key and no invented prose/citations/numbers",()=>{expect(validateDiscussionWriterKey({selectedIntroductionKey:"i2"},["i1","i2"])).toEqual({selectedIntroductionKey:"i2"});for(const bad of [{selectedIntroductionKey:"i3"},{selectedIntroductionKey:"i1",claim:"Invented causal finding 99%"},{selectedIntroductionKey:["i1","i2"]},{selectedIntroductionKey:"i1",references:["10.fake"]},{}])expect(()=>validateDiscussionWriterKey(bad,["i1","i2"])).toThrow();});
it("Discussion framing fails closed before local dispatch on private, wrong study, provider, consent or forged artifact and uses separate recovery identity",()=>{const ctx={projectId:"p",actor:{uid:"owner",email:"owner@example.invalid",role:"Owner" as const}},b={kind:"Discussion",confirmedLocalProcessing:true,contextSelections:[],expectedVersion:1,expectedRevision:2},a={agentId:"section-writer",responseSchemaId:"local-discussion-key-v1",promptVersion:"local-discussion-framing-v1",provider:"local-general-llm",sensitivity:"Public",includesRawUploads:false,inputArtifactIds:["forged"]} as any,p={projectType:"Original quantitative research",dataSensitivity:"Public",version:1,trustedTransitionIntegrity:{revision:2}};expect(()=>assertDiscussionWriterConsent(p,a,b)).toThrow();for(const bad of [{...a,provider:"openrouter"},{...a,includesRawUploads:true},{...a,sensitivity:"Confidential"}])expect(()=>assertDiscussionWriterConsent(p,bad,b)).toThrow();expect(()=>assertDiscussionWriterConsent({...p,dataSensitivity:"Confidential"},a,b)).toThrow();expect(()=>assertDiscussionWriterConsent(p,a,{...b,confirmedLocalProcessing:false})).toThrow();const x=localProposalIdentity(ctx,"discussion-writer","fixture-key"),y=localProposalIdentity(ctx,"writer","fixture-key");expect(x.id).not.toBe(y.id);expect(x.base).toContain("localDiscussionProposals");expect(governedAuditScope("p",ctx.actor,"/api/projects/p/manuscript/synthesis-draft",{})).toBeUndefined();expect(governedAuditScope("p",ctx.actor,"/api/projects/p/manuscript/synthesis-draft",{writerProposalId:x.id})).toMatchObject({action:"AI_ARRANGEMENT_USED_IN_DRAFT",entityType:"SynthesisDraft"});});

it("Conclusion/Abstract have distinct exact source-key contracts and recovery scopes, no cross-section key or invented prose",()=>{expect(validateDownstreamWriterKey("Conclusion",{selectedDiscussionKey:"d2"},["d1","d2"])).toEqual({selectedDiscussionKey:"d2"});expect(validateDownstreamWriterKey("Abstract",{selectedIntroductionKey:"i1"},["i1","i2"])).toEqual({selectedIntroductionKey:"i1"});for(const [kind,bad,keys] of [["Conclusion",{selectedIntroductionKey:"d1"},["d1","d2"]],["Abstract",{selectedDiscussionKey:"i1"},["i1","i2"]],["Conclusion",{selectedDiscussionKey:"d2",causality:"unsupported"},["d1","d2"]],["Abstract",{selectedIntroductionKey:"i3"},["i1","i2"]]] as const)expect(()=>validateDownstreamWriterKey(kind,bad,[...keys])).toThrow();expect(isDownstreamWriterSchema("local-conclusion-key-v1")).toBe(true);expect(isDownstreamWriterSchema("local-abstract-key-v1")).toBe(true);const c={projectId:"p",actor:{uid:"owner",email:"owner@example.invalid",role:"Owner" as const}},x=["writer","discussion-writer","conclusion-writer","abstract-writer"].map(d=>localProposalIdentity(c,d as any,"same-fixture-key"));expect(new Set(x.map(d=>d.id)).size).toBe(4);expect(x[2].base).toContain("localConclusionProposals");expect(x[3].base).toContain("localAbstractProposals");});
