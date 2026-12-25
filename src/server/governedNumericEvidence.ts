import {validateReportedUnitLabel,type UnitDeclaration,type ReportedUnitColumn} from "../lib/governedMeasurementUnits";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError} from "./durableWorkflowOrchestrator";
import {BOOTSTRAP_VERSION,PAIRED_VERSION,WELCH_VERSION,ANOVA_VERSION,MANN_WHITNEY_VERSION,WILCOXON_VERSION,KRUSKAL_VERSION,REPEATED_VERSION,LINEAR_VERSION,LOGISTIC_VERSION} from "../lib/governedStatistics";
import {hasExactNumericStatementSupport} from "../lib/governedScientificText";

type OriginNumericSource="VERIFIED_SOURCE"|"ANALYSIS_OUTPUT"|"RESEARCHER_PROTOCOL"|"SYSTEMATIC_FLOW"|"UNCLASSIFIED";
type NumericHop={draftId:string;draftDigest:string;reviewDigest:string;sourceTextDigest:string;excerptDigest:string;excerptStart:number;excerptEnd:number;recordId:string;recordDigest:string;recordStart:number;recordEnd:number;ledgerDigest:string};
type UnitBasis="Method-defined"|"Researcher-reported"|"Derived from researcher-reported labels"|"Unknown";
type Basis={
 sourceType:"VERIFIED_SOURCE"|"ANALYSIS_OUTPUT"|"RESEARCHER_PROTOCOL"|"SYSTEMATIC_FLOW"|"REVIEWED_DRAFT_EXCERPT"|"ADMINISTRATIVE"|"UNCLASSIFIED";
 sourceId:string; datasetHash?:string|null;analysisRunId?:string|null;variableName?:string|null;evidencePassageId?:string|null;
 verificationState:"Verified"|"Unverified";
 unit:string; contextDigest:string; receiptDigest:string; detail:string; relatedEvidenceIds?:string[]; sourceStart?:number;sourceEnd?:number;sourceTextDigest?:string; fieldPath?:string;measure?:string;algorithmVersion?:string;planHash?:string;originSourceType?:OriginNumericSource;transitiveChain?:NumericHop[];unitBasis?:UnitBasis;unitDeclarationDigest?:string|null;unitInputs?:ReportedUnitColumn[];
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
 contextDigest:string;receiptDigest:string;detail:string;relatedEvidenceIds:string[];sourceStart:number|null;sourceEnd:number|null;sourceTextDigest:string|null;fieldPath?:string|null;measure?:string|null;algorithmVersion?:string|null;planHash?:string|null;originSourceType?:OriginNumericSource|null;transitiveChain?:NumericHop[];unitBasis?:UnitBasis;unitDeclarationDigest?:string|null;unitInputs?:ReportedUnitColumn[];
};
/** Independent conservative coverage check of the exact reviewed text. A literal
 * token can be attributable without its numerical meaning/physical unit being
 * established. Do not silently ignore numeric glyphs inside words/identifiers,
 * partial decimals/fractions or ambiguous numbered source statements. This
 * report does not alter historical ledger schemas/records or normalize guessed values. */
export function auditNumericCoverage(text:string,records:readonly NumericEvidenceRecord[]){
 type Issue={start:number;end:number;rawToken:string;reason:string;recordIds:string[]};
 const issues:Issue[]=[];
 function issue(start:number,end:number,reason:string,linked:readonly NumericEvidenceRecord[]=[]){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>text.length)return fail("Numeric coverage audit offset invalid.");
  issues.push({start,end,rawToken:text.slice(start,end),reason,recordIds:linked.map(r=>r.id)});
  if(issues.length>1024)return fail("Numeric coverage audit exceeds bounded occurrence scope.");
 }
 // Independent Unicode glyph scan; source text uses JS UTF-16 offsets.
 for(const m of text.matchAll(/\p{N}+/gu)){
  const start=m.index!,end=start+m[0].length;
  for(let k=start;k<end;){const point=text.codePointAt(k)!,size=point>0xffff?2:1;
   if(!records.some(r=>r.start<=k&&r.end>=k+size))issue(k,k+size,"Numeric glyph not captured by the legacy token grammar; meaning unknown.");
   k+=size;
  }
 }
 // Detect quantitative words not covered by the historic number-word parser,
 // without assigning them a value or interpreting a non-quantitative usage.
 for(const m of text.matchAll(/\b(?:dozens?|double[ds]?|triple[ds]?|quadruple[ds]?|twofold|threefold|fourfold|[a-z]+fold|per\s+cent|one-half|one-third)\b/giu)){
  const start=m.index!,end=start+m[0].length;
  // Leave candidates for review, not inferred numbers.
  if(!records.some(r=>r.start<=start&&r.end>=end))issue(start,end,"Possible quantitative wording; no numerical value inferred.");
 }
 for(const r of records){
  if(r.sourceType==="ADMINISTRATIVE")continue;
  if(text.slice(r.start,r.end)!==r.rawToken)return fail("Numeric coverage record differs from exact text.");
  const prefix=text.slice(Math.max(0,r.start-3),r.start),suffix=text.slice(r.end,r.end+3);
  if(!r.fieldPath&&(!r.transitiveChain?.length||r.originSourceType!=="ANALYSIS_OUTPUT")){
   if(/[.\/⁄]$/.test(prefix)&&/^[.\/⁄]?[-+−]?\p{N}/u.test(r.rawToken)||/^[\/⁄]\p{N}/u.test(suffix))issue(r.start,r.end,"Possible partial decimal, fraction or composite numeric expression; legacy value is not a verified interpretation.",[r]);
   if(/[\p{L}_]$/u.test(prefix)&&/^[-+−]?\p{N}/u.test(r.rawToken)||/^\p{L}/u.test(suffix)&&/\p{N}$/u.test(r.rawToken))issue(r.start,r.end,"Adjacent identifier or unit token; exact measure/unit semantics not inferred.",[r]);
  }
  if(r.sourceType==="VERIFIED_SOURCE"||r.originSourceType==="VERIFIED_SOURCE"){
   if(r.relatedEvidenceIds.length!==1||!r.evidencePassageId)issue(r.start,r.end,"Multiple or absent exact direct passage identities require contextual review.",[r]);
   if(!r.measure||!r.variableName||!r.unitBasis||r.unitBasis==="Unknown")issue(r.start,r.end,"Exact source wording does not establish a named physical measure, variable or unit independently.",[r]);
  }
  if(r.sourceType==="RESEARCHER_PROTOCOL"||r.originSourceType==="RESEARCHER_PROTOCOL")issue(r.start,r.end,"Researcher-reported planned/protocol wording; actual performed or measured fact not verified.",[r]);
  if(r.verificationState==="Unverified")issue(r.start,r.end,"Unresolved numeric provenance or contextual interpretation.",[r]);
 }
 return {version:"numeric-occurrence-coverage-v1",textDigest:digest(text),status:issues.length?"Needs review":"No flagged coverage gaps",issues,issueCount:issues.length,scope:"Exact reviewed text only. Administrative labels are not empirical claims. Candidate flags do not assert scientific truth or completeness of semantic interpretation; independent factual/unit review remains required."};
}
/** Only accepts exact text resolved from an immutable reviewed draft by the server.
 * Record verification concerns provenance, not independent scientific correctness. */
