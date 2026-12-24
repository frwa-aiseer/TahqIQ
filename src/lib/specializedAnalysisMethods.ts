import type { AnalysisOutput, AnalysisPlan, DatasetRecord } from "../types";
import type { AnalysisMethodDefinition, AnalysisMethodRegistry } from "./analysisMethodRegistry";
import { gammaUpperRegularized,studentTCritical95 } from "./governedStatistics";
import { isResearcherApprovedAnalysisPlan } from "./analysisLifecycle";

export interface SpecializedAnalysisInput {
  dataset: DatasetRecord;
  plan: AnalysisPlan;
  outcomeVariable?: string;
  alpha?: number;
}

export interface SpecializedAnalysisFamily {
  id: "meta-analysis" | "ml-evaluation" | "engineering-computational" | "survey-psychometrics";
  label: string;
  scope: string;
}

export const SPECIALIZED_ANALYSIS_FAMILIES: readonly SpecializedAnalysisFamily[] = Object.freeze([
  { id: "meta-analysis", label: "Meta-analysis", scope: "Evidence synthesis from researcher-supplied study-level estimates and uncertainty." },
  { id: "ml-evaluation", label: "Machine-learning evaluation", scope: "Held-out evaluation only; training, tuning, and data splitting are outside the executor." },
  { id: "engineering-computational", label: "Engineering and computational analysis", scope: "Deterministic comparison of observed/reference and simulated/predicted numeric values." },
  { id: "survey-psychometrics", label: "Survey and psychometrics", scope: "Deterministic reliability analysis of researcher-designated numeric items." },
]);

const SOFTWARE = "TehqIQ bounded specialized preview v2 (not independent reproduction)";
const VERSION="specialized-bounded-v2";
const round = (value:number)=>value; // preserve full numeric precision in new artifacts
const finite=(value:unknown):number|undefined=>typeof value==="number"&&Number.isFinite(value)&&Math.abs(value)<=1e12?value:undefined;
const mean=(v:number[])=>v.reduce((s,x)=>s+x,0)/v.length;
const variance=(v:number[])=>v.length>1?v.reduce((s,x)=>s+(x-mean(v))**2,0)/(v.length-1):0;
const noNonfinite=(v:unknown):boolean=>typeof v==="number"?Number.isFinite(v):Array.isArray(v)?v.every(noNonfinite):v!==null&&typeof v==="object"?Object.values(v).every(noNonfinite):v!==undefined;
const normal95=1.959963984540054;
const localWarning="Local demo preview only, not independently reproduced. No clinical, causal, predictive certification or manuscript approval.";
function hash(text: string): string {
  let value = 2166136261;
  for (let index = 0; index < text.length; index++) value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  return `fnv1a-${(value >>> 0).toString(16).padStart(8, "0")}`;
}

function failure(input: SpecializedAnalysisInput, method: string, reason: string): AnalysisOutput {
  const timestamp = new Date().toISOString();
  return {
    id: `an-failed-${method}-${Date.now()}`, analysisPlanId: input.plan.id, planId: input.plan.id,
    datasetHash: input.dataset.fileHash, executionTimestamp: timestamp, softwareEnvironment: SOFTWARE,
    summaryText: `Execution Failed: ${reason}`, numericResults: { status: "Failed", reason },
    pValues: [], effectSizes: [], assumptionChecks: [], isReproduced: false,
    reproducibilityHash: "not-independently-reproduced", executionStatus: "Failed", state: "Failed",
    isResearcherSupplied: false, reproductionStatus: "Not Independently Reproduced",
    logs: [`[${timestamp}] ${reason}`], warnings: [reason],
  };
}

function baseValidation(input: SpecializedAnalysisInput): string | undefined {
  if (!input.dataset || !input.plan) return "Dataset and analysis plan are required.";
  if (input.dataset.state !== "Approved for Analysis" && input.dataset.state !== "Locked") return "Dataset requires approval for analysis.";
  if (!isResearcherApprovedAnalysisPlan(input.plan)) return "Analysis plan requires researcher approval.";
  if(!input.dataset.isAnonymizedConfirmed||!input.dataset.rawPreview?.length||input.dataset.rawPreview.length!==input.dataset.recordCount||input.dataset.recordCount>1000)return "Complete anonymized dataset, not a truncated preview, maximum 1000 rows required.";
  if(input.outcomeVariable!==undefined&&input.outcomeVariable!==input.plan.outcomeVariable)return "Client outcome override unavailable.";
  if((input.alpha??input.plan.significanceThreshold)!==.05||input.plan.significanceThreshold!==.05||input.plan.covariates?.length)return "Exact mapped variables and alpha .05 required.";
}

