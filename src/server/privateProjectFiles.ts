import {createHash,randomUUID} from "node:crypto";
import type {Firestore} from "firebase-admin/firestore";
import type {Bucket} from "@google-cloud/storage";
import {ALL_PROJECT_ROLES,type AuthenticatedProjectContext} from "./authMiddleware";
import {digestWorkflowPayload as digest} from "./durableWorkflowOrchestrator";
export const PRIVATE_FILE_LIMIT=1024*1024;
export const PRIVATE_FILE_BODY_LIMIT=Math.ceil(PRIVATE_FILE_LIMIT*4/3)+2048;
export const LEGACY_FILE_LIMIT=25*1024*1024;
/** Deployment may lower the upload cap without stranding previously valid receipts.
 * The JSON parser and browser retain a hard 1 MiB ceiling. Invalid configuration fails closed. */
export function privateUploadLimit(env:NodeJS.ProcessEnv=process.env){
 const value=env.TEHQIQ_PRIVATE_FILE_MAX_BYTES;if(value===undefined)return PRIVATE_FILE_LIMIT;
 if(!/^[1-9]\d{0,6}$/.test(value)||Number(value)>PRIVATE_FILE_LIMIT||Number(value)<1024)return reject(503,"Private storage size policy Not Configured.");
 return Number(value);
}
const MIME:Record<string,string>={txt:"text/plain",csv:"text/csv",tsv:"text/tab-separated-values",md:"text/markdown",json:"application/json",pdf:"application/pdf"};
const sha=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
const idPattern=/^[A-Za-z0-9_-]{1,200}$/;
export class PrivateFileError extends Error{constructor(readonly status:number,message:string){super(message);}}
const reject=(status:number,message:string):never=>{throw new PrivateFileError(status,message);};
export function validatePrivateFileUpload(input:unknown,limit=privateUploadLimit()){
 if(!input||typeof input!=="object"||Array.isArray(input))return reject(400,"Invalid file request.");
 const o=input as Record<string,unknown>;
 if(Object.keys(o).length!==3||Object.keys(o).some(k=>!["filename","mimeType","contentBase64"].includes(k)))return reject(400,"Only filename, MIME and encoded content are accepted.");
 if(typeof o.filename!=="string"||!/^[-A-Za-z0-9_. ]{1,120}$/.test(o.filename)||o.filename.startsWith("."))return reject(400,"Invalid filename.");
 const extension=o.filename.split(".").at(-1)?.toLowerCase()||"";
 if(typeof o.mimeType!=="string"||MIME[extension]!==o.mimeType)return reject(415,"Unsupported filename or content type.");
 if(typeof o.contentBase64!=="string"||!o.contentBase64.length||o.contentBase64.length>Math.ceil(limit/3)*4)return reject(413,"File exceeds the configured private upload size limit.");
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(o.contentBase64)||o.contentBase64.length%4!==0)return reject(400,"Invalid base64 file content.");
 const bytes=Buffer.from(o.contentBase64,"base64");
 if(!bytes.length||bytes.length>limit)return reject(413,"File exceeds the configured private upload size limit.");
 if(bytes.toString("base64")!==o.contentBase64)return reject(400,"Non-canonical encoded content.");
 if(extension==="pdf"){
  if(!bytes.subarray(0,5).equals(Buffer.from("%PDF-"))||!bytes.subarray(-64).toString("ascii").trimEnd().endsWith("%%EOF"))return reject(415,"Malformed PDF signature.");
 }else{
  let text:string;try{text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return reject(415,"Expected UTF-8 text content.");}
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))return reject(415,"Binary content is not permitted as text.");
  if(extension==="json"){try{JSON.parse(text);}catch{return reject(415,"Malformed JSON content.");}}
 }
 return {filename:o.filename,mimeType:o.mimeType,bytes,sha256:sha(bytes)};
}
type Receipt={id:string,projectId:string,filename:string,mimeType:string,sizeBytes:number,sha256:string,uploadedByUid:string,uploadedAt:string,persistenceStatus:"Persisted",accessMode:"Authenticated Server",verificationState:"Unverified"};
type Stored=Receipt&{storagePath:string,generation:string};
function context(ctx:AuthenticatedProjectContext){
 if(!idPattern.test(ctx.projectId)||ctx.role!=="Owner"||ctx.project.ownerUid!==ctx.actor.uid)return reject(403,"Project owner required.");
}
const pathFor=(p:string,id:string)=>`private-project-files/${p}/${id}`;
function checkOwner(snapshot:{exists:boolean;data():any},uid:string){if(!snapshot.exists||snapshot.data()?.ownerUid!==uid)return reject(403,"Project owner required.");}
export function hasDownloadTokenField(meta:any){return !!meta&&(Object.hasOwn(meta,"downloadTokens")||!!meta.metadata&&Object.hasOwn(meta.metadata,"firebaseStorageDownloadTokens"));}
function safeObject(meta:any,expectedSize:number,mimeType:string,projectId:string,id:string,hash:string){
 if(!meta||typeof meta.generation!=="string"||Number(meta.size)!==expectedSize||meta.contentType!==mimeType||meta.metadata?.projectId!==projectId||meta.metadata?.fileId!==id||meta.metadata?.sha256!==hash||hasDownloadTokenField(meta))return reject(503,"Private object identity/token policy unavailable.");
 return meta.generation as string;
}
function publicReceipt(s:Stored):Receipt{
 return {id:s.id,projectId:s.projectId,filename:s.filename,mimeType:s.mimeType,sizeBytes:s.sizeBytes,sha256:s.sha256,uploadedByUid:s.uploadedByUid,uploadedAt:s.uploadedAt,persistenceStatus:s.persistenceStatus,accessMode:s.accessMode,verificationState:s.verificationState};
}
export async function uploadPrivateFile(ctx:AuthenticatedProjectContext,body:unknown,db:Firestore,bucket:Bucket){
 context(ctx);const input=validatePrivateFileUpload(body);
 const project=db.doc(`projects/${ctx.projectId}`);checkOwner(await project.get(),ctx.actor.uid);
 const id=randomUUID(),storagePath=pathFor(ctx.projectId,id),file=bucket.file(storagePath);
 try{
  // Native Admin GCS write. Never request, generate or persist a signed/download URL.
  await file.save(input.bytes,{resumable:false,preconditionOpts:{ifGenerationMatch:0},metadata:{contentType:input.mimeType,cacheControl:"private, no-store",metadata:{projectId:ctx.projectId,fileId:id,sha256:input.sha256}}});
  const [meta]=await file.getMetadata();const generation=safeObject(meta,input.bytes.length,input.mimeType,ctx.projectId,id,input.sha256);
  const [check]=await bucket.file(storagePath,{generation}).download();
  if(check.length!==input.bytes.length||sha(check)!==input.sha256)return reject(503,"Stored bytes failed verification.");
  const receipt:Stored={id,projectId:ctx.projectId,filename:input.filename,mimeType:input.mimeType,sizeBytes:input.bytes.length,sha256:input.sha256,uploadedByUid:ctx.actor.uid,uploadedAt:new Date().toISOString(),persistenceStatus:"Persisted",accessMode:"Authenticated Server",verificationState:"Unverified",storagePath,generation};
  await db.runTransaction(async tx=>{
   checkOwner(await tx.get(project),ctx.actor.uid);
   const [latest]=await file.getMetadata();if(safeObject(latest,input.bytes.length,input.mimeType,ctx.projectId,id,input.sha256)!==generation||latest.metageneration!==meta.metageneration)return reject(409,"Private object changed before receipt.");
   tx.create(project.collection("privateFiles").doc(id),receipt);
   tx.create(project.collection("privateFileAudits").doc(randomUUID()),{action:"PRIVATE_FILE_UPLOADED",actorUid:ctx.actor.uid,projectId:ctx.projectId,fileId:id,sha256:receipt.sha256,sizeBytes:receipt.sizeBytes,at:receipt.uploadedAt});
  });
  return publicReceipt(receipt);
 }catch(error){
  // Never return raw cloud errors, URLs or bytes. Orphan objects remain inaccessible
  // on ambiguous commit outcome and require an authorized lifecycle audit, not blind deletion.
  if(error instanceof PrivateFileError)throw error;
  return reject(503,"Private upload could not be verified; no success receipt was returned.");
 }
}
export async function readPrivateFile(ctx:AuthenticatedProjectContext,id:string,db:Firestore,bucket:Bucket){
 context(ctx);if(!idPattern.test(id))return reject(400,"Invalid file ID.");
 const project=db.doc(`projects/${ctx.projectId}`),doc=project.collection("privateFiles").doc(id);
 checkOwner(await project.get(),ctx.actor.uid);
 const snap=await doc.get();if(!snap.exists)return reject(404,"File not found.");
 const s=snap.data() as Stored;
 if(s.id!==id||s.projectId!==ctx.projectId||s.storagePath!==pathFor(ctx.projectId,id)||s.uploadedByUid!==ctx.actor.uid||s.accessMode!=="Authenticated Server"||!/^\d+$/.test(s.generation)||!Number.isInteger(s.sizeBytes)||s.sizeBytes<1||s.sizeBytes>PRIVATE_FILE_LIMIT||!(/^[a-f0-9]{64}$/).test(s.sha256)||Object.keys(s).some(k=>/url|token/i.test(k)))return reject(409,"Private file record identity invalid.");
 try{
  const file=bucket.file(s.storagePath,{generation:s.generation});
  const [meta]=await file.getMetadata();if(safeObject(meta,s.sizeBytes,s.mimeType,ctx.projectId,id,s.sha256)!==s.generation)return reject(409,"Private object version mismatch.");
  const [bytes]=await file.download();if(bytes.length!==s.sizeBytes||sha(bytes)!==s.sha256)return reject(409,"Private file integrity mismatch.");
  await db.runTransaction(async tx=>{
   checkOwner(await tx.get(project),ctx.actor.uid);
   const current=await tx.get(doc);if(!current.exists||Object.keys(s).some(k=>current.data()?.[k]!==s[k as keyof Stored])||Object.keys(current.data()||{}).length!==Object.keys(s).length)return reject(409,"Private file metadata changed.");
   const [latest]=await bucket.file(s.storagePath).getMetadata();if(safeObject(latest,s.sizeBytes,s.mimeType,ctx.projectId,id,s.sha256)!==s.generation||latest.metageneration!==meta.metageneration)return reject(409,"Private object changed during access.");
   tx.create(project.collection("privateFileAudits").doc(randomUUID()),{action:"PRIVATE_FILE_READ",actorUid:ctx.actor.uid,projectId:ctx.projectId,fileId:id,sha256:s.sha256,sizeBytes:s.sizeBytes,at:new Date().toISOString()});
  });
  return {receipt:publicReceipt(s),bytes};
 }catch(error){if(error instanceof PrivateFileError)throw error;return reject(503,"Private file read could not be verified.");}
}

