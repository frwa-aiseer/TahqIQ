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
export async function readOperationResponse(response: Response, options:{allowDurableFailure?:boolean; allowFailed502?:boolean; expected?:readonly string[]}={}):Promise<any>{
  let data:unknown;try{data=await response.json();}catch{throw Error("Invalid server response. Check the saved record before retrying.");}
  if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid server response. Check the saved record before retrying.");
  const d=data as Record<string,any>,status=typeof d.status==="string"?d.status.toLowerCase():"";
  const failure=["failed","error","not configured","unavailable"].includes(status);
  const durable=options.allowDurableFailure&&status==="failed"&&(response.ok||options.allowFailed502&&response.status===502);
  if((!response.ok||failure)&&!durable)throw Error(safeOperationMessage(d.error??d.failure??d.reason??d.message,`Operation ${status==="not configured"?"Not Configured":`failed (HTTP ${response.status})`}. Check the saved record before retrying.`));
  if(options.expected&&!options.expected.includes(d.status))throw Error("Unexpected operation receipt. Check the saved record before retrying.");
  return d;
}
