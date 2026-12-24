import {inspectSystematicReporting} from "../server/governedSystematicReportingRoutes";
import {inspectSystematicGap,saveSystematicGap} from "../server/governedSystematicGapRoutes";
import {listSynthesisInputs,previewSynthesis,createSynthesisDraft,reviewSynthesisDraft,inspectSynthesisDraft} from "../server/governedSynthesisRoutes";
import {previewSystematicDraft,createSystematicDraft,reviewSystematicDraft,inspectSystematicDraft,resolvePublicationSystematicDraft} from "../server/governedSystematicDraftRoutes";
import {createHash} from "node:crypto";
import {describe,it,expect} from "vitest";
import {createEmptyProject} from "../data/demoProject";
import {runSearchStrategyAgent} from "../lib/searchStrategyAgent";
import {createGovernedDraft,reviewGovernedDraft,inspectSystematicEvidenceCoverage,queryGovernedLiteratureEvidence,reviewGovernedLiteraturePassage,checkGovernedSourceRegistry,approveGovernedSourceRegistry,approveGovernedPassageEvidence,proposeGovernedClaim,decideGovernedClaim,inspectGovernedClaim,recordLiteratureDisposition,importReviewedLiterature,uploadGovernedLiteratureDocument,approvePersistedLiteraturePlan,executePersistedLiteratureRetrieval,revokePersistedLiteraturePlan} from "../server/literatureRetrievalRoutes";
import {prepareSystematicFullText,submitSystematicFullText,resolveSystematicFullText,createSystematicReview,submitSystematicTitleScreen,resolveSystematicTitleScreen,inspectSystematicReview,currentSystematicReview,revokeSystematicReview} from "../server/governedSystematicReviewRoutes";
import {digestWorkflowPayload as digest,deriveWorkflowOperationId,type AtomicWorkflowStore,type WorkflowTransaction} from "../server/durableWorkflowOrchestrator";
class Store implements AtomicWorkflowStore{
 docs=new Map<string,any>();tail:Promise<unknown>=Promise.resolve();
 transaction<T>(f:(t:WorkflowTransaction)=>Promise<T>):Promise<T>{const p=this.tail.then(async()=>{const n=structuredClone(this.docs);const v=await f({get:async k=>n.get(k)??null,create:(k,x)=>{if(n.has(k))throw Error("exists");n.set(k,structuredClone(x));},set:(k,x)=>n.set(k,structuredClone(x))});this.docs=n;return v;});this.tail=p.catch(()=>undefined);return p;}
}
async function fixture(partial=false,conflict=false){
 const store=new Store(),projectId="sys",ctx={projectId,actor:{uid:"owner",email:"owner@example.invalid",role:"Owner" as const},store},reviewer={...ctx,actor:{uid:"reviewer",email:"reviewer@example.invalid",role:"Reviewer" as const}},other={...ctx,actor:{uid:"other",email:"other@example.invalid",role:"Reviewer" as const}};
 const p=createEmptyProject({id:projectId,ownerUid:"owner",members:{owner:"Owner",reviewer:"Reviewer",other:"Reviewer"},dataSensitivity:"Public",discipline:"Agronomy",projectType:"Systematic review",researchQuestions:[{id:"q",question:"Synthetic review scope",type:"Primary",isApproved:true,approvalDate:"2026-01-01",approvedByUid:"owner",dataSensitivity:"Public",hypotheses:[],finerScore:{feasible:4,interesting:4,novel:4,ethical:4,relevant:4,totalScore:20}}]});store.docs.set("projects/sys",p);
 const proposal=await runSearchStrategyAgent(projectId,{projectId,researchQuestion:"Synthetic review scope",field:"Agronomy",studyType:"Systematic review",existingKeywords:[],providers:["Crossref","OpenAlex"],filters:{maxResultsPerProvider:5}},{attribution:{provider:"synthetic",model:"fixture",promptVersion:"test"},propose:async()=>({concepts:[{concept:"synthetic review",synonyms:[]}],controlledVocabularySuggestions:[],inclusionConcepts:[],exclusionConcepts:[],ambiguities:[]})});
 const op=deriveWorkflowOperationId({projectId,actorUid:"owner",agentId:"search-planning",idempotencyKey:"systematic-fixture-001"});store.docs.set("workflowOrchestrationProjects/"+digest(projectId)+"/runs/"+digest(op),{projectId,operationId:op,agentId:"search-planning",state:"Completed",approvalState:"Pending Researcher Review",prerequisiteArtifactId:"q",outputArtifactId:proposal.proposalId,outputPayload:proposal,completionDigest:digest({outputArtifactId:proposal.proposalId,outputPayload:proposal})});
 await approvePersistedLiteraturePlan(ctx,{proposalOperationId:op,proposalId:proposal.proposalId,confirmedReviewed:true,confirmedPublicExternalSearch:true,rationale:"Synthetic reviewed search"});
 const record=(provider:"Crossref"|"OpenAlex",doi:string,recordId:string,pmid?:string)=>({success:true as const,providerId:provider==="Crossref"?"crossref" as const:"openalex" as const,providerName:provider,providerRecordId:recordId,doi,pmid,title:"Synthetic title "+recordId,year:2024,authors:["Fixture A"],journalOrVenue:"Synthetic journal",retrievedAt:"2026-01-01",identifiers:{doi,pmid}});
 await executePersistedLiteratureRetrieval(ctx,{proposalOperationId:op},{allowedTools:{Crossref:async()=>({results:[record("Crossref","10.1234/one","a","1"),record("Crossref","10.1234/two","b")]}),OpenAlex:async()=>partial?{results:[],error:{kind:"provider_error",message:"Synthetic unavailable"}}:{results:[record("OpenAlex","10.1234/one","c",conflict?"2":"1"),record("OpenAlex","10.1234/three","d")]}}});
 const body={proposalOperationIds:[op],reviewerUid:"reviewer",parentId:null,criteria:[{kind:"Include",description:"Relevant review records"},{kind:"Exclude",description:"Unrelated review records"}],confirmedScope:true,confirmedPublicReviewer:true};
 return {ctx,reviewer,other,store,op,body};
}
describe("R14a1 exact durable systematic metadata review",()=>{
 it("deduplicates exact stable ID, blinds independent decisions, resolves disagreements and reports truthful incomplete flow",async()=>{
  const f=await fixture();const created=await createSystematicReview(f.ctx,f.body),r=created.receipt;
  expect(r.candidates).toHaveLength(3);expect(r.candidates.map(c=>c.records.length).sort()).toEqual([1,1,2]);
  expect((await createSystematicReview(f.ctx,f.body)).replayed).toBe(true);
  await expect(inspectSystematicReview(f.other,{id:r.id})).rejects.toThrow(/assigned/);
  const ids=r.candidates.map(c=>c.id),a=ids.map((candidateId,i)=>({candidateId,decision:i===0?"Advance":"Exclude",criterionId:i===0?"criterion-1":"criterion-2",reason:"Owner synthetic exact rationale"}));
  const b=ids.map((candidateId,i)=>({candidateId,decision:i<2?"Advance":"Exclude",criterionId:i<2?"criterion-1":"criterion-2",reason:"Reviewer synthetic exact rationale"}));
  await submitSystematicTitleScreen(f.ctx,{id:r.id,snapshotDigest:r.snapshotDigest,decisions:a,confirmedIndependentReview:true});
  const blind=await inspectSystematicReview(f.reviewer,{id:r.id});expect(blind.ownDecision).toBeNull();expect(blind.comparison).toBeNull();expect(blind.flow.independentlyScreened).toBe(0);
  await expect(submitSystematicTitleScreen(f.reviewer,{id:r.id,snapshotDigest:"forged",decisions:b,confirmedIndependentReview:true})).rejects.toThrow(/digest/);
  await submitSystematicTitleScreen(f.reviewer,{id:r.id,snapshotDigest:r.snapshotDigest,decisions:b,confirmedIndependentReview:true});
  const compared=await inspectSystematicReview(f.ctx,{id:r.id});expect(compared.comparison!.disagreements).toEqual([ids[1]]);expect(compared.flow.finalTitleExcluded).toBeNull();
  const resolve={id:r.id,ownerDigest:compared.comparison!.ownerDecision.decisionDigest,reviewerDigest:compared.comparison!.reviewerDecision.decisionDigest,resolutions:[{candidateId:ids[1],decision:"Advance",criterionId:"criterion-1",reason:"Reviewed disagreement rationale"}],confirmedResolution:true};
  await expect(resolveSystematicTitleScreen(f.reviewer,resolve)).rejects.toThrow(/owner/);
  await resolveSystematicTitleScreen(f.ctx,resolve);
  const final=await inspectSystematicReview(f.ctx,{id:r.id});expect(final.flow).toMatchObject({normalizedRecordsReturned:4,duplicatesRemoved:1,uniqueCandidates:3,independentlyScreened:3,finalTitleExcluded:1,eligibleForFullTextAssessment:2,fullTextAssessed:null,includedStudies:null,coverageIncomplete:false});
  expect(final.publicationReady).toBe(false);expect((await currentSystematicReview(f.reviewer,{})).status).toBe("ok");
  await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw public search"});await expect(inspectSystematicReview(f.ctx,{id:r.id})).rejects.toThrow(/revoked/);
  await revokeSystematicReview(f.ctx,{id:r.id,reason:"Stop this cohort"});
 });
 it("preserves provider failure, blocks conflicted identity and unassigned/owner-self reviewer",async()=>{
  const f=await fixture(true);const r=(await createSystematicReview(f.ctx,f.body)).receipt;const state=await inspectSystematicReview(f.ctx,{id:r.id});expect(state.flow.coverageIncomplete).toBe(true);expect(state.flow.failedProviders[0].provider).toBe("OpenAlex");expect(state.flow.normalizedRecordsReturned).toBe(2);
  await expect(createSystematicReview(f.ctx,{...f.body,reviewerUid:"owner"})).rejects.toThrow(/distinct/);
  const c=await fixture(false,true);await expect(createSystematicReview(c.ctx,c.body)).rejects.toThrow(/Conflicting stable/);
 });
});

