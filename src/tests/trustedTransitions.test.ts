import { describe, expect, it } from "vitest";
import { createEmptyProject } from "../data/demoProject";
import { applyTrustedTransition, assessTrustedIntegrity, hashPrivilegedState, validateTrustedTransitionIntegrity, validateTrustedTransitionRequest } from "../server/trustedTransitions";
import type { ClaimItem, EvidenceRecord, ProjectState, TrustedTransitionIntegrity } from "../types";

const actor = { uid: "owner-1", email: "owner@example.com", role: "Owner" as const };
const request = (transitionType: Parameters<typeof applyTrustedTransition>[1]["transitionType"], entityId: string, expectedRevision = 0) => ({ transitionType, entityId, rationale: "Researcher reviewed and approved this transition.", evidenceIds: ["evidence-1"], expectedRevision });

function baseProject(): ProjectState {
  const project = createEmptyProject();
  project.id = "project-1";
  project.ownerUid = actor.uid;
  project.members = { [actor.uid]: "Owner" };
  return project;
}

function seal(project: ProjectState, revision = 1): ProjectState {
  const integrity: TrustedTransitionIntegrity = { revision, digest: hashPrivilegedState(project), lastTransitionId: "prior", updatedAt: "2026-01-01", trustedServerCreated: true };
  return { ...project, trustedTransitionIntegrity: integrity };
}

