import React from "react";
import {render,screen,fireEvent,cleanup,waitFor} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {DataLabView} from "../components/views/DataLabView";
import {createEmptyProject} from "../data/demoProject";
import type {AnalysisPlan,DatasetRecord} from "../types";
vi.mock("../context/AuthContext",()=>({useAuth:()=>({user:{uid:"synthetic",email:"synthetic@example.invalid"}})}));
const rows=[1,2,3,4,5,6].map((score,i)=>({score,group:i<3?"A":"B"}));
const dataset={id:"ds",filename:"synthetic.csv",fileHash:"a".repeat(64),uploadDate:"2026-01-01",recordCount:6,variableCount:2,variables:[{name:"score",type:"Numeric",missingCount:0,uniqueValues:6},{name:"group",type:"Categorical",missingCount:0,uniqueValues:2}],missingnessPercent:0,isAnonymizedConfirmed:true,state:"Approved for Analysis",rawPreview:rows} as DatasetRecord;
const plan={id:"plan",title:"Synthetic Welch",outcomeVariable:"score",predictorVariables:["group"],statisticalMethod:"independent-t",significanceThreshold:.05,status:"Approved",state:"Approved",missingDataStrategy:"Complete cases",assumptions:[],researchQuestionId:"q",effectSizeMeasure:"Hedges g",isPreregistered:false} as AnalysisPlan;
afterEach(()=>{cleanup();vi.restoreAllMocks()});
it("local synthetic demo preview never makes network request or displays crossover fields as zero",async()=>{
 const post=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("No network")),update=vi.fn(),project=createEmptyProject({isDemoProject:true,datasets:[dataset],analysisPlans:[plan]});
 render(<DataLabView datasets={[dataset]} plans={[plan]} outputs={[]} figures={[]} tables={[]} project={project} onRunAnalysis={vi.fn()} onUpdateProject={update}/>);
 fireEvent.click(screen.getByRole("button",{name:"Execute Local Preview"}));
 await screen.findByText("Exact recorded method results");expect(screen.getByText("Local preview — not independent reproduction")).toBeVisible();expect(screen.queryByText("Complete Pairs (N)")).toBeNull();
 expect(post).not.toHaveBeenCalled();expect(update).toHaveBeenCalledWith(expect.objectContaining({analysisOutputs:[expect.objectContaining({reproductionStatus:"Not Independently Reproduced"})]}));
});
it("real projects cannot use demo preview and disabled plan cannot execute",async()=>{
 const update=vi.fn(),project=createEmptyProject({isDemoProject:false,datasets:[dataset],analysisPlans:[plan]});
 const post=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("No network")),base={datasets:[dataset],plans:[plan],outputs:[],figures:[],tables:[],project,onRunAnalysis:vi.fn(),onUpdateProject:update};
 const {rerender}=render(<DataLabView {...base}/>);
 fireEvent.click(screen.getByRole("button",{name:"Execute Local Preview"}));
 await waitFor(()=>expect(screen.getByText(/Use governed local statistical analysis/)).toBeVisible());
 expect(post).not.toHaveBeenCalled();expect(update).not.toHaveBeenCalled();
 rerender(<DataLabView {...base} plans={[{...plan,statisticalMethod:"cox-proportional-hazards"}]}/>);
 expect(screen.getByRole("button",{name:"Execute Local Preview"})).toBeDisabled();
});

it("renders exact specialized local numeric schema and limitations, no network or fabricated inference",async()=>{
 const rows=[{effect:.2,se:.1},{effect:.5,se:.2},{effect:.1,se:.1}];
 const d={...dataset,recordCount:rows.length,rawPreview:rows,variables:[{name:"effect",type:"Numeric",missingCount:0,uniqueValues:3},{name:"se",type:"Numeric",missingCount:0,uniqueValues:2}]} as DatasetRecord;
 const p={...plan,statisticalMethod:"fixed-effect-meta-analysis",outcomeVariable:"effect",predictorVariables:["se"]},project=createEmptyProject({isDemoProject:true,datasets:[d],analysisPlans:[p]});
 const post=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("No network")),update=vi.fn();
 render(<DataLabView datasets={[d]} plans={[p]} outputs={[]} figures={[]} tables={[]} project={project} onRunAnalysis={vi.fn()} onUpdateProject={update}/>);
 fireEvent.click(screen.getByRole("button",{name:"Execute Local Preview"}));await screen.findByText("Exact recorded method results");
 expect(screen.getByText(/"pooledEstimate":/)).toBeVisible();expect(screen.queryByText("Complete Pairs (N)")).toBeNull();
 expect(screen.getByText("Local preview — not independent reproduction")).toBeVisible();expect(post).not.toHaveBeenCalled();
});

it("explicit AB/BA demo preview displays real contrast, no fabricated carryover result and no external request",async()=>{
 const rows=([["AB",[5,8,6,9]],["BA",[-1,-3,0,-2]]] as [string,number[]][]).flatMap(([seq,d])=>d.flatMap((v,i)=>[{id:seq+i,seq,period:1,condition:seq[0],value:10+i},{id:seq+i,seq,period:2,condition:seq[1],value:10+i+v}]));
 const d={...dataset,recordCount:rows.length,rawPreview:rows} as DatasetRecord,p={...plan,statisticalMethod:"paired-crossover-comparison",outcomeVariable:"value",predictorVariables:["condition","id","period","seq"]},project=createEmptyProject({isDemoProject:true,datasets:[d],analysisPlans:[p]});
 const post=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("No network")),update=vi.fn();
 render(<DataLabView datasets={[d]} plans={[p]} outputs={[]} figures={[]} tables={[]} project={project} onRunAnalysis={vi.fn()} onUpdateProject={update}/>);
 fireEvent.click(screen.getByRole("button",{name:"Execute Local Preview"}));await screen.findByText("Exact recorded method results");
 expect(screen.getByText(/"treatmentContrast":/)).toBeVisible();expect(screen.queryByText("Treatment-by-Period Interaction:")).toBeNull();
 expect(screen.getByText("Local preview — not independent reproduction")).toBeVisible();expect(post).not.toHaveBeenCalled();
});

it("quarantines historical placeholder crossover diagnostics without rewriting stored record",()=>{
 const original={id:"legacy",analysisPlanId:plan.id,planId:plan.id,datasetHash:dataset.fileHash,executionTimestamp:"2026-01-01",softwareEnvironment:"TehqIQ Execution Engine v2.3",summaryText:"Historical result",numericResults:{carryover_p:.61,period_p:.72,mean_diff:1},pValues:[],effectSizes:[],assumptionChecks:[],isReproduced:true,reproductionStatus:"Independently Reproduced",reproducibilityHash:"legacy",executionStatus:"Completed",state:"Researcher Reviewed"} as import("../types").AnalysisOutput;
 const project=createEmptyProject({isDemoProject:true,datasets:[dataset],analysisPlans:[plan],analysisOutputs:[original]}),update=vi.fn();
 render(<DataLabView datasets={[dataset]} plans={[plan]} outputs={[original]} figures={[]} tables={[]} project={project} onRunAnalysis={vi.fn()} onUpdateProject={update}/>);
 expect(screen.getByText("Historical crossover output — unverified, read-only")).toBeVisible();
 expect(screen.queryByText("Approve for Manuscript")).toBeNull();expect(screen.queryByText("Treatment-by-Period Interaction:")).toBeNull();
 expect(original.numericResults.carryover_p).toBe(.61);expect(update).not.toHaveBeenCalled();
});
