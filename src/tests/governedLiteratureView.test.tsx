import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GovernedLiteratureView } from "../components/views/GovernedLiteratureView";
import { authenticatedProjectFetch } from "../lib/authenticatedFetch";
import type { ResearchQuestionItem } from "../types";
vi.mock("../lib/authenticatedFetch", () => ({authenticatedProjectFetch:vi.fn()}));
const op="wf-op:"+"a".repeat(48);
const projectId="p1";
const question = {id:"q1",question:"Public crop question",isApproved:true,approvalDate:"2026-01-01",dataSensitivity:"Public"} as ResearchQuestionItem;
const proposal={proposalId:"proposal-1",projectId,context:"Public crop question",input:{providers:["PubMed"],filters:{maxResultsPerProvider:5}},providerSyntax:{PubMed:"crop AND irrigation"},warnings:[]};
const record={sourceId:"source-1",provider:"PubMed",providerId:"pubmed",title:"Synthetic record",year:2024,journalOrVenue:"Fixture journal",doi:"10.1234/example",retrievedAt:"2026-01-02"};
const result={projectId,status:"Partial",records:[record],providerFailures:[{provider:"OpenAlex",status:"Error",errors:["Synthetic failure"]}],searchExecution:{projectId,searchId:"s1",results:[record],status:"Review"}};
const mock=vi.mocked(authenticatedProjectFetch);
const response=(payload:unknown,status=200)=>({ok:status>=200&&status<300,status,json:async()=>payload}) as Response;
function props(overrides:Partial<React.ComponentProps<typeof GovernedLiteratureView>>={}) {
 return {projectId,ownerUid:"owner",actorUid:"owner",actorEmail:"owner@example.org",sensitivity:"Public",questions:[question],onReadback:vi.fn(async()=>true),...overrides};
}
async function createProposal(){
  fireEvent.change(screen.getByLabelText("Approved Public question"),{target:{value:"q1"}});
  fireEvent.click(screen.getByLabelText(/configured proposal model/));
  fireEvent.click(screen.getByRole("button",{name:"Create search proposal"}));
  await screen.findByText("Proposal: proposal-1");
}
async function approve(){
 fireEvent.click(screen.getByLabelText(/I reviewed these exact/));
 fireEvent.click(screen.getByLabelText(/these terms are public/));
 fireEvent.change(screen.getByLabelText("Approval rationale"),{target:{value:"Reviewed exact public queries"}});
 fireEvent.click(screen.getByRole("button",{name:"Approve exact search plan"}));
 await screen.findByRole("button",{name:"Run approved retrieval"});
}
afterEach(()=>{ cleanup(); mock.mockReset(); });
describe("Governed literature browser workflow",()=>{
 it("blocks unauthenticated/nonowner/private and requires separately affirmative classification",()=>{
  const classification=vi.fn();
  const {rerender}=render(<GovernedLiteratureView {...props({actorUid:"coauthor"})}/>);
  expect(screen.queryByRole("button",{name:"Create search proposal"})).toBeNull();
  rerender(<GovernedLiteratureView {...props({sensitivity:"Confidential",onClassifyProject:classification,onClassifyQuestion:vi.fn()})}/>);
  expect(screen.queryByRole("button",{name:"Create search proposal"})).toBeNull();
  expect(screen.getByRole("button",{name:"Mark project Public"})).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/I reviewed the entire project/));
  fireEvent.click(screen.getByRole("button",{name:"Mark project Public"}));
  expect(classification).toHaveBeenCalledWith("Public");
  expect(mock).not.toHaveBeenCalled();
 });
 it("creates a reviewed proposal, separately approves/runs, shows partial failures, imports only server-selected disposition",async()=>{
  mock.mockResolvedValueOnce(response({status:"completed",proposal,orchestration:{operationId:op,state:"Completed",replayed:false}}))
      .mockResolvedValueOnce(response({status:"approved",proposalOperationId:op,plan:{projectId,approval:{researcherEmail:"owner@example.org",approvedAt:"2026-01-01"}}}))
      .mockResolvedValueOnce(response({status:"Partial",result,orchestration:{operationId:"retrieval-1",approvalState:"Pending Researcher Review"}}))
      .mockResolvedValueOnce(response({status:"reviewed",importAllowed:true,disposition:{proposalOperationId:op,retrievalOperationId:"retrieval-1",resultDigest:"fixture",actorUid:"owner",selectedSourceIds:["source-1"],reviewedAt:"2026-01-03",rationale:"Relevant evidence"},execution:result.searchExecution,selectedRecords:[record]}));
  const p=props();render(<GovernedLiteratureView {...p}/>);
  expect(screen.getByRole("button",{name:"Create search proposal"})).toBeDisabled();
  await createProposal();
  expect(screen.getByRole("button",{name:"Approve exact search plan"})).toBeDisabled();
  expect(mock.mock.calls[0][0]).toContain("/literature-retrieval/propose");
  expect(JSON.parse(String(mock.mock.calls[0][2]?.body))).toMatchObject({researchQuestionId:"q1",confirmedPublicModelProcessing:true});
  await approve();
  expect(mock).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button",{name:"Run approved retrieval"}));
  await screen.findByText(/Provider outcome: Partial/);
  expect(screen.getByText(/Synthetic failure/)).toBeInTheDocument();
  expect(p.onReadback).not.toHaveBeenCalled();
  expect(screen.queryByRole("button",{name:"Run approved retrieval"})).toBeNull();
  fireEvent.click(screen.getByLabelText(/Synthetic record/));
  fireEvent.change(screen.getByLabelText("Disposition rationale"),{target:{value:"Relevant evidence"}});
  fireEvent.click(screen.getByRole("button",{name:"Record disposition"}));
  await screen.findByRole("button",{name:"Import reviewed unverified metadata"});
  expect(p.onReadback).not.toHaveBeenCalled();
  expect(JSON.parse(String(mock.mock.calls[3][2]?.body))).toMatchObject({selectedSourceIds:["source-1"]});
  mock.mockResolvedValueOnce(response({status:"imported",projectVersion:2,replayed:false,receipt:{projectId,proposalOperationId:op,projectVersion:2,addedSourceIds:["source-1"],matched:[]}}));
  fireEvent.click(screen.getByRole("button",{name:"Import reviewed unverified metadata"}));
  await waitFor(()=>expect(p.onReadback).toHaveBeenCalledWith(2));
  expect(JSON.parse(String(mock.mock.calls[4][2]?.body))).toEqual({proposalOperationId:op,expectedVersion:1,expectedRevision:0,confirmedImport:true});
  expect(screen.queryByRole("button",{name:"Import reviewed unverified metadata"})).toBeNull();
 });
 it("recovers stored workflow and revokes approval without provider work",async()=>{
  mock.mockResolvedValueOnce(response({status:"ok",proposalOperationId:op,proposal,approvalState:"Approved",plan:{projectId,approval:{researcherEmail:"owner@example.org",approvedAt:"2026-01-01"}},retrieval:null,disposition:null}))
      .mockResolvedValueOnce(response({status:"revoked",proposalOperationId:op}));
  const p=props();render(<GovernedLiteratureView {...p}/>);
  fireEvent.change(screen.getByLabelText(/Proposal operation ID/),{target:{value:op}});
  fireEvent.click(screen.getByRole("button",{name:"Check saved workflow"}));
  await screen.findByRole("button",{name:"Run approved retrieval"});
  expect(mock.mock.calls[0][0]).toContain("/inspect/");
  fireEvent.change(screen.getByLabelText("Revocation reason"),{target:{value:"Withdraw external processing"}});
  fireEvent.click(screen.getByRole("button",{name:"Revoke approval"}));
  await screen.findByText("Approval: Revoked");
  expect(screen.queryByRole("button",{name:"Run approved retrieval"})).toBeNull();
  expect(mock).toHaveBeenCalledTimes(2);
  expect(p.onReadback).not.toHaveBeenCalled();
 });
 it("shows failed provider outcome and does not permit import or retry automatically",async()=>{
  mock.mockResolvedValueOnce(response({status:"ok",proposalOperationId:op,proposal,approvalState:"Approved",plan:{projectId,approval:{researcherEmail:"owner@example.org",approvedAt:"2026-01-01"}},retrieval:null,disposition:null}))
   .mockResolvedValueOnce(response({status:"Failed",result:{...result,status:"Failed",records:[]},orchestration:{operationId:"r1",approvalState:"Pending Researcher Review"}},502));
  const p=props();render(<GovernedLiteratureView {...p}/>);
  fireEvent.change(screen.getByLabelText(/Proposal operation ID/),{target:{value:op}});
  fireEvent.click(screen.getByRole("button",{name:"Check saved workflow"}));
  await screen.findByRole("button",{name:"Run approved retrieval"});
  fireEvent.click(screen.getByRole("button",{name:"Run approved retrieval"}));
  await screen.findByText(/Provider outcome: Failed/);
  expect(screen.queryByRole("button",{name:/Record disposition/})).toBeNull();
  expect(screen.queryByRole("button",{name:"Run approved retrieval"})).toBeNull();
  expect(p.onReadback).not.toHaveBeenCalled();
 });
});

