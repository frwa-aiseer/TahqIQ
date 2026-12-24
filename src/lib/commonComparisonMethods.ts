import type { AnalysisOutput, AnalysisPlan, DatasetRecord } from "../types";
import type { AnalysisMethodDefinition, AnalysisMethodRegistry } from "./analysisMethodRegistry";
import { isResearcherApprovedAnalysisPlan } from "./analysisLifecycle";

export interface CommonComparisonInput {
  dataset: DatasetRecord;
  plan: AnalysisPlan;
  outcomeVariable?: string;
  conditionVariable?: string;
  participantIdVariable?: string;
  alpha?: number;
}

import {welchExact,pairedExact,anovaExact,mannWhitneyGoverned,wilcoxonGoverned,kruskalWallisGoverned,repeatedMeasuresGG,WELCH_VERSION,PAIRED_VERSION,ANOVA_VERSION,MANN_WHITNEY_VERSION,WILCOXON_VERSION,KRUSKAL_VERSION,REPEATED_VERSION} from "./governedStatistics";

const SOFTWARE = "TehqIQ bounded comparison engine v2 (local preview, not independent reproduction)";
const finite = (value: unknown): value is number => typeof value==="number"&&Number.isFinite(value)&&Math.abs(value)<=1e12;
function hash(text: string): string {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return `fnv1a-${(value >>> 0).toString(16).padStart(8, "0")}`;
}

function failed(input: CommonComparisonInput, methodId: string, reason: string): AnalysisOutput {
  const timestamp = new Date().toISOString();
  return {
    id: `an-failed-${methodId}-${Date.now()}`,
    analysisPlanId: input.plan.id,
    planId: input.plan.id,
    datasetHash: input.dataset.fileHash,
    executionTimestamp: timestamp,
    softwareEnvironment: SOFTWARE,
    summaryText: `Execution Failed: ${reason}`,
    numericResults: { status: "Failed", reason },
    pValues: [], effectSizes: [], assumptionChecks: [], isReproduced: false,
    reproducibilityHash: "not-independently-reproduced",
    executionStatus: "Failed", state: "Failed", isResearcherSupplied: false,
    reproductionStatus: "Not Independently Reproduced",
    logs: [`[${timestamp}] ${reason}`], warnings: [reason],
  };
}

function validate(input: CommonComparisonInput): string | undefined {
  if (!input.dataset || !input.plan) return "Dataset and analysis plan are required.";
  if (input.dataset.state !== "Approved for Analysis" && input.dataset.state !== "Locked") return "Dataset requires approval for analysis.";
  if (!isResearcherApprovedAnalysisPlan(input.plan)) return "Analysis plan requires researcher approval.";
  if (!input.dataset.isAnonymizedConfirmed||!input.dataset.rawPreview?.length||input.dataset.rawPreview.length!==input.dataset.recordCount||input.dataset.recordCount>1000) return "Complete anonymized bounded dataset required; truncated preview unavailable.";
  if(input.outcomeVariable!==undefined&&input.outcomeVariable!==input.plan.outcomeVariable)return "Outcome override is unavailable.";
  if(input.conditionVariable!==undefined&&input.conditionVariable!==input.plan.predictorVariables[0])return "Condition override is unavailable.";
  if((input.alpha??input.plan.significanceThreshold)!==.05||input.plan.significanceThreshold!==.05||input.plan.covariates?.length)return "Only alpha .05 and supported exact mapped columns without covariates are accepted.";
}

