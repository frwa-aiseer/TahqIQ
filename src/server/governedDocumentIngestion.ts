import {createHash,randomUUID} from "node:crypto";
import type {Firestore} from "firebase-admin/firestore";
import type {AuthenticatedProjectContext} from "./authMiddleware";
import {classifyDocumentFormat,routeDocumentIngestion} from "../lib/documentIngestionRouter";
import {localPdfParser} from "./localPdfParser";
import {assessTrustedIntegrity} from "./trustedTransitions";
import type {ProjectState,DocumentIngestionJob} from "../types";
import {digestWorkflowPayload} from "./durableWorkflowOrchestrator";
export const INGESTION_MAX_BYTES=64*1024;
export const INGESTION_BODY_LIMIT=Math.ceil(INGESTION_MAX_BYTES/3)*4+2048;
export class IngestionError extends Error{constructor(readonly status:number,message:string){super(message);}}
const fail=(status:number,message:string):never=>{throw new IngestionError(status,message);};
const localCategories=new Set(["Plain Text","Markdown","TeX","Delimited Data","JSON","PDF"]);
const exactMime:Record<string,string[]>={pdf:["application/pdf"],txt:["text/plain"],md:["text/markdown","text/plain"],markdown:["text/markdown","text/plain"],tex:["application/x-tex","text/x-tex","text/plain"],csv:["text/csv","text/plain","application/vnd.ms-excel"],tsv:["text/tab-separated-values","text/plain"],json:["application/json","text/plain"]};
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
export function validatePreviewInput(body:unknown){
 if(!body||typeof body!=="object"||Array.isArray(body))return fail(400,"Invalid ingestion request.");const o=body as Record<string,unknown>;
 if(Object.keys(o).sort().join(",")!=="contentBase64,filename,mimeType,rightsConfirmed"||o.rightsConfirmed!==true)return fail(400,"Exact file and explicit lawful processing confirmation required.");
 if(typeof o.filename!=="string"||!/^[-A-Za-z0-9_. ]{1,120}$/.test(o.filename)||o.filename.startsWith(".")||typeof o.mimeType!=="string"||!/^[-a-zA-Z0-9.+]+\/[-a-zA-Z0-9.+]+$/.test(o.mimeType))return fail(400,"Invalid filename or MIME declaration.");
 if(typeof o.contentBase64!=="string"||o.contentBase64.length>Math.ceil(INGESTION_MAX_BYTES/3)*4)return fail(413,"Preview file exceeds 64 KiB.");
 if(!/^[A-Za-z0-9+/]*={0,2}$/.test(o.contentBase64)||o.contentBase64.length%4!==0)return fail(400,"Invalid encoded file.");const bytes=Buffer.from(o.contentBase64,"base64");
 if(bytes.toString("base64")!==o.contentBase64||bytes.length>INGESTION_MAX_BYTES)return fail(400,"Invalid encoded file or size.");
 const ext=o.filename.split(".").at(-1)!.toLowerCase(),category=classifyDocumentFormat(o.filename),mime=o.mimeType.toLowerCase();
 if(exactMime[ext]&&mime!=="application/octet-stream"&&!exactMime[ext].includes(mime))return fail(415,"Declared MIME does not match the supported filename.");
 const declared=classifyDocumentFormat("",mime);if(category!=="Unsupported"&&declared!=="Unsupported"&&declared!==category&&!(declared==="Plain Text"&&exactMime[ext]?.includes("text/plain"))&&!(ext==="csv"&&mime==="application/vnd.ms-excel"))return fail(415,"Declared MIME category conflicts with the filename.");
 return {filename:o.filename,mimeType:ext==="pdf"?"application/pdf":mime,bytes,category};
}
function safeText(bytes:Buffer){let s:string;try{s=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{return fail(415,"File is not valid UTF-8 text.");}if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s))return fail(415,"Binary content is not permitted for text parsing.");return s;}
function boundedData(s:string,category:string){
 if(category==="JSON"){
  let parsed:unknown;try{parsed=JSON.parse(s);}catch{return fail(400,"Malformed JSON data.");}const rows=Array.isArray(parsed)?parsed:[parsed];
  if(!rows.length||rows.length>1000||rows.some(r=>!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).length>64||Object.entries(r).some(([k,v])=>["__proto__","constructor","prototype"].includes(k)||k.length>128||!(v===null||typeof v==="string"||typeof v==="boolean"||typeof v==="number"&&Number.isFinite(v)))))return fail(400,"Expected a bounded flat JSON table (up to 1,000 rows and 64 fields)." );
  if(new Set(rows.flatMap(r=>Object.keys(r))).size>64)return fail(400,"JSON has too many distinct fields.");
 }else if(category==="Delimited Data"){
  const lines=s.split(/\r?\n/);if(lines.length>1001||lines.some(l=>(l.match(/[,\t;]/g)||[]).length>64)||/(?:^|[,;\t])\s*"?(?:__proto__|constructor|prototype)"?\s*(?:[,;\t]|$)/i.test(lines[0]||""))return fail(400,"Delimited table exceeds the bounded row/column or safe-header policy.");
 }
}
export async function previewDocument(projectId:string,uid:string,input:ReturnType<typeof validatePreviewInput>):Promise<DocumentIngestionJob>{
 const payload={projectId,filename:input.filename,mimeType:input.mimeType,content:input.bytes,createdByUid:uid};
 if(!localCategories.has(input.category)){
  // Classification never invokes the spreadsheet archive engine or a remote parser.
  const now=new Date().toISOString(),warning=input.category==="Unsupported"?"Unknown format; no parser invoked.":`${input.category} parser not enabled in this secure preview. No extraction performed.`;
  return {jobId:randomUUID(),projectId,filename:input.filename,mimeType:input.mimeType,sizeBytes:input.bytes.length,sha256:sha(input.bytes),formatCategory:input.category,status:"Unsupported",statusHistory:[{status:"Uploaded",timestamp:now,message:"File bytes received for transient classification."},...(input.category==="Unsupported"?[]:[{status:"Queued" as const,timestamp:now,message:"Category identified, no execution scheduled."}]),{status:"Unsupported",timestamp:now,message:warning}],extractedBlocks:[],warnings:[warning],errors:[],createdAt:now,updatedAt:now,createdByUid:uid,isDemo:false,isSynthetic:false};
 }
 if(input.category!=="PDF"){const s=safeText(input.bytes);boundedData(s,input.category);}
 const job=await routeDocumentIngestion(payload,{PDF:localPdfParser});
 // Do not reveal raw parser exception strings or PII in warnings/receipt. The
 // owner's transient preview can show bounded blocks, but no results are approved.
 job.jobId=randomUUID();
 if(job.status==="Failed")job.errors=["Local parser failed or is not configured. Check the file format or use a supported copy."];
 if(job.dataset){job.warnings=job.warnings.map(()=>"Dataset parser or privacy review warning.");if(!job.dataset.recordCount){job.status="Requires Review";job.warnings.push("No usable data rows.");job.statusHistory.push({status:job.status,timestamp:job.updatedAt,message:"No usable data rows; review required."});}}
 if(job.status==="Parsed"&&job.warnings.length){job.status="Requires Review";job.statusHistory.push({status:job.status,timestamp:job.updatedAt,message:"Parser warnings require human review."});}
 return job;
}
function checkCurrent(ctx:AuthenticatedProjectContext,p:ProjectState|undefined){if(!p||p.id!==ctx.projectId||p.ownerUid!==ctx.actor.uid||p.members?.[ctx.actor.uid]!=="Owner"||ctx.role!=="Owner")return fail(403,"Current owner required.");if(p.isDemoProject||!assessTrustedIntegrity(p).valid||p.submissionState==="Submission Ready")return fail(409,"Current project integrity or draft state does not permit ingestion.");}
export async function createIngestionPreview(ctx:AuthenticatedProjectContext,body:unknown,db:Firestore){
 const input=validatePreviewInput(body),project=db.doc(`projects/${ctx.projectId}`);const initial=(await project.get()).data() as ProjectState|undefined;checkCurrent(ctx,initial);
 const job=await previewDocument(ctx.projectId,ctx.actor.uid,input);const blocks=job.extractedBlocks,blockCount=blocks.length;
 const metadata={jobId:job.jobId,projectId:ctx.projectId,createdByUid:ctx.actor.uid,sha256:job.sha256,sizeBytes:job.sizeBytes,formatCategory:job.formatCategory,status:job.status,statusHistory:job.statusHistory,createdAt:job.createdAt,updatedAt:job.updatedAt,parserProvenance:job.parserProvenance||null,blockCount,warningCount:job.warnings.length,errorCount:job.errors.length,sourceBytesPersisted:false,approved:false,immutable:true,rightsConfirmed:true,projectVersion:initial!.version||1};
 const receipt={...metadata,receiptDigest:digestWorkflowPayload(metadata)};
 await db.runTransaction(async tx=>{const current=(await tx.get(project)).data() as ProjectState|undefined;checkCurrent(ctx,current);if((current!.version||1)!==metadata.projectVersion)return fail(409,"Saved project changed. Retry the exact file preview.");tx.create(project.collection("documentIngestionReceipts").doc(job.jobId),receipt);});
 return {status:"document-ingestion-preview",receipt,job:{...job,dataset:job.dataset?{recordCount:job.dataset.recordCount,fileHash:job.dataset.fileHash}:null,extractedBlocks:blocks.slice(0,12).map(b=>({blockId:b.blockId,blockType:b.blockType,sourceLocation:b.sourceLocation,parserId:b.parserId,text:b.text?.slice(0,2000),rows:b.rows?.slice(0,5)}))},previewTruncated:blocks.length>12||blocks.some(b=>(b.text?.length||0)>2000||(b.rows?.length||0)>5)};
}
