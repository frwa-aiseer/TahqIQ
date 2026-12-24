import {describe,it,expect} from "vitest";
import {reviewFormatLines,escapeReviewLatex} from "../server/governedReviewFormats";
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
  const bound=bindReviewTexts(input.exactReviewText,sections);const links=[{key:source.key,label:"Source scope section-1 [S1]"}];
  expect(()=>checkReviewJatsStructure(out.xml.replace("10.1234/fixture","10.1234/wrong"),bound,[source],links)).toThrow(/metadata mismatch/);
  expect(()=>checkReviewJatsStructure(out.xml.replace("Source scope section-1 [S1]","Source scope section-1 [S2]"),bound,[source],links)).toThrow(/label\/count mismatch/);
  expect(doc.querySelector("journal-title")).toBeNull();expect(doc.querySelector("contrib email")).toBeNull();expect(doc.querySelector("ref year")).toBeNull();
 });
 it("rejects changed or absent text, duplicate heading and incorrect reference mapping",()=>{
  expect(()=>generateReviewJats({...input,exactReviewText:{...input.exactReviewText,"section-2":"Invented Methods"}})).toThrow(/hash mismatch/);
  expect(()=>generateReviewJats({...input,exactReviewText:{...input.exactReviewText,extra:"Unbound wording"}})).toThrow(/count mismatch/);
  expect(()=>generateReviewJats({...input,mapping:[{...input.mapping[0],key:"missing"}]})).toThrow(/Unbound/);
  expect(()=>generateReviewJats({...input,sections:sections.slice(0,5)})).toThrow(/six/);
  expect(()=>generateReviewJats({...input,sections:sections.map((s,i)=>i===5?{...s,kind:"Methods"}:s)})).toThrow(/kinds/);
  expect(()=>generateReviewJats({...input,mapping:[{...input.mapping[0],sectionId:"not-selected"}]})).toThrow(/Unbound/);
  expect(()=>checkReviewJatsStructure('<!DOCTYPE article SYSTEM "https://example.invalid/test"><article/>',[],[])).toThrow(/DOCTYPE/);
  expect(()=>checkReviewJatsStructure('<article><ref id="ref123"/><xref ref-type="bibr" rid="bad"/></article>',[],[source])).toThrow(/mapping mismatch/);
 });
});

it("rejects malformed metadata consistently; preserves literal section text rather than decoding Markdown",()=>{
 for(const f of [generateReviewRIS,generateReviewCSL]){
  expect(()=>f([{...source,title:"x\u0000y"}])).toThrow(/Invalid/);
  expect(()=>f([{...source,title:"x\ud800y"}])).toThrow(/Invalid/);
  expect(()=>f([{...source,year:0}])).toThrow(/year/);
  expect(()=>f([source,{...source,key:"ref456"}])).toThrow(/Duplicate/);
 }
 expect(generateReviewRIS([{...source,title:"Line\u2028TY  - JOUR\u0085ER  -"}]).split(/\r\n/).filter(x=>x.startsWith("TY"))).toEqual(["TY  - GEN"]);
 const lines=reviewFormatLines({title:input.title,packageDigest:input.packageDigest,manifestSha256:"e".repeat(64),manuscriptSha256:"f".repeat(64),sections,exactReviewText:input.exactReviewText},input.mapping);
 expect(lines.some(l=>l.text.includes("&lt;")&&l.text.includes("<tag>"))).toBe(true);
 expect(lines.some(l=>l.text==="## disguised heading"&&l.heading===0)).toBe(true);
 expect(lines.filter(l=>l.text.startsWith("Exact reviewed section SHA-256:")).length).toBe(6);
 expect(lines.find(l=>l.text.includes("Source scope section-1 [S1] -> ref123"))).toBeDefined();
 expect(escapeReviewLatex("xx \u003ctag> &lt; # \\input{bad}")).toContain("\\textbackslash{}input\\{bad\\}");
});