function complete(
  input: CommonComparisonInput,
  methodId: string,
  label: string,
  numericResults: AnalysisOutput["numericResults"],
  pValue: number,
  effectSizes: AnalysisOutput["effectSizes"],
  assumptions: AnalysisOutput["assumptionChecks"],
  counts: Record<string, number>,
  code: string,
  warnings: string[] = []
): AnalysisOutput {
  const timestamp = new Date().toISOString();
  const signature = JSON.stringify({ methodId, datasetHash: input.dataset.fileHash, planId: input.plan.id, numericResults, counts });
  return {
    id: `an-${methodId}-${Date.now()}`,
    analysisPlanId: input.plan.id, planId: input.plan.id, datasetHash: input.dataset.fileHash,
    executionTimestamp: timestamp, softwareEnvironment: SOFTWARE,
    summaryText: `${label} executed from ${input.dataset.recordCount} supplied complete rows (local preview only).`,
    numericResults: { ...numericResults, counts },
    pValues: [{ test: label, pValue, significant: pValue < (input.alpha ?? input.plan.significanceThreshold ?? 0.05), formatted: pValue === 0 ? "p below numerical representation" : pValue < 0.001 ? "p < 0.001" : `p = ${pValue.toFixed(4)}` }],
    effectSizes, assumptionChecks: assumptions, isReproduced: false,
    reproducibilityHash: hash(signature), executionStatus: "Completed", state: "Completed",
    isResearcherSupplied: false, reproductionStatus: "Not Independently Reproduced", code,
    packageVersions: { TehqIQ_Comparison_Engine: code },
    parameters: { methodId, outcomeVariable: input.outcomeVariable ?? input.plan.outcomeVariable, conditionVariable: input.conditionVariable ?? input.plan.predictorVariables[0] },
    logs: [`[${timestamp}] Executed ${methodId} against dataset hash ${input.dataset.fileHash} and plan ${input.plan.id}.`], warnings,
  };
}

/** Legacy comma-separated wide column map is accepted only as an exact saved plan mapping.
 * New governed plans name the first condition in outcome and the other conditions in predictors. */