function complete(input: SpecializedAnalysisInput, method: string, label: string, results: AnalysisOutput["numericResults"], pValues: AnalysisOutput["pValues"], effects: AnalysisOutput["effectSizes"], counts: Record<string, number>, assumptions: AnalysisOutput["assumptionChecks"], code: string, warnings: string[] = []): AnalysisOutput {
  if(!noNonfinite({results,pValues,effects,counts}))return failure(input,method,"Numerically nonfinite specialized output; no result reported.");
  const timestamp = new Date().toISOString();
  return {
    id: `an-${method}-${Date.now()}`, analysisPlanId: input.plan.id, planId: input.plan.id,
    datasetHash: input.dataset.fileHash, executionTimestamp: timestamp, softwareEnvironment: SOFTWARE,
    summaryText: `${label} computed from supplied local-preview dataset records.`, numericResults: { ...results, counts },
    pValues, effectSizes: effects, assumptionChecks: assumptions, isReproduced: false,
    reproducibilityHash: hash(JSON.stringify({ method, datasetHash: input.dataset.fileHash, planId: input.plan.id, results, counts })),
    executionStatus: "Completed", state: "Completed", isResearcherSupplied: false,
    reproductionStatus: "Not Independently Reproduced", code:VERSION+" / "+code,
    packageVersions: { TehqIQ_Specialized_Engine: VERSION },
    parameters: { method, outcomeVariable: input.outcomeVariable ?? input.plan.outcomeVariable, predictorVariables: input.plan.predictorVariables.join(",") },
    logs: [`[${timestamp}] Executed ${method} using dataset hash ${input.dataset.fileHash} and plan ${input.plan.id}.`], warnings:[...warnings,localWarning],
  };
}

function requireColumns(input: SpecializedAnalysisInput, columns: string[]): string | undefined {
  const available = new Set(Object.keys(input.dataset.rawPreview?.[0] ?? {}));
  if(new Set(columns).size!==columns.length||columns.some(c=>["__proto__","constructor","prototype"].includes(c)))return "Exact distinct safe column names required.";
  const missing = columns.find((column) => !column || !available.has(column));
  return missing ? `Required variable '${missing || "Researcher input required"}' is missing.` : undefined;
}

function executeFixedEffectMetaAnalysis(input: SpecializedAnalysisInput): AnalysisOutput {
  const invalid = baseValidation(input); if (invalid) return failure(input, "fixed-effect-meta-analysis", invalid);
  const effectColumn = input.outcomeVariable ?? input.plan.outcomeVariable;
  if(input.plan.predictorVariables.length!==1)return failure(input,"fixed-effect-meta-analysis","Exactly one standard error column required.");
  const standardErrorColumn = input.plan.predictorVariables[0];
  const missing = requireColumns(input, [effectColumn, standardErrorColumn]); if (missing) return failure(input, "fixed-effect-meta-analysis", missing);
  const studies: { effect: number; standardError: number }[] = [];
  let excluded = 0;
  for (const row of input.dataset.rawPreview ?? []) {
    const effect = finite(row[effectColumn]), standardError = finite(row[standardErrorColumn]);
    if(effect===undefined||standardError===undefined||standardError<1e-12)return failure(input,"fixed-effect-meta-analysis","Every row requires finite effect and positive standard error >= 1e-12; no dropping.");
    studies.push({ effect, standardError });
  }
  if (studies.length < 2) return failure(input, "fixed-effect-meta-analysis", "At least two study estimates with positive standard errors are required.");
  const weights = studies.map((study) => 1 / study.standardError ** 2);
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  const pooled = studies.reduce((sum, study, index) => sum + study.effect * weights[index], 0) / weightSum;
  const pooledSe = Math.sqrt(1 / weightSum), z = pooled / pooledSe;
  const p=gammaUpperRegularized(.5,z*z/2);
  const critical=normal95;
  const q = studies.reduce((sum, study, index) => sum + weights[index] * (study.effect - pooled) ** 2, 0);
  const qDf = studies.length - 1, iSquared = q > 0 ? Math.max(0, (q - qDf) / q) * 100 : 0;
  return complete(input, "fixed-effect-meta-analysis", "Fixed-effect inverse-variance meta-analysis", { pooledEstimate: round(pooled), standardError: round(pooledSe), z: round(z), pValue: round(p), ciLower: round(pooled - critical * pooledSe), ciUpper: round(pooled + critical * pooledSe), cochranQ: round(q), qDf, qPValue:gammaUpperRegularized(qDf/2,q/2), iSquaredPercent: round(iSquared) }, [{ test: "Pooled fixed-effect estimate", pValue: p, significant: p < (input.alpha ?? input.plan.significanceThreshold ?? 0.05), formatted: p===0?"p below numerical representation":p < 0.001 ? "p < 0.001" : `p = ${p.toFixed(4)}` }], [{ metric: "Pooled effect estimate", value: round(pooled), ciLower: round(pooled - critical * pooledSe), ciUpper: round(pooled + critical * pooledSe) }], { includedStudies: studies.length, excludedStudies: excluded }, [{ assumption: "Effect estimates share a common true effect and compatible scale", met: false, testUsed: "Researcher verification required", note: "Clinical/methodological compatibility and effect-scale direction are not inferable from numbers." }, { assumption: "Standard errors are positive", met: true, testUsed: "Deterministic input validation" }], `fixed_effect_inverse_variance(effect=${effectColumn}, se=${standardErrorColumn})`, ["Inverse-variance common-effect model, normal approximation on supplied compatible effect scale, independent estimates assumed. Cochran Q chi-square approximation and I-squared truncated at zero; small-study uncertainty and heterogeneity are not certified."]);
}

