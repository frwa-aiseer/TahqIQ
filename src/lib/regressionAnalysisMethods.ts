import type { AnalysisOutput, AnalysisPlan, DatasetRecord } from "../types";
import type { AnalysisMethodDefinition, AnalysisMethodRegistry } from "./analysisMethodRegistry";
import { linearRegressionGoverned, logisticRegressionGoverned, LINEAR_VERSION, LOGISTIC_VERSION } from "./governedStatistics";
import { isResearcherApprovedAnalysisPlan } from "./analysisLifecycle";

export interface RegressionAnalysisInput {
  dataset: DatasetRecord;
  plan: AnalysisPlan;
  outcomeVariable?: string;
  alpha?: number;
}

type RegressionData = { y: number[]; x: number[]; predictors: string[] };
const SOFTWARE = "TehqIQ bounded regression local preview (not independent reproduction)";

function hash(text: string): string {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return `fnv1a-${(value >>> 0).toString(16).padStart(8, "0")}`;
}

function fail(input: RegressionAnalysisInput, method: string, reason: string): AnalysisOutput {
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

function validateAndExtract(input: RegressionAnalysisInput, binary: boolean): RegressionData | string {
  const {dataset,plan}=input;
  if(!dataset||!plan||!["Approved for Analysis","Locked"].includes(dataset.state??"")||!isResearcherApprovedAnalysisPlan(plan))return "Exact approved dataset and researcher-approved plan required.";
  const rows=dataset.rawPreview??[],outcome=plan.outcomeVariable,predictors=plan.predictorVariables;
  if(input.outcomeVariable!==undefined&&input.outcomeVariable!==outcome)return "Client outcome override is unavailable.";
  if(!outcome||predictors.length!==1||predictors[0]===outcome||plan.covariates?.length)return "Multiple predictors or singular mappings are unavailable; exactly one distinct numeric predictor required.";
  if((input.alpha??plan.significanceThreshold)!==.05||plan.significanceThreshold!==.05)return "Only alpha 0.05 is supported.";
  if(!dataset.isAnonymizedConfirmed||rows.length!==dataset.recordCount||rows.length<4||rows.length>1000)return "Complete anonymized dataset, not a truncated preview, required.";
  const y:number[]=[],x:number[]=[];
  for(const row of rows){const a=row[outcome],b=row[predictors[0]];if(binary&&(a!==0&&a!==1))return "Binary outcome requires numeric classes 0 and 1.";if(typeof a!=="number"||typeof b!=="number"||!Number.isFinite(a)||!Number.isFinite(b))return "No missing or nonnumeric rows are allowed.";y.push(a);x.push(b);}
  return {y,x,predictors};
}
function complete(input: RegressionAnalysisInput, method: string, label: string, numericResults: AnalysisOutput["numericResults"], pValues: AnalysisOutput["pValues"], effectSizes: AnalysisOutput["effectSizes"], code: string, counts: Record<string, number>, warnings: string[] = []): AnalysisOutput {
  const timestamp = new Date().toISOString();
  const reproducibilityHash = hash(JSON.stringify({ method, datasetHash: input.dataset.fileHash, planId: input.plan.id, numericResults, counts }));
  return {
    id: `an-${method}-${Date.now()}`, analysisPlanId: input.plan.id, planId: input.plan.id, datasetHash: input.dataset.fileHash,
    executionTimestamp: timestamp, softwareEnvironment: SOFTWARE, summaryText: `${label} fitted to ${counts.completeObservations} complete observations.`,
    numericResults: { ...numericResults, counts }, pValues, effectSizes,
    assumptionChecks: [
      { assumption: "Observations and model specification are appropriate", met: false, testUsed: "Researcher verification required", note: "Independence, sampling design, causal interpretation, and specification cannot be established from values alone." },
      { assumption: "Predictor matrix has full rank", met: true, testUsed: "Bounded validated model rank check" },
    ],
    isReproduced: false, reproducibilityHash, executionStatus: "Completed", state: "Completed",
    isResearcherSupplied: false, reproductionStatus: "Not Independently Reproduced", code,
    packageVersions: { TehqIQ_Regression_Engine: method==="linear-regression"?LINEAR_VERSION:LOGISTIC_VERSION },
    parameters: { method, outcomeVariable: input.outcomeVariable ?? input.plan.outcomeVariable, predictorVariables: input.plan.predictorVariables.join(",") },
    logs: [`[${timestamp}] Fitted ${method} using dataset hash ${input.dataset.fileHash} and plan ${input.plan.id}.`], warnings,
  };
}

function executeLinearRegression(input: RegressionAnalysisInput): AnalysisOutput {
  const data=validateAndExtract(input,false);if(typeof data==="string")return fail(input,"linear-regression",data);
  try{const r=linearRegressionGoverned(data.y,data.x),coefficients={Intercept:r.coefficients.intercept,[data.predictors[0]]:r.coefficients.slope};
  return complete(input,"linear-regression","Simple ordinary least-squares linear regression",{coefficients,rSquared:r.rSquared,adjustedRSquared:r.adjustedRSquared,residualStandardError:r.rmse,residualDf:r.df,sse:r.sse},Object.entries(coefficients).map(([name,c])=>({test:name+" coefficient",pValue:c.pValue,significant:c.pValue<.05,formatted:c.pValue===0?"p below numerical representation":c.pValue<.001?"p < 0.001":"p = "+c.pValue.toFixed(4)})),[{metric:"In-sample R squared",value:r.rSquared}],"linear-centered-ols-student-t-v1",{completeObservations:r.n,excludedObservations:0},["Local preview only; not independent reproduction, no causal or manuscript approval. Use governed exact server workflow."]);}
  catch(e){return fail(input,"linear-regression",e instanceof Error?e.message:"Local computation failed.");}
}
function executeLogisticRegression(input: RegressionAnalysisInput): AnalysisOutput {
  const data=validateAndExtract(input,true);if(typeof data==="string")return fail(input,"binary-logistic-regression",data);
  try{const r=logisticRegressionGoverned(data.y,data.x),coefficients={Intercept:r.coefficients.intercept,[data.predictors[0]]:r.coefficients.slope};
  return complete(input,"binary-logistic-regression","Simple binary logistic regression",{coefficients,logLikelihood:r.logLikelihood,deviance:r.deviance,iterations:r.iterations,converged:"Yes"},Object.entries(coefficients).map(([name,c])=>({test:name+" coefficient",pValue:c.pValue,significant:c.pValue<.05,formatted:c.pValue===0?"p below numerical representation":c.pValue<.001?"p < 0.001":"p = "+c.pValue.toFixed(4)})),r.coefficients.slope.oddsRatio===null?[]:[{metric:"Odds ratio per predictor unit",value:r.coefficients.slope.oddsRatio}],"logistic-centered-mle-wald-v1",{completeObservations:r.n,events:r.events,nonEvents:r.nonEvents,excludedObservations:0},["Local preview only, asymptotic Wald inference; no clinical prediction, independent reproduction or manuscript approval. Use governed exact server workflow."]);}
  catch(e){return fail(input,"binary-logistic-regression",e instanceof Error?e.message:"Local computation failed.");}
}

const enabled = (id: string, label: string, aliases: string[], execute: (input: RegressionAnalysisInput) => AnalysisOutput): AnalysisMethodDefinition<RegressionAnalysisInput> => ({
  id, family: "regression", label, aliases, availability: "Enabled",
  compatibleVariableTypes: { outcome: ["Numeric"], predictors: ["Numeric"] },
  requiredInputs: ["approved dataset", "approved analysis plan", "outcome variable", "exactly one numeric predictor"],
  assumptions: ["Independent observations", "Correct model specification", "Full-rank predictor matrix"],
  outputSchema: { result: "AnalysisOutput", coefficients: "estimate, standard error, test statistic, p-value and confidence interval", provenance: "dataset hash, plan ID, method ID and reproducibility hash" },
  diagnostics: [{ id: "matrix-rank", label: "Identifiability", description: "Fails if the fitted predictor matrix is singular." }, { id: "assumption-review", label: "Researcher assumption review", description: "Design and specification assumptions remain unverified." }],
  reproducibility: { deterministic: true, recordsDatasetHash: true, recordsPlanId: true, emitsCode: true }, execute,
});

const disabled = (id: string, family: string, label: string, aliases: string[], availability: "Planned" | "Unavailable", reason: string): AnalysisMethodDefinition<RegressionAnalysisInput> => ({
  id, family, label, aliases, availability, availabilityReason: reason,
  compatibleVariableTypes: {}, requiredInputs: [], assumptions: [],
  outputSchema: { status: `${availability}: no executable output schema` }, diagnostics: [],
  reproducibility: { deterministic: false, recordsDatasetHash: false, recordsPlanId: false, emitsCode: false },
});

export function registerRegressionSurvivalDiagnosticMethods(registry: AnalysisMethodRegistry): void {
  [
    enabled("linear-regression", "Simple ordinary least-squares linear regression", ["OLS regression","Ordinary least-squares linear regression"], executeLinearRegression),
    enabled("binary-logistic-regression", "Simple binary logistic regression", ["logistic regression", "binomial logistic regression"], executeLogisticRegression),
    disabled("multiple-linear-regression", "regression", "Multiple linear regression", ["Multivariable linear regression"], "Planned", "Validated multi-predictor model not implemented."),
    disabled("multiple-logistic-regression", "regression", "Multiple logistic regression", ["Multivariable logistic regression"], "Planned", "Validated multi-predictor model not implemented."),
    disabled("poisson-regression", "count-regression", "Poisson regression", ["Poisson count model"], "Planned", "A validated count-outcome and overdispersion diagnostic contract is not implemented."),
    disabled("negative-binomial-regression", "count-regression", "Negative-binomial regression", ["negative binomial model"], "Planned", "A validated dispersion estimator and count-outcome contract are not implemented."),
    disabled("kaplan-meier", "survival", "Kaplan–Meier estimator", ["Kaplan Meier survival analysis"], "Planned", "Validated time-to-event, censoring, strata, and risk-table contracts are not implemented."),
    disabled("cox-proportional-hazards", "survival", "Cox proportional-hazards model", ["Cox regression"], "Planned", "Validated censoring, ties, and proportional-hazards diagnostics are not implemented."),
    disabled("diagnostic-sensitivity-specificity", "diagnostic", "Sensitivity and specificity", ["diagnostic accuracy"], "Unavailable", "Reference-standard polarity, index-test threshold, and indeterminate-result contracts are not configured."),
    disabled("diagnostic-roc-auc", "diagnostic", "ROC curve and AUC", ["ROC AUC", "receiver operating characteristic"], "Unavailable", "Reference-standard polarity, score direction, threshold, and uncertainty contracts are not configured."),
  ].forEach((definition) => registry.register(definition));
}
