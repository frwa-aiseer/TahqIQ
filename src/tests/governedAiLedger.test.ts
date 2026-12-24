import {expect,it} from "vitest";
import {assertPublicModelConsent} from "../server/governedAiLedger";
const attempt={agentId:"search-planning",sensitivity:"Public",includesRawUploads:false,inputArtifactIds:["research-question:q"]} as any;
const p={dataSensitivity:"Public",researchQuestions:[{id:"q",question:"Exact public question",dataSensitivity:"Public",isApproved:true,approvalDate:"2026-01-01"}]};
const b={confirmedPublicModelProcessing:true,researchQuestionId:"q",expectedQuestionText:"Exact public question",expectedApprovalDate:"2026-01-01"};
it("rechecks exact current approved public consent just before model call",()=>{expect(()=>assertPublicModelConsent(p,attempt,b)).not.toThrow();for(const patch of [{dataSensitivity:"Confidential"},{researchQuestions:[{...p.researchQuestions[0],isApproved:false}]},{researchQuestions:[{...p.researchQuestions[0],question:"Changed"}]}])expect(()=>assertPublicModelConsent({...p,...patch},attempt,b)).toThrow();expect(()=>assertPublicModelConsent(p,attempt,{...b,confirmedPublicModelProcessing:false})).toThrow();expect(()=>assertPublicModelConsent(p,{...attempt,includesRawUploads:true},b)).toThrow();});
