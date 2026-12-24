import { createHash, randomUUID } from "node:crypto";
import type {
  ProjectRole,
  ProjectState,
  SensitiveTransitionType,
  TrustedStateTransitionRecord,
  TrustedTransitionIntegrity,
} from "../types";
import { isResearcherApprovedAnalysisPlan } from "../lib/analysisLifecycle";

export interface TrustedTransitionRequest {
  transitionType: SensitiveTransitionType;
  entityId: string;
  rationale: string;
  evidenceIds: string[];
  expectedRevision: number;
}

const TRANSITIONS: SensitiveTransitionType[] = ["SOURCE_VERIFIED", "CLAIM_VERIFIED", "DATASET_APPROVED", "ANALYSIS_APPROVED_FOR_MANUSCRIPT", "MANUSCRIPT_LOCKED", "ETHICS_APPROVED", "AUTHOR_SIGNED_OFF", "SUBMISSION_READY"];
const ALLOWED_KEYS = ["transitionType", "entityId", "rationale", "evidenceIds", "expectedRevision"];
const WRITER_ROLES: ProjectRole[] = ["Owner", "Corresponding Author", "Co-author", "Supervisor", "Statistician"];

export function validateTrustedTransitionRequest(value: unknown, role: ProjectRole): { valid: boolean; errors: string[]; request?: TrustedTransitionRequest } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { valid: false, errors: ["Transition request must be an object."] };
  const body = value as Record<string, unknown>;
  const errors: string[] = [];
  const unknown = Object.keys(body).filter((key) => !ALLOWED_KEYS.includes(key));
  if (unknown.length) errors.push(`Unsupported transition fields: ${unknown.join(", ")}.`);
  if (!TRANSITIONS.includes(body.transitionType as SensitiveTransitionType)) errors.push("Unsupported sensitive transition.");
  if (typeof body.entityId !== "string" || !body.entityId.trim() || body.entityId.length > 200) errors.push("A bounded entityId is required.");
  if (typeof body.rationale !== "string" || body.rationale.trim().length < 8 || body.rationale.length > 2000) errors.push("A rationale of 8–2000 characters is required.");
  if (!Array.isArray(body.evidenceIds) || body.evidenceIds.length > 100 || body.evidenceIds.some((id) => typeof id !== "string" || !id.trim() || id.length > 200)) errors.push("evidenceIds must contain up to 100 bounded IDs.");
  if (!Number.isSafeInteger(body.expectedRevision) || (body.expectedRevision as number) < 0) errors.push("expectedRevision must be a non-negative integer.");
  if (!WRITER_ROLES.includes(role)) errors.push("Project role cannot request sensitive transitions.");
  if (errors.length) return { valid: false, errors };
  return { valid: true, errors: [], request: { transitionType: body.transitionType as SensitiveTransitionType, entityId: (body.entityId as string).trim(), rationale: (body.rationale as string).trim(), evidenceIds: [...new Set((body.evidenceIds as string[]).map((id) => id.trim()))], expectedRevision: body.expectedRevision as number } };
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => `${JSON.stringify(key)}:${canonical(child)}`).join(",")}}`;
  return JSON.stringify(value);
}

export function privilegedStateSnapshot(project: ProjectState): Record<string, unknown> {
  return {
    sources: (project.sources || []).map(({ id, state, verificationState, verificationDate }) => ({ id, verified: state === "Metadata Verified" || verificationState === "Verified", verificationDate: verificationState === "Verified" ? verificationDate : undefined })),
    claims: (project.claims || []).map(({ id, state, verificationStatus, isResearcherApproved }) => ({ id, verified: state === "Verified" || verificationStatus === "Verified", isResearcherApproved: state === "Verified" ? isResearcherApproved : undefined })),
    datasets: (project.datasets || []).map(({ id, state, fileHash, version, filename }) => ({ id, privilegedState: state === "Approved for Analysis" || state === "Locked" ? state : "Not Approved", lockedContent: state === "Locked" ? { fileHash, version, filename } : undefined })),
    analysisOutputs: (project.analysisOutputs || []).map((output) => ({
      id: output.id,
      privilegedState: output.state === "Approved for Manuscript" || output.state === "Locked" ? output.state : "Not Approved",
      execution: {
        analysisPlanId: output.analysisPlanId,
        executionTimestamp: output.executionTimestamp,
        softwareEnvironment: output.softwareEnvironment,
        randomSeed: output.randomSeed,
        summaryText: output.summaryText,
        numericResults: output.numericResults,
        figuresCreated: output.figuresCreated,
        tablesCreated: output.tablesCreated,
        pValues: output.pValues,
        effectSizes: output.effectSizes,
        assumptionChecks: output.assumptionChecks,
        isReproduced: output.isReproduced,
        reproducibilityHash: output.reproducibilityHash,
        isDemo: output.isDemo,
        isSynthetic: output.isSynthetic,
        datasetHash: output.datasetHash,
        planId: output.planId,
        code: output.code,
        packageVersions: output.packageVersions,
        parameters: output.parameters,
        logs: output.logs,
        warnings: output.warnings,
        executionStatus: output.executionStatus,
        isResearcherSupplied: output.isResearcherSupplied,
        reproductionStatus: output.reproductionStatus,
        pairingReport: output.pairingReport,
        trustedServerCreated: output.trustedServerCreated,
      },
      researcherApproval: output.state === "Approved for Manuscript" || output.state === "Locked" ? output.researcherApproval : undefined,
    })),
    sections: (project.sections || []).map(({ id, state, title, content, version, citationIds }) => ({ id, locked: state === "Locked", lockedContent: state === "Locked" ? { title, content, version, citationIds } : undefined })),
    ethics: {
      approvalRequired: project.ethicsInfo.approvalRequired,
      approvalState: project.ethicsInfo.approvalState || "Pending",
      committeeName: project.ethicsInfo.committeeName,
      approvalNumber: project.ethicsInfo.approvalNumber,
      approvalDate: project.ethicsInfo.approvalDate,
      consentObtained: project.ethicsInfo.consentObtained,
      consentWaiver: project.ethicsInfo.consentWaiver,
      trialRegistrationNumber: project.ethicsInfo.trialRegistrationNumber,
    },
    authors: (project.authors || []).map(({ id, email, finalApproval, approvalTimestamp, approvalActorUid, approvalRationale }) => ({ id, email, finalApproval, approvalTimestamp: finalApproval ? approvalTimestamp : undefined, approvalActorUid: finalApproval ? approvalActorUid : undefined, approvalRationale: finalApproval ? approvalRationale : undefined })),
    submissionState: project.submissionState || "Draft",
    ...(project.trustedTransitionIntegrity?.schemaVersion === 2 ? {
      verifiedSources: (project.sources || []).filter(source=>source.state === "Metadata Verified" || source.verificationState === "Verified").map(({id,title,authors,year,journalOrVenue,doi,pmid,pmcid,arxivId,verificationDate,provenance,integrityVerification,governedVerification,retractionWarning,correctionNotice})=>({id,title,authors,year,journalOrVenue,doi,pmid,pmcid,arxivId,verificationDate,provenance,integrityVerification,governedVerification,retractionWarning,correctionNotice})),
      verifiedEvidence: (project.evidenceRecords || []).filter(record=>record.verification === "Researcher Verified" || record.researcherReview?.status === "Verified"),
      ...((project.claims || []).some(claim=>claim.governedApproval) || (project.claimEvidenceLinks || []).some(link=>link.governedApproval) ? {
        governedClaims:(project.claims||[]).filter(claim=>claim.governedApproval),
        governedClaimEvidenceLinks:(project.claimEvidenceLinks||[]).filter(link=>link.governedApproval),
      } : {}),
    } : {}),
  };
}

export function hashPrivilegedState(project: ProjectState): string {
  return createHash("sha256").update(canonical(privilegedStateSnapshot(project))).digest("hex");
}

/** Classify legacy privileged claims independently of client supplied digests.
 * These are detection categories, not proof of a scientific/official approval. */
export function unsealedPrivilegedCategories(project:ProjectState):SensitiveTransitionType[]{
 const found:SensitiveTransitionType[]=[];
 if((project.sources||[]).some(s=>s.state==="Metadata Verified"||s.verificationState==="Verified"||!!s.governedVerification)||
    (project.evidenceRecords||[]).some(e=>e.verification==="Researcher Verified"||e.researcherReview?.status==="Verified"))found.push("SOURCE_VERIFIED");
 if((project.claims||[]).some(c=>c.state==="Verified"||c.verificationStatus==="Verified"||c.isResearcherApproved===true||!!c.governedApproval)||(project.claimEvidenceLinks||[]).some(l=>!!l.governedApproval))found.push("CLAIM_VERIFIED");
 if((project.datasets||[]).some(d=>d.state==="Approved for Analysis"||d.state==="Locked"))found.push("DATASET_APPROVED");
 if((project.analysisOutputs||[]).some(o=>!!(o.state&&o.state!=="Draft Plan")||o.isApproved===true||!!o.researcherApproval||o.trustedServerCreated===true))found.push("ANALYSIS_APPROVED_FOR_MANUSCRIPT");
 if((project.sections||[]).some(s=>s.state==="Locked"||s.state==="Approved"||s.status==="Approved"))found.push("MANUSCRIPT_LOCKED");
 if(project.ethicsInfo?.approvalState==="Approved")found.push("ETHICS_APPROVED");
 if((project.authors||[]).some(a=>a.finalApproval===true))found.push("AUTHOR_SIGNED_OFF");
 if(project.submissionState==="Submission Ready")found.push("SUBMISSION_READY");
 return found;
}
export type TrustedIntegrityAssessment={state:"Clean unsealed draft"|"Sealed digest consistent"|"Privileged history untrusted"|"Seal mismatch"|"Malformed privileged state";valid:boolean;categories:SensitiveTransitionType[];sealVersion:1|2|null;reason:string};
export function assessTrustedIntegrity(project:ProjectState):TrustedIntegrityAssessment{
 try{
  const integrity=project.trustedTransitionIntegrity;
  if(integrity===undefined||integrity===null){const categories=unsealedPrivilegedCategories(project);return categories.length?{state:"Privileged history untrusted",valid:false,categories,sealVersion:null,reason:"Privileged project approvals require trusted transition history before further changes."}:{state:"Clean unsealed draft",valid:true,categories:[],sealVersion:null,reason:"No detected privileged approval flags. This is not an approval or verified research."};}
  const sealVersion=integrity.schemaVersion===2?2:1;
  if(integrity.trustedServerCreated!==true||!Number.isSafeInteger(integrity.revision)||integrity.revision<0||! /^[a-f0-9]{64}$/.test(integrity.digest||"")||typeof integrity.lastTransitionId!=="string"||!integrity.lastTransitionId||![undefined,1,2].includes(integrity.schemaVersion))return {state:"Malformed privileged state",valid:false,categories:[],sealVersion,reason:"Trusted transition seal metadata invalid."};
  const actual=hashPrivilegedState(project);
  return actual===integrity.digest?{state:"Sealed digest consistent",valid:true,categories:[],sealVersion,reason:"Stored digest is consistent. Actual governed receipts and current human approvals are independently required; not official verification."}:{state:"Seal mismatch",valid:false,categories:[],sealVersion,reason:"Privileged project state digest mismatch: direct mutation or stale trusted state detected."};
 }catch{return {state:"Malformed privileged state",valid:false,categories:[],sealVersion:null,reason:"Malformed privileged project state; trusted operation blocked."};}
}
export function validateTrustedTransitionIntegrity(project:ProjectState):{valid:boolean;reason?:string}{
 const a=assessTrustedIntegrity(project);return a.valid?{valid:true}:{valid:false,reason:a.reason};
}
export function assertTrustedBootstrap(project:ProjectState):void{
 if(!project.trustedTransitionIntegrity){const a=assessTrustedIntegrity(project);if(!a.valid)throw Error(a.reason);}
}

export function applyTrustedTransition(
  project: ProjectState,
  request: TrustedTransitionRequest,
  actor: { uid: string; email: string; role: ProjectRole },
  timestamp = new Date().toISOString(),
  transitionId = `transition-${randomUUID()}`
): { project: ProjectState; record: TrustedStateTransitionRecord } {
  assertTrustedBootstrap(project);
  const integrityCheck = validateTrustedTransitionIntegrity(project);
  if (!integrityCheck.valid) throw new Error(integrityCheck.reason);
  const revision = project.trustedTransitionIntegrity?.revision || 0;
  if (request.expectedRevision !== revision) throw new Error("Transition revision conflict. Reload the project and retry.");
  const beforeHash = hashPrivilegedState(project);
  let entityType: TrustedStateTransitionRecord["entityType"];
  let fromState = "Missing";
  let toState = "Missing";
  let updated: ProjectState = { ...project };

  if (request.transitionType === "SOURCE_VERIFIED") {
    throw new Error("Source verification requires trusted server/provider retrieval provenance and explicit governed registry approval; client flags are not accepted.");
  } else if (request.transitionType === "CLAIM_VERIFIED") {
    throw new Error("Claim verification requires trusted server-audited claim linkage; client evidence flags cannot authorize it.");
  } else if (request.transitionType === "DATASET_APPROVED") {
    throw new Error("Dataset approval requires immutable governed dataset receipt; legacy flags cannot authorize it.");
  } else if (request.transitionType === "ANALYSIS_APPROVED_FOR_MANUSCRIPT") {
    throw new Error("Manuscript analysis approval requires a governed result and separate future manuscript linkage; legacy flags cannot authorize it.");
  } else if (request.transitionType === "MANUSCRIPT_LOCKED") {
    throw new Error("Manuscript lock requires governed sentence provenance and future final manuscript approval; legacy flags cannot authorize it.");
  } else if (request.transitionType === "ETHICS_APPROVED") {
    throw new Error("Official ethics cannot be approved by researcher supplied identifiers; use governed declarations.");
  } else if (request.transitionType === "AUTHOR_SIGNED_OFF") {
    throw new Error("Author sign-off requires exact governed declaration and own authenticated attestation, not legacy flags.");
  } else {
    throw new Error("Submission Ready requires trusted claim linkage and publication approval; not yet configured.");

  }

  const afterHash = hashPrivilegedState(updated);
  const record: TrustedStateTransitionRecord = { id: transitionId, projectId: project.id, transitionType: request.transitionType, entityType, entityId: request.entityId, fromState, toState, actorUid: actor.uid, actorEmail: actor.email, timestamp, reason: request.rationale, evidenceRecordIds: request.evidenceIds, trustedServerCreated: true, immutable: true, beforeHash, afterHash };
  const trustedTransitionIntegrity: TrustedTransitionIntegrity = { ...(project.trustedTransitionIntegrity?.schemaVersion===2?{schemaVersion:2 as const}:{}), revision: revision + 1, digest: afterHash, lastTransitionId: transitionId, updatedAt: timestamp, trustedServerCreated: true };
  updated = { ...updated, trustedTransitionIntegrity, updatedAt: timestamp };
  return { project: updated, record };
}
