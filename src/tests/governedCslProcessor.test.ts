// @vitest-environment node
// Server-only native citeproc test; no DOM is required.
import {describe,it,expect} from "vitest";
import {renderGovernedCsl,resolveGovernedCslStyle} from "../server/governedCslProcessor";
const key1="ref"+"a".repeat(24),key2="ref"+"b".repeat(24);
const entries=[{key:key1,title:"Synthetic study Alpha",authors:["Ada Example"],year:2024,venue:"Research fixture",doi:"10.1234/a"},{key:key2,title:"Synthetic study Beta",authors:["Bert Example"],year:2025,venue:"Research fixture",doi:"10.1234/b"}];
const mapping=[{sectionId:"sec-1",label:"S1",key:key2,sourceId:"source-b",sourceDigest:"source-hash-b"},{sectionId:"sec-1",label:"S2",key:key1,sourceId:"source-a",sourceDigest:"source-hash-a"},{sectionId:"sec-2",label:"S1",key:key2,sourceId:"source-b",sourceDigest:"source-hash-b"}];
describe("actual pinned local CSL citeproc",()=>{
 it("renders author-date and ordered bibliography in one actual processor execution",()=>{
  const r=renderGovernedCsl(entries,mapping,resolveGovernedCslStyle("chicago-author-date"));
  expect(r.status,r.status==="Unavailable"?r.reason:undefined).toBe("Rendered review-only CSL");
  expect(r.inText.map(x=>x.text)).toEqual(["(Bert Example 2025)","(Ada Example 2024)","(Bert Example 2025)"]);
  expect(r.bibliography.map(x=>x.key)).toEqual([key1,key2]);
  expect(r.bibliography[0].text).toContain("2024");
  expect(r.bibliography[0].text).toContain("Synthetic Study Alpha");
  expect(r.officialOutletVerified).toBe(false);
 },20000);
 it("renders numeric repeated citations in first occurrence order and matching bibliography",()=>{
  const r=renderGovernedCsl(entries,mapping,resolveGovernedCslStyle("http://www.zotero.org/styles/ieee"));
  expect(r.status,r.status==="Unavailable"?r.reason:undefined).toBe("Rendered review-only CSL");
  expect(r.inText.map(x=>x.text)).toEqual(["[1]","[2]","[1]"]);
  expect(r.bibliography.map(x=>x.key)).toEqual([key2,key1]);
  expect(r.bibliography[0].text).toContain("[1]");
  expect(r).toEqual(renderGovernedCsl(entries,mapping,resolveGovernedCslStyle("http://www.zotero.org/styles/ieee")));
 });
 it("maps exact reported style without certifying official outlet; unsupported style and missing runtime fail closed",()=>{
  const p={profileDigest:"reported",requirements:[{field:"referenceStyle",value:"IEEE",state:"Unverified"}]};
  expect(resolveGovernedCslStyle(null,p)).toMatchObject({styleKey:"ieee",basis:"Researcher-reported outlet"});
  expect(resolveGovernedCslStyle(null,{...p,requirements:[{field:"referenceStyle",value:"IEEE modified by unknown journal",state:"Unverified"}]}).styleKey).toBeNull();
  expect(renderGovernedCsl(entries,mapping,resolveGovernedCslStyle("unknown")).status).toBe("Unavailable");
  expect(renderGovernedCsl(entries,mapping,resolveGovernedCslStyle("ieee"),{binary:"/missing",styleRoot:"/missing"}).status).toBe("Unavailable");
  expect(renderGovernedCsl(entries,[{...mapping[0],key:"ref"+"c".repeat(24)}],resolveGovernedCslStyle("ieee")).status).toBe("Unavailable");
 });
});

it("accepts only an absolute explicitly configured executable path",async()=>{const {configuredCslRuntime}=await import("../server/governedCslProcessor");expect(configuredCslRuntime({}).binary).toBe("/usr/bin/pandoc");expect(configuredCslRuntime({TEHQIQ_CSL_PANDOC_BINARY:"/tmp/test/pandoc"}).binary).toBe("/tmp/test/pandoc");expect(()=>configuredCslRuntime({TEHQIQ_CSL_PANDOC_BINARY:"pandoc"})).toThrow(/absolute/);});
