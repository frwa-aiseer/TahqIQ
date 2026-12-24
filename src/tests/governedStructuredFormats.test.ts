import {describe,it,expect} from "vitest";
import {createHash} from "node:crypto";
import {generateReviewRIS,generateReviewCSL,generateReviewJats,bindReviewTexts,checkReviewJatsStructure} from "../server/governedStructuredFormats";
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const source={key:"ref123",title:"A <source> & title\nTY  - JOUR",authors:["Institution & Lab","Surname, First"],venue:"Venue <unknown>",doi:"10.1234/fixture"};
const kinds=["Abstract","Literature","Methods","Results","Discussion","Conclusion"];
const texts=kinds.map((k,i)=>"Synthetic "+k+" literal <tag> & &lt; ] \\ [S1] \n## disguised heading\r\n"+(i+1));
const sections=kinds.map((kind,i)=>({sectionId:"section-"+i,title:kind==="Literature"?"Introduction":kind,kind,order:i,textSha256:hash(texts[i])}));
const input={title:"Title < & \" \'",packageDigest:"a".repeat(64),exactReviewText:Object.fromEntries(sections.map((s,i)=>[s.sectionId,texts[i]])),sections,entries:[source],mapping:[{sectionId:"section-1",sourceScope:"section-1",label:"S1",key:source.key,sourceId:"source",sourceDigest:"b".repeat(64)}]};
describe("governed review structured formats",()=>{
 it("uses general reference type, omits missing year, prevents RIS tag injection and preserves literal CSL author names",()=>{
  const ris=generateReviewRIS([source]);const tags=ris.split(/\r\n/).filter(Boolean);
  expect(tags.filter(x=>x.startsWith("TY"))).toEqual(["TY  - GEN"]);expect(tags.filter(x=>x.startsWith("ER"))).toEqual(["ER  -"]);
  expect(ris).toContain("TI  - A <source> & title TY  - JOUR");expect(ris).not.toMatch(/^PY  -/m);expect(ris).toContain("DO  - 10.1234/fixture");
  const [csl]=generateReviewCSL([source]);expect(csl).toMatchObject({id:"ref123",type:"document",author:[{literal:"Institution & Lab"},{literal:"Surname, First"}],DOI:source.doi,title:source.title});expect(csl).not.toHaveProperty("issued");expect(csl).not.toHaveProperty("URL");
  expect(generateReviewCSL([{...source,year:2024}])[0].issued).toEqual({"date-parts":[[2024]]});
  expect(generateReviewRIS([{...source,year:2024}])).toContain("PY  - 2024");
 });
 it("restores exact six immutable text hashes and JATS source mapping with no external schema claim",()=>{
  expect(bindReviewTexts(input.exactReviewText,sections).map(x=>x.text)).toEqual(texts);
  const out=generateReviewJats(input);
  expect(out.validation).toEqual({structure:"Structural Check Passed",schema:"Validator Not Configured",publicationReady:false});
  expect(out.xml).not.toContain("<!DOCTYPE");expect(out.xml).not.toContain("<tag>");
  const doc=new DOMParser().parseFromString(out.xml,"application/xml");expect(doc.querySelector("parsererror")).toBeNull();
  expect(doc.querySelector("article-title")?.textContent).toBe(input.title);
  expect(Array.from(doc.querySelectorAll("p[content-type='reviewed-section-text']")).map(x=>hash(x.textContent!))).toEqual(sections.map(x=>x.textSha256));
  expect(doc.querySelector("xref")?.getAttribute("rid")).toBe(source.key);expect(doc.querySelector("ref pub-id")?.textContent).toBe(source.doi);
  expect(doc.querySelector("journal-title")).toBeNull();expect(doc.querySelector("contrib email")).toBeNull();expect(doc.querySelector("ref year")).toBeNull();
 });
 it("rejects changed or absent text, duplicate heading and incorrect reference mapping",()=>{
  expect(()=>generateReviewJats({...input,exactReviewText:{...input.exactReviewText,"section-2":"Invented Methods"}})).toThrow(/hash mismatch/);
  expect(()=>generateReviewJats({...input,exactReviewText:{...input.exactReviewText,extra:"Unbound wording"}})).toThrow(/count mismatch/);
  expect(()=>generateReviewJats({...input,mapping:[{...input.mapping[0],key:"missing"}]})).toThrow(/Unbound/);
  expect(()=>generateReviewJats({...input,sections:sections.slice(0,5)})).toThrow(/six/);
  expect(()=>checkReviewJatsStructure('<!DOCTYPE article SYSTEM "https://example.invalid/test"><article/>',[],[])).toThrow(/DOCTYPE/);
  expect(()=>checkReviewJatsStructure('<article><ref id="ref123"/><xref ref-type="bibr" rid="bad"/></article>',[],[source])).toThrow(/mapping mismatch/);
 });
});