const LEGACY_MIME=new Set(["text/plain","text/csv","text/tab-separated-values","text/markdown","application/json","application/pdf","application/msword","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]);
function currentLegacyRole(snapshot:{exists:boolean;data():any},ctx:AuthenticatedProjectContext){
 if(!snapshot.exists)return reject(403,"Current project membership required.");
 const p=snapshot.data(),role=p?.ownerUid===ctx.actor.uid?"Owner":p?.members?.[ctx.actor.uid];
 if(!ALL_PROJECT_ROLES.includes(role)||role!==ctx.role)return reject(403,"Current project role changed or is not authorized.");
}
function boundLegacyPath(value:unknown,projectId:string,id:string){
 const prefix="projects/"+projectId+"/files/"+id+"_";
 return typeof value==="string"&&value.startsWith(prefix)&&value.length>prefix.length&&value.length<=500&&!/[\/\\]/.test(value.slice(prefix.length));
}
/** Legacy bytes remain available to explicitly authorized existing members, but
 * no SDK metadata, token, path or raw legacy record is sent to the browser.
 * Historical bearer tokens are NOT revoked by this check or by Storage rules. */
export async function readLegacyProjectFile(ctx:AuthenticatedProjectContext,id:string,db:Firestore,bucket:Bucket){
 if(!idPattern.test(ctx.projectId)||!idPattern.test(id))return reject(400,"Exact project/file identity required.");
 const project=db.doc("projects/"+ctx.projectId),doc=project.collection("files").doc(id);
 currentLegacyRole(await project.get(),ctx);
 const snapshot=await doc.get();if(!snapshot.exists)return reject(404,"Legacy file not found.");
 const s=snapshot.data()!;
 if(s.id!==id||s.projectId!==ctx.projectId||!boundLegacyPath(s.storagePath,ctx.projectId,id)||typeof s.sha256!=="string"||!/^[a-f0-9]{64}$/.test(s.sha256)||!Number.isSafeInteger(s.sizeBytes)||s.sizeBytes<1||s.sizeBytes>LEGACY_FILE_LIMIT)return reject(409,"Legacy file receipt identity invalid.");
 try{
  const [meta]=await bucket.file(s.storagePath).getMetadata();
  if(typeof meta.generation!=="string"||!/^\d+$/.test(meta.generation)||Number(meta.size)!==s.sizeBytes||!LEGACY_MIME.has(meta.contentType||"")||s.mimeType&&s.mimeType!==meta.contentType||meta.metadata?.projectId&&meta.metadata.projectId!==ctx.projectId||meta.metadata?.sha256&&meta.metadata.sha256!==s.sha256)return reject(409,"Legacy object provenance or content policy invalid.");
  const generation=meta.generation,[bytes]=await bucket.file(s.storagePath,{generation}).download();
  if(bytes.length!==s.sizeBytes||sha(bytes)!==s.sha256)return reject(409,"Legacy file integrity mismatch.");
  const legacyTokenReviewRequired=Object.keys(s).some(k=>/url|token/i.test(k))||hasDownloadTokenField(meta)||s.accessMode!=="Authenticated Server";
  await db.runTransaction(async tx=>{
   currentLegacyRole(await tx.get(project),ctx);const current=await tx.get(doc);
   if(!current.exists||digest(current.data())!==digest(s))return reject(409,"Legacy file metadata changed.");
   // Check generation again without returning metadata; changes are denied, not overwritten.
   const [latest]=await bucket.file(s.storagePath).getMetadata();
   if(latest.generation!==generation||latest.metageneration!==meta.metageneration||Number(latest.size)!==s.sizeBytes||latest.contentType!==meta.contentType||hasDownloadTokenField(latest)!==hasDownloadTokenField(meta))return reject(409,"Legacy object changed during access.");
   tx.create(project.collection("legacyFileAudits").doc(randomUUID()),{action:"LEGACY_FILE_READ",actorUid:ctx.actor.uid,role:ctx.role,projectId:ctx.projectId,fileId:id,sha256:s.sha256,sizeBytes:s.sizeBytes,legacyTokenReviewRequired,at:new Date().toISOString()});
  });
  return {receipt:{id,projectId:ctx.projectId,sha256:s.sha256,sizeBytes:s.sizeBytes,accessMode:"Authenticated Server",legacyTokenReviewRequired},bytes};
 }catch(error){if(error instanceof PrivateFileError)throw error;return reject(503,"Legacy file access could not be verified safely.");}
}
