import {createHash} from "node:crypto";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type WorkflowTransaction,type WorkflowActorContext,type AtomicWorkflowStore} from "./durableWorkflowOrchestrator";
import {resolveCurrentSpecialistPackage} from "./governedPublicationRoutes";
import {resolvePublicationResultDraft} from "./governedAnalysisRoutes";
import {publicationRoot} from "./publicationDraftHeads";
import {WELCH_VERSION,PAIRED_VERSION,BOOTSTRAP_VERSION} from "../lib/governedStatistics";
type Ctx={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Package=Awaited<ReturnType<typeof resolveCurrentSpecialistPackage>>;
const fail=(s:string):never=>{throw new WorkflowOrchestrationError(s,"PREREQUISITES_BLOCKED");};
const sha=(s:Buffer)=>createHash("sha256").update(s).digest("hex");
const xml=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]!));
const num=(v:unknown):number=>typeof v==="number"&&Number.isFinite(v)?v:fail("Nonfinite result summary.");
const label=(v:unknown):string=>typeof v==="string"&&v.length>0&&v.length<=100&&!/[\u0000-\u001f\u007f]/.test(v)?v:fail("Unsupported label.");
export function renderComparisonVisuals(w:any){
 if(![WELCH_VERSION,PAIRED_VERSION,BOOTSTRAP_VERSION].includes(w.algorithmVersion))return null;
 const n=w.numericResults,bootstrap=w.algorithmVersion===BOOTSTRAP_VERSION,estimate=num(bootstrap?n.observedDifference:n.meanDifference),lower=num(bootstrap?n.percentileLower95:n.ciLower),upper=num(bootstrap?n.percentileUpper95:n.ciUpper);
 if((!bootstrap&&(lower>estimate||upper<estimate))||upper<=lower)return fail("Invalid comparison interval.");
 const outcome=label(w.outcomeVariable),method=w.algorithmVersion===WELCH_VERSION?"Welch independent-samples t":bootstrap?"Independent-group bootstrap":"Paired Student-t";
 const interval=bootstrap?"95% R7 percentile interval":"95% Student-t interval";
 const dataKind=w.dataKind==="Synthetic"?"Synthetic fixture, not collected observations":"Researcher-deidentified supplied observations; collection provenance not independently verified";
 const rows=[["Mean difference (first minus second)",estimate],[interval+" lower",lower],[interval+" upper",upper],...(bootstrap?[["Bootstrap standard error",num(n.bootstrapStandardError)],["First-group n",num(n.group1Count)],["Second-group n",num(n.group2Count)],["Simulated resamples",num(w.rawReplicateCount)]]:[["t statistic",num(n.t)],["Degrees of freedom",num(n.df)],["Two-sided p (0 means numerical underflow)",num(n.pValue)],...(w.algorithmVersion===WELCH_VERSION?[["First-group n",num(n.n1)],["Second-group n",num(n.n2)]]:[["Complete matched pairs",num(n.nPairs)]])])];
 // Unit declaration is part of the immutable reviewed wording, never inferred
 // from the filename, arbitrary rationale or numeric values.
 const declaration=w.unitDeclaration,declDigest=w.unitDeclarationDigest;
 if(declaration&&(!declDigest||digest(declaration)!==declDigest))return fail("Exact reported measurement unit receipt mismatch.");
 const first=declaration?.columns.find((c:any)=>c.variableName===w.outcomeVariable),second=declaration?.columns.find((c:any)=>c.variableName===w.secondMeasurementVariable);
 const reportedDifferenceUnit=first?.unit&&(w.algorithmVersion!==PAIRED_VERSION||second?.unit===first.unit)?label(first.unit):null;
 const differenceUnit=reportedDifferenceUnit??"Input outcome units; physical unit not independently established";
 const unitInput=declaration?(w.algorithmVersion===PAIRED_VERSION?[first,second]:[first]).filter(Boolean):[];
 const comparison=w.algorithmVersion!==PAIRED_VERSION?"First minus second group (see reviewed Results text)":"First minus second measurement (see reviewed Results text)";
 const fields=bootstrap?["observedDifference","percentileLower95","percentileUpper95","bootstrapStandardError","group1Count","group2Count","rawReplicateCount"]:w.algorithmVersion===WELCH_VERSION?["meanDifference","ciLower","ciUpper","t","df","pValue","n1","n2"]:["meanDifference","ciLower","ciUpper","t","df","pValue","nPairs"];
 const numericProvenance=fields.map((field,index)=>{
  const measure=String(rows[index][0]),value=num(rows[index][1]);
  const fieldPath=field==="rawReplicateCount"?field:"numericResults."+field;
  if(num(field==="rawReplicateCount"?w.rawReplicateCount:n[field])!==value)return fail("Comparison numeric field mismatch.");
  const measurementField=["meanDifference","ciLower","ciUpper","observedDifference","percentileLower95","percentileUpper95","bootstrapStandardError"].includes(field),unit=measurementField?differenceUnit:["n1","n2","nPairs","group1Count","group2Count","rawReplicateCount"].includes(field)?"Count":"Dimensionless";
  return {fieldPath,measure,value,unit,...(declaration?{unitBasis:measurementField?reportedDifferenceUnit?"Researcher-reported":"Unknown":"Method-defined",unitDeclarationDigest:measurementField?declDigest:null,unitInputs:measurementField?unitInput:[]}:{}),outcomeVariable:outcome,algorithmVersion:w.algorithmVersion,analysisRunId:w.analysisId??null,datasetHash:w.datasetHash??null,planHash:w.planHash??null,resultHash:w.resultHash??null,scope:field==="rawReplicateCount"?"Simulated resamples, not observations":"Exact current reviewed comparison value"};
 });
 const body={comparison,title:"Reviewed numerical summary",method,outcome,numericProvenance,units:reportedDifferenceUnit?reportedDifferenceUnit+" (researcher-reported; not independently verified)":"Input outcome units; no physical unit independently established",...(declaration?{unitDeclarationDigest:declDigest,unitBasis:reportedDifferenceUnit?"Researcher-reported":"Unknown"}:{}),dataKind,rows,limitation:(bootstrap?"Simulated resamples are not additional observations. Percentile interval coverage is not guaranteed. ":"")+"Interval relies on researcher-assessed assumptions. Not causal inference or independent replication.",publicationReady:false};
 const table=Buffer.from(JSON.stringify(body,null,2));
 const min=Math.min(0,lower,estimate),max=Math.max(0,upper,estimate),scale=max-min;if(!Number.isFinite(scale)||scale<=0)return fail("Unsupported figure range.");
 const x=(v:number)=>100+600*(v-min)/scale;
 const fmt=(v:number)=>Number(v.toPrecision(6)).toString();
 const svg=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="330" viewBox="0 0 800 330" role="img" aria-labelledby="title desc"><title id="title">Mean difference with ${interval}</title><desc id="desc">${xml(method)}; first minus second, ${xml(outcome)}, estimate ${estimate}, lower ${lower}, upper ${upper}. ${xml(dataKind)}.</desc><rect width="800" height="330" fill="#fff"/><g font-family="sans-serif" fill="#172b4d"><text x="40" y="32" font-size="21" font-weight="bold">Mean difference with ${interval}</text><text x="40" y="58" font-size="14">${xml(method)} · first minus second</text><text x="40" y="83" font-size="13">${xml(outcome)} · ${xml(reportedDifferenceUnit?reportedDifferenceUnit+" (reported only)":"Input outcome units")}</text><text x="40" y="108" font-size="13">${xml(dataKind)}</text><line x1="100" x2="700" y1="220" y2="220" stroke="#344563"/><line x1="${x(0)}" x2="${x(0)}" y1="130" y2="220" stroke="#667085" stroke-dasharray="5 5"/><line x1="${x(lower)}" x2="${x(upper)}" y1="175" y2="175" stroke="#167d8d" stroke-width="5"/><line x1="${x(lower)}" x2="${x(lower)}" y1="165" y2="185" stroke="#167d8d" stroke-width="3"/><line x1="${x(upper)}" x2="${x(upper)}" y1="165" y2="185" stroke="#167d8d" stroke-width="3"/><circle cx="${x(estimate)}" cy="175" r="8" fill="#174e73"/><text x="40" y="250" font-size="15">Estimate ${fmt(estimate)} · interval [${fmt(lower)}, ${fmt(upper)}]</text><text x="40" y="274" font-size="13">Dashed line: zero. Assumptions require researcher assessment. ${bootstrap?"Resamples are simulated.":""}</text><text x="40" y="301" font-size="15" font-weight="bold">REVIEW ONLY — NOT FOR SUBMISSION</text></g></svg>`);
 return {body,files:[{filename:"table-comparison-REVIEW-ONLY.json",mime:"application/json;charset=utf-8",bytes:table},{filename:"figure-comparison-REVIEW-ONLY.svg",mime:"image/svg+xml",bytes:svg}]};
}
export async function currentComparisonVisuals(c:Ctx,t:WorkflowTransaction,pkg:Package){
 const section=pkg.manifest.selectedSections.find(s=>s.kind==="Results");
 if(!section||!section.evidenceLinks.some((l:any)=>[WELCH_VERSION,PAIRED_VERSION,BOOTSTRAP_VERSION].includes(l.algorithmVersion)))return null;
 const resolved=await resolvePublicationResultDraft(c,t,section.draftId,section.draftDigest);
 if(resolved.draft.links.length!==1)return null;
 const link=resolved.draft.links[0],rendered=renderComparisonVisuals(link.wording);
 if(!rendered)return null;
 if(rendered.body.numericProvenance.some(record=>record.analysisRunId!==link.analysisId||record.datasetHash!==link.datasetHash||record.planHash!==link.planHash||record.resultHash!==link.resultHash))return fail("Visual numeric provenance differs from current reviewed result.");
 const binding={projectId:c.projectId,packageId:pkg.id,packageDigest:pkg.packageDigest,draftId:section.draftId,draftDigest:section.draftDigest,reviewDigest:section.reviewDigest,analysisId:link.analysisId,analysisResultHash:link.resultHash,wordingDigest:link.wordingDigest,rendererVersion:link.wording.unitDeclaration?3:2,files:rendered.files.map(f=>({filename:f.filename,mime:f.mime,size:f.bytes.length,sha256:sha(f.bytes)}))};
 const artifactDigest=digest(binding),id="reviewvisuals-"+artifactDigest.slice(0,48),base=publicationRoot(c.projectId)+"/reviewVisuals/"+id;
 const approval:any=await t.get(base),withdrawal=await t.get(base+"/decisions/withdrawal");
 const reviewed=!!approval&&approval.id===id&&approval.actorUid===c.actor.uid&&approval.artifactDigest===artifactDigest&&approval.decision==="Reviewed"&&approval.receiptDigest===digest({id,actorUid:c.actor.uid,artifactDigest,decision:"Reviewed",rationale:approval.rationale,reviewedAt:approval.reviewedAt})&&!withdrawal;
 return {id,artifactDigest,binding,rendered,reviewed,withdrawn:!!withdrawal,base,approval};
}
export async function reviewComparisonVisuals(c:Ctx,b:any){
 if(!b||Object.keys(b).sort().join("|")!=="artifactDigest|artifactId|confirmedExact|decision|packageDigest|packageId|rationale"||b.confirmedExact!==true||!["Reviewed","Withdraw"].includes(b.decision)||typeof b.rationale!=="string"||b.rationale.trim().length<8||b.rationale.length>1000)return fail("Exact artifact acknowledgement and rationale required.");
 if(!c.store)return fail("Durable artifact store required.");
 return c.store.transaction(async t=>{
  const pkg=await resolveCurrentSpecialistPackage(c,t,b.packageId,b.packageDigest),v=await currentComparisonVisuals(c,t,pkg);
  if(!v||v.id!==b.artifactId||v.artifactDigest!==b.artifactDigest||v.withdrawn)return fail("Current exact review artifact required.");
  if(b.decision==="Reviewed"){if(v.approval)return fail("Artifact review already recorded.");const receipt={id:v.id,actorUid:c.actor.uid,artifactDigest:v.artifactDigest,decision:"Reviewed",rationale:b.rationale.trim(),reviewedAt:new Date().toISOString()};t.create(v.base,{...receipt,receiptDigest:digest(receipt)});}
  else{if(!v.reviewed)return fail("Current reviewed artifact required.");t.create(v.base+"/decisions/withdrawal",{id:v.id,actorUid:c.actor.uid,artifactDigest:v.artifactDigest,rationale:b.rationale.trim(),withdrawnAt:new Date().toISOString()});}
  return {status:"result-visual-review",artifactId:v.id,decision:b.decision,publicationReady:false};
 });
}
