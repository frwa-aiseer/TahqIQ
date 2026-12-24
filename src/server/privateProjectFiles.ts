import {createHash,randomUUID} from "node:crypto";
import type {Firestore} from "firebase-admin/firestore";
import type {Bucket} from "@google-cloud/storage";
import type {AuthenticatedProjectContext} from "./authMiddleware";
export const PRIVATE_FILE_LIMIT=1024*1024;
export const PRIVATE_FILE_BODY_LIMIT=Math.ceil(PRIVATE_FILE_LIMIT*4/3)+2048;
const MIME:Record<string,string>={txt:"text/plain",csv:"text/csv",tsv:"text/tab-separated-values",md:"text/markdown",json:"application/json",pdf:"application/pdf"};
const sha=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
const idPattern=/^[A-Za-z0-9_-]{1,200}$/;
export class PrivateFileError extends Error{constructor(readonly status:number,message:string){super(message);}}
const reject=(status:number,message:string):never=>{throw new PrivateFileError(status,message);};
export function validatePrivateFileUpload(input:unknown){
 if(!input||typeof input!=="object"||Array.isArray(input))return reject(400,"Invalid file request.");
 const o=input as Record<string,unknown>;
 if(Object.keys(o).length!==3||Object.keys(o).some(k=>!["filename","mimeType","contentBase64"].includes(k)))return reject(400,"Only filename, MIME and encoded content are accepted.");
 if(typeof o.filename!=="string"||!/^[-A-Za-z0-9_. ]{1,120}$/.test(o.filename)||o.filename.startsWith("."))return reject(400,"Invalid filename.");
 const extension=o.filename.split(".").at(-1)?.toLowerCase()||"";
 if(typeof o.mimeType!=="string"||MIME[extension]!==o.mimeType)return reject(415,"Unsupported filename or content type.");
 if(typeof o.contentBase64!=="string"||!o.contentBase64.length||o.contentBase64.length>Math.ceil(PRIVATE_FILE_LIMIT/3)*4)return reject(413,"File exceeds the 1 MiB limit.");
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(o.contentBase64)||o.contentBase64.length%4!==0)return reject(400,"Invalid base64 file content.");
 const bytes=Buffer.from(o.contentBase64,"base64");
 if(!bytes.length||bytes.length>PRIVATE_FILE_LIMIT)return reject(413,"File exceeds the 1 MiB limit.");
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
function safeObject(meta:any,expectedSize:number,mimeType:string,projectId:string,id:string,hash:string){
 if(!meta||typeof meta.generation!=="string"||Number(meta.size)!==expectedSize||meta.contentType!==mimeType||meta.metadata?.projectId!==projectId||meta.metadata?.fileId!==id||meta.metadata?.sha256!==hash||meta.metadata?.firebaseStorageDownloadTokens||meta.downloadTokens)return reject(503,"Private object identity/token policy unavailable.");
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
   tx.create(project.collection("privateFileAudits").doc(randomUUID()),{action:"PRIVATE_FILE_READ",actorUid:ctx.actor.uid,projectId:ctx.projectId,fileId:id,sha256:s.sha256,sizeBytes:s.sizeBytes,at:new Date().toISOString()});
  });
  return {receipt:publicReceipt(s),bytes};
 }catch(error){if(error instanceof PrivateFileError)throw error;return reject(503,"Private file read could not be verified.");}
}