export function deriveNumericEvidence(input:{draftId:string;draftDigest:string;createdAt:string;text:string;spans:Span[];fieldVersion?:2|3|4|5|6;coverageAudit?:boolean}){
 const {text,draftId,draftDigest,createdAt}=input;
 const records:NumericEvidenceRecord[]=[];
 for(const m of text.matchAll(tokenPattern)){
  const start=m.index!,end=start+m[0].length;
  let basis=(input.fieldVersion!==undefined?input.spans.find(s=>s.start===start&&s.end===end&&(s.basis.fieldPath||((input.fieldVersion===4||input.fieldVersion===6)&&s.basis.transitiveChain?.length))):undefined)?.basis??input.spans.find(s=>s.start<=start&&s.end>=end)?.basis??unknown(draftId,draftDigest);
  if(/^\[(?:S|A)\d/.test(m[0]))basis={sourceType:"ADMINISTRATIVE",sourceId:draftId,verificationState:"Verified",unit:"Internal citation/result reference label, not an empirical number",contextDigest:digest(m[0]),receiptDigest:draftDigest,detail:"Exact server-assembled section-scoped bibliography or analysis label."};
  const value=basis.sourceType==="ADMINISTRATIVE"?null:numericValue(m[0]);
  const record={value,normalizedValue:value,unit:m[0].endsWith("%")&&basis.sourceType!=="ADMINISTRATIVE"&&!basis.fieldPath&&!basis.transitiveChain?.length?"Percent as literally written; no conversion":basis.unit,sourceType:basis.sourceType,sourceId:basis.sourceId,datasetHash:basis.datasetHash??null,analysisRunId:basis.analysisRunId??null,variableName:basis.variableName??null,evidencePassageId:basis.evidencePassageId??null,verificationState:(value===null&&basis.sourceType!=="ADMINISTRATIVE"?"Unverified":basis.verificationState) as Basis["verificationState"],createdAt,rawToken:m[0],start,end,contextDigest:basis.contextDigest,receiptDigest:basis.receiptDigest,detail:basis.detail,relatedEvidenceIds:basis.relatedEvidenceIds??[],sourceStart:basis.sourceStart??null,sourceEnd:basis.sourceEnd??null,sourceTextDigest:basis.sourceTextDigest??null,...(input.fieldVersion!==undefined?{fieldPath:basis.fieldPath??null,measure:basis.measure??null,algorithmVersion:basis.algorithmVersion??null,planHash:basis.planHash??null}:{}),...([4,6].includes(input.fieldVersion??0)?{originSourceType:basis.originSourceType??null,transitiveChain:basis.transitiveChain??[]}:{}) ,...([5,6].includes(input.fieldVersion??0)?{unitBasis:basis.unitBasis??(basis.sourceType==="ADMINISTRATIVE"?"Method-defined":"Unknown"),unitDeclarationDigest:basis.unitDeclarationDigest??null,unitInputs:basis.unitInputs??[]}:{})};
  records.push({id:"numeric-"+digest({draftId,draftDigest,start,end,rawToken:m[0],receiptDigest:basis.receiptDigest}).slice(0,48),...record});
  if(records.length>512)return fail("Numeric provenance exceeds bounded section coverage; select shorter reviewed draft.");
 }
 if(input.fieldVersion!==undefined&&input.spans.filter(s=>s.basis.fieldPath||((input.fieldVersion===4||input.fieldVersion===6)&&s.basis.transitiveChain?.length)).some(s=>!records.some(r=>r.start===s.start&&r.end===s.end&&r.fieldPath===(s.basis.fieldPath??null)&&(!s.basis.transitiveChain||digest(r.transitiveChain)===digest(s.basis.transitiveChain)))))return fail("Named numeric field occurrence was not captured exactly. Review a new draft before export.");
 return {schemaVersion:input.fieldVersion??1,scope:[4,6].includes(input.fieldVersion??0)?"Exact reviewed downstream occurrence with literal excerpt-to-upstream field/passage chain when current and supported; no new fact, physical-unit inference or scientific approval. Unresolved context remains held.":input.fieldVersion!==undefined?"Exact reviewed numeric occurrences; explicit computed field bindings where supported, unresolved labels/context remain held. No independently established physical units or scientific validity.":"Exact reviewed text numeric occurrences; source binding only, not independent scientific validity. Null values are unresolved literal tokens or administrative labels; no unit conversion or invented precision.",draftId,draftDigest,textDigest:digest(text),records,unresolved:records.filter(r=>r.verificationState==="Unverified").length,...(input.coverageAudit?{coverageAudit:auditNumericCoverage(text,records)}:{})};
}
export function literatureNumericSpans(d:{id:string;text:string;spans:Array<{text:string;start:number;end:number;claimDigest:string;directEvidence:Array<{sourceId:string;evidenceId:string;exactPassage:string;evidenceDigest:string}>}>}):Span[]{
 return d.spans.map(s=>{
  if(d.text.slice(s.start,s.end)!==s.text)return fail("Exact literature span mismatch.");
  const matches=s.directEvidence.filter(e=>hasExactNumericStatementSupport(s.text,[e.exactPassage]));
  const e=matches[0];
  return boundedSpan(d.text,s.start,s.end,e?{sourceType:"VERIFIED_SOURCE",sourceId:e.sourceId,evidencePassageId:e.evidenceId,relatedEvidenceIds:matches.map(x=>x.evidenceId),unit:UNKNOWN_UNIT,verificationState:"Verified",contextDigest:digest(s.text),receiptDigest:e.evidenceDigest,detail:"Exact directly supported current approved source sentence; no independently inferred variable, measurement unit or scientific truth."}:unknown(d.id,s.claimDigest));
 });
}
type ResultLink={start:number;end:number;exactText:string;analysisId:string;datasetHash:string;resultHash:string;wordingDigest:string;wording:{outcomeVariable:string;algorithmVersion?:string;planHash?:string;numericResults?:unknown;parameters?:unknown;secondMeasurementVariable?:string;predictorColumns?:string[];conditionColumns?:string[];unitDeclaration?:UnitDeclaration;unitDeclarationDigest?:string};dataKind:string};
type Field={path:string;measure:string;unit:string;variableName?:string|null;value:number};
const unitOutcome="Input outcome units; physical unit not independently established";
const unitDifference="Input difference units; common physical unit not independently established";
const unitCount="Count",unitless="Dimensionless";
const recordObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const regexEscape=(v:string)=>v.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
/** Exact deterministic formatter grammar, not a number-lookup whitelist.
 * The parent draft resolver independently re-executes and verifies the complete immutable result and wording.
 * Field offsets here are captured only from the entire matching paragraph, including the measure and label context. */
function comparisonFields(text:string,l:ResultLink,base:Basis,fieldVersion?:2|3|5):Span[]{
 const w=l.wording,n=w.numericResults,p=w.parameters;if(!recordObject(n)||!recordObject(p)||!w.planHash)return fail("Current comparison field provenance missing.");
 const make=(name:string,measure:string,unit:string,variableName:string|null=null):Field=>{
  let value:unknown=n;for(const part of name.split(".")){if(!recordObject(value)&&!Array.isArray(value))return fail("Invalid nested numeric field "+name);value=(value as Record<string,unknown>)[part];}
  if(typeof value!=="number"||!Number.isFinite(value))return fail("Invalid exact comparison field "+name);
  return {path:"numericResults."+name,measure,unit,value,variableName};
 };
 const parameter=(name:string,measure:string,unit:string):Field=>{
  const v=p[name];if(typeof v!=="number"||!Number.isFinite(v))return fail("Invalid exact comparison parameter "+name);return {path:"parameters."+name,measure,unit,value:v};
 };
 const interval:Field={path:"parameters.interval",measure:"Method interval level",unit:"Percent",value:95};
 if([WELCH_VERSION,PAIRED_VERSION,BOOTSTRAP_VERSION,LINEAR_VERSION,LOGISTIC_VERSION].includes(w.algorithmVersion??"")&&(typeof p.interval!=="string"||!p.interval.startsWith("95%")))return fail("Exact interval parameter mismatch.");
 const outcome=w.outcomeVariable,spans:Span[]=[];
 const declaration=w.unitDeclaration,declDigest=w.unitDeclarationDigest;
 if(fieldVersion===5&&(declaration||declDigest)){
  if(!declaration||!declDigest||declaration.schemaVersion!==1||declaration.basis!=="Researcher-reported; not independently verified"||!Array.isArray(declaration.columns)||declaration.columns.some(c=>typeof c.variableName!=="string"||!validateReportedUnitLabel(c.unit))||new Set(declaration.columns.map(c=>c.variableName)).size!==declaration.columns.length||digest(declaration)!==declDigest)return fail("Reported measurement unit declaration digest or exact labels invalid.");
 }
 function units(f:Field):Pick<Basis,"unit"|"unitBasis"|"unitDeclarationDigest"|"unitInputs">{
  if(fieldVersion!==5)return {unit:f.unit};
  if([unitCount,unitless,"Percent","Configuration identifier","Binary outcome coding","Log odds"].includes(f.unit))return {unit:f.unit,unitBasis:"Method-defined"};
  const input=(name:string|undefined|null)=>name?declaration?.columns.find(c=>c.variableName===name):undefined;
  const outcomeUnit=input(outcome),variable=input(f.variableName),predictor=input(w.predictorColumns?.[0]),matched=input(w.secondMeasurementVariable);
  let required:(ReportedUnitColumn|undefined)[]=[],label:string|null=null,derived=false;
  if(f.unit===unitOutcome){required=[variable];label=variable?.unit??null;}
  else if(f.unit===unitDifference){required=[outcomeUnit,...(w.algorithmVersion===PAIRED_VERSION?[matched]:[])];label=required.every(r=>r?.unit&&r.unit===outcomeUnit?.unit)?outcomeUnit!.unit:null;}
  else if(f.unit.startsWith("Squared input outcome units")){required=[outcomeUnit];label=outcomeUnit?.unit?"("+outcomeUnit.unit+") squared":null;derived=true;}
  else if(f.unit.startsWith("Input outcome units per input predictor unit")){required=[outcomeUnit,predictor];label=outcomeUnit?.unit&&predictor?.unit?"("+outcomeUnit.unit+") per ("+predictor.unit+")":null;derived=true;}
  else if(f.unit.startsWith("Log odds per input predictor unit")){required=[predictor];label=predictor?.unit?"Log odds per ("+predictor.unit+")":null;derived=true;}
  return {unit:label??f.unit,unitBasis:label?(derived?"Derived from researcher-reported labels":"Researcher-reported"):"Unknown",unitDeclarationDigest:declDigest??null,unitInputs:required.filter((r):r is ReportedUnitColumn=>!!r)};
 }

 // The JSON group and measurement identity is captured as an opaque quoted label, never a numerical observation.
 const q=String.raw`"(?:[^"\\]|\\.)*"`;
 const numeric=String.raw`([-+]?(?:[0-9]+(?:\.[0-9]+)?)(?:e[-+]?[0-9]+)?)`;
 const pct=String.raw`(95%)`;
 const pieces=l.exactText.split("\n\n"),expectedParagraphs=[LINEAR_VERSION,LOGISTIC_VERSION].includes(w.algorithmVersion??"")?5:[MANN_WHITNEY_VERSION,WILCOXON_VERSION].includes(w.algorithmVersion??"")?3:4;if(pieces.length!==expectedParagraphs)return fail("Comparison wording paragraphs changed.");
 const at=(i:number)=>l.start+pieces.slice(0,i).reduce((sum,x)=>sum+x.length+2,0);
 function bind(i:number,pattern:string,fields:Field[]){
  const match=new RegExp("^"+pattern+"$","d").exec(pieces[i]);
  if(!match?.indices||match.length!==fields.length+1)return fail("Exact comparison field grammar mismatch.");
  fields.forEach((f,k)=>{
   const ix=match.indices![k+1],raw=match[k+1],expected=String(f.value)+(f.path==="parameters.interval"?"%":"");
   if(!ix||raw!==expected)return fail("Exact comparison value differs from its named immutable field: "+f.path);
   const start=at(i)+ix[0],end=at(i)+ix[1];
   if(text.slice(start,end)!==raw)return fail("Exact comparison occurrence offset mismatch.");
   spans.push(boundedSpan(text,start,end,{...base,fieldPath:f.path,measure:f.measure,...units(f),variableName:f.variableName??null,verificationState:"Verified",contextDigest:digest({wording:l.wordingDigest,field:f.path,raw,start,end,paragraph:pieces[i]}),detail:"Exact named current approved numerical field; not independent scientific validation.",algorithmVersion:w.algorithmVersion,planHash:w.planHash}));
  });
 }
 const esc=regexEscape,out=(name:string,measure:string,unit=unitOutcome,varName=outcome)=>make(name,measure,unit,varName),cnt=(name:string,measure:string)=>make(name,measure,unitCount),dim=(name:string,measure:string)=>make(name,measure,unitless);
 if(w.algorithmVersion===WELCH_VERSION){
  const pField=dim("pValue","Two-sided p-value");
  bind(1,esc("For the supplied outcome "+outcome+", group ")+q+esc(" had n=")+numeric+esc(" and mean=")+numeric+esc(", and group ")+q+esc(" had n=")+numeric+esc(" and mean=")+numeric+esc("."),[cnt("n1","First group count"),out("mean1","First group mean"),cnt("n2","Second group count"),out("mean2","Second group mean")]);
  const underflow=pField.value===0,pText=underflow?esc("a two-sided p-value below numerical representation (underflow; not exact zero)"):esc("two-sided p=")+numeric;
  bind(2,esc("The local Welch independent-samples comparison (first minus second group) returned mean difference=")+numeric+esc(", t=")+numeric+esc(", degrees of freedom=")+numeric+esc(", and ")+pText+esc(". The recorded ")+pct+esc(" Student-t interval was [")+numeric+esc(", ")+numeric+esc("]."),[out("meanDifference","Mean difference",unitDifference),dim("t","Student t statistic"),dim("df","Degrees of freedom"),...(underflow?[]:[pField]),interval,out("ciLower","Interval lower",unitDifference),out("ciUpper","Interval upper",unitDifference)]);
 }else if(w.algorithmVersion===PAIRED_VERSION){
  const pField=dim("pValue","Two-sided p-value");
  if(!w.secondMeasurementVariable)return fail("Exact paired measurement variable missing.");
  bind(1,esc("For ")+numeric+esc(" supplied complete matched rows, first measurement "+JSON.stringify(outcome)+" had mean=")+numeric+esc(" and second measurement "+JSON.stringify(w.secondMeasurementVariable)+" had mean=")+numeric+esc("."),[cnt("nPairs","Matched pair count"),out("mean1","First measurement mean"),out("mean2","Second measurement mean",unitOutcome,w.secondMeasurementVariable)]);
  const underflow=pField.value===0,pText=underflow?esc("two-sided p-value below numerical representation"):esc("two-sided p=")+numeric;
  bind(2,esc("The paired-samples Student-t comparison (first minus second measurement) returned mean difference=")+numeric+esc(", t=")+numeric+esc(", degrees of freedom=")+numeric+esc(", ")+pText+esc(", ")+pct+esc(" Student-t interval [")+numeric+esc(", ")+numeric+esc("], and signed Cohen's dz=")+numeric+esc("."),[out("meanDifference","Paired mean difference",unitDifference),dim("t","Student t statistic"),dim("df","Degrees of freedom"),...(underflow?[]:[pField]),interval,out("ciLower","Interval lower",unitDifference),out("ciUpper","Interval upper",unitDifference),dim("cohensDz","Signed Cohen dz")]);
 }else if(w.algorithmVersion===BOOTSTRAP_VERSION){
  bind(1,esc("The supplied inputs for outcome "+outcome+" contained ")+numeric+esc(" values in group ")+q+esc(" and ")+numeric+esc(" values in group ")+q+esc("; the input mean difference (first minus second group) was ")+numeric+esc("."),[cnt("group1Count","First group input count"),cnt("group2Count","Second group input count"),out("observedDifference","Input mean difference",unitDifference)]);
  bind(2,esc("The nonparametric independent-group bootstrap used seed ")+numeric+esc(" and ")+numeric+esc(" simulated resamples. The recorded bootstrap standard error was ")+numeric+esc(" and ")+pct+esc(" R7 percentile interval [")+numeric+esc(", ")+numeric+esc("]."),[parameter("seed","PRNG seed","Configuration identifier"),parameter("replicates","Simulated resample count",unitCount),out("bootstrapStandardError","Bootstrap standard error",unitDifference),interval,out("percentileLower95","R7 percentile interval lower",unitDifference),out("percentileUpper95","R7 percentile interval upper",unitDifference)]);
 }else if(w.algorithmVersion===ANOVA_VERSION||w.algorithmVersion===KRUSKAL_VERSION){
  const isAnova=w.algorithmVersion===ANOVA_VERSION;
  if(!Array.isArray(n.groups)||n.groups.length<3||n.groups.length>100||!n.groups.every(g=>recordObject(g)&&typeof g.label==="string"))return fail("Exact current group mapping missing.");
  const fields:Field[]=[],grammar=n.groups.map((g,i)=>{
   const name="groups."+i+".";
   fields.push(cnt(name+"n","Group "+(i+1)+" observation count"));
   if(isAnova){fields.push(out(name+"mean","Group "+(i+1)+" mean"),out(name+"variance","Group "+(i+1)+" sample variance","Squared input outcome units; physical unit not independently established"));return esc(JSON.stringify(g.label)+" n=")+numeric+esc(", mean=")+numeric+esc(", sample variance=")+numeric;}
   fields.push(dim(name+"meanRank","Group "+(i+1)+" mean rank"));return esc(JSON.stringify(g.label)+" n=")+numeric+esc(", mean rank=")+numeric;
  });
  bind(1,esc(isAnova?"Supplied group descriptives for "+outcome+": ":"Supplied groups: ")+grammar.join(esc("; "))+esc("."),fields);
  const pField=dim("pValue","Upper-tail p-value"),underflow=pField.value===0;
  if(isAnova){
   bind(2,esc("The classical one-way omnibus ANOVA returned F(")+numeric+esc(", ")+numeric+esc(")=")+numeric+esc(", ")+(underflow?esc("upper-tail p-value below numerical representation"):esc("p=")+numeric)+esc(", eta squared=")+numeric+esc(", and unclipped omega squared=")+numeric+esc("."),[dim("dfBetween","Between-group degrees of freedom"),dim("dfWithin","Within-group degrees of freedom"),dim("f","Omnibus F statistic"),...(underflow?[]:[pField]),dim("etaSquared","Eta squared"),dim("omegaSquared","Unclipped omega squared")]);
  }else{
   if(typeof n.pMethod!=="string")return fail("Rank probability method absent.");
   bind(2,esc("The tie-corrected Kruskal–Wallis omnibus statistic H=")+numeric+esc(", df=")+numeric+esc(", ")+(underflow?esc("p below numerical representation"):esc("p=")+numeric)+esc(", unclipped rank-adjusted effect (H-k+1)/(N-k)=")+numeric+esc(". Probability method: "+n.pMethod+"."),[dim("h","Tie-corrected H statistic"),dim("df","Degrees of freedom"),...(underflow?[]:[pField]),dim("rankAdjustedEffect","Unclipped rank-adjusted effect")]);
  }
 }else if(w.algorithmVersion===MANN_WHITNEY_VERSION){
  if(typeof n.pMethod!=="string")return fail("Rank probability method absent.");
  const pField=dim("pValue","Two-sided p-value"),underflow=pField.value===0;
  bind(1,esc("For the Mann–Whitney U comparison, group ")+q+esc(" (n=")+numeric+esc(") relative to ")+q+esc(" (n=")+numeric+esc("), U1=")+numeric+esc(", ")+(underflow?esc("two-sided p below numerical representation"):esc("two-sided p=")+numeric)+esc(", probability of superiority (ties half)=")+numeric+esc(", signed rank-biserial=")+numeric+esc(". Probability method: "+n.pMethod+"."),[cnt("n1","First group count"),cnt("n2","Second group count"),dim("u1","Directional U statistic"),...(underflow?[]:[pField]),dim("probabilityOfSuperiority","Probability of superiority"),dim("rankBiserial","Signed rank-biserial")]);
 }else if(w.algorithmVersion===WILCOXON_VERSION){
  if(typeof n.pMethod!=="string"||!w.secondMeasurementVariable)return fail("Signed-rank probability/matching scope absent.");
  const pField=dim("pValue","Two-sided p-value"),underflow=pField.value===0;
  bind(1,esc("Supplied matched rows=")+numeric+esc("; nonzero first-minus-second differences=")+numeric+esc("; exact zero differences omitted=")+numeric+esc(". First measurement "+JSON.stringify(outcome)+", second "+JSON.stringify(w.secondMeasurementVariable)+". Wilcoxon W (smaller rank sum)=")+numeric+esc(", ")+(underflow?esc("two-sided p below numerical representation"):esc("two-sided p=")+numeric)+esc(", signed matched-pairs rank-biserial=")+numeric+esc(". Probability method: "+n.pMethod+"."),[cnt("nPairs","Matched row count"),cnt("nNonzero","Nonzero difference count"),cnt("zeroDifferences","Omitted zero difference count"),dim("w","Smaller rank sum W"),...(underflow?[]:[pField]),dim("rankBiserial","Signed matched-pairs rank-biserial")]);
 }else if(w.algorithmVersion===REPEATED_VERSION){
  if(!Array.isArray(n.conditions)||!Array.isArray(w.conditionColumns)||n.conditions.length!==w.conditionColumns.length||n.conditions.length<3||n.conditions.length>12||!n.conditions.every((g,i)=>recordObject(g)&&g.label===w.conditionColumns![i]))return fail("Exact repeated condition mapping absent.");
  const fields:Field[]=[cnt("subjects","Matched subject row count"),cnt("conditionCount","Repeated condition count")],grammar=n.conditions.map((g,i)=>{fields.push(out("conditions."+i+".mean","Condition "+(i+1)+" mean",unitOutcome,g.label as string));return esc(JSON.stringify(g.label)+" mean=")+numeric;});
  bind(1,esc("For ")+numeric+esc(" complete supplied matched subject rows and ")+numeric+esc(" repeated conditions, the recorded means were ")+grammar.join(esc("; "))+esc("."),fields);
  const pField=dim("pValue","Greenhouse–Geisser corrected upper-tail p-value"),underflow=pField.value===0;
  bind(2,esc("The one-factor repeated-measures ANOVA used a Greenhouse–Geisser correction, epsilon=")+numeric+esc(". Corrected omnibus F(")+numeric+esc(", ")+numeric+esc(")=")+numeric+esc(", ")+(underflow?esc("p-value below numerical representation"):esc("p=")+numeric)+esc(", partial eta squared=")+numeric+esc("."),[dim("epsilon","Greenhouse–Geisser epsilon"),dim("correctedDfCondition","Corrected condition degrees of freedom"),dim("correctedDfError","Corrected error degrees of freedom"),dim("f","Omnibus F statistic"),...(underflow?[]:[pField]),dim("partialEtaSquared","Partial eta squared")]);
 }else if(w.algorithmVersion===LINEAR_VERSION||w.algorithmVersion===LOGISTIC_VERSION){
  const logistic=w.algorithmVersion===LOGISTIC_VERSION;
  if(!Array.isArray(w.predictorColumns)||w.predictorColumns.length!==1||typeof w.predictorColumns[0]!=="string"||!recordObject(n.coefficients))return fail("Exact regression predictor/coefficients absent.");
  const predictor=w.predictorColumns[0],outcomeLabel=JSON.stringify(outcome),predictorLabel=JSON.stringify(predictor);
  if(logistic){
   // Binary outcome labels are exact model coding, not observed counts.
   if(p.event!=="1"||p.nonEvent!=="0")return fail("Exact binary event coding absent.");
   const event:Field={path:"parameters.event",measure:"Binary event coding (not a count)",unit:"Binary outcome coding",value:1,variableName:outcome},nonEvent:Field={path:"parameters.nonEvent",measure:"Binary non-event coding (not a count)",unit:"Binary outcome coding",value:0,variableName:outcome};
   bind(1,esc("Simple binary logistic regression with intercept used ")+numeric+esc(" complete supplied rows, numeric outcome "+outcomeLabel+" (event ")+numeric+esc(": ")+numeric+esc("; non-event ")+numeric+esc(": ")+numeric+esc("), predictor "+predictorLabel+". Converged unpenalized Bernoulli MLE log likelihood=")+numeric+esc(", McFadden in-sample pseudo R squared=")+numeric+esc(" (not variance explained)."),[cnt("n","Complete supplied row count"),event,cnt("events","Event count"),nonEvent,cnt("nonEvents","Non-event count"),dim("logLikelihood","Bernoulli log likelihood"),dim("mcfaddenPseudoRSquared","McFadden pseudo R squared")]);
  }else{
   bind(1,esc("Simple ordinary least squares regression with intercept used ")+numeric+esc(" complete supplied rows, numeric outcome "+outcomeLabel+", predictor "+predictorLabel+", residual df=")+numeric+esc(", in-sample R squared=")+numeric+esc(", residual SD=")+numeric+esc("."),[cnt("n","Complete supplied row count"),dim("df","Residual degrees of freedom"),dim("rSquared","In-sample R squared"),out("rmse","Residual SD")]);
  }
  for(const [i,term] of ["intercept","slope"].entries()){
   const c=n.coefficients[term];if(!recordObject(c))return fail("Exact regression coefficient absent.");
   const path="coefficients."+term+".",variable=term==="slope"?predictor:outcome,unit=logistic?(term==="slope"?"Log odds per input predictor unit; physical unit not independently established":"Log odds"):(term==="slope"?"Input outcome units per input predictor unit; physical units not independently established":unitOutcome);
   const cf=(name:string,measure:string)=>out(path+name,term+" "+measure,unit,variable),cd=(name:string,measure:string)=>make(path+name,term+" "+measure,unitless,variable);
   const pField=cd("pValue","Two-sided p-value"),underflow=pField.value===0;
   let grammar=esc(term+(logistic?": log-odds coefficient=":": estimate="))+numeric+esc(", SE=")+numeric+esc(logistic?", z=":", t=")+numeric+esc(", ")+(underflow?esc("p below numerical representation"):esc("p=")+numeric)+esc(", ")+pct+esc(logistic?" asymptotic Wald interval [":" Student-t interval [")+numeric+esc(", ")+numeric+esc("].");
   const fields=[cf("estimate","Coefficient estimate"),cf("standardError","Coefficient standard error"),cd(logistic?"z":"t",logistic?"Wald z statistic":"Student t statistic"),...(underflow?[]:[pField]),interval,cf("ciLower","Coefficient interval lower"),cf("ciUpper","Coefficient interval upper")];
   if(logistic){
    if(c.oddsRatio===null)grammar+=esc(" OR and interval not numerically representable.");
    else{grammar+=esc(" Exponentiated coefficient=")+numeric+esc(", ")+pct+esc(" Wald interval [")+numeric+esc(", ")+numeric+esc("].");fields.push(cd("oddsRatio","Exponentiated coefficient (odds ratio)"),interval,cd("oddsRatioCiLower","Odds ratio interval lower"),cd("oddsRatioCiUpper","Odds ratio interval upper"));}
   }
   bind(i+2,grammar,fields);
  }
 }else return fail("Unsupported exact comparison grammar.");
 return spans;
}
export function resultNumericSpans(d:{text:string;links:ResultLink[]},fieldVersion?:2|3|5):Span[]{
 return d.links.flatMap(l=>{
  if(d.text.slice(l.start,l.end)!==l.exactText)return fail("Exact result span mismatch.");
  const base:Basis={sourceType:"ANALYSIS_OUTPUT",sourceId:l.analysisId,analysisRunId:l.analysisId,datasetHash:l.datasetHash,variableName:l.wording.outcomeVariable,unit:UNKNOWN_UNIT,verificationState:fieldVersion!==undefined?"Unverified":"Verified",contextDigest:l.wordingDigest,receiptDigest:l.resultHash,detail:fieldVersion!==undefined?"Exact analysis paragraph retained; unclassified numeric context held unless a named field occurrence matches. "+l.dataKind:"Exact current deterministic reviewed Results wording; numeric configuration, uncertainty and input labels interpreted only in original context. "+l.dataKind};
  const whole=boundedSpan(d.text,l.start,l.end,base);
  const supported=fieldVersion===3||fieldVersion===5?[WELCH_VERSION,PAIRED_VERSION,BOOTSTRAP_VERSION,ANOVA_VERSION,MANN_WHITNEY_VERSION,WILCOXON_VERSION,KRUSKAL_VERSION,REPEATED_VERSION,LINEAR_VERSION,LOGISTIC_VERSION]:[WELCH_VERSION,PAIRED_VERSION,BOOTSTRAP_VERSION];
  return fieldVersion!==undefined&&supported.includes(l.wording.algorithmVersion??"")?[whole,...comparisonFields(d.text,l,base,fieldVersion)]:[whole];
 });
}
export function reportedNumericSpan(text:string,id:string,hash:string):Span[]{
 return text.length?[boundedSpan(text,0,text.length,{sourceType:"RESEARCHER_PROTOCOL",sourceId:id,unit:UNKNOWN_UNIT,verificationState:"Unverified",contextDigest:digest(text),receiptDigest:hash,detail:"Current researcher-reported planned/protocol or descriptive wording; not independently established as performed or measured."})]:[];
}
export function downstreamNumericSpans(d:{text:string;blocks:Array<{exactText:string;draftId:string;draftDigest:string;reviewDigest:string;excerptDigest:string;start:number;end:number;sourceTextDigest:string}>}):Span[]{
 let cursor=0;return d.blocks.map(b=>{const start=d.text.indexOf(b.exactText,cursor);if(start<0)return fail("Exact reviewed excerpt missing.");cursor=start+b.exactText.length;return boundedSpan(d.text,start,cursor,{sourceType:"REVIEWED_DRAFT_EXCERPT",sourceId:b.draftId,unit:UNKNOWN_UNIT,verificationState:"Unverified",contextDigest:b.excerptDigest,receiptDigest:b.reviewDigest,sourceStart:b.start,sourceEnd:b.end,sourceTextDigest:b.sourceTextDigest,detail:"Exact immutable current reviewed upstream excerpt; retain original source-specific provenance and numeric interpretation, no new verification."});});
}
export type ReviewedNumericLedger={draftId:string;sectionId:string;draftDigest:string;reviewDigest:string;text:string;ledger:ReturnType<typeof deriveNumericEvidence>;ledgerDigest:string};
export type NumericExcerptBlock={sectionId:string;title:string;kind:string;exactText:string;draftId:string;draftDigest:string;reviewDigest:string;excerptDigest:string;start:number;end:number;sourceTextDigest:string};
/** Resolve exact numeric occurrence ancestry from server-generated current reviewed ledgers only.
 * The current downstream resolver has already revalidated each immutable dependency; never accept
 * these ledgers or excerpt offsets from a client. No fuzzy text or equal-numeral matching. */
export function transitiveNumericSpans(d:{text:string;origins:string[];blocks:NumericExcerptBlock[]},authorChoice:string,sources:ReadonlyMap<string,ReviewedNumericLedger>):Span[]{
 const prefix=[authorChoice,...d.origins].join("\n\n");if(!d.text.startsWith(prefix))return fail("Exact downstream numeric render prefix differs.");
 let cursor=prefix.length;const spans:Span[]=[];
 for(const b of d.blocks){
  const header="\n\nExact reviewed wording from "+b.title+" (source-section scoped citations/results, not new assertions):\n\n";
  if(d.text.slice(cursor,cursor+header.length)!==header)return fail("Exact downstream numeric render header differs.");
  const start=cursor+header.length,end=start+b.exactText.length;cursor=end;
  if(d.text.slice(start,end)!==b.exactText)return fail("Exact downstream numeric render excerpt differs.");
  const source=sources.get(b.draftId);
  if(!source||source.sectionId!==b.sectionId||source.draftId!==b.draftId||source.draftDigest!==b.draftDigest||source.reviewDigest!==b.reviewDigest||source.ledger.draftId!==source.draftId||source.ledger.draftDigest!==source.draftDigest||source.ledger.textDigest!==digest(source.text)||source.ledgerDigest!==digest(source.ledger)||digest(source.text)!==b.sourceTextDigest)return fail("Current reviewed upstream numerical ledger or text binding differs.");
  if(!Number.isSafeInteger(b.start)||!Number.isSafeInteger(b.end)||b.start<0||b.end<=b.start||b.end>source.text.length||source.text.slice(b.start,b.end)!==b.exactText||digest(b.exactText)!==b.excerptDigest)return fail("Exact reviewed upstream numeric excerpt offsets differ.");
  spans.push(boundedSpan(d.text,start,end,{sourceType:"REVIEWED_DRAFT_EXCERPT",sourceId:b.draftId,unit:UNKNOWN_UNIT,verificationState:"Unverified",contextDigest:b.excerptDigest,receiptDigest:b.reviewDigest,sourceStart:b.start,sourceEnd:b.end,sourceTextDigest:b.sourceTextDigest,detail:"Exact immutable upstream excerpt; unmatched or unresolved numeric wording is not newly verified."}));
  for(const n of source.ledger.records){
   if(n.start<b.start||n.end>b.end||n.sourceType==="ADMINISTRATIVE")continue;
   if(!Number.isSafeInteger(n.start)||!Number.isSafeInteger(n.end)||n.end<=n.start||source.text.slice(n.start,n.end)!==n.rawToken||n.value!==numericValue(n.rawToken)||n.normalizedValue!==n.value||n.id!=="numeric-"+digest({draftId:source.draftId,draftDigest:source.draftDigest,start:n.start,end:n.end,rawToken:n.rawToken,receiptDigest:n.receiptDigest}).slice(0,48))return fail("Exact upstream numeric occurrence corrupted.");
   const destStart=start+n.start-b.start,destEnd=start+n.end-b.start;
   if(d.text.slice(destStart,destEnd)!==n.rawToken)return fail("Transitive numerical occurrence changed context or offset.");
   const origin=n.sourceType==="REVIEWED_DRAFT_EXCERPT"?n.originSourceType:n.sourceType;
   if(!origin||!["VERIFIED_SOURCE","ANALYSIS_OUTPUT","RESEARCHER_PROTOCOL","SYSTEMATIC_FLOW","UNCLASSIFIED"].includes(origin))continue;
   const prior=n.transitiveChain??[];
   if(prior.length>=4||(n.sourceType==="REVIEWED_DRAFT_EXCERPT"&&!prior.length))return fail("Bounded transitive numeric chain missing or too deep.");
   const hop:NumericHop={draftId:source.draftId,draftDigest:source.draftDigest,reviewDigest:source.reviewDigest,sourceTextDigest:b.sourceTextDigest,excerptDigest:b.excerptDigest,excerptStart:b.start,excerptEnd:b.end,recordId:n.id,recordDigest:digest(n),recordStart:n.start,recordEnd:n.end,ledgerDigest:source.ledgerDigest};
   const verificationState=n.verificationState==="Verified"&&["VERIFIED_SOURCE","ANALYSIS_OUTPUT","SYSTEMATIC_FLOW"].includes(origin)&&!(origin==="VERIFIED_SOURCE"&&n.relatedEvidenceIds.length>1)?"Verified":"Unverified";
   spans.push(boundedSpan(d.text,destStart,destEnd,{sourceType:"REVIEWED_DRAFT_EXCERPT",originSourceType:origin,sourceId:n.sourceId,datasetHash:n.datasetHash,analysisRunId:n.analysisRunId,variableName:n.variableName,evidencePassageId:n.evidencePassageId,verificationState,unit:n.unit,contextDigest:digest({hop,sourceContext:n.contextDigest,prior}),receiptDigest:n.receiptDigest,detail:"Literal occurrence from exact current separately reviewed upstream ledger; inherited provenance only, not new scientific validation.",relatedEvidenceIds:n.relatedEvidenceIds,sourceStart:n.start,sourceEnd:n.end,sourceTextDigest:b.sourceTextDigest,fieldPath:n.fieldPath??undefined,measure:n.measure??undefined,algorithmVersion:n.algorithmVersion??undefined,planHash:n.planHash??undefined,unitBasis:n.unitBasis,unitDeclarationDigest:n.unitDeclarationDigest,unitInputs:n.unitInputs,transitiveChain:[hop,...prior]}));
  }
 }
 return spans;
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
