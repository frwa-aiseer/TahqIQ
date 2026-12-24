import {
  DatasetRecord,
  AnalysisPlan,
  AnalysisOutput,
  GeneratedFigure,
  GeneratedTable,
} from "../types";
import { AnalysisMethodRegistry } from "./analysisMethodRegistry";
import { registerCommonComparisonMethods } from "./commonComparisonMethods";
import { registerRegressionSurvivalDiagnosticMethods } from "./regressionAnalysisMethods";
import { registerSpecializedAnalysisMethods } from "./specializedAnalysisMethods";
import { isResearcherApprovedAnalysisPlan } from "./analysisLifecycle";
import { pairedExact,welchExact,wilcoxonGoverned } from "./governedStatistics";

// ==========================================
// High-Precision Statistical Distribution Helpers
// ==========================================

function erf(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x);
  const t = 1.0 / (1.0 + p * absX);
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-absX * absX);
  return sign * y;
}

export function normalCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.sqrt(2)));
}

function gammaLog(x: number): number {
  const coff = [
    76.18009172947146,
    -86.50532032941677,
    24.01409824083091,
    -1.231739572450155,
    0.1208650973866179e-2,
    -0.5395239384953e-5,
  ];
  let y = x;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) {
    y += 1;
    ser += coff[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betaIncomplete(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const maxIter = 100;
  const eps = 3e-7;

  const lbeta = gammaLog(a) + gammaLog(b) - gammaLog(a + b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lbeta) / a;

  let f = 1;
  let c = 1;
  let d = 0;

  for (let i = 0; i <= maxIter; i++) {
    const m = Math.floor(i / 2);
    let numerator: number;
    if (i === 0) {
      numerator = 1;
    } else if (i % 2 === 0) {
      numerator = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    } else {
      numerator = -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    }

    d = 1 + numerator * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + numerator / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;

    d = 1 / d;
    const delta = c * d;
    f *= delta;
    if (Math.abs(delta - 1) < eps) break;
  }

  return front * (f - 1);
}

export function studentTTwoTailedPValue(t: number, df: number): number {
  const absT = Math.abs(t);
  if (df <= 0 || isNaN(t) || !isFinite(t)) return 1.0;
  if (absT === 0) return 1.0;

  if (df > 120) {
    return Math.max(0, Math.min(1, 2 * (1 - normalCdf(absT))));
  }

  const x = df / (df + absT * absT);
  const a = df / 2;
  const b = 0.5;
  const betaVal = betaIncomplete(x, a, b);
  return Math.max(0, Math.min(1, betaVal));
}

// ==========================================
// Descriptive Profiling
// ==========================================

export function profileDataset(dataRows: Record<string, any>[]): {
  recordCount: number;
  variableCount: number;
  summary: Record<string, any>;
} {
  if (!dataRows || dataRows.length === 0) {
    return { recordCount: 0, variableCount: 0, summary: {} };
  }

  const keys = Object.keys(dataRows[0]);
  const summary: Record<string, any> = {};

  keys.forEach((key) => {
    const values = dataRows.map((r) => r[key]).filter((v) => v !== null && v !== undefined && v !== "");
    const numericValues = values.map((v) => Number(v)).filter((n) => !isNaN(n));

    if (numericValues.length > 0 && numericValues.length === values.length) {
      const sum = numericValues.reduce((a, b) => a + b, 0);
      const mean = sum / numericValues.length;
      const sorted = [...numericValues].sort((a, b) => a - b);
      const min = sorted[0];
      const max = sorted[sorted.length - 1];
      const variance = numericValues.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / (numericValues.length - 1 || 1);
      const sd = Math.sqrt(variance);

      summary[key] = {
        type: "Numeric",
        count: numericValues.length,
        missing: dataRows.length - numericValues.length,
        mean: parseFloat(mean.toFixed(2)),
        sd: parseFloat(sd.toFixed(2)),
        min: parseFloat(min.toFixed(2)),
        max: parseFloat(max.toFixed(2)),
      };
    } else {
      const uniqueVals = new Set(values);
      summary[key] = {
        type: "Categorical",
        count: values.length,
        missing: dataRows.length - values.length,
        unique: uniqueVals.size,
      };
    }
  });

  return {
    recordCount: dataRows.length,
    variableCount: keys.length,
    summary,
  };
}

// Helper: Math utilities for array statistics
function computeStatsArray(arr: number[]) {
  if (arr.length === 0) {
    return { n: 0, mean: 0, sd: 0, se: 0, median: 0, q1: 0, q3: 0, iqr: 0, min: 0, max: 0 };
  }
  const n = arr.length;
  const sum = arr.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const sorted = [...arr].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];

  const variance = n > 1 ? arr.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / (n - 1) : 0;
  const sd = Math.sqrt(variance);
  const se = sd / Math.sqrt(n);

  const getPercentile = (p: number) => {
    const idx = (sorted.length - 1) * p;
    const lower = Math.floor(idx);
    const upper = Math.ceil(idx);
    const weight = idx - lower;
    return sorted[lower] * (1 - weight) + sorted[upper] * weight;
  };

  const median = getPercentile(0.5);
  const q1 = getPercentile(0.25);
  const q3 = getPercentile(0.75);
  const iqr = q3 - q1;

  return { n, mean, sd, se, median, q1, q3, iqr, min, max };
}

// Wilcoxon Signed-Rank Test Calculation
function computeWilcoxonSignedRank(diffs: number[]) {
  const nonZero = diffs.filter((d) => d !== 0);
  if (nonZero.length === 0) {
    return { wStat: 0, zStat: 0, pValue: 1.0 };
  }

  const absDiffs = nonZero.map((d, i) => ({ val: Math.abs(d), sign: Math.sign(d), origIndex: i }));
  absDiffs.sort((a, b) => a.val - b.val);

  // Assign ranks with tie handling
  const ranks: number[] = new Array(absDiffs.length);
  let i = 0;
  while (i < absDiffs.length) {
    let j = i;
    while (j < absDiffs.length && absDiffs[j].val === absDiffs[i].val) {
      j++;
    }
    const rankSum = ((i + 1) + j) * (j - i) / 2;
    const avgRank = rankSum / (j - i);
    for (let k = i; k < j; k++) {
      ranks[k] = avgRank;
    }
    i = j;
  }

  let wPlus = 0;
  let wMinus = 0;
  for (let k = 0; k < absDiffs.length; k++) {
    if (absDiffs[k].sign > 0) wPlus += ranks[k];
    else wMinus += ranks[k];
  }

  const wStat = Math.min(wPlus, wMinus);
  const n = nonZero.length;
  const meanW = (n * (n + 1)) / 4;
  const sdW = Math.sqrt((n * (n + 1) * (2 * n + 1)) / 24);
  const zStat = sdW > 0 ? (wStat - meanW) / sdW : 0;
  const pValue = Math.max(0, Math.min(1, 2 * (1 - normalCdf(Math.abs(zStat)))));

  return { wStat, zStat, pValue };
}

// ==========================================
// Phase 5 Paired / Crossover Analysis Engine
// ==========================================

export interface AnalysisExecutionOptions {
  dataset: DatasetRecord;
  plan: AnalysisPlan;
  outcomeVariable?: string;
  conditionVariable?: string;
  participantIdVariable?: string;
  periodVariable?: string;
  sequenceVariable?: string;
  alpha?: number;
  isResearcherSuppliedLog?: boolean;
}

const CROSSOVER_PREVIEW_VERSION="paired-crossover-bounded-v3";
function executePairedCrossoverMethod(
  datasetOrOptions: DatasetRecord | AnalysisExecutionOptions,
  _outcomeVarOpt?: string,
  _conditionVarOpt?: string,
  _periodVarOpt?: string,
  _sequenceVarOpt?: string
): AnalysisOutput {
 const timestamp=new Date().toISOString(),opts="dataset" in datasetOrOptions&&"plan" in datasetOrOptions?datasetOrOptions as AnalysisExecutionOptions:null;
 const dataset=opts?.dataset??datasetOrOptions as DatasetRecord,plan=opts?.plan;
 const base={id:"an-run-"+Date.now(),analysisPlanId:plan?.id??"Missing",planId:plan?.id??"Missing",datasetHash:dataset.fileHash,executionTimestamp:timestamp,softwareEnvironment:CROSSOVER_PREVIEW_VERSION,isReproduced:false,reproductionStatus:"Not Independently Reproduced" as const,isResearcherSupplied:false};
 const fail=(reason:string):AnalysisOutput=>({...base,summaryText:"Execution Blocked: "+reason,numericResults:{status:"Failed",reason},pValues:[],effectSizes:[],assumptionChecks:[],reproducibilityHash:"unverified-"+CROSSOVER_PREVIEW_VERSION+"-"+dataset.fileHash,executionStatus:"Failed",state:"Failed",warnings:[reason],logs:[reason]});
 if(!opts||!plan)return fail("Explicit paired outcome variables are required in an approved analysis plan; positional execution did not guess outcome variables or fabricate approval.");
 if(opts.isResearcherSuppliedLog)return {...base,isResearcherSupplied:true,summaryText:"External log supplied; Not independently reproduced by TehqIQ. No numerical execution.",numericResults:{status:"Researcher Supplied",note:"No raw-data calculation performed."},pValues:[],effectSizes:[],assumptionChecks:[],reproducibilityHash:"unverified-external-log",executionStatus:"Completed",state:"Completed",warnings:["Researcher-supplied log only; not verified."]};
 if(!["Approved for Analysis","Locked"].includes(dataset.state??"")||!dataset.isAnonymizedConfirmed||!isResearcherApprovedAnalysisPlan(plan))return fail("Formal approval required before running analysis; dataset anonymization and exact approved plan required.");
 const rows=dataset.rawPreview??[],cols=plan.outcomeVariable.split(",").map(v=>v.trim()),predictors=plan.predictorVariables;
 if(!rows.length)return fail("Dataset contains no raw data records.");
 if(rows.length!==dataset.recordCount||rows.length>1000)return fail("Whole bounded complete dataset required; truncated preview unavailable.");
 if(opts.outcomeVariable!==undefined&&opts.outcomeVariable!==plan.outcomeVariable)return fail("Explicit approved outcome mapping differs from caller; no override.");
 if((opts.alpha??plan.significanceThreshold)!==.05||plan.significanceThreshold!==.05||plan.covariates?.length)return fail("Alpha .05 and exact supported mapping required.");
 const validName=(v:unknown):v is string=>typeof v==="string"&&!!v.trim()&&!["__proto__","constructor","prototype"].includes(v);
 const num=(v:unknown):number=>{const x=typeof v==="number"?v:typeof v==="string"&&/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(v.trim())?Number(v):NaN;if(!Number.isFinite(x)||Math.abs(x)>1e12)throw Error("Every observation requires finite bounded numeric values; no missing or invalid row dropping.");return x;};
 const sid=(v:unknown)=>{if(typeof v==="number"&&Number.isSafeInteger(v))return String(v);if(typeof v==="string"&&v.trim()&&v.length<=100)return v.trim();throw Error("Explicit bounded same-unit ID required; no inferred identity.");};
 const uniqueNames=(names:string[])=>{if(!names.every(validName)||new Set(names).size!==names.length)throw Error("Distinct explicit mapped column names required.");};
 const label=(v:unknown)=>{if(typeof v!=="string"||!v.trim()||v.length>80)throw Error("Explicit condition label required.");return v.trim();};
 const localWarning="Local preview only; no independent reproduction, causal finding, clinical prediction or manuscript approval.";
 const pRow=(test:string,p:number)=>({test,pValue:p,significant:p<.05,formatted:p===0?"p below numerical representation":p<.001?"p < 0.001":"p = "+p.toFixed(4)});
 const assumption=(assumption:string)=>({assumption,met:false,testUsed:"Researcher assessment required",note:"Not independently verified by numerical calculation."});
 const complete=(summaryText:string,numericResults:AnalysisOutput["numericResults"],pValues:AnalysisOutput["pValues"],effectSizes:AnalysisOutput["effectSizes"],assumptionChecks:AnalysisOutput["assumptionChecks"],warnings:string[]):AnalysisOutput=>{
   let h=2166136261;const signature=JSON.stringify({version:CROSSOVER_PREVIEW_VERSION,datasetHash:dataset.fileHash,planId:plan.id,plan:plan.outcomeVariable,predictors,numericResults});
   for(let i=0;i<signature.length;i++)h=Math.imul(h^signature.charCodeAt(i),16777619);
   return {...base,summaryText,numericResults,pValues,effectSizes,assumptionChecks,warnings:[...warnings,localWarning],reproducibilityHash:"fnv1a-"+(h>>>0).toString(16).padStart(8,"0"),executionStatus:"Completed",state:"Completed",packageVersions:{TehqIQ_Engine:CROSSOVER_PREVIEW_VERSION},parameters:{outcomeVariable:plan.outcomeVariable,predictorVariables:predictors.join(","),participantIdVariable:cols.length===2?predictors[0]??"id":predictors[1]??"id",alpha:.05},code:CROSSOVER_PREVIEW_VERSION,logs:["Bounded deterministic local preview; no embedded observations or invented diagnostics."]};
 };
 try{
  let a:number[]=[],b:number[]=[],nameA:string,nameB:string;
  if(cols.length===2){
   if(predictors.length>1)throw Error("Wide paired plans require exactly two ordered outcome columns and optional mapped ID only.");
   const id=predictors[0]??"id";if(opts.participantIdVariable!==undefined&&opts.participantIdVariable!==id)throw Error("Caller ID differs from exact saved wide plan.");uniqueNames([...cols,id]);[nameA,nameB]=cols;
   const seen=new Set<string>();for(const row of rows){const key=sid(row[id]);if(seen.has(key))throw Error("Duplicate same-unit ID in wide rows.");seen.add(key);a.push(num(row[nameA]));b.push(num(row[nameB]));}
   if(opts.periodVariable||opts.sequenceVariable)throw Error("Wide paired format cannot establish crossover period/sequence; use explicit long AB/BA plan.");
  }else if(cols.length===1){
   const [outcome]=cols,condition=predictors[0],id=predictors[1]??"id",period=predictors[2],sequence=predictors[3],crossover=predictors.length===4;
   if(![1,2,4].includes(predictors.length))throw Error("Long plan requires condition, optional ID; crossover explicitly maps condition, ID, period and sequence.");
   uniqueNames([outcome,condition,id,...(crossover?[period,sequence]:[])]);
   if((opts.conditionVariable!==undefined&&opts.conditionVariable!==condition)||(opts.participantIdVariable!==undefined&&opts.participantIdVariable!==id)||(opts.periodVariable!==undefined&&opts.periodVariable!==period)||(opts.sequenceVariable!==undefined&&opts.sequenceVariable!==sequence))throw Error("Caller mapping differs from exact saved long plan.");
   const grouped=new Map<string,Array<{c:string,v:number,p:number|null,s:string|null}>>();
   for(const row of rows){const k=sid(row[id]),c=label(row[condition]),v=num(row[outcome]),p=crossover?num(row[period]):null,s=crossover?label(row[sequence]):null;
    if(crossover&&(p!==1&&p!==2||!["AB","BA"].includes(s!)||!["A","B"].includes(c)))throw Error("Crossover requires literal A/B conditions, AB/BA sequence and numeric period 1/2.");
    const list=grouped.get(k)??[];list.push({c,v,p,s});grouped.set(k,list);
   }
   const labels=[...new Set([...grouped.values()].flatMap(x=>x.map(r=>r.c)))].sort();
   if(labels.length!==2)throw Error("Exactly two distinct condition labels required.");
   [nameA,nameB]=labels;
   const dAB:number[]=[],dBA:number[]=[];
   for(const list of grouped.values()){
    if(list.length!==2||new Set(list.map(r=>r.c)).size!==2)throw Error("Each same unit needs exactly one observation per condition; missing or duplicate condition.");
    if(crossover){
     const l=[...list].sort((x,y)=>x.p!-y.p!);if(l[0].p!==1||l[1].p!==2||l[0].s!==l[1].s||l[0].c+l[1].c!==l[0].s)throw Error("Period order and sequence assignment mismatch within same unit.");
     (l[0].s==="AB"?dAB:dBA).push(l[1].v-l[0].v);
    }else{a.push(list.find(r=>r.c===nameA)!.v);b.push(list.find(r=>r.c===nameB)!.v);}
   }
   if(crossover){
    if(dAB.length<2||dBA.length<2)throw Error("At least two complete independent subjects in each AB/BA sequence required.");
    const tr=welchExact(dAB.map(v=>v/2),dBA.map(v=>v/2)),pe=welchExact(dAB.map(v=>v/2),dBA.map(v=>-v/2));
    return complete("Bounded 2×2 crossover sequence-stratified contrast under no-carryover assumption; not a carryover test.",{model:"AB/BA period-difference contrast",completeSubjects:dAB.length+dBA.length,sequenceABCount:dAB.length,sequenceBACount:dBA.length,treatmentDirection:"B minus A = (mean period2−period1 AB − mean period2−period1 BA)/2",periodDirection:"Period2 minus period1 = (mean period2−period1 AB + mean period2−period1 BA)/2",treatmentContrast:tr,periodContrast:pe},[pRow("Treatment B−A exploratory Welch contrast",tr.pValue),pRow("Period2−Period1 exploratory Welch contrast",pe.pValue)],[{metric:"Treatment B−A estimate on supplied scale",value:tr.meanDifference,ciLower:tr.ciLower,ciUpper:tr.ciUpper},{metric:"Period2−Period1 estimate on supplied scale",value:pe.meanDifference,ciLower:pe.ciLower,ciUpper:pe.ciUpper}],[assumption("Independent subjects, consistent period order, valid study assignment and approximate normality of period differences"),assumption("No differential carryover; not independently tested or established")],["No carryover or sequence significance test performed. Two exploratory contrast intervals are unadjusted for multiplicity; no model for additional periods or missing data."]);
   }
  }else throw Error("Exactly two numeric wide outcome columns or one long outcome required.");
  if(a.length<2)throw Error("Insufficient valid paired records; at least two complete distinct same units required.");
  // Preserve legacy B-minus-A convention, explicitly recorded, by reversing governed function arguments.
  const r=pairedExact(b,a),s=wilcoxonGoverned(b,a);
  const v=(x:number[])=>Math.sqrt(x.reduce((sum,z)=>sum+(z-x.reduce((t,y)=>t+y,0)/x.length)**2,0)/(x.length-1));
  return complete("Matched paired comparison B minus A; period, sequence and carryover inference unavailable.",{completePairs:r.nPairs,droppedSubjectsCount:0,conditionA_name:nameA,conditionB_name:nameB,conditionA_mean:r.mean2,conditionB_mean:r.mean1,conditionA_sd:v(a),conditionB_sd:v(b),mean_diff:r.meanDifference,se_diff:r.standardError,t_stat:r.t,df:r.df,p_val:r.pValue,cohens_d:r.cohensDz,ci_lower_diff:r.ciLower,ci_upper_diff:r.ciUpper,wilcoxon_w:s.w,wilcoxon_p:s.pValue,wilcoxonMethod:s.pMethod,rankBiserial:s.rankBiserial,zeroDifferences:s.zeroDifferences,direction:"B minus A"},[pRow("Paired Student-t (B−A)",r.pValue),pRow("Wilcoxon signed-rank (B−A)",s.pValue)],[{metric:"Signed Cohen dz (B−A)",value:r.cohensDz},{metric:"Signed rank-biserial",value:s.rankBiserial}],[assumption("Correct distinct same-unit pairing, independent pairs and approximately normal differences for Student-t"),assumption("Symmetric differences for Wilcoxon interpretation")],["Both comparisons use exact stated B-minus-A direction. No automatic outlier exclusion, normality certification, carryover/period/sequence test or effect-size interval."]);
 }catch(e){return fail(e instanceof Error?e.message:"Local calculation failed safely.");}
}

export const analysisMethodRegistry = new AnalysisMethodRegistry();

analysisMethodRegistry.register<AnalysisExecutionOptions>({
  id: "paired-crossover-comparison",
  family: "paired-comparison",
  label: "Paired / Crossover Comparison",
  availability: "Enabled",
  aliases: ["2x2 crossover comparison", "paired crossover analysis", "crossover analysis"],
  compatibleVariableTypes: {
    outcome: ["Numeric"],
    condition: ["Categorical"],
    participantId: ["ID", "Categorical"],
    period: ["Ordinal", "Categorical", "Numeric"],
    sequence: ["Categorical"],
  },
  requiredInputs: ["dataset", "approved analysis plan", "explicit two numeric wide columns and same-unit ID, or long condition/ID mapping", "AB/BA requires explicit period and sequence columns"],
  assumptions: ["Observations are paired within participant","Independent units and appropriate residual assumptions","AB/BA contrast assumes no differential carryover; no carryover test performed."],
  outputSchema: {result:"AnalysisOutput",numericResults:"bounded matched paired statistics or explicit AB/BA period-difference contrasts",provenance:"dataset hash, plan ID, algorithm version, noncryptographic local reproducibility signature"},
  diagnostics:[{id:"same-unit-mapping",label:"Exact subject/condition mapping",description:"Reject missing/duplicate conditions, ID and period/sequence mismatch."}],
  reproducibility:{deterministic:true,recordsDatasetHash:true,recordsPlanId:true,emitsCode:false},
  execute: (options) => executePairedCrossoverMethod(options),
});

registerCommonComparisonMethods(analysisMethodRegistry);
registerRegressionSurvivalDiagnosticMethods(analysisMethodRegistry);
registerSpecializedAnalysisMethods(analysisMethodRegistry);

export function resolveAnalysisMethod(methodName: string) {
  return analysisMethodRegistry.resolve<AnalysisExecutionOptions>(methodName);
}

export function executeRegisteredAnalysisMethod(methodName: string, options: AnalysisExecutionOptions): AnalysisOutput {
  const method = resolveAnalysisMethod(methodName);
  if (!method) throw new Error(`Analysis method '${methodName}' is not configured. Researcher input required.`);
  if (method.availability !== "Enabled" || !method.execute) throw new Error(`Analysis method '${methodName}' is ${method.availability.toLowerCase()}: ${method.availabilityReason}`);
  return method.execute(options);
}

/** Backward-compatible entry point for the validated paired/crossover plugin. */
export function executePairedCrossoverAnalysis(
  datasetOrOptions: DatasetRecord | AnalysisExecutionOptions,
  outcomeVarOpt?: string,
  conditionVarOpt?: string,
  periodVarOpt?: string,
  sequenceVarOpt?: string
): AnalysisOutput {
  if ("dataset" in datasetOrOptions && "plan" in datasetOrOptions) {
    return analysisMethodRegistry.execute("paired-crossover-comparison", datasetOrOptions);
  }
  return executePairedCrossoverMethod(datasetOrOptions, outcomeVarOpt, conditionVarOpt, periodVarOpt, sequenceVarOpt);
}

// Helper: Generate Figures & Tables strictly using AnalysisOutput numbers
export function generateAnalysisFiguresAndTables(
  output: AnalysisOutput,
  dataset: DatasetRecord,
  plan: AnalysisPlan
): { figures: GeneratedFigure[]; tables: GeneratedTable[] } {
  const num = output.numericResults;
  const hasPairedVisualizationSchema = ["conditionA_name", "conditionA_mean", "conditionA_sd", "conditionB_name", "conditionB_mean", "conditionB_sd", "mean_diff", "t_stat", "df", "p_val", "cohens_d"].every(
    (field) => Object.prototype.hasOwnProperty.call(num, field)
  );
  if (output.executionStatus !== "Completed" || !hasPairedVisualizationSchema || (typeof output.packageVersions!=="object"||output.packageVersions?.TehqIQ_Engine!==CROSSOVER_PREVIEW_VERSION) || output.datasetHash!==dataset.fileHash || output.planId!==plan.id || !["conditionA_mean","conditionA_sd","conditionB_mean","conditionB_sd","mean_diff","t_stat","df","p_val","cohens_d","ci_lower_diff","ci_upper_diff"].every(k=>typeof num[k]==="number"&&Number.isFinite(num[k]))) {
    return { figures: [], tables: [] };
  }
  const condA_Name = (num.conditionA_name as string) || "Condition A";
  const condB_Name = (num.conditionB_name as string) || "Condition B";
  const meanA = Number(num.conditionA_mean);
  const meanB = Number(num.conditionB_mean);

  const figures: GeneratedFigure[] = [
    {
      id: `fig-bar-${output.id}`,
      title: `Figure 1: Mean Comparison of ${condA_Name} vs ${condB_Name}`,
      caption: `Bar chart illustrating condition means computed strictly from analysis run '${output.id}' (Dataset Hash: ${dataset.fileHash.slice(
        0,
        10
      )}...). Error bars indicate standard deviation.`,
      type: "Bar Chart",
      analysisRunId: output.id,
      dataPoints: [
        { condition: condA_Name, mean: meanA, sd: Number(num.conditionA_sd) },
        { condition: condB_Name, mean: meanB, sd: Number(num.conditionB_sd) },
      ],
      xAxisLabel: "Experimental Condition",
      yAxisLabel: "Outcome Measure Score",
      isApproved: false,
    },

  ];

  const tables: GeneratedTable[] = [
    {
      id: `tbl-desc-${output.id}`,
      number: 1,
      title: `Table 1: Descriptive Statistics and Paired Comparison Results`,
      caption: `Summary of condition means, standard deviations, mean difference, t-statistic, degrees of freedom, reported p-value, and Cohen's d effect size computed strictly from raw dataset records.`,
      headers: ["Condition / Test", "Mean (SD)", "Mean Difference (95% CI)", "t (df)", "p-value", "Cohen's d_z"],
      rows: [
        [condA_Name, `${meanA} (${num.conditionA_sd})`, "-", "-", "-", "-"],
        [condB_Name, `${meanB} (${num.conditionB_sd})`, "-", "-", "-", "-"],
        [
          "Paired Comparison",
          "-",
          `${num.mean_diff} [${num.ci_lower_diff}, ${num.ci_upper_diff}]`,
          `${num.t_stat} (${num.df})`,
          output.pValues[0]?.formatted || `p = ${num.p_val}`,
          `${num.cohens_d}`,
        ],
      ],
      footnotes: `Note: Computed from dataset '${dataset.filename}' (SHA-256: ${dataset.fileHash}). No carryover inference is made.`,
      analysisRunId: output.id,
      isApproved: false,
    },
  ];

  return { figures, tables };
}
