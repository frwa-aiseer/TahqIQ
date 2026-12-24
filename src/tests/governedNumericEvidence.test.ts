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

describe("R31a exact named numerical fields",()=>{
 const make=(algorithmVersion:string,numericResults:Record<string,number>,paragraph1:string,paragraph2:string,parameters:Record<string,unknown>,secondMeasurementVariable?:string)=>{
  const exactText=["Synthetic fixture only.",paragraph1,paragraph2,"Limitations."].join("\n\n"),text=exactText+" [A1]";
  const link={start:0,end:exactText.length,exactText,analysisId:"run",datasetHash:"dataset",resultHash:"result",wordingDigest:"wording",dataKind:"Synthetic",wording:{outcomeVariable:"score",algorithmVersion,planHash:"plan",numericResults,parameters,secondMeasurementVariable}};
  return {text,links:[link]};
 };
 it("distinguishes equal count/mean and numeric labels, exact field position and interval configuration",()=>{
  const d=make("welch-student-t-beta-v2",{n1:12,n2:12,mean1:12,mean2:12,meanDifference:0,t:0,df:22,pValue:1,ciLower:-1.5,ciUpper:1.5},'For the supplied outcome score, group "12" had n=12 and mean=12, and group "2026" had n=12 and mean=12.','The local Welch independent-samples comparison (first minus second group) returned mean difference=0, t=0, degrees of freedom=22, and two-sided p=1. The recorded 95% Student-t interval was [-1.5, 1.5].',{interval:"95% Student-t"});
  const records=deriveNumericEvidence({...base,text:d.text,fieldVersion:2,spans:resultNumericSpans(d,2)}).records;
  const twelve=records.filter(r=>r.value===12);
  expect(twelve.map(r=>r.fieldPath)).toEqual([null,"numericResults.n1","numericResults.mean1","numericResults.n2","numericResults.mean2"]);
  expect(twelve[0].verificationState).toBe("Unverified");
  expect(twelve[1].unit).toBe("Count");expect(twelve[2].unit).toContain("physical unit not independently established");
  expect(records.find(r=>r.value===2026)).toMatchObject({fieldPath:null,verificationState:"Unverified"});
  expect(records.find(r=>r.fieldPath==="parameters.interval")).toMatchObject({rawToken:"95%",unit:"Percent",measure:"Method interval level"});
  expect(records.find(r=>r.fieldPath==="numericResults.ciLower")).toMatchObject({value:-1.5,receiptDigest:"result",analysisRunId:"run",planHash:"plan"});
  const bad=structuredClone(d);bad.links[0].wording.numericResults.mean1=11;
  expect(()=>resultNumericSpans(bad,2)).toThrow(/differs from its named immutable field/);
  const edited=structuredClone(d);edited.text=edited.text.replace("and mean=12","and voltage=12");edited.links[0].exactText=edited.text.split(" [A1]")[0];edited.links[0].end=edited.links[0].exactText.length;
  expect(()=>resultNumericSpans(edited,2)).toThrow(/grammar mismatch/);
  expect(deriveNumericEvidence({...base,text:d.text,spans:resultNumericSpans(d)}).schemaVersion).toBe(1);
 });
 it("binds paired measurement identities, signed effect and p underflow without inventing a zero probability token",()=>{
  const d=make("paired-t-student-beta-v1",{nPairs:12,mean1:5,mean2:3,meanDifference:2,t:22,df:11,pValue:0,ciLower:1,ciUpper:3,cohensDz:0.5},'For 12 supplied complete matched rows, first measurement "score" had mean=5 and second measurement "second" had mean=3.','The paired-samples Student-t comparison (first minus second measurement) returned mean difference=2, t=22, degrees of freedom=11, two-sided p-value below numerical representation, 95% Student-t interval [1, 3], and signed Cohen\'s dz=0.5.',{interval:"95% Student-t interval on paired differences"},"second");
  const records=deriveNumericEvidence({...base,text:d.text,fieldVersion:2,spans:resultNumericSpans(d,2)}).records;
  expect(records.find(x=>x.fieldPath==="numericResults.mean2")).toMatchObject({variableName:"second",value:3});
  expect(records.find(x=>x.fieldPath==="numericResults.cohensDz")).toMatchObject({unit:"Dimensionless",value:0.5});
  expect(records.some(x=>x.fieldPath==="numericResults.pValue")).toBe(false);
 });
 it("binds bootstrap seed, replicate count and uncertainty, not a manufactured observation or p-value",()=>{
  const d=make("bootstrap-mulberry32-rejection-r7-v1",{group1Count:12,group2Count:12,observedDifference:2,bootstrapStandardError:0.8,percentileLower95:-0.1,percentileUpper95:3.1},'The supplied inputs for outcome score contained 12 values in group "a" and 12 values in group "b"; the input mean difference (first minus second group) was 2.','The nonparametric independent-group bootstrap used seed 12 and 100 simulated resamples. The recorded bootstrap standard error was 0.8 and 95% R7 percentile interval [-0.1, 3.1].',{seed:12,replicates:100,interval:"95% percentile (R7)"});
  const records=deriveNumericEvidence({...base,text:d.text,fieldVersion:2,spans:resultNumericSpans(d,2)}).records;
  expect(records.find(x=>x.fieldPath==="parameters.seed")).toMatchObject({value:12,unit:"Configuration identifier"});
  expect(records.find(x=>x.fieldPath==="parameters.replicates")).toMatchObject({value:100,measure:"Simulated resample count",unit:"Count"});
  expect(records.find(x=>x.fieldPath==="numericResults.percentileLower95")).toMatchObject({value:-0.1});
  expect(records.some(x=>x.fieldPath==="numericResults.pValue")).toBe(false);
 });
});


