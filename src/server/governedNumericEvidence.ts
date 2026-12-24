import {digestWorkflowPayload as digest,WorkflowOrchestrationError} from "./durableWorkflowOrchestrator";
import {hasExactNumericStatementSupport} from "../lib/governedScientificText";

type Basis={
 sourceType:"VERIFIED_SOURCE"|"ANALYSIS_OUTPUT"|"RESEARCHER_PROTOCOL"|"SYSTEMATIC_FLOW"|"REVIEWED_DRAFT_EXCERPT"|"ADMINISTRATIVE"|"UNCLASSIFIED";
 sourceId:string; datasetHash?:string|null;analysisRunId?:string|null;variableName?:string|null;evidencePassageId?:string|null;
 verificationState:"Verified"|"Unverified";
 unit:string; contextDigest:string; receiptDigest:string; detail:string; relatedEvidenceIds?:string[]; sourceStart?:number;sourceEnd?:number;sourceTextDigest?:string;
};
type Span={start:number;end:number;basis:Basis};
const UNKNOWN_UNIT="Not independently established; inspect exact reviewed wording";
const WORDS:Record<string,number>={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19,twenty:20,thirty:30,forty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90,hundred:100,thousand:1000,million:1000000,billion:1000000000};
const words=Object.keys(WORDS).join("|")+"|half|quarter|twice|thrice|percent|percentage";
const tokenPattern=new RegExp("\\[(?:S|A)\\d+(?:\\s*,\\s*(?:S|A)\\d+)*\\]|(?<![\\p{L}\\p{N}_])[-+−]?\\p{N}+(?:[.,]\\p{N}+)*(?:[eE][-+]?\\d+)?%?|\\b(?:"+words+")(?:[- ](?:"+words+"))*\\b","giu");
const fail=(message:string):never=>{throw new WorkflowOrchestrationError(message,"PREREQUISITES_BLOCKED");};
const unknown=(id:string,hash:string):Basis=>({sourceType:"UNCLASSIFIED",sourceId:id,verificationState:"Unverified",unit:UNKNOWN_UNIT,contextDigest:hash,receiptDigest:hash,detail:"Unclassified numeric wording; independent contextual assessment required."});
function numericValue(token:string):number|null{
 const t=token.normalize("NFKC").toLowerCase().replace(/^−/,"-").replace(/%$/,"");
 // Do not infer thousands separators, compound number words, decimal comma, or Unicode digit systems.
 if(/^[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(t)){const n=Number(t);return Number.isFinite(n)?n:null;}
 if(Object.hasOwn(WORDS,t)&&!["hundred","thousand","million","billion"].includes(t))return WORDS[t];
 return null;
}
function boundedSpan(text:string,start:number,end:number,basis:Basis):Span{
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>text.length)return fail("Numeric provenance span invalid.");
 return {start,end,basis};
}
export type NumericEvidenceRecord={
 id:string;value:number|null;normalizedValue:number|null;unit:string;sourceType:Basis["sourceType"];sourceId:string;
 datasetHash:string|null;analysisRunId:string|null;variableName:string|null;evidencePassageId:string|null;
 verificationState:Basis["verificationState"];createdAt:string;rawToken:string;start:number;end:number;
 contextDigest:string;receiptDigest:string;detail:string;relatedEvidenceIds:string[];sourceStart:number|null;sourceEnd:number|null;sourceTextDigest:string|null;
};
/** Only accepts exact text resolved from an immutable reviewed draft by the server.
 * Record verification concerns provenance, not independent scientific correctness. */
