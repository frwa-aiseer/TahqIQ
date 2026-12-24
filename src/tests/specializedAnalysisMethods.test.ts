import { describe, expect, it } from "vitest";
import type { AnalysisPlan, DatasetRecord } from "../types";
import { analysisMethodRegistry, executeRegisteredAnalysisMethod } from "../lib/statsEngine";
import { SPECIALIZED_ANALYSIS_FAMILIES } from "../lib/specializedAnalysisMethods";

const makeDataset = (rows: Record<string, unknown>[]): DatasetRecord => ({
  id: "specialized-golden", filename: "specialized.csv", fileHash: "sha256-specialized-golden",
  uploadDate: "2026-09-08T00:00:00.000Z", recordCount: rows.length, variableCount: Object.keys(rows[0] ?? {}).length,
  variables: Object.keys(rows[0] ?? {}).map((name) => ({ name, type: name === "id" ? "ID" : name === "split" ? "Categorical" : "Numeric", missingCount: 0, uniqueValues: rows.length })),
  missingnessPercent: 0, isAnonymizedConfirmed: true, state: "Approved for Analysis", rawPreview: rows,
});

const makePlan = (method: string, outcome: string, predictors: string[]): AnalysisPlan => ({
  id: `plan-${method}`, title: method, researchQuestionId: "rq-specialized", outcomeVariable: outcome,
  predictorVariables: predictors, statisticalMethod: method, assumptions: [], effectSizeMeasure: "Method-specific",
  significanceThreshold: 0.05, missingDataStrategy: "Complete cases", status: "Approved", state: "Approved", isPreregistered: false,
});

