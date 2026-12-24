import {buildReportedUnitDeclaration,reportedUnitSummary,type UnitDeclaration} from "../lib/governedMeasurementUnits";
import {isEmpiricalResultsSection} from "../lib/governedScientificText";
import {readPublicationDraftHead,setPublicationDraftHead} from "./publicationDraftHeads";
import {structuralDraftChecks,persistStructuralCritique} from "./governedDraftCritique";
import {createHash} from "node:crypto";
import Papa from "papaparse";
import type {AnalysisPlan,ProjectState} from "../types";
import {resolveAnalysisMethod} from "../lib/statsEngine";
import {digestWorkflowPayload as digest, WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowTransaction,type WorkflowActorContext} from "./durableWorkflowOrchestrator";
import {bootstrapIndependentMeans,validateBootstrapSettings,welchExact,BOOTSTRAP_METHOD,BOOTSTRAP_VERSION,WELCH_VERSION,PAIRED_METHOD,PAIRED_VERSION,ANOVA_METHOD,ANOVA_VERSION,pairedExact,anovaExact,MANN_WHITNEY_METHOD,MANN_WHITNEY_VERSION,WILCOXON_METHOD,WILCOXON_VERSION,KRUSKAL_METHOD,KRUSKAL_VERSION,mannWhitneyGoverned,wilcoxonGoverned,kruskalWallisGoverned,REPEATED_METHOD,REPEATED_VERSION,repeatedMeasuresGG,LINEAR_METHOD,LINEAR_VERSION,linearRegressionGoverned,LOGISTIC_METHOD,LOGISTIC_VERSION,logisticRegressionGoverned} from "../lib/governedStatistics";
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
const LEGACY_VERSION="welch-local-v1/TehqIQ_Comparison_Engine-1.0.0";
const methodId=(plan:AnalysisPlan)=>plan.statisticalMethod===BOOTSTRAP_METHOD?BOOTSTRAP_METHOD:typeof plan.statisticalMethod==="string"?resolveAnalysisMethod(plan.statisticalMethod)?.id:undefined;
const methodVersion=(plan:AnalysisPlan)=>methodId(plan)===BOOTSTRAP_METHOD?BOOTSTRAP_VERSION:methodId(plan)===PAIRED_METHOD?PAIRED_VERSION:methodId(plan)===ANOVA_METHOD?ANOVA_VERSION:methodId(plan)===MANN_WHITNEY_METHOD?MANN_WHITNEY_VERSION:methodId(plan)===WILCOXON_METHOD?WILCOXON_VERSION:methodId(plan)===KRUSKAL_METHOD?KRUSKAL_VERSION:methodId(plan)===REPEATED_METHOD?REPEATED_VERSION:methodId(plan)===LINEAR_METHOD?LINEAR_VERSION:methodId(plan)===LOGISTIC_METHOD?LOGISTIC_VERSION:methodId(plan)==="independent-t"?WELCH_VERSION:fail("Unsupported governed algorithm version.");
async function project(ctx:Context,tx:WorkflowTransaction){
 const p=await tx.get("projects/"+ctx.projectId);
 if(!obj(p)||p.id!==ctx.projectId||ctx.actor.role!=="Owner"||p.ownerUid!==ctx.actor.uid||!obj(p.members)||p.members[ctx.actor.uid]!=="Owner"||!ctx.actor.email) return fail("Project owner required.","UNAUTHORIZED_SCOPE");
 if(p.isDemoProject===true||p.submissionState==="Submission Ready")return fail("Non-demo current draft project required.");
 if(!validateTrustedTransitionIntegrity(p as unknown as ProjectState).valid)return fail("Project integrity check failed.");
 if(p.projectType==="Systematic review")return fail("Systematic review uses included reports and evidence; no participant-level empirical dataset required.");
 if(p.projectType==="Original qualitative research")return fail("Qualitative-only project cannot use the numerical analysis workflow; use governed qualitative coding.");
 return p;
}
function planFrom(p:Record<string,unknown>,id:unknown){
 const plans=Array.isArray(p.analysisPlans)?p.analysisPlans.filter(x=>x?.id===id):[];
 if(plans.length!==1)return fail("Exact persisted analysis plan not found.");
 const plan=plans[0] as AnalysisPlan;
 if(plan.researchQuestionSnapshot!==undefined){
 const q=Array.isArray(p.researchQuestions)?p.researchQuestions.filter(x=>x?.id===plan.researchQuestionId):[],snapshot=plan.researchQuestionSnapshot;
 if(q.length!==1||!obj(snapshot)||!exact(snapshot,["question","approvalDate","approvedByUid"])||q[0].isApproved!==true||q[0].isDemo||q[0].isSynthetic||!bounded(q[0].question,10000)||!bounded(q[0].approvalDate)||q[0].approvedByUid!==p.ownerUid||snapshot.question!==q[0].question||snapshot.approvalDate!==q[0].approvalDate||snapshot.approvedByUid!==q[0].approvedByUid)return fail("The selected approved research question changed or is not owner-approved. Create a new linked plan.");
 }
 const bootstrap=methodId(plan)===BOOTSTRAP_METHOD,repeated=methodId(plan)===REPEATED_METHOD;
 if((bootstrap?!validateBootstrapSettings(plan.bootstrapSimulation):!["independent-t",PAIRED_METHOD,ANOVA_METHOD,MANN_WHITNEY_METHOD,WILCOXON_METHOD,KRUSKAL_METHOD,REPEATED_METHOD,LINEAR_METHOD,LOGISTIC_METHOD].includes(methodId(plan)||"")||plan.bootstrapSimulation!==undefined)||!bounded(plan.outcomeVariable,80)||!Array.isArray(plan.predictorVariables)||(repeated?(plan.predictorVariables.length<2||plan.predictorVariables.length>11):plan.predictorVariables.length!==1)||plan.predictorVariables.some(x=>!bounded(x,80))||new Set([plan.outcomeVariable,...plan.predictorVariables]).size!==1+plan.predictorVariables.length||plan.covariates?.length||plan.significanceThreshold!==0.05||!["complete cases","complete case","complete case analysis"].includes(String(plan.missingDataStrategy).trim().toLowerCase()))return fail("Only governed Welch, paired t, one-way ANOVA, Mann–Whitney, Wilcoxon signed-rank, Kruskal–Wallis, repeated-measures GG simple linear/logistic regression or seeded bootstrap methods supported; one outcome and one group/matched measurement, or 3–12 repeated condition columns, alpha 0.05, complete cases. Bootstrap requires uint32 seed and 100–5000 replicates.");
 return plan;
}
function parse(csv:string,plan:AnalysisPlan){
 if(Buffer.byteLength(csv,"utf8")>64*1024||csv.includes("\0"))return fail("CSV must be bounded UTF-8 (64 KiB).","INVALID_OPERATION_REQUEST");
 const result=Papa.parse<string[]>(csv,{delimiter:",",skipEmptyLines:"greedy"});
 const rows=result.data,header=rows.shift(),outcome=plan.outcomeVariable,group=plan.predictorVariables[0],method=methodId(plan),paired=method===PAIRED_METHOD||method===WILCOXON_METHOD,anova=method===ANOVA_METHOD,kruskal=method===KRUSKAL_METHOD,linear=method===LINEAR_METHOD,logistic=method===LOGISTIC_METHOD;
 if(method===REPEATED_METHOD){
  const columns=[outcome,...plan.predictorVariables],min=columns.length+1;
  if(result.errors.length||!header||columns.length<3||columns.length>12||new Set(columns).size!==columns.length||columns.some(x=>["__proto__","constructor","prototype"].includes(x))||header.length!==columns.length||new Set(header).size!==header.length||columns.some(x=>!header.includes(x))||rows.length<min||rows.length>1000)return fail("Repeated measures requires exactly 3–12 named distinct condition columns and k+1 to 1000 complete matched subject rows.","INVALID_OPERATION_REQUEST");
  return rows.map(row=>{if(row.length!==columns.length)return fail("Every repeated-measures row must contain all matched conditions.","INVALID_OPERATION_REQUEST");return Object.fromEntries(columns.map(c=>{const v=row[header.indexOf(c)]?.trim();if(!v||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(v)||!Number.isFinite(Number(v))||Math.abs(Number(v))>1e12)return fail("Repeated-measures conditions require finite bounded numeric values; no missing/unmatched rows.","INVALID_OPERATION_REQUEST");return [c,Number(v)];}));});
 }
 const minRows=logistic?8:paired?2:kruskal?15:anova?6:4;
 if(result.errors.length||!header||header.length!==2||new Set(header).size!==2||!header.includes(outcome)||!header.includes(group)||[outcome,group].some(x=>["__proto__","constructor","prototype"].includes(x))||rows.length<minRows||rows.length>1000)return fail("CSV requires exactly two mapped columns, "+minRows+"–1000 rows and no parse errors.","INVALID_OPERATION_REQUEST");
 const validNumber=(v:string|undefined)=>!!v&&/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(v)&&Number.isFinite(Number(v))&&Math.abs(Number(v))<=1e12;
 const records=rows.map(row=>{
 const raw=row[header.indexOf(outcome)]?.trim(),label=row[header.indexOf(group)]?.trim();
 if(row.length!==2||!validNumber(raw)||!label||((paired||linear||logistic)?!validNumber(label):label.length>80||/^[=+@-]/.test(label)))return fail(paired?"Each matched row requires two finite bounded numeric measurements; no missing or unmatched values.":"All rows must contain finite bounded numeric values and plain group labels; missing/invalid values require correction.","INVALID_OPERATION_REQUEST");
 return {[outcome]:Number(raw),[group]:(paired||linear||logistic)?Number(label):label};
 });
 if(logistic&&records.some(r=>r[outcome]!==0&&r[outcome]!==1))return fail("Binary outcome must be numeric 0 or 1.","INVALID_OPERATION_REQUEST");
 if(!paired&&!linear&&!logistic){
 const counts=new Map<unknown,number>();for(const record of records)counts.set(record[group],(counts.get(record[group])||0)+1);
 if(((anova||kruskal)?(counts.size<3||counts.size>12):counts.size!==2)||[...counts.values()].some(n=>n<(kruskal?5:2))||new Set(records.map(r=>r[outcome])).size<2)return fail(kruskal?"Kruskal–Wallis requires 3–12 groups of at least five each and nonconstant ranks.":anova?"ANOVA requires 3–12 groups, at least two observations each and nonconstant observations.":"Exactly two groups and nonconstant observations required.");
 }
 if(method===BOOTSTRAP_METHOD&&(!validateBootstrapSettings(plan.bootstrapSimulation)||plan.bootstrapSimulation.replicates*records.length>2_000_000))return fail("Bootstrap workload exceeds 2 million draws or invalid settings.");
 return records;
}
type Receipt={id:string;projectId:string;actorUid:string;actorEmail:string;createdAt:string;filename:string;csv:string;datasetHash:string;plan:AnalysisPlan;planHash:string;dataKind:"Synthetic"|"Researcher-deidentified";sensitivity:unknown;rationale:string;version:string;unitDeclaration?:UnitDeclaration;unitDeclarationDigest?:string};
async function load(ctx:Context,tx:WorkflowTransaction,id:string,historyOnly=false){
 const p=await project(ctx,tx),raw=await tx.get(receiptPath(ctx,id));
 if(!obj(raw)||raw.id!==id||raw.projectId!==ctx.projectId||raw.actorUid!==ctx.actor.uid||raw.actorEmail!==ctx.actor.email||typeof raw.csv!=="string"||raw.datasetHash!==sha(raw.csv)||typeof raw.version!=="string"||!obj(raw.plan)||raw.planHash!==digest(raw.plan))return fail("Immutable dataset/plan receipt missing or invalid.");
 const receipt=raw as unknown as Receipt;
 if(receipt.version!==LEGACY_VERSION&&receipt.version!==methodVersion(receipt.plan))return fail("Unsupported receipt algorithm version.");
 if(receipt.unitDeclaration!==undefined||receipt.unitDeclarationDigest!==undefined){
  if(receipt.version===LEGACY_VERSION||!receipt.unitDeclaration||typeof receipt.unitDeclarationDigest!=="string")return fail("Immutable reported unit receipt incomplete.");
  let expected:UnitDeclaration;try{expected=buildReportedUnitDeclaration(receipt.plan,methodId(receipt.plan),receipt.unitDeclaration.columns);}catch{return fail("Immutable reported unit declaration invalid.");}
  if(digest(expected)!==receipt.unitDeclarationDigest||digest(receipt.unitDeclaration)!==receipt.unitDeclarationDigest)return fail("Immutable reported unit declaration digest mismatch.");
 }
 const expectedId="analysis-"+digest({...(receipt.version===LEGACY_VERSION?{}:{version:receipt.version}),projectId:ctx.projectId,actorUid:ctx.actor.uid,datasetHash:receipt.datasetHash,planHash:receipt.planHash,dataKind:receipt.dataKind,sensitivity:receipt.sensitivity,filename:receipt.filename,rationale:receipt.rationale,...(receipt.unitDeclarationDigest?{unitDeclarationDigest:receipt.unitDeclarationDigest}:{})}).slice(0,48);
 if(expectedId!==id)return fail("Immutable receipt identity mismatch.");
 let current=false;try{current=digest(planFrom(p,receipt.plan.id))===receipt.planHash&&(p.dataSensitivity??null)===receipt.sensitivity;}catch{/* historical receipt may outlive plan */}
 if(!historyOnly&&(!current||receipt.version===LEGACY_VERSION))return fail("Current saved plan or project classification changed, or legacy algorithm superseded; create a new proposal.");
 return {receipt,p,current:current&&receipt.version!==LEGACY_VERSION};
}
export async function proposeAnalysis(ctx:Context,body:unknown){
 const extended=exact(body,["planId","filename","csv","dataKind","confirmedDeidentified","rationale","measurementUnits","confirmedReportedUnits"]);
 if((!extended&&!exact(body,["planId","filename","csv","dataKind","confirmedDeidentified","rationale"]))||extended&&body.confirmedReportedUnits!==true||!bounded(body.planId)||!bounded(body.filename)||!String(body.filename).toLowerCase().endsWith(".csv")||typeof body.csv!=="string"||!["Synthetic","Researcher-deidentified"].includes(String(body.dataKind))||body.confirmedDeidentified!==true||!bounded(body.rationale,2000))return fail("CSV, saved plan, explicit deidentification and provenance rationale required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),plan=planFrom(p,body.planId),csv=body.csv as string,rows=parse(csv,plan),datasetHash=sha(csv),planHash=digest(plan);
 const version=methodVersion(plan);
 let unitDeclaration:UnitDeclaration|undefined;if(extended){try{unitDeclaration=buildReportedUnitDeclaration(plan,methodId(plan),body.measurementUnits);}catch(error){return fail(error instanceof Error?error.message:"Reported units invalid.","INVALID_OPERATION_REQUEST");}}
 const unitFields=unitDeclaration?{unitDeclaration,unitDeclarationDigest:digest(unitDeclaration)}:{};
 const id="analysis-"+digest({version,projectId:ctx.projectId,actorUid:ctx.actor.uid,datasetHash,planHash,dataKind:body.dataKind,sensitivity:p.dataSensitivity??null,filename:body.filename,rationale:body.rationale,...(unitFields.unitDeclarationDigest?{unitDeclarationDigest:unitFields.unitDeclarationDigest}:{})}).slice(0,48);
 const receipt:Receipt={id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,createdAt:new Date().toISOString(),filename:body.filename as string,csv,datasetHash,plan,planHash,dataKind:body.dataKind as Receipt["dataKind"],sensitivity:p.dataSensitivity??null,rationale:body.rationale as string,version,...unitFields};
 const previous=await tx.get(receiptPath(ctx,id));
 if(previous){await load(ctx,tx,id);}else tx.create(receiptPath(ctx,id),receipt as unknown as Record<string,unknown>);
 return {status:"proposed",id,datasetHash,planHash,plan,filename:receipt.filename,rowCount:rows.length,dataKind:receipt.dataKind,rationale:receipt.rationale,version,...unitFields,replayed:!!previous};
 });
}
export async function approveAnalysis(ctx:Context,body:unknown){
 const extended=exact(body,["id","datasetHash","planHash","confirmedExactInputs","confirmedAssumptions","rationale","unitDeclarationDigest","confirmedReportedUnits"]);
 if((!extended&&!exact(body,["id","datasetHash","planHash","confirmedExactInputs","confirmedAssumptions","rationale"]))||extended&&body.confirmedReportedUnits!==true||body.confirmedExactInputs!==true||body.confirmedAssumptions!==true||!bounded(body.rationale,2000))return fail("Explicit exact input and assumptions review required.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.id);
 return requireStore(ctx).transaction(async tx=>{
 const {receipt}=await load(ctx,tx,id);
 if(body.datasetHash!==receipt.datasetHash||body.planHash!==receipt.planHash)return fail("Approval input hashes do not match.");
 if(receipt.unitDeclarationDigest?( !extended||body.unitDeclarationDigest!==receipt.unitDeclarationDigest):extended)return fail("Separate exact reported-unit declaration digest confirmation required.");
 const path=receiptPath(ctx,id)+"/decisions/approval",existing=await tx.get(path),revoked=await tx.get(receiptPath(ctx,id)+"/decisions/revocation");
 if(revoked)return fail("Approval was revoked; use a separately revised proposal.");
 if(existing){if(!validApproval(existing,receipt)||!obj(existing)||existing.rationale!==body.rationale)return fail("Approval already recorded with different inputs or rationale.","OPERATION_IDENTITY_CONFLICT");return {status:"approved",id,approval:existing,replayed:true};}
 const approval={id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,datasetHash:receipt.datasetHash,planHash:receipt.planHash,algorithmVersion:receipt.version,approvedAt:new Date().toISOString(),rationale:body.rationale,confirmedExactInputs:true,confirmedAssumptions:true,...(receipt.unitDeclarationDigest?{unitDeclarationDigest:receipt.unitDeclarationDigest,confirmedReportedUnits:true}:{})};
 tx.create(path,approval);return {status:"approved",id,approval,replayed:false};
 });
}
function validApproval(v:unknown,r:Receipt){return obj(v)&&v.id===r.id&&v.projectId===r.projectId&&v.actorUid===r.actorUid&&v.actorEmail===r.actorEmail&&v.datasetHash===r.datasetHash&&v.planHash===r.planHash&&(r.version===LEGACY_VERSION||v.algorithmVersion===r.version)&&v.confirmedExactInputs===true&&v.confirmedAssumptions===true&&(r.unitDeclarationDigest?v.unitDeclarationDigest===r.unitDeclarationDigest&&v.confirmedReportedUnits===true:v.unitDeclarationDigest===undefined&&v.confirmedReportedUnits===undefined)&&bounded(v.approvedAt)&&bounded(v.rationale,2000);}
const noNonfinite=(v:unknown):boolean=>typeof v==="number"?Number.isFinite(v):Array.isArray(v)?v.every(noNonfinite):obj(v)?Object.values(v).every(noNonfinite):true;
function calculateAnalysisResult(r:Receipt):Record<string,unknown>{
 const rows=parse(r.csv,r.plan),outcome=r.plan.outcomeVariable,group=r.plan.predictorVariables[0],method=methodId(r.plan),labels=[...new Set(rows.map(row=>String(row[group])))].sort();
 const a=rows.filter(row=>String(row[group])===labels[0]).map(row=>Number(row[outcome])),b=rows.filter(row=>String(row[group])===labels[1]).map(row=>Number(row[outcome]));
 const common={datasetHash:r.datasetHash,planHash:r.planHash,...(r.unitDeclarationDigest?{unitDeclarationDigest:r.unitDeclarationDigest}:{}),engineVersion:r.version,dataKind:r.dataKind,rawObservationCount:rows.length,software:process.version,...([LINEAR_METHOD,LOGISTIC_METHOD].includes(method||"")?{predictorColumns:[group]}:method===REPEATED_METHOD?{conditionColumns:[outcome,...r.plan.predictorVariables]}:(method===PAIRED_METHOD||method===WILCOXON_METHOD)?{measurement1:outcome,measurement2:group}:(method===ANOVA_METHOD||method===KRUSKAL_METHOD)?{groupVariable:group,groupLabels:labels}:{group1:labels[0],group2:labels[1]})};
 let result:Record<string,unknown>;
 try{
 if(method===BOOTSTRAP_METHOD){
  const settings=r.plan.bootstrapSimulation!;
  const simulation=bootstrapIndependentMeans(a,b,settings);
  result={...common,status:"Completed",method:"Independent-group nonparametric bootstrap difference of means",parameters:{outcome,group,seed:settings.seed,replicates:settings.replicates,interval:"95% percentile (R7)",missing:"reject missing rows",prng:"Mulberry32 uint32 with rejection sampling"},numericResults:simulation.summary,replicateDifferences:simulation.replicateDifferences,outputKind:"Simulated resamples, not new observations",assumptionChecks:[{assumption:"Independent observations within and between groups; representativeness",met:false,note:"Researcher assessment required."}],limitations:["Deterministic Monte Carlo resampling of the exact input groups; same seed reproduces same draws, not independent replication.","Percentile interval estimates uncertainty from the empirical distribution; not an exact confidence guarantee, especially for small samples.","Replicates are simulated differences, not additional collected observations. No p-value, causal conclusion, or manuscript approval."]};
 }else if(method===PAIRED_METHOD){
  const stats=pairedExact(rows.map(row=>Number(row[outcome])),rows.map(row=>Number(row[group])));
  result={...common,status:"Completed",method:"Paired-samples Student-t test",parameters:{firstMeasurement:outcome,secondMeasurement:group,direction:"first minus second",alpha:.05,interval:"95% Student-t interval on paired differences",missing:"reject missing paired rows"},numericResults:stats,pValues:[{test:"Paired-samples Student-t test",pValue:stats.pValue,numericalUnderflow:stats.pValue===0,significant:stats.pValue<.05}],effectSizes:[{metric:"Cohen's dz (signed paired-difference standardization)",value:stats.cohensDz}],assumptionChecks:[{assumption:"Both measurements correspond to the same unit per row; independent pairs",met:false,note:"Researcher assessment required; row alignment alone does not verify identity."},{assumption:"Approximate normality of paired differences",met:false,note:"Researcher assessment required."},{assumption:"Positive paired difference variance",met:true}],limitations:["Deterministic local execution, not independent replication.","Pairs are wide numeric rows; no generated or inferred pair identity. First measurement minus second measurement explicitly recorded.","Difference interval and p-value depend on correct pairing, independent pairs and approximate normality. Cohen's dz is signed, no effect-size CI computed. Zero p-value indicates numerical underflow. No causal or manuscript approval."]};
 }else if(method===ANOVA_METHOD){
  const stats=anovaExact(labels.map(label=>({label,values:rows.filter(row=>String(row[group])===label).map(row=>Number(row[outcome]))})));
  result={...common,status:"Completed",method:"Classical independent-group one-way ANOVA",parameters:{outcome,group,alpha:.05,test:"Omnibus F, no post-hoc comparisons",missing:"reject missing rows"},numericResults:stats,pValues:[{test:"Classical one-way ANOVA",pValue:stats.pValue,numericalUnderflow:stats.pValue===0,significant:stats.pValue<.05}],effectSizes:[{metric:"Eta squared",value:stats.etaSquared},{metric:"Omega squared (unclipped sample estimate)",value:stats.omegaSquared}],assumptionChecks:[{assumption:"Independent observations and groups",met:false,note:"Researcher assessment required."},{assumption:"Approximate within-group normality and equal variances",met:false,note:"Researcher assessment required; positive sample variance does not verify homoscedasticity."},{assumption:"Positive sample variance within every group",met:true}],limitations:["Classical omnibus F-test assumes independent observations, approximate normality and homogeneity of population variance; these are not independently established.","Omnibus significance does not identify differing groups; no post-hoc, multiple comparisons or effect-size confidence intervals computed. Omega squared is an unclipped sample estimate and may be negative. Zero p-value means numerical underflow.","No causal inference, independent replication or manuscript approval."]};
 }else if(method===MANN_WHITNEY_METHOD){
  const stats=mannWhitneyGoverned(a,b);
  result={...common,status:"Completed",method:"Mann–Whitney U test",parameters:{outcome,group,direction:"first sorted group relative to second; ties contribute half",alpha:.05,pMethod:stats.pMethod,missing:"reject missing rows"},numericResults:stats,pValues:[{test:"Mann–Whitney U",pValue:stats.pValue,numericalUnderflow:stats.pValue===0,significant:stats.pValue<.05}],effectSizes:[{metric:"Signed rank-biserial 2U1/(n1*n2)-1",value:stats.rankBiserial},{metric:"Probability of superiority (ties half)",value:stats.probabilityOfSuperiority}],assumptionChecks:[{assumption:"Independent groups and observations, exchangeability under the null",met:false,note:"Researcher assessment required."},{assumption:"Ordinal or numerical outcome and comparable scales",met:false,note:"Researcher assessment required."}],limitations:["Exact conditional label permutation for total N ≤30 including tied midranks; otherwise asymptotic tie/continuity-corrected normal. No simulated permutations or method fallback.","U1 is directional first sorted group relative to second; probability of superiority counts ties as half. Tests distribution/rank differences, not automatically median differences or causality. No effect-size confidence interval or independent replication. Zero p-value denotes numerical underflow."]};
 }else if(method===WILCOXON_METHOD){
  const stats=wilcoxonGoverned(rows.map(row=>Number(row[outcome])),rows.map(row=>Number(row[group])));
  result={...common,status:"Completed",method:"Wilcoxon signed-rank test",parameters:{firstMeasurement:outcome,secondMeasurement:group,direction:"first minus second",alpha:.05,pMethod:stats.pMethod,zeroMethod:"Wilcox (exact zero differences removed)",missing:"reject missing paired rows"},numericResults:stats,pValues:[{test:"Wilcoxon signed-rank",pValue:stats.pValue,numericalUnderflow:stats.pValue===0,significant:stats.pValue<.05}],effectSizes:[{metric:"Signed matched-pairs rank-biserial (R+ - R-)/(R+ + R-)",value:stats.rankBiserial}],assumptionChecks:[{assumption:"Correct same-unit pairing and independent pairs",met:false,note:"Researcher assessment required."},{assumption:"Symmetric distribution of nonzero paired differences under signed-rank interpretation",met:false,note:"Researcher assessment required."}],limitations:["Exact conditional sign permutation for nonzero N ≤30 including tied midranks, otherwise asymptotic tie/continuity-corrected normal; exact zeros omitted (Wilcox convention), no simulated or fallback p.","Numerical equality is used for ties and zeros; no implicit rounding. First minus second signed differences; no effect-size CI, causal inference or independent replication. Zero p-value denotes numerical underflow."]};
 }else if(method===KRUSKAL_METHOD){
  const stats=kruskalWallisGoverned(labels.map(label=>({label,values:rows.filter(row=>String(row[group])===label).map(row=>Number(row[outcome]))})));
  result={...common,status:"Completed",method:"Kruskal–Wallis rank omnibus test",parameters:{outcome,group,alpha:.05,pMethod:stats.pMethod,missing:"reject missing rows",minimumPerGroup:5},numericResults:stats,pValues:[{test:"Kruskal–Wallis",pValue:stats.pValue,numericalUnderflow:stats.pValue===0,significant:stats.pValue<.05}],effectSizes:[{metric:"Unclipped rank-adjusted effect (H-k+1)/(N-k)",value:stats.rankAdjustedEffect}],assumptionChecks:[{assumption:"Independent groups and observations",met:false,note:"Researcher assessment required."},{assumption:"Comparable ordinal/numeric scales and distribution shape for location interpretation",met:false,note:"Researcher assessment required."},{assumption:"At least five observations per group",met:true}],limitations:["Tie-corrected chi-square approximation, not exact permutation. Omnibus rank test, not a specific pairwise or median conclusion without additional assumptions.","Rank-adjusted estimate (H-k+1)/(N-k) can be negative; no clipping, effect-size CI or post-hoc inference. No causality or independent replication. Zero p-value denotes numerical underflow."]};
 }else if(method===REPEATED_METHOD){
  const columns=[outcome,...r.plan.predictorVariables],stats=repeatedMeasuresGG(rows.map(row=>columns.map(c=>Number(row[c]))),columns);
  result={...common,status:"Completed",method:"One-factor repeated-measures ANOVA with Greenhouse–Geisser correction",parameters:{conditionColumns:columns,alpha:.05,design:"Wide repeated condition columns; same subject/unit within each complete row",sphericity:"Not independently verified; Greenhouse–Geisser correction always applied",covariance:"Orthonormal Helmert contrast covariance; full-rank Cholesky relative pivot threshold 1e-10",missing:"reject missing matched rows"},numericResults:{...stats,contrastCovariance:stats.contrastCovariance.map((values,row)=>({row,values}))},pValues:[{test:"Greenhouse–Geisser corrected omnibus F",pValue:stats.pValue,numericalUnderflow:stats.pValue===0,significant:stats.pValue<.05}],effectSizes:[{metric:"Partial eta squared SS_condition/(SS_condition+SS_error)",value:stats.partialEtaSquared}],assumptionChecks:[{assumption:"All condition values in each row refer to same subject/unit; independent subjects",met:false,note:"Researcher assessment required; row alignment does not prove subject identity."},{assumption:"Approximate normality of within-subject residual/contrast values",met:false,note:"Researcher assessment required."},{assumption:"Sphericity",met:false,note:"Not independently tested or certified. Greenhouse–Geisser correction always applied."},{assumption:"Full-rank positive definite Helmert contrast covariance and positive residual variance",met:true,note:"Bounded Cholesky pivot check and residual variance validated; no jitter or fallback."}],limitations:["One-factor balanced within-subject omnibus F, no between-subject factor, missing-data imputation or mixed model. Greenhouse–Geisser corrected degrees of freedom and p are ALWAYS reported; sphericity not independently verified or assumed.","The corrected F probability is approximate and relies on correctly matched independent subjects and residual assumptions. Partial eta squared uses condition and error sums of squares; no effect-size interval, pairwise/post-hoc inference, causal conclusion or independent replication. Zero p indicates numerical underflow."]};
 }else if(method===LINEAR_METHOD){
  const stats=linearRegressionGoverned(rows.map(row=>Number(row[outcome])),rows.map(row=>Number(row[group])));
  result={...common,status:"Completed",method:"Simple ordinary least squares linear regression",parameters:{outcome,predictor:group,intercept:"included",alpha:.05,interval:"95% Student-t coefficient intervals",missing:"reject missing rows",algorithm:"Centered orthogonal two-column decomposition"},numericResults:stats,pValues:Object.entries(stats.coefficients).map(([term,c])=>({test:term,pValue:c.pValue,numericalUnderflow:c.pValue===0,significant:c.pValue<.05})),effectSizes:[{metric:"Unadjusted in-sample R squared",value:stats.rSquared}],assumptionChecks:[{assumption:"Independent observations, linear conditional mean, homoscedastic errors and approximately normal residuals for finite-sample intervals",met:false,note:"Researcher assessment required; no automated diagnostic claim."},{assumption:"Nonconstant numeric predictor/outcome, positive residual variance and finite model outputs",met:true}],limitations:["Simple intercept model with exactly one numeric predictor. Classical standard errors require independent homoscedastic errors; finite-sample t intervals require approximately normal errors. No automated residual diagnostic, multivariable adjustment, robust SE, prediction validation, causal conclusion or independent replication. R squared is in-sample only. Zero p-value indicates numerical underflow."]};
 }else if(method===LOGISTIC_METHOD){
  const stats=logisticRegressionGoverned(rows.map(row=>Number(row[outcome])),rows.map(row=>Number(row[group])));
  result={...common,status:"Completed",method:"Simple binary logistic regression (unpenalized Bernoulli MLE)",parameters:{outcome,predictor:group,intercept:"included",event:"1",nonEvent:"0",alpha:.05,interval:"95% asymptotic Wald coefficient and representable OR intervals",missing:"reject missing rows",algorithm:"Centered/scaled Newton MLE with backtracking and separation guards"},numericResults:stats,pValues:Object.entries(stats.coefficients).map(([term,c])=>({test:term,pValue:c.pValue,numericalUnderflow:c.pValue===0,significant:c.pValue<.05})),effectSizes:stats.coefficients.slope.oddsRatio===null?[]:[{metric:"In-sample conditional odds ratio per one predictor unit",value:stats.coefficients.slope.oddsRatio}],assumptionChecks:[{assumption:"Independent observations, correctly specified linear log-odds and adequate sample size for Wald approximation",met:false,note:"Researcher assessment required, not automatically certified."},{assumption:"Both numeric classes present, overlap, finite identifiable information and converged numerical fit",met:true}],limitations:["Exactly one numeric predictor, intercept included; no penalty, regularization or fallback. Wald intervals and probabilities are asymptotic, not exact, and may be unreliable in small samples. Null odds-ratio fields indicate numerical under/overflow, not a zero effect. McFadden pseudo-R squared is an in-sample likelihood measure, not variance explained. No automated diagnostics, clinical prediction, causal interpretation or independent replication."]};
 }else if(method==="independent-t"){
  const stats=welchExact(a,b);
  result={...common,status:"Completed",method:"Welch independent-samples t-test",parameters:{outcome,group,alpha:.05,interval:"95% Student-t with Welch–Satterthwaite degrees of freedom",missing:"reject missing rows"},numericResults:stats,pValues:[{test:"Welch independent-samples t-test",pValue:stats.pValue,numericalUnderflow:stats.pValue===0,significant:stats.pValue<.05}],assumptionChecks:[{assumption:"Independent observations",met:false,note:"Researcher assessment required."},{assumption:"Approximate normality",met:false,note:"Researcher assessment required."},{assumption:"Positive variance in each group",met:stats.variance1>0&&stats.variance2>0}],limitations:["Deterministic local execution, not an independent replication.","Student-t critical value computed from numerical incomplete beta with fractional Welch degrees of freedom; interval relies on Welch assumptions and is approximate for unequal variances. A displayed zero p-value means numerical underflow, not exact probability zero.","Independence and distribution assumptions require researcher assessment; execution is not scientific approval."]};
 }
 else throw Error("Unsupported governed method, no fallback execution.");
 if(!noNonfinite(result)||Buffer.byteLength(JSON.stringify(result),"utf8")>600_000)throw Error("Result outside bounded valid storage.");
 }catch(error){result={...common,status:"Failed",reason:error instanceof Error?error.message.slice(0,1000):"Local computation failed safely.",limitations:["No scientific finding or manuscript approval."]};}
 return result;
}
export async function executeAnalysis(ctx:Context,body:unknown){
 if(!exact(body,["id"]))return fail("Only receipt ID accepted.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.id);
 return requireStore(ctx).transaction(async tx=>{
 const {receipt:r}=await load(ctx,tx,id),base=receiptPath(ctx,id);
 const approval=await tx.get(base+"/decisions/approval"),revocation=await tx.get(base+"/decisions/revocation"),old=await tx.get(base+"/decisions/result");
 if(!validApproval(approval,r)||revocation)return fail("Current explicit approval required.");
 if(old){if(!obj(old)||old.resultHash!==digest(old.result))return fail("Stored output digest mismatch.");return {status:obj(old.result)&&old.result.status==="Failed"?"failed":"completed",id,result:old.result,resultHash:old.resultHash,replayed:true};}
 const result=calculateAnalysisResult(r);
 const resultHash=digest(result);tx.create(base+"/decisions/result",{result,resultHash});return {status:result.status==="Completed"?"completed":"failed",id,result,resultHash,replayed:false};
 });
}
export async function inspectAnalysis(ctx:Context,body:unknown){
 if(!exact(body,["id"]))return fail("Receipt ID required.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.id);return requireStore(ctx).transaction(async tx=>{
 const {receipt:r,current}=await load(ctx,tx,id,true),base=receiptPath(ctx,id);
 const approval=await tx.get(base+"/decisions/approval"),revocation=await tx.get(base+"/decisions/revocation"),stored=await tx.get(base+"/decisions/result"),review=await tx.get(base+"/decisions/review");
 if(stored&&(!obj(stored)||stored.resultHash!==digest(stored.result)))return fail("Stored result digest mismatch.");
 return {status:"ok",id,current,proposal:{id,datasetHash:r.datasetHash,planHash:r.planHash,plan:r.plan,filename:r.filename,dataKind:r.dataKind,rationale:r.rationale,version:r.version,rowCount:parse(r.csv,r.plan).length,...(r.unitDeclaration?{unitDeclaration:r.unitDeclaration,unitDeclarationDigest:r.unitDeclarationDigest}:{})},approval:validApproval(approval,r)?approval:null,revocation,stored,review};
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

// R05b: exact result-to-manuscript evidence, independent of general project arrays.
const resultDraftIdPattern=/^resultdraft-[a-f0-9]{48}$/;
const resultApprovalIdPattern=/^resultapproval-[a-f0-9]{48}$/;
const shaPattern=/^[a-f0-9]{64}$/;
const analysisRoot=(ctx:Context)=>"workflowOrchestrationProjects/"+digest(ctx.projectId);
const resultApprovalPath=(ctx:Context,id:string)=>analysisRoot(ctx)+"/resultManuscriptApprovals/"+id;
const resultDraftPath=(ctx:Context,id:string)=>analysisRoot(ctx)+"/resultManuscriptDrafts/"+id;
const resultDraftReviewPath=(ctx:Context,id:string)=>analysisRoot(ctx)+"/resultManuscriptDraftReviews/"+id;
const resultWordingVersion="exact-results-wording-v1";
const resultDraftVersion="exact-results-draft-v1";
const numeric=(v:unknown,name:string):number=>typeof v==="number"&&Number.isFinite(v)?v:fail("Missing or invalid exact numerical result: "+name);
const display=(x:number)=>String(x); // shortest round-trip numeric form; no invented precision or rounding.
const requiredRationale=(v:unknown)=>typeof v==="string"&&v.trim().length>=8&&v.length<=2000;
async function exactReviewedAnalysis(ctx:Context,tx:WorkflowTransaction,id:string){
 const {receipt:r,p}=await load(ctx,tx,id),base=receiptPath(ctx,id);
 const approval=await tx.get(base+"/decisions/approval"),revocation=await tx.get(base+"/decisions/revocation"),stored=await tx.get(base+"/decisions/result"),review=await tx.get(base+"/decisions/review");
 if(!validApproval(approval,r)||revocation||!obj(stored)||!obj(stored.result)||stored.result.status!=="Completed"||stored.resultHash!==digest(stored.result)||!obj(review)||review.id!==id||review.projectId!==ctx.projectId||review.actorUid!==ctx.actor.uid||review.actorEmail!==ctx.actor.email||review.resultHash!==stored.resultHash||review.decision!=="Reviewed"||review.manuscriptApproved!==false||!bounded(review.reviewedAt)||!bounded(review.rationale,2000))return fail("Exact current completed analysis, nonrevoked approval, and separate Reviewed decision required.");
 // Independently reproduce numerical output including all raw replicate values and exact software/limits.
 // No independent scientific replication is claimed: this is deterministic verification of the same data and seed.
 const recalculated=calculateAnalysisResult(r);
 if(recalculated.status!=="Completed"||digest(recalculated)!==stored.resultHash)return fail("Stored result differs from deterministic re-execution of the exact approved dataset, plan and algorithm.");
 return {r,p,result:stored.result,resultHash:stored.resultHash as string,reviewDigest:digest(review),inputApprovalDigest:digest(approval)};
}
function exactResultWording(binding:Awaited<ReturnType<typeof exactReviewedAnalysis>>){
 const {r,result}=binding;
 if(!obj(result.numericResults)||!Array.isArray(result.limitations)||!result.limitations.every(x=>typeof x==="string")||result.dataKind!==r.dataKind||result.engineVersion!==r.version||result.datasetHash!==r.datasetHash||result.planHash!==r.planHash||!obj(result.parameters)||([WELCH_VERSION,BOOTSTRAP_VERSION,MANN_WHITNEY_VERSION].includes(r.version)&&(!bounded(result.group1,80)||!bounded(result.group2,80))))return fail("Exact result metadata invalid.");
 const n=result.numericResults,group1=String(result.group1),group2=String(result.group2);
 const label=r.dataKind==="Synthetic"?"Synthetic input fixture only; no real observations or measured effect are claimed.":"Researcher-deidentified supplied observations; measurement provenance is researcher reported, not independently verified.";
 const wording:string[]=[label+(r.unitDeclaration?" Researcher-reported original measurement unit labels (not independently verified): "+reportedUnitSummary(r.unitDeclaration)+". No unit conversion performed.":"")];
 if(r.version===WELCH_VERSION){
  const mean1=numeric(n.mean1,"mean1"),mean2=numeric(n.mean2,"mean2"),n1=numeric(n.n1,"n1"),n2=numeric(n.n2,"n2"),diff=numeric(n.meanDifference,"meanDifference"),t=numeric(n.t,"t"),df=numeric(n.df,"df"),p=numeric(n.pValue,"pValue"),lo=numeric(n.ciLower,"ciLower"),hi=numeric(n.ciUpper,"ciUpper");
  if(p<0||p>1||lo>hi||df<1||n1<2||n2<2)return fail("Invalid stored Welch numeric limits.");
  wording.push(`For the supplied outcome ${r.plan.outcomeVariable}, group ${JSON.stringify(group1)} had n=${display(n1)} and mean=${display(mean1)}, and group ${JSON.stringify(group2)} had n=${display(n2)} and mean=${display(mean2)}.`);
  wording.push(`The local Welch independent-samples comparison (first minus second group) returned mean difference=${display(diff)}, t=${display(t)}, degrees of freedom=${display(df)}, and ${p===0?"a two-sided p-value below numerical representation (underflow; not exact zero)":`two-sided p=${display(p)}`}. The recorded 95% Student-t interval was [${display(lo)}, ${display(hi)}].`);
  wording.push("The interval and probability rely on Welch assumptions; no causal conclusion, independent replication, or verification of independence or distribution assumptions is claimed.");
 }else if(r.version===PAIRED_VERSION){
  if(result.measurement1!==r.plan.outcomeVariable||result.measurement2!==r.plan.predictorVariables[0])return fail("Exact paired measurement direction invalid.");
  const count=numeric(n.nPairs,"nPairs"),m1=numeric(n.mean1,"mean1"),m2=numeric(n.mean2,"mean2"),diff=numeric(n.meanDifference,"meanDifference"),t=numeric(n.t,"t"),df=numeric(n.df,"df"),p=numeric(n.pValue,"pValue"),lo=numeric(n.ciLower,"ciLower"),hi=numeric(n.ciUpper,"ciUpper"),dz=numeric(n.cohensDz,"cohensDz");
  if(count<2||df!==count-1||p<0||p>1||lo>hi)return fail("Invalid paired t result limits.");
  wording.push(`For ${display(count)} supplied complete matched rows, first measurement ${JSON.stringify(result.measurement1)} had mean=${display(m1)} and second measurement ${JSON.stringify(result.measurement2)} had mean=${display(m2)}.`);
  wording.push(`The paired-samples Student-t comparison (first minus second measurement) returned mean difference=${display(diff)}, t=${display(t)}, degrees of freedom=${display(df)}, ${p===0?"two-sided p-value below numerical representation":`two-sided p=${display(p)}`}, 95% Student-t interval [${display(lo)}, ${display(hi)}], and signed Cohen's dz=${display(dz)}.`);
  wording.push("Correct pairing, independent pairs and approximate normality of differences require researcher assessment. No effect-size interval, causal conclusion or independent replication is claimed.");
 }else if(r.version===ANOVA_VERSION){
  if(result.groupVariable!==r.plan.predictorVariables[0]||!Array.isArray(n.groups)||n.groups.length<3||!n.groups.every(g=>obj(g)&&bounded(g.label,80)))return fail("Exact ANOVA group provenance invalid.");
  const count=numeric(n.totalCount,"totalCount"),k=numeric(n.groupCount,"groupCount"),f=numeric(n.f,"f"),d1=numeric(n.dfBetween,"dfBetween"),d2=numeric(n.dfWithin,"dfWithin"),p=numeric(n.pValue,"pValue"),eta=numeric(n.etaSquared,"etaSquared"),omega=numeric(n.omegaSquared,"omegaSquared");
  if(k!==n.groups.length||d1!==k-1||d2!==count-k||d2<1||p<0||p>1||f<0||eta<0||eta>1)return fail("Invalid ANOVA numeric limits.");
  wording.push("Supplied group descriptives for "+r.plan.outcomeVariable+": "+n.groups.map(g=>JSON.stringify(g.label)+" n="+display(numeric(g.n,"n"))+", mean="+display(numeric(g.mean,"mean"))+", sample variance="+display(numeric(g.variance,"variance"))).join("; ")+".");
  wording.push(`The classical one-way omnibus ANOVA returned F(${display(d1)}, ${display(d2)})=${display(f)}, ${p===0?"upper-tail p-value below numerical representation":`p=${display(p)}`}, eta squared=${display(eta)}, and unclipped omega squared=${display(omega)}.`);
  wording.push("Independence, normality and homogeneity of population variance require researcher assessment. The omnibus test does not identify specific differing groups; no post-hoc test, effect-size interval, causal conclusion or independent replication is claimed.");
 }else if(r.version===MANN_WHITNEY_VERSION){
  const n1=numeric(n.n1,"n1"),n2=numeric(n.n2,"n2"),u=numeric(n.u1,"u1"),p=numeric(n.pValue,"pValue"),effect=numeric(n.rankBiserial,"rankBiserial"),prob=numeric(n.probabilityOfSuperiority,"probabilityOfSuperiority");
  if(n1<2||n2<2||p<0||p>1||u<0||u>n1*n2||prob<0||prob>1||Math.abs(effect)>1||!bounded(n.pMethod,200))return fail("Invalid exact Mann–Whitney result.");
  wording.push(`For the Mann–Whitney U comparison, group ${JSON.stringify(group1)} (n=${n1}) relative to ${JSON.stringify(group2)} (n=${n2}), U1=${display(u)}, ${p===0?"two-sided p below numerical representation":`two-sided p=${display(p)}`}, probability of superiority (ties half)=${display(prob)}, signed rank-biserial=${display(effect)}. Probability method: ${n.pMethod}.`);
  wording.push("The independent rank comparison evaluates distribution differences, not automatically medians; no effect-size interval, causal finding or independent replication is claimed.");
 }else if(r.version===WILCOXON_VERSION){
  if(result.measurement1!==r.plan.outcomeVariable||result.measurement2!==r.plan.predictorVariables[0])return fail("Exact signed-rank direction invalid.");
  const rows=numeric(n.nPairs,"nPairs"),nonzero=numeric(n.nNonzero,"nNonzero"),zeros=numeric(n.zeroDifferences,"zeroDifferences"),w=numeric(n.w,"w"),p=numeric(n.pValue,"pValue"),effect=numeric(n.rankBiserial,"rankBiserial");
  if(nonzero<2||rows!==nonzero+zeros||p<0||p>1||Math.abs(effect)>1||!bounded(n.pMethod,200))return fail("Invalid signed-rank result.");
  wording.push(`Supplied matched rows=${rows}; nonzero first-minus-second differences=${nonzero}; exact zero differences omitted=${zeros}. First measurement ${JSON.stringify(result.measurement1)}, second ${JSON.stringify(result.measurement2)}. Wilcoxon W (smaller rank sum)=${display(w)}, ${p===0?"two-sided p below numerical representation":`two-sided p=${display(p)}`}, signed matched-pairs rank-biserial=${display(effect)}. Probability method: ${n.pMethod}.`);
  wording.push("Correct pairing, independent pairs and symmetry of paired differences require researcher review; no effect-size interval, causal finding or independent replication is claimed.");
 }else if(r.version===KRUSKAL_VERSION){
  if(result.groupVariable!==r.plan.predictorVariables[0]||!Array.isArray(n.groups)||!n.groups.every(g=>obj(g)&&bounded(g.label,80)))return fail("Exact Kruskal–Wallis group provenance invalid.");
  const k=numeric(n.groupCount,"groupCount"),count=numeric(n.totalCount,"totalCount"),h=numeric(n.h,"h"),df=numeric(n.df,"df"),p=numeric(n.pValue,"pValue"),effect=numeric(n.rankAdjustedEffect,"rankAdjustedEffect");
  if(k<3||k!==n.groups.length||count<k*5||df!==k-1||h<0||p<0||p>1||!bounded(n.pMethod,200))return fail("Invalid Kruskal–Wallis result.");
  wording.push("Supplied groups: "+n.groups.map(g=>JSON.stringify(g.label)+" n="+display(numeric(g.n,"n"))+", mean rank="+display(numeric(g.meanRank,"meanRank"))).join("; ")+".");
  wording.push(`The tie-corrected Kruskal–Wallis omnibus statistic H=${display(h)}, df=${df}, ${p===0?"p below numerical representation":`p=${display(p)}`}, unclipped rank-adjusted effect (H-k+1)/(N-k)=${display(effect)}. Probability method: ${n.pMethod}.`);
  wording.push("The omnibus test does not identify differing pairs or automatically prove a median difference; no post-hoc comparison, effect-size interval, causal finding or independent replication is claimed.");
 }else if(r.version===REPEATED_VERSION){
  const columns=[r.plan.outcomeVariable,...r.plan.predictorVariables];if(!Array.isArray(result.conditionColumns)||digest(result.conditionColumns)!==digest(columns)||!Array.isArray(n.conditions)||n.conditions.length!==columns.length||!n.conditions.every((g,i)=>obj(g)&&g.label===columns[i]))return fail("Exact repeated condition mapping invalid.");
  const subjects=numeric(n.subjects,"subjects"),k=numeric(n.conditionCount,"conditionCount"),f=numeric(n.f,"f"),e=numeric(n.epsilon,"epsilon"),d1=numeric(n.correctedDfCondition,"correctedDfCondition"),d2=numeric(n.correctedDfError,"correctedDfError"),p=numeric(n.pValue,"pValue"),eta=numeric(n.partialEtaSquared,"partialEtaSquared");
  if(k!==columns.length||subjects<k+1||e<1/(k-1)-1e-10||e>1||Math.abs(d1-(k-1)*e)>1e-10||Math.abs(d2-(subjects-1)*(k-1)*e)>1e-8||f<0||p<0||p>1||eta<0||eta>1)return fail("Invalid corrected repeated-measures result.");
  wording.push("For "+display(subjects)+" complete supplied matched subject rows and "+display(k)+" repeated conditions, the recorded means were "+n.conditions.map(g=>JSON.stringify(g.label)+" mean="+display(numeric(g.mean,"mean"))).join("; ")+".");
  wording.push(`The one-factor repeated-measures ANOVA used a Greenhouse–Geisser correction, epsilon=${display(e)}. Corrected omnibus F(${display(d1)}, ${display(d2)})=${display(f)}, ${p===0?"p-value below numerical representation":`p=${display(p)}`}, partial eta squared=${display(eta)}.`);
  wording.push("Sphericity was not independently verified; the correction was always applied. Correct matching, independent subjects and residual assumptions require researcher assessment; no post-hoc test, effect-size interval, causal conclusion or independent replication is claimed.");
 }else if(r.version===LINEAR_VERSION){
  if(!Array.isArray(result.predictorColumns)||digest(result.predictorColumns)!==digest(r.plan.predictorVariables)||!obj(n.coefficients))return fail("Invalid exact regression metadata.");
  const count=numeric(n.n,"n"),df=numeric(n.df,"df"),r2=numeric(n.rSquared,"rSquared");
  if(count<4||df!==count-2||r2<0||r2>1)return fail("Invalid exact regression bounds.");
  wording.push(`Simple ordinary least squares regression with intercept used ${count} complete supplied rows, numeric outcome ${JSON.stringify(r.plan.outcomeVariable)}, predictor ${JSON.stringify(r.plan.predictorVariables[0])}, residual df=${df}, in-sample R squared=${display(r2)}, residual SD=${display(numeric(n.rmse,"rmse"))}.`);
  for(const term of ["intercept","slope"]){const c=n.coefficients[term];if(!obj(c))return fail("Coefficient invalid.");const estimate=numeric(c.estimate,"estimate"),se=numeric(c.standardError,"standardError"),t=numeric(c.t,"t"),p=numeric(c.pValue,"pValue"),lo=numeric(c.ciLower,"ciLower"),hi=numeric(c.ciUpper,"ciUpper");if(se<=0||p<0||p>1||lo>hi)return fail("Invalid regression coefficient bounds.");wording.push(`${term}: estimate=${display(estimate)}, SE=${display(se)}, t=${display(t)}, ${p===0?"p below numerical representation":`p=${display(p)}`}, 95% Student-t interval [${display(lo)}, ${display(hi)}].`);}
  wording.push("Classical coefficient inference relies on researcher-assessed linearity, independence, homoscedasticity and approximately normal errors; no automated diagnostics, predictive accuracy, causal conclusion or independent replication is claimed.");
 }else if(r.version===LOGISTIC_VERSION){
  if(!Array.isArray(result.predictorColumns)||digest(result.predictorColumns)!==digest(r.plan.predictorVariables)||!obj(n.coefficients)||n.converged!==true)return fail("Invalid exact logistic metadata.");
  const count=numeric(n.n,"n"),events=numeric(n.events,"events"),nonEvents=numeric(n.nonEvents,"nonEvents"),ll=numeric(n.logLikelihood,"logLikelihood"),pseudo=numeric(n.mcfaddenPseudoRSquared,"mcfaddenPseudoRSquared");
  if(count<8||events<3||nonEvents<3||events+nonEvents!==count||ll>=0||pseudo<0||pseudo>1)return fail("Invalid exact logistic result bounds.");
  wording.push(`Simple binary logistic regression with intercept used ${count} complete supplied rows, numeric outcome ${JSON.stringify(r.plan.outcomeVariable)} (event 1: ${events}; non-event 0: ${nonEvents}), predictor ${JSON.stringify(r.plan.predictorVariables[0])}. Converged unpenalized Bernoulli MLE log likelihood=${display(ll)}, McFadden in-sample pseudo R squared=${display(pseudo)} (not variance explained).`);
  for(const term of ["intercept","slope"]){const c=n.coefficients[term];if(!obj(c))return fail("Invalid coefficient.");const estimate=numeric(c.estimate,"estimate"),se=numeric(c.standardError,"standardError"),z=numeric(c.z,"z"),p=numeric(c.pValue,"pValue"),lo=numeric(c.ciLower,"ciLower"),hi=numeric(c.ciUpper,"ciUpper");if(se<=0||p<0||p>1||lo>hi)return fail("Invalid logistic coefficient bounds.");wording.push(`${term}: log-odds coefficient=${display(estimate)}, SE=${display(se)}, z=${display(z)}, ${p===0?"p below numerical representation":`p=${display(p)}`}, 95% asymptotic Wald interval [${display(lo)}, ${display(hi)}]. ${c.oddsRatio===null?"OR and interval not numerically representable.":`Exponentiated coefficient=${display(numeric(c.oddsRatio,"OR"))}, 95% Wald interval [${display(numeric(c.oddsRatioCiLower,"OR lower"))}, ${display(numeric(c.oddsRatioCiUpper,"OR upper"))}].`}`);}
  wording.push("Wald inference is asymptotic and subject to researcher-assessed independence, correct log-odds specification and adequacy. No causal finding, clinical prediction or independent replication is claimed.");
 }else if(r.version===BOOTSTRAP_VERSION){
  if(!validateBootstrapSettings(r.plan.bootstrapSimulation)||!Array.isArray(result.replicateDifferences)||result.replicateDifferences.length!==r.plan.bootstrapSimulation.replicates||result.outputKind!=="Simulated resamples, not new observations"||result.pValues!==undefined)return fail("Exact bootstrap provenance invalid.");
  const n1=numeric(n.group1Count,"group1Count"),n2=numeric(n.group2Count,"group2Count"),obs=numeric(n.observedDifference,"observedDifference"),sd=numeric(n.bootstrapStandardError,"bootstrapStandardError"),lo=numeric(n.percentileLower95,"percentileLower95"),hi=numeric(n.percentileUpper95,"percentileUpper95");
  if(n1<2||n2<2||sd<=0||lo>hi)return fail("Invalid stored bootstrap bounds.");
  wording.push(`The supplied inputs for outcome ${r.plan.outcomeVariable} contained ${display(n1)} values in group ${JSON.stringify(group1)} and ${display(n2)} values in group ${JSON.stringify(group2)}; the input mean difference (first minus second group) was ${display(obs)}.`);
  wording.push(`The nonparametric independent-group bootstrap used seed ${r.plan.bootstrapSimulation.seed} and ${r.plan.bootstrapSimulation.replicates} simulated resamples. The recorded bootstrap standard error was ${display(sd)} and 95% R7 percentile interval [${display(lo)}, ${display(hi)}].`);
  wording.push("Resampled estimates are simulated values, not additional collected observations. The percentile interval is an uncertainty estimate under the empirical resampling assumptions, not an exact coverage guarantee. No p-value, causal finding, or independent replication is claimed.");
 }else return fail("Unsupported historical analysis algorithm.");
 return {text:wording.join("\n\n"),wordingVersion:r.unitDeclaration?"exact-results-wording-v2-reported-units":resultWordingVersion,...(r.unitDeclaration?{unitDeclaration:r.unitDeclaration,unitDeclarationDigest:r.unitDeclarationDigest}:{}),dataKind:r.dataKind,method:String(result.method),algorithmVersion:r.version,datasetHash:r.datasetHash,planHash:r.planHash,resultHash:binding.resultHash,inputApprovalDigest:binding.inputApprovalDigest,reviewDigest:binding.reviewDigest,analysisId:r.id,limitations:result.limitations as string[],outcomeVariable:r.plan.outcomeVariable,...([LINEAR_VERSION,LOGISTIC_VERSION].includes(r.version)?{predictorColumns:r.plan.predictorVariables}:r.version===REPEATED_VERSION?{conditionColumns:[r.plan.outcomeVariable,...r.plan.predictorVariables]}:[PAIRED_VERSION,WILCOXON_VERSION].includes(r.version)?{secondMeasurementVariable:r.plan.predictorVariables[0]}:{groupVariable:r.plan.predictorVariables[0]}),parameters:result.parameters,numericResults:result.numericResults,rawReplicateDigest:Array.isArray(result.replicateDifferences)?digest(result.replicateDifferences):null,rawReplicateCount:Array.isArray(result.replicateDifferences)?result.replicateDifferences.length:0};
}
export async function proposeResultWording(ctx:Context,body:unknown){
 if(!exact(body,["analysisId"]))return fail("Only exact governed analysis ID is accepted.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.analysisId);
 return requireStore(ctx).transaction(async tx=>{
 const binding=await exactReviewedAnalysis(ctx,tx,id),wording=exactResultWording(binding);
 return {status:"proposed",wording,wordingDigest:digest(wording)};
 });
}
export async function approveResultWording(ctx:Context,body:unknown){
 if(!exact(body,["analysisId","wordingDigest","resultHash","confirmedExactWording","confirmedOriginAndLimits","rationale"])||typeof body.wordingDigest!=="string"||!shaPattern.test(body.wordingDigest)||typeof body.resultHash!=="string"||!shaPattern.test(body.resultHash)||body.confirmedExactWording!==true||body.confirmedOriginAndLimits!==true||!requiredRationale(body.rationale))return fail("Separate exact wording, data-origin and uncertainty review required.","INVALID_OPERATION_REQUEST");
 const id=idFrom(body.analysisId);
 return requireStore(ctx).transaction(async tx=>{
 const binding=await exactReviewedAnalysis(ctx,tx,id),wording=exactResultWording(binding),wordingDigest=digest(wording);
 if(body.wordingDigest!==wordingDigest||body.resultHash!==binding.resultHash)return fail("Exact wording or result hash mismatch.");
 const approvalId="resultapproval-"+digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,analysisId:id,wordingDigest}).slice(0,48),path=resultApprovalPath(ctx,approvalId),old=await tx.get(path),rationale=String(body.rationale).trim();
 if(old!==null){if(!obj(old)||old.approvalDigest!==digest(old.approval)||!obj(old.approval)||old.approval.projectId!==ctx.projectId||old.approval.actorUid!==ctx.actor.uid||old.approval.actorEmail!==ctx.actor.email||old.approval.approvalId!==approvalId||old.approval.wordingDigest!==wordingDigest||old.approval.rationale!==rationale)return fail("Conflicting result wording approval.","OPERATION_IDENTITY_CONFLICT");return {status:"approved-for-draft",approval:old.approval,replayed:true};}
 const approval={approvalId,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,analysisId:id,wording,wordingDigest,resultHash:binding.resultHash,rationale,approvedAt:new Date().toISOString(),confirmedExactWording:true,confirmedOriginAndLimits:true,immutable:true,manuscriptApproved:false};
 tx.create(path,{approval,approvalDigest:digest(approval),immutable:true});return {status:"approved-for-draft",approval,replayed:false};
 });
}
async function approvedResultBinding(ctx:Context,tx:WorkflowTransaction,id:string){
 const raw=await tx.get(resultApprovalPath(ctx,id));
 if(!obj(raw)||raw.immutable!==true||!obj(raw.approval)||raw.approvalDigest!==digest(raw.approval))return fail("Exact immutable wording approval missing or corrupt.");
 const a=raw.approval;
 if(a.approvalId!==id||a.projectId!==ctx.projectId||a.actorUid!==ctx.actor.uid||a.actorEmail!==ctx.actor.email||a.confirmedExactWording!==true||a.confirmedOriginAndLimits!==true||a.manuscriptApproved!==false||a.immutable!==true||!requiredRationale(a.rationale)||!bounded(a.approvedAt)||typeof a.analysisId!=="string")return fail("Wording approval scope or attribution invalid.");
 const binding=await exactReviewedAnalysis(ctx,tx,idFrom(a.analysisId)),wording=exactResultWording(binding),wordingDigest=digest(wording);
 const expectedId="resultapproval-"+digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,analysisId:a.analysisId,wordingDigest}).slice(0,48);
 if(expectedId!==id||a.wordingDigest!==wordingDigest||digest(a.wording)!==wordingDigest||a.resultHash!==binding.resultHash)return fail("Current analysis result or approved wording changed.");
 return {approval:a,wording,approvalDigest:raw.approvalDigest as string};
}
function resultSection(p:Record<string,unknown>,id:string){
 const sections=Array.isArray(p.sections)?p.sections.filter(s=>s?.id===id):[];
 if(sections.length!==1||!bounded(sections[0].title)||!isEmpiricalResultsSection(sections[0].title)||sections[0].state==="Locked"||sections[0].status==="Approved"||sections[0].isDemo||sections[0].isSynthetic)return fail("Exact unlocked empirical Results section required.");
 if(p.submissionState==="Submission Ready")return fail("Project is locked for submission.");
 return sections[0];
}
function expectedProjectVersion(p:Record<string,unknown>,body:Record<string,unknown>){
 const integrity=obj(p.trustedTransitionIntegrity)?p.trustedTransitionIntegrity:null;
 if(!Number.isSafeInteger(body.expectedVersion)||Number(body.expectedVersion)<1||!Number.isSafeInteger(body.expectedRevision)||Number(body.expectedRevision)<0||Number(body.expectedVersion)!==(p.version||1)||Number(body.expectedRevision)!==(integrity?.revision||0))return fail("Project revision changed. Reload before proceeding.","OPERATION_IDENTITY_CONFLICT");
}
type ResultDraft={id:string;projectId:string;actorUid:string;actorEmail:string;sectionId:string;sectionTitle:string;sectionVersion:number;parentDraftId:string|null;approvalIds:string[];text:string;links:Array<{label:string;approvalId:string;approvalDigest:string;analysisId:string;wordingDigest:string;datasetHash:string;planHash:string;resultHash:string;algorithmVersion:string;dataKind:string;rawReplicateDigest:string|null;rawReplicateCount:number;start:number;end:number;exactText:string;sentenceSpans:Array<{sentenceId:string;start:number;end:number;text:string;analysisId:string;resultHash:string}>;wording:ReturnType<typeof exactResultWording>}>,limitations:string[];version:string;createdAt:string;projectVersion:number;projectRevision:number;requestDigest:string;state:"Results draft only"};
async function assembleResultDraft(ctx:Context,tx:WorkflowTransaction,p:Record<string,unknown>,sectionId:string,approvalIds:string[]){
 const section=resultSection(p,sectionId),links:ResultDraft["links"]=[],parts:string[]=[],seen=new Set<string>();
 for(const id of approvalIds){
  const approved=await approvedResultBinding(ctx,tx,id),w=approved.wording;
  if(seen.has(w.analysisId))return fail("Duplicate analytical result cannot be counted twice.");
  seen.add(w.analysisId);
  const label="A"+(links.length+1),start=parts.join("\n\n").length+(parts.length?2:0),end=start+w.text.length;
  const sentenceSpans=[...new Intl.Segmenter("en",{granularity:"sentence"}).segment(w.text)].filter(s=>s.segment.trim()).map(s=>({sentenceId:"resultsentence-"+digest({analysisId:w.analysisId,start:start+s.index,text:s.segment}).slice(0,48),start:start+s.index,end:start+s.index+s.segment.length,text:s.segment,analysisId:w.analysisId,resultHash:w.resultHash}));
  links.push({label,approvalId:id,approvalDigest:approved.approvalDigest,analysisId:w.analysisId,wordingDigest:digest(w),datasetHash:w.datasetHash,planHash:w.planHash,resultHash:w.resultHash,algorithmVersion:w.algorithmVersion,dataKind:w.dataKind,rawReplicateDigest:w.rawReplicateDigest,rawReplicateCount:w.rawReplicateCount,start,end,exactText:w.text,sentenceSpans,wording:w});
  parts.push(w.text+` [${label}]`);
 }
 const text=parts.join("\n\n");
 if(links.some(l=>text.slice(l.start,l.end)!==l.exactText||!l.sentenceSpans.length||l.sentenceSpans.some(s=>text.slice(s.start,s.end)!==s.text)))return fail("Result evidence span mismatch.");
 const limitations=["Internal analysis evidence labels [A#] refer to exact reviewed local result records, not literature citations or DOI records.","Input data and resampling origins are stated literally. Simulated resamples are not measured observations; no independent scientific replication or causal conclusion.","Only selected results are included. Methods, literature, ethics, representativeness, missing variables and final manuscript validation remain separately required."];
 const result={sectionId,sectionTitle:String(section.title),sectionVersion:Number(section.version||1),approvalIds,text,links,limitations};
 if(Buffer.byteLength(JSON.stringify(result),"utf8")>560000)return fail("Results draft exceeds bounded storage.");
 return result;
}
function readResultDraft(ctx:Context,raw:unknown,id:string){
 if(!obj(raw)||raw.immutable!==true||!obj(raw.draft)||raw.draftDigest!==digest(raw.draft))return fail("Immutable Results draft missing or corrupted.");
 const d=raw.draft as unknown as ResultDraft;
 if(d.id!==id||d.projectId!==ctx.projectId||d.actorUid!==ctx.actor.uid||d.actorEmail!==ctx.actor.email||d.version!==resultDraftVersion||d.state!=="Results draft only")return fail("Results draft scope or version invalid.","UNAUTHORIZED_SCOPE");
 return d;
}
async function currentResultDraft(ctx:Context,tx:WorkflowTransaction,p:Record<string,unknown>,d:ResultDraft){
 const head=await readPublicationDraftHead(ctx,tx,d.sectionId);if(head?.kind!=="Results"||head.draftId!==d.id||head.draftDigest!==digest(d))return fail("Results draft superseded; select latest reviewed version.");
 const next=await assembleResultDraft(ctx,tx,p,d.sectionId,d.approvalIds),old={sectionId:d.sectionId,sectionTitle:d.sectionTitle,sectionVersion:d.sectionVersion,approvalIds:d.approvalIds,text:d.text,links:d.links,limitations:d.limitations};
 if(digest(next)!==digest(old))return fail("Results draft provenance or section changed; revise before use.");
 return next;
}
async function getResultDraftReview(ctx:Context,tx:WorkflowTransaction,d:ResultDraft){
 const r=await tx.get(resultDraftReviewPath(ctx,d.id));
 if(r===null)return null;
 if(!obj(r)||r.projectId!==ctx.projectId||r.draftId!==d.id||r.draftDigest!==digest(d)||r.actorUid!==ctx.actor.uid||r.actorEmail!==ctx.actor.email||r.immutable!==true||r.manuscriptApproved!==false||r.publicationReady!==false||!["Reviewed","Hold","Reject"].includes(String(r.decision)))return fail("Results draft review provenance invalid.");
 return r;
}
export async function createResultDraft(ctx:Context,body:unknown){
 if(!exact(body,["draftKey","sectionId","approvalIds","parentDraftId","confirmedExactAssembly","expectedVersion","expectedRevision"])||typeof body.draftKey!=="string"||! /^[a-zA-Z0-9_-]{8,100}$/.test(body.draftKey)||!bounded(body.sectionId)||!Array.isArray(body.approvalIds)||body.approvalIds.length<1||body.approvalIds.length>4||body.approvalIds.some(id=>typeof id!=="string"||!resultApprovalIdPattern.test(id))||new Set(body.approvalIds).size!==body.approvalIds.length||!(body.parentDraftId===null||typeof body.parentDraftId==="string"&&resultDraftIdPattern.test(body.parentDraftId))||body.confirmedExactAssembly!==true)return fail("Exact Results section, 1–4 approved wording IDs, explicit confirmation and version required.","INVALID_OPERATION_REQUEST");
 const id="resultdraft-"+digest({projectId:ctx.projectId,actorUid:ctx.actor.uid,key:body.draftKey}).slice(0,48),requestDigest=digest({sectionId:body.sectionId,approvalIds:body.approvalIds,parentDraftId:body.parentDraftId});
 return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),path=resultDraftPath(ctx,id),old=await tx.get(path);
 if(old!==null){const d=readResultDraft(ctx,old,id);if(d.requestDigest!==requestDigest)return fail("Draft key conflicts with saved exact inputs.","OPERATION_IDENTITY_CONFLICT");await currentResultDraft(ctx,tx,p,d);return {status:"drafted",draft:d,draftDigest:digest(d),replayed:true};}
 expectedProjectVersion(p,body);
 const parentId=body.parentDraftId as string|null;
 if(parentId){const parent=readResultDraft(ctx,await tx.get(resultDraftPath(ctx,parentId)),parentId);if(parent.sectionId!==body.sectionId||parent.id===id||!await getResultDraftReview(ctx,tx,parent))return fail("Review the exact same-section parent draft before revising.");}
 const previousHead=await readPublicationDraftHead(ctx,tx,body.sectionId as string);
 if(previousHead?(previousHead.kind!=="Results"||parentId!==previousHead.draftId):parentId!==null)return fail("Revision must identify the current Results draft head.","OPERATION_IDENTITY_CONFLICT");
 const assembled=await assembleResultDraft(ctx,tx,p,body.sectionId as string,body.approvalIds as string[]);
 const d:ResultDraft={...assembled,id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,parentDraftId:parentId,version:resultDraftVersion,createdAt:new Date().toISOString(),projectVersion:Number(p.version||1),projectRevision:obj(p.trustedTransitionIntegrity)?Number(p.trustedTransitionIntegrity.revision||0):0,requestDigest,state:"Results draft only"};
 tx.create(path,{draft:d,draftDigest:digest(d),immutable:true});setPublicationDraftHead(ctx,tx,d.sectionId,"Results",d.id,digest(d),d.createdAt,previousHead);return {status:"drafted",draft:d,draftDigest:digest(d),replayed:false};
 });
}
export async function inspectResultDraft(ctx:Context,body:unknown){
 if(!exact(body,["draftId"])||typeof body.draftId!=="string"||!resultDraftIdPattern.test(body.draftId))return fail("Exact Results draft ID required.","INVALID_OPERATION_REQUEST");
 const id=body.draftId as string;return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),d=readResultDraft(ctx,await tx.get(resultDraftPath(ctx,id)),id),review=await getResultDraftReview(ctx,tx,d);
 try{await currentResultDraft(ctx,tx,p,d);return {status:"ok",current:true,draft:d,draftDigest:digest(d),review};}catch{return {status:"ok",current:false,draft:{id:d.id,sectionId:d.sectionId,sectionTitle:d.sectionTitle,approvalIds:d.approvalIds,parentDraftId:d.parentDraftId,state:d.state},draftDigest:digest(d),review,reason:"Results evidence, input plan, review or approval no longer current."};}
 });
}
export async function reviewResultDraft(ctx:Context,body:unknown){
 if(!exact(body,["draftId","draftDigest","confirmedExactDraft","decision","rationale","expectedVersion","expectedRevision"])||typeof body.draftId!=="string"||!resultDraftIdPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!shaPattern.test(body.draftDigest)||body.confirmedExactDraft!==true||!["Reviewed","Hold","Reject"].includes(String(body.decision))||!requiredRationale(body.rationale))return fail("Explicit separate result draft review and rationale required.","INVALID_OPERATION_REQUEST");
 const id=body.draftId as string;return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),d=readResultDraft(ctx,await tx.get(resultDraftPath(ctx,id)),id),old=await getResultDraftReview(ctx,tx,d);
 if(body.draftDigest!==digest(d))return fail("Exact result draft digest mismatch.");
 if(body.decision==="Reviewed")await currentResultDraft(ctx,tx,p,d);
 const rationale=String(body.rationale).trim();
 if(old){if(old.decision!==body.decision||old.rationale!==rationale)return fail("Immutable Results draft review already recorded.","OPERATION_IDENTITY_CONFLICT");return {status:"reviewed",review:old,replayed:true};}
 expectedProjectVersion(p,body);
 const review={draftId:id,projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,draftDigest:digest(d),decision:body.decision,rationale,reviewedAt:new Date().toISOString(),immutable:true,manuscriptApproved:false,publicationReady:false};
 tx.create(resultDraftReviewPath(ctx,id),review);return {status:"reviewed",review,replayed:false};
 });
}
export async function exportResultDraft(ctx:Context,body:unknown){
 if(!exact(body,["draftId","draftDigest"])||typeof body.draftId!=="string"||!resultDraftIdPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!shaPattern.test(body.draftDigest))return fail("Exact Results draft ID and digest required.","INVALID_OPERATION_REQUEST");
 const id=body.draftId as string;return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),d=readResultDraft(ctx,await tx.get(resultDraftPath(ctx,id)),id),review=await getResultDraftReview(ctx,tx,d);
 if(body.draftDigest!==digest(d)||review?.decision!=="Reviewed")return fail("Exact separately reviewed Results draft required.");
 await currentResultDraft(ctx,tx,p,d);
 return {status:"draft-export",export:{format:"Reviewed Results draft only — not publication ready",draft:d,draftDigest:digest(d),review,exportedAt:new Date().toISOString()}};
 });
}