it("records sealed-project review without importing or saving client sources",async()=>{
  mock.mockResolvedValueOnce(response({status:"ok",proposalOperationId:op,proposal,approvalState:"Approved",plan:{projectId,approval:{researcherEmail:"owner@example.org",approvedAt:"2026-01-01"}},retrieval:{operationId:"retrieval-1",state:"Completed",result},disposition:null}))
      .mockResolvedValueOnce(response({status:"reviewed",importAllowed:false,disposition:{proposalOperationId:op,retrievalOperationId:"retrieval-1",resultDigest:"fixture",actorUid:"owner",selectedSourceIds:["source-1"],reviewedAt:"2026-01-03",rationale:"Relevant evidence"},execution:result.searchExecution,selectedRecords:[record]}));
  const p=props({trustedRevision:1});render(<GovernedLiteratureView {...p}/>);
  fireEvent.change(screen.getByLabelText(/Proposal operation ID/),{target:{value:op}});
  fireEvent.click(screen.getByRole("button",{name:"Check saved workflow"}));
  await screen.findByText(/Provider outcome: Partial/);
  fireEvent.click(screen.getByLabelText(/Synthetic record/));
  fireEvent.change(screen.getByLabelText("Disposition rationale"),{target:{value:"Relevant evidence"}});
  fireEvent.click(screen.getByRole("button",{name:"Record disposition"}));
  await screen.findByText(/Disposition saved. No project sources changed/);
  expect(p.onReadback).not.toHaveBeenCalled();
});