describe("specialized analysis capability families", () => {
  it("exposes all four extensible families with implemented and disabled capabilities", () => {
    expect(SPECIALIZED_ANALYSIS_FAMILIES.map((family) => family.id)).toEqual([
      "meta-analysis", "ml-evaluation", "engineering-computational", "survey-psychometrics",
    ]);
    SPECIALIZED_ANALYSIS_FAMILIES.forEach((family) => {
      const methods = analysisMethodRegistry.list().filter((method) => method.family === family.id);
      expect(methods.some((method) => method.availability === "Enabled")).toBe(true);
      expect(methods.some((method) => method.availability !== "Enabled")).toBe(true);
    });
  });

  it("matches a fixed-effect inverse-variance meta-analysis golden fixture", () => {
    const rows = [{ effect: 0.2, se: 0.1 }, { effect: 0.5, se: 0.2 }, { effect: 0.1, se: 0.1 }];
    const plan = makePlan("fixed-effect-meta-analysis", "effect", ["se"]);
    const output = executeRegisteredAnalysisMethod(plan.statisticalMethod, { dataset: makeDataset(rows), plan });
    expect(output.numericResults.pooledEstimate).toBeCloseTo(.1888888888888889,12);
    expect(output.numericResults.pValue).toBeCloseTo(.004606532263391774,12);
    expect(output.numericResults.ciLower).toBeCloseTo(.05822462325288527,12);
    expect(output.numericResults.ciUpper).toBeCloseTo(.3195531545248925,12);
    expect(output.numericResults.qPValue).toBeCloseTo(.19966564006790188,12);
    expect(output.reproductionStatus).toBe("Not Independently Reproduced");
    expect(output.numericResults.standardError).toBeCloseTo(0.066667, 5);
    expect(output.numericResults.z).toBeCloseTo(2.833333, 5);
    expect(output.numericResults.cochranQ).toBeCloseTo(3.222222, 5);
    expect(output.numericResults.iSquaredPercent).toBeCloseTo(37.931034, 5);
    expect(output.numericResults.counts).toEqual({ includedStudies: 3, excludedStudies: 0 });
  });

  it("evaluates only an explicit held-out ML test split with metrics and calibration", () => {
    const rows = [
      { id: "T1", split: "Train", truth: 0, probability: 0.2 }, { id: "T2", split: "Train", truth: 1, probability: 0.7 },
      { id: "V1", split: "Validation", truth: 1, probability: 0.6 },
      { id: "S1", split: "Test", truth: 1, probability: 0.9 }, { id: "S2", split: "Test", truth: 1, probability: 0.8 },
      { id: "S3", split: "Test", truth: 0, probability: 0.4 }, { id: "S4", split: "Test", truth: 0, probability: 0.6 },
    ];
    const plan = makePlan("ml-binary-holdout-evaluation", "truth", ["probability", "split", "id"]);
    const output = executeRegisteredAnalysisMethod(plan.statisticalMethod, { dataset: makeDataset(rows), plan });
    expect(output.numericResults.accuracy).toBe(0.75);
    expect(output.numericResults.precision).toBeCloseTo(0.666667, 5);
    expect(output.numericResults.recallSensitivity).toBe(1);
    expect(output.numericResults.specificity).toBe(0.5);
    expect(output.numericResults.f1).toBe(0.8);
    expect(output.numericResults.brierScore).toBeCloseTo(.14250000000000002,12);
    expect(output.numericResults.logLoss).toBeCloseTo(.4389051056530454,12);
    expect(output.numericResults.expectedCalibrationError10Bin).toBeCloseTo(.325,12);
    expect(output.numericResults.counts).toEqual({ trainRecords: 2, validationRecords: 1, testRecords: 4, excludedTestRecords: 0 });
    expect(output.warnings.join(" ")).toMatch(/No model training.*cross-validation.*threshold optimization/);
    expect(output.assumptionChecks[0].met).toBe(false);
  });

  it("detects cross-split ID leakage and returns no metrics", () => {
    const rows = [
      { id: "A", split: "Train", truth: 0, probability: 0.1 }, { id: "A", split: "Test", truth: 1, probability: 0.9 },
      { id: "B", split: "Test", truth: 0, probability: 0.2 },
    ];
    const plan = makePlan("ml-binary-holdout-evaluation", "truth", ["probability", "split", "id"]);
    const output = executeRegisteredAnalysisMethod(plan.statisticalMethod, { dataset: makeDataset(rows), plan });
    expect(output.executionStatus).toBe("Failed");
    expect(output.numericResults.reason).toContain("leakage detected");
    expect(output.effectSizes).toEqual([]);
  });

  it("matches an engineering error-analysis golden fixture", () => {
    const rows = [{ reference: 1, predicted: 1.2 }, { reference: 2, predicted: 1.8 }, { reference: 3, predicted: 3.1 }];
    const plan = makePlan("engineering-error-analysis", "reference", ["predicted"]);
    const output = executeRegisteredAnalysisMethod(plan.statisticalMethod, { dataset: makeDataset(rows), plan });
    expect(output.numericResults.biasMeanError).toBeCloseTo(.03333333333333336,12);
    expect(output.numericResults.biasStandardError).toBeCloseTo(.12018504251546631,12);
    expect(output.numericResults.biasCiLower).toBeCloseTo(-.48378116792089293,10);
    expect(output.numericResults.biasCiUpper).toBeCloseTo(.5504478345875596,10);
    expect(output.numericResults.meanAbsoluteError).toBeCloseTo(0.166667, 5);
    expect(output.numericResults.rootMeanSquaredError).toBeCloseTo(0.173205, 5);
    expect(output.numericResults.normalizedRmseByReferenceRange).toBeCloseTo(0.086603, 5);
  });

  it("matches a Cronbach alpha golden fixture without claiming validity", () => {
    const rows = [[1, 2, 1], [2, 3, 2], [3, 4, 4], [4, 5, 5]].map(([i1, i2, i3]) => ({ i1, i2, i3 }));
    const plan = makePlan("cronbach-alpha", "i1,i2,i3", []);
    const output = executeRegisteredAnalysisMethod(plan.statisticalMethod, { dataset: makeDataset(rows), plan });
    expect(output.numericResults.cronbachAlpha).toBeCloseTo(.9827586206896551,12);
    expect(output.numericResults.totalScoreVariance).toBeCloseTo(19.333333, 5);
    expect(output.numericResults.counts).toEqual({ completeRespondents: 4, excludedRespondents: 0, items: 3 });
    expect(output.assumptionChecks[0]).toMatchObject({ met: false });
    expect(output.warnings[0]).toMatch(/not evidence of unidimensionality.*validity/i);
  });

  it("rejects missing, truncated, duplicate column, invalid or degenerate inputs without fabricated results",()=>{
    const cases:[string,string,string[],Record<string,unknown>[]][]=[
      ["fixed-effect-meta-analysis","effect",["se"],[{effect:1,se:1},{effect:2,se:0}]],
      ["fixed-effect-meta-analysis","effect",["se"],[{effect:1,se:1},{effect:2,se:1e-20}]],
      ["engineering-error-analysis","reference",["predicted"],[{reference:1,predicted:1},{reference:2,predicted:null}]],
      ["cronbach-alpha","a,a",[],[{a:1},{a:2},{a:3}]],
      ["cronbach-alpha","a,b",[],[{a:1,b:2},{a:2,b:2},{a:3,b:2}]],
      ["cronbach-alpha","a,b",[],[{a:1,b:3},{a:2,b:2},{a:3,b:1}]],
    ];
    for(const [method,outcome,predictors,rows] of cases){
      const plan=makePlan(method,outcome,predictors),dataset=makeDataset(rows);
      const out=executeRegisteredAnalysisMethod(method,{dataset,plan});
      expect(out.executionStatus).toBe("Failed");expect(out.pValues).toEqual([]);expect(out.effectSizes).toEqual([]);
      expect(executeRegisteredAnalysisMethod(method,{dataset:{...dataset,recordCount:999},plan}).executionStatus).toBe("Failed");
    }
  });
  it("holds undefined probability metrics, rejects same-split duplicates and trimmed leakage in any row order",()=>{
    const plan=makePlan("ml-binary-holdout-evaluation","truth",["probability","split","id"]);
    const rows=[{id:"A",split:"Train",truth:0,probability:.2},{id:"B",split:"Test",truth:1,probability:0},{id:"C",split:"Test",truth:0,probability:0}];
    const run=(r:Record<string,unknown>[])=>executeRegisteredAnalysisMethod(plan.statisticalMethod,{dataset:makeDataset(r),plan});
    const out=run(rows);expect(out.executionStatus).toBe("Completed");expect(out.numericResults.precision).toBeNull();expect(out.numericResults.logLoss).toBeNull();expect(out.numericResults.logLossStatus).toContain("Infinite");expect(out.numericResults.f1).toBe(0);
    expect(run([...rows,{...rows[1]}]).executionStatus).toBe("Failed");
    expect(run([rows[1],{...rows[0],id:" B ",split:" Train "},rows[2]]).executionStatus).toBe("Failed");
    expect(run([rows[0],{...rows[1],truth:"1"},rows[2]]).executionStatus).toBe("Failed");
    expect(run([rows[0],{...rows[1],probability:null},rows[2]]).executionStatus).toBe("Failed");
    expect(run([rows[0],{...rows[1],probability:1},rows[2]]).numericResults.logLoss).toBe(0);
  });
  it("handles zero error variance and reference range as undefined inference, and retains valid negative alpha",()=>{
    const m=makePlan("engineering-error-analysis","reference",["predicted"]);
    const r=executeRegisteredAnalysisMethod(m.statisticalMethod,{dataset:makeDataset([{reference:2,predicted:3},{reference:2,predicted:3},{reference:2,predicted:3}]),plan:m});
    expect(r.executionStatus).toBe("Completed");expect(r.numericResults.biasMeanError).toBe(1);expect(r.numericResults.biasCiLower).toBeNull();expect(r.numericResults.normalizedRmseByReferenceRange).toBeNull();
    const a=makePlan("cronbach-alpha","a,b",[]);const n=executeRegisteredAnalysisMethod(a.statisticalMethod,{dataset:makeDataset([{a:1,b:4},{a:2,b:3},{a:3,b:3},{a:4,b:1}]),plan:a});
    expect(n.executionStatus).toBe("Completed");expect(n.numericResults.cronbachAlpha).toBeLessThan(0);
    expect(n.reproductionStatus).toBe("Not Independently Reproduced");
  });

  it("marks broader specialized methods Planned/Unavailable with no executor", () => {
    const ids = ["random-effects-meta-analysis", "meta-regression", "ml-cross-validation", "ml-model-training", "ml-roc-auc", "design-of-experiments", "global-sensitivity-analysis", "simulation-uncertainty-propagation", "factor-analysis", "item-response-theory"];
    ids.forEach((id) => {
      const method = analysisMethodRegistry.get(id);
      expect(["Planned", "Unavailable"]).toContain(method?.availability);
      expect(method?.availabilityReason).toBeTruthy();
      expect(method?.execute).toBeUndefined();
      expect(() => analysisMethodRegistry.execute(id, {})).toThrow();
    });
  });
});