export function deriveNumericEvidence(input:{draftId:string;draftDigest:string;createdAt:string;text:string;spans:Span[]}){
 const {text,draftId,draftDigest,createdAt}=input;
 const records:NumericEvidenceRecord[]=[];
 for(const m of text.matchAll(tokenPattern)){
  const start=m.index!,end=start+m[0].length;
  let basis=input.spans.find(s=>s.start<=start&&s.end>=end)?.basis??unknown(draftId,draftDigest);
  if(/^\[(?:S|A)\d/.test(m[0]))basis={sourceType:"ADMINISTRATIVE",sourceId:draftId,verificationState:"Verified",unit:"Internal citation/result reference label, not an empirical number",contextDigest:digest(m[0]),receiptDigest:draftDigest,detail:"Exact server-assembled section-scoped bibliography or analysis label."};
  const value=basis.sourceType==="ADMINISTRATIVE"?null:numericValue(m[0]);
  const record={value,normalizedValue:value,unit:m[0].endsWith("%")&&basis.sourceType!=="ADMINISTRATIVE"?"Percent as literally written; no conversion":basis.unit,sourceType:basis.sourceType,sourceId:basis.sourceId,datasetHash:basis.datasetHash??null,analysisRunId:basis.analysisRunId??null,variableName:basis.variableName??null,evidencePassageId:basis.evidencePassageId??null,verificationState:(value===null&&basis.sourceType!=="ADMINISTRATIVE"?"Unverified":basis.verificationState) as Basis["verificationState"],createdAt,rawToken:m[0],start,end,contextDigest:basis.contextDigest,receiptDigest:basis.receiptDigest,detail:basis.detail,relatedEvidenceIds:basis.relatedEvidenceIds??[],sourceStart:basis.sourceStart??null,sourceEnd:basis.sourceEnd??null,sourceTextDigest:basis.sourceTextDigest??null};
  records.push({id:"numeric-"+digest({draftId,draftDigest,start,end,rawToken:m[0],receiptDigest:basis.receiptDigest}).slice(0,48),...record});
  if(records.length>512)return fail("Numeric provenance exceeds bounded section coverage; select shorter reviewed draft.");
 }
 return {schemaVersion:1,scope:"Exact reviewed text numeric occurrences; source binding only, not independent scientific validity. Null values are unresolved literal tokens or administrative labels; no unit conversion or invented precision.",draftId,draftDigest,textDigest:digest(text),records,unresolved:records.filter(r=>r.verificationState==="Unverified").length};
}
export function literatureNumericSpans(d:{id:string;text:string;spans:Array<{text:string;start:number;end:number;claimDigest:string;directEvidence:Array<{sourceId:string;evidenceId:string;exactPassage:string;evidenceDigest:string}>}>}):Span[]{
 return d.spans.map(s=>{
  if(d.text.slice(s.start,s.end)!==s.text)return fail("Exact literature span mismatch.");
  const matches=s.directEvidence.filter(e=>hasExactNumericStatementSupport(s.text,[e.exactPassage]));
  const e=matches[0];
  return boundedSpan(d.text,s.start,s.end,e?{sourceType:"VERIFIED_SOURCE",sourceId:e.sourceId,evidencePassageId:e.evidenceId,relatedEvidenceIds:matches.map(x=>x.evidenceId),unit:UNKNOWN_UNIT,verificationState:"Verified",contextDigest:digest(s.text),receiptDigest:e.evidenceDigest,detail:"Exact directly supported current approved source sentence; no independently inferred variable, measurement unit or scientific truth."}:unknown(d.id,s.claimDigest));
 });
}
export function resultNumericSpans(d:{text:string;links:Array<{start:number;end:number;exactText:string;analysisId:string;datasetHash:string;resultHash:string;wordingDigest:string;wording:{outcomeVariable:string};dataKind:string}>}):Span[]{
 return d.links.map(l=>{
  if(d.text.slice(l.start,l.end)!==l.exactText)return fail("Exact result span mismatch.");
  return boundedSpan(d.text,l.start,l.end,{sourceType:"ANALYSIS_OUTPUT",sourceId:l.analysisId,analysisRunId:l.analysisId,datasetHash:l.datasetHash,variableName:l.wording.outcomeVariable,unit:UNKNOWN_UNIT,verificationState:"Verified",contextDigest:l.wordingDigest,receiptDigest:l.resultHash,detail:"Exact current deterministic reviewed Results wording; numeric configuration, uncertainty and input labels interpreted only in original context. "+l.dataKind});
 });
}
export function reportedNumericSpan(text:string,id:string,hash:string):Span[]{
 return text.length?[boundedSpan(text,0,text.length,{sourceType:"RESEARCHER_PROTOCOL",sourceId:id,unit:UNKNOWN_UNIT,verificationState:"Unverified",contextDigest:digest(text),receiptDigest:hash,detail:"Current researcher-reported planned/protocol or descriptive wording; not independently established as performed or measured."})]:[];
}
export function downstreamNumericSpans(d:{text:string;blocks:Array<{exactText:string;draftId:string;draftDigest:string;reviewDigest:string;excerptDigest:string;start:number;end:number;sourceTextDigest:string}>}):Span[]{
 let cursor=0;return d.blocks.map(b=>{const start=d.text.indexOf(b.exactText,cursor);if(start<0)return fail("Exact reviewed excerpt missing.");cursor=start+b.exactText.length;return boundedSpan(d.text,start,cursor,{sourceType:"REVIEWED_DRAFT_EXCERPT",sourceId:b.draftId,unit:UNKNOWN_UNIT,verificationState:"Unverified",contextDigest:b.excerptDigest,receiptDigest:b.reviewDigest,sourceStart:b.start,sourceEnd:b.end,sourceTextDigest:b.sourceTextDigest,detail:"Exact immutable current reviewed upstream excerpt; retain original source-specific provenance and numeric interpretation, no new verification."});});
}
/** Systematic reporting values bind exact immutable report-level flow rather than pretending
 * to be measurements or unique-study counts. Unclassified findings stay on Hold. */
export function systematicNumericSpans(d:{id:string;assembly:{text:string;kind:string;links:{reviewId:string;systematicBinding:string;findings:unknown[]}}}):Span[]{
 const t=d.assembly.text,spans:Span[]=[];
 if(d.assembly.kind==="Methods")return reportedNumericSpan(t,d.assembly.links.reviewId,d.assembly.links.systematicBinding);
 for(const paragraph of t.split("\n\n")){
  if(paragraph.startsWith("Researcher-approved exact finding: ")){
   const statement=paragraph.slice("Researcher-approved exact finding: ".length).replace(/(?:\s+\[S\d+\])+$/,"");
   const proof=d.assembly.links.findings.find((f:any)=>f.claimTextDigest===digest(statement)) as any;
   if(!proof||!Array.isArray(proof.directEvidence)||!proof.directEvidence.length)return fail("Systematic exact finding numeric receipt missing.");
   const evidence=proof.directEvidence[0],start=t.indexOf(paragraph)+"Researcher-approved exact finding: ".length;
   spans.push(boundedSpan(t,start,start+statement.length,{sourceType:"VERIFIED_SOURCE",sourceId:evidence.sourceId,evidencePassageId:evidence.evidenceId,relatedEvidenceIds:proof.directEvidence.map((x:any)=>x.evidenceId),unit:UNKNOWN_UNIT,verificationState:proof.directEvidence.length===1?"Verified":"Unverified",contextDigest:digest(statement),receiptDigest:evidence.evidenceDigest,detail:"Current exact included-report finding with reviewed claim and passage proof; multiple direct sources require contextual assessment."}));
   continue;
  }
  if(!/^(Bounded report-level flow:|Screening disagreement resolution:|Included reports represented by selected direct-support findings:)/.test(paragraph))continue;
  const start=t.indexOf(paragraph);
  spans.push(boundedSpan(t,start,start+paragraph.length,{sourceType:"SYSTEMATIC_FLOW",sourceId:d.assembly.links.reviewId,unit:"Report/record count as defined by exact reviewed flow; not unique studies",verificationState:"Verified",contextDigest:digest(paragraph),receiptDigest:d.assembly.links.systematicBinding,detail:"Deterministic current bounded screening flow and review cohort; not empirical effect or study count."}));
 }
 return spans;
}
