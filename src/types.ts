export type UserRole =
  | "Individual Researcher"
  | "Project Owner"
  | "Corresponding Author"
  | "Co-author"
  | "Research Supervisor"
  | "Statistician"
  | "Literature Reviewer"
  | "Institutional Administrator"
  | "Platform Administrator";

export type ProjectRole =
  | "Owner"
  | "Corresponding Author"
  | "Co-author"
  | "Supervisor"
  | "Statistician"
  | "Reviewer"
  | "Viewer";

export interface ProjectMember {
  uid: string;
  email: string;
  displayName?: string;
  role: ProjectRole;
  joinedAt: string;
}

export interface ProjectVersionSnapshot {
  id: string;
  version: number;
  timestamp: string;
  createdByUid: string;
  createdByEmail: string;
  summary: string;
  titleSnapshot: string;
  sectionCountSnapshot: number;
}

export interface ProjectAuditEvent {
  id: string;
  projectId: string;
  timestamp: string;
  actor: { uid: string; email: string };
  action: TrustedAuditAction;
  entityType: TrustedAuditEntityType;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  rationale: string;
  evidenceIds: string[];
  trustedServerCreated: true;

  /** Legacy read aliases. New trusted events never use these fields. */
  uid?: string;
  userEmail?: string;
  details?: string;
}

export type TrustedAuditAction =
  | "ROLE_CHANGED"
  | "ARTIFACT_APPROVED"
  | "DATASET_APPROVED"
  | "ANALYSIS_APPROVED"
  | "AI_ARTIFACT_DISPOSITIONED"
  | "SOURCE_VERIFICATION_CHANGED"
  | "CLAIM_VERIFICATION_CHANGED"
  | "ETHICS_STATUS_CHANGED"
  | "AUTHOR_SIGNED_OFF"
  | "EXPORT_RECORDED";

export type TrustedAuditEntityType =
  | "ProjectMember"
  | "ManuscriptSection"
  | "Dataset"
  | "AnalysisOutput"
  | "AiArtifact"
  | "Source"
  | "Claim"
  | "Ethics"
  | "Author"
  | "ExportJob";

export type ResearchProjectType =
  | "Original quantitative research"
  | "Original qualitative research"
  | "Mixed-methods research"
  | "Randomized controlled trial"
  | "Quasi-experimental study"
  | "Cross-sectional study"
  | "Cohort study"
  | "Case-control study"
  | "Crossover study"
  | "Diagnostic-accuracy study"
  | "Survey study"
  | "Laboratory experiment"
  | "Engineering experiment"
  | "Simulation study"
  | "Machine-learning study"
  | "Software or tool paper"
  | "Systematic review"
  | "Scoping review"
  | "Meta-analysis"
  | "Narrative review"
  | "Bibliometric review"
  | "Theoretical paper"
  | "Case report"
  | "Study protocol"
  | "Registered report"
  | "Thesis chapter conversion"
  | "Full conference paper"
  | "Short conference paper"
  | "Conference poster"
  | "Existing manuscript revision"
  | "Response to reviewers"
  | "Custom scholarly project";

export type ResearchIntakeStage =
  | "Idea formulation"
  | "Evidence review"
  | "Protocol development"
  | "Data available"
  | "Analysis in progress"
  | "Manuscript preparation"
  | "Researcher input required";

export interface ResearchIntakeAvailability {
  evidence: string | "Not available";
  method: string | "Not available";
  data: string | "Not available";
}

export interface ResearchIntakeClassification {
  id: string;
  projectId: string;
  discipline: string;
  subdiscipline: string;
  candidateStudyType: ResearchProjectType | "Researcher input required";
  researchStage: ResearchIntakeStage;
  manuscriptType: string;
  available: ResearchIntakeAvailability;
  missingCriticalInformation: string[];
  nextStage: string;
  confidence: "High" | "Medium" | "Low";
  confidenceRationale: string;
}

export interface ResearchIntakeProposal extends ResearchIntakeClassification {
  status: "AI Suggested";
  generatedAt: string;
  researcherCorrection: {
    allowed: true;
    correctedFields: Array<keyof ResearchIntakeClassification>;
    instruction: string;
  };
}

export interface ConfirmedResearchIntakeClassification extends ResearchIntakeClassification {
  status: "Researcher Confirmed";
  sourceProposalId: string;
  confirmedAt: string;
  confirmedByUid: string;
  confirmedByEmail: string;
  correctedFields: string[];
}

export type StageStatus =
  | "Not started"
  | "In progress"
  | "Waiting for researcher"
  | "Waiting for collaborator"
  | "Blocked"
  | "Under review"
  | "Approved"
  | "Completed";

export interface PipelineStage {
  id: string;
  number: number;
  name: string;
  description: string;
  status: StageStatus;
  progressPercent: number;
  blockers?: string[];
}

