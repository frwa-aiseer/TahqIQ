import React from "react";
import { cleanup,fireEvent,render,screen,waitFor } from "@testing-library/react";
import { afterEach,expect,it,vi } from "vitest";
import { GovernedEvidenceView } from "../components/views/GovernedEvidenceView";
import { authenticatedProjectFetch } from "../lib/authenticatedFetch";
import { webcrypto } from "node:crypto";
vi.mock("../lib/authenticatedFetch",()=>({authenticatedProjectFetch:vi.fn()}));
const mock=vi.mocked(authenticatedProjectFetch), projectId="p1",op="wf-op:"+"a".repeat(48),docId="doc-"+"a".repeat(48),hash="a".repeat(64);
const response=(data:unknown,status=200)=>({ok:status===200,status,json:async()=>data}) as Response;
const document={documentId:docId,sourceId:"source-1",sourceTitle:"Fixture study",documentHash:hash,documentVersion:"v1",filename:"sample.txt",chunkCount:2,warnings:[]};
const hit={documentId:docId,sourceId:"source-1",sourceTitle:"Fixture study",chunkId:"chunk-"+"a".repeat(24),documentHash:hash,documentVersion:"v1",sourceLocation:"paragraph:1",characterStart:0,characterEnd:21,parserId:"text",parserVersion:"1",text:"Irrigation crop yield",score:1,verification:"Needs Review"};
function view(enabled=true){return <GovernedEvidenceView projectId={projectId} proposalOperationId={op} enabled={enabled} sources={[{id:"source-1",title:"Fixture study"}]} />;}
afterEach(()=>{cleanup();mock.mockReset();vi.unstubAllGlobals();});
it("blocks disabled authorization and requires rights plus exact source acknowledgement for upload",async()=>{
 const {rerender}=render(view(false));expect(screen.queryByRole("button",{name:"Index lawful document"})).toBeNull();rerender(view());
 const upload=screen.getByRole("button",{name:"Index lawful document"});expect(upload).toBeDisabled();
 fireEvent.change(screen.getByLabelText("Imported source"),{target:{value:"source-1"}});
 const bytes=new TextEncoder().encode("Irrigation crop yield");const file=new File([bytes],"sample.txt",{type:"text/plain"});Object.defineProperty(file,"arrayBuffer",{value:async()=>bytes.buffer});
 fireEvent.change(screen.getByLabelText("Lawful text file"),{target:{files:[file]}});
 fireEvent.change(screen.getByLabelText("Rights basis"),{target:{value:"Author rights to manuscript"}});
 fireEvent.click(screen.getByLabelText(/right to store/));expect(upload).toBeDisabled();fireEvent.click(screen.getByLabelText(/exact file matches/));expect(upload).toBeEnabled();
 vi.stubGlobal("crypto",webcrypto);
 const actualHash=Array.from(new Uint8Array(await webcrypto.subtle.digest("SHA-256",bytes))).map(x=>x.toString(16).padStart(2,"0")).join("");
 mock.mockResolvedValueOnce(response({status:"indexed",document:{...document,documentHash:actualHash}}));fireEvent.click(upload);
 await screen.findByText(/Indexed 2 traceable text chunks/);expect(JSON.parse(String(mock.mock.calls[0][2]?.body))).toMatchObject({sourceId:"source-1",expectedHash:actualHash,confirmedRights:true,confirmedSourceMatch:true});
});
it("shows exact lexical retrieval loci and explicit review, and clears stale hits on server failure",async()=>{
 mock.mockResolvedValueOnce(response({status:"Completed",projectId,method:"Deterministic lexical term overlap",externalCalls:0,results:[hit],documents:[document],chunkCount:2})).mockResolvedValueOnce(response({status:"reviewed",record:{chunkId:hit.chunkId,documentHash:hash,verification:"Needs Review"}})).mockResolvedValueOnce(response({error:"Source approval revoked"},409));
 render(view());fireEvent.change(screen.getByLabelText(/Indexed document IDs/),{target:{value:docId}});fireEvent.change(screen.getByLabelText("Evidence query"),{target:{value:"Irrigation yield"}});fireEvent.click(screen.getByRole("button",{name:"Search indexed evidence (lexical)"}));
 await screen.findByText(hit.text);expect(screen.getByText(/paragraph:1, characters 0–21/)).toBeInTheDocument();expect(screen.getByRole("button",{name:"Relevant"})).toBeDisabled();
 fireEvent.change(screen.getByLabelText(/Relevance rationale/),{target:{value:"Relevant experimental evidence"}});fireEvent.click(screen.getByRole("button",{name:"Relevant"}));await screen.findByText(/Relevance recorded: Relevant/);
 fireEvent.click(screen.getByRole("button",{name:"Search indexed evidence (lexical)"}));await screen.findByRole("alert");expect(screen.getByRole("alert")).toHaveTextContent("Source approval revoked");expect(screen.queryByText(hit.text)).toBeNull();
});
it("shows no-result truthfully; no review control is fabricated",async()=>{
 mock.mockResolvedValueOnce(response({status:"No Results",projectId,method:"Deterministic lexical term overlap",externalCalls:0,results:[],documents:[document],chunkCount:2}));render(view());
 fireEvent.change(screen.getByLabelText(/Indexed document IDs/),{target:{value:docId}});fireEvent.change(screen.getByLabelText("Evidence query"),{target:{value:"Quantum simulation"}});fireEvent.click(screen.getByRole("button",{name:"Search indexed evidence (lexical)"}));
 await screen.findByText(/No matching passages/);expect(screen.queryByRole("button",{name:"Relevant"})).toBeNull();
});

