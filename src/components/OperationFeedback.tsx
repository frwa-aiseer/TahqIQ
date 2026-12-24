import {failureState,safeOperationMessage,type OperationState} from "../lib/operationState";
export function OperationFeedback({busy,error,notice,state="Completed",runningMessage="Working with the server…"}:{busy?:boolean|string;error?:string;notice?:string;state?:OperationState;runningMessage?:string}){
 if(busy)return <div role="status" data-operation-state="Running" className="rounded-lg bg-slate-50 p-2 text-sm"><strong>Running</strong><p>{typeof busy==="string"?busy+"…":runningMessage}</p></div>;
 if(error)return <div role="alert" data-operation-state={failureState(error)} className="rounded-lg bg-red-50 p-2 text-sm text-red-900"><strong>{failureState(error)}</strong><p>{safeOperationMessage(error)}</p></div>;
 if(!notice)return null;
 const bad=state==="Failed"||state==="Not Configured",hold=state==="Partial"||state==="Needs Review"||state==="Pending";
 return <div role={bad?"alert":"status"} data-operation-state={state} className={`rounded-lg p-2 text-sm ${bad?"bg-red-50 text-red-900":hold?"bg-amber-50 text-amber-900":"bg-slate-50 text-slate-900"}`}><strong>{state}</strong><p>{notice}</p></div>;
}