it("binds exact imported indexed version, blinds full-text decisions and separates unavailable reports from exclusions",async()=>{
 const f=await fixture(),r=(await createSystematicReview(f.ctx,f.body)).receipt,ids=r.candidates.map(x=>x.id);
 const decisions=ids.map((candidateId,i)=>({candidateId,decision:i===2?"Exclude":"Advance",criterionId:i===2?"criterion-2":"criterion-1",reason:"Exact reviewer title reason"}));
 for(const c of [f.ctx,f.reviewer])await submitSystematicTitleScreen(c,{id:r.id,snapshotDigest:r.snapshotDigest,decisions,confirmedIndependentReview:true});
 let state=await inspectSystematicReview(f.ctx,{id:r.id});await resolveSystematicTitleScreen(f.ctx,{id:r.id,ownerDigest:state.comparison!.ownerDecision.decisionDigest,reviewerDigest:state.comparison!.reviewerDecision.decisionDigest,resolutions:[],confirmedResolution:true});
 state=await inspectSystematicReview(f.ctx,{id:r.id});
 const source=r.candidates[0].records[0].sourceId;
 await recordLiteratureDisposition(f.ctx,{proposalOperationId:f.op,selectedSourceIds:[source],rationale:"Exact synthetic report selected"});
 await importReviewedLiterature(f.ctx,{proposalOperationId:f.op,confirmedImport:true,expectedVersion:1,expectedRevision:0});
 const bytes=Buffer.from("Synthetic report exact full text. This fixture contains no real research data."),d=await uploadGovernedLiteratureDocument(f.ctx,{proposalOperationId:f.op,sourceId:source,documentVersion:"v1",filename:"synthetic.txt",fileBase64:bytes.toString("base64"),expectedHash:createHash("sha256").update(bytes).digest("hex"),rightsBasis:"Synthetic fixture created for test",confirmedRights:true,confirmedSourceMatch:true});
 const query={proposalOperationId:f.op,documentIds:[d.document.documentId],query:"synthetic report exact",limit:5};
 await expect(queryGovernedLiteratureEvidence(f.ctx,query)).rejects.toThrow(/full-text screening|full-text inclusion/);
 const valid={id:r.id,titleDigest:state.titleResolutionDigest,confirmedLawfulAccess:true,bindings:[{candidateId:ids[0],proposalOperationId:f.op,sourceId:source,documentId:d.document.documentId},{candidateId:ids[1],unavailableReason:"Lawful copy not located"}]};
 await expect(prepareSystematicFullText(f.reviewer,valid)).rejects.toThrow(/owner/);
 await expect(prepareSystematicFullText(f.ctx,{...valid,bindings:[{...valid.bindings[0],candidateId:ids[1]}, {...valid.bindings[1],candidateId:ids[0]}]})).rejects.toThrow(/exact returned record/);
 await prepareSystematicFullText(f.ctx,valid);expect((await prepareSystematicFullText(f.ctx,valid)).replayed).toBe(true);
 state=await inspectSystematicReview(f.ctx,{id:r.id});const full=state.fullText!;expect(full.receipt.bindings.find(x=>x.document)).toMatchObject({document:{documentHash:d.document.documentHash}});expect(JSON.stringify(full)).not.toContain(bytes.toString());
 const row={candidateId:ids[0],decision:"Advance",criterionId:"criterion-1",reason:"Exact lawful full-text relevance"};const input={id:r.id,stageDigest:full.receipt.stageDigest,decisions:[row],confirmedIndependentFullText:true};
 await expect(submitSystematicFullText(f.ctx,{...input,decisions:[{...row,candidateId:ids[1]}]})).rejects.toThrow(/candidate/);
 await submitSystematicFullText(f.ctx,input);expect((await submitSystematicFullText(f.ctx,input)).replayed).toBe(true);
 const blind=await inspectSystematicReview(f.reviewer,{id:r.id});expect(blind.fullText!.ownDecision).toBeNull();expect(blind.fullText!.comparison).toBeNull();
 await submitSystematicFullText(f.reviewer,{...input,decisions:[{...row,decision:"Exclude",criterionId:"criterion-2"}]});state=await inspectSystematicReview(f.ctx,{id:r.id});const comp=state.fullText!.comparison!;
 const resolve={id:r.id,stageDigest:full.receipt.stageDigest,ownerDigest:comp.ownerDecision.decisionDigest,reviewerDigest:comp.reviewerDecision.decisionDigest,resolutions:[row],confirmedResolution:true};
 await expect(resolveSystematicFullText(f.reviewer,resolve)).rejects.toThrow(/owner/);
 await resolveSystematicFullText(f.ctx,resolve);state=await inspectSystematicReview(f.ctx,{id:r.id});expect(state.flow).toMatchObject({reportsSought:2,reportsRetrieved:1,reportsNotRetrieved:1,fullTextAssessed:1,fullTextExcluded:0,includedReports:1,includedStudies:null});
 await expect(queryGovernedLiteratureEvidence(f.ctx,query)).rejects.toThrow(/registry approval/);
 expect(await inspectSystematicEvidenceCoverage(f.ctx,{})).toMatchObject({uncoveredReportCount:1,unlinkedReportCount:1,reports:[{registryCurrent:false}]});
 const record=r.candidates[0].records[0],mock=async()=>new Response(JSON.stringify({message:{DOI:record.identifiers.doi,title:[record.title],author:[{family:"Fixture A"}],published:{"date-parts":[[record.year]]},"container-title":[record.journal],relation:{},"update-to":[]}}),{status:200});
 const checked=await checkGovernedSourceRegistry(f.ctx,{proposalOperationId:f.op,sourceId:source,checkKey:"systematic-registry-fixture",confirmedPublicRegistryLookup:true},mock as typeof fetch);
 expect(checked.result.status).toBe("Match");
 const revision=()=>{const p=f.store.docs.get("projects/sys");return {expectedVersion:p.version||1,expectedRevision:p.trustedTransitionIntegrity?.revision||0}};
 await approveGovernedSourceRegistry(f.ctx,{proposalOperationId:f.op,sourceId:source,checkId:checked.checkId,confirmedIdentity:true,rationale:"Exact synthetic registry identity",...revision()});
 const q=await queryGovernedLiteratureEvidence(f.ctx,query),hit=q.results[0];expect(hit.text).toContain("Synthetic report exact full text");
 await expect(queryGovernedLiteratureEvidence(f.reviewer,query)).rejects.toThrow(/owner/);
 await reviewGovernedLiteraturePassage(f.ctx,{proposalOperationId:f.op,documentId:d.document.documentId,chunkId:hit.chunkId,decision:"Relevant",rationale:"Exact included report passage"});
 const ev=await approveGovernedPassageEvidence(f.ctx,{proposalOperationId:f.op,documentId:d.document.documentId,chunkId:hit.chunkId,expectedDocumentHash:hit.documentHash,expectedChunkHash:hit.chunkHash,confirmedExactPassage:true,rationale:"Explicit included passage review",...revision()});
 const claimInput={proposalKey:"systematic-claim-001",claimText:"The synthetic report describes a fixture.",claimType:"Background fact",manuscriptSection:"Introduction",rationale:"Exact synthetic bounded wording",evidenceLinks:[{evidenceId:ev.evidence.evidenceId,relationship:"Supports",rationale:"Exact direct support"}],...revision()};
 const claim=await proposeGovernedClaim(f.ctx,claimInput);expect(claim.proposal.links[0].binding.systematicProof?.reviewId).toBe(r.id);
 await decideGovernedClaim(f.ctx,{proposalId:claim.proposal.proposalId,decision:"Approve",confirmedExactClaim:true,confirmedEvidenceAssessment:true,rationale:"Exact claim reviewed independently from evidence",...revision()});
 expect(await inspectSystematicEvidenceCoverage(f.ctx,{})).toMatchObject({uncoveredReportCount:0,unlinkedReportCount:0,reports:[{registryCurrent:true}]});
 const contradiction=await proposeGovernedClaim(f.ctx,{...claimInput,proposalKey:"systematic-contradiction",claimText:"Synthetic assertion with reported conflict.",evidenceLinks:[{evidenceId:ev.evidence.evidenceId,relationship:"Contradicts",rationale:"Explicit reported synthetic discrepancy"}],...revision()});
 expect(contradiction.proposal.assessment.status).toBe("Contradiction reported");
 await expect(decideGovernedClaim(f.ctx,{proposalId:contradiction.proposal.proposalId,decision:"Approve",confirmedExactClaim:true,confirmedEvidenceAssessment:true,rationale:"Cannot approve reported conflict",...revision()})).rejects.toThrow(/contradiction/i);
 const resultInput={...claimInput,proposalKey:"systematic-findings-001",claimText:"The synthetic report is a test fixture.",manuscriptSection:"Results",...revision()};
 const resultClaim=await proposeGovernedClaim(f.ctx,resultInput),approved=await decideGovernedClaim(f.ctx,{proposalId:resultClaim.proposal.proposalId,decision:"Approve",confirmedExactClaim:true,confirmedEvidenceAssessment:true,rationale:"Exact review-only finding",...revision()});
 const resultClaimId=String((approved.disposition as Record<string,unknown>).claimId);
 const mi={kind:"Methods",sectionId:"sec-3",reviewId:r.id,claimIds:[]};
 const ri={kind:"Results",sectionId:"sec-4",reviewId:r.id,claimIds:[resultClaimId]};
 await expect(previewSystematicDraft(f.reviewer,mi)).rejects.toThrow(/owner/);
 await expect(previewSystematicDraft(f.ctx,{...ri,claimIds:[String(claim.proposal.proposalId)]})).rejects.toThrow(/selections/);
 const methods=await previewSystematicDraft(f.ctx,mi),results=await previewSystematicDraft(f.ctx,ri);
 expect(methods.assembly.text).toContain("Independent title/metadata screening");expect(results.assembly.text).toContain("1 not retrieved");expect(results.assembly.text).toContain("Unique study count: not established");expect(results.assembly.text).toContain("The synthetic report is a test fixture.");
 expect(results.assembly.citations).toHaveLength(1);expect(JSON.stringify(results.assembly)).not.toContain(bytes.toString());
 const make=async(i:any,v:any,key:string)=>createSystematicDraft(f.ctx,{...i,inputDigest:v.inputDigest,confirmedExactInputs:true,confirmedLimitations:true,rationale:"Exact review wording and limitations",draftKey:key,parentDraftId:null,...revision()});
 const md=await make(mi,methods,"systematic-methods-draft"),rd=await make(ri,results,"systematic-results-draft");
 await expect(f.store.transaction(t=>resolvePublicationSystematicDraft(f.ctx,t,rd.draft.id,rd.draftDigest))).rejects.toThrow(/reviewed/);
 for(const dd of [md,rd])await reviewSystematicDraft(f.ctx,{draftId:dd.draft.id,draftDigest:dd.draftDigest,confirmedExactDraft:true,decision:"Reviewed",rationale:"Separate systematic section review",...revision()});
 expect((await f.store.transaction(t=>resolvePublicationSystematicDraft(f.ctx,t,rd.draft.id,rd.draftDigest))).draft.id).toBe(rd.draft.id);
 const introClaim=String(((await decideGovernedClaim(f.ctx,{proposalId:claim.proposal.proposalId,decision:"Approve",confirmedExactClaim:true,confirmedEvidenceAssessment:true,rationale:"Exact claim reviewed independently from evidence",...revision()})).disposition as Record<string,unknown>).claimId);
 const intro=await createGovernedDraft(f.ctx,{draftKey:"systematic-intro-draft",sectionId:"sec-2",claimIds:[introClaim],parentDraftId:null,confirmedExactAssembly:true,...revision()});
 await reviewGovernedDraft(f.ctx,{draftId:intro.draft.id,draftDigest:intro.draftDigest,decision:"Reviewed",confirmedExactDraft:true,rationale:"Separate systematic introduction review",...revision()});
 const gapInput={...claimInput,proposalKey:"systematic-gap-claim",claimText:"The synthetic report is a fixture and provides no real research observations.",claimType:"Limitation",manuscriptSection:"Discussion",...revision()};
 const gapProposal=await proposeGovernedClaim(f.ctx,gapInput),gapApproved=await decideGovernedClaim(f.ctx,{proposalId:gapProposal.proposal.proposalId,decision:"Approve",confirmedExactClaim:true,confirmedEvidenceAssessment:true,rationale:"Exact scoped evidence limitation",...revision()});
 const gapId=String((gapApproved.disposition as Record<string,unknown>).claimId);
 const initial=await inspectSystematicGap(f.ctx,{});expect(initial.eligible.map(x=>x.id)).toContain(gapId);
 const gi={reviewId:r.id,decision:"Evidence-limited gap",claimIds:[gapId],parentId:null,rationale:"Researcher reviewed exact scoped limitation",confirmedEvidenceScope:true,...revision()};
 await expect(saveSystematicGap(f.reviewer,gi)).rejects.toThrow(/owner/);
 await expect(saveSystematicGap(f.ctx,{...gi,claimIds:[resultClaimId]})).rejects.toThrow(/Discussion limitation/);
 const gr=await saveSystematicGap(f.ctx,gi);expect((await saveSystematicGap(f.ctx,gi)).replayed).toBe(true);
 const synthIds:string[]=[];
 for(const kind of ["Discussion","Conclusion","Abstract"]){
  const ins=await listSynthesisInputs(f.ctx,{kind});const selections=ins.dependencies.map(dep=>{const e=dep.kind==="Results"?dep.excerpts.find(x=>x.text.startsWith("Researcher-approved exact finding:"))!:dep.excerpts[0];return {sectionId:dep.sectionId,excerptIndex:e.index,excerptDigest:e.digest};});
  const v=await previewSynthesis(f.ctx,{kind,selections});
  if(kind==="Discussion"){expect(v.assembly.text).toContain("Author-qualified limitation/gap");expect(v.assembly.basis.some(x=>x.kind==="Gap")).toBe(true);}
  const d=await createSynthesisDraft(f.ctx,{kind,selections,inputDigest:v.inputDigest,authorChoice:v.authorChoice,confirmedExactDraft:true,confirmedNoNewFindings:true,rationale:"Exact reviewed source excerpts and limitations",draftKey:"systematic-"+kind.toLowerCase()+"-draft",parentDraftId:null,...revision()});
  synthIds.push(d.draft.id);await reviewSynthesisDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest,confirmedExactDraft:true,decision:"Reviewed",rationale:"Separate reviewed downstream section",...revision()});
 }
 const report=await inspectSystematicReporting(f.ctx,{});expect(report.sections.every(x=>x.status==="Current reviewed")).toBe(true);expect(report.checklist.find(x=>x.item==="Unique study grouping")?.status).toBe("Not established");expect(report.publicationReady).toBe(false);
 await expect(inspectSystematicReporting(f.reviewer,{})).rejects.toThrow(/owner/);
 await saveSystematicGap(f.ctx,{...gi,decision:"Not established",claimIds:[],parentId:gr.id,rationale:"Revised explicit conservative gap judgement"});
 expect((await inspectSynthesisDraft(f.ctx,{draftId:synthIds[2]})).current).toBe(false);
 // New version of same approved source is not included by the existing review.
 const d2=await uploadGovernedLiteratureDocument(f.ctx,{proposalOperationId:f.op,sourceId:source,documentVersion:"v2",filename:"synthetic.txt",fileBase64:bytes.toString("base64"),expectedHash:createHash("sha256").update(bytes).digest("hex"),rightsBasis:"Synthetic fixture created for test",confirmedRights:true,confirmedSourceMatch:true});
 await expect(queryGovernedLiteratureEvidence(f.ctx,{...query,documentIds:[d2.document.documentId]})).rejects.toThrow(/not a currently included/);
 await revokeSystematicReview(f.ctx,{id:r.id,reason:"Revoke the systematic cohort"});
 expect((await inspectSystematicDraft(f.ctx,{draftId:rd.draft.id})).current).toBe(false);
 await expect(f.store.transaction(t=>resolvePublicationSystematicDraft(f.ctx,t,rd.draft.id,rd.draftDigest))).rejects.toThrow(/revoked/);
 expect((await inspectGovernedClaim(f.ctx,{proposalId:claim.proposal.proposalId})).currentStatus).toMatch(/Hold/);
 await expect(proposeGovernedClaim(f.ctx,claimInput)).rejects.toThrow(/revoked/);
 await revokePersistedLiteraturePlan(f.ctx,{proposalOperationId:f.op,reason:"Withdraw search"});await expect(inspectSystematicReview(f.reviewer,{id:r.id})).rejects.toThrow(/revoked/);
});