export interface Author {
  id: string;
  fullName: string;
  publicationName: string;
  email: string;
  orcid?: string;
  department: string;
  institution: string;
  city: string;
  country: string;
  isCorresponding: boolean;
  order: number;
  creditRoles: string[]; // CRediT roles
  conflictDeclaration: string;
  finalApproval: boolean;
  approvalTimestamp?: string;
  approvalActorUid?: string;
  approvalRationale?: string;
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface ResearchCanvas {
  broadTopic: string;
  practicalProblem: string;
  scientificProblem: string;
  theoreticalProblem: string;
  population: string;
  context: string;
  intervention: string;
  exposure: string;
  comparator: string;
  outcome: string;
  existingKnowledge: string;
  suspectedGap: string;
  proposedContribution: string;
  framework: "PICO" | "PICOS" | "PECO" | "PCC" | "SPIDER" | "FINER" | "CIMO" | "Engineering" | "Researcher input required";
  aiSuggestions?: {
    refinedTopic?: string;
    candidateQuestions?: string[];
    objectives?: string[];
    hypotheses?: string[];
    constructs?: string[];
    feasibilityRisks?: string[];
    ethicalRisks?: string[];
  };
}

export type MethodologySourceMode = "Researcher Entered" | "Protocol Upload" | "AI Proposal";
export type MethodologyReviewState = "Draft" | "Needs Review" | "AI Suggested" | "Researcher Approved";

export interface MethodologyFields {
  design: string;
  populationOrDataSource: string;
  sampling: string;
  eligibility: string;
  interventionExposureComparator: string;
  variablesOrOutcomes: string;
  instruments: string;
  dataCollection: string;
  analysisPlan: string;
  ethics: string;
  limitations: string;
}

export interface MethodologyWorkspace {
  sourceMode: MethodologySourceMode;
  reviewState: MethodologyReviewState;
  fields: MethodologyFields;
  uploadedProtocol?: {
    fileName: string;
    mimeType: string;
    uploadedAt: string;
    extractedAt: string;
  };
  aiProposal?: {
    generatedAt: string;
    model: string;
    promptVersion: string;
    receiptId?:string;
    proposalDigest?:string;
  };
  researcherApproval?: {
    approvedAt: string;
    approvedByUid: string;
  };
  updatedAt: string;
}

export interface Hypothesis {
  id: string;
  type: "Null" | "Alternative" | "Primary" | "Secondary" | "Directional" | "Non-directional";
  statement: string;
  testedInAnalysisId?: string;
  status: "Proposed" | "Approved" | "Supported" | "Rejected" | "Inconclusive";
}

export interface ResearchQuestionItem {
  id: string;
  question: string;
  type: "Primary" | "Secondary" | "Sub-question";
  finerScore: {
    feasible: number | null;
    interesting: number | null;
    novel: number | null;
    ethical: number | null;
    relevant: number | null;
    totalScore: number | null;
  };
  hypotheses: Hypothesis[];
  isApproved: boolean;
  approvalDate?: string;
  approvedByUid?: string;
  dataSensitivity?: "Public" | "Internal" | "Confidential" | "Restricted";
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface SearchStrategy {
  id: string;
  database: "Crossref" | "OpenAlex" | "PubMed" | "Europe PMC" | "DOAJ" | "DataCite" | "arXiv" | "Google Scholar / Search";
  concepts: string[];
  booleanQuery: string;
  filters: {
    dateFrom?: string;
    dateTo?: string;
    publicationTypes?: string[];
    languages?: string[];
    peerReviewedOnly?: boolean;
  };
  resultCount: number;
  searchDate: string;
}

export type SearchProvider = "Crossref" | "OpenAlex" | "PubMed" | "Europe PMC" | "arXiv" | "DOAJ";
export type SearchExecutionStatus = "Design" | "Selected" | "Executing" | "Review" | "Imported" | "Failed";

export interface SearchConcept {
  concept: string;
  synonyms: string[];
}

export interface SearchExecutionSource {
  sourceId: string;
  provider: SearchProvider;
  providerId: string;
  providerRecordId?: string;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  arxivId?: string;
  title?: string;
  authors?: string[];
  year?: number;
  journalOrVenue?: string;
  publisher?: string;
  retrievedAt: string;
  rawUrl?: string;
  fieldProvenance?: Record<string, FieldProvenance>;
}

export interface SearchProviderExecution {
  provider: SearchProvider;
  syntax: string;
  startedAt: string;
  completedAt: string;
  status: "Completed" | "Not Found" | "Rate Limited" | "Not Configured" | "Error";
  returnedSourceIds: string[];
  importedSourceIds?: string[];
  count: number;
  warnings: string[];
  errors: string[];
}

export interface SearchExecution {
  /** A client-side reference to the immutable server review, never a trusted verification flag. */
  governedReview?: { proposalOperationId: string; retrievalOperationId: string; resultDigest: string; actorUid: string; reviewedAt: string };
  searchId: string;
  projectId: string;
  context: string;
  concepts: SearchConcept[];
  providerSyntax: Partial<Record<SearchProvider, string>>;
  providers: SearchProvider[];
  designedAt: string;
  executedAt?: string;
  reviewedAt?: string;
  importedAt?: string;
  filters: SearchStrategy["filters"] & { maxResultsPerProvider?: number };
  status: SearchExecutionStatus;
  returnedSourceIds: string[];
  counts: { total: number; byProvider: Partial<Record<SearchProvider, number>> };
  warnings: string[];
  errors: string[];
  providerExecutions: SearchProviderExecution[];
  results: SearchExecutionSource[];
}

export interface ApprovedSearchPlan {
  planId: string;
  projectId: string;
  context: string;
  concepts: SearchConcept[];
  providerSyntax: Partial<Record<SearchProvider, string>>;
  providers: SearchProvider[];
  filters: SearchExecution["filters"];
  approval: {
    researcherUid: string;
    researcherEmail: string;
    approvedAt: string;
    rationale: string;
  };
}

export interface LiteratureRetrievalProviderFailure {
  provider: SearchProvider;
  status: SearchProviderExecution["status"];
  errors: string[];
  warnings: string[];
}

export interface LiteratureRetrievalAgentResult {
  agentRunId: string;
  projectId: string;
  planId: string;
  status: "Completed" | "Partial" | "Failed";
  startedAt: string;
  completedAt: string;
  records: SearchExecutionSource[];
  providerFailures: LiteratureRetrievalProviderFailure[];
  normalizationWarnings: string[];
  searchExecution: SearchExecution;
  createdSourceIds: [];
}

export type ScreeningCriterionKind = "Include" | "Exclude";
export type ScreeningOutcome = "Suggested Include" | "Suggested Exclude" | "Uncertain";
export type ResearcherScreeningDecision = "Included" | "Excluded" | "Uncertain";

export interface ScreeningCriterion {
  criterionId: string;
  projectId: string;
  kind: ScreeningCriterionKind;
  description: string;
  keywords: string[];
  keywordMatch: "Any" | "All";
  approval: {
    status: "Approved";
    approvedByUid: string;
    approvedByEmail: string;
    approvedAt: string;
  };
}

export interface ScreeningCriterionAssessment {
  criterionId: string;
  kind: ScreeningCriterionKind;
  result: "Matched" | "Not Matched" | "Unable to Determine";
  reason: string;
}

export interface LiteratureScreeningSuggestion {
  suggestionId: string;
  projectId: string;
  sourceId: string;
  outcome: ScreeningOutcome;
  reasons: string[];
  criterionIds: string[];
  confidence: number;
  assessments: ScreeningCriterionAssessment[];
  createdAt: string;
  status: "AI Proposal — Researcher Review Required";
}

export interface ScreeningDecisionAuditEvent {
  eventId: string;
  sourceId: string;
  timestamp: string;
  actorUid: string;
  actorEmail: string;
  previousDecision: ResearcherScreeningDecision | null;
  decision: ResearcherScreeningDecision;
  suggestionOutcome: ScreeningOutcome;
  isOverride: boolean;
  rationale: string;
}

export interface LiteratureScreeningRecord {
  sourceId: string;
  suggestion: LiteratureScreeningSuggestion;
  researcherDecision?: {
    decision: ResearcherScreeningDecision;
    decidedByUid: string;
    decidedByEmail: string;
    decidedAt: string;
    rationale: string;
  };
  decisionAudit: ScreeningDecisionAuditEvent[];
}

export type VerificationState = "Unverified" | "Verified" | "Conflict" | "Retracted" | "Corrected";
export type SourceIntegrityVerificationStatus = "Clear" | "Retracted" | "Corrected" | "Expression of Concern" | "Updated" | "Unverified" | "Unavailable";
export interface SourceIntegrityVerification {
  status: SourceIntegrityVerificationStatus;
  provider: string;
  retrievedAt: string;
  relatedIds: string[];
  message?: string;
}

export type SourceState =
  | "Imported"
  | "Metadata Pending"
  | "Metadata Verified"
  | "Full Text Available"
  | "Full Text Reviewed"
  | "Corrected"
  | "Retracted"
  | "Unresolved";

export type ClaimState =
  | "Draft"
  | "Unlinked"
  | "Evidence Linked"
  | "Researcher Reviewed"
  | "Verified"
  | "Contradicted"
  | "Rejected";

export type DatasetState =
  | "Uploaded"
  | "Parsing"
  | "Profiled"
  | "Requires Review"
  | "Approved for Analysis"
  | "Locked";

export type AnalysisState =
  | "Draft Plan"
  | "Awaiting Approval"
  | "Approved"
  | "Queued"
  | "Running"
  | "Failed"
  | "Completed"
  | "QC Passed"
  | "Researcher Reviewed"
  | "Approved for Manuscript"
  | "Locked";

export type SectionState =
  | "Empty"
  | "Draft"
  | "AI Suggested"
  | "Researcher Edited"
  | "Under Review"
  | "Approved"
  | "Locked";

export interface StateTransitionRecord {
  id: string;
  entityType: "Source" | "Claim" | "Dataset" | "Analysis" | "ManuscriptSection" | "Ethics" | "Author" | "Submission";
  entityId: string;
  fromState: string;
  toState: string;
  actorUid: string;
  actorEmail: string;
  timestamp: string;
  reason: string;
  evidenceRecordIds?: string[];
  projectId?: string;
  trustedServerCreated?: true;
  immutable?: true;
  beforeHash?: string;
  afterHash?: string;
}

export type SensitiveTransitionType =
  | "SOURCE_VERIFIED"
  | "CLAIM_VERIFIED"
  | "DATASET_APPROVED"
  | "ANALYSIS_APPROVED_FOR_MANUSCRIPT"
  | "MANUSCRIPT_LOCKED"
  | "ETHICS_APPROVED"
  | "AUTHOR_SIGNED_OFF"
  | "SUBMISSION_READY";

export interface TrustedStateTransitionRecord extends StateTransitionRecord {
  projectId: string;
  transitionType: SensitiveTransitionType;
  trustedServerCreated: true;
  immutable: true;
  beforeHash: string;
  afterHash: string;
}

export interface TrustedTransitionIntegrity {
  schemaVersion?: 2;
  revision: number;
  digest: string;
  lastTransitionId: string;
  updatedAt: string;
  trustedServerCreated: true;
}

export interface FieldProvenance {
  providerId?: string;
  provider: string; // e.g., "Crossref", "OpenAlex", "DataCite", "Europe PMC", "BibTeX", "RIS", "CSL JSON", "Manual Input"
  timestamp: string;
  rawRecordUrl?: string;
}

export interface ProvenanceMetadata {
  providerId?: string;
  provider: string;
  retrievedAt: string;
  /** Set only by a trusted server/provider boundary; never client-authored. */
  trustedServerRetrieved?: true;
  fieldProvenance?: Record<string, FieldProvenance>;
  disclaimer?: string;
}

export interface SourceProviderAlias {
  sourceId: string;
  provider: string;
  providerId?: string;
  providerRecordId?: string;
  identifiers: Record<string, string>;
  retrievedAt?: string;
}

export interface SourceFieldConflictValue {
  sourceId: string;
  provider: string;
  value: unknown;
  provenance?: FieldProvenance;
}

export interface SourceFieldConflict {
  field: string;
  values: SourceFieldConflictValue[];
  preferredSourceId: string;
  resolution: "Unresolved" | "Researcher Resolved";
}

export type ResearchArtifactType =
  | "Uploaded Document"
  | "Source"
  | "Evidence"
  | "Protocol"
  | "Dataset"
  | "Analysis Plan"
  | "Analysis Output"
  | "Table"
  | "Figure"
  | "Manuscript Section"
  | "Review"
  | "Export";

export type ArtifactVerificationState =
  | "Unverified"
  | "Verified"
  | "Needs Review"
  | "Not Applicable"
  | "Rejected";

export type ArtifactApprovalState =
  | "Not Approved"
  | "Pending Review"
  | "Approved"
  | "Rejected"
  | "Not Applicable";

export interface ResearchArtifactProvenance {
  origin: "Researcher Upload" | "Researcher Entry" | "Imported Source" | "Analysis Engine" | "AI Proposal" | "Legacy Project Adapter";
  provider?: string;
  recordedAt: string;
  actorUid?: string;
  legacyCollection?: string;
  legacyRecordId?: string;
  notes?: string;
}

/** Canonical provenance envelope. Legacy domain records remain intact and are adapted into this shape. */
export interface ResearchArtifact {
  id: string;
  projectId: string;
  artifactType: ResearchArtifactType;
  title: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  sourceArtifactIds: string[];
  provenance: ResearchArtifactProvenance;
  verificationState: ArtifactVerificationState;
  approvalState: ArtifactApprovalState;
  version: number;
  contentHash?: string;
  isDemo: boolean;
  isSynthetic: boolean;
  locked: boolean;
}

export interface SourceRecord {
  id: string;
  canonicalSourceId?: string;
  title: string;
  authors: string[];
  year?: number;
  fullDate?: string;
  journalOrVenue: string;
  publisher?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  arxivId?: string;
  otherStableIds?: Array<{ scheme: string; value: string }>;
  url?: string;
  abstract?: string;
  fullTextContent?: string; // Actual uploaded or retrieved content ONLY
  documentVersion?: string;
  documentHash?: string;
  keywords?: string[];
  documentType: string;
  studyDesign?: string;
  peerReviewStatus: "Peer-reviewed" | "Preprint" | "Grey literature" | "Unknown";
  openAccessStatus?: string;
  verificationState: VerificationState;
  state?: SourceState;
  stateHistory?: StateTransitionRecord[];
  metadataProvider?: string;
  provenance?: ProvenanceMetadata; // Field-level provenance & metadata provider details
  providerAliases?: SourceProviderAlias[];
  providerRecordId?: string;
  fieldConflicts?: SourceFieldConflict[];
  preferredFieldSources?: Record<string, string>;
  verificationDate?: string;
  governedVerification?: { checkId:string; transitionId:string; receiptDigest:string; sourceDigest:string; registryResponseHash:string; actorUid:string; approvedAt:string };
  retractionWarning?: boolean;
  correctionNotice?: string;
  integrityVerification?: SourceIntegrityVerification;
  relevanceScore?: number; // researcher-assigned relevance only; missing remains unscored
  tags: string[];
  researcherNotes?: string;
  extractedPassages?: ExtractedPassage[];
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface ExtractedPassage {
  id: string;
  sourceId: string;
  pageNumber?: number;
  section?: string;
  text: string;
  category: "Purpose" | "Method" | "Sample" | "Finding" | "Limitation" | "Quote";
  confidence: number;
  isVerifiedByHuman: boolean;
}

export type EvidenceExtractionMethod = "Researcher Selected" | "AI Extracted" | "Imported" | "OCR";
export type EvidenceVerificationState = "Needs Review" | "Researcher Verified" | "Rejected";

export interface EvidenceResearcherReview {
  status: "Pending" | "Verified" | "Rejected";
  reviewedBy?: string;
  reviewedAt?: string;
  notes?: string;
}

/** Passage-level evidence, distinct from bibliographic SourceRecord metadata. */
export interface EvidenceRecord {
  evidenceId: string;
  sourceId: string;
  governedProvenance?: { documentId:string; chunkHash:string; sourceLocation:string; characterStart:number; characterEnd:number; sourceCheckId:string; receiptDigest:string; transitionId:string };
  documentVersion: string;
  documentHash: string;
  exactPassage: string;
  page?: string;
  section?: string;
  paragraphOrChunkRef?: string;
  extractionMethod: EvidenceExtractionMethod;
  extractedBy: string;
  confidence: number;
  verification: EvidenceVerificationState;
  researcherReview: EvidenceResearcherReview;
  linkedClaimIds: string[];
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export type ClaimEvidenceRelationship = "Supports" | "Partially Supports" | "Contextual" | "Contradicts";

export interface ClaimEvidenceLink {
  id: string;
  governedApproval?: { proposalId:string; transitionId:string; evidenceDigest:string; sourceCheckId:string; actorUid:string; approvedAt:string };
  claimId: string;
  evidenceId: string;
  relationship: ClaimEvidenceRelationship;
  confidence: number;
  verificationState: "Unverified" | "Verified" | "Rejected";
  approvalState: "Pending Review" | "Approved" | "Rejected";
  manuscriptSentenceIds: string[];
  createdBy: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewRationale?: string;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface ManuscriptSentenceClaimLink {
  sentenceId: string;
  sectionId: string;
  exactSentence: string;
  claimId: string;
  createdBy: string;
  createdAt: string;
}

export type ClaimType =
  | "Background fact"
  | "Theoretical claim"
  | "Prevalence claim"
  | "Methodological claim"
  | "Causal claim"
  | "Associational claim"
  | "Interpretation"
  | "Researcher result"
  | "Recommendation"
  | "Limitation";

export type EvidenceRelationship = "Direct support" | "Partial support" | "Contextual support" | "Contradictory evidence" | "No support identified";

export interface LinkedEvidenceItem {
  id: string;
  sourceId: string;
  sourceTitle?: string;
  passageQuote: string; // Exact page, section, paragraph, or quoted passage text
  pageNumber?: string;
  sectionName?: string;
  paragraphNumber?: string;
  notes?: string;
  createdAt: string;
  relationship?: EvidenceRelationship;
  /** Canonical passage-level record link. Legacy inline evidence remains readable. */
  evidenceRecordId?: string;
}

export interface ClaimItem {
  id: string;
  governedApproval?: { proposalId:string; proposalDigest:string; transitionId:string; actorUid:string; approvedAt:string };
  claimText: string;
  claimType: ClaimType;
  manuscriptSection: string;
  importance: "High" | "Medium" | "Low";
  linkedSourceIds: string[];
  linkedEvidence?: LinkedEvidenceItem[];
  evidenceRelationship: EvidenceRelationship;
  evidencePassage?: string;
  verificationStatus: "Unverified" | "Verified" | "Flagged";
  approvalStatus?: "Not Approved" | "Pending Review" | "Approved";
  state?: ClaimState;
  stateHistory?: StateTransitionRecord[];
  flagReason?: string;
  isResearcherApproved: boolean;
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface ResearchGap {
  id: string;
  gapStatement: string;
  type: "Population" | "Geographic" | "Methodological" | "Theoretical" | "Evidence inconsistency" | "Temporal" | "Data";
  supportingSourceIds: string[];
  confidence: number;
  isApproved: boolean;
}

export interface ReportingChecklistItem {
  id: string;
  sectionOrTopic: string;
  itemNumber: string;
  description: string;
  status: "Required" | "Addressed" | "Partially addressed" | "Missing" | "Not applicable";
  manuscriptLocation?: string;
  researcherComment?: string;
  evidenceArtifactIds?: string[];
  assessedByUid?: string;
  assessedAt?: string;
}

export interface ReportingGuideline {
  name: string;
  version: string;
  applicableStudyType: string;
  checklistItems: ReportingChecklistItem[];
  registryId?: string;
  officialUrl?: string;
  recommendationStatus?: "Suggested—Needs Researcher Review" | "Researcher Confirmed" | "Not configured";
  recommendationReason?: string;
}

export interface PiiWarning {
  variableName: string;
  warningType: "Direct Identifier" | "Quasi-Identifier" | "PII Content Pattern" | "High Cardinality Key";
  details: string;
}

export interface ParsingError {
  row?: number;
  col?: string | number;
  message: string;
  rawData?: string;
}

export interface DatasetVersion {
  version: number;
  fileHash: string;
  filename: string;
  uploadDate: string;
  recordCount: number;
  variableCount: number;
  missingnessPercent: number;
  changeNote?: string;
}

export interface DatasetVariable {
  name: string;
  type: "Numeric" | "Categorical" | "Datetime" | "ID" | "Text";
  label?: string;
  unit?: string;
  coding?: string;
  missingValueDefinitions?: string[];
  expectedMin?: number;
  expectedMax?: number;
  missingCount: number;
  uniqueValues: number;
  summaryStats?: {
    mean?: number;
    sd?: number;
    min?: number;
    max?: number;
    median?: number;
    iqr?: number;
    q1?: number;
    q3?: number;
    frequencies?: Record<string, number>;
    note?: string;
  };
  invalidDateCount?: number;
  rangeViolationCount?: number;
  possibleOutliers?: number;
  role?: "Primary outcome" | "Secondary outcome" | "Predictor" | "Covariate" | "ID" | "Period" | "Sequence";
}

export interface DatasetRecord {
  id: string;
  filename: string;
  fileHash: string;
  uploadDate: string;
  recordCount: number;
  variableCount: number;
  variables: DatasetVariable[];
  missingnessPercent: number;
  isAnonymizedConfirmed: boolean;
  duplicateRowCount?: number;
  schemaDriftDetected?: boolean;
  schemaDriftDetails?: string[];
  piiWarnings?: PiiWarning[];
  parsingErrors?: ParsingError[];
  version?: number;
  versionHistory?: DatasetVersion[];
  state?: DatasetState;
  stateHistory?: StateTransitionRecord[];
  rawPreview?: Record<string, any>[];
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export type DocumentIngestionStatus =
  | "Uploaded"
  | "Queued"
  | "Processing"
  | "Parsed"
  | "Requires Review"
  | "Failed"
  | "Unsupported";

export type DocumentFormatCategory =
  | "PDF"
  | "DOCX"
  | "PPTX"
  | "Spreadsheet"
  | "Delimited Data"
  | "JSON"
  | "Plain Text"
  | "Markdown"
  | "TeX"
  | "Image"
  | "Audio"
  | "Video"
  | "Unsupported";

export interface DocumentIngestionStatusEvent {
  status: DocumentIngestionStatus;
  timestamp: string;
  message: string;
}

export interface DocumentParserProvenance {
  parserId: string;
  parserVersion: string;
  executedAt: string;
  deterministic: boolean;
}

export interface DocumentExtractedBlock {
  blockId: string;
  blockType: "Text" | "Table" | "Image" | "Metadata";
  text?: string;
  rows?: Record<string, unknown>[];
  sourceLocation: string;
  parserId: string;
  pageNumber?: number;
  section?: string;
  tableReference?: string;
  imageReference?: string;
  startSeconds?: number;
  endSeconds?: number;
  language?: string;
  confidence?: number;
  speaker?: string;
}

export interface TranscriptSegment {
  segmentId: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
  language?: string;
  confidence?: number;
  speaker?: string;
}

export interface DocumentTranscript {
  transcriptVersion: string;
  transcriptHash: string;
  hashAlgorithm: "SHA-256";
  language?: string;
  languageConfidence?: number;
  segments: TranscriptSegment[];
  reviewState: "Needs Review" | "Researcher Reviewed" | "Rejected";
  providerId: string;
  providerVersion: string;
  generatedAt: string;
  privacyRoute: "Self Hosted" | "Approved External";
}

export interface DocumentIngestionJob {
  jobId: string;
  projectId: string;
  artifactId?: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  formatCategory: DocumentFormatCategory;
  status: DocumentIngestionStatus;
  statusHistory: DocumentIngestionStatusEvent[];
  parserProvenance?: DocumentParserProvenance;
  extractedBlocks: DocumentExtractedBlock[];
  warnings: string[];
  errors: string[];
  dataset?: DatasetRecord;
  transcript?: DocumentTranscript;
  createdAt: string;
  updatedAt: string;
  createdByUid: string;
  isDemo: boolean;
  isSynthetic: boolean;
}

export interface FullTextChunkContextReference {
  sourceBlockId: string;
  sourceLocation: string;
  characterStart: number;
  characterEnd: number;
  previousChunkId?: string;
  nextChunkId?: string;
}

export interface FullTextChunkProvenance {
  ingestionJobId: string;
  parserId: string;
  parserVersion: string;
  extractedBlockId: string;
}

/** Text retrieval unit whose provenance is deliberately independent of any embedding model. */
export interface FullTextChunk {
  chunkId: string;
  projectId: string;
  sourceId: string;
  documentHash: string;
  documentVersion: string;
  chunkIndex: number;
  text: string;
  /** Full SHA-256 of the exact normalized extracted chunk text. */
  textSha256?: string;
  page?: number;
  section?: string;
  startSeconds?: number;
  endSeconds?: number;
  surroundingContext: FullTextChunkContextReference;
  provenance: FullTextChunkProvenance;
  createdAt: string;
  isDemo: boolean;
  isSynthetic: boolean;
}

export type EvidenceExtractionRelationship = "Supports" | "Contradicts" | "Neutral" | "Unclear";

export interface EvidenceExtractionField {
  status: "Available" | "Not Available";
  text: string;
  chunkIds: string[];
}

export interface EvidenceExtractionPassage {
  chunkId: string;
  exactPassage: string;
  page?: number;
  section?: string;
  sourceLocation: string;
}

export interface EvidenceExtractionProposal {
  proposalId: string;
  projectId: string;
  sourceId: string;
  documentHash: string;
  documentVersion: string;
  questionOrClaim: string;
  proposition: string;
  passages: EvidenceExtractionPassage[];
  context: EvidenceExtractionField;
  population: EvidenceExtractionField;
  method: EvidenceExtractionField;
  result: EvidenceExtractionField;
  limitations: EvidenceExtractionField;
  relationship: EvidenceExtractionRelationship;
  confidence: number;
  reviewState: "Needs Researcher Review";
  evidenceRecords: EvidenceRecord[];
  createdAt: string;
  extractedBy: string;
  isDemo: boolean;
  isSynthetic: boolean;
}

export type SynthesisItemClassification = "Evidence-Grounded" | "Interpretation" | "Hypothesis";

export interface LiteratureSynthesisItem {
  itemId: string;
  text: string;
  classification: SynthesisItemClassification;
  supportingEvidenceIds: string[];
  conflictingEvidenceIds: string[];
}

export interface LiteratureSynthesisProposal {
  synthesisId: string;
  projectId: string;
  researchQuestion: string;
  themes: LiteratureSynthesisItem[];
  methodologicalDifferences: LiteratureSynthesisItem[];
  contextDifferences: LiteratureSynthesisItem[];
  limitations: LiteratureSynthesisItem[];
  unresolvedQuestions: LiteratureSynthesisItem[];
  candidateSynthesisStatements: LiteratureSynthesisItem[];
  sourceEvidenceIds: string[];
  reviewState: "Needs Researcher Review";
  createdAt: string;
  synthesizedBy: string;
}

export interface ContradictionComparisonReason {
  text: string;
  evidenceIds: string[];
}

export interface EvidenceContradictionGroup {
  groupId: string;
  projectId: string;
  topic: string;
  supportingEvidenceIds: string[];
  contradictoryEvidenceIds: string[];
  contextualReasons: ContradictionComparisonReason[];
  methodologicalReasons: ContradictionComparisonReason[];
  uncertainty: ContradictionComparisonReason;
  reviewState: "Needs Researcher Review";
  createdAt: string;
  detectedBy: string;
}

export interface ResearcherReviewAttribution {
  reviewedByUid: string;
  reviewedAt: string;
  rationale: string;
}

export type ReviewedLiteratureSynthesis = Omit<LiteratureSynthesisProposal, "reviewState"> & {
  reviewState: "Researcher Reviewed";
  researcherReview: ResearcherReviewAttribution;
};

export type ReviewedEvidenceContradictionGroup = Omit<EvidenceContradictionGroup, "reviewState"> & {
  reviewState: "Researcher Reviewed";
  researcherReview: ResearcherReviewAttribution;
};

export interface ResearchGapProposal {
  gapId: string;
  projectId: string;
  gapStatement: string;
  type: ResearchGap["type"];
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  confidence: number;
  caution: string;
  newResearchAddressesIt: string;
  status: "AI Suggested";
  sourceSynthesisId: string;
  sourceContradictionGroupIds: string[];
  createdAt: string;
  generatedBy: string;
}

export interface AnalysisPlan {
  id: string;
  title: string;
  researchQuestionId: string;
  researchQuestionSnapshot?: { question: string; approvalDate: string; approvedByUid: string };
  hypothesisId?: string;
  outcomeVariable: string;
  predictorVariables: string[];
  covariates?: string[];
  statisticalMethod: string;
  /** Explicit researcher-draft bounded resampling configuration; never an approval. */
  bootstrapSimulation?: {seed: number; replicates: number};
  assumptions: string[];
  effectSizeMeasure: string;
  significanceThreshold: number; // default 0.05
  missingDataStrategy: string;
  status: "Draft" | "Approved" | "Executed";
  state?: AnalysisState;
  stateHistory?: StateTransitionRecord[];
  isPreregistered: boolean;
  approvalTimestamp?: string;
}

export interface AnalysisOutput {
  id: string;
  analysisPlanId: string;
  executionTimestamp: string;
  softwareEnvironment: string; // e.g. "Python 3.11 / statsmodels 0.14"
  randomSeed?: number;
  summaryText: string;
  numericResults: Record<string, number | string | Record<string, any>>;
  figuresCreated?: string[]; // IDs of generated figures
  tablesCreated?: string[]; // IDs of generated tables
  pValues: { test: string; pValue: number; significant: boolean; formatted: string }[];
  effectSizes: { metric: string; value: number; ciLower?: number; ciUpper?: number }[];
  assumptionChecks: { assumption: string; met: boolean; testUsed?: string; pValue?: number; note?: string }[];
  isReproduced: boolean;
  reproducibilityHash: string;
  isDemo?: boolean;
  isSynthetic?: boolean;
  
