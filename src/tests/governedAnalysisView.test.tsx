import React from "react";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {GovernedAnalysisView} from "../components/views/GovernedAnalysisView";
import {authenticatedProjectFetch} from "../lib/authenticatedFetch";
import type {AnalysisPlan,ResearchQuestionItem} from "../types";
vi.mock("../lib/authenticatedFetch",()=>({authenticatedProjectFetch:vi.fn()}));
const mock=vi.mocked(authenticatedProjectFetch),id="analysis-"+"a".repeat(48),plan={id:"p",title:"Welch fixture",statisticalMethod:"independent-t",outcomeVariable:"score",predictorVariables:["group"]} as AnalysisPlan;
const question={id:"rq-owner",question:"What is the group difference?",isApproved:true,approvalDate:"2026-01-01T00:00:00Z",approvedByUid:"owner"} as ResearchQuestionItem;
const proposal={id,plan,datasetHash:"a".repeat(64),planHash:"b".repeat(64),filename:"fixture.csv",rowCount:6,dataKind:"Synthetic",rationale:"Arbitrary score units"};
const response=(data:unknown,status=200)=>({ok:status===200,status,json:async()=>data}) as Response;
function view(actorUid="owner"){return <GovernedAnalysisView projectId="p1" ownerUid="owner" actorUid={actorUid} saved plans={[plan]}/>;}
afterEach(()=>{cleanup();mock.mockReset();});
async function inspect(){fireEvent.change(screen.getByLabelText("Recover saved analysis ID"),{target:{value:id}});fireEvent.click(screen.getByRole("button",{name:"Inspect saved analysis"}));await screen.findByText("Immutable input receipt");}
it("owner inspects, explicitly approves, executes, reviews; no manuscript approval",async()=>{
 mock.mockResolvedValueOnce(response({status:"ok",id,proposal,approval:null,stored:null,review:null})).mockResolvedValueOnce(response({status:"approved",id,approval:{id}})).mockResolvedValueOnce(response({status:"completed",id,resultHash:"hash",result:{status:"Completed",value:3}})).mockResolvedValueOnce(response({status:"reviewed",id,review:{decision:"Reviewed"}}));
 render(view());await inspect();expect(screen.queryByText("Execute local test")).toBeNull();expect(screen.getByRole("button",{name:"Approve exact inputs"})).toBeDisabled();fireEvent.click(screen.getByLabelText(/I reviewed exact saved dataset/));fireEvent.click(screen.getByLabelText(/I assessed independent groups/));fireEvent.change(screen.getByLabelText("Approval rationale"),{target:{value:"Reviewed assumptions"}});fireEvent.click(screen.getByRole("button",{name:"Approve exact inputs"}));await screen.findByText("Execute local test");fireEvent.click(screen.getByRole("button",{name:"Execute local test"}));await screen.findByText("Completed — not manuscript approved");expect(screen.getByRole("button",{name:"Record review"})).toBeDisabled();fireEvent.click(screen.getByLabelText(/I reviewed exact numeric results/));fireEvent.change(screen.getByLabelText("Independent review rationale"),{target:{value:"I checked numerical results"}});fireEvent.click(screen.getByText("Record review"));await screen.findByText("Review: Reviewed. No manuscript approval.");expect(JSON.parse(String(mock.mock.calls[2][2]?.body))).toEqual({id});
});
it("nonowner blocked and failed run cannot be reviewed",async()=>{
 const {rerender}=render(view("other"));expect(screen.queryByText("Inspect saved analysis")).toBeNull();rerender(view());
 mock.mockResolvedValueOnce(response({status:"ok",id,proposal,approval:{id},stored:null,review:null})).mockResolvedValueOnce(response({status:"failed",id,resultHash:"hash",result:{status:"Failed",reason:"Variance undefined"}}));
 await inspect();fireEvent.click(screen.getByText("Execute local test"));await screen.findByText("Failed — not manuscript approved");expect(screen.queryByText("Record review")).toBeNull();
});
it("server error has no fallback result",async()=>{
 render(view());mock.mockResolvedValueOnce(response({error:"Plan changed"},409));fireEvent.change(screen.getByLabelText("Recover saved analysis ID"),{target:{value:id}});fireEvent.click(screen.getByText("Inspect saved analysis"));expect(await screen.findByRole("alert")).toHaveTextContent("Plan changed");expect(screen.queryByText("Execute local test")).toBeNull();
});
it("can add an explicitly draft plan when project has no existing plans",()=>{
 const onDraftPlan=vi.fn();
 render(<GovernedAnalysisView projectId="p1" ownerUid="owner" actorUid="owner" saved plans={[]} questions={[question]} onDraftPlan={onDraftPlan}/>);
 expect(screen.getByRole("button",{name:"Save draft plan"})).toBeDisabled();fireEvent.change(screen.getByLabelText("Approved research question"),{target:{value:question.id}});
 fireEvent.change(screen.getByLabelText("Plan title"),{target:{value:"New study comparison"}});fireEvent.change(screen.getByLabelText("Numeric outcome column"),{target:{value:"score"}});fireEvent.change(screen.getByLabelText("Group column"),{target:{value:"group"}});fireEvent.click(screen.getByText("Save draft plan"));
 expect(onDraftPlan).toHaveBeenCalledWith(expect.objectContaining({status:"Draft",isPreregistered:false,researchQuestionId:question.id,researchQuestionSnapshot:{question:question.question,approvalDate:question.approvalDate,approvedByUid:"owner"},statisticalMethod:"independent-t",outcomeVariable:"score",predictorVariables:["group"]}));expect(mock).not.toHaveBeenCalled();
});
it("creates a seeded bootstrap draft and blocks invalid repeat count",()=>{
 const onDraftPlan=vi.fn();render(<GovernedAnalysisView projectId="p1" ownerUid="owner" actorUid="owner" saved plans={[]} questions={[question]} onDraftPlan={onDraftPlan}/>);
 expect(screen.getByRole("button",{name:"Save draft plan"})).toBeDisabled();fireEvent.change(screen.getByLabelText("Approved research question"),{target:{value:question.id}});
 fireEvent.change(screen.getByLabelText("Plan title"),{target:{value:"Resampling fixture"}});fireEvent.change(screen.getByLabelText("Numeric outcome column"),{target:{value:"score"}});fireEvent.change(screen.getByLabelText("Group column"),{target:{value:"group"}});fireEvent.change(screen.getByLabelText("Method"),{target:{value:"bootstrap-independent-means"}});
 fireEvent.change(screen.getByLabelText("Random seed (uint32)"),{target:{value:"0"}});fireEvent.change(screen.getByLabelText("Bootstrap replicates"),{target:{value:"99"}});expect(screen.getByText("Save draft plan")).toBeDisabled();
 fireEvent.change(screen.getByLabelText("Bootstrap replicates"),{target:{value:"100"}});fireEvent.click(screen.getByText("Save draft plan"));expect(onDraftPlan).toHaveBeenCalledWith(expect.objectContaining({status:"Draft",statisticalMethod:"bootstrap-independent-means",bootstrapSimulation:{seed:0,replicates:100}}));expect(mock).not.toHaveBeenCalled();
});
it("historical simulation is visible with seed and simulated label but cannot execute or approve",async()=>{
 const simulation={...proposal,plan:{...proposal.plan,statisticalMethod:"bootstrap-independent-means",bootstrapSimulation:{seed:12345,replicates:100}},version:"bootstrap-v1"};
 mock.mockResolvedValueOnce(response({status:"ok",id,current:false,proposal:simulation,approval:{id},stored:{result:{status:"Completed",outputKind:"Simulated resamples, not new observations"},resultHash:"hash"},review:null}));render(view());await inspect();
 expect(screen.getByText(/Seed: 12345/)).toHaveTextContent("Replicates: 100");expect(screen.getByText(/Historical only/)).toBeVisible();expect(screen.queryByText("Execute seeded bootstrap")).toBeNull();expect(screen.queryByText("Record review")).toBeNull();
});
it("disables ungoverned registry plan and makes paired mapping explicit",()=>{
 const onDraftPlan=vi.fn(),unsupported={...plan,id:"unsupported",title:"Legacy regression",statisticalMethod:"cox-proportional-hazards"} as AnalysisPlan;
 render(<GovernedAnalysisView projectId="p1" ownerUid="owner" actorUid="owner" saved plans={[plan,unsupported]} questions={[question]} onDraftPlan={onDraftPlan}/>);
 expect(screen.getByRole("button",{name:"Save draft plan"})).toBeDisabled();fireEvent.change(screen.getByLabelText("Approved research question"),{target:{value:question.id}});
 expect(screen.getByRole("option",{name:/Legacy regression/})).toBeDisabled();
 screen.getByText("Create a researcher-draft statistical plan").closest("details")!.open=true;
 fireEvent.change(screen.getByLabelText("Method"),{target:{value:"paired-t"}});
 expect(screen.getByLabelText("Second matched measurement column")).toBeVisible();
 fireEvent.change(screen.getByLabelText("Plan title"),{target:{value:"Paired example"}});
 fireEvent.change(screen.getByLabelText("Numeric outcome column"),{target:{value:"before"}});
 fireEvent.change(screen.getByLabelText("Second matched measurement column"),{target:{value:"after"}});
 fireEvent.click(screen.getByText("Save draft plan"));
 expect(onDraftPlan).toHaveBeenCalledWith(expect.objectContaining({statisticalMethod:"paired-t",outcomeVariable:"before",predictorVariables:["after"],effectSizeMeasure:"Signed Cohen dz and mean difference"}));
});