function wide(input: CommonComparisonInput,min:number,max:number){
 const p=input.plan,columns=p.outcomeVariable.includes(",")?p.outcomeVariable.split(",").map(v=>v.trim()):[p.outcomeVariable,...p.predictorVariables];
 if((p.outcomeVariable.includes(",")&&p.predictorVariables.length)||columns.length<min||columns.length>max||columns.some(c=>!c||["__proto__","constructor","prototype"].includes(c))||new Set(columns).size!==columns.length)throw Error("Exact distinct wide measurement columns required.");
 const matrix=input.dataset.rawPreview!.map(row=>columns.map(c=>{const v=row[c];if(!finite(v))throw Error("Missing or invalid matched measurement; no row dropping.");return v;}));
 return {columns,matrix};
}
function grouped(input:CommonComparisonInput){
 const outcome=input.plan.outcomeVariable,condition=input.plan.predictorVariables[0];
 if(!outcome||!condition||outcome===condition||input.plan.predictorVariables.length!==1)throw Error("Exactly one distinct outcome and grouping column required.");
 const map=new Map<string,number[]>();
 for(const row of input.dataset.rawPreview!){const value=row[outcome],group=row[condition];if(!finite(value)||typeof group!=="string"||!group.trim()||group.length>80||/^[=+@-]/.test(group))throw Error("Every row requires finite numeric outcome and plain group label; no missing-row dropping.");const old=map.get(group)||[];old.push(value);map.set(group,old);}
 return [...map.keys()].sort().map(label=>({label,values:map.get(label)!}));
}
const assessed=(assumption:string)=>({assumption,met:false,testUsed:"Researcher assessment required",note:"Not independently verified by deterministic computation."});
const limits="Local preview only; no independent reproduction or scientific/manuscript approval. Use current exact governed server workflow.";
function execute(method:string,input:CommonComparisonInput):AnalysisOutput{
 const invalid=validate(input);if(invalid)return failed(input,method,invalid);
 try{
 if(method==="paired-t"||method==="wilcoxon-signed-rank"){
  const {columns,matrix}=wide(input,2,2),a=matrix.map(row=>row[0]),b=matrix.map(row=>row[1]);
  const base={condition1:columns[0],condition2:columns[1],direction:"first minus second"};
  if(method==="paired-t"){const r=pairedExact(a,b);return complete(input,method,"Paired-samples Student-t test",{...base,...r},r.pValue,[{metric:"Cohen's dz (signed first minus second)",value:r.cohensDz}],[assessed("Correct same-unit matching, independent pairs and approximate normality of differences")],{completePairs:r.nPairs,excludedPairs:0},PAIRED_VERSION,[limits,"Direction explicitly first minus second; historical v1 used opposite direction and normal interval."]);}
  const r=wilcoxonGoverned(a,b);return complete(input,method,"Wilcoxon signed-rank test",{...base,...r},r.pValue,[{metric:"Signed matched-pairs rank-biserial",value:r.rankBiserial}],[assessed("Correct pairing, independence and symmetric differences")],{completePairs:r.nPairs,nonzeroPairs:r.nNonzero,excludedPairs:0},WILCOXON_VERSION,[limits,r.pMethod,"Direction explicitly first minus second; no effect interval."]);
 }
 if(method==="repeated-measures-anova"){
  const {columns,matrix}=wide(input,3,12),r=repeatedMeasuresGG(matrix,columns);
  return complete(input,method,"One-factor repeated-measures ANOVA Greenhouse–Geisser",{...r,contrastCovariance:r.contrastCovariance.map((values,row)=>({row,values}))},r.pValue,[{metric:"Partial eta squared",value:r.partialEtaSquared}],[assessed("Correct same-subject matching, independence and approximate normality of contrasts"),assessed("Sphericity not independently tested; Greenhouse–Geisser always applied")],{completeSubjects:r.subjects,conditions:r.conditionCount,excludedSubjects:0},REPEATED_VERSION,[limits,"Sphericity not independently tested; corrected degrees of freedom and p always reported."]);
 }
 const g=grouped(input),counts={completeObservations:input.dataset.recordCount,groupCount:g.length};
 if(method==="independent-t"||method==="mann-whitney"){
  if(g.length!==2)throw Error("Exactly two groups required.");
  const [a,b]=g,base={group1:a.label,group2:b.label};
  if(method==="independent-t"){
   const r=welchExact(a.values,b.values),pooled=Math.sqrt(((r.n1-1)*r.variance1+(r.n2-1)*r.variance2)/(r.n1+r.n2-2)),hedges=r.meanDifference/pooled*(1-3/(4*(r.n1+r.n2)-9));
   if(!Number.isFinite(hedges))throw Error("Invalid Hedges g.");
   return complete(input,method,"Welch independent-samples t-test",{...base,...r,hedgesGApprox:hedges},r.pValue,[{metric:"Hedges' g (small-sample correction approximation)",value:hedges}],[assessed("Independent observations and approximate normality")],{group1:r.n1,group2:r.n2,excluded:0},WELCH_VERSION,[limits,"Welch Student-t interval replaces historical normal interval; approximate Hedges g explicitly labelled."]);
  }
  const r=mannWhitneyGoverned(a.values,b.values);return complete(input,method,"Mann–Whitney U test",{...base,...r},r.pValue,[{metric:"Signed rank-biserial (group1 relative to group2)",value:r.rankBiserial},{metric:"Probability of superiority (ties half)",value:r.probabilityOfSuperiority}],[assessed("Independent observations, exchangeability and comparable scales")],{group1:r.n1,group2:r.n2,excluded:0},MANN_WHITNEY_VERSION,[limits,r.pMethod,"Signed direction group1 relative to group2, not historical absolute effect."]);
 }
 if(method==="one-way-anova"){const r=anovaExact(g);return complete(input,method,"Classical independent one-way ANOVA",r,r.pValue,[{metric:"Eta squared",value:r.etaSquared},{metric:"Omega squared (unclipped)",value:r.omegaSquared}],[assessed("Independent observations, approximate normality and equal population variance")],{...counts,excluded:0},ANOVA_VERSION,[limits,"Omnibus only; no post-hoc inference."]);}
 if(method==="kruskal-wallis"){const r=kruskalWallisGoverned(g);return complete(input,method,"Kruskal–Wallis rank omnibus",r,r.pValue,[{metric:"Unclipped rank-adjusted effect (H-k+1)/(N-k)",value:r.rankAdjustedEffect}],[assessed("Independent observations and comparable scales")],{...counts,excluded:0},KRUSKAL_VERSION,[limits,r.pMethod,"No post-hoc inference or automatic median conclusion."]);}
 throw Error("Unsupported comparison method.");
 }catch(e){return failed(input,method,e instanceof Error?e.message:"Local computation failed.");}
}
const executeIndependentT=(i:CommonComparisonInput)=>execute("independent-t",i);
const executeMannWhitney=(i:CommonComparisonInput)=>execute("mann-whitney",i);
const executePairedT=(i:CommonComparisonInput)=>execute("paired-t",i);
const executeWilcoxon=(i:CommonComparisonInput)=>execute("wilcoxon-signed-rank",i);
const executeAnova=(i:CommonComparisonInput)=>execute("one-way-anova",i);
const executeKruskalWallis=(i:CommonComparisonInput)=>execute("kruskal-wallis",i);
const executeRepeatedMeasures=(i:CommonComparisonInput)=>execute("repeated-measures-anova",i);