function executeMlBinaryEvaluation(input: SpecializedAnalysisInput): AnalysisOutput {
  const invalid = baseValidation(input); if (invalid) return failure(input, "ml-binary-holdout-evaluation", invalid);
  const truthColumn = input.outcomeVariable ?? input.plan.outcomeVariable;
  const [probabilityColumn, splitColumn, idColumn] = input.plan.predictorVariables;
  const missing = requireColumns(input, [truthColumn, probabilityColumn, splitColumn, idColumn]); if (missing) return failure(input, "ml-binary-holdout-evaluation", missing);
  if(input.plan.predictorVariables.length!==3)return failure(input,"ml-binary-holdout-evaluation","Exactly probability, split and sample ID columns required.");
  const trainIds=new Set<string>(),validationIds=new Set<string>(),seen=new Set<string>(),test:{truth:number;probability:number}[]=[];
  const excludedTest=0;
  for(const row of input.dataset.rawPreview!){
   const rawSplit=row[splitColumn],rawId=row[idColumn];
   if(typeof rawSplit!=="string"||typeof rawId!=="string"||!rawId.trim()||rawId.length>100)return failure(input,"ml-binary-holdout-evaluation","Every split record requires a bounded nonempty text sample ID and split.");
   const split=rawSplit.trim().toLowerCase(),id=rawId.trim();
   if(seen.has(id))return failure(input,"ml-binary-holdout-evaluation","Duplicate sample ID or cross-split leakage detected; all IDs must be unique.");
   seen.add(id);
   if(split==="train")trainIds.add(id);
   else if(["validation","validate","val"].includes(split))validationIds.add(id);
   else if(split==="test"){
    const truth=finite(row[truthColumn]),probability=finite(row[probabilityColumn]);
    if((truth!==0&&truth!==1)||probability===undefined||probability<0||probability>1)return failure(input,"ml-binary-holdout-evaluation","Every test truth must be numeric 0/1 and probability within [0,1]; no dropping.");
    test.push({truth,probability});
   }else return failure(input,"ml-binary-holdout-evaluation","Invalid split; use Train, Validation or Test.");
  }
  if (!trainIds.size || test.length < 2 || new Set(test.map((row) => row.truth)).size !== 2) return failure(input, "ml-binary-holdout-evaluation", "A non-empty Train split and at least two valid Test records containing both classes are required.");
  let tp = 0, tn = 0, fp = 0, fn = 0;
  test.forEach(({ truth, probability }) => { const predicted = probability >= 0.5 ? 1 : 0; if (truth === 1 && predicted === 1) tp++; else if (truth === 0 && predicted === 0) tn++; else if (truth === 0) fp++; else fn++; });
  const accuracy = (tp + tn) / test.length, precision = tp + fp ? tp / (tp + fp) : null, recall = tp + fn ? tp / (tp + fn) : 0, specificity = tn + fp ? tn / (tn + fp) : 0;
  const f1=2*tp/(2*tp+fp+fn);
  const brier = mean(test.map((row) => (row.probability - row.truth) ** 2));
  const impossible=test.some(r=>r.truth===1?r.probability===0:r.probability===1);
  const logLoss=impossible?null:Math.max(0,-mean(test.map(r=>r.truth===1?Math.log(r.probability):Math.log1p(-r.probability))));
  const bins = Array.from({ length: 10 }, () => [] as { truth: number; probability: number }[]);
  test.forEach((row) => bins[Math.min(9, Math.floor(row.probability * 10))].push(row));
  const expectedCalibrationError = bins.reduce((sum, bin) => bin.length ? sum + bin.length / test.length * Math.abs(mean(bin.map((row) => row.probability)) - mean(bin.map((row) => row.truth))) : sum, 0);
  return complete(input, "ml-binary-holdout-evaluation", "Held-out binary classification evaluation", { threshold: 0.5, accuracy: round(accuracy), precision, recallSensitivity: round(recall), specificity: round(specificity), f1: round(f1), brierScore: round(brier), logLoss, logLossStatus:impossible?"Infinite (wrong class assigned probability zero); no finite loss":"Finite natural log; no clipping", expectedCalibrationError10Bin: round(expectedCalibrationError), truePositive: tp, trueNegative: tn, falsePositive: fp, falseNegative: fn }, [], [{ metric: "Accuracy", value: round(accuracy) }, { metric: "Brier score", value: round(brier) }], { trainRecords: trainIds.size, validationRecords: validationIds.size, testRecords: test.length, excludedTestRecords: excludedTest }, [{ assumption: "Test split was held out from training and tuning", met: false, testUsed: "ID overlap check only", note: "No cross-split ID overlap was detected, but procedural holdout must be confirmed by the researcher." }, { assumption: "Probability direction and positive class are correct", met: false, testUsed: "Researcher verification required", note: "The executor uses numeric class 1 and threshold 0.5 exactly as supplied." }], `evaluate_binary_holdout(truth=${truthColumn}, probability=${probabilityColumn}, split=${splitColumn}, id=${idColumn}, threshold=0.5)`, ["No model training, hyperparameter tuning, cross-validation, or threshold optimization was performed. Train/Validation rows use only split and sample ID; their labels/probabilities are not evaluated.", "Calibration error is descriptive, ten fixed equal-width bins, not a guarantee. Precision is null when no positive predictions; log loss null if mathematically infinite. No performance interval, procedural holdout verification or deployment claim."]);
}

