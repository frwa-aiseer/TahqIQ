import {useEffect,useRef,useState} from "react";
import type {ProjectState} from "../types";
import {authenticatedProjectFetch} from "../lib/authenticatedFetch";
export type ResearchProgressSection={title:string;kind:string;step:number;status:"Section missing or ambiguous"|"No governed draft"|"Current reviewed"|"Hold — review or dependency required"};
export type ResearchProgress={status:"ok";projectId:string;projectVersion:number;projectRevision:number;checkedAt:string;questionApproved:boolean;sourceRecords:number;sections:ResearchProgressSection[];reviewed:number;total:6;publicationReady:false;publicationStatus:string};
type ProgressState={canRefresh:boolean;status:"idle"|"loading"|"checked"|"unavailable";snapshot:ResearchProgress|null;message:string;refresh:()=>void};
export function useResearchProgress(project:ProjectState,actorUid:string|undefined,saved:boolean,activeStep:number):ProgressState{
 const enabled=!project.isDemoProject&&!!actorUid&&actorUid===project.ownerUid&&project.members?.[actorUid]==="Owner"&&saved;
 const key=`${project.id}:${actorUid||""}:${project.version||1}:${project.trustedTransitionIntegrity?.revision||0}:${activeStep}:${enabled}`;
 const sequence=useRef(0),latestKey=useRef(key);latestKey.current=key;
 const [state,setState]=useState<{key:string;status:ProgressState["status"];snapshot:ResearchProgress|null;message:string}>({key,status:"idle",snapshot:null,message:""});
 useEffect(()=>{sequence.current++;setState({key,status:"idle",snapshot:null,message:""});return()=>{sequence.current++;};},[key]);
 const refresh=()=>{
  if(!enabled)return;
  const request=++sequence.current;
  setState({key,status:"loading",snapshot:null,message:"Checking saved review records…"});
  void (async()=>{
   try{
    const response=await authenticatedProjectFetch(`/api/projects/${encodeURIComponent(project.id)}/publication/progress`,project.id,{method:"POST",body:"{}"});
    const data=await response.json() as ResearchProgress;
    if(!response.ok||data.status!=="ok"||data.projectId!==project.id||data.projectVersion!==(project.version||1)||data.projectRevision!==(project.trustedTransitionIntegrity?.revision||0)||data.total!==6||data.publicationReady!==false||!Array.isArray(data.sections)||data.sections.length!==6||data.reviewed!==data.sections.filter(s=>s.status==="Current reviewed").length||!Number.isFinite(Date.parse(data.checkedAt)))throw Error("Current saved progress could not be confirmed.");
    if(request===sequence.current&&latestKey.current===key)setState({key,status:"checked",snapshot:data,message:""});
   }catch{if(request===sequence.current&&latestKey.current===key)setState({key,status:"unavailable",snapshot:null,message:"Current progress unavailable. Reopen or refresh the saved project, then check again."});}
  })();
 };
 if(!enabled)return {canRefresh:false,status:"unavailable",snapshot:null,message:project.isDemoProject?"Demonstration only — no real project progress.":!saved?"Save or resolve local edits before checking.":"Current progress is available to the authenticated project owner.",refresh};
 if(state.key!==key)return {canRefresh:true,status:"idle",snapshot:null,message:"",refresh};
 return {...state,canRefresh:true,refresh};
}
export function nextResearchAction(progress:ResearchProgress|null,project:ProjectState){
 if(project.isDemoProject)return {step:3,label:"Explore questions",detail:"Practice with the synthetic example; start your own project when ready."};
 if(!progress)return {step:3,label:"Open research question",detail:"Check saved progress to see which reviewed sections are current."};
 if(!progress.questionApproved)return {step:3,label:"Define and approve a question",detail:"Record your research question, assess its feasibility and explicitly approve it."};
 if(!progress.sourceRecords)return {step:2,label:"Find and review source evidence",detail:"Choose approved search terms, import sources and review exact passages."};
 const first=progress.sections.find(s=>s.status!=="Current reviewed");
 if(first)return {step:first.step,label:`Prepare or review ${first.title}`,detail:first.status==="No governed draft"?"Use the evidence-grounded draft workspace.": "Inspect the draft, evidence and separate researcher review; resolve any holds."};
 return {step:10,label:"Review publication package",detail:"All six manuscript sections passed the last review check; publication, outlet and final human approvals remain on Hold."};
}