const base = (id: string, family: string, label: string, aliases: string[], executor: (input: CommonComparisonInput) => AnalysisOutput, pairedMethod = false): AnalysisMethodDefinition<CommonComparisonInput> => ({
  id, family, label, aliases, availability: "Enabled",
  compatibleVariableTypes: pairedMethod ? { outcomes: ["Numeric"], participantId: ["ID", "Categorical"] } : { outcome: ["Numeric"], group: ["Categorical", "Ordinal"] },
  requiredInputs: pairedMethod ? ["approved dataset", "approved analysis plan", "exact ordered matched numeric columns (two for paired; 3–12 for repeated-measures)"] : ["approved dataset", "approved analysis plan", "numeric outcome", "group variable (strict complete bounded rows)"],
  assumptions: pairedMethod ? ["Repeated observations belong to the same subject"] : ["Observations are independent between groups"],
  outputSchema: { result: "AnalysisOutput", estimates: "method-specific deterministic statistics", provenance: "dataset hash, plan ID, method ID, engine version, and reproducibility hash" },
  diagnostics: [{ id: "input-validation", label: "Input validation", description: "Approval state, variables, strict no-drop numeric mapping, finite values, groups, and bounded minimum sample requirements." }],
  reproducibility: { deterministic: true, recordsDatasetHash: true, recordsPlanId: true, emitsCode: false },
  execute: executor,
});

export function registerCommonComparisonMethods(registry: AnalysisMethodRegistry): void {
  [
    base("independent-t", "independent-comparison", "Welch independent-samples t-test", ["Independent samples t-test", "independent t-test", "Welch t-test"], executeIndependentT),
    base("mann-whitney", "independent-comparison", "Mann–Whitney U test", ["Mann Whitney", "Wilcoxon rank-sum test"], executeMannWhitney),
    base("paired-t", "paired-comparison", "Paired-samples t-test", ["Paired Student's t-test", "paired t-test"], executePairedT, true),
    base("wilcoxon-signed-rank", "paired-comparison", "Wilcoxon signed-rank test", ["Wilcoxon paired test", "paired Wilcoxon"], executeWilcoxon, true),
    base("one-way-anova", "multi-group-comparison", "One-way ANOVA", ["one way ANOVA"], executeAnova),
    base("kruskal-wallis", "multi-group-comparison", "Kruskal–Wallis test", ["Kruskal Wallis"], executeKruskalWallis),
    base("repeated-measures-anova", "repeated-measures", "One-way repeated-measures ANOVA", ["repeated measures ANOVA", "one way repeated measures ANOVA"], executeRepeatedMeasures, true),
  ].forEach((definition) => registry.register(definition));
}