function executeEngineeringError(input: SpecializedAnalysisInput): AnalysisOutput {
  const invalid = baseValidation(input); if (invalid) return failure(input, "engineering-error-analysis", invalid);
  const referenceColumn = input.outcomeVariable ?? input.plan.outcomeVariable;
  if(input.plan.predictorVariables.length!==1)return failure(input,"engineering-error-analysis","Exactly one prediction column required.");
  const predictedColumn = input.plan.predictorVariables[0];
  const missing = requireColumns(input, [referenceColumn, predictedColumn]); if (missing) return failure(input, "engineering-error-analysis", missing);
  const errors: number[] = [], references: number[] = [];
  let excluded = 0;
  for (const row of input.dataset.rawPreview ?? []) {
    const reference = finite(row[referenceColumn]), predicted = finite(row[predictedColumn]);
    if(reference===undefined||predicted===undefined)return failure(input,"engineering-error-analysis","Every reference/prediction pair must be finite numeric; no dropping.");
    references.push(reference); errors.push(predicted - reference);
  }
  if (errors.length < 2) return failure(input, "engineering-error-analysis", "At least two complete reference/prediction pairs are required.");
  const bias = mean(errors), mae = mean(errors.map(Math.abs)), rmse = Math.sqrt(mean(errors.map((value) => value ** 2)));
  const errorSd = Math.sqrt(variance(errors)), se = errorSd / Math.sqrt(errors.length), referenceRange = Math.max(...references) - Math.min(...references);
  const critical=studentTCritical95(errors.length-1);
  return complete(input, "engineering-error-analysis", "Engineering prediction/error analysis", { biasMeanError: round(bias), meanAbsoluteError: round(mae), rootMeanSquaredError: round(rmse), errorStandardDeviation: round(errorSd), biasStandardError:se,biasDf:errors.length-1,biasCiLower:errorSd>0?bias-critical*se:null,biasCiUpper:errorSd>0?bias+critical*se:null,biasCiStatus:errorSd>0?"95% Student-t, independent approximately normal paired errors assumed":"Not estimated: zero error variance", normalizedRmseByReferenceRange:referenceRange>0?rmse/referenceRange:null,referenceRange }, [], [{ metric: "Root mean squared error", value: round(rmse) }, { metric: "Mean absolute error", value: round(mae) }], { completePairs: errors.length, excludedPairs: excluded }, [{ assumption: "Reference values and prediction units are comparable", met: false, testUsed: "Researcher verification required" }, { assumption: "Pairing, independence and approximate normality of errors for bias interval", met: false, testUsed: "Complete-row structure only", note: "Row completeness does not establish scientific pairing or predictive validity." }], `prediction_error(reference=${referenceColumn}, predicted=${predictedColumn})`);
}

