import {createHash} from "node:crypto";
import {describe,it,expect} from "vitest";
import {generateGovernedReviewPdf,ReviewPdfUnavailableError} from "../server/governedReviewPdf";
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
const contents=["Résumé α ≤ 0.05; μ = 3.2. Связь.","Synthetic study introduction [S1].","Approved method.","Approved synthetic output.","Limitations and uncertainty.","Review conclusion."];
const kinds=["Abstract","Literature","Methods","Results","Discussion","Conclusion"];
function fixture(texts=contents){
 const sections=kinds.map((kind,i)=>({sectionId:"s"+i,title:kind==="Literature"?"Introduction":kind,kind,order:i,textSha256:sha(texts[i])}));
 return {title:"Synthetic scientific review",packageDigest:"a".repeat(64),manifestSha256:"b".repeat(64),manuscriptSha256:"c".repeat(64),sections,exactReviewText:Object.fromEntries(sections.map((s,i)=>[s.sectionId,texts[i]])),references:[{key:"ref123",title:"Bound reference",authors:["Researcher, A"],year:2024,venue:"Venue",doi:"10.1234/fixture"}],mapping:[{sectionId:"s1",label:"S1",key:"ref123",sourceId:"source",sourceDigest:"d".repeat(64)}],governanceLines:["Owner reviewed. Publication on Hold."]};
}
describe("governed actual reviewed PDF",()=>{
 it("generates real bounded PDF bytes for supported scientific Unicode and multiple pages",()=>{
  const input=fixture([contents[0],("Synthetic paragraph about review and evidence. ".repeat(250)+"\n")+("A".repeat(500)),...contents.slice(2)]);
  const p=generateGovernedReviewPdf(input);
  expect(p.bytes.subarray(0,5).toString()).toBe("%PDF-");expect(p.bytes.length).toBeGreaterThan(1000);
  expect(p.pageCount).toBeGreaterThan(2);expect(p.status).toBe("Generated review-only PDF");expect(p.publicationReady).toBe(false);
  expect(p.fontSha256).toMatch(/^[a-f0-9]{64}$/);
 });
 it("withholds unsupported script and combining marks instead of replacing scientific glyphs",()=>{
  expect(()=>generateGovernedReviewPdf(fixture(["不支持",...contents.slice(1)]))).toThrow(ReviewPdfUnavailableError);
  expect(()=>generateGovernedReviewPdf(fixture(["a\u0301",...contents.slice(1)]))).toThrow(/not supported/);
 });
 it("rejects mismatched reviewed text hash and excessive page content",()=>{
  const i=fixture();expect(()=>generateGovernedReviewPdf({...i,exactReviewText:{...i.exactReviewText,s0:"Tampered"}})).toThrow(/hash mismatch/);
  expect(()=>generateGovernedReviewPdf(fixture(["a".repeat(200001),...contents.slice(1)]))).toThrow(/bounded/);
 });
});