import {transitiveNumericSpans,type ReviewedNumericLedger,type NumericExcerptBlock} from "../server/governedNumericEvidence";
import {digestWorkflowPayload as digest} from "../server/durableWorkflowOrchestrator";
describe("R31c exact current transitive numerical occurrence provenance",()=>{
 const rootSource=(id:string,sectionId:string,text:string,spans:ReturnType<typeof reportedNumericSpan>):ReviewedNumericLedger=>{
  const draftDigest="draft-"+id,ledger=deriveNumericEvidence({draftId:id,draftDigest,createdAt:base.createdAt,text,spans});
  return {draftId:id,sectionId,draftDigest,reviewDigest:"review-"+id,text,ledger,ledgerDigest:digest(ledger)};
 };
 const block=(source:ReviewedNumericLedger,title:string,kind:string,start=0,end=source.text.length):NumericExcerptBlock=>({sectionId:source.sectionId,title,kind,draftId:source.draftId,draftDigest:source.draftDigest,reviewDigest:source.reviewDigest,sourceTextDigest:digest(source.text),start,end,exactText:source.text.slice(start,end),excerptDigest:digest(source.text.slice(start,end))});
 const author="Exactly selected reviewed wording only.";
 const render=(blocks:NumericExcerptBlock[],origins:string[]=[])=>({origins,blocks,text:[author,...origins,...blocks.flatMap(b=>["Exact reviewed wording from "+b.title+" (source-section scoped citations/results, not new assertions):",b.exactText]),"Limitations:"].join("\n\n")});
 it("inherits source versus reported semantics for equal values; downstream excerpt positions and chain are exact",()=>{
  const srcText="A fixture stated 12 volts.",src=rootSource("lit","intro",srcText,literatureNumericSpans({id:"lit",text:srcText,spans:[{text:srcText,start:0,end:srcText.length,claimDigest:"claim",directEvidence:[{sourceId:"source",evidenceId:"passage",evidenceDigest:"source-hash",exactPassage:srcText}]}]})),methodText="The plan anticipated 12 participants.",methods=rootSource("methods","methods",methodText,reportedNumericSpan(methodText,"protocol","proto"));
  const d=render([block(src,"Introduction","Introduction"),block(methods,"Methods","Methods")],["12 incidental wording remains held."]),input=new Map([[src.draftId,src],[methods.draftId,methods]]);
  const ledger=deriveNumericEvidence({...base,text:d.text,fieldVersion:4,spans:transitiveNumericSpans(d,author,input)});
  const numbers=ledger.records.filter(x=>x.value===12);expect(numbers.map(x=>x.verificationState)).toEqual(["Unverified","Verified","Unverified"]);
  expect(numbers[1]).toMatchObject({sourceType:"REVIEWED_DRAFT_EXCERPT",originSourceType:"VERIFIED_SOURCE",evidencePassageId:"passage",receiptDigest:"source-hash",unit:src.ledger.records[0].unit});
  expect(numbers[2]).toMatchObject({originSourceType:"RESEARCHER_PROTOCOL",receiptDigest:"proto"});
  const ancestor:ReviewedNumericLedger={draftId:base.draftId,sectionId:"discussion",draftDigest:base.draftDigest,reviewDigest:"discussion-review",text:d.text,ledger,ledgerDigest:digest(ledger)};
  const selected=block(ancestor,"Discussion","Discussion",numbers[1].start-17,numbers[1].end+7);
  const d2=render([selected]),next=deriveNumericEvidence({...base,draftId:"abstract",draftDigest:"abstract-hash",text:d2.text,fieldVersion:4,spans:transitiveNumericSpans(d2,author,new Map([[ancestor.draftId,ancestor]]))});
  const n=next.records.find(x=>x.value===12)!;expect(n.originSourceType).toBe("VERIFIED_SOURCE");expect(n.transitiveChain?.map(h=>h.draftId)).toEqual([ancestor.draftId,src.draftId]);expect(n.receiptDigest).toBe("source-hash");
  expect(n.transitiveChain?.[0]).toMatchObject({recordId:numbers[1].id,recordDigest:digest(numbers[1]),ledgerDigest:ancestor.ledgerDigest,recordStart:numbers[1].start});
 });
 it("rejects forged same-value change of units, stale review, wrong source/excerpt position, or ledger digest",()=>{
  const text="The plan anticipated 12 participants.",src=rootSource("methods","methods",text,reportedNumericSpan(text,"protocol","proto")),b=block(src,"Methods","Methods"),d=render([b]);
  const map=new Map([[src.draftId,src]]);
  expect(()=>transitiveNumericSpans(render([{...b,reviewDigest:"stale"}]),author,map)).toThrow(/binding differs/);
  expect(()=>transitiveNumericSpans(render([{...b,exactText:"The plan anticipated 12 volts.",excerptDigest:digest("The plan anticipated 12 volts.")}]),author,map)).toThrow(/excerpt offsets/);
  expect(()=>transitiveNumericSpans(render([{...b,start:1}]),author,map)).toThrow(/excerpt offsets/);
  const tampered=structuredClone(src);tampered.ledger.records[0].unit="Volts";
  expect(()=>transitiveNumericSpans(d,author,new Map([[src.draftId,tampered]]))).toThrow(/binding differs/);
  expect(()=>transitiveNumericSpans(d,author,new Map())).toThrow(/binding differs/);
 });
});
