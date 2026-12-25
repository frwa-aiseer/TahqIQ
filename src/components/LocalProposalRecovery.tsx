import React,{useRef,useState} from "react";
import {authenticatedProjectFetch} from "../lib/authenticatedFetch";
import {readOperationResponse} from "../lib/operationState";
export type RecoveryDomain="writer"|"discussion-writer"|"conclusion-writer"|"abstract-writer"|"editorial"|"editorial-structure"|"methods-structure"|"specialist"|"intake"|"methodology"|`specialist-${"methods"|"statistics"|"domain"|"citations"|"journal"|"language"}`;
type State="Check required"|"Not claimed"|"Claimed — outcome unknown"|"Proposed"|"Failed"|"Canceled before dispatch";
const terminal=(s:State)=>["Proposed","Failed","Canceled before dispatch"].includes(s);
const validKey=(s:unknown):s is string=>typeof s==="string"&&/^[a-zA-Z0-9_-]{8,100}$/.test(s);
export function useLocalProposalRecovery(projectId:string,actorUid:string|undefined,domain:RecoveryDomain){
 const scope="tehqiq:local-proposal:v1:"+JSON.stringify([projectId,actorUid||"",domain]);
 const [key,setKey]=useState<string|null>(()=>{try{const k=sessionStorage.getItem(scope);return validKey(k)?k:null;}catch{return null;}});
 const keyRef=useRef(key),[state,setState]=useState<State>("Check required"),[message,setMessage]=useState("");
 const begin=()=>{
  if(!actorUid||keyRef.current)throw Error("Recover the previous request before starting a different one.");
  const k=crypto.randomUUID();
  // Persist BEFORE any network call, not after receiving the response.
  sessionStorage.setItem(scope,k);if(sessionStorage.getItem(scope)!==k)throw Error("Request recovery storage unavailable; no model request started.");
  keyRef.current=k;setKey(k);setState("Check required");setMessage("Request key saved. If the response is lost, check this exact request before any new dispatch.");return k;
 };
 const settle=(status:string)=>{if(status==="proposed"||status==="failed"){setState(status==="proposed"?"Proposed":"Failed");setMessage("Terminal response received. The exact saved request remains recoverable after reload.");}};
 const check=async(action:"inspect"|"abandon-unclaimed",onTerminal:(id:string,digest:string)=>Promise<void>)=>{
  const k=keyRef.current;if(!k||!actorUid)throw Error("No saved request.");
  const d=await readOperationResponse(await authenticatedProjectFetch("/api/projects/"+encodeURIComponent(projectId)+"/local-proposal-recovery",projectId,{method:"POST",body:JSON.stringify({domain,requestKey:k,action})}),{expected:["ok"]});
  if(d.projectId!==projectId||d.domain!==domain||d.providerCalls!==0||d.scientificApproval!==false||!["Not claimed","Claimed — outcome unknown","Proposed","Failed","Canceled before dispatch"].includes(d.state)||typeof d.id!=="string"||! /^(writer|critic|specialistmodel|generic)-[a-f0-9]{48}$/.test(d.id))throw Error("Exact status-only recovery receipt not confirmed.");
  if(d.state==="Proposed"||d.state==="Failed"){
   if(!/^[a-f0-9]{64}$/.test(d.proposalDigest||""))throw Error("Invalid terminal proposal digest.");
   // Existing domain inspection must revalidate exact immutable/current evidence
   // before rendering candidate or allowing any disposition.
   await onTerminal(d.id,d.proposalDigest);
  }
  setState(d.state);setMessage(String(d.message||""));
 };
 const clear=()=>{
  if(!terminal(state))throw Error("Unsettled request cannot be cleared.");
  sessionStorage.removeItem(scope);if(sessionStorage.getItem(scope)!==null)throw Error("Previous request key could not be cleared.");
  keyRef.current=null;setKey(null);setState("Check required");setMessage("Previous terminal/canceled key cleared. A different request requires separate consent.");
 };
 return {key,state,message,begin,settle,check,clear};
}
type Recovery=ReturnType<typeof useLocalProposalRecovery>;
export function LocalProposalRecoveryControls({recovery:r,busy,run,onTerminal,onClear}:{recovery:Recovery;busy:boolean;run:(f:()=>Promise<void>)=>unknown;onTerminal:(id:string,digest:string)=>Promise<void>;onClear:()=>void}){
 if(!r.key)return null;
 const btn="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40";
 return <div aria-label="Saved local request recovery" className="rounded-lg bg-slate-50 border p-2 space-y-2 text-xs"><p>Saved request key: <span className="break-all">{r.key}</span></p><p role="status">{r.state}. {r.message||"Check the exact stored request; no model call is replayed."}</p><button className={btn} disabled={busy} onClick={()=>run(()=>r.check("inspect",onTerminal))}>Check saved local request</button>{r.state==="Not claimed"&&<button className={btn} disabled={busy} onClick={()=>run(()=>r.check("abandon-unclaimed",onTerminal))}>Cancel unclaimed request</button>}{terminal(r.state)&&<button className={btn} disabled={busy} onClick={()=>run(async()=>{r.clear();onClear();})}>Clear terminal request for a different proposal</button>}<p>Checking never invokes a model. A claimed but unsettled request must not be retried automatically.</p></div>;
}