export async function critiqueResultDraft(ctx:Context,body:unknown){
 if(!exact(body,["draftId","draftDigest"])||typeof body.draftId!=="string"||!resultDraftIdPattern.test(body.draftId)||typeof body.draftDigest!=="string"||!shaPattern.test(body.draftDigest))return fail("Exact Results draft ID and digest required.","INVALID_OPERATION_REQUEST");
 const id=body.draftId as string;return requireStore(ctx).transaction(async tx=>{
 const p=await project(ctx,tx),d=readResultDraft(ctx,await tx.get(resultDraftPath(ctx,id)),id);
 if(body.draftDigest!==digest(d))return fail("Draft digest mismatch.");
 let current=true;try{await currentResultDraft(ctx,tx,p,d);}catch{current=false;}
 const checks=structuralDraftChecks("Results",{sectionId:d.sectionId,text:current?d.text:"",limitations:d.limitations,current,provenanceCount:current?d.links.length:0,analysisCount:d.links.length,syntheticCount:d.links.filter(l=>l.dataKind==="Synthetic").length,bootstrapCount:d.links.filter(l=>l.algorithmVersion===BOOTSTRAP_VERSION).length},Array.isArray(p.sections)?p.sections:[]);
 return persistStructuralCritique(tx,analysisRoot(ctx)+"/manuscriptCritiques",{projectId:ctx.projectId,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,draftId:d.id,draftDigest:digest(d),kind:"Results",projectVersion:Number(p.version||1),projectRevision:obj(p.trustedTransitionIntegrity)?Number(p.trustedTransitionIntegrity.revision||0):0,checks},new Date().toISOString());
 });
}
export async function inspectResultWordingApproval(ctx:Context,body:unknown){
 if(!exact(body,["approvalId"])||typeof body.approvalId!=="string"||!resultApprovalIdPattern.test(body.approvalId))return fail("Exact wording approval ID required.","INVALID_OPERATION_REQUEST");
 return requireStore(ctx).transaction(async tx=>{const a=await approvedResultBinding(ctx,tx,body.approvalId as string);return {status:"approved-for-draft",approval:a.approval};});
}

