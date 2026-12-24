import React from "react";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,it,expect,vi} from "vitest";
import {GovernedPublicationView} from "../components/views/GovernedPublicationView";
import {authenticatedProjectFetch} from "../lib/authenticatedFetch";
vi.mock("../lib/authenticatedFetch",()=>({authenticatedProjectFetch:vi.fn()}));
const mock=vi.mocked(authenticatedProjectFetch),hash="a".repeat(64),id="reviewpackage-"+"b".repeat(48),profileId="outletreview-"+"c".repeat(48),draftId="draft-"+"d".repeat(48);
const profile={id:profileId,title:"Fixture journal",sourceStatus:"Researcher-reported source; not independently verified",verifiedSource:false,sourceDate:"2026-01-01",sourceUrl:"https://www.nature.com/nature/for-authors"};
const section={sectionId:"intro",title:"Introduction",availability:"Latest draft recorded",head:{kind:"Literature",draftId,draftDigest:hash}};
const pkg={id,markdown:"# REVIEW ONLY",manifestSha256:hash,manuscriptSha256:hash,manifest:{publicationReady:false,status:"Incomplete review package — not for submission",selectedSections:[section],totalSelectedWordCount:10,coverage:[{sectionId:"intro",title:"Introduction",status:"Current reviewed draft selected"},{sectionId:"results",title:"Results",status:"Missing selected current reviewed draft"}],blockers:[{key:"1",status:"Hold",detail:"Results missing",action:"Prepare verified draft"}],privacy:"No raw CSV included."}};
const response=(d:unknown,status=200)=>({ok:status===200,status,json:async()=>d}) as Response;
function view(actorUid="owner"){return <GovernedPublicationView projectId="p1" ownerUid="owner" actorUid={actorUid} saved version={6} revision={5}/>;}
afterEach(()=>{cleanup();mock.mockReset();});
it("author-reviewed unknown requirements remain explicit; select latest draft and review package before downloads",async()=>{
 mock.mockResolvedValueOnce(response({status:"saved",profile})).mockResolvedValueOnce(response({status:"ok",sections:[section,{sectionId:"results",title:"Results",availability:"No provable latest draft",head:null}]})).mockResolvedValueOnce(response({status:"packaged",package:pkg,packageDigest:hash})).mockResolvedValueOnce(response({status:"reviewed",review:{packageId:id,decision:"Reviewed",publicationReady:false}}));
 render(view());fireEvent.change(screen.getByLabelText("Outlet title"),{target:{value:"Fixture journal"}});fireEvent.change(screen.getByLabelText("Publisher / society"),{target:{value:"Fixture publisher"}});fireEvent.change(screen.getByLabelText("Guideline source date"),{target:{value:"2026-01-01"}});fireEvent.change(screen.getByLabelText("Official guideline source URL (HTTPS)"),{target:{value:profile.sourceUrl}});fireEvent.change(screen.getByLabelText("Outlet review rationale"),{target:{value:"Author reviewed synthetic test details"}});expect(screen.getByText("Save author-reviewed outlet")).toBeDisabled();fireEvent.click(screen.getByLabelText(/I reviewed the actual guideline/));fireEvent.click(screen.getByText("Save author-reviewed outlet"));await screen.findByText(profileId);
 expect(JSON.parse(String(mock.mock.calls[0][2]?.body))).toMatchObject({requirements:{articleType:null,manuscriptWordLimit:null},requiredSections:null,confirmedReviewedSource:true});
 fireEvent.click(screen.getByText("Load latest section drafts"));await screen.findByText("Latest draft recorded");expect(screen.getByLabelText("Results")).toBeDisabled();fireEvent.click(screen.getByLabelText("Introduction"));expect(screen.getByText("Assemble review package")).toBeDisabled();fireEvent.click(screen.getByLabelText(/I selected the exact latest reviewed drafts/));fireEvent.click(screen.getByText("Assemble review package"));await screen.findByText(pkg.manifest.status);expect(screen.getByText(/Results missing/)).toBeVisible();expect(screen.queryByText("Download review manuscript (.md)")).toBeNull();
 const request=JSON.parse(String(mock.mock.calls[2][2]?.body));expect(request).toMatchObject({selections:[{sectionId:"intro",kind:"Literature",draftId,draftDigest:hash}],profileId,confirmedDraftOnly:true});expect(request).not.toHaveProperty("markdown");
 fireEvent.click(screen.getByLabelText(/I reviewed the exact package/));fireEvent.click(screen.getByLabelText(/I acknowledge this package is NOT/));fireEvent.change(screen.getByLabelText("Full package review rationale"),{target:{value:"Reviewed exact package and blockers"}});fireEvent.click(screen.getByText("Record package review"));await screen.findByText("Download review manuscript (.md)");
 mock.mockResolvedValueOnce(response({error:"Latest draft changed"},409));fireEvent.click(screen.getByText("Download review manifest (.json)"));expect(await screen.findByRole("alert")).toHaveTextContent("Latest draft changed");expect(mock.mock.calls[4][0]).toContain("/publication/export");
});
it("historical package hides content and export; only hold/reject allowed",async()=>{
 mock.mockResolvedValueOnce(response({status:"ok",current:false,package:{id},packageDigest:hash,review:null}));render(view());fireEvent.change(screen.getByLabelText("Recover review package ID"),{target:{value:id}});fireEvent.click(screen.getByText("Inspect package"));await screen.findByText(/Content and export blocked/);expect(screen.queryByText("Preview exact review Markdown")).toBeNull();
 fireEvent.click(screen.getByLabelText(/I reviewed the exact package/));fireEvent.click(screen.getByLabelText(/I acknowledge this package is NOT/));fireEvent.change(screen.getByLabelText("Full package review rationale"),{target:{value:"Need updated reviewed drafts"}});expect(screen.getByText("Record package review")).toBeDisabled();expect(screen.getByText("Hold")).toBeEnabled();
});
it("nonowner cannot use package controls; failed assembly no fallback",async()=>{
 const {rerender}=render(view("other"));expect(screen.queryByText("Load latest section drafts")).toBeNull();rerender(view());mock.mockResolvedValueOnce(response({status:"ok",sections:[section]})).mockResolvedValueOnce(response({error:"Latest draft not reviewed"},409));fireEvent.click(screen.getByText("Load latest section drafts"));await screen.findByText("Latest draft recorded");fireEvent.click(screen.getByLabelText("Introduction"));fireEvent.click(screen.getByLabelText(/I selected the exact latest reviewed drafts/));fireEvent.click(screen.getByText("Assemble review package"));expect(await screen.findByRole("alert")).toHaveTextContent("Latest draft not reviewed");expect(screen.queryByText("Download review manifest (.json)")).toBeNull();
});

