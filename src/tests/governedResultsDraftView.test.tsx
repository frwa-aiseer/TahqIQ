import React from "react";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {GovernedResultsDraftView} from "../components/views/GovernedResultsDraftView";
import {authenticatedProjectFetch} from "../lib/authenticatedFetch";
import type {ManuscriptSection} from "../types";
vi.mock("../lib/authenticatedFetch",()=>({authenticatedProjectFetch:vi.fn()}));
const mock=vi.mocked(authenticatedProjectFetch),analysisId="analysis-"+"a".repeat(48),approvalId="resultapproval-"+"b".repeat(48),draftId="resultdraft-"+"c".repeat(48),hash="d".repeat(64);
const wording={analysisId,text:"Synthetic input fixture only. Bootstrap used seed 1 and 100 simulated resamples; not measurements.",dataKind:"Synthetic",method:"Bootstrap difference of means",resultHash:hash,limitations:["Not independent replication."]};
const approval={approvalId,wording,manuscriptApproved:false};
const draft={id:draftId,sectionId:"results",sectionTitle:"Results",approvalIds:[approvalId],parentDraftId:null,text:wording.text+" [A1]",state:"Results draft only",links:[{label:"A1",approvalId,wording,analysisId,dataKind:"Synthetic",datasetHash:hash,planHash:hash,resultHash:hash,algorithmVersion:"bootstrap-v1",rawReplicateCount:100,rawReplicateDigest:hash,start:0,end:wording.text.length}],limitations:["No publication approval."]};
const section={id:"results",title:"Results",status:"Drafting",version:1} as ManuscriptSection;
const response=(d:unknown,status=200)=>({ok:status===200,status,json:async()=>d}) as Response;
function view(overrides:Partial<React.ComponentProps<typeof GovernedResultsDraftView>>={}){return <GovernedResultsDraftView projectId="p1" ownerUid="owner" actorUid="owner" saved version={1} revision={0} sections={[section]} {...overrides}/>;}
afterEach(()=>{cleanup();mock.mockReset();});
it("explicit exact wording approval, selected Results assembly, critique and separate review; no client numbers",async()=>{
 mock.mockResolvedValueOnce(response({status:"proposed",wording,wordingDigest:hash})).mockResolvedValueOnce(response({status:"approved-for-draft",approval})).mockResolvedValueOnce(response({status:"drafted",draft,draftDigest:hash})).mockResolvedValueOnce(response({status:"critiqued",critique:{method:"Deterministic structural checklist, not peer review",checks:[{key:"origin",status:"Needs action",observation:"Synthetic input",revisionAction:"Keep origin label"}]}})).mockResolvedValueOnce(response({status:"reviewed",review:{draftId,decision:"Reviewed"}}));
 render(view());fireEvent.change(screen.getByLabelText("Reviewed analysis receipt ID"),{target:{value:analysisId}});fireEvent.click(screen.getByText("Prepare exact result wording"));await screen.findByText(wording.text);
 expect(screen.getByText("Approve exact wording for draft")).toBeDisabled();fireEvent.click(screen.getByLabelText(/I reviewed and accept this exact wording/));fireEvent.click(screen.getByLabelText(/I checked the data origin/));fireEvent.change(screen.getByLabelText("Approval rationale"),{target:{value:"Reviewed origin and limits"}});fireEvent.click(screen.getByText("Approve exact wording for draft"));await screen.findByText(approvalId);
 fireEvent.change(screen.getByLabelText("Results section"),{target:{value:"results"}});expect(screen.getByText("Assemble Results draft")).toBeDisabled();fireEvent.click(screen.getByLabelText(/I confirm exact approved analysis wording/));fireEvent.click(screen.getByText("Assemble Results draft"));await screen.findByText("Results — Results draft only");
 expect(screen.queryByText("Download reviewed Results JSON")).toBeNull();expect(screen.getByText(wording.text+" [A1]")).toBeVisible();
 const request=JSON.parse(String(mock.mock.calls[2][2]?.body));expect(request).toMatchObject({approvalIds:[approvalId],sectionId:"results"});expect(request).not.toHaveProperty("text");
 fireEvent.click(screen.getByText("Run structural critique"));await screen.findByText("Deterministic structural checklist, not peer review");expect(screen.getByText(/Revision: Keep origin label/)).toBeVisible();
 expect(screen.getByText("Record Results review")).toBeDisabled();fireEvent.click(screen.getByLabelText(/I separately reviewed exact Results wording/));fireEvent.change(screen.getByLabelText("Results review rationale"),{target:{value:"Reviewed exact evidence"}});fireEvent.click(screen.getByText("Record Results review"));await screen.findByText("Download reviewed Results JSON");
 mock.mockResolvedValueOnce(response({error:"Analysis approval revoked"},409));fireEvent.click(screen.getByText("Download reviewed Results JSON"));expect(await screen.findByRole("alert")).toHaveTextContent("Analysis approval revoked");
});
it("stale Results draft suppresses content and export; owner can record Hold only",async()=>{
 mock.mockResolvedValueOnce(response({status:"ok",current:false,draft:{id:draftId,sectionId:"results",sectionTitle:"Results",approvalIds:[approvalId],parentDraftId:null,state:"Results draft only"},draftDigest:hash,review:null}));render(view());fireEvent.change(screen.getByLabelText("Recover Results draft ID"),{target:{value:draftId}});fireEvent.click(screen.getByText("Inspect Results draft"));await screen.findByText(/Content and export blocked/);expect(screen.queryByText(draft.text)).toBeNull();expect(screen.queryByText("Download reviewed Results JSON")).toBeNull();
 fireEvent.click(screen.getByLabelText(/I separately reviewed exact Results wording/));fireEvent.change(screen.getByLabelText("Results review rationale"),{target:{value:"Need renewed evidence"}});expect(screen.getByText("Record Results review")).toBeDisabled();expect(screen.getByText("Hold")).toBeEnabled();
});
it("nonowner denied; server failure never generates result wording",async()=>{
 const {rerender}=render(view({actorUid:"other"}));expect(screen.queryByText("Prepare exact result wording")).toBeNull();rerender(view());mock.mockResolvedValueOnce(response({error:"Exact Reviewed decision required"},409));fireEvent.change(screen.getByLabelText("Reviewed analysis receipt ID"),{target:{value:analysisId}});fireEvent.click(screen.getByText("Prepare exact result wording"));expect(await screen.findByRole("alert")).toHaveTextContent("Exact Reviewed decision required");expect(screen.queryByText("Approve exact wording for draft")).toBeNull();
});
