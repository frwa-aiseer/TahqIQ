import {GovernedEditorialView} from "./components/views/GovernedEditorialView";
import {OperationalReadinessView} from "./components/views/OperationalReadinessView";
import {GovernedEmpiricalGapView} from "./components/views/GovernedEmpiricalGapView";
import {DocumentIngestionView} from "./components/views/DocumentIngestionView";
import { GovernedAiLedgerView } from "./components/views/GovernedAiLedgerView";
import { WorkspaceGuide } from "./components/WorkspaceGuide";
import {GovernedSystematicReportingView} from "./components/views/GovernedSystematicReportingView";
import {GovernedSystematicDraftView} from "./components/views/GovernedSystematicDraftView";
import {GovernedDeclarationsView} from "./components/views/GovernedDeclarationsView";
import {GovernedSpecialistReviewView} from "./components/views/GovernedSpecialistReviewView";
import {GovernedQualitativeDraftView} from "./components/views/GovernedQualitativeDraftView";
import {GovernedQualitativeView} from "./components/views/GovernedQualitativeView";
import {GovernedSynthesisView} from "./components/views/GovernedSynthesisView";
import {GovernedMethodsView} from "./components/views/GovernedMethodsView";
import {GovernedPublicationView} from "./components/views/GovernedPublicationView";
import {GovernedResultsDraftView} from "./components/views/GovernedResultsDraftView";
import {GovernedWritingView} from "./components/views/GovernedWritingView";
import {GovernedAnalysisView} from "./components/views/GovernedAnalysisView";
import React, { useState, useEffect } from "react";
import { ProjectState, SourceRecord, CSLStyleOption, ManuscriptSection, ResearchCanvas, ResearchQuestionItem, ClaimItem, TargetOutlet, SearchExecution, SearchExecutionSource } from "./types";
import { createEmptyProject, createDemoProject, canAddRecordToProject } from "./data/demoProject";
import { resolveOutletCslStyle } from "./lib/cslStyles";
import { Header } from "./components/Header";
import { Navigation, WORKFLOW_STEPS } from "./components/Navigation";
import { ResearchCanvasView } from "./components/views/ResearchCanvasView";
import { QuestionBuilderView } from "./components/views/QuestionBuilderView";
import { SourceLibraryView } from "./components/views/SourceLibraryView";
import { SearchPlannerView } from "./components/views/SearchPlannerView";
import { GovernedLiteratureView } from "./components/views/GovernedLiteratureView";
import { GovernedSystematicReviewView } from "./components/views/GovernedSystematicReviewView";
import { LiteratureScreeningWorkbench } from "./components/views/LiteratureScreeningWorkbench";
import { DocumentReaderModal } from "./components/views/DocumentReaderModal";
import { GovernedClaimView } from "./components/views/GovernedClaimView";
import { ClaimMatrixView } from "./components/views/ClaimMatrixView";
import { GapMapView } from "./components/views/GapMapView";
import { ProtocolBuilderView } from "./components/views/ProtocolBuilderView";
import { DataLabView } from "./components/views/DataLabView";
import { WritingStudioView } from "./components/views/WritingStudioView";
import { ExportCentreView } from "./components/views/ExportCentreView";
import { EthicsWorkspaceView } from "./components/views/EthicsWorkspaceView";
import { RevisionWorkspaceView, GovernedRevisionWorkspaceView } from "./components/views/RevisionWorkspaceView";
import { JournalFinderView } from "./components/views/JournalFinderView";
import { ReportingChecklistView } from "./components/views/ReportingChecklistView";
import { PeerReviewView } from "./components/views/PeerReviewView";
import { AiLedgerView } from "./components/views/AiLedgerView";
import { ComplianceCentreView } from "./components/views/ComplianceCentreView";
import { DashboardView } from "./components/views/DashboardView";
import { ProjectWizardModal } from "./components/views/ProjectWizardModal";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AuthModal } from "./components/AuthModal";
import { ProjectManagerModal } from "./components/ProjectManagerModal";
import { QuickActionsMenu } from "./components/QuickActionsMenu";
import {useResearchProgress} from "./hooks/useResearchProgress";
import { useAutosave } from "./hooks/useAutosave";
import { createProjectInFirestore, getProjectById } from "./lib/projectService";
import { AlertTriangle } from "lucide-react";
import { upsertDeduplicatedSource } from "./lib/sourceDeduplication";

