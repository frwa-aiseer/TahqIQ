import React from "react";
import {act,cleanup,fireEvent,render,renderHook,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {useResearchProgress,nextResearchAction,type ResearchProgress} from "../hooks/useResearchProgress";
import {authenticatedProjectFetch} from "../lib/authenticatedFetch";
import {createEmptyProject,createDemoProject} from "../data/demoProject";
import {DashboardView} from "../components/views/DashboardView";
import {Navigation} from "../components/Navigation";
vi.mock("../lib/authenticatedFetch",()=>({authenticatedProjectFetch:vi.fn()}));
const mock=vi.mocked(authenticatedProjectFetch);
const project={...createEmptyProject(),id:"p1",ownerUid:"owner",members:{owner:"Owner" as const},version:1};
const snapshot:ResearchProgress={status:"ok",projectId:"p1",projectVersion:1,projectRevision:0,checkedAt:"2026-12-24T00:00:00Z",questionApproved:true,sourceRecords:1,sections:["Introduction","Methods","Results","Discussion","Conclusion","Abstract"].map((title,i)=>({title,kind:title,step:4,status:i<2?"Current reviewed":"No governed draft"})),reviewed:2,total:6,publicationReady:false,publicationStatus:"Hold"};
afterEach(()=>{cleanup();mock.mockReset();});
it("does not infer progress from arbitrary content or visited step, only actual checked section count",()=>{
 const choose=vi.fn();
 render(<Navigation project={project} activeStep={10} onSelectStep={choose} progress={{status:"idle",canRefresh:true,snapshot:null,message:"",refresh:vi.fn()}}/>);
 expect(screen.queryByRole("progressbar")).toBeNull();expect(screen.getByText("Publication: Hold")).toBeInTheDocument();
 expect(screen.getByRole("button",{name:"Review & Export"})).toHaveAttribute("aria-current","step");
 expect(screen.getByLabelText("Go to workspace")).toBeInTheDocument();fireEvent.change(screen.getByLabelText("Go to workspace"),{target:{value:"3"}});expect(choose).toHaveBeenCalledWith(3);
});
it("checked progress is exact reviewed count and cannot signal final readiness",()=>{
 const choose=vi.fn();
 render(<><Navigation project={project} activeStep={1} onSelectStep={choose} progress={{status:"checked",canRefresh:true,snapshot,message:"",refresh:vi.fn()}}/><DashboardView project={project} onNavigateTab={choose} progress={{status:"checked",canRefresh:true,snapshot,message:"",refresh:vi.fn()}}/></>);
 expect(screen.getByRole("progressbar")).toHaveAttribute("value","2");expect(screen.getByText("33%")).toBeInTheDocument();
 expect(screen.getByText(/Publication on Hold/)).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Prepare or review Results"}));expect(choose).toHaveBeenCalledWith("step-4");
 expect(nextResearchAction({...snapshot,questionApproved:false},project).step).toBe(3);
 expect(nextResearchAction({...snapshot,reviewed:6,sections:snapshot.sections.map(s=>({...s,status:"Current reviewed"}))},project).step).toBe(10);
});
it("separates actor and project snapshots, invalidates on navigation/version and fails closed",async()=>{
 mock.mockResolvedValueOnce({ok:true,json:async()=>snapshot} as Response);
 const {result,rerender}=renderHook(({p,actor,step})=>useResearchProgress(p,actor,true,step),{initialProps:{p:project,actor:"owner",step:1}});
 expect(result.current.snapshot).toBeNull();act(()=>result.current.refresh());await waitFor(()=>expect(result.current.snapshot?.reviewed).toBe(2));
 rerender({p:project,actor:"owner",step:2});expect(result.current.snapshot).toBeNull();
 mock.mockResolvedValueOnce({ok:false,json:async()=>({status:"failed"})} as Response);act(()=>result.current.refresh());await waitFor(()=>expect(result.current.status).toBe("unavailable"));expect(result.current.snapshot).toBeNull();
 rerender({p:project,actor:"outsider",step:2});expect(result.current.canRefresh).toBe(false);act(()=>result.current.refresh());expect(mock).toHaveBeenCalledTimes(2);
});
it("demo and unsaved progress never issue authenticated check",()=>{
 const {result,rerender}=renderHook(({p,saved})=>useResearchProgress(p,"owner",saved,1),{initialProps:{p:project,saved:false}});
 expect(result.current.canRefresh).toBe(false);act(()=>result.current.refresh());expect(mock).not.toHaveBeenCalled();
 rerender({p:createDemoProject() as typeof project,saved:true});expect(result.current.canRefresh).toBe(false);expect(result.current.snapshot).toBeNull();
});

import {ResearchCanvasView} from "../components/views/ResearchCanvasView";
it("never carries demo canvas text or AI suggestions into a newly selected real project; editing preserves exact new canvas only",()=>{
 const onUpdate=vi.fn(),demo=createDemoProject(),blank=createEmptyProject();
 const {rerender}=render(<ResearchCanvasView canvas={demo.canvas} onUpdateCanvas={onUpdate} projectId="demo" isDemoProject/>);
 expect(screen.getByDisplayValue(demo.canvas.broadTopic)).toBeInTheDocument();
 rerender(<ResearchCanvasView canvas={blank.canvas} onUpdateCanvas={onUpdate} projectId="real" isDemoProject={false}/>);
 const input=screen.getByPlaceholderText(/Application of Machine Learning/);expect(input).toHaveValue("");
 expect(screen.queryByText(/Selective Neuromuscular Activation/)).toBeNull();
 fireEvent.change(input,{target:{value:"New crop observation"}});
 expect(onUpdate).toHaveBeenLastCalledWith({...blank.canvas,broadTopic:"New crop observation"});
});