/** Server-only, same-transaction publication boundary for exact local Results drafts. */
export async function resolvePublicationResultDraft(ctx:Context,tx:WorkflowTransaction,id:string,expectedDigest:string){
 if(!resultDraftIdPattern.test(id)||!shaPattern.test(expectedDigest))return fail("Exact Results draft ID and digest required.","INVALID_OPERATION_REQUEST");
 const p=await project(ctx,tx),d=readResultDraft(ctx,await tx.get(resultDraftPath(ctx,id)),id),review=await getResultDraftReview(ctx,tx,d),head=await readPublicationDraftHead(ctx,tx,d.sectionId);
 if(digest(d)!==expectedDigest||review?.decision!=="Reviewed"||head?.kind!=="Results"||head.draftId!==id||head.draftDigest!==expectedDigest)return fail("Current latest reviewed Results draft required; create a new reviewed revision if no latest pointer exists.");
 await currentResultDraft(ctx,tx,p,d);
 return {draft:d,draftDigest:expectedDigest,reviewDigest:digest(review),head};
}

/** Exact reviewed execution evidence for Methods, never raw observations or numerical outcomes. */
export async function resolveMethodsAnalysis(ctx:Context,tx:WorkflowTransaction,id:string){
 const b=await exactReviewedAnalysis(ctx,tx,idFrom(id)),r=b.r;
 return {analysisId:r.id,questionId:r.plan.researchQuestionId,planId:r.plan.id,planHash:r.planHash,datasetHash:r.datasetHash,algorithmVersion:r.version,dataKind:r.dataKind,...(r.unitDeclaration?{unitDeclaration:r.unitDeclaration,unitDeclarationDigest:r.unitDeclarationDigest}:{}),method:String(b.result.method),outcome:r.plan.outcomeVariable,group:r.plan.predictorVariables[0],...([LINEAR_VERSION,LOGISTIC_VERSION].includes(r.version)?{predictorColumns:r.plan.predictorVariables}:r.version===REPEATED_VERSION?{conditionColumns:[r.plan.outcomeVariable,...r.plan.predictorVariables]}:{}),assumptions:Array.isArray(r.plan.assumptions)?r.plan.assumptions:[],alpha:r.plan.significanceThreshold,missingDataStrategy:r.plan.missingDataStrategy,parameters:b.result.parameters,resultHash:b.resultHash,inputApprovalDigest:b.inputApprovalDigest,reviewDigest:b.reviewDigest,software:b.result.software};
}