function MainAppContent() {
  const { user, userProfile } = useAuth();
  const [project, setProject] = useState<ProjectState>(() => createDemoProject());
  const [activeStep, setActiveStep] = useState<number>(1);
  const [activeCslStyle, setActiveCslStyle] = useState<CSLStyleOption["id"]>("apa-7th");

  // Modals
  const [readerSource, setReaderSource] = useState<SourceRecord | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProjectManagerModal, setShowProjectManagerModal] = useState(false);

  // Autosave Engine
  const { autosaveState, lastSavedTime, errorMessage, triggerManualSave, adoptServerProject, discardAndReload, hasUnsaved } = useAutosave(project, (updated) => {
    setProject((prev) => prev.id===updated.id?({...prev, version: updated.version, updatedAt: updated.updatedAt}):prev);
  });

  const researchProgress=useResearchProgress(project,user?.uid,autosaveState==="Saved",activeStep);

  const tabToStepMap: Record<string, number> = {
    dashboard: 1,
    overview: 1,
    canvas: 1,
    "idea-title": 1,
    "step-1": 1,

    sources: 2,
    search: 2,
    gapmap: 2,
    "literature-gap": 2,
    "step-2": 2,

    question: 3,
    hypotheses: 3,
    "questions-hypotheses": 3,
    "step-3": 3,

    writing: 4,
    introduction: 4,
    "introduction-review": 4,
    "step-4": 4,

    protocol: 5,
    ethics: 5,
    methods: 5,
    methodology: 5,
    "step-5": 5,

    datalab: 6,
    results: 6,
    "step-6": 6,

    discussion: 7,
    "discussion-conclusion": 7,
    "step-7": 7,

    future: 8,
    "future-work": 8,
    "step-8": 8,

    claims: 9,
    references: 9,
    "step-9": 9,

    checklist: 10,
    outlets: 10,
    compliance: 10,
    review: 10,
    peer: 10,
    revision: 10,
    ledger: 10,
    export: 10,
    "preview-export": 10,
    "step-10": 10,
  };

  // Deep linking and route restoration via window.location.hash
  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash.replace("#", "").trim();
      if (hash) {
        const parts = hash.split("/");
        const target = parts[parts.length - 1];
        if (target && tabToStepMap[target]) {
          setActiveStep(tabToStepMap[target]);
        } else {
          const num = parseInt(target.replace("step-", ""), 10);
          if (!isNaN(num) && num >= 1 && num <= 10) {
            setActiveStep(num);
          }
        }
      }
    };

    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const handleSelectStep = (stepNum: number) => {
    setActiveStep(stepNum);
    window.location.hash = `#step-${stepNum}`;
    requestAnimationFrame(()=>{document.getElementById("research-workspace")?.focus({preventScroll:true});document.getElementById("research-workspace")?.scrollIntoView?.({block:"start",behavior:"instant"});});
  };

  const handleNavigateTab = (tabId: string) => {
    const step = tabToStepMap[tabId] || 1;
    handleSelectStep(step);
  };

  const canLeaveProject=()=>!hasUnsaved()||window.confirm("Unsaved edits exist in this tab. Leave this project and discard unsaved changes?");
  const handleSelectProject = (isDemo: boolean) => {
    if (isDemo) {
      if(!canLeaveProject())return;
      setProject(createDemoProject());
    } else {
      setShowProjectManagerModal(true);
    }
  };

  const handleCreateNewProject = async (newProjData: Partial<ProjectState>) => {
    if(!canLeaveProject())return;
    if (user) {
      const created = await createProjectInFirestore(
        newProjData,
        user.uid,
        user.email || "researcher@local",
        userProfile?.displayName,
        userProfile?.organizationId
      );
      setProject(created);
    } else {
      const freshProject = createEmptyProject(newProjData);
      setProject(freshProject);
    }
    handleSelectStep(1);
  };

  const handleUpdateCanvas = (updatedCanvas: ResearchCanvas) => {
    setProject((prev) => ({ ...prev, canvas: updatedCanvas }));
  };

  const handleUpdateQuestions = (updatedQuestions: ResearchQuestionItem[]) => {
    setProject((prev) => ({ ...prev, researchQuestions: updatedQuestions }));
  };

  const handleAddSource = (newSource: SourceRecord) => {
    if (!canAddRecordToProject(project, newSource)) {
      alert("Guard error: Demo records cannot be added to a real project.");
      return;
    }
    setProject((prev) => ({ ...prev, sources: upsertDeduplicatedSource(prev.sources, newSource).sources }));
  };

  const handleSaveSearchExecution = (execution: SearchExecution) => {
    setProject((prev) => ({ ...prev, searchExecutions: [execution, ...(prev.searchExecutions || []).filter((item) => item.searchId !== execution.searchId)] }));
  };

  const handleImportSearchSources = (execution: SearchExecution, sources: SearchExecutionSource[]) => {
    const imported: SourceRecord[] = sources.filter((source) => source.title && source.year && source.journalOrVenue).map((source) => ({
      id: source.sourceId,
      title: source.title!,
      authors: source.authors || [],
      year: source.year!,
      journalOrVenue: source.journalOrVenue!,
      publisher: source.publisher,
      doi: source.doi,
      pmid: source.pmid,
      pmcid: source.pmcid,
      arxivId: source.arxivId,
      url: source.rawUrl,
      documentType: source.provider === "arXiv" ? "Preprint" : "Research Source",
      peerReviewStatus: source.provider === "arXiv" ? "Preprint" : "Unknown",
      verificationState: "Unverified",
      state: "Imported",
      stateHistory: [],
      metadataProvider: source.provider,
      providerRecordId: source.providerRecordId,
      provenance: { providerId: source.providerId, provider: source.provider, retrievedAt: source.retrievedAt, fieldProvenance: source.fieldProvenance },
      tags: [`Search Execution ${execution.searchId}`, source.provider, ...(execution.governedReview ? [`Governed Retrieval ${execution.governedReview.retrievalOperationId}`] : [])],
    }));
    setProject((prev) => {
      if (prev.trustedTransitionIntegrity !== undefined) return prev; // Do not mutate sealed source IDs via browser import.
      const deduplicated = imported.reduce((result, source) => upsertDeduplicatedSource(result.sources, source), { sources: prev.sources, duplicateGroups: [] });
      return { ...prev, sources: deduplicated.sources };
    });
  };

  const handleUpdateClaims = (updatedClaims: ClaimItem[]) => {
    const validClaims = project.isDemoProject
      ? updatedClaims
      : updatedClaims.filter((c) => canAddRecordToProject(project, c));
    setProject((prev) => ({ ...prev, claims: validClaims }));
  };

  const handleUpdateSection = (updatedSection: ManuscriptSection) => {
    setProject((prev) => prev.isDemoProject?({
      ...prev,
      sections: (prev.sections || []).map((s) => (s.id === updatedSection.id ? updatedSection : s)),
    }):prev);
  };

  const handleSelectOutlet = (outlet: TargetOutlet) => {
    const cslId = resolveOutletCslStyle(outlet).styleId || "unavailable";
    setProject((prev) => ({
      ...prev,
      selectedTargetOutlet: outlet,
      activeCslStyle: cslId,
    }));
  };

  const handleRunAnalysis = () => {
    if (!project.isDemoProject || project.datasets.length === 0) {
      alert("Unavailable in the prototype: this function requires verified data, evidence or a configured backend.");
      return;
    }
    setProject((prev) => ({
      ...prev,
      analysisOutputs: [
        {
          ...prev.analysisOutputs[0],
          executionTimestamp: new Date().toISOString(),
          summaryText: "Analysis executed on demo dataset.",
        },
      ],
    }));
  };

  const activeStepMeta = WORKFLOW_STEPS.find((s) => s.id === activeStep) || WORKFLOW_STEPS[0];

  return (
    <div className="min-h-screen bg-[#FBFBF9] text-stone-900 flex flex-col font-sans selection:bg-[#053B2E] selection:text-white">
      <a href="#research-workspace" onClick={e=>{e.preventDefault();document.getElementById("research-workspace")?.focus();}} className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to research workspace</a>
      {/* Global Prototype Environment Banner */}
      <div className="bg-amber-50/80 text-amber-900 px-4 py-1.5 text-center text-xs font-semibold tracking-wide flex items-center justify-center space-x-2 border-b border-amber-200/80 shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
        <span>Prototype environment — not approved for real research use.</span>
      </div>

      {/* Header */}
      <Header
        project={project}
        onSelectProject={handleSelectProject}
        onOpenWizard={() => setShowWizard(true)}
        onOpenProjectManager={() => setShowProjectManagerModal(true)}
        onOpenAuth={() => setShowAuthModal(true)}
        onSelectOutlet={handleSelectOutlet}
        activeTab={`step-${activeStep}`}
        setActiveTab={handleNavigateTab}
        autosaveState={autosaveState}
        lastSavedTime={lastSavedTime}
      />

      {!project.isDemoProject&&["Failed","Conflict","Offline"].includes(autosaveState)&&<section role="status" className="bg-amber-50 text-amber-950 border border-amber-200 px-4 py-2 text-sm flex flex-wrap gap-2 items-center" aria-label="Project save status"><span>{errorMessage||"Offline: unsaved edits remain in this tab; reconnect before closing."}</span>{autosaveState==="Failed"&&<button className="border rounded-lg px-2 py-1" onClick={()=>void triggerManualSave()}>Retry save</button>}{autosaveState==="Conflict"&&<button className="border rounded-lg px-2 py-1" onClick={async()=>{if(window.confirm("Discard this tab's unsaved edits and reload the current server version?")){const latest=await discardAndReload();if(latest)setProject(latest);}}}>Discard local edits and reload</button>}</section>}
      {/* Shell Container: Left Stepper + Single Main Content Panel */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex flex-col md:flex-row p-2 sm:p-5 lg:p-7 gap-3 sm:gap-5 lg:gap-6">
        {/* Left Workflow Stepper */}
        <Navigation
          project={project}
          progress={researchProgress}
          activeStep={activeStep}
          onSelectStep={handleSelectStep}
          activeTab={`step-${activeStep}`}
          onNavigateTab={handleNavigateTab}
        />

        {/* One Main Content Panel */}
        <main id="research-workspace" tabIndex={-1} className="flex-1 min-w-0 bg-white rounded-2xl border border-stone-200/90 shadow-xs p-3 sm:p-6 lg:p-8 space-y-6 scroll-mt-24">
          {/* Main Step Header */}
          <div className="pb-4 border-b border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#053B2E] uppercase tracking-wider mb-1">
                Step {activeStepMeta.id} of 10
              </div>
              <h1 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900 tracking-tight">
                {activeStepMeta.title}
              </h1>
              <p className="text-xs sm:text-sm text-stone-500 font-medium mt-0.5">
                {activeStepMeta.subtitle}
              </p>
            </div>
            {project.selectedTargetOutlet && (
              <div className="self-start sm:self-center bg-stone-50 border border-stone-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-stone-700">
                Outlet: <strong className="text-[#053B2E]">{project.selectedTargetOutlet.title || project.selectedTargetOutlet.journalName || "Unverified outlet title"}</strong>
              </div>
            )}
          </div>

          <WorkspaceGuide step={activeStep} projectType={project.projectType} onNavigate={handleSelectStep} />
          {/* Active Step Content Panel */}
          <div className="space-y-6">
            {activeStep === 1 && (
              <div className="space-y-6"><DashboardView project={project} progress={researchProgress} onNavigateTab={handleNavigateTab} />{!project.isDemoProject&&<OperationalReadinessView projectId={project.id} owner={project.ownerUid===user?.uid}/>}<ResearchCanvasView
                key={project.id}
                canvas={project.canvas}
                onUpdateCanvas={handleUpdateCanvas}
                isDemoProject={project.isDemoProject}
                projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} publicProject={project.dataSensitivity==="Public"} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0}
              /></div>
            )}

            {activeStep === 2 && (
              <div className="space-y-6">
                <JournalFinderView selectedOutlet={project.selectedTargetOutlet} onSelectOutlet={handleSelectOutlet} />
                <div key={`${project.id}:${user?.uid || "anonymous"}`}><GovernedLiteratureView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} actorEmail={user?.email} sensitivity={project.dataSensitivity} questions={project.researchQuestions} saved={autosaveState === "Saved"} projectVersion={project.version || 1} trustedRevision={project.trustedTransitionIntegrity?.revision || 0} onReadback={async (minimumVersion) => { const latest = await getProjectById(project.id, true); if (!latest || (latest.version || 1)<minimumVersion || !adoptServerProject(latest)) return false; setProject(latest); return true; }} onClassifyProject={classification=>setProject(prev=>({...prev,dataSensitivity:classification}))} onClassifyQuestion={(id, classification)=>setProject(prev=>({...prev,researchQuestions:prev.researchQuestions.map(q=>q.id===id?{...q,dataSensitivity:classification}:q)}))} /></div>
                <SearchPlannerView
                  projectId={project.id}
                  sealed={project.trustedTransitionIntegrity !== undefined}
                  executions={project.searchExecutions || []}
                  onSaveExecution={handleSaveSearchExecution}
                  onImportSources={handleImportSearchSources}
                />
                {project.projectType==="Systematic review"&&!project.isDemoProject?<div key={project.id+":"+(user?.uid||"anonymous")}><GovernedSystematicReviewView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} reviewerRole={!!user?.uid&&project.members?.[user.uid]==="Reviewer"} reviewers={Object.entries(project.members||{}).filter(([uid,role])=>role==="Reviewer"&&uid!==project.ownerUid).map(([uid])=>({uid,label:project.memberList?.find(m=>m.uid===uid)?.displayName||uid}))} saved={autosaveState==="Saved"}/></div>:<LiteratureScreeningWorkbench
                  projectId={project.id}
                  sources={project.sources}
                  criteria={project.screeningCriteria || []}
                  records={project.literatureScreening || []}
                  actor={{ uid: user?.uid || "user-local", email: user?.email || "researcher@local" }}
                  onChangeCriteria={(screeningCriteria) => setProject((prev) => ({ ...prev, screeningCriteria }))}
                  onChangeRecords={(literatureScreening) => setProject((prev) => ({ ...prev, literatureScreening }))}
                />}
                <SourceLibraryView
                  sources={project.sources}
                  onAddSource={handleAddSource}
                  onOpenReaderModal={(src) => setReaderSource(src)}
                  onUpdateSource={(source) => setProject((prev) => ({ ...prev, sources: prev.sources.map((item) => item.id === source.id ? source : item) }))}
                  projectId={project.id}
                  trustedTransitionRevision={project.trustedTransitionIntegrity?.revision || 0}
                  onTrustedProjectUpdate={setProject}
                />
                {!project.isDemoProject&&project.projectType==="Original quantitative research"&&<div key={project.id+":"+(user?.uid||"anonymous")}><GovernedEmpiricalGapView projectId={project.id} owner={project.ownerUid===user?.uid} saved={autosaveState==="Saved"}/></div>}<GapMapView gaps={project.gaps || []} contradictionGroups={project.contradictionGroups || []} />
              </div>
            )}

            {activeStep === 3 && (
              <QuestionBuilderView
                questions={project.researchQuestions}
                actorUid={user?.uid}
                ownerUid={project.ownerUid}
                onUpdateQuestions={handleUpdateQuestions}
              />
            )}

            {activeStep === 4 && (
              project.isDemoProject ? <WritingStudioView
                sections={(project.sections || []).filter(
                  (s) =>
                    s.title.toLowerCase().includes("introduction") ||
                    s.title.toLowerCase().includes("review") ||
                    s.order <= 2
                )}
                sources={project.sources || []}
                activeCslStyle={activeCslStyle}
                selectedTargetOutlet={project.selectedTargetOutlet}
                project={project}
                onUpdateSection={handleUpdateSection}
                onChangeCslStyle={(styleId) => setActiveCslStyle(styleId)}
                onSelectOutlet={handleSelectOutlet}
              /> : <div key={project.id+":"+ (user?.uid||"anonymous")}><GovernedWritingView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} publicProject={project.dataSensitivity==="Public"} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} claims={project.claims||[]}/>{project.projectType==="Systematic review"?<GovernedSystematicDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} claims={project.claims||[]}/>:project.projectType==="Original qualitative research"?<GovernedQualitativeDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]}/>:<><GovernedMethodsView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} questions={project.researchQuestions||[]}/><GovernedResultsDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]}/></>}{project.projectType==="Systematic review"&&<GovernedSystematicReportingView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"}/>}<GovernedSynthesisView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0}/></div>
            )}

            {activeStep === 5 && (
              <div className="space-y-6">
                {!project.isDemoProject&&<div key={project.id+":"+(user?.uid||"anonymous")}><DocumentIngestionView projectId={project.id} owner={project.ownerUid===user?.uid}/></div>}
                <EthicsWorkspaceView key={project.id} ethicsInfo={project.ethicsInfo} projectId={project.isDemoProject?undefined:project.id} projectType={project.projectType} owner={project.ownerUid===user?.uid} saved={autosaveState==="Saved"}/>
                <ReportingChecklistView guideline={project.reportingGuideline} />
                <ProtocolBuilderView
                  project={project}
                  onUpdateProject={(updatedProject) => setProject(updatedProject)}
                  currentUserUid={user?.uid} saved={autosaveState==="Saved"} onReadback={async(minimumVersion)=>{const latest=await getProjectById(project.id,true);if(!latest||(latest.version||1)<minimumVersion||!adoptServerProject(latest))return false;setProject(latest);return true;}}
                />
                {project.isDemoProject ? <DataLabView
                  datasets={project.datasets || []}
                  plans={project.analysisPlans || []}
                  outputs={project.analysisOutputs || []}
                  figures={project.figures || []}
                  tables={project.tables || []}
                  onRunAnalysis={handleRunAnalysis}
                  project={project}
                  onUpdateProject={(updatedProject) => setProject(updatedProject)}
                /> : <div key={project.id+":"+(user?.uid||"anonymous")}>{project.projectType==="Systematic review"?<section className="rounded-xl border p-4"><h3 className="font-bold">Systematic review evidence pathway</h3><p>No empirical dataset is required. Complete independent report screening, registry verification and exact included-document passage review in Literature.</p><button className="rounded-xl bg-slate-900 text-white px-4 py-2" onClick={()=>setActiveStep(2)}>Open literature and included reports</button></section>:project.projectType==="Original qualitative research"?<GovernedQualitativeView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} questions={project.researchQuestions||[]} reviewerRole={!!user?.uid&&project.members?.[user.uid]==="Reviewer"}/>: <GovernedAnalysisView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} plans={project.analysisPlans||[]} questions={project.researchQuestions||[]} onDraftPlan={plan=>setProject({...project,analysisPlans:[...(project.analysisPlans||[]),plan],updatedAt:new Date().toISOString()})}/>}</div>}
              </div>
            )}

            {activeStep === 6 && (
              project.isDemoProject ? <DataLabView
                datasets={project.datasets || []}
                plans={project.analysisPlans || []}
                outputs={project.analysisOutputs || []}
                figures={project.figures || []}
                tables={project.tables || []}
                onRunAnalysis={handleRunAnalysis}
                project={project}
                onUpdateProject={(updatedProject) => setProject(updatedProject)}
              /> : <div key={project.id+":"+(user?.uid||"anonymous")}>{project.projectType==="Systematic review"?<section className="rounded-xl border p-4"><h3 className="font-bold">Systematic review evidence pathway</h3><p>No empirical dataset is required. Complete independent report screening, registry verification and exact included-document passage review in Literature.</p><button className="rounded-xl bg-slate-900 text-white px-4 py-2" onClick={()=>setActiveStep(2)}>Open literature and included reports</button></section>:project.projectType==="Original qualitative research"?<GovernedQualitativeView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} questions={project.researchQuestions||[]} reviewerRole={!!user?.uid&&project.members?.[user.uid]==="Reviewer"}/>: <GovernedAnalysisView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} plans={project.analysisPlans||[]} questions={project.researchQuestions||[]} onDraftPlan={plan=>setProject({...project,analysisPlans:[...(project.analysisPlans||[]),plan],updatedAt:new Date().toISOString()})}/>}</div>
            )}

            {activeStep === 7 && (
              <div className="space-y-6">{project.isDemoProject ? <WritingStudioView
                sections={(project.sections || []).filter(
                  (s) =>
                    s.title.toLowerCase().includes("discussion") ||
                    s.title.toLowerCase().includes("conclusion") ||
                    s.order >= 5
                )}
                sources={project.sources || []}
                activeCslStyle={activeCslStyle}
                selectedTargetOutlet={project.selectedTargetOutlet}
                project={project}
                onUpdateSection={handleUpdateSection}
                onChangeCslStyle={(styleId) => setActiveCslStyle(styleId)}
                onSelectOutlet={handleSelectOutlet}
              /> : <div key={project.id+":"+ (user?.uid||"anonymous")}><GovernedWritingView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} publicProject={project.dataSensitivity==="Public"} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} claims={project.claims||[]}/>{project.projectType==="Systematic review"?<GovernedSystematicDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} claims={project.claims||[]}/>:project.projectType==="Original qualitative research"?<GovernedQualitativeDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]}/>:<><GovernedMethodsView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} questions={project.researchQuestions||[]}/><GovernedResultsDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]}/></>}{project.projectType==="Systematic review"&&<GovernedSystematicReportingView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"}/>}<GovernedSynthesisView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0}/></div>}{project.isDemoProject&&<RevisionWorkspaceView comments={project.reviewerComments || []} />}</div>
            )}

            {activeStep === 8 && (
              project.isDemoProject ? <WritingStudioView
                sections={(project.sections || []).filter(
                  (s) =>
                    s.title.toLowerCase().includes("future") ||
                    s.title.toLowerCase().includes("declaration") ||
                    s.order >= 6
                )}
                sources={project.sources || []}
                activeCslStyle={activeCslStyle}
                selectedTargetOutlet={project.selectedTargetOutlet}
                project={project}
                onUpdateSection={handleUpdateSection}
                onChangeCslStyle={(styleId) => setActiveCslStyle(styleId)}
                onSelectOutlet={handleSelectOutlet}
              /> : <div key={project.id+":"+ (user?.uid||"anonymous")}><GovernedWritingView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} publicProject={project.dataSensitivity==="Public"} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} claims={project.claims||[]}/>{project.projectType==="Systematic review"?<GovernedSystematicDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} claims={project.claims||[]}/>:project.projectType==="Original qualitative research"?<GovernedQualitativeDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]}/>:<><GovernedMethodsView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} questions={project.researchQuestions||[]}/><GovernedResultsDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]}/></>}{project.projectType==="Systematic review"&&<GovernedSystematicReportingView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"}/>}<GovernedSynthesisView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0}/></div>
            )}

            {activeStep === 9 && (
              project.isDemoProject ? <ClaimMatrixView
                claims={project.claims}
                sources={project.sources}
                evidenceRecords={project.evidenceRecords || []}
                claimEvidenceLinks={project.claimEvidenceLinks || []}
                manuscriptSentenceClaimLinks={project.manuscriptSentenceClaimLinks || []}
                onUpdateClaims={handleUpdateClaims}
                onUpdateEvidenceRecords={(evidenceRecords) => setProject((prev) => ({ ...prev, evidenceRecords }))}
                onUpdateClaimEvidenceLinks={(claimEvidenceLinks) => setProject((prev) => ({ ...prev, claimEvidenceLinks }))}
                projectId={project.id}
                trustedTransitionRevision={project.trustedTransitionIntegrity?.revision || 0}
                onTrustedProjectUpdate={setProject}
              /> : <div key={`${project.id}:${user?.uid||"anonymous"}`}><GovernedClaimView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} publicProject={project.dataSensitivity==="Public"} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} claims={project.claims||[]} evidence={project.evidenceRecords||[]} sources={project.sources||[]} onReadback={async minimumVersion=>{const latest=await getProjectById(project.id,true);if(!latest||(latest.version||1)<minimumVersion||!adoptServerProject(latest))return false;setProject(latest);return true;}}/></div>
            )}

            {activeStep === 10 && (
              <div className="space-y-6">
              {project.isDemoProject?<ComplianceCentreView project={project}/>:<section className="rounded-xl border p-4 bg-slate-50"><h2 className="font-semibold">Journal compliance and publication review</h2><p className="text-sm">Calculate current journal compliance using the reviewed package below. Historical client-side checks are not authoritative; no final release or official journal approval.</p></section>}
              {project.isDemoProject&&<PeerReviewView comments={project.reviewerComments || []} project={project} onUpdateProject={setProject} />}
              {project.isDemoProject?<AiLedgerView ledgerEvents={project.aiLedger || []} projectTitle={project.title} integrity={project.aiLedgerIntegrity} />:<div key={"ledger:"+project.id+":"+(user?.uid||"anonymous")}><GovernedAiLedgerView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid}/></div>}
              {project.isDemoProject ? <ExportCentreView
                project={project}
                activeCslStyle={activeCslStyle}
                onSelectOutlet={handleSelectOutlet}
                onUpdateProject={(updatedPartial) =>
                  setProject((prev) => ({ ...prev, ...updatedPartial }))
                }
              /> : <div key={project.id+":"+(user?.uid||"anonymous")}><p className="rounded-xl bg-amber-50 p-3 text-sm">Publication review packages can be prepared from current reviewed drafts. Final submission and external peer review remain gated.</p><GovernedWritingView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} publicProject={project.dataSensitivity==="Public"} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} claims={project.claims||[]}/>{project.projectType==="Systematic review"?<GovernedSystematicDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} claims={project.claims||[]}/>:project.projectType==="Original qualitative research"?<GovernedQualitativeDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]}/>:<><GovernedMethodsView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]} questions={project.researchQuestions||[]}/><GovernedResultsDraftView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0} sections={project.sections||[]}/></>}{project.projectType==="Systematic review"&&<GovernedSystematicReportingView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"}/>}<GovernedSynthesisView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0}/><GovernedEditorialView projectId={project.id} actorUid={user?.uid} owner={project.ownerUid===user?.uid} saved={autosaveState==="Saved"} sections={project.sections||[]}/> <GovernedPublicationView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} saved={autosaveState==="Saved"} version={project.version||1} revision={project.trustedTransitionIntegrity?.revision||0}/><EthicsWorkspaceView key={project.id} ethicsInfo={project.ethicsInfo} projectId={project.id} projectType={project.projectType} owner={project.ownerUid===user?.uid} saved={autosaveState==="Saved"}/><GovernedDeclarationsView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} members={project.memberList||[]}/><GovernedSpecialistReviewView projectId={project.id} ownerUid={project.ownerUid} actorUid={user?.uid} reviewerRole={!!user?.uid&&project.members?.[user.uid]==="Reviewer"} saved={autosaveState==="Saved"} reviewers={(project.memberList||[]).filter(m=>m.role==="Reviewer"&&project.members?.[m.uid]==="Reviewer").map(m=>({uid:m.uid,email:m.email,displayName:m.displayName}))}/><GovernedRevisionWorkspaceView projectId={project.id} owner={project.ownerUid===user?.uid} saved={autosaveState==="Saved"}/></div>}</div>
            )}
          </div>
        </main>
      </div>

      {/* Footer */}
      <footer className="bg-white border-t border-stone-200/80 py-6 px-4 text-xs text-stone-500 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2">
            <span className="font-serif font-bold text-base text-[#053B2E]">Scholarly Engine</span>
            <span>• Research with Evidence. Write with Integrity.</span>
          </div>
          <p className="text-stone-500 text-center md:text-right text-[11px]">
            Assists researchers with evidence traceability and scholarly formatting.
          </p>
        </div>
      </footer>

      {/* Modals */}
      <DocumentReaderModal
        source={readerSource}
        evidenceRecords={(project.evidenceRecords || []).filter((record) => record.sourceId === readerSource?.id)}
        onUpdateEvidenceRecord={(record) => setProject((prev) => ({
          ...prev,
          evidenceRecords: (prev.evidenceRecords || []).map((item) => item.evidenceId === record.evidenceId ? record : item),
        }))}
        onClose={() => setReaderSource(null)}
      />

      {showWizard && (
        <ProjectWizardModal
          onClose={() => setShowWizard(false)}
          onCreateProject={handleCreateNewProject}
        />
      )}

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
      />

      <ProjectManagerModal
        isOpen={showProjectManagerModal}
        onClose={() => setShowProjectManagerModal(false)}
        currentProject={project}
        onSelectProject={async(proj) => {if(!canLeaveProject())return;if(proj.id===project.id){if(adoptServerProject(proj)){setProject(proj);return;}const latest=await discardAndReload();if(latest)setProject(latest);return;}setProject(proj);}}
      />

      {/* Floating Quick Actions Menu */}
      <QuickActionsMenu
        activeStep={activeStep}
        project={project}
        onSelectStep={handleSelectStep}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainAppContent />
    </AuthProvider>
  );
}