it("recovers an indexed version via source and version without file upload",async()=>{
  mock.mockResolvedValueOnce(response({status:"indexed",document}));render(view());
  fireEvent.change(screen.getByLabelText("Imported source"),{target:{value:"source-1"}});fireEvent.click(screen.getByRole("button",{name:"Recover indexed version"}));
  await screen.findByText(/Recovered saved indexed version/);expect(JSON.parse(String(mock.mock.calls[0][2]?.body))).toEqual({proposalOperationId:op,sourceId:"source-1",documentVersion:"v1"});expect(screen.getByLabelText(/Indexed document IDs/)).toHaveValue(docId);
});

it("shows a real PDF page locator and chunk hash with no automatic verification",async()=>{
  const pdfHit={...hit,page:2,sourceLocation:"page:2",chunkHash:"b".repeat(64)};
  mock.mockResolvedValueOnce(response({status:"Completed",projectId,method:"Deterministic lexical term overlap",externalCalls:0,results:[pdfHit],documents:[{...document,format:"PDF",filename:"paper.pdf"}],chunkCount:2}));render(view());fireEvent.change(screen.getByLabelText(/Indexed document IDs/),{target:{value:docId}});fireEvent.change(screen.getByLabelText("Evidence query"),{target:{value:"Irrigation yield"}});fireEvent.click(screen.getByRole("button",{name:"Search indexed evidence (lexical)"}));
  await screen.findByText(/PDF page 2 \(page:2\)/);expect(screen.getByText(/Chunk SHA-256/)).toBeInTheDocument();expect(screen.getByRole("button",{name:"Relevant"})).toBeDisabled();
});

