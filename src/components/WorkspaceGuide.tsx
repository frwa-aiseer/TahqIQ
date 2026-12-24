import React from "react";
import { ProjectState } from "../types";

export function WorkspaceGuide({step,projectType,onNavigate}:{step:number;projectType:ProjectState["projectType"];onNavigate:(step:number)=>void}){
 const qualitative=projectType==="Original qualitative research";
 const systematic=projectType==="Systematic review";
 const data=systematic?"Complete independent title and full-text screening in Literature. No empirical dataset is required.":qualitative?"Upload an authorized, de-identified corpus; review the codebook and human coding decisions.":"Choose an approved saved analysis plan, upload a bounded dataset, review inputs and assumptions, then run and review the result.";
 const guides:Record<number,{title:string;text:string;links:[number,string][]}>={
  1:{title:"Start with your research question",text:"Save your project and define a question before searching. The progress check counts only current reviewed manuscript sections.",links:[[3,"Research question"],[2,"Find a journal"]]},
  2:{title:"Find publications and trustworthy evidence",text:"Select a possible journal, then prepare the approved search. Public disclosure requires your explicit consent. Review search results before import; verify a source and its exact passage separately. A catalogue or search result is not verified evidence.",links:[[3,"Review research question"],[9,"Link verified evidence to claims"]]},
  3:{title:"Define and approve your question",text:"Enter your own research question and required assessments. Automated suggestions never approve a question for you.",links:[[2,"Literature"],[5,"Methods"]]},
  4:{title:"Draft from approved evidence",text:"Select exact approved claims or reviewed inputs for each section, preview wording, then review each saved draft separately. Missing or withdrawn evidence blocks use.",links:[[9,"Evidence and claims"],[5,"Methods and data"],[10,"Review and downloads"]]},
  5:{title:"Describe how the study will be conducted",text:"Enter, upload or propose methodology; review facts and ethics requirements. Planned methods are not completed experiments. "+data,links:[[6,"Analysis and results"],[4,"Draft sections"]]},
  6:{title:"Review the actual research results",text:data+" A completed calculation is not an approved scientific finding.",links:[[5,"Methods and protocol"],[7,"Draft results"]]},
  7:{title:"Prepare and review manuscript sections",text:"Use the approved evidence and reviewed results. Keep observed, synthetic and simulated findings distinct, with limitations. Each new version requires review.",links:[[6,"Review research results"],[9,"Trace the evidence"],[10,"Review and downloads"]]},
  8:{title:"Address critique and prepare a revision",text:"Use the current reviewed section versions. Resolve concerns explicitly; a revision does not inherit review approval.",links:[[10,"Independent specialist review"],[9,"Evidence and claims"]]},
  9:{title:"Trace claims to exact passages",text:"Choose current verified evidence with locators and record supporting, conflicting or limiting relationships. Review the exact claim; a suggestion is not verification.",links:[[2,"Find and verify evidence"],[4,"Draft with reviewed claims"]]},
  10:{title:"Review your manuscript and download a review copy",text:"Assemble the current reviewed sections. Check outlet requirements, AI disclosures, declarations and separately assigned human reviewer feedback. Download review-only files; submission remains on Hold.",links:[[4,"Draft sections"],[9,"Check evidence"]]}
 };
 const entry=guides[step];
 if(!entry)return null;
 return <section aria-label="What to do in this workspace" className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2 min-w-0">
   <h2 className="font-sans text-base text-emerald-950 font-bold">{entry.title}</h2>
   <p className="text-sm text-slate-700">{entry.text}</p>
   <div className="flex flex-wrap gap-2">{entry.links.map(([n,label])=><button type="button" key={n} onClick={()=>onNavigate(n)} className="text-xs font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg px-3 py-2 hover:bg-emerald-100">{label}</button>)}</div>
 </section>;
}