it("repeated-measures draft requires 3–12 explicit distinct condition columns",()=>{
 const onDraftPlan=vi.fn();render(<GovernedAnalysisView projectId="p1" ownerUid="owner" actorUid="owner" saved plans={[]} questions={[question]} onDraftPlan={onDraftPlan}/>);
 expect(screen.getByRole("button",{name:"Save draft plan"})).toBeDisabled();fireEvent.change(screen.getByLabelText("Approved research question"),{target:{value:question.id}});
 screen.getByText("Create a researcher-draft statistical plan").closest("details")!.open=true;
 fireEvent.change(screen.getByLabelText("Method"),{target:{value:"repeated-measures-anova"}});
 fireEvent.change(screen.getByLabelText("Plan title"),{target:{value:"Repeated study"}});
 fireEvent.change(screen.getByLabelText("First condition column"),{target:{value:"c1"}});
 fireEvent.change(screen.getByLabelText("Additional condition columns (one per line)"),{target:{value:"c2"}});
 expect(screen.getByText("Save draft plan")).toBeDisabled();
 fireEvent.change(screen.getByLabelText("Additional condition columns (one per line)"),{target:{value:"c2\nc2"}});
 expect(screen.getByText("Save draft plan")).toBeDisabled();
 fireEvent.change(screen.getByLabelText("Additional condition columns (one per line)"),{target:{value:"c2\nc3\nc4"}});
 expect(screen.getByText("Save draft plan")).toBeEnabled();fireEvent.click(screen.getByText("Save draft plan"));
 expect(onDraftPlan).toHaveBeenCalledWith(expect.objectContaining({statisticalMethod:"repeated-measures-anova",outcomeVariable:"c1",predictorVariables:["c2","c3","c4"]}));
});
