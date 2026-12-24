import { describe, expect, it } from "vitest";
import { retrieveEvidence } from "../lib/evidenceRetrievalService";
describe("deterministic evidence retrieval", () => {
  it("returns ranked chunks with source and document provenance", () => {
    const chunk: any = { chunkId: "c1", projectId: "p1", sourceId: "s1", documentHash: "hash", documentVersion: "v1", chunkIndex: 0, text: "Randomized trial methods and consent", section: "Methods", page: 4, createdAt: "2026-01-01", surroundingContext: {}, provenance: {}, isDemo: false, isSynthetic: false };
    expect(retrieveEvidence("trial consent", [chunk], [], { projectId: "p1" })[0]).toMatchObject({ chunkId: "c1", sourceId: "s1", page: 4, documentVersion: "v1" });
  });
});
it("does not treat chunk creation as publication date and enforces source metadata filters",()=>{
 const chunk:any={chunkId:"c",projectId:"p",sourceId:"s",documentHash:"h",documentVersion:"v1",text:"crop irrigation",createdAt:"2026-12-24"};
 expect(retrieveEvidence("crop irrigation",[chunk],[],{dateFrom:"2025-01-01"})).toEqual([]);
 expect(retrieveEvidence("crop irrigation",[chunk],[],{dateFrom:"2025-01-01"},5,[{sourceId:"s",publicationDate:"2024-05-01"}])).toEqual([]);
 expect(retrieveEvidence("crop irrigation",[chunk],[],{studyType:"trial",verificationState:"Verified"},5,[{sourceId:"s",studyType:"trial",verificationState:"Unverified"}])).toEqual([]);
 expect(retrieveEvidence("crop irrigation",[chunk],[],{dateFrom:"2023-01-01",studyType:"trial",verificationState:"Verified"},5,[{sourceId:"s",publicationDate:"2024-05-01",studyType:"trial",verificationState:"Verified"}])).toHaveLength(1);
});
