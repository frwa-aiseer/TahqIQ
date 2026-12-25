import type {ProjectRole} from "../types";
export type AuditScope={projectId:string;actorUid:string;actorEmail:string;actorRole:ProjectRole;action:string;entityType:string;route:string;entityId?:string;exportRead?:boolean};
const routes:Record<string,[string,string,boolean?]>={
 "membership/role":["ROLE_CHANGED","ProjectMember"],
 "agents/literature-retrieval/approve":["SEARCH_PLAN_APPROVED","SearchPlan"],
 "agents/literature-retrieval/approve-and-run":["SEARCH_PLAN_APPROVED","SearchPlan"],
 "agents/literature-retrieval/reject":["AI_ARTIFACT_DISPOSITIONED","SearchPlan"],
 "agents/literature-retrieval/revoke":["SEARCH_PLAN_REVOKED","SearchPlan"],
 "agents/literature-retrieval/review":["LITERATURE_RESULTS_DISPOSITIONED","LiteratureResult"],
 "agents/literature-retrieval/import":["SOURCE_IMPORTED","Source"],
 "agents/literature-retrieval/screening-prepare":["SCREENING_PROPOSAL_CHECKPOINT","ScreeningProposal"],
 "agents/literature-retrieval/synthesis-prepare":["LITERATURE_SYNTHESIS_CHECKPOINT","LiteratureSynthesis"],
 "agents/literature-retrieval/synthesis-review":["LITERATURE_SYNTHESIS_REVIEWED","LiteratureSynthesis"],
 "agents/literature-retrieval/extraction-prepare":["EVIDENCE_EXTRACTION_CHECKPOINT","EvidenceProposal"],
 "agents/literature-retrieval/passage-review":["PASSAGE_REVIEWED","EvidencePassage"],
 "agents/literature-retrieval/source-approve":["SOURCE_VERIFICATION_CHANGED","Source"],
 "agents/literature-retrieval/evidence-approve":["EVIDENCE_APPROVED","EvidencePassage"],
 "agents/literature-retrieval/claim-decide":["CLAIM_VERIFICATION_CHANGED","Claim"],
 "analysis/approve":["DATASET_AND_ANALYSIS_PLAN_APPROVED","AnalysisInput"],
 "analysis/review":["ANALYSIS_REVIEWED","AnalysisOutput"],
 "analysis/revoke":["ANALYSIS_INPUT_REVOKED","AnalysisInput"],
 "analysis/result-approve":["ANALYSIS_APPROVED_FOR_DRAFT","AnalysisOutput"],
 "analysis/result-review":["ARTIFACT_REVIEWED","ResultsDraft"],
 "analysis/result-export":["EXPORT_RECORDED","ResultsDraft",true],
 "ai-proposals/decide":["AI_ARTIFACT_DISPOSITIONED","AiArtifact"],
 "qualitative/approve":["QUALITATIVE_INPUT_APPROVED","QualitativeInput"],
 "qualitative/review":["QUALITATIVE_REVIEWED","QualitativeAnalysis"],
 "qualitative/revoke":["QUALITATIVE_INPUT_REVOKED","QualitativeInput"],
 "qualitative/quote-approve":["SYNTHETIC_QUOTE_DISCLOSURE_APPROVED","QualitativeQuote"],
 "qualitative/quote-revoke":["SYNTHETIC_QUOTE_DISCLOSURE_REVOKED","QualitativeQuote"],
 "qualitative/theme-review":["AI_ARTIFACT_DISPOSITIONED","QualitativeThemeSuggestion"],
 "qualitative/suggestion-review":["AI_ARTIFACT_DISPOSITIONED","QualitativeSuggestion"],
 "qualitative/comparison-submit":["CODER_COMPARISON_RECORDED","QualitativeComparison"],
 "qualitative/comparison-resolve":["CODER_DISAGREEMENT_RESOLVED","QualitativeComparison"],
 "systematic-review/create":["SYSTEMATIC_COHORT_CREATED","SystematicReview"],
 "systematic-review/screen":["SYSTEMATIC_TITLE_SCREENED","SystematicReview"],
 "systematic-review/resolve":["SYSTEMATIC_TITLE_RESOLVED","SystematicReview"],
 "systematic-review/revoke":["SYSTEMATIC_COHORT_REVOKED","SystematicReview"],
 "systematic-review/prepare-fulltext":["SYSTEMATIC_FULLTEXT_PREPARED","SystematicReview"],
 "systematic-review/screen-fulltext":["SYSTEMATIC_FULLTEXT_SCREENED","SystematicReview"],
 "systematic-review/resolve-fulltext":["SYSTEMATIC_FULLTEXT_RESOLVED","SystematicReview"],
 "empirical/gap-save":["EMPIRICAL_GAP_QUESTION_REVIEWED","EmpiricalGap"],
 "systematic-review/gap-save":["SYSTEMATIC_GAP_REVIEWED","SystematicGap"],
 "manuscript/draft":["AI_ARRANGEMENT_USED_IN_DRAFT","LiteratureDraft"],
 "manuscript/synthesis-draft":["AI_ARRANGEMENT_USED_IN_DRAFT","SynthesisDraft"],
 "manuscript/conclusion-writer-decide":["AI_ARTIFACT_DISPOSITIONED","ConclusionFraming"],
 "manuscript/abstract-writer-decide":["AI_ARTIFACT_DISPOSITIONED","AbstractFraming"],
 "manuscript/discussion-writer-decide":["AI_ARTIFACT_DISPOSITIONED","DiscussionFraming"],
 "manuscript/local-writer-decide":["AI_ARTIFACT_DISPOSITIONED","LiteratureArrangement"],
 "manuscript/review":["ARTIFACT_REVIEWED","LiteratureDraft"],
 "manuscript/methods-review":["ARTIFACT_REVIEWED","MethodsDraft"],
 "manuscript/qualitative-review":["ARTIFACT_REVIEWED","QualitativeDraft"],
 "manuscript/systematic-review":["ARTIFACT_REVIEWED","SystematicDraft"],
 "manuscript/synthesis-review":["ARTIFACT_REVIEWED","SynthesisDraft"],
 "manuscript/literature-review-withdraw":["OPTIONAL_LITERATURE_REVIEW_WITHDRAWN","LiteratureDraft"],
 "manuscript/export-draft":["EXPORT_RECORDED","LiteratureDraft",true],
 "publication/review":["PACKAGE_REVIEWED","ReviewPackage"],
 "publication/specialist-assign":["SPECIALIST_ASSIGNED","ReviewAssignment"],
 "publication/specialist-reviewer-submit":["SPECIALIST_REVIEW_RECORDED","SpecialistReview"],
 "local-proposal-recovery":["LOCAL_REQUEST_CANCELED_BEFORE_DISPATCH","LocalProposalRequest"],
 "publication/specialist-model-decide":["AI_ARTIFACT_DISPOSITIONED","SpecialistPriorityProposal"],
 "publication/editorial-critic-decide":["AI_ARTIFACT_DISPOSITIONED","EditorialPriorityProposal"],
 "publication/editorial-propose":["EDITORIAL_PROPOSAL_RECORDED","EditorialProposal"],
 "publication/editorial-decide":["EDITORIAL_REVIEW_DISPOSITIONED","EditorialProposal"],
 "publication/editorial-export":["EXPORT_RECORDED","EditorialProposal",true],
 "publication/editorial-structure-export":["EXPORT_RECORDED","EditorialStructure",true],
 "publication/revision-decide":["REVISION_DECISION_RECORDED","RevisionDecision"],
 "publication/specialist-respond":["SPECIALIST_RESPONSE_RECORDED","SpecialistReview"],
 "publication/ethics-save":["ETHICS_SCOPE_RECORDED","EthicsScope"],
 "publication/ethics-withdraw":["ETHICS_SCOPE_WITHDRAWN","EthicsScope"],
 "publication/declarations-save":["AUTHOR_ETHICS_DECLARATIONS_RECORDED","DeclarationProfile"],
 "publication/declarations-attest":["AUTHOR_SIGNED_OFF_REVIEW_ONLY","AuthorAttestation"],
 "publication/declarations-withdraw":["AUTHOR_ATTESTATION_WITHDRAWN","AuthorAttestation"],
 "publication/cover-review":["COVER_DRAFT_REVIEWED","CoverDraft"],
 "publication/visual-review":["ARTIFACT_REVIEWED","ScientificVisual"],
 "publication/export":["EXPORT_RECORDED","ReviewPackage",true],
 "publication/review-layout-export":["REVIEW_LAYOUT_EXPORTED","ReviewLayoutJob"],
 "publication/formats":["EXPORT_RECORDED","ReviewExportJob"],
};
export function governedAuditScope(projectId:string,actor:{uid:string;email:string|null;role:ProjectRole},route:string,body:unknown):AuditScope|undefined{
 const name=route.replace(/^\/api\/projects\/[^/]+\//,"");const spec=routes[name];if(!spec||name==="local-proposal-recovery"&&!(body&&typeof body==="object"&&(body as any).action==="abandon-unclaimed")||["manuscript/draft","manuscript/synthesis-draft"].includes(name)&&!(body&&typeof body==="object"&&Object.hasOwn(body,"writerProposalId")))return;
 if(!actor.email)throw Error("Authenticated attributable audit actor required.");
 // Entity ID is accepted ONLY for grouping a successful server-validated export;
 // actual before/after authoritative reads and result receipt are hashed.
 const b=body as any,entityId=spec[2]&&typeof(b?.draftId??b?.packageId??b?.proposalId)==="string"?(b.draftId??b.packageId??b.proposalId):undefined;
 return {projectId,actorUid:actor.uid,actorEmail:actor.email,actorRole:actor.role,action:spec[0],entityType:spec[1],route:name,...(entityId?{entityId}:{}),...(spec[2]?{exportRead:true}:{})};
}
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
function summary(v:unknown,digest:(x:unknown)=>string){
 if(v===null)return null;
 const r=obj(v)?v:{};
 return {digest:digest(v),...Object.fromEntries(["state","status","decision","version","role","publicationReady","manuscriptApproved","beforeRole","afterRole","targetUid"].filter(k=>typeof r[k]==="string"||typeof r[k]==="number"||typeof r[k]==="boolean").map(k=>[k,r[k]]))};
}
function extractReceiptFacts(v:unknown,rationales:Set<string>,ids:Set<string>,depth=0){
 if(depth>3||!obj(v))return;
 for(const [key,val] of Object.entries(v)){
  if(/^(rationale|reason|revokeReason|reviewRationale|approvalRationale)$/i.test(key)&&typeof val==="string"&&val.length<=2000&&val.trim())rationales.add(val);
  if(/^(?:evidence|source|claim|dataset|analysis|draft|result|approval|receipt|package|artifact|author|assignment|profile|operation|proposal|review)(?:Id|Ids|Digest|Hash)$/i.test(key)){
   for(const item of Array.isArray(val)?val:[val])if(typeof item==="string"&&/^[A-Za-z0-9_:-]{1,200}$/.test(item))ids.add(item);
  }
  // Only known immutable decision wrappers, never raw scientific payload, corpus,
  // prompts, model responses or arbitrary client data.
  if(["review","approval","receipt","disposition","declaration","record","job","attestation","withdrawal","transition","use","draft","localWriterProvenance","gateway"].includes(key))extractReceiptFacts(val,rationales,ids,depth+1);
 }
}
export type AuditMutation={path:string;before:unknown;after:unknown;operation:"create"|"set"};
export function buildGovernedAuditEvent(scope:AuditScope,mutations:AuditMutation[],readResult:unknown,digest:(x:unknown)=>string,id:string,timestamp:string,validatedReads:Array<{path:string;value:unknown}>=[]){
 const rationales=new Set<string>(),ids=new Set<string>();
 mutations.forEach(m=>{extractReceiptFacts(m.after,rationales,ids);ids.add(m.path.split("/").at(-1)!);});
 if(scope.exportRead&&readResult){extractReceiptFacts(readResult,rationales,ids);for(const r of validatedReads){extractReceiptFacts(r.value,rationales,ids);ids.add(r.path.split("/").at(-1)!);}}
 const entities=mutations.map(m=>({receiptPath:m.path,operation:m.operation,before:summary(m.before,digest),after:summary(m.after,digest)}));
 const logicalKeys:Record<string,string[]>={ProjectMember:["targetUid"],Claim:["claimId","id"],Source:["sourceId","id"],EvidencePassage:["evidenceId","id"],AnalysisInput:["analysisId","id"],AnalysisOutput:["analysisId","id"],ResultsDraft:["draftId","id"],ReviewPackage:["packageId","id"],ReviewExportJob:["exportId","id"],AuthorAttestation:["authorUid","id"],EthicsScope:["receiptDigest","packageId"],AiArtifact:["artifactId","proposalId","id"]};
 const candidates=mutations.flatMap(m=>obj(m.after)?[m.after,...["approval","review","record","job","disposition","receipt","attestation","use","draft"].flatMap(k=>obj(m.after)&&obj(m.after[k])?[m.after[k] as Record<string,unknown>]:[])]:[]);
 const logical=(logicalKeys[scope.entityType]??["draftId","proposalId","reviewId","id"]).flatMap(k=>candidates.flatMap(c=>typeof c[k]==="string"&&c[k]!==scope.projectId?[c[k] as string]:[]))[0];
 const entityId=scope.entityId??logical??mutations[0]?.path.split("/").at(-1)??id;
 const action=scope.route==="agents/literature-retrieval/approve-and-run"&&!mutations.some(m=>m.operation==="create"&&/\/literatureApprovals\/[^/]+$/.test(m.path))?"LITERATURE_RETRIEVAL_CHECKPOINT":scope.action;
 const event={schemaVersion:1,id,projectId:scope.projectId,actor:{uid:scope.actorUid,email:scope.actorEmail,role:scope.actorRole},action,entityType:scope.entityType,entityId,route:scope.route,timestamp,rationale:[...rationales].slice(0,8).join("\n")||"System record of exact server-validated "+action.toLowerCase().replace(/_/g," ")+". No independent scientific approval.",evidenceIds:[...ids].slice(0,100),before:[...entities.map(e=>({receiptPath:e.receiptPath,state:e.before})),...validatedReads.map(r=>({receiptPath:r.path,state:summary(r.value,digest)}))],after:[...entities.map(e=>({receiptPath:e.receiptPath,state:e.after})),...(scope.exportRead&&readResult?[{receiptPath:entityId,state:{digest:digest(readResult),status:"Generated review-only bytes"}}]:[])],...(scope.exportRead&&readResult?{exportResultDigest:digest(readResult),generationOnly:true}:{}),immutable:true,trustedServerCreated:true,publicationReady:false};
 return {...event,eventDigest:digest(event)};
}