function executeCronbachAlpha(input: SpecializedAnalysisInput): AnalysisOutput {
  const invalid = baseValidation(input); if (invalid) return failure(input, "cronbach-alpha", invalid);
  const items = (input.outcomeVariable ?? input.plan.outcomeVariable).split(",").map((item) => item.trim()).filter(Boolean);
  if (items.length < 2||items.length>30||input.plan.predictorVariables.length) return failure(input, "cronbach-alpha", "Exactly 2–30 distinct comma-separated numeric item columns required; no extra predictors.");
  const missing = requireColumns(input, items); if (missing) return failure(input, "cronbach-alpha", missing);
  const matrix: number[][] = []; let excluded = 0;
  for (const row of input.dataset.rawPreview ?? []) {
    const values = items.map((item) => finite(row[item]));
    if(values.some(value=>value===undefined))return failure(input,"cronbach-alpha","Every item response must be finite numeric; no dropping.");
    matrix.push(values as number[]);
  }
  if (matrix.length < 3) return failure(input, "cronbach-alpha", "At least three complete respondent records are required.");
  const itemVariances = items.map((_, index) => variance(matrix.map((row) => row[index])));
  if(itemVariances.some(v=>v<=0))return failure(input,"cronbach-alpha","Constant or degenerate item; reliability not estimated.");
  const totalScores = matrix.map((row) => row.reduce((sum, value) => sum + value, 0));
  const totalVariance = variance(totalScores);
  if (totalVariance <= 0) return failure(input, "cronbach-alpha", "Total-score variance must be positive.");
  const alpha = items.length / (items.length - 1) * (1 - itemVariances.reduce((sum, value) => sum + value, 0) / totalVariance);
  return complete(input, "cronbach-alpha", "Cronbach's alpha internal-consistency analysis", { cronbachAlpha: round(alpha), itemCount: items.length, itemVariances: Object.fromEntries(items.map((item, index) => [item, round(itemVariances[index])])), totalScoreVariance: round(totalVariance) }, [], [{ metric: "Cronbach's alpha", value: round(alpha) }], { completeRespondents: matrix.length, excludedRespondents: excluded, items: items.length }, [{ assumption: "Items form a substantively appropriate scale", met: false, testUsed: "Researcher verification required", note: "Alpha does not establish unidimensionality or validity." }, { assumption: "Items are numeric and complete for included respondents", met: true, testUsed: "Deterministic complete-case validation" }], `cronbach_alpha(items=${items.join(",")})`, ["Internal consistency is not evidence of unidimensionality, construct validity, or test-retest reliability. Negative alpha is preserved; no confidence interval or automatic item reversal."]);
}

const enabled = (id: string, family: SpecializedAnalysisFamily["id"], label: string, aliases: string[], requiredInputs: string[], execute: (input: SpecializedAnalysisInput) => AnalysisOutput): AnalysisMethodDefinition<SpecializedAnalysisInput> => ({
  id, family, label, aliases, availability: "Enabled", compatibleVariableTypes: { inputs: ["Numeric", "Categorical", "ID"] }, requiredInputs,
  assumptions: ["Researcher-confirmed scientific meaning and design"], outputSchema: { result: "AnalysisOutput", estimates: "method-specific deterministic estimates", provenance: "dataset hash, plan ID, method ID and reproducibility hash" },
  diagnostics: [{ id: "input-contract", label: "Input contract", description: "Approval, columns, finite values, counts, and method-specific constraints." }],
  reproducibility: { deterministic: true, recordsDatasetHash: true, recordsPlanId: true, emitsCode: false }, execute:(input)=>{try{return execute(input);}catch(e){return failure(input,id,e instanceof Error?e.message:"Local specialized computation failed safely.");}},
});

