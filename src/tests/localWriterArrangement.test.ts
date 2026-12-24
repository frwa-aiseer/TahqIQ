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
