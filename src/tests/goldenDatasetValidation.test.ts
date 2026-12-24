import {describe,it,expect} from "vitest";
import {analysisMethodRegistry,executeRegisteredAnalysisMethod,executePairedCrossoverAnalysis,generateAnalysisFiguresAndTables} from "../lib/statsEngine";
import {bootstrapIndependentMeans} from "../lib/governedStatistics";
import type {AnalysisPlan,DatasetRecord} from "../types";

type Row=Record<string,unknown>;
const datasets=(rows:Row[]):DatasetRecord=>({id:"synthetic-golden",filename:"synthetic.csv",fileHash:"synthetic-golden-hash",uploadDate:"2026-01-01",recordCount:rows.length,variableCount:Object.keys(rows[0]||{}).length,variables:Object.keys(rows[0]||{}).map(name=>({name,type:"Numeric",missingCount:0,uniqueValues:rows.length})),missingnessPercent:0,isAnonymizedConfirmed:true,state:"Approved for Analysis",rawPreview:rows});
const plans=(method:string,outcome:string,predictors:string[]):AnalysisPlan=>({id:"plan-"+method,title:"Synthetic "+method,researchQuestionId:"q",outcomeVariable:outcome,predictorVariables:predictors,statisticalMethod:method,assumptions:[],effectSizeMeasure:"Method-specific",significanceThreshold:.05,missingDataStrategy:"Complete cases",status:"Approved",state:"Approved",isPreregistered:false});
const groups=(a:number[][])=>a.flatMap((v,i)=>v.map(score=>({score,group:String.fromCharCode(65+i)})));
const paired=[[6,8],[9,12],[8,7],[11,15],[6,9]].map(([a,b],i)=>({id:"u"+i,a,b}));
const logistic=[0,0,1,0,1,1,0,1].map((y,x)=>({x,y}));
const repeated=[[2,4,8],[3,5,9],[4,5,7],[5,9,12],[6,8,10],[5,7,14],[4,8,11]].map(([a,b,c])=>({a,b,c}));
const cross=([["AB",[5,8,6,9]],["BA",[-1,-3,0,-2]]] as [string,number[]][]).flatMap(([seq,d])=>d.flatMap((v,i)=>[{id:seq+i,seq,period:1,condition:seq[0],value:10+i},{id:seq+i,seq,period:2,condition:seq[1],value:10+i+v}]));
const goldens:{method:string;rows:Row[];outcome:string;predictors:string[];field:string;value:number}[]=[
 {method:"independent-t",rows:groups([[1,2,3],[4,5,6]]),outcome:"score",predictors:["group"],field:"pValue",value:.021311641128756713},
 {method:"mann-whitney",rows:groups([[1,2,3],[4,5,6]]),outcome:"score",predictors:["group"],field:"pValue",value:.1},
 {method:"paired-t",rows:paired,outcome:"b",predictors:["a"],field:"pValue",value:.06280761100070112},
 {method:"wilcoxon-signed-rank",rows:paired,outcome:"b",predictors:["a"],field:"pValue",value:.125},
 {method:"one-way-anova",rows:groups([[2,3,4,6],[5,6,7,9,10],[8,9,11,14]]),outcome:"score",predictors:["group"],field:"f",value:9.729253706889486},
 {method:"kruskal-wallis",rows:groups([[1,2,3,4,5],[4,5,6,7,8],[6,7,8,9,10]]),outcome:"score",predictors:["group"],field:"h",value:9.641081081081081},
 {method:"repeated-measures-anova",rows:repeated,outcome:"a",predictors:["b","c"],field:"pValue",value:3.2222470005770324e-05},
 {method:"linear-regression",rows:[2,5,4,8,9,10,15,14].map((y,i)=>({y,x:i+1})),outcome:"y",predictors:["x"],field:"coefficients.x.estimate",value:1.8214285714285714},
 {method:"binary-logistic-regression",rows:logistic,outcome:"y",predictors:["x"],field:"coefficients.x.estimate",value:.4332014766600124},
 {method:"fixed-effect-meta-analysis",rows:[{effect:.2,se:.1},{effect:.5,se:.2},{effect:.1,se:.1}],outcome:"effect",predictors:["se"],field:"pooledEstimate",value:.1888888888888889},
 {method:"ml-binary-holdout-evaluation",rows:[{id:"train",split:"Train",truth:0,p:0},...[[1,.9],[1,.8],[0,.4],[0,.6]].map(([truth,p],i)=>({id:"test"+i,split:"Test",truth,p}))],outcome:"truth",predictors:["p","split","id"],field:"logLoss",value:.4389051056530454},
 {method:"engineering-error-analysis",rows:[{a:1,b:1.2},{a:2,b:1.8},{a:3,b:3.1}],outcome:"a",predictors:["b"],field:"rootMeanSquaredError",value:.1732050807568877},
 {method:"cronbach-alpha",rows:[[1,2,1],[2,3,2],[3,4,4],[4,5,5]].map(([a,b,c])=>({a,b,c})),outcome:"a,b,c",predictors:[],field:"cronbachAlpha",value:.9827586206896551},
 {method:"paired-crossover-comparison",rows:cross,outcome:"value",predictors:["condition","id","period","seq"],field:"treatmentContrast.meanDifference",value:4.25},
];
const get=(o:any,path:string)=>path.split(".").reduce((v,k)=>v?.[k],o);
describe("Exhaustive enabled registry independent golden-dataset coverage",()=>{
 it("requires exact unique fixture mapping for every enabled method and no disabled executor",()=>{
  const methods=analysisMethodRegistry.list(),enabled=methods.filter(m=>m.availability==="Enabled").map(m=>m.id).sort();
  expect(goldens.map(g=>g.method).sort()).toEqual(enabled);expect(new Set(enabled).size).toBe(14);
  for(const m of methods.filter(m=>m.availability!=="Enabled")){expect(m.execute).toBeUndefined();expect(m.availabilityReason).toBeTruthy();expect(()=>analysisMethodRegistry.execute(m.id,{})).toThrow();}
 });
 it.each(goldens)("$method executes exact golden and rejects truncated input",g=>{
  const dataset=datasets(g.rows),plan=plans(g.method,g.outcome,g.predictors);
  const r=executeRegisteredAnalysisMethod(g.method,{dataset,plan});
  expect(r.executionStatus).toBe("Completed");expect(get(r.numericResults,g.field)).toBeCloseTo(g.value,9);expect(r.reproductionStatus).toBe("Not Independently Reproduced");
  const b=executeRegisteredAnalysisMethod(g.method,{dataset:{...dataset,recordCount:dataset.recordCount+1},plan});
  expect(b.executionStatus).toBe("Failed");expect(b.pValues).toEqual([]);
 });
 it("governed-only bootstrap reference is separately covered, deterministic seed and invalid bounds",()=>{
  const r=bootstrapIndependentMeans([1,2,3],[4,5,6],{seed:12345,replicates:100});
  expect(r.summary.replicateMean).toBeCloseTo(-2.8433333333333333,12);expect(r.summary.percentileLower95).toBeCloseTo(-4.175,12);expect(r.summary.percentileUpper95).toBeCloseTo(-1.6666666666666667,12);
  expect(bootstrapIndependentMeans([1,2,3],[4,5,6],{seed:12345,replicates:100})).toEqual(r);
  expect(()=>bootstrapIndependentMeans([1,2,3],[4,5,6],{seed:-1,replicates:100})).toThrow();
 });
 it("matched wide and row-shuffled long preserve actual B−A, no fabricated period or carryover",()=>{
  const p=plans("paired-crossover-comparison","a,b",[]),d=datasets(paired),r=executePairedCrossoverAnalysis({dataset:d,plan:p});
  expect(r.numericResults.mean_diff).toBeCloseTo(2.2,12);expect(r.numericResults.t_stat).toBeCloseTo(2.5574480523640246,12);expect(r.numericResults.ci_lower_diff).toBeCloseTo(-.18838838809997993,10);expect(r.numericResults.wilcoxon_p).toBe(.125);expect(r.carryoverReport).toBeUndefined();expect(r.periodEffectReport).toBeUndefined();expect(r.sequenceEffectReport).toBeUndefined();expect(r.pValues).toHaveLength(2);
  const rows=paired.flatMap(({id,a,b})=>[{id,c:"B",y:b},{id,c:"A",y:a}]).reverse(),long=executePairedCrossoverAnalysis({dataset:datasets(rows),plan:plans("paired-crossover-comparison","y",["c","id"])});
  expect(long.numericResults.mean_diff).toBeCloseTo(r.numericResults.mean_diff as number,12);
  expect(generateAnalysisFiguresAndTables(r,d,p).figures).toHaveLength(1);
  expect(generateAnalysisFiguresAndTables({...r,softwareEnvironment:"historical",packageVersions:{}},d,p)).toEqual({figures:[],tables:[]});
  expect(r.code).not.toContain("cond_a");
 });
 it("actual explicit AB/BA reference, row-order invariance, strict same-unit period mapping",()=>{
  const p=plans("paired-crossover-comparison","value",["condition","id","period","seq"]),run=(rows:Row[])=>executePairedCrossoverAnalysis({dataset:datasets(rows),plan:p});
  const r=run([...cross].reverse());
  expect(r.executionStatus).toBe("Completed");expect(get(r.numericResults,"treatmentContrast.pValue")).toBeCloseTo(.00044188614996114214,12);expect(get(r.numericResults,"treatmentContrast.ciLower")).toBeCloseTo(2.844434493782157,10);expect(get(r.numericResults,"periodContrast.meanDifference")).toBe(2.75);expect(get(r.numericResults,"periodContrast.pValue")).toBeCloseTo(.003564842307046844,12);expect(get(r.numericResults,"periodContrast.ciUpper")).toBeCloseTo(4.155565506217843,10);
  expect(r.carryoverReport).toBeUndefined();expect(r.assumptionChecks.every(a=>!a.met)).toBe(true);expect(r.pValues).toHaveLength(2);expect(r.warnings.join(" ")).toContain("No carryover");
  for(const rows of [cross.slice(0,-1),[...cross,cross[0]],cross.map((r,i)=>i===0?{...r,period:2}:r),cross.map((r,i)=>i===0?{...r,seq:"BA"}:r),cross.map((r,i)=>i===0?{...r,value:null}:r),cross.filter(r=>r.seq==="AB")])expect(run(rows).executionStatus).toBe("Failed");
  expect(executePairedCrossoverAnalysis(datasets(paired),"a,b").executionStatus).toBe("Failed");
 });
});