it("requires separate public registry consent, exact identity review and explicit passage approval with hashes",async()=>{
  const readback=vi.fn(async()=>true),checkId="srcchk-"+"a".repeat(48),chunkHash="b".repeat(64),newHit={...hit,chunkHash};
  mock.mockResolvedValueOnce(response({status:"checked",checkId,result:{status:"Match",metadata:{title:"Fixture study",authors:["Author"],year:2024,journalOrVenue:"Journal",doi:"10.1234/example"},message:"Exact registry match, not universal clearance",responseSha256:hash}})).mockResolvedValueOnce(response({status:"verified",receipt:{sourceId:"source-1",checkId},projectVersion:3})).mockResolvedValueOnce(response({status:"Completed",projectId,method:"Deterministic lexical term overlap",externalCalls:0,results:[newHit],documents:[document],chunkCount:2})).mockResolvedValueOnce(response({status:"reviewed",record:{chunkId:hit.chunkId,documentHash:hash,verification:"Needs Review"}})).mockResolvedValueOnce(response({status:"verified",evidence:{evidenceId:"evidence-1",documentHash:hash,verification:"Researcher Verified",governedProvenance:{chunkHash}},projectVersion:4}));
  const renderView=(version:number,revision:number)=><GovernedEvidenceView projectId={projectId} proposalOperationId={op} enabled sources={[{id:"source-1",title:"Fixture study"}]} projectVersion={version} trustedRevision={revision} onReadback={readback}/>;
  const {rerender}=render(renderView(2,1));fireEvent.change(screen.getByLabelText("Imported source"),{target:{value:"source-1"}});expect(screen.getByRole("button",{name:"Check exact DOI registry"})).toBeDisabled();fireEvent.click(screen.getByLabelText(/authorize sending the exact public DOI/));fireEvent.click(screen.getByRole("button",{name:"Check exact DOI registry"}));
  await screen.findByText("Registry outcome: Match");expect(screen.getByRole("button",{name:"Approve verified source metadata"})).toBeDisabled();fireEvent.click(screen.getByLabelText(/reviewed the exact returned bibliographic identity/));fireEvent.change(screen.getByLabelText("Source approval rationale"),{target:{value:"Identity matches exact DOI"}});fireEvent.click(screen.getByRole("button",{name:"Approve verified source metadata"}));await screen.findByText(/Source metadata approved/);expect(readback).toHaveBeenCalledWith(3);
  rerender(renderView(3,2));fireEvent.change(screen.getByLabelText(/Indexed document IDs/),{target:{value:docId}});fireEvent.change(screen.getByLabelText("Evidence query"),{target:{value:"Crop irrigation"}});fireEvent.click(screen.getByRole("button",{name:"Search indexed evidence (lexical)"}));await screen.findByText(hit.text);expect(screen.queryByRole("button",{name:"Approve exact passage evidence"})).toBeNull();
  fireEvent.change(screen.getByLabelText(/Relevance rationale/),{target:{value:"Relevant evidence"}});fireEvent.click(screen.getByRole("button",{name:"Relevant"}));await screen.findByText(/Relevance recorded: Relevant/);expect(screen.getByRole("button",{name:"Approve exact passage evidence"})).toBeDisabled();fireEvent.click(screen.getByLabelText(/checked the exact passage/));fireEvent.change(screen.getByLabelText("Passage approval rationale"),{target:{value:"Verified exact source copy"}});fireEvent.click(screen.getByRole("button",{name:"Approve exact passage evidence"}));await screen.findByText(/Researcher Verified: evidence-1/);expect(readback).toHaveBeenCalledWith(4);
  expect(JSON.parse(String(mock.mock.calls[4][2]?.body))).toMatchObject({expectedDocumentHash:hash,expectedChunkHash:chunkHash,confirmedExactPassage:true,expectedVersion:3,expectedRevision:2});
});

