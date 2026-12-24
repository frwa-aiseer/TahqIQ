import {ProjectIntegrityView} from "./ProjectIntegrityView";
import React from "react";
import { ArrowRight, BookOpen, FileText, FolderOpen, ShieldCheck, Target, FlaskConical } from "lucide-react";
import type { ProjectState } from "../../types";
import {nextResearchAction,type useResearchProgress} from "../../hooks/useResearchProgress";
interface DashboardViewProps {
 project:ProjectState;
 onNavigateTab?:(tab:string)=>void;
 progress?:ReturnType<typeof useResearchProgress>;
 onConfirmBrief?:()=>void;
 activeStageNumber?:number;
 onSelectStage?:(stage:number)=>void;
 onOpenWizard?:()=>void;
 onOpenProjectManager?:()=>void;
}
export const DashboardView:React.FC<DashboardViewProps>=({project,onNavigateTab,progress,onSelectStage,onOpenWizard,onOpenProjectManager})=>{
 const snapshot=progress?.snapshot;
 const next=nextResearchAction(snapshot||null,project);
 const navigate=(step:number)=>onNavigateTab?onNavigateTab("step-"+step):onSelectStage?.(step);
 const pathways=[{title:"Research question",desc:"Define the problem and approve your own question.",step:3,icon:Target},{title:"Literature & evidence",desc:"Find sources, review exact passages and evidence.",step:2,icon:BookOpen},{title:"Methods & analysis",desc:project.projectType==="Systematic review"?"Screen eligible reports. Empirical data is not required.":project.projectType==="Original qualitative research"?"Review your corpus and code assignments.":"Approve your inputs, run a supported method and review results.",step:5,icon:FlaskConical},{title:"Manuscript",desc:"Create evidence-grounded sections and review each version.",step:4,icon:FileText},{title:"Review & export",desc:"Review-only Word, LaTeX, references and package; final submission is on Hold.",step:10,icon:ShieldCheck}];
 return <div className="space-y-5 min-w-0">
  <section className="rounded-2xl bg-gradient-to-br from-[#073B37] to-[#0C504A] p-5 sm:p-7 text-white shadow-sm space-y-4">
   <div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded-full bg-white/15 px-3 py-1 font-semibold">{project.projectType}</span><span className="text-teal-100">{project.isDemoProject?"Synthetic demonstration":"Research project"}</span></div>
   <h2 className="font-sans font-bold text-xl sm:text-3xl leading-tight break-words">{project.title||"Untitled project"}</h2>
   <p className="text-sm text-teal-100 leading-relaxed">Start with a clear question. Review your evidence, methods and manuscript before sharing anything publicly.</p>
   <div className="rounded-xl bg-white/10 border border-white/20 p-4 space-y-2">
    <p className="text-xs uppercase tracking-widest font-bold text-teal-100">Suggested next action</p>
    <p className="text-sm">{next.detail}</p>
    <button type="button" onClick={()=>navigate(next.step)} className="min-h-11 flex items-center gap-2 bg-white text-teal-900 px-4 py-2 rounded-xl font-semibold text-sm">{next.label}<ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true"/></button>
   </div>
   <div className="rounded-xl border border-amber-300/50 bg-amber-900/30 p-3 text-sm text-amber-100"><strong>Publication on Hold.</strong> Independent review, declarations, official outlet requirements and final author approval remain separate. The app does not submit a manuscript for you.</div>
  </section>
  {!project.isDemoProject&&project.ownerUid&&<div key={project.id+":"+(project.version||1)}><ProjectIntegrityView projectId={project.id} version={project.version||1}/></div>}
  <section aria-label="Current research progress" className="grid gap-3 sm:grid-cols-2">
   <div className="rounded-xl border border-slate-200 p-4 bg-slate-50 space-y-2"><h3 className="text-sm font-semibold text-slate-900">Saved research question</h3><p className="text-sm text-slate-700">{snapshot?snapshot.questionApproved?"Researcher approval recorded":"Researcher approval required":"Not yet checked"}</p><p className="text-xs text-slate-600">Question approval is not scientific validation.</p></div>
   <div className="rounded-xl border border-slate-200 p-4 bg-slate-50 space-y-2"><h3 className="text-sm font-semibold text-slate-900">Saved source records</h3><p className="text-2xl font-bold tabular-nums text-slate-800">{snapshot?snapshot.sourceRecords:"—"}</p><p className="text-xs text-slate-600">A recorded source is not necessarily currently verified or sufficient evidence.</p></div>
  </section>
  <section aria-label="Manuscript section review" className="border border-slate-200 rounded-2xl p-4 space-y-3"><div className="flex flex-wrap justify-between items-center gap-2"><h3 className="font-semibold text-slate-900">Manuscript section review</h3>{snapshot&&<span className="text-sm font-semibold">{snapshot.reviewed} / 6 current reviewed</span>}</div>
   {snapshot?<ul className="grid sm:grid-cols-2 gap-2">{snapshot.sections.map(s=><li key={s.kind}><button type="button" onClick={()=>navigate(s.step)} className="w-full min-h-11 rounded-xl border p-3 text-left bg-slate-50"><span className="font-semibold text-sm block">{s.title}</span><span className={`text-xs ${s.status==="Current reviewed"?"text-teal-800":"text-amber-900"}`}>{s.status}</span></button></li>)}</ul>:<p className="text-sm text-slate-600">Use Check saved progress in the navigation panel. Only current, server-validated reviewed sections are counted.</p>}
  </section>
  <section aria-label="Workspaces" className="space-y-2"><h3 className="font-semibold text-slate-900">Workspaces</h3><div className="grid gap-3 sm:grid-cols-2">{pathways.map(({title,desc,step,icon:Icon})=><button type="button" key={step} onClick={()=>navigate(step)} className="text-left rounded-xl border border-slate-200 bg-white shadow-sm p-4 hover:bg-slate-50 min-h-24"><Icon aria-hidden="true" className="w-5 h-5 text-teal-800 mb-2"/><span className="block text-sm font-bold">{title}</span><span className="block mt-1 text-xs leading-relaxed text-slate-600">{desc}</span></button>)}</div></section>
  <div className="flex flex-wrap gap-2">{onOpenWizard&&<button type="button" onClick={onOpenWizard} className="min-h-11 bg-teal-800 text-white rounded-xl px-3 py-2 text-sm font-semibold">New project</button>}{onOpenProjectManager&&<button type="button" onClick={onOpenProjectManager} className="min-h-11 border rounded-xl px-3 py-2 text-sm font-semibold flex gap-2 items-center"><FolderOpen aria-hidden="true" className="w-4 h-4"/>Manage projects</button>}</div>
 </div>;
};