describe("trusted sensitive transitions", () => {
  it("strictly validates requests and rejects client-supplied privileged fields", () => {
    expect(validateTrustedTransitionRequest({ ...request("SOURCE_VERIFIED", "source-1"), actorUid: "forged" }, "Owner")).toMatchObject({ valid: false });
    expect(validateTrustedTransitionRequest(request("SOURCE_VERIFIED", "source-1"), "Viewer")).toMatchObject({ valid: false });
  });

  it("verifies sources only with recorded provider provenance", () => {
    let project = baseProject();
    project.sources = [{ id: "source-1", title: "Source", authors: [], year: 2025, journalOrVenue: "Journal", documentType: "Article", peerReviewStatus: "Unknown", verificationState: "Unverified", provenance: { provider: "Crossref", retrievedAt: "2026-01-01", trustedServerRetrieved: true }, relevanceScore: 8, tags: [] }];
    expect(()=>applyTrustedTransition(project, request("SOURCE_VERIFIED", "source-1"), actor, "2026-01-02", "transition-source")).toThrow(/governed registry approval/);
  });

  it("requires approved verified graph evidence before claim verification", () => {
    const project = baseProject();
    const claim: ClaimItem = { id: "claim-1", claimText: "Claim", claimType: "Background fact", manuscriptSection: "Introduction", importance: "High", linkedSourceIds: [], evidenceRelationship: "Direct support", verificationStatus: "Unverified", state: "Researcher Reviewed", isResearcherApproved: false };
    const evidence: EvidenceRecord = { evidenceId: "evidence-1", sourceId: "source-1", documentVersion: "v1", documentHash: "hash", exactPassage: "Passage", page: "1", extractionMethod: "Researcher Selected", extractedBy: actor.uid, confidence: 1, verification: "Researcher Verified", researcherReview: { status: "Verified", reviewedBy: actor.uid, reviewedAt: "2026-01-01", notes: "Checked" }, linkedClaimIds: [claim.id], createdAt: "2026-01-01", updatedAt: "2026-01-01" };
    project.claims = [claim]; project.evidenceRecords = [evidence]; project.claimEvidenceLinks = [{ id: "edge-1", claimId: claim.id, evidenceId: evidence.evidenceId, relationship: "Supports", confidence: 1, verificationState: "Verified", approvalState: "Approved", manuscriptSentenceIds: [], createdBy: actor.uid, createdAt: "2026-01-01", updatedAt: "2026-01-01" }];
    expect(()=>applyTrustedTransition(project, request("CLAIM_VERIFIED", claim.id), actor)).toThrow(/trusted transition history|trusted server-audited/);
  });

  it("approves then irreversibly locks an anonymized reviewed dataset", () => {
    const project = baseProject();
    project.datasets = [{ id: "dataset-1", filename: "data.csv", fileHash: "hash", uploadDate: "2026-01-01", recordCount: 0, variableCount: 0, variables: [], missingnessPercent: 0, isAnonymizedConfirmed: true, state: "Requires Review" }];
    expect(()=>applyTrustedTransition(project,request("DATASET_APPROVED","dataset-1"),actor)).toThrow(/immutable governed dataset receipt/);
  });

  it("creates attributable analysis approval and locks only approved manuscript sections", () => {
    let project = baseProject();
    project.datasets = [{ id: "dataset-1", filename: "data.csv", fileHash: "dataset-hash", uploadDate: "2026-01-01", recordCount: 1, variableCount: 1, variables: [], missingnessPercent: 0, isAnonymizedConfirmed: true, state: "Approved for Analysis" }];
    project.analysisPlans = [{ id: "plan-1", title: "Approved plan", researchQuestionId: "question-1", outcomeVariable: "score", predictorVariables: ["group"], statisticalMethod: "independent-t", assumptions: [], effectSizeMeasure: "Cohen's d", significanceThreshold: 0.05, missingDataStrategy: "Complete cases", status: "Approved", state: "Approved", isPreregistered: false }];
    project.analysisOutputs = [{ id: "output-1", analysisPlanId: "plan-1", planId: "plan-1", datasetHash: "dataset-hash", executionTimestamp: "2026-01-01", softwareEnvironment: "TehqIQ Execution Engine", summaryText: "", numericResults: {}, pValues: [], effectSizes: [], assumptionChecks: [], isReproduced: true, reproducibilityHash: "hash", executionStatus: "Completed", trustedServerCreated: true, state: "Researcher Reviewed" }];
    project = seal(project, 0);
    expect(()=>applyTrustedTransition(project,request("ANALYSIS_APPROVED_FOR_MANUSCRIPT","output-1"),actor)).toThrow(/governed result/);
    const sectionProject = baseProject(); sectionProject.sections = [{ ...sectionProject.sections[0], state: "Approved", status: "Approved" }];
    expect(()=>applyTrustedTransition(sectionProject,request("MANUSCRIPT_LOCKED",sectionProject.sections[0].id),actor)).toThrow(/trusted transition history/);
    expect(()=>applyTrustedTransition(seal(sectionProject),request("MANUSCRIPT_LOCKED",sectionProject.sections[0].id,1),actor)).toThrow(/governed sentence provenance/);
  });

  it("covers ethics approval, author sign-off, and Submission Ready prerequisites", () => {
    let project = baseProject();
    project.ethicsInfo = { approvalRequired: true, committeeName: "Researcher supplied committee", approvalNumber: "Researcher supplied ID", consentObtained: true, approvalState: "Pending" };
    project.authors = [{ id: "author-1", fullName: "Researcher", publicationName: "Researcher", email: actor.email, department: "", institution: "", city: "", country: "", isCorresponding: true, order: 1, creditRoles: [], conflictDeclaration: "", finalApproval: false }];
    expect(()=>applyTrustedTransition(project, request("ETHICS_APPROVED", "ethics"), actor)).toThrow(/governed declarations/);
    expect(()=>applyTrustedTransition(project, request("AUTHOR_SIGNED_OFF", "author-1"), actor)).toThrow(/own authenticated/);
    project.sections = project.sections.map((section) => ({ ...section, state: "Locked", status: "Approved" }));
    project = seal(project, 2);
    expect(()=>applyTrustedTransition(project, request("SUBMISSION_READY", project.id, 2), actor)).toThrow(/trusted claim linkage/);
  });

  it("detects direct privileged mutation and rejects stale revisions", () => {
    const project = baseProject();
    project.sources = [{ id: "source-1", title: "Source", authors: [], year: 2025, journalOrVenue: "Journal", documentType: "Article", peerReviewStatus: "Unknown", verificationState: "Unverified", provenance: { provider: "Crossref", retrievedAt: "2026-01-01", trustedServerRetrieved: true }, relevanceScore: 8, tags: [] }];
    const trusted = seal(project,1);
    const forged = { ...trusted, sources: trusted.sources.map((source) => ({ ...source, state: "Metadata Verified" as const, verificationState: "Verified" as const })) };
    expect(validateTrustedTransitionIntegrity(forged)).toMatchObject({ valid: false, reason: expect.stringMatching(/digest mismatch/i) });
    expect(() => applyTrustedTransition(trusted, request("SOURCE_VERIFIED", "source-1", 0), actor)).toThrow(/revision conflict/i);
  });

  it("detects direct edits to locked manuscript content", () => {
    const project = baseProject();
    project.sections = [{ ...project.sections[0], state: "Approved", status: "Approved", content: "Approved content" }];
    const locked = seal({...project,sections:project.sections.map(s=>({...s,state:"Locked" as const}))},1);
    const forged = { ...locked, sections: locked.sections.map((section) => ({ ...section, content: "Client rewrite after lock" })) };
    expect(validateTrustedTransitionIntegrity(forged).valid).toBe(false);
  });

  it("binds trusted digests to approval attribution and ethics identifiers", () => {
    let authorProject = baseProject();
    authorProject.authors = [{ id: "author-1", fullName: "Researcher", publicationName: "Researcher", email: actor.email, department: "", institution: "", city: "", country: "", isCorresponding: true, order: 1, creditRoles: [], conflictDeclaration: "", finalApproval: false }];
    const signed = seal({...authorProject,authors:authorProject.authors.map(a=>({...a,finalApproval:true,approvalActorUid:actor.uid,approvalRationale:"Historical review record",approvalTimestamp:"2026-01-01"}))});
    const forgedAuthor = { ...signed, authors: signed.authors.map((item) => ({ ...item, approvalRationale: "Client-forged rationale" })) };
    expect(validateTrustedTransitionIntegrity(forgedAuthor).valid).toBe(false);

    let ethicsProject = baseProject();
    ethicsProject.ethicsInfo = { approvalRequired: true, committeeName: "Researcher supplied committee", approvalNumber: "IRB-1", consentObtained: true, approvalState: "Pending" };
    const approved = seal({...ethicsProject,ethicsInfo:{...ethicsProject.ethicsInfo,approvalState:"Approved"}});
    const forgedEthics = { ...approved, ethicsInfo: { ...approved.ethicsInfo, approvalNumber: "IRB-client-forged" } };
    expect(validateTrustedTransitionIntegrity(forgedEthics).valid).toBe(false);
  });
});

