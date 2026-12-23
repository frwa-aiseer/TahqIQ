import {createHash} from "node:crypto";
import Papa from "papaparse";
import type {AnalysisPlan,DatasetRecord,ProjectState} from "../types";
import {executeRegisteredAnalysisMethod,resolveAnalysisMethod} from "../lib/statsEngine";
import {digestWorkflowPayload as digest, WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowTransaction,type WorkflowActorContext} from "./durableWorkflowOrchestrator";
import {validateTrustedTransitionIntegrity} from "./trustedTransitions";
type Context={projectId:string;actor:WorkflowActorContext & {email:string|null};store?:AtomicWorkflowStore};
const fail=(message:string, code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code);};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string[]):v is Record<string,unknown>=>obj(v)&&Object.keys(v).sort().join("|")===[...keys].sort().join("|");
const sha=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
const bounded=(v:unknown,n=200)=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
const root=(ctx:Context)=>"workflowOrchestrationProjects/"+digest(ctx.projectId)+"/governedAnalysis/";
const receiptPath=(ctx:Context,id:string)=>root(ctx)+id;
const requireStore=(ctx:Context)=>ctx.store??fail("Durable store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
const idFrom=(v:unknown)=>typeof v==="string"&&/^analysis-[a-f0-9]{48}$/.test(v)?v:fail("Invalid governed analysis ID.","INVALID_OPERATION_REQUEST");
const version="welch-local-v1/TehqIQ_Comparison_Engine-1.0.0";
async function project(ctx:Context,tx:WorkflowTransaction){
 const p=await tx.get("projects/"+ctx.projectId);
 if(!obj(p)||p.id!==ctx.projectId||ctx.actor.role!=="Owner"||p.ownerUid!==ctx.actor.uid||!obj(p.members)||p.members[ctx.actor.uid]!=="Owner"||!ctx.actor.email) return fail("Project owner required.","UNAUTHORIZED_SCOPE");
 if(!validateTrustedTransitionIntegrity(p as unknown as ProjectState).valid)return fail("Project integrity check failed.");
 return p;
}
function planFrom(p:Record<string,unknown>,id:unknown){
 const plans=Array.isArray(p.analysisPlans)?p.analysisPlans.filter(x=>x?.id===id):[];
 if(plans.length!==1)return fail("Exact persisted analysis plan not found.");
 const plan=plans[0] as AnalysisPlan;
 if(resolveAnalysisMethod(plan.statisticalMethod)?.id!=="independent-t"||!bounded(plan.outcomeVariable,80)||!Array.isArray(plan.predictorVariables)||plan.predictorVariables.length!==1||!bounded(plan.predictorVariables[0],80)||plan.predictorVariables[0]===plan.outcomeVariable||plan.covariates?.length||plan.significanceThreshold!==0.05||!["complete cases","complete case","complete case analysis"].includes(String(plan.missingDataStrategy).trim().toLowerCase()))return fail("Only Welch two-group independent t-test, one outcome, one group, alpha 0.05 and complete-case plan supported here.");
 return plan;
}
function parse(csv:string,plan:AnalysisPlan){
 if(Buffer.byteLength(csv,"utf8")>64*1024||csv.includes("\0"))return fail("CSV must be bounded UTF-8 (64 KiB).","INVALID_OPERATION_REQUEST");
 const result=Papa.parse<string[]>(csv,{delimiter:",",skipEmptyLines:"greedy"});
 const rows=result.data,header=rows.shift(),outcome=plan.outcomeVariable,group=plan.predictorVariables[0];
 if(result.errors.length||!header||header.length!==2||new Set(header).size!==2||!header.includes(outcome)||!header.includes(group)||[outcome,group].some(x=>["__proto__","constructor","prototype"].includes(x))||rows.length<4||rows.length>1000)return fail("CSV requires exactly the two mapped columns and 4–1000 rows, without parse errors.","INVALID_OPERATION_REQUEST");
 const records=rows.map(row=>{
 const raw=row[header.indexOf(outcome)]?.trim(),label=row[header.indexOf(group)]?.trim();
 if(row.length!==2||!raw||!label||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(raw)||!Number.isFinite(Number(raw))||Math.abs(Number(raw))>1e12||label.length>80||/^[=+@-]/.test(label))return fail("All rows must contain finite bounded numeric values and plain group labels; missing/invalid values require correction.","INVALID_OPERATION_REQUEST");
 return {[outcome]:Number(raw),[group]:label};
 });
 const counts=new Map<unknown,number>();for(const record of records)counts.set(record[group],(counts.get(record[group])||0)+1);
 if(counts.size!==2||[...counts.values()].some(n=>n<2)||new Set(records.map(r=>r[outcome])).size<2)return fail("Exactly two groups and nonconstant observations required.");
 return records;
}
type Receipt={id:string;projectId:string;actorUid:string;actorEmail:string;createdAt:string;filename:string;csv:string;datasetHash:string;plan:AnalysisPlan;planHash:string;dataKind:"Synthetic"|"Researcher-deidentified";sensitivity:unknown;rationale:string;version:string};
async function load(ctx:Context,tx:WorkflowTransaction,id:string){
 const p=await project(ctx,tx),raw=await tx.get(receiptPath(ctx,id));
 if(!obj(raw)||raw.id!==id||raw.projectId!==ctx.projectId||raw.actorUid!==ctx.actor.uid||raw.actorEmail!==ctx.actor.email||typeof raw.csv!=="string"||raw.datasetHash!==sha(raw.csv)||raw.version!==version||!obj(raw.plan)||raw.planHash!==digest(raw.plan))return fail("Immutable dataset/plan receipt missing or invalid.");
 const receipt=raw as unknown as Receipt;
 const expectedId="analysis-"+digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,datasetHash:receipt.datasetHash,planHash:receipt.planHash,dataKind:receipt.dataKind,sensitivity:receipt.sensitivity,filename:receipt.filename,rationale:receipt.rationale}).slice(0,48);
 if(expectedId!==id)return fail("Immutable receipt identity mismatch.");
 if(digest(planFrom(p,receipt.plan.id))!==receipt.planHash||(p.dataSensitivity??null)!==receipt.sensitivity)return fail("Current saved plan or project classification changed; create a new proposal.");
 return {receipt,p};
}
export async function proposeAnalysis(ctx:Context,body:unknown){
 if(!exact(body,["planId","filename","csv","dataKind","confirmedDeidentified","rationale"])||!bounded(body.planId)||!bounded(body.filename)||!String(body.filename).toLowerCase().endsWith(".csv")||typeof body.csv!=="string"||!["Synthetic","Researcher-deidentified"].includes(String(body.dataKind))||body.confirmedDeidentified!==true||!bounded(body.rationale,2000))return fail("CSV, saved plan, explicit deidentification and provenance rationale required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),plan=planFrom(p,body.planId),csv=body.csv as string,rows=parse(csv,plan),datasetHash=sha(csv),planHash=digest(plan);
 const id="analysis-"+digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,datasetHash,planHash,dataKind:body.dataKind,sensitivity:p.dataSensitivity??null,filename:body.filename,rationale:body.rationale}).slice(0,48);
 const receipt:Receipt={id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,createdAt:new Date().toISOString(),filename:body.filename as string,csv,datasetHash,plan,planHash,dataKind:body.dataKind as Receipt["dataKind"],sensitivity:p.dataSensitivity??null,rationale:body.rationale as string,version};
 const previous=await tx.get(receiptPath(ctx,id));
 if(previous){await load(ctx,tx,id);}else tx.create(receiptPath(ctx,id),receipt as unknown as Record<string,unknown>);
 return {status:"proposed",id,datasetHash,planHash,plan,filename:receipt.filename,rowCount:rows.length,dataKind:receipt.dataKind,rationale:receipt.rationale,version,replayed:!!previous};
 });
}
export async function approveAnalysis(ctx:Context,body:unknown){
 if(!exact(body,["id","datasetHash","planHash","confirmedExactInputs","confirmedAssumptions","rationale"])||body.confirmedExactInputs!==true||body.confirmedAssumptions!==true||!bounded(body.rationale,2000))return fail("Explicit exact input and assumptions review required.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.id);
 return requireStore(ctx).transaction(async tx=>{
 const {receipt}=await load(ctx,tx,id);
 if(body.datasetHash!==receipt.datasetHash||body.planHash!==receipt.planHash)return fail("Approval input hashes do not match.");
 const path=receiptPath(ctx,id)+"/decisions/approval",existing=await tx.get(path),revoked=await tx.get(receiptPath(ctx,id)+"/decisions/revocation");
 if(revoked)return fail("Approval was revoked; use a separately revised proposal.");
 if(existing){if(!validApproval(existing,receipt)||!obj(existing)||existing.rationale!==body.rationale)return fail("Approval already recorded with different inputs or rationale.","OPERATION_IDENTITY_CONFLICT");return {status:"approved",id,approval:existing,replayed:true};}
 const approval={id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,datasetHash:receipt.datasetHash,planHash:receipt.planHash,approvedAt:new Date().toISOString(),rationale:body.rationale,confirmedExactInputs:true,confirmedAssumptions:true};
 tx.create(path,approval);return {status:"approved",id,approval,replayed:false};
 });
}
function validApproval(v:unknown,r:Receipt){return obj(v)&&v.id===r.id&&v.projectId===r.projectId&&v.actorUid===r.actorUid&&v.actorEmail===r.actorEmail&&v.datasetHash===r.datasetHash&&v.planHash===r.planHash&&v.confirmedExactInputs===true&&v.confirmedAssumptions===true&&bounded(v.approvedAt)&&bounded(v.rationale,2000);}
const noNonfinite=(v:unknown):boolean=>typeof v==="number"?Number.isFinite(v):Array.isArray(v)?v.every(noNonfinite):obj(v)?Object.values(v).every(noNonfinite):true;
export async function executeAnalysis(ctx:Context,body:unknown){
 if(!exact(body,["id"]))return fail("Only receipt ID accepted.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.id);
 return requireStore(ctx).transaction(async tx=>{
 const {receipt:r}=await load(ctx,tx,id),base=receiptPath(ctx,id);
 const approval=await tx.get(base+"/decisions/approval"),revocation=await tx.get(base+"/decisions/revocation"),old=await tx.get(base+"/decisions/result");
 if(!validApproval(approval,r)||revocation)return fail("Current explicit approval required.");
 if(old){if(!obj(old)||old.resultHash!==digest(old.result))return fail("Stored output digest mismatch.");return {status:obj(old.result)&&old.result.status==="Failed"?"failed":"completed",id,result:old.result,resultHash:old.resultHash,replayed:true};}
 const rows=parse(r.csv,r.plan);
 const ds:DatasetRecord={id:r.id,filename:r.filename,fileHash:r.datasetHash,version:1,uploadDate:r.createdAt,recordCount:rows.length,variableCount:2,variables:[],missingnessPercent:0,isAnonymizedConfirmed:true,state:"Approved for Analysis",rawPreview:rows};
 const output=executeRegisteredAnalysisMethod(r.plan.statisticalMethod,{dataset:ds,plan:{...r.plan,status:"Approved",state:"Approved"},alpha:r.plan.significanceThreshold});
 if(output.executionStatus!=="Completed"||!noNonfinite(output.numericResults)||!noNonfinite(output.pValues)||!noNonfinite(output.effectSizes)){
 const result={status:"Failed",reason:output.summaryText.slice(0,2000),datasetHash:r.datasetHash,planHash:r.planHash,version,limitations:["No scientific finding or manuscript approval."]};
 const resultHash=digest(result);tx.create(base+"/decisions/result",{result,resultHash});return {status:"failed",id,result,resultHash,replayed:false};
 }
 const result={status:"Completed",datasetHash:r.datasetHash,planHash:r.planHash,engineVersion:version,method:"Welch independent-samples t-test",parameters:{outcome:r.plan.outcomeVariable,group:r.plan.predictorVariables[0],alpha:0.05,missing:"reject missing rows"},numericResults:output.numericResults,pValues:output.pValues,effectSizes:output.effectSizes,assumptionChecks:output.assumptionChecks,methodNotation:output.code||"",methodNotationMeaning:"Method-call notation for traceability, not standalone executable code.",dataKind:r.dataKind,rawObservationCount:rows.length,limitations:["Deterministic local execution, not an independent replication.","Confidence interval in existing engine is a normal approximation, not small-sample Welch t interval.","Independence and distribution assumptions require researcher assessment; execution is not scientific approval."],software:process.version};
 const resultHash=digest(result);tx.create(base+"/decisions/result",{result,resultHash});return {status:"completed",id,result,resultHash,replayed:false};
 });
}
export async function inspectAnalysis(ctx:Context,body:unknown){
 if(!exact(body,["id"]))return fail("Receipt ID required.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.id);return requireStore(ctx).transaction(async tx=>{
 const {receipt:r}=await load(ctx,tx,id),base=receiptPath(ctx,id);
 const approval=await tx.get(base+"/decisions/approval"),revocation=await tx.get(base+"/decisions/revocation"),stored=await tx.get(base+"/decisions/result"),review=await tx.get(base+"/decisions/review");
 if(stored&&(!obj(stored)||stored.resultHash!==digest(stored.result)))return fail("Stored result digest mismatch.");
 return {status:"ok",id,proposal:{id,datasetHash:r.datasetHash,planHash:r.planHash,plan:r.plan,filename:r.filename,dataKind:r.dataKind,rationale:r.rationale,version:r.version,rowCount:parse(r.csv,r.plan).length},approval:validApproval(approval,r)?approval:null,revocation,stored,review};
 });
}
export async function reviewAnalysis(ctx:Context,body:unknown){
 if(!exact(body,["id","resultHash","confirmedReviewed","decision","rationale"])||body.confirmedReviewed!==true||!["Reviewed","Hold"].includes(String(body.decision))||!bounded(body.rationale,2000))return fail("Explicit output review required.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.id);return requireStore(ctx).transaction(async tx=>{
 const {receipt:r}=await load(ctx,tx,id),base=receiptPath(ctx,id);
 const approval=await tx.get(base+"/decisions/approval"),revocation=await tx.get(base+"/decisions/revocation"),stored=await tx.get(base+"/decisions/result"),existing=await tx.get(base+"/decisions/review");
 if(!validApproval(approval,r)||revocation||!obj(stored)||!obj(stored.result)||stored.resultHash!==digest(stored.result)||body.resultHash!==stored.resultHash||stored.result.status!=="Completed")return fail("Current completed exact result required for review.");
 if(existing)return fail("Result review already recorded.","OPERATION_IDENTITY_CONFLICT");
 const review={id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,reviewedAt:new Date().toISOString(),resultHash:stored.resultHash,decision:body.decision,rationale:body.rationale,manuscriptApproved:false};
 tx.create(base+"/decisions/review",review);return {status:"reviewed",id,review};
 });
}
export async function revokeAnalysis(ctx:Context,body:unknown){
 if(!exact(body,["id","rationale"])||!bounded(body.rationale,2000))return fail("Revocation rationale required.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.id);return requireStore(ctx).transaction(async tx=>{
 await project(ctx,tx);const base=receiptPath(ctx,id),raw=await tx.get(base),a=await tx.get(base+"/decisions/approval"),existing=await tx.get(base+"/decisions/revocation");
 if(!obj(raw)||raw.projectId!==ctx.projectId||raw.actorUid!==ctx.actor.uid||!obj(a))return fail("Approval unavailable.");
 if(existing)return {status:"revoked",id};
 tx.create(base+"/decisions/revocation",{id,projectId:ctx.projectId,actorUid:ctx.actor.uid,revokedAt:new Date().toISOString(),rationale:body.rationale});return {status:"revoked",id};
 });
}
