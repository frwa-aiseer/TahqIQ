import {describe,it,expect} from "vitest";
import {deriveNumericEvidence,literatureNumericSpans,resultNumericSpans,reportedNumericSpan,downstreamNumericSpans} from "../server/governedNumericEvidence";
const base={draftId:"draft-fixture",draftDigest:"draft-hash",createdAt:"2026-01-01T00:00:00Z"};
describe("server-derived exact reviewed numeric evidence",()=>{
 it("binds an exact source number to source and passage, not a reused value",()=>{
  const text="A fixture had 12 plot labels. [S1]",d={id:base.draftId,text,spans:[{text:"A fixture had 12 plot labels.",start:0,end:29,claimDigest:"claim",directEvidence:[{sourceId:"source-1",evidenceId:"passage-1",exactPassage:"A fixture had 12 plot labels.",evidenceDigest:"passage-hash"}]}]};
  d.spans[0].end=d.spans[0].text.length;
  const records=deriveNumericEvidence({...base,text,spans:literatureNumericSpans(d)}).records;
  expect(records[0]).toMatchObject({value:12,normalizedValue:12,sourceType:"VERIFIED_SOURCE",sourceId:"source-1",evidencePassageId:"passage-1",verificationState:"Verified"});
  expect(records[1]).toMatchObject({value:null,sourceType:"ADMINISTRATIVE"});
  const changed="A fixture had 12 volts.";
  expect(deriveNumericEvidence({...base,text:changed,spans:literatureNumericSpans({...d,text:changed,spans:[{...d.spans[0],text:changed,end:changed.length}]})}).records[0].verificationState).toBe("Unverified");
 });
 it("preserves exact reviewed analysis binding and occurrence precision without inferring units",()=>{
  const text="Computed estimate 12.50; p=1e-4. [A1]",exactText=text.split(" [")[0];
  const records=deriveNumericEvidence({...base,text,spans:resultNumericSpans({text,links:[{start:0,end:exactText.length,exactText,analysisId:"run",datasetHash:"hash",resultHash:"result",wordingDigest:"wording",wording:{outcomeVariable:"score"},dataKind:"Synthetic"}]})}).records;
  expect(records[0]).toMatchObject({rawToken:"12.50",value:12.5,datasetHash:"hash",analysisRunId:"run",variableName:"score",receiptDigest:"result"});
  expect(records[1]).toMatchObject({value:.0001,rawToken:"1e-4"});
  expect(new Set(records.map(r=>r.id)).size).toBe(records.length);
  expect(()=>resultNumericSpans({text,links:[{start:0,end:exactText.length,exactText:"changed",analysisId:"run",datasetHash:"hash",resultHash:"result",wordingDigest:"wording",wording:{outcomeVariable:"score"},dataKind:"Synthetic"}]})).toThrow(/span mismatch/);
 });
 it("holds author planning, ambiguous compounds, unicode and exact excerpt as separately attributable",()=>{
  const text="Plan for 12 hours and twenty one participants, ١٨ possible items.";
  const r=deriveNumericEvidence({...base,text,spans:reportedNumericSpan(text,"protocol","proto")});
  expect(r.records.every(x=>x.sourceType==="RESEARCHER_PROTOCOL"&&x.verificationState==="Unverified")).toBe(true);
  expect(r.records.find(x=>x.rawToken==="twenty one")?.value).toBeNull();
  expect(r.records.find(x=>x.rawToken==="١٨")?.value).toBeNull();
  const excerpt="Mean was 12.",downstream="Reviewed: "+excerpt;
  const records=deriveNumericEvidence({...base,text:downstream,spans:downstreamNumericSpans({text:downstream,blocks:[{exactText:excerpt,draftId:"old-draft",draftDigest:"source",reviewDigest:"review",excerptDigest:"excerpt",start:10,end:22,sourceTextDigest:"text"}]})}).records;
  expect(records[0]).toMatchObject({sourceType:"REVIEWED_DRAFT_EXCERPT",sourceId:"old-draft",receiptDigest:"review",sourceStart:10,verificationState:"Unverified"});
 });
 it("holds unclassified numbers and enforces bounded coverage",()=>{
  const text="12% is not evidence.";
  expect(deriveNumericEvidence({...base,text,spans:[]}).records[0]).toMatchObject({value:12,verificationState:"Unverified",sourceType:"UNCLASSIFIED"});
  expect(()=>deriveNumericEvidence({...base,text:"12 ".repeat(513),spans:[]})).toThrow(/bounded section/);
 });
});