describe("all eight sensitive privileged categories on unsealed and sealed projects",()=>{
 const cases=[
  ["SOURCE_VERIFIED",(p:ProjectState)=>({...p,sources:[{id:"probe",title:"Synthetic",authors:[],year:2025,journalOrVenue:"Fixture",documentType:"Article",peerReviewStatus:"Unknown",verificationState:"Verified",state:"Metadata Verified",tags:[]} ]})],
  ["CLAIM_VERIFIED",(p:ProjectState)=>({...p,claims:[{id:"probe",state:"Verified",verificationStatus:"Verified",isResearcherApproved:true} ]})],
  ["DATASET_APPROVED",(p:ProjectState)=>({...p,datasets:[{id:"probe",state:"Approved for Analysis",fileHash:"a".repeat(64)}]})],
  ["ANALYSIS_APPROVED_FOR_MANUSCRIPT",(p:ProjectState)=>({...p,analysisOutputs:[{id:"probe",state:"Approved for Manuscript",isApproved:true}]})],
  ["MANUSCRIPT_LOCKED",(p:ProjectState)=>({...p,sections:p.sections.map((s,i)=>i===0?{...s,state:"Locked",status:"Approved"}:s)})],
  ["ETHICS_APPROVED",(p:ProjectState)=>({...p,ethicsInfo:{...p.ethicsInfo,approvalState:"Approved"}})],
  ["AUTHOR_SIGNED_OFF",(p:ProjectState)=>({...p,authors:[{id:"probe",finalApproval:true}]})],
  ["SUBMISSION_READY",(p:ProjectState)=>({...p,submissionState:"Submission Ready"})],
 ] as const;
 it.each(cases)("detects direct unsealed %s and rejects exact legacy transition; sealed mutation changes digest",(category,mutate)=>{const p=baseProject(),forged=mutate(p) as ProjectState;expect(assessTrustedIntegrity(forged)).toMatchObject({valid:false,state:"Privileged history untrusted",categories:[category]});expect(()=>applyTrustedTransition(forged,request(category,"probe"),actor)).toThrow(/trusted transition history/);const old=seal(p);expect(assessTrustedIntegrity(mutate(old) as ProjectState)).toMatchObject({valid:false,state:"Seal mismatch"});});
 it("preserves clean historical unsealed and exact v1 digest while refusing malformed seal",()=>{const p=baseProject();expect(assessTrustedIntegrity(p)).toMatchObject({valid:true,state:"Clean unsealed draft"});const old=seal(p,0);expect(assessTrustedIntegrity(old)).toMatchObject({valid:true,sealVersion:1});expect(assessTrustedIntegrity({...old,trustedTransitionIntegrity:{...old.trustedTransitionIntegrity!,trustedServerCreated:false as any}})).toMatchObject({valid:false,state:"Malformed privileged state"});});
 it("detects approval flags hidden outside legacy state names",()=>{const p=baseProject();const forged={...p,analysisOutputs:[{id:"probe",isApproved:true}],sections:[{...p.sections[0],status:"Approved"}]} as ProjectState;expect(assessTrustedIntegrity(forged).categories).toEqual(["ANALYSIS_APPROVED_FOR_MANUSCRIPT","MANUSCRIPT_LOCKED"]);});
});