const disabled = (id: string, family: SpecializedAnalysisFamily["id"], label: string, aliases: string[], availability: "Planned" | "Unavailable", reason: string): AnalysisMethodDefinition<SpecializedAnalysisInput> => ({
  id, family, label, aliases, availability, availabilityReason: reason, compatibleVariableTypes: {}, requiredInputs: [], assumptions: [],
  outputSchema: { status: `${availability}: no executable output schema` }, diagnostics: [],
  reproducibility: { deterministic: false, recordsDatasetHash: false, recordsPlanId: false, emitsCode: false },
});

export function registerSpecializedAnalysisMethods(registry: AnalysisMethodRegistry): void {
  [
    enabled("fixed-effect-meta-analysis", "meta-analysis", "Fixed-effect inverse-variance meta-analysis", ["fixed effect meta analysis"], ["approved study-level dataset", "effect estimate", "positive standard error"], executeFixedEffectMetaAnalysis),
    enabled("ml-binary-holdout-evaluation", "ml-evaluation", "Held-out binary classification evaluation", ["binary ML evaluation", "machine learning test evaluation"], ["truth 0/1", "predicted probability", "Train/Validation/Test split", "sample ID"], executeMlBinaryEvaluation),
    enabled("engineering-error-analysis", "engineering-computational", "Engineering prediction/error analysis", ["simulation error analysis", "prediction error analysis"], ["reference values", "predicted or simulated values"], executeEngineeringError),
    enabled("cronbach-alpha", "survey-psychometrics", "Cronbach's alpha", ["internal consistency reliability"], ["two or more numeric scale items"], executeCronbachAlpha),
    disabled("random-effects-meta-analysis", "meta-analysis", "Random-effects meta-analysis", ["REML meta analysis"], "Planned", "Validated tau-squared estimation, small-sample uncertainty, and effect-scale contracts are not implemented."),
    disabled("meta-regression", "meta-analysis", "Meta-regression", [], "Planned", "Moderator encoding, study-level dependence, and robust uncertainty contracts are not implemented."),
    disabled("ml-cross-validation", "ml-evaluation", "Cross-validation evaluation", ["k fold cross validation"], "Unavailable", "Fold assignments and out-of-fold predictions cannot be generated or trusted by the current execution contract."),
    disabled("ml-model-training", "ml-evaluation", "Machine-learning model training", ["train machine learning model"], "Unavailable", "Training, tuning, preprocessing pipelines, seeds, and leakage-safe provenance are not implemented."),
    disabled("ml-roc-auc", "ml-evaluation", "Machine-learning ROC/AUC evaluation", [], "Planned", "Score direction, class polarity, uncertainty, and threshold contracts are not implemented."),
    disabled("design-of-experiments", "engineering-computational", "Design of experiments", ["DOE analysis"], "Planned", "Factor coding, randomization, blocking, alias structure, and response-model contracts are not implemented."),
    disabled("global-sensitivity-analysis", "engineering-computational", "Global sensitivity analysis", ["Sobol sensitivity"], "Planned", "Sampling design, parameter distributions, convergence, and estimator uncertainty are not implemented."),
    disabled("simulation-uncertainty-propagation", "engineering-computational", "Simulation uncertainty propagation", ["Monte Carlo uncertainty"], "Planned", "Input distributions, dependence, random seeds, convergence, and model provenance contracts are not implemented."),
    disabled("factor-analysis", "survey-psychometrics", "Exploratory factor analysis", ["EFA"], "Planned", "Correlation choice, factor retention, rotation, missingness, and adequacy diagnostics are not implemented."),
    disabled("item-response-theory", "survey-psychometrics", "Item response theory", ["IRT analysis"], "Unavailable", "Item model, identification, estimation, fit, and differential-item-functioning contracts are not implemented."),
  ].forEach((method) => registry.register(method));
}
