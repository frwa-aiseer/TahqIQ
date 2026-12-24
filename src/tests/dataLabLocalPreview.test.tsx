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
