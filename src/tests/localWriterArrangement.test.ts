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

import {localLiteratureWriterContract,validLocalLiteratureWriterReceipt} from "../server/literatureRetrievalRoutes";
it("new LiteratureReviewWriter has its own strict contract and historical exact v1 receipts remain readable",()=>{
 const lr=localLiteratureWriterContract(" Literature   Review "),intro=localLiteratureWriterContract("Introduction");
 expect(lr).toMatchObject({prompt:"local-literature-review-arrangement-v1",schema:"local-literature-review-permutation-v1",feature:"LiteratureReviewWriter"});
 expect(lr.prompt).not.toBe(intro.prompt);
 const event={promptVersion:lr.prompt,responseSchemaId:lr.schema,feature:lr.feature,section:"Literature Review"};
 expect(validLocalLiteratureWriterReceipt("Literature Review",event)).toBe(true);
 expect(validLocalLiteratureWriterReceipt("Introduction",event)).toBe(false);
 for(const bad of [{...event,feature:"section-writer"},{...event,section:"Introduction"},{...event,promptVersion:intro.prompt},{...event,responseSchemaId:intro.schema}])expect(validLocalLiteratureWriterReceipt("Literature Review",bad)).toBe(false);
 expect(validLocalLiteratureWriterReceipt("Literature Review",{promptVersion:intro.prompt,responseSchemaId:intro.schema})).toBe(true);
});

import {serializeOptionalLiteratureSupplement} from "../server/governedReviewFormats";
import {digestWorkflowPayload} from "../server/durableWorkflowOrchestrator";
it("optional review ZIP serialization includes exact digest-bound AI proof, rejects dropped/tampered proof and preserves manual export",()=>{
 const legacy={id:"reviewliterature-"+ "a".repeat(48),binding:{sectionId:"optional-literature-review-v1"},text:"Literature text.",citations:[],spans:[],numericEvidence:{},limitations:["Review only"]} as any;
 const proof={proposalId:"writer-"+"b".repeat(48),gateway:{provider:"local-general-llm",usage:{totalTokens:164}},scientificApproval:false},binding={...legacy.binding,localWriterProvenanceDigest:digestWorkflowPayload(proof)};
 expect(JSON.parse(serializeOptionalLiteratureSupplement(legacy).toString())).not.toHaveProperty("localWriterProvenance");
 const accepted={...legacy,binding,localWriterProvenance:proof};
 expect(JSON.parse(serializeOptionalLiteratureSupplement(accepted).toString())).toMatchObject({binding,localWriterProvenance:proof,publicationReady:false});
 for(const bad of [{...accepted,localWriterProvenance:undefined},{...accepted,localWriterProvenance:{...proof,scientificApproval:true}},{...accepted,binding:legacy.binding}])expect(()=>serializeOptionalLiteratureSupplement(bad)).toThrow(/writer provenance digest mismatch/);
});