it("requires new affirmative semantic consent and shows configured-model failure without lexical fallback",async()=>{
 mock.mockResolvedValueOnce(response({error:"Local semantic embedding model Not Configured."},403));
 render(view());fireEvent.change(screen.getByLabelText(/Indexed document IDs/),{target:{value:docId}});fireEvent.change(screen.getByLabelText("Evidence query"),{target:{value:"water supply to plants"}});
 const button=screen.getByRole("button",{name:"Search indexed evidence (local semantic)"});expect(button).toBeDisabled();
 fireEvent.click(screen.getByLabelText(/authorize processing these exact documents/));expect(button).toBeEnabled();
 fireEvent.change(screen.getByLabelText("Evidence query"),{target:{value:"new water supply query"}});expect(button).toBeDisabled();
 fireEvent.click(screen.getByLabelText(/authorize processing these exact documents/));fireEvent.click(button);
 await screen.findByRole("alert");expect(screen.getByRole("alert")).toHaveTextContent("Not Configured");expect(mock).toHaveBeenCalledTimes(1);expect(mock.mock.calls[0][0]).toMatch(/evidence-semantic$/);expect(screen.queryByRole("button",{name:"Relevant"})).toBeNull();
});
it("sends only explicit source filters and displays current exact evidence without offering duplicate approval",async()=>{
 const filtered={...hit,publicationYear:2024,studyDesign:"Randomized trial",studyDesignBasis:"Researcher reported",sourceVerification:"Registry verified",verification:"Researcher Verified",evidenceId:"evidence-exact",evidenceStatus:"Current exact approval"};
 mock.mockResolvedValueOnce(response({status:"Completed",projectId,method:"Deterministic lexical term overlap",externalCalls:0,results:[filtered],documents:[document],chunkCount:2,excludedDocumentCount:1}));
 render(view());fireEvent.change(screen.getByLabelText(/Indexed document IDs/),{target:{value:docId}});fireEvent.change(screen.getByLabelText("Evidence query"),{target:{value:"water supply to plants"}});
 fireEvent.change(screen.getByLabelText("Publication year from"),{target:{value:"2024"}});
 fireEvent.change(screen.getByLabelText("Researcher-reported study design (exact)"),{target:{value:"Randomized trial"}});
 fireEvent.change(screen.getByLabelText("Current source registry state"),{target:{value:"Registry verified"}});
 fireEvent.click(screen.getByRole("button",{name:"Search indexed evidence (lexical)"}));
 await screen.findByText(/Current exact approved evidence: evidence-exact/);expect(screen.queryByRole("button",{name:"Relevant"})).toBeNull();
 expect(JSON.parse(String(mock.mock.calls[0][2]?.body))).toMatchObject({filters:{yearFrom:2024,studyDesign:"Randomized trial",sourceVerification:"Registry verified"}});
});

it("explicit model swap clears result and consent; rejects server response with mismatched selected model",async()=>{
 const a="1".repeat(64),b="2".repeat(64),models=[{modelKey:a,model:{modelId:"BGE",modelVersion:"1",dimension:384}},{modelKey:b,model:{modelId:"E5",modelVersion:"2",dimension:384}}];
 mock.mockResolvedValueOnce(response({status:"ok",projectId,models,defaultModelKey:a,externalCalls:0,availability:"Configured — runtime not yet checked"})).mockResolvedValueOnce(response({status:"Completed",projectId,method:"Local embedding cosine similarity",modelKey:a,model:models[0].model,externalCalls:0,results:[hit],documents:[document],chunkCount:2})).mockResolvedValueOnce(response({status:"Completed",projectId,method:"Local embedding cosine similarity",modelKey:a,model:models[0].model,externalCalls:0,results:[hit],documents:[document],chunkCount:2}));
 render(view());fireEvent.change(screen.getByLabelText(/Indexed document IDs/),{target:{value:docId}});fireEvent.change(screen.getByLabelText("Evidence query"),{target:{value:"water supply to plants"}});
 fireEvent.click(screen.getByRole("button",{name:"Check configured local embedding models"}));await screen.findByLabelText("Local embedding model");
 const button=screen.getByRole("button",{name:"Search indexed evidence (local semantic)"});const consent=screen.getByLabelText(/authorize processing these exact documents/);
 fireEvent.click(consent);fireEvent.click(button);await screen.findByText(hit.text);expect(JSON.parse(String(mock.mock.calls[1][2]?.body)).modelKey).toBe(a);
 fireEvent.change(screen.getByLabelText("Local embedding model"),{target:{value:b}});expect(button).toBeDisabled();expect(screen.queryByText(hit.text)).toBeNull();fireEvent.click(consent);fireEvent.click(button);await screen.findByRole("alert");expect(screen.queryByText(hit.text)).toBeNull();expect(JSON.parse(String(mock.mock.calls[2][2]?.body)).modelKey).toBe(b);
});
