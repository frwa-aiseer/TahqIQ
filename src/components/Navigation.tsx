import React from "react";
import { ProjectState } from "../types";
import type {useResearchProgress} from "../hooks/useResearchProgress";

export interface WorkflowStep {
  id: number;
  key: string;
  title: string;
  shortLabel?: string;
  subtitle: string;
}

/** Researcher-facing six-stage map; legacy step IDs remain addressable for compatibility. */
export const RESEARCH_STAGES = [
  { id: 1, title: "Project & Target", stepIds: [1, 3] },
  { id: 2, title: "Evidence", stepIds: [2, 9] },
  { id: 3, title: "Method & Data", stepIds: [5] },
  { id: 4, title: "Analysis", stepIds: [6] },
  { id: 5, title: "Manuscript", stepIds: [4, 7, 8] },
  { id: 6, title: "Review & Export", stepIds: [10] },
] as const;

export const WORKFLOW_STEPS: WorkflowStep[] = [
  { id: 1, key: "idea-title", title: "Idea & Title", shortLabel: "Idea & Title", subtitle: "Let's start with your idea" },
  { id: 2, key: "literature-gap", title: "Literature & Gap", shortLabel: "Literature & Gap", subtitle: "Find relevant literature" },
  { id: 3, key: "questions-hypotheses", title: "Questions & Hypotheses", shortLabel: "Questions & Hypotheses", subtitle: "Formulate research questions" },
  { id: 4, key: "introduction-review", title: "Introduction & Review", shortLabel: "Introduction & Review", subtitle: "Draft introduction & literature review" },
  { id: 5, key: "methodology", title: "Methods & Protocol", shortLabel: "Methods & Protocol", subtitle: "Define method, ethics, and analysis plan" },
  { id: 6, key: "results", title: "Data & Results", shortLabel: "Data & Results", subtitle: "Upload data, run approved analysis, and review outputs" },
  { id: 7, key: "discussion-conclusion", title: "Discussion & Conclusion", shortLabel: "Discussion & Conclusion", subtitle: "Synthesize conclusions & findings" },
  { id: 8, key: "future-work", title: "Future Work", shortLabel: "Future Work", subtitle: "Outline study limitations & future directions" },
  { id: 9, key: "references", title: "References", shortLabel: "References", subtitle: "Verified citations & reference list" },
  { id: 10, key: "preview-export", title: "Review & Export", shortLabel: "Review & Export", subtitle: "Review warnings, disclosures, and export files" },
];

interface NavigationProps {
 project?:ProjectState;
 activeStep:number;
 onSelectStep:(step:number)=>void;
 progress?:ReturnType<typeof useResearchProgress>;
 activeTab?:string;
 onNavigateTab?:(tab:string)=>void;
}
export const Navigation:React.FC<NavigationProps>=({project,activeStep,onSelectStep,progress})=>{
 const snapshot=progress?.snapshot;
 const currentStage=RESEARCH_STAGES.find(stage=>(stage.stepIds as readonly number[]).includes(activeStep));
 return <aside aria-label="Workflow Navigation" className="w-full min-w-0 md:w-56 lg:w-64 shrink-0">
  <div className="border border-slate-200 rounded-2xl bg-white p-3 sm:p-4 shadow-sm space-y-4 md:sticky md:top-24">
   <div className="flex justify-between items-center gap-2"><span className="text-xs uppercase tracking-widest font-bold text-slate-600">Research journey</span><span className="text-xs font-semibold text-teal-900 bg-teal-50 rounded-full px-2 py-1">Stage {currentStage?.id||1} of 6</span></div>
   <section aria-label="Saved manuscript progress" className="rounded-xl border border-slate-200 p-3 space-y-2 bg-slate-50">
    <h2 className="font-bold text-sm text-slate-900">Reviewed manuscript sections</h2>
    {snapshot?<><div className="flex justify-between items-center text-sm"><span>{snapshot.reviewed} of 6 reviewed</span><strong>{Math.round(snapshot.reviewed/6*100)}%</strong></div><progress aria-label="Current reviewed manuscript sections" className="w-full h-2 accent-teal-700" value={snapshot.reviewed} max={6}/><p className="text-xs text-slate-600">Checked {new Date(snapshot.checkedAt).toLocaleTimeString()}. Section coverage only, not submission readiness.</p></>:<p className="text-xs text-slate-600" role="status">{progress?.message||"Not yet checked against saved review records."}</p>}
    <p className="text-xs text-amber-900 font-semibold">Publication: Hold</p>
    {progress&& !project?.isDemoProject&&<button type="button" className="w-full text-left min-h-11 px-3 py-2 rounded-lg bg-teal-800 text-white text-sm font-semibold disabled:opacity-50" disabled={!progress.canRefresh||progress.status==="loading"} onClick={progress.refresh}>{progress.status==="loading"?"Checking saved reviews…":"Check saved progress"}</button>}
   </section>
   <div className="md:hidden"><label className="block text-sm font-semibold text-slate-700">Go to workspace<select value={activeStep} onChange={e=>onSelectStep(Number(e.target.value))} className="block w-full mt-1 rounded-xl border border-slate-300 p-3 bg-white min-h-11 text-sm">{RESEARCH_STAGES.map(stage=><optgroup key={stage.id} label={stage.title}>{stage.stepIds.map(id=>{const step=WORKFLOW_STEPS.find(s=>s.id===id)!;return <option key={id} value={id}>{step.title}</option>;})}</optgroup>)}</select></label></div>
   <nav aria-label="Research workspaces" className="hidden md:block space-y-3">
   {RESEARCH_STAGES.map(stage=><div key={stage.id}><h3 className="text-[11px] uppercase font-bold tracking-wide text-slate-600 px-2 mb-1">{stage.id}. {stage.title}</h3>{stage.stepIds.map(id=>{const step=WORKFLOW_STEPS.find(s=>s.id===id)!;return <button type="button" key={id} onClick={()=>onSelectStep(id)} aria-current={activeStep===id?"step":undefined} aria-label={id===1?"Dashboard - Idea & Title":step.title} className={`w-full min-h-11 rounded-lg flex items-center gap-2 text-left px-2 py-1.5 text-sm transition ${activeStep===id?"bg-teal-800 text-white font-semibold":"text-slate-700 hover:bg-slate-100"}`}><span className="text-xs w-5 shrink-0 tabular-nums" aria-hidden="true">{id.toString().padStart(2,"0")}</span><span>{step.title}</span></button>;})}</div>)}
   </nav>
  </div>
 </aside>;
};