it("shows exact failed proposal receipt, queues audited resume separately and reuses the same key",async()=>{
 mock.mockReset();mock.mockResolvedValueOnce(response({status:"failed",failureCode:"RUN_FAILED_REQUIRES_RESUME",error:"Search proposal failed safely",recovery:{projectId,actorUid:"owner",operationId:op,state:"Failed",attempt:1,maxAttempts:3}},409)).mockResolvedValueOnce(response({status:"resumed",run:{projectId,actorUid:"owner",operationId:op,state:"Pending"}})).mockResolvedValueOnce(response({status:"completed",proposal,orchestration:{operationId:op,state:"Completed",replayed:false}}));
 render(<GovernedLiteratureView {...props()}/>);fireEvent.change(screen.getByLabelText("Approved Public question"),{target:{value:"q1"}});fireEvent.click(screen.getByLabelText(/configured proposal model/));fireEvent.click(screen.getByRole("button",{name:"Create search proposal"}));await screen.findByRole("region",{name:"Failed search proposal recovery"});expect(screen.getByRole("button",{name:"Create search proposal"})).toBeDisabled();expect(mock).toHaveBeenCalledTimes(1);const original=JSON.parse(String(mock.mock.calls[0][2]?.body));fireEvent.change(screen.getByLabelText("Reason for audited retry"),{target:{value:"Local inference timeout corrected"}});fireEvent.click(screen.getByRole("button",{name:"Queue audited retry"}));await screen.findByText(/Audited retry queued/);expect(mock).toHaveBeenCalledTimes(2);expect(String(mock.mock.calls[1][0])).toContain("/resume");expect(JSON.parse(String(mock.mock.calls[1][2]?.body))).toEqual({reason:"Local inference timeout corrected"});fireEvent.click(screen.getByRole("button",{name:"Create search proposal"}));await screen.findByText(/Proposal ready for your review/);expect(JSON.parse(String(mock.mock.calls[2][2]?.body)).idempotencyKey).toBe(original.idempotencyKey);
});
