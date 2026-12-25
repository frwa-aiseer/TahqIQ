import React from "react";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {GovernedWritingView} from "../components/views/GovernedWritingView";
import {authenticatedProjectFetch} from "../lib/authenticatedFetch";
import type {ClaimItem,ManuscriptSection} from "../types";
vi.mock("../lib/authenticatedFetch",()=>({authenticatedProjectFetch:vi.fn()}));
const mock=vi.mocked(authenticatedProjectFetch),id="draft-"+"a".repeat(48),claimId="claim-"+"b".repeat(48),hash="c".repeat(64);
const claim={id:claimId,claimText:"The experiment concerns crop irrigation.",claimType:"Background fact",manuscriptSection:"Introduction",governedApproval:{proposalId:"p"},state:"Verified",verificationStatus:"Verified",isResearcherApproved:true} as ClaimItem;
const section={id:"intro",title:"Introduction",status:"Drafting",state:"Draft",version:1} as ManuscriptSection;
const evidence={evidenceId:"e1",sourceId:"s1",sourceTitle:"Fixture article",sourceLocation:"paragraph:1",exactPassage:"Crop irrigation measured.",documentHash:hash,chunkHash:hash,sourceCheckId:"c1"};
const draft={id,sectionId:"intro",sectionTitle:"Introduction",parentDraftId:null,claimIds:[claimId],state:"Draft only",text:claim.claimText+" [S1]",limitations:["Draft only and not manuscript approved."],spans:[{sentenceId:"sentence1",text:claim.claimText,start:0,end:claim.claimText.length,claimId,citationLabels:["S1"],directEvidence:[evidence],contextEvidence:[]}],citations:[{label:"S1",title:"Fixture article",authors:["A. Researcher"],year:2024,venue:"Fixture journal",doi:"10.1234/example"}]};
const response=(data:unknown,status=200)=>({ok:status===200,status,json:async()=>data}) as Response;
function view(overrides:Partial<React.ComponentProps<typeof GovernedWritingView>>={}){return <GovernedWritingView projectId="p1" ownerUid="owner" actorUid="owner" publicProject saved version={6} revision={5} sections={[section]} claims={[claim]} {...overrides}/>;}
afterEach(()=>{cleanup();mock.mockReset();});
it("owner selects approved exact claim, assembles, reviews, and only then export visible; no client content sent",async()=>{
 mock.mockResolvedValueOnce(response({status:"drafted",draft,draftDigest:hash})).mockResolvedValueOnce(response({status:"reviewed",review:{draftId:id,decision:"Reviewed",manuscriptApproved:false}}));
 render(view());fireEvent.change(screen.getByLabelText("Manuscript section"),{target:{value:"intro"}});expect(screen.getByText("Assemble exact draft")).toBeDisabled();
 fireEvent.click(screen.getByLabelText(claim.claimText));fireEvent.click(screen.getByLabelText(/I selected exact approved claims/));fireEvent.click(screen.getByText("Assemble exact draft"));
 await screen.findByText("Introduction — draft only");expect(screen.getAllByText(claim.claimText+" [S1]")[0]).toBeVisible();expect(screen.getByText(/DOI 10.1234\/example/)).toHaveAttribute("href","https://doi.org/10.1234%2Fexample");
 expect(screen.queryByText("Download reviewed draft JSON")).toBeNull();expect(screen.getByText("Record independent review")).toBeDisabled();
 const body=JSON.parse(String(mock.mock.calls[0][2]?.body));expect(body).toMatchObject({sectionId:"intro",claimIds:[claimId],confirmedExactAssembly:true,expectedVersion:6,expectedRevision:5});expect(body).not.toHaveProperty("text");expect(body).not.toHaveProperty("sources");
 fireEvent.click(screen.getByLabelText(/I independently reviewed/));fireEvent.change(screen.getByLabelText("Review rationale"),{target:{value:"Checked exact provenance"}});fireEvent.click(screen.getByText("Record independent review"));await screen.findByText("Download reviewed draft JSON");expect(screen.getByText(/Disposition: Reviewed/)).toHaveTextContent("not manuscript approved");
 mock.mockResolvedValueOnce(response({error:"Registry no longer current"},409));fireEvent.click(screen.getByText("Download reviewed draft JSON"));expect(await screen.findByRole("alert")).toHaveTextContent("Registry no longer current");expect(mock.mock.calls[2][0]).toContain("/manuscript/export-draft");
 fireEvent.click(screen.getByText("Create separate revision"));await screen.findByText(/Revising immutable parent/);expect(screen.getByText("Assemble exact draft")).toBeDisabled();
});
it("owner sees missing evidence; coauthor or private cannot invoke guarded draft",()=>{
 const {rerender}=render(view({claims:[]}));fireEvent.change(screen.getByLabelText("Manuscript section"),{target:{value:"intro"}});expect(screen.getByText(/Missing evidence/)).toBeVisible();expect(screen.getByText("Assemble exact draft")).toBeDisabled();
 rerender(view({actorUid:"other"}));expect(screen.queryByText("Inspect saved draft")).toBeNull();rerender(view({publicProject:false}));expect(screen.queryByText("Inspect saved draft")).toBeNull();expect(mock).not.toHaveBeenCalled();
});
it("stale historical draft hides content and export, permits hold/reject only",async()=>{
 mock.mockResolvedValueOnce(response({status:"ok",current:false,draft:{id,sectionId:"intro",sectionTitle:"Introduction",claimIds:[claimId],state:"Draft only"},draftDigest:hash,review:null,reason:"Registry stale"}));
 render(view());fireEvent.change(screen.getByLabelText("Recover draft ID"),{target:{value:id}});fireEvent.click(screen.getByText("Inspect saved draft"));await screen.findByText(/content and export blocked/);
 expect(screen.queryByText(draft.text)).toBeNull();expect(screen.queryByText("Download reviewed draft JSON")).toBeNull();
 fireEvent.click(screen.getByLabelText(/I independently reviewed/));fireEvent.change(screen.getByLabelText("Review rationale"),{target:{value:"Registry stale must hold"}});expect(screen.getByText("Record independent review")).toBeDisabled();expect(screen.getByText("Hold")).toBeEnabled();
});
it("server failure cannot fall back to invented content",async()=>{
 mock.mockResolvedValueOnce(response({error:"Known contradiction"},409));render(view());fireEvent.change(screen.getByLabelText("Manuscript section"),{target:{value:"intro"}});fireEvent.click(screen.getByLabelText(claim.claimText));fireEvent.click(screen.getByLabelText(/I selected exact approved claims/));fireEvent.click(screen.getByText("Assemble exact draft"));expect(await screen.findByRole("alert")).toHaveTextContent("Known contradiction");expect(screen.queryByText("Record independent review")).toBeNull();
});

it("cross-section recovered proposal cannot be silently accepted from the wrong writing workspace",async()=>{
 const proposalId="writer-"+"a".repeat(48),lrSection={id:"review",title:"Literature Review",status:"Drafting",state:"Draft",version:1} as ManuscriptSection;
 mock.mockResolvedValueOnce(response({status:"ok",id:proposalId,proposalDigest:hash,current:true,state:"Proposed",model:"fixture-local",scientificApproval:false,sourceMutation:false,decision:null,assembly:{sectionId:"review",sectionTitle:"Literature Review",claimIds:[claimId],text:"Exact unrelated section.",citations:[],spans:[]}}));
 render(view({sections:[section,lrSection]}));fireEvent.change(screen.getByLabelText("Manuscript section"),{target:{value:"intro"}});
 fireEvent.change(screen.getByLabelText("Recover writing proposal ID"),{target:{value:proposalId}});fireEvent.click(screen.getByText("Recover writing proposal"));
 expect(await screen.findByText(/This proposal belongs to a different section/)).toBeVisible();expect(screen.queryByText("Accept arrangement only")).toBeNull();expect(screen.queryByText("Load accepted order for separate draft")).toBeNull();
 expect(mock).toHaveBeenCalledTimes(1);
});
