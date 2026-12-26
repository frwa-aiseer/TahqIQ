export type OperationState = "Pending" | "Running" | "Partial" | "Failed" | "Not Configured" | "Completed" | "Needs Review";

export interface OperationStatus { state: OperationState; message: string; }

export function operationFailure(message: string): OperationStatus {
  return { state: "Failed", message: message.trim() || "Operation failed without a diagnostic message." };
}

export function operationUnavailable(message = "This operation is not configured."): OperationStatus {
  return { state: "Not Configured", message };
}

export function operationSuccess(message: string, needsReview = false): OperationStatus {
  return { state: needsReview ? "Needs Review" : "Completed", message };
}

/** A safe bounded explanation. Never surface provider tokens, request URLs, stack traces or HTML. */
export function safeOperationMessage(value: unknown, fallback = "Operation failed safely. Check the saved record before retrying."): string {
  const message=(value instanceof Error?value.message:typeof value==="string"?value:"").replace(/[\r\n\t]+/g," ").trim();
  if(!message || /(?:https?:\/\/|\bBearer\s|\b(?:api[_ -]?key|authorization|access[_ -]?token|password)\s*[:=]|\bsk-[a-z0-9_-]{8,}|<[^>]+>|\bat\s+\S+\s*\(|\b(?:node_modules|file:\/\/))/i.test(message))return fallback;
  return message.slice(0,400);
}
export function failureState(value: unknown): OperationState {
  return /\bnot configured\b/i.test(safeOperationMessage(value))?"Not Configured":"Failed";
}
/** JSON response validation precedes all local mutations. A known durable failure
 * receipt may be read only by an explicit caller that renders it as failure. */
export async function readOperationResponse(response: Response, options:{allowDurableFailure?:boolean; allowFailed502?:boolean; expected?:readonly string[];onFailure?:(payload:Record<string,unknown>)=>void}={}):Promise<any>{
  let data:unknown;try{data=await response.json();}catch{throw Error("Invalid server response. Check the saved record before retrying.");}
  if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid server response. Check the saved record before retrying.");
  const d=data as Record<string,any>,status=typeof d.status==="string"?d.status.toLowerCase():"";
  const failure=["failed","error","not configured","unavailable"].includes(status);
  const durable=options.allowDurableFailure&&status==="failed"&&(response.ok||options.allowFailed502&&response.status===502);
  if((!response.ok||failure)&&!durable){options.onFailure?.(d);throw Error(safeOperationMessage(d.error??d.failure??d.reason??d.message,`Operation ${status==="not configured"?"Not Configured":`failed (HTTP ${response.status})`}. Check the saved record before retrying.`));}
  if(options.expected&&!options.expected.includes(d.status))throw Error("Unexpected operation receipt. Check the saved record before retrying.");
  return d;
}

export type BatchItemState = "Completed"|"Needs Review"|"Failed"|"Not Configured"|"Cancelled"|"Pending";
/** Every requested item contributes; skipped/failed/cancelled work is never counted as completed. */
export function summarizeOperationBatch(items:readonly BatchItemState[]):{state:OperationState;eligible:number;processed:number;held:number}{
 const processed=items.filter(s=>s==="Completed"||s==="Needs Review").length,held=items.length-processed;
 return {state:!items.length?"Pending":processed===items.length?items.includes("Needs Review")?"Needs Review":"Completed":processed>0?"Partial":items.every(s=>s==="Not Configured")?"Not Configured":items.every(s=>s==="Cancelled"||s==="Pending")?"Pending":"Failed",eligible:items.length,processed,held};
}
/** Known popup cancellation is not authentication failure or success. Other errors
 * may have an unknown remote outcome and must not claim cancellation. */
export function authenticationFailure(error:unknown):{state:"Pending"|"Failed";message:string}{
 const code=error&&typeof error==="object"&&"code" in error?String(error.code):"";
 if(["auth/popup-closed-by-user","auth/cancelled-popup-request","auth/user-cancelled"].includes(code))return {state:"Pending",message:"Sign-in was cancelled before confirmation. Retry when ready."};
 return {state:"Failed",message:safeOperationMessage(error,"Authentication failed. Check your credentials and retry.")};
}