import {createHash,webcrypto} from "node:crypto";
it("successful current export verifies actual file SHA-256 before invoking local download",async()=>{
 const file={filename:"manifest-REVIEW-ONLY.json",mime:"application/json;charset=utf-8",content:'{"publicationReady":false}',sha256:createHash("sha256").update('{"publicationReady":false}').digest("hex")};
 mock.mockResolvedValueOnce(response({status:"ok",current:true,package:pkg,packageDigest:hash,review:{decision:"Reviewed"}})).mockResolvedValueOnce(response({status:"review-package-export",publicationReady:false,files:[file]})).mockResolvedValueOnce(response({status:"review-package-export",publicationReady:false,files:[{...file,sha256:"0".repeat(64)}]}));
 const createURL=vi.fn(()=>"blob:fixture"),revoke=vi.fn(),click=vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
 const oldCreate=URL.createObjectURL,oldRevoke=URL.revokeObjectURL;Object.defineProperty(URL,"createObjectURL",{configurable:true,value:createURL});Object.defineProperty(URL,"revokeObjectURL",{configurable:true,value:revoke});
 vi.stubGlobal("crypto",webcrypto);
 try{
 render(view());fireEvent.change(screen.getByLabelText("Recover review package ID"),{target:{value:id}});fireEvent.click(screen.getByText("Inspect package"));await screen.findByText("Download review manifest (.json)");
 fireEvent.click(screen.getByText("Download review manifest (.json)"));await screen.findByText(/Verified review-only file downloaded/);expect(click).toHaveBeenCalledTimes(1);expect(createURL).toHaveBeenCalledTimes(1);expect(revoke).toHaveBeenCalledWith("blob:fixture");
 fireEvent.click(screen.getByText("Download review manifest (.json)"));expect(await screen.findByRole("alert")).toHaveTextContent("File SHA-256 mismatch");expect(click).toHaveBeenCalledTimes(1);
 }finally{click.mockRestore();Object.defineProperty(URL,"createObjectURL",{configurable:true,value:oldCreate});Object.defineProperty(URL,"revokeObjectURL",{configurable:true,value:oldRevoke});vi.unstubAllGlobals();}
});

it("submission preflight is server-only, exact scope and always Hold; rejects a forged readiness report",async()=>{
 const gates=["citation-validity","analysis-approval","applicable-ethics","author-reviewer-signoff","demo-contamination"].map(category=>({category,state:"Blocked",reason:"Exact current prerequisite missing",action:"Review source",bindingDigest:null}));
 const report={projectId:"p1",actorUid:"owner",packageId:id,packageDigest:hash,publicationReady:false,submissionEnabled:false,releaseAuthorized:false,reportDigest:hash,checkedAt:"2026-12-24T00:00:00Z",projectVersion:6,projectRevision:5,packageCurrent:false,gates,outlet:{state:"Blocked",reason:"Official requirements missing"}};
 mock.mockResolvedValueOnce(response({status:"ok",current:true,package:pkg,packageDigest:hash,review:{decision:"Reviewed"}})).mockResolvedValueOnce(response(report)).mockResolvedValueOnce(response({...report,publicationReady:true}));
 render(view());fireEvent.change(screen.getByLabelText("Recover review package ID"),{target:{value:id}});fireEvent.click(screen.getByText("Inspect package"));await screen.findByText("Check submission preflight");
 fireEvent.click(screen.getByText("Check submission preflight"));await screen.findByText("Publication on Hold — no final file authorized.");expect(screen.getByText("Final submission disabled")).toBeVisible();expect(screen.getByText("Applicable ethics and consent")).toBeVisible();
 expect(JSON.parse(String(mock.mock.calls[1][2]?.body))).toEqual({packageId:id,packageDigest:hash});
 fireEvent.click(screen.getByText("Check submission preflight"));expect(await screen.findByRole("alert")).toHaveTextContent("No valid current server submission preflight");expect(screen.queryByText("Publication on Hold — no final file authorized.")).toBeNull();expect(screen.queryByRole("button",{name:/submit manuscript|download final/i})).toBeNull();
});
