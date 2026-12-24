import { firebaseStatus, getFirebaseServices } from "./firebase";
import {authenticatedProjectFetch} from "./authenticatedFetch";
import { hydrateProjectResearchArtifacts } from "./researchArtifacts";

export interface UploadedFileMeta {
 id:string;projectId:string;filename:string;mimeType:string;sizeBytes:number;sha256:string;uploadedByUid:string;uploadedAt:string;
 persistenceStatus:"Persisted";accessMode:"Authenticated Server";verificationState:"Unverified";
}

export class ProjectFileUploadError extends Error {
  readonly persistenceStatus = "Local / Unpersisted" as const;
  readonly researchFileRecordCreated = false;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ProjectFileUploadError";
  }
}

async function readFileBytes(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === "function") return file.arrayBuffer();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error || new Error("Unable to read the selected file."));
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(file);
  });
}

export async function calculateFileSha256(file: File): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("SHA-256 is unavailable in this browser.");
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", await readFileBytes(file));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const LIMIT=1024*1024;
const exactId=(id:string)=>/^[A-Za-z0-9_-]{1,200}$/.test(id);
async function digestBytes(bytes:Uint8Array){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new Uint8Array(bytes).buffer)),b=>b.toString(16).padStart(2,"0")).join("");}
function encoded(bytes:Uint8Array){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function receipt(raw:any,projectId:string):UploadedFileMeta{
 if(!raw||!exactId(raw.id)||raw.projectId!==projectId||raw.persistenceStatus!=="Persisted"||raw.accessMode!=="Authenticated Server"||raw.verificationState!=="Unverified"||!Number.isInteger(raw.sizeBytes)||raw.sizeBytes<1||raw.sizeBytes>LIMIT||!/^[a-f0-9]{64}$/.test(raw.sha256)||Object.keys(raw).some(k=>/url|token|path|generation/i.test(k)))throw Error("Invalid server file receipt.");
 return raw;
}
export async function uploadProjectFile(projectId:string,file:File,uploaderUid:string):Promise<UploadedFileMeta>{
 try{
  if(firebaseStatus==="Not Configured"||!exactId(projectId)||!uploaderUid||getFirebaseServices().auth.currentUser?.uid!==uploaderUid||file.size<1||file.size>LIMIT)throw Error("Authenticated upload or 1 MiB file limit unavailable.");
  const bytes=new Uint8Array(await readFileBytes(file)),sha256=await digestBytes(bytes);
  const response=await authenticatedProjectFetch(`/api/projects/${projectId}/private-files`,projectId,{method:"POST",body:JSON.stringify({filename:file.name,mimeType:file.type,contentBase64:encoded(bytes)})});
  if(!response.ok)throw Error("Authenticated private storage unavailable.");
  const meta=receipt(await response.json(),projectId);
  if(meta.sha256!==sha256||meta.sizeBytes!==file.size||meta.uploadedByUid!==uploaderUid||meta.filename!==file.name||meta.mimeType!==file.type)throw Error("Upload receipt mismatch.");
  return meta;
 }catch(error){throw new ProjectFileUploadError("Private upload not confirmed: no verified research-file receipt returned.",{cause:error});}
}
export async function readPrivateProjectFile(projectId:string,fileId:string){
 if(!exactId(projectId)||!exactId(fileId))throw Error("Exact project and file required.");
 const response=await authenticatedProjectFetch(`/api/projects/${projectId}/private-files/${fileId}`,projectId);
 if(!response.ok)throw Error("Private file access unavailable.");
 const body=await response.json();const meta=receipt(body.receipt,projectId);
 if(meta.id!==fileId||typeof body.contentBase64!=="string"||body.contentBase64.length>Math.ceil(LIMIT/3)*4)throw Error("Private response identity invalid.");
 const bytes=Uint8Array.from(atob(body.contentBase64),c=>c.charCodeAt(0));
 if(bytes.length!==meta.sizeBytes||await digestBytes(bytes)!==meta.sha256)throw Error("Private file integrity mismatch.");
 return {receipt:meta,bytes};
}

export function saveProjectToLocalStorage(project: any) {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem(`tehqiq_project_${project.id}`, JSON.stringify(project));
  }
}

export function loadProjectFromLocalStorage(projectId: string): any | null {
  if (typeof window !== "undefined" && window.localStorage) {
    const raw = window.localStorage.getItem(`tehqiq_project_${projectId}`);
    return raw ? hydrateProjectResearchArtifacts(JSON.parse(raw)) : null;
  }
  return null;
}


/** Legacy raw paths are intentionally no longer usable. Resolve exact file identity server-side. */
export async function readProjectFileBytes(_projectId:string,_storagePath:string):Promise<Uint8Array>{
 throw Error("Legacy raw storage paths are unavailable. Use the authenticated file-ID read.");
}
const LEGACY_LIMIT=25*1024*1024;
async function readLegacyReceipt(projectId:string,fileId:string){
 if(!exactId(projectId)||!exactId(fileId))throw Error("Exact project/file IDs required.");
 const response=await authenticatedProjectFetch(`/api/projects/${projectId}/legacy-files/${fileId}`,projectId);
 if(!response.ok)throw Error("Authenticated legacy file access unavailable.");
 const body=await response.json(),meta=body.receipt;
 if(!meta||Object.keys(meta).sort().join("|")!=="accessMode|id|legacyTokenReviewRequired|projectId|sha256|sizeBytes"||meta.projectId!==projectId||meta.id!==fileId||meta.accessMode!=="Authenticated Server"||typeof meta.legacyTokenReviewRequired!=="boolean"||!Number.isSafeInteger(meta.sizeBytes)||meta.sizeBytes<1||meta.sizeBytes>LEGACY_LIMIT||!/^[a-f0-9]{64}$/.test(meta.sha256)||typeof body.contentBase64!=="string"||body.contentBase64.length>Math.ceil(LEGACY_LIMIT/3)*4)throw Error("Legacy file receipt identity invalid.");
 const bytes=Uint8Array.from(atob(body.contentBase64),c=>c.charCodeAt(0));
 if(bytes.length!==meta.sizeBytes||await digestBytes(bytes)!==meta.sha256)throw Error("Legacy file integrity mismatch.");
 return {meta,bytes};
}
/** No raw historical record, storage path, or bearer token ever returned. */
export async function inspectProjectFileAccess(projectId:string,fileId:string){
 const {meta}=await readLegacyReceipt(projectId,fileId);
 return {sha256:meta.sha256,sizeBytes:meta.sizeBytes,legacyTokenReviewRequired:meta.legacyTokenReviewRequired};
}
export async function readVerifiedProjectFile(projectId:string,fileId:string){
 const {meta,bytes}=await readLegacyReceipt(projectId,fileId);
 return {bytes,legacyTokenReviewRequired:meta.legacyTokenReviewRequired};
}
