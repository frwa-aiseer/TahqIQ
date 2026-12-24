import {useCallback,useState,useEffect,useRef} from "react";
import type {ProjectState} from "../types";
import {saveProjectToFirestore,getProjectById} from "../lib/projectService";
import {useAuth} from "../context/AuthContext";

export type AutosaveState="Idle"|"Saving"|"Saved"|"Offline"|"Conflict"|"Failed";
export function projectContentFingerprint(project:ProjectState):string{const {version:_v,updatedAt:_t,...content}=project;return JSON.stringify(content);}
function isOffline(){return typeof navigator!=="undefined"&&navigator.onLine===false;}
type SaveScope={key:string;baseline:string;version:number;inFlight:boolean;pending:boolean;blocked:boolean;timer:ReturnType<typeof setTimeout>|null;offline:boolean};
const makeScope=(key:string,p:ProjectState):SaveScope=>({key,baseline:projectContentFingerprint(p),version:p.version||1,inFlight:false,pending:false,blocked:false,timer:null,offline:isOffline()});
const clear=(s:SaveScope)=>{if(s.timer!==null){clearTimeout(s.timer);s.timer=null;}};
export function useAutosave(project:ProjectState,onProjectSaved?:(updated:ProjectState)=>void){
 const {user}=useAuth(),key=project.id+":"+(user?.uid||"anonymous");
 const [autosaveState,setAutosaveState]=useState<AutosaveState>(project.isDemoProject?"Saved":isOffline()?"Offline":"Saved"),[lastSavedTime,setLastSavedTime]=useState<string|null>(null),[errorMessage,setErrorMessage]=useState<string|null>(null);
 const current=useRef(project),callback=useRef(onProjectSaved),scopeRef=useRef(makeScope(key,project));
 current.current=project;callback.current=onProjectSaved;
 // New project or actor never inherits old pending writes or acknowledgments.
 if(scopeRef.current.key!==key){clear(scopeRef.current);scopeRef.current=makeScope(key,project);}
 const uid=user?.uid,email=user?.email;
 const persist=useCallback(async()=>{
  const s=scopeRef.current,p=current.current;
  if(p.isDemoProject||s.inFlight||s.blocked)return;
  if(!uid){setAutosaveState("Failed");setErrorMessage("Sign in to save; local edits are not saved.");return;}
  if(isOffline()){s.pending=true;setAutosaveState("Offline");return;}
  const fp=projectContentFingerprint(p);if(fp===s.baseline){s.pending=false;setAutosaveState("Saved");return;}
  s.inFlight=true;s.pending=false;setAutosaveState("Saving");setErrorMessage(null);
  const expected=s.version;let retryNewEdit=false;
  try{
   const remote=await getProjectById(p.id,true);
   if(scopeRef.current!==s)return;
   if(!remote){s.pending=true;setAutosaveState(isOffline()?"Offline":"Failed");setErrorMessage("Authoritative project unavailable. Local edits retained in this tab; retry after reconnect.");return;}
   if((remote.version||1)!==expected){s.blocked=true;s.pending=true;setAutosaveState("Conflict");setErrorMessage("Remote project is v"+(remote.version||1)+"; this edit started from v"+expected+". Local edits retained. Review and reload before saving.");return;}
   const result=await saveProjectToFirestore({...p,version:expected},uid,email||"",expected);
   if(scopeRef.current!==s)return;
   if(result.success){
    s.version=result.version;s.baseline=fp;const dirty=projectContentFingerprint(current.current)!==fp;
    s.pending=dirty;retryNewEdit=dirty;
    setAutosaveState(isOffline()?"Offline":dirty?"Saving":"Saved");setLastSavedTime(new Date().toLocaleTimeString());setErrorMessage(null);
    callback.current?.({...p,version:result.version,updatedAt:result.updatedAt});
   }else if(result.conflict||result.status==="Conflict"){s.blocked=true;s.pending=true;setAutosaveState("Conflict");setErrorMessage(result.error||"Remote project changed. Local edits retained; reload before saving.");}
   else{s.pending=true;setAutosaveState(isOffline()?"Offline":"Failed");setErrorMessage(result.error||"Autosave failed; local edits retained.");}
  }catch{if(scopeRef.current===s){s.pending=true;setAutosaveState(isOffline()?"Offline":"Failed");setErrorMessage("Autosave failed. Local edits retained in this tab.");}}
  finally{s.inFlight=false;if(scopeRef.current===s&&retryNewEdit&&!s.blocked&&!isOffline()){clear(s);s.timer=setTimeout(()=>{s.timer=null;void persist();},1500);}}
 },[uid,email]);
 useEffect(()=>{
  const s=scopeRef.current,fp=projectContentFingerprint(project);
  if(project.isDemoProject){s.baseline=fp;s.pending=false;setAutosaveState("Saved");setLastSavedTime("Demo Workspace");setErrorMessage(null);return;}
  if(fp===s.baseline&&!s.pending){if(!s.inFlight){setAutosaveState(isOffline()?"Offline":"Saved");setErrorMessage(null);}return;}
  s.pending=true;clear(s);
  if(s.blocked){setAutosaveState("Conflict");return;}
  if(isOffline()){setAutosaveState("Offline");return;}
  if(s.inFlight){setAutosaveState("Saving");return;}
  // Acknowledgment is version-independent. Retry newer edits, not failed requests in a loop.
  setAutosaveState("Saving");s.timer=setTimeout(()=>{s.timer=null;void persist();},1500);
  return ()=>clear(s);
 },[key,persist,project]);
 useEffect(()=>{
  const offline=()=>{const s=scopeRef.current;if(current.current.isDemoProject||s.blocked)return;clear(s);s.pending=s.pending||s.inFlight||projectContentFingerprint(current.current)!==s.baseline;setAutosaveState("Offline");};
  const online=()=>{const s=scopeRef.current;if(current.current.isDemoProject||s.blocked)return;if(!s.pending){setAutosaveState("Saved");return;}clear(s);setAutosaveState("Saving");s.timer=setTimeout(()=>{s.timer=null;void persist();},0);};
  const unload=(e:BeforeUnloadEvent)=>{const s=scopeRef.current;if(!current.current.isDemoProject&&(s.inFlight||s.pending||projectContentFingerprint(current.current)!==s.baseline)){e.preventDefault();e.returnValue="";}};
  window.addEventListener("offline",offline);window.addEventListener("online",online);window.addEventListener("beforeunload",unload);
  return()=>{window.removeEventListener("offline",offline);window.removeEventListener("online",online);window.removeEventListener("beforeunload",unload);};
 },[persist]);
 useEffect(()=>()=>{clear(scopeRef.current);},[]);
 const triggerManualSave=async()=>{const s=scopeRef.current;clear(s);await persist();};
 const adoptServerProject=(updated:ProjectState)=>{const s=scopeRef.current,p=current.current;if(updated.id!==p.id||s.inFlight||s.pending||s.blocked||projectContentFingerprint(p)!==s.baseline||(updated.version||1)<s.version)return false;clear(s);s.baseline=projectContentFingerprint(updated);s.version=updated.version||1;setAutosaveState("Saved");setErrorMessage(null);setLastSavedTime(new Date().toLocaleTimeString());return true;};
 // Explicit discard, never automatic conflict merge or overwrite.
 const discardAndReload=async():Promise<ProjectState|null>=>{const s=scopeRef.current,p=current.current;if(s.inFlight||isOffline())return null;const latest=await getProjectById(p.id,true);if(scopeRef.current!==s||!latest||latest.id!==p.id||(latest.version||1)<s.version){setErrorMessage("Current server copy unavailable; local edits retained.");return null;}clear(s);s.baseline=projectContentFingerprint(latest);s.version=latest.version||1;s.pending=false;s.blocked=false;setAutosaveState("Saved");setErrorMessage(null);setLastSavedTime(new Date().toLocaleTimeString());return latest;};
 const hasUnsaved=()=>{const s=scopeRef.current;return !current.current.isDemoProject&&(s.inFlight||s.pending||projectContentFingerprint(current.current)!==s.baseline);};
 return {autosaveState,lastSavedTime,errorMessage,triggerManualSave,adoptServerProject,discardAndReload,hasUnsaved};
}