  // Phase 5 Analysis Metadata & Audit Fields
  datasetHash?: string;
  planId?: string;
  code?: string;
  packageVersions?: Record<string, string> | string;
  parameters?: Record<string, any>;
  logs?: string[];
  warnings?: string[];
  executionStatus?: "Completed" | "Failed" | "Queued" | "Running" | "Blocked";
  isResearcherSupplied?: boolean; // Label for imported SPSS/R/Jamovi/Prism logs
  /** Set only on output returned by the authenticated server execution boundary. */
  trustedServerCreated?: true;
  reproductionStatus?: "Independently Reproduced" | "Not Independently Reproduced";
  pairingReport?: {
    totalParticipants: number;
    completePairs: number;
    incompletePairs: number;
    notes: string;
  };
  periodEffectReport?: {
    tStat: number;
    pValue: number;
    significant: boolean;
    meanDiff: number;
    note: string;
  };
  sequenceEffectReport?: {
    tStat: number;
    pValue: number;
    significant: boolean;
    meanDiff: number;
    note: string;
  };
  carryoverReport?: {
    fOrTStat: number;
    pValue: number;
    detected: boolean;
    limitationNotice: string;
  };
  missingDataReport?: {
    totalRows: number;
    completeRows: number;
    missingRows: number;
    missingPercent: number;
    droppedSubjects: string[];
  };
  sensitivityAnalysis?: {
    model: string;
    meanDiff: number;
    pValue: number;
    effectSize: number;
    note: string;
  }[];
  state?: AnalysisState;
  stateHistory?: StateTransitionRecord[];
  isApproved?: boolean;
  researcherApproval?: {
    actor: { uid: string; email: string };
    timestamp: string;
    rationale: string;
    outputId: string;
    datasetHash: string;
    planId: string;
  };
}

export interface GeneratedFigure {
  id: string;
  title: string;
  caption: string;
  type: "Bar Chart" | "Line Graph" | "Box Plot" | "Scatter Plot" | "Forest Plot" | "PRISMA Flow";
  analysisRunId: string;
  dataPoints: any[];
  xAxisLabel: string;
  yAxisLabel: string;
  isApproved: boolean;
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface GeneratedTable {
  id: string;
  number: number;
  title: string;
  caption: string;
  headers: string[];
  rows: (string | number)[][];
  footnotes?: string;
  analysisRunId: string;
  isApproved: boolean;
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface QualitativeActor {
  uid: string;
  email: string;
}

export interface QualitativeCorpusPassage {
  id: string;
  documentId: string;
  text: string;
  sourceLocation: string;
}

export interface QualitativeCorpusDocument {
  id: string;
  title: string;
  artifactId: string;
  artifactHash: string;
  reviewState: "Researcher Reviewed";
  reviewedBy: QualitativeActor;
  reviewedAt: string;
  passages: QualitativeCorpusPassage[];
}

export interface QualitativeCode {
  id: string;
  label: string;
  definition: string;
  origin: "Researcher" | "AI Suggested";
  status: "Researcher Created" | "AI Suggested" | "Researcher Approved" | "Rejected";
  createdBy: QualitativeActor | { system: string };
  reviewedBy?: QualitativeActor;
  reviewedAt?: string;
  reviewRationale?: string;
}

export interface QualitativeCodebookVersion {
  id: string;
  version: number;
  previousVersionId?: string;
  state: "Draft" | "Needs Review" | "Researcher Approved";
  codes: QualitativeCode[];
  createdAt: string;
  approvedBy?: QualitativeActor;
  approvedAt?: string;
  approvalRationale?: string;
}

export interface QualitativeCodeAssignment {
  codeId: string;
  coder: QualitativeActor | { system: string };
  origin: "Researcher" | "AI Suggested";
}

export interface QualitativeCodedPassage {
  id: string;
  passageId: string;
  codebookVersionId: string;
  assignments: QualitativeCodeAssignment[];
  reviewState: "Needs Review" | "Researcher Reviewed" | "Disputed";
  reviewedBy?: QualitativeActor;
  reviewedAt?: string;
  reviewRationale?: string;
}

export interface QualitativeDisagreement {
  id: string;
  codedPassageId: string;
  description: string;
  status: "Open" | "Resolved";
  raisedBy: QualitativeActor;
  resolution?: string;
  resolvedBy?: QualitativeActor;
  resolvedAt?: string;
  resolutionRationale?: string;
}

export interface QualitativeTheme {
  id: string;
  name: string;
  analyticStatement: string;
  supportingCodedPassageIds: string[];
  supportingQuotations: { passageId: string; quotation: string }[];
  origin: "Researcher" | "AI Suggested";
  status: "Researcher Draft" | "AI Suggested" | "Researcher Approved" | "Rejected";
  reviewedBy?: QualitativeActor;
  reviewedAt?: string;
  reviewRationale?: string;
}

export interface QualitativeAnalysisWorkflow {
  id: string;
  projectId: string;
  corpus: QualitativeCorpusDocument[];
  codebookVersions: QualitativeCodebookVersion[];
  codedPassages: QualitativeCodedPassage[];
  themes: QualitativeTheme[];
  disagreements: QualitativeDisagreement[];
  reflexiveMemos: { id: string; text: string; author: QualitativeActor; createdAt: string }[];
  state: "Draft" | "Needs Review" | "Researcher Approved";
  approvedBy?: QualitativeActor;
  approvedAt?: string;
  approvalRationale?: string;
}

export interface ManuscriptSection {
  id: string;
  title: string;
  order: number;
  targetWordLimit?: number;
  currentWordCount: number;
  content: string; // Markdown or rich HTML
  citationIds: string[];
  status: "Not started" | "Drafting" | "Needs evidence" | "Under review" | "Approved";
  state?: SectionState;
  stateHistory?: StateTransitionRecord[];
  missingInformationFlags?: string[];
  version: number;
  lastEditedBy: string;
  lastEditedTimestamp: string;
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface CSLStyleOption {
  id: "apa" | "ieee" | "nature" | "vancouver" | "chicago" | "chicago-notes" | "harvard" | "springer" | "elsevier" | "acs" | "ama" | "mla" | "cell" | "oxford" | "plos" | string;
  name: string;
  citationFormat: "author-date" | "numeric" | "footnote" | "superscript";
}

export type OutletRequirementField =
  | "articleType" | "manuscriptWordLimit" | "abstractWordLimit" | "abstractStructure"
  | "referenceStyle" | "referenceLimit" | "figureLimit" | "tableLimit" | "supplements"
  | "titlePage" | "authors" | "aiPolicy" | "ethics" | "dataSharing" | "apc"
  | "conferenceDeadline" | "conferenceTemplate" | "conferenceFileRequirements";

export type OutletRequirementState = "Verified" | "AI Extracted—Needs Review" | "Unverified" | "Unavailable";

export interface OutletRequirementHistoryEntry {
  version: number;
  value: string | number | boolean | string[] | null;
  state: OutletRequirementState;
  sourceProvider?: string;
  sourceUrl?: string;
  retrievedAt?: string;
  recordedAt: string;
}

export interface VersionedRequirementRecord {
  id: string;
  field: OutletRequirementField;
  value: string | number | boolean | string[] | null;
  state: OutletRequirementState;
  sourceProvider?: string;
  sourceUrl?: string;
  retrievedAt?: string;
  confidence: "High" | "Medium" | "Low";
  humanConfirmed: boolean;
  confirmedByUid?: string;
  confirmedByEmail?: string;
  confirmedAt?: string;
  version: number;
  history: OutletRequirementHistoryEntry[];

  /** Legacy read aliases; never sufficient for Verified state. */
  officialSourceUrl?: string;
  retrievalDate?: string;
  extractedValue?: string | number | string[];
}

export type OutletMetricProviderKind = "JCR" | "SCOPUS" | "SCIMAGO" | "OTHER_OFFICIAL" | "THIRD_PARTY";

export interface OutletMetricRecord {
  id: string;
  provider: string;
  providerKind: OutletMetricProviderKind;
  metricName: string;
  year: number;
  subjectCategory: string;
  value?: number | string;
  percentile?: number;
  quartile?: "Q1" | "Q2" | "Q3" | "Q4";
  sourceUrl: string;
  sourceRecordId?: string;
  retrievedAt: string;
  verificationState: "Verified" | "Unverified" | "Rejected";
}

export interface OutletIndexingRecord {
  id: string;
  indexName: string;
  provider: string;
  sourceUrl: string;
  retrievedAt: string;
  verificationState: "Verified" | "AI Extracted—Needs Review" | "Unverified" | "Rejected";
  humanConfirmed: boolean;
  confirmedByUid?: string;
  confirmedAt?: string;
}

export interface VersionedClaimRecord {
  claimName: "acceptance_rate" | "apc_fee" | "submission_deadline" | "indexing" | "review_time";
  value: string;
  officialSourceUrl: string;
  retrievalDate: string;
  humanConfirmed: boolean;
}

export type OutletProvenanceType =
  | "VERIFIED_STATIC_SEED"
  | "LIVE_RETRIEVED_RECORD"
  | "USER_ADDED_UNVERIFIED";

export type OutletVerificationStatus =
  | "Verified"
  | "Unverified"
  | "Pending_Verification";

export interface TargetOutlet {
  id: string;
  title: string;
  type: "Journal" | "Conference";
  issnOrAcronym: string;
  publisherOrSociety: string;
  subjectCategory: string;
  officialUrl: string;
  indexing: string[]; // e.g., ["Scopus", "PubMed", "DOAJ"]
  openAccessModel: "Gold" | "Hybrid" | "Green" | "Subscription" | "Unverified";
  apcFee?: string;
  wordLimit?: number;
  abstractWordLimit?: number;
  citationStyle: string;
  figureTableLimit?: number;
  acceptanceRateEstimate?: string;
  reviewTimeWeeks?: number;
  submissionDeadline?: string;
  lastVerifiedDate: string;
  aiPolicySummary: string;
  pageMargins?: string;
  columnLayout?: "single" | "double";
  fontFamily?: "Times New Roman" | "Arial" | "Calibri" | "Georgia";
  fontSizePt?: number;
  lineSpacing?: 1.0 | 1.15 | 1.5 | 2.0;
  headingFormat?: "IEEE Roman" | "APA Title Case" | "Nature Bold Numbered" | "Numbered Section";
  referenceOrdering?: "order_of_appearance" | "alphabetical" | "year_descending";
  inTextCitationType?: "numeric_bracket" | "author_date" | "superscript" | "parenthetical_numeric";
  fitScore?: number; // 0-100
  fitReasons?: string[];
  fitRisks?: string[];
  requirementsList?: VersionedRequirementRecord[];
  metrics?: OutletMetricRecord[];
  indexingRecords?: OutletIndexingRecord[];
  datedClaims?: VersionedClaimRecord[];
  outletProvenanceType?: OutletProvenanceType;
  verificationStatus?: OutletVerificationStatus;
  provenanceProvider?: string;
  identitySourceUrl?: string;
  identityRetrievedAt?: string;
  isUserAdded?: boolean;
  dueDiligenceCheck?: {
    editorialBoardTransparent: boolean;
    peerReviewClear: boolean;
    feesDisclosed: boolean;
    isLegitimateConcern: boolean;
    notes: string;
  };
}

export interface CalculatedComplianceRule {
  id: string;
  category: "Word Count" | "Abstract" | "Figures & Tables" | "Citation Style" | "Ethics & AI" | "Authorship";
  requirementName: string;
  requiredValue: string;
  actualValue: string;
  status: "Pass" | "Warning" | "Fail";
  sourceRecordId?: string;
  officialSourceUrl?: string;
  retrievalDate?: string;
  humanConfirmed?: boolean;
  actionRequired?: string;
}

export interface ComplianceReport {
  overallStatus: "Pass" | "Warning" | "Fail";
  outletName: string;
  lastCheckedDate: string;
  checks: {
    category: string;
    requirement: string;
    actual: string;
    status: "Pass" | "Warning" | "Fail";
    actionRequired?: string;
    officialSourceUrl?: string;
    retrievalDate?: string;
  }[];
}

export interface ReviewerComment {
  id: string;
  agentRole: "Methodology Reviewer" | "Statistical Reviewer" | "Subject-Matter Reviewer" | "Journal Editor Reviewer" | "Citation Reviewer" | "Language Reviewer";
  severity: "Major Concern" | "Minor Concern" | "Recommendation" | "Commendation";
  manuscriptSection: string;
  commentText: string;
  suggestedAction: string;
  authorResponse?: string;
  actionTaken?: "Accept" | "Reject with explanation" | "Partially accept" | "Pending";
  status: "Open" | "Resolved";
  timestamp: string;
  /** Server-returned attribution when the comment came from AiGateway. */
  aiModel?: string;
  aiPromptVersion?: string;
  isDemo?: boolean;
  isSynthetic?: boolean;
}

export interface AiLedgerEvent {
  id: string;
  timestamp: string;
  userEmail: string;
  featureUsed: string;
  manuscriptSection?: string;
  model: string;
  promptVersion: string;
  inputSourcesUsed: string[];
  generatedSummary: string;
  userDecision: "Accepted" | "Edited" | "Rejected";
  creditRoleAssigned?: string;
}

export type AiLedgerIntegrityStatus = "Complete" | "Incomplete" | "Unknown" | "No AI Use Confirmed";

export interface AiLedgerIntegrity {
  status: AiLedgerIntegrityStatus;
  assessedAt?: string;
  assessedByUid?: string;
  rationale?: string;
  knownBypassPaths?: string[];
}

export interface IntegrityGateCheck {
  id: string;
  checkName: string;
  category: "Citation" | "Data" | "Ethics" | "Disclosure" | "Author Approval" | "Demonstration Data";
  status: "Pass" | "Warning" | "Blocker";
  message: string;
  resolutionPath?: string;
}

export interface GateCheckResult {
  checkId: string;
  category: "Citation Integrity" | "Unlinked Results" | "Ethics Mandate" | "AI Disclosure" | "Author Sign-off" | "Demo Content";
  name: string;
  status: "Pass" | "Warning" | "Blocker";
  message: string;
  affectedItemIds?: string[];
  resolutionPath: string;
}

export interface ExportJobRecord {
  id: string;
  jobId: string;
  timestamp: string;
  userEmail: string;
  manuscriptVersion: number;
  selectedOutletId?: string;
  selectedOutletTitle?: string;
  exportFormat: "DOCX" | "PDF" | "BibTeX" | "RIS" | "CSL JSON" | "JATS XML" | "LaTeX";
  exportMode: "Submission-Ready" | "Draft Review";
  isBlocked: boolean;
  gateChecksResults: GateCheckResult[];
  includedComponents: {
    titlePage: boolean;
    abstract: boolean;
    sections: boolean;
    figuresAndTables: boolean;
    bibliography: boolean;
    ethicsAndAiDisclosure: boolean;
    supplementarySelections: boolean;
  };
  fileSizeEstimate: string;
  status: "Success" | "Blocked" | "Error";
  errorMessage?: string;
}


export type NumericEvidenceSourceType = "DATASET" | "ANALYSIS_OUTPUT" | "RESEARCHER_PROTOCOL" | "VERIFIED_SOURCE" | "USER_CONFIRMED";

export interface NumericEvidence {
  id: string;
  value: number;
  normalizedValue: number;
  unit?: string;
  sourceType: NumericEvidenceSourceType;
  sourceId: string;
  datasetHash?: string;
  analysisRunId?: string;
  variableName?: string;
  evidencePassageId?: string;
  verificationState: "Verified" | "Unverified" | "Rejected";
  createdAt: string;
}

export interface ProjectState {
  id: string;
  isDemoProject: boolean;
  isArchived?: boolean;
  isDeleted?: boolean;
  ownerUid?: string;
  organizationId?: string;
  members?: Record<string, ProjectRole>;
  memberList?: ProjectMember[];
  version?: number;
  title: string;
  discipline: string;
  subdiscipline: string;
  projectType: ResearchProjectType;
  createdAt: string;
  updatedAt: string;
  userRole: UserRole | ProjectRole;
  termsAccepted: boolean;
  noticeAcceptedDate?: string;
  authors: Author[];
  canvas: ResearchCanvas;
  researchQuestions: ResearchQuestionItem[];
  searchStrategies: SearchStrategy[];
  searchExecutions?: SearchExecution[];
  screeningCriteria?: ScreeningCriterion[];
  literatureScreening?: LiteratureScreeningRecord[];
  sources: SourceRecord[];
  claims: ClaimItem[];
  gaps: ResearchGap[];
  reportingGuideline: ReportingGuideline;
  ethicsInfo: {
    approvalRequired: boolean;
    committeeName?: string;
    approvalNumber?: string;
    approvalDate?: string;
    consentObtained: boolean;
    trialRegistrationNumber?: string;
    protocolId?: string;
    consentWaiver?: string;
    privacyConsiderations?: string;
    notes?: string;
    approvalState?: "Not Required" | "Pending" | "Approved" | "Rejected";
  };
  methodologyWorkspace?: MethodologyWorkspace;
  datasets: DatasetRecord[];
  documentIngestionJobs?: DocumentIngestionJob[];
  fullTextChunks?: FullTextChunk[];
  evidenceExtractionProposals?: EvidenceExtractionProposal[];
  literatureSynthesisProposals?: LiteratureSynthesisProposal[];
  contradictionGroups?: EvidenceContradictionGroup[];
  researchGapProposals?: ResearchGapProposal[];
  researchIntakeProposal?: ResearchIntakeProposal;
  confirmedResearchIntakeClassification?: ConfirmedResearchIntakeClassification;
  analysisPlans: AnalysisPlan[];
  analysisOutputs: AnalysisOutput[];
  qualitativeAnalysis?: QualitativeAnalysisWorkflow;
  numericEvidenceRecords?: NumericEvidence[];
  evidenceRecords?: EvidenceRecord[];
  claimEvidenceLinks?: ClaimEvidenceLink[];
  manuscriptSentenceClaimLinks?: ManuscriptSentenceClaimLink[];
  figures: GeneratedFigure[];
  tables: GeneratedTable[];
  sections: ManuscriptSection[];
  activeCslStyle: CSLStyleOption["id"];
  selectedTargetOutlet?: TargetOutlet;
  complianceReport?: ComplianceReport;
  reviewerComments: ReviewerComment[];
  aiLedger: AiLedgerEvent[];
  aiLedgerIntegrity?: AiLedgerIntegrity;
  exportHistory?: ExportJobRecord[];
  /** Canonical projection populated by backward-compatible artifact adapters. */
  researchArtifacts?: ResearchArtifact[];
  submissionState?: "Draft" | "Submission Ready";
  trustedTransitionIntegrity?: TrustedTransitionIntegrity;
  dataSensitivity?: "Public" | "Internal" | "Confidential" | "Restricted";
  pipelineStages: PipelineStage[];
  readinessScore: {
    overall: number; // 0 to 100
    questionClarity: number;
    literatureCoverage: number;
    evidenceVerification: number;
    methodCompleteness: number;
    dataQuality: number;
    reproducibility: number;
    citationAccuracy: number;
    compliance: number;
    integrityReview: number;
  };
}
