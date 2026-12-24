import {describe,it,expect} from "vitest";
import {proposeAnalysis,approveAnalysis,executeAnalysis,inspectAnalysis,reviewAnalysis,revokeAnalysis} from "../server/governedAnalysisRoutes";
import type {AtomicWorkflowStore,WorkflowTransaction} from "../server/durableWorkflowOrchestrator";
class Store implements AtomicWorkflowStore{
 docs=new Map<string,any>();tail:Promise<unknown>=Promise.resolve();
 transaction<T>(work:(tx:WorkflowTransaction)=>Promise<T>):Promise<T>{const run=this.tail.then(async()=>{const next=structuredClone(this.docs);const result=await work({get:async p=>next.get(p)??null,create:(p,v)=>{if(next.has(p))throw Error("duplicate");next.set(p,structuredClone(v));},set:(p,v)=>next.set(p,structuredClone(v))});this.docs=next;return result;});this.tail=run.catch(()=>undefined);return run;}
}
function fixture(){
 const store=new Store(),project={id:"p1",ownerUid:"owner",members:{owner:"Owner",other:"Co-author"},dataSensitivity:"Private",analysisPlans:[{id:"plan",title:"Synthetic example",statisticalMethod:"independent-t",outcomeVariable:"score",predictorVariables:["group"],significanceThreshold:.05,missingDataStrategy:"Complete cases",status:"Draft"}]};
 store.docs.set("projects/p1",project);
 const ctx={projectId:"p1",actor:{uid:"owner",email:"owner@example.org",role:"Owner" as const},store};
 const body={planId:"plan",filename:"synthetic.csv",csv:"score,group\n1,A\n2,A\n3,A\n4,B\n5,B\n6,B",dataKind:"Synthetic",confirmedDeidentified:true,rationale:"Synthetic observations in arbitrary score units"};
 const propose=()=>proposeAnalysis(ctx,body);
 return {store,project,ctx,body,propose};
}
async function approved(){const f=fixture(),p=await f.propose();const request={id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Checked values and assumptions"};await approveAnalysis(f.ctx,request);return {...f,p,request};}
describe("Bounded governed analysis",()=>{
 it("binds new plans to the exact owner-approved question and holds stale or forged linkage",async()=>{
  const f=fixture(),p=f.store.docs.get("projects/p1"),q={id:"rq-current",question:"What is the group difference?",approvalDate:"2026-01-01T00:00:00Z",approvedByUid:"owner",isApproved:true};
  p.researchQuestions=[q];Object.assign(p.analysisPlans[0],{researchQuestionId:q.id,researchQuestionSnapshot:{question:q.question,approvalDate:q.approvalDate,approvedByUid:q.approvedByUid}});
  const receipt=await f.propose();expect(receipt.plan.researchQuestionId).toBe(q.id);
  f.store.docs.get("projects/p1").researchQuestions[0].question="Changed question";
  await expect(f.propose()).rejects.toThrow(/selected approved research question changed/);
  await expect(executeAnalysis(f.ctx,{id:receipt.id})).rejects.toThrow(/changed/);
  f.store.docs.get("projects/p1").researchQuestions[0].question=q.question;f.store.docs.get("projects/p1").researchQuestions[0].isApproved=false;
  await expect(f.propose()).rejects.toThrow(/not owner-approved/);
 });
 it("executes known Welch result, deterministic replay and review separately, no project mutation",async()=>{
 const f=await approved();const pre=structuredClone(f.store.docs.get("projects/p1"));
 const a=await executeAnalysis(f.ctx,{id:f.p.id});expect(a.status).toBe("completed");const r=a.result as any;
 expect(r.numericResults.mean1).toBe(2);expect(r.numericResults.mean2).toBe(5);expect(r.numericResults.t).toBeCloseTo(-3.67423,4);expect(r.numericResults.df).toBe(4);expect(r.pValues[0].pValue).toBeCloseTo(.02131164,4);expect(r.assumptionChecks[0].met).toBe(false);
 const b=await executeAnalysis(f.ctx,{id:f.p.id});expect(b.replayed).toBe(true);expect(b.resultHash).toBe(a.resultHash);expect(b.result).toEqual(a.result);
 await expect(reviewAnalysis(f.ctx,{id:f.p.id,resultHash:"fake",confirmedReviewed:true,decision:"Reviewed",rationale:"reviewed exact result"})).rejects.toThrow(/exact result/);
 const review=await reviewAnalysis(f.ctx,{id:f.p.id,resultHash:a.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"reviewed exact result"});expect(review.review.manuscriptApproved).toBe(false);
 expect((await inspectAnalysis(f.ctx,{id:f.p.id})).review).toEqual(review.review);expect(f.store.docs.get("projects/p1")).toEqual(pre);
 });
 it("requires owner, store, explicit approval and exact current dataset/plan",async()=>{
 const f=fixture();await expect(proposeAnalysis({...f.ctx,store:undefined},f.body)).rejects.toThrow(/Durable/);
 await expect(proposeAnalysis({...f.ctx,actor:{...f.ctx.actor,uid:"other",role:"Co-author"}},f.body)).rejects.toThrow(/owner/);
 const p=await f.propose();await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
 await expect(executeAnalysis({...f.ctx,projectId:"p2"},{id:p.id})).rejects.toThrow(/owner/);
 await expect(approveAnalysis(f.ctx,{id:p.id,datasetHash:"fake",planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"reviewed exact inputs"})).rejects.toThrow(/hashes/);
 const raw=f.store.docs.get("projects/p1");raw.analysisPlans[0].outcomeVariable="changed";
 await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/changed|supported/);
 });
 it("blocks forged/tampered bytes, revoked approval, and extra client payload",async()=>{
 const f=await approved();await expect(executeAnalysis(f.ctx,{id:f.p.id,plan:{}})).rejects.toThrow(/receipt ID/);
 await revokeAnalysis(f.ctx,{id:f.p.id,rationale:"Withdraw approval"});await expect(approveAnalysis(f.ctx,f.request)).rejects.toThrow(/revoked/);await expect(executeAnalysis(f.ctx,{id:f.p.id})).rejects.toThrow(/approval/);
 const raw=[...f.store.docs.entries()].find(([k])=>k.endsWith(f.p.id))![1];raw.csv+="\n7,B";await expect(inspectAnalysis(f.ctx,{id:f.p.id})).rejects.toThrow(/receipt/);
 });
 it("rejects malformed, missing, nonfinite, incompatible and degenerate input",async()=>{
 const f=fixture();for(const csv of ["score,group\nNaN,A\n2,A\n3,B\n4,B","score,group\n,A\n2,A\n3,B\n4,B","score,group,x\n1,A,1\n2,A,1\n3,B,1\n4,B,1","score,group\n1,A\n2,A\n3,A\n4,A"]){await expect(proposeAnalysis(f.ctx,{...f.body,csv})).rejects.toThrow();}
 const p=await proposeAnalysis(f.ctx,{...f.body,csv:"score,group\n1,A\n1,A\n2,B\n2,B"});
 await approveAnalysis(f.ctx,{id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Reviewed"});
 const failed=await executeAnalysis(f.ctx,{id:p.id});expect(failed.status).toBe("failed");expect((await executeAnalysis(f.ctx,{id:p.id})).status).toBe("failed");
 });
});

import {digestWorkflowPayload as digest} from "../server/durableWorkflowOrchestrator";
import {BOOTSTRAP_METHOD,BOOTSTRAP_VERSION,WELCH_VERSION} from "../lib/governedStatistics";
describe("Governed seeded simulation and versioned historical results",()=>{
 const prepare=async(seed=12345)=>{
  const f=fixture();const project=f.store.docs.get("projects/p1");project.analysisPlans[0].statisticalMethod=BOOTSTRAP_METHOD;project.analysisPlans[0].bootstrapSimulation={seed,replicates:100};
  const propose=async(rationale=f.body.rationale)=>{
   const p=await proposeAnalysis(f.ctx,{...f.body,rationale});
   const approval={id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Reviewed exact seed, groups, and resampling limits."};
   return {p,approval};
  };
  return {...f,propose};
 };
 it("persists exact seed, method version, simulated outputs; repeat separately with same seed and no new observations",async()=>{
 const f=await prepare();const {p,approval}=await f.propose();
 expect(p.version).toBe(BOOTSTRAP_VERSION);
 expect(p.plan.bootstrapSimulation).toEqual({seed:12345,replicates:100});
 await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
 await approveAnalysis(f.ctx,approval);
 const a=await executeAnalysis(f.ctx,{id:p.id}),r=a.result as any;
 expect(a.status).toBe("completed");expect(r.engineVersion).toBe(BOOTSTRAP_VERSION);expect(r.parameters.seed).toBe(12345);expect(r.parameters.replicates).toBe(100);expect(r.rawObservationCount).toBe(6);expect(r.outputKind).toMatch(/not new observations/);expect(r.dataKind).toBe("Synthetic");expect(r.replicateDifferences).toHaveLength(100);expect(r.pValues).toBeUndefined();expect(r.numericResults.percentileLower95).toBeCloseTo(-4.175,12);
 const replay=await executeAnalysis(f.ctx,{id:p.id});expect(replay.replayed).toBe(true);expect(replay.resultHash).toBe(a.resultHash);
 const second=await f.propose("Separate deterministic reproduction, same fixture and exact units.");expect(second.p.id).not.toBe(p.id);await approveAnalysis(f.ctx,second.approval);
 const rerun=await executeAnalysis(f.ctx,{id:second.p.id});expect(rerun.replayed).toBe(false);expect(rerun.result).toEqual(a.result);expect(rerun.resultHash).toEqual(a.resultHash);
 const review=await reviewAnalysis(f.ctx,{id:p.id,resultHash:a.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Reviewed simulation outputs and assumptions"});expect(review.review.manuscriptApproved).toBe(false);
 });
 it("changed seed requires new receipt/approval and previous result stays historical",async()=>{
 const f=await prepare(),first=await f.propose();await approveAnalysis(f.ctx,first.approval);const a=await executeAnalysis(f.ctx,{id:first.p.id});
 f.store.docs.get("projects/p1").analysisPlans[0].bootstrapSimulation.seed=12346;
 await expect(executeAnalysis(f.ctx,{id:first.p.id})).rejects.toThrow(/changed/);
 expect((await inspectAnalysis(f.ctx,{id:first.p.id})).current).toBe(false);
 const second=await f.propose();expect(second.p.id).not.toBe(first.p.id);await approveAnalysis(f.ctx,second.approval);const b=await executeAnalysis(f.ctx,{id:second.p.id});expect((b.result as any).replicateDifferences).not.toEqual((a.result as any).replicateDifferences);
 await revokeAnalysis(f.ctx,{id:second.p.id,rationale:"Withdraw simulation approval"});await expect(executeAnalysis(f.ctx,{id:second.p.id})).rejects.toThrow(/approval/);
 });
 it("rejects malformed seed and changed approval fields, and cross-project simulation access",async()=>{
 const f=await prepare(-1);await expect(f.propose()).rejects.toThrow(/seed/);
 f.store.docs.get("projects/p1").analysisPlans[0].bootstrapSimulation.seed=0;const {p,approval}=await f.propose();
 await expect(approveAnalysis(f.ctx,{...approval,seed:0})).rejects.toThrow(/review required/);
 await approveAnalysis(f.ctx,approval);await expect(executeAnalysis({...f.ctx,projectId:"other"},{id:p.id})).rejects.toThrow(/owner/);
 const a=[...f.store.docs.entries()].find(([k])=>k.endsWith("/decisions/approval"))![1];a.algorithmVersion=WELCH_VERSION;await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
 });
 it("keeps old algorithm receipts, outputs and approval readable without rewriting or reexecution",async()=>{
 const f=fixture(),p=await f.propose(),path=[...f.store.docs.keys()].find(k=>k.endsWith(p.id))!,receipt=f.store.docs.get(path);
 const id="analysis-"+digest({projectId:f.ctx.projectId,actorUid:f.ctx.actor.uid,datasetHash:receipt.datasetHash,planHash:receipt.planHash,dataKind:receipt.dataKind,sensitivity:receipt.sensitivity,filename:receipt.filename,rationale:receipt.rationale}).slice(0,48);
 const oldPath=path.replace(p.id,id);const old={...receipt,id,version:"welch-local-v1/TehqIQ_Comparison_Engine-1.0.0"};f.store.docs.set(oldPath,old);
 f.store.docs.set(oldPath+"/decisions/approval",{id,projectId:f.ctx.projectId,actorUid:f.ctx.actor.uid,actorEmail:f.ctx.actor.email,datasetHash:old.datasetHash,planHash:old.planHash,confirmedExactInputs:true,confirmedAssumptions:true,approvedAt:"2026-12-24T00:00:00Z",rationale:"Legacy explicit approval"});
 const output={status:"Completed",engineVersion:old.version,numericResults:{ciLower:-4.6,ciUpper:-1.4},limitations:["Legacy normal approximation"]};f.store.docs.set(oldPath+"/decisions/result",{result:output,resultHash:digest(output)});
 const before=structuredClone(f.store.docs);const inspected=await inspectAnalysis(f.ctx,{id});
 expect(inspected.current).toBe(false);expect(inspected.approval).toMatchObject({id});expect(inspected.stored).toMatchObject({result:output});expect(f.store.docs).toEqual(before);await expect(executeAnalysis(f.ctx,{id})).rejects.toThrow(/legacy algorithm/);
 });
});

import {proposeResultWording,approveResultWording,inspectResultWordingApproval,createResultDraft,inspectResultDraft,reviewResultDraft,exportResultDraft,critiqueResultDraft} from "../server/governedAnalysisRoutes";
async function resultFixture(bootstrap=false,kind="Synthetic"){
 const f=fixture(),p=f.store.docs.get("projects/p1");p.version=1;p.sections=[{id:"results",title:"Results",version:1,status:"Drafting",state:"Draft",content:"",targetWordLimit:50},{id:"methods",title:"Methods",version:1,status:"Not started",content:""}];
 if(bootstrap){p.analysisPlans[0].statisticalMethod=BOOTSTRAP_METHOD;p.analysisPlans[0].bootstrapSimulation={seed:12345,replicates:100};}
 const proposal=await proposeAnalysis(f.ctx,{...f.body,dataKind:kind});
 await approveAnalysis(f.ctx,{id:proposal.id,datasetHash:proposal.datasetHash,planHash:proposal.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Reviewed input"});
 const result=await executeAnalysis(f.ctx,{id:proposal.id});
 const review=()=>reviewAnalysis(f.ctx,{id:proposal.id,resultHash:result.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Checked exact result and assumptions"});
 const wording=()=>proposeResultWording(f.ctx,{analysisId:proposal.id});
 const approveWording=async()=>{const w=await wording();return approveResultWording(f.ctx,{analysisId:proposal.id,wordingDigest:w.wordingDigest,resultHash:result.resultHash,confirmedExactWording:true,confirmedOriginAndLimits:true,rationale:"Checked exact literal wording and data origin limits"});};
 return {...f,proposal,result,review,wording,approveWording};
}
async function resultDraftFixture(bootstrap=false,kind="Synthetic"){
 const f=await resultFixture(bootstrap,kind);await f.review();const approved=await f.approveWording(),approvalId=String((approved.approval as Record<string,unknown>).approvalId);
 const request={draftKey:"result-draft-fixture",sectionId:"results",approvalIds:[approvalId],parentDraftId:null,confirmedExactAssembly:true,expectedVersion:1,expectedRevision:0};
 return {...f,approved,approvalId,request,create:()=>createResultDraft(f.ctx,request)};
}
function resultDecision(d:{draft:{id:string};draftDigest:string},decision="Reviewed"){return {draftId:d.draft.id,draftDigest:d.draftDigest,confirmedExactDraft:true,decision,rationale:"Independently reviewed exact wording, numerical evidence and limitations.",expectedVersion:1,expectedRevision:0};}
describe("R05b exact Results wording and draft",()=>{
 it("requires independent result review, separate exact wording approval, then literal draft, critique and reviewed export",async()=>{
 const f=await resultFixture();await expect(f.wording()).rejects.toThrow(/Reviewed decision/);await f.review();
 const w=await f.wording();expect(w.wording.text).toContain("Synthetic input fixture only");expect(w.wording.text).toContain("n=3 and mean=2");expect(w.wording.text).toContain("two-sided p=");expect(w.wording.text).toContain("no causal conclusion");
 await expect(approveResultWording(f.ctx,{analysisId:f.proposal.id,wordingDigest:"0".repeat(64),resultHash:f.result.resultHash,confirmedExactWording:true,confirmedOriginAndLimits:true,rationale:"Checking wrong hash"})).rejects.toThrow(/hash mismatch/);
 const a=await f.approveWording(),aid=String((a.approval as any).approvalId);expect(a.approval).toMatchObject({manuscriptApproved:false,wordingDigest:w.wordingDigest});
 expect(await f.approveWording()).toMatchObject({replayed:true});expect(await inspectResultWordingApproval(f.ctx,{approvalId:aid})).toMatchObject({approval:a.approval});
 const before=structuredClone(f.store.docs.get("projects/p1")),request={draftKey:"result-draft-1",sectionId:"results",approvalIds:[aid],parentDraftId:null,confirmedExactAssembly:true,expectedVersion:1,expectedRevision:0};
 const d=await createResultDraft(f.ctx,request);expect(d.draft.text).toBe(w.wording.text+" [A1]");expect(d.draft.links[0]).toMatchObject({resultHash:f.result.resultHash,datasetHash:f.proposal.datasetHash,planHash:f.proposal.planHash,rawReplicateCount:0});
 expect(d.draft.text.slice(d.draft.links[0].start,d.draft.links[0].end)).toBe(w.wording.text);expect(d.draft.links[0].sentenceSpans.length).toBeGreaterThan(1);for(const span of d.draft.links[0].sentenceSpans)expect(d.draft.text.slice(span.start,span.end)).toBe(span.text);expect((await createResultDraft(f.ctx,request)).replayed).toBe(true);
 const critique=await critiqueResultDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest});expect(critique).toMatchObject({critique:{publicationReady:false,method:expect.stringMatching(/not external peer review/),checks:expect.arrayContaining([expect.objectContaining({key:"word-limit"}),expect.objectContaining({key:"manuscript-coverage"}),expect.objectContaining({key:"result-origin"})])}});
 expect((await critiqueResultDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).replayed).toBe(true);
 await expect(exportResultDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).rejects.toThrow(/reviewed/);
 await expect(createResultDraft(f.ctx,{...request,draftKey:"new-revision",parentDraftId:d.draft.id})).rejects.toThrow(/Review/);
 const reviewed=await reviewResultDraft(f.ctx,resultDecision(d));expect(reviewed.review).toMatchObject({decision:"Reviewed",manuscriptApproved:false,publicationReady:false});
 expect(await exportResultDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).toMatchObject({export:{draft:d.draft,format:expect.stringMatching(/not publication ready/)}});
 const revised=await createResultDraft(f.ctx,{...request,draftKey:"new-revision",parentDraftId:d.draft.id});expect(revised.draft.parentDraftId).toBe(d.draft.id);expect(f.store.docs.get("projects/p1")).toEqual(before);
 expect(await inspectResultDraft(f.ctx,{draftId:d.draft.id})).toMatchObject({current:false,draftDigest:d.draftDigest,review:{decision:"Reviewed"}});
 await expect(createResultDraft(f.ctx,{...request,draftKey:"stale-revision",parentDraftId:d.draft.id})).rejects.toThrow(/current Results draft head/);
 await expect(createResultDraft(f.ctx,{...request,draftKey:"null-parent-revision",parentDraftId:null})).rejects.toThrow(/current Results draft head/);
 await expect(exportResultDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest})).rejects.toThrow(/superseded/);

 });
 it("bootstrap reports simulated values and deidentified input without fabricated p-values or measurements",async()=>{
 const f=await resultDraftFixture(true,"Researcher-deidentified"),d=await f.create(),link=d.draft.links[0];
 expect(d.draft.text).toContain("Researcher-deidentified supplied observations");expect(d.draft.text).toContain("seed 12345 and 100 simulated resamples");expect(d.draft.text).toContain("not additional collected observations");expect(d.draft.text).toContain("No p-value");expect(d.draft.text).not.toContain("two-sided p=");
 expect(link.rawReplicateCount).toBe(100);expect(link.rawReplicateDigest).toBe(digest((f.result.result as any).replicateDifferences));expect(link.algorithmVersion).toBe(BOOTSTRAP_VERSION);
 });
 it("rejects tampered recomputed hash, invalid result scope, forged wording and wrong section",async()=>{
 const f=await resultDraftFixture();await expect(createResultDraft(f.ctx,{...f.request,sectionId:"methods"})).rejects.toThrow(/Results section/);
 await expect(createResultDraft(f.ctx,{...f.request,approvalIds:["resultapproval-"+"0".repeat(48)]})).rejects.toThrow(/approval/);
 await expect(createResultDraft({...f.ctx,projectId:"other"},f.request)).rejects.toThrow(/owner/);
 await expect(createResultDraft(f.ctx,{...f.request,text:"Fake p-value"})).rejects.toThrow(/exact Results section/i);
 // Even a correspondingly recomputed stored hash and forged review fails against deterministic computation.
 const base=[...f.store.docs.keys()].find(k=>k.endsWith(f.proposal.id))!,stored=f.store.docs.get(base+"/decisions/result"),review=f.store.docs.get(base+"/decisions/review");
 stored.result.numericResults.pValue=.9;stored.resultHash=digest(stored.result);review.resultHash=stored.resultHash;
 await expect(f.wording()).rejects.toThrow(/deterministic re-execution/);
 });
 it("revocation or changed plan after draft blocks review/export, gives actionable stale critique and no stale content",async()=>{
 const f=await resultDraftFixture(),d=await f.create();await revokeAnalysis(f.ctx,{id:f.proposal.id,rationale:"Withdraw source approval"});
 const inspected=await inspectResultDraft(f.ctx,{draftId:d.draft.id});expect(inspected.current).toBe(false);expect(inspected.draft).not.toHaveProperty("text");
 const critique=await critiqueResultDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest});expect(critique).toMatchObject({critique:{checks:expect.arrayContaining([expect.objectContaining({key:"current-evidence",status:"Blocked"})])}});
 await expect(reviewResultDraft(f.ctx,resultDecision(d))).rejects.toThrow(/nonrevoked/);
 expect(await reviewResultDraft(f.ctx,resultDecision(d,"Hold"))).toMatchObject({review:{decision:"Hold"}});
 const g=await resultDraftFixture(),e=await g.create();await reviewResultDraft(g.ctx,resultDecision(e));g.store.docs.get("projects/p1").analysisPlans[0].outcomeVariable="changed";
 await expect(exportResultDraft(g.ctx,{draftId:e.draft.id,draftDigest:e.draftDigest})).rejects.toThrow(/changed/);
 });
});

import {createPublicationPackage,reviewPublicationPackage,exportPublicationPackage} from "../server/governedPublicationRoutes";
it("R06 permits owner-only local private Results review package without exporting raw dataset or replicate arrays",async()=>{
 const f=await resultDraftFixture(true,"Researcher-deidentified"),d=await f.create();await reviewResultDraft(f.ctx,resultDecision(d));
 const project=f.store.docs.get("projects/p1");project.sections=project.sections.map((s:any,index:number)=>({...s,order:index+1}));
 const p=await createPublicationPackage(f.ctx,{packageKey:"private-fixture-package",selections:[{sectionId:"results",kind:"Results",draftId:d.draft.id,draftDigest:d.draftDigest}],profileId:null,confirmedDraftOnly:true,expectedVersion:1,expectedRevision:0});
 expect(p.package.manifest.publicationReady).toBe(false);expect(p.package.markdown).toContain("Researcher-deidentified supplied observations");expect(p.package.markdown).not.toContain(f.body.csv);expect(JSON.stringify(p.package.manifest)).not.toContain("replicateDifferences");
 await reviewPublicationPackage(f.ctx,{packageId:p.package.id,packageDigest:p.packageDigest,confirmedExactPackage:true,confirmedNotReady:true,decision:"Reviewed",rationale:"Reviewed private fixture package locally",expectedVersion:1,expectedRevision:0});
 const exported=await exportPublicationPackage(f.ctx,{packageId:p.package.id,packageDigest:p.packageDigest});expect(exported.files).toHaveLength(2);expect(JSON.stringify(exported)).not.toContain(f.body.csv);expect(JSON.stringify(exported)).not.toContain("replicateDifferences");
 await expect(exportPublicationPackage({...f.ctx,actor:{...f.ctx.actor,role:"Co-author"}},{packageId:p.package.id,packageDigest:p.packageDigest})).rejects.toThrow(/owner/);
});

import {previewMethods,createMethodsDraft,inspectMethodsDraft,reviewMethodsDraft,resolvePublicationMethodsDraft} from "../server/governedMethodsRoutes";
import {createBlankMethodologyFields} from "../lib/methodologyWorkspace";
describe("exact reviewed Methods drafts",()=>{
 async function ready(){
  const f=fixture(),p=f.store.docs.get("projects/p1");
  p.version=1;p.sections=[{id:"methods",title:"Methods",order:1,version:1,status:"Not started"}];
  p.researchQuestions=[{id:"rq",question:"Compare supplied input groups?",isApproved:true,approvalDate:"2026-01-01",approvedByUid:"owner"}];
  p.methodologyWorkspace={sourceMode:"Researcher Entered",reviewState:"Researcher Approved",researcherApproval:{approvedByUid:"owner",approvedAt:"2026-01-01"},fields:{...createBlankMethodologyFields(),design:"Planned synthetic group comparison",populationOrDataSource:"Supplied synthetic input fixture",analysisPlan:"Planned independent comparison"}};
  p.analysisPlans[0].researchQuestionId="rq";p.analysisPlans[0].assumptions=["Independent groups"];
  const a=await f.propose();await approveAnalysis(f.ctx,{id:a.id,datasetHash:a.datasetHash,planHash:a.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Exact synthetic plan reviewed."});
  const ex=await executeAnalysis(f.ctx,{id:a.id});await reviewAnalysis(f.ctx,{id:a.id,resultHash:ex.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Synthetic fixture computation reviewed."});
  const ids={sectionId:"methods",questionId:"rq",analysisId:a.id},preview=await previewMethods(f.ctx,ids);
  const body={...ids,inputDigest:preview.inputDigest,confirmedExactInputs:true,confirmedReportedNotPerformed:true,rationale:"Exact reported protocol reviewed.",draftKey:"methods-key-1",parentDraftId:null,expectedVersion:1,expectedRevision:0};
  return {...f,a,ids,preview,body};
 }
 it("preserves planned protocol, synthetic local computation, exact links, no raw CSV/results; separate review and package",async()=>{
  const f=await ready();expect(f.preview.assembly.text).toContain("not independently verified as performed");expect(f.preview.assembly.text).toContain("Synthetic input only");expect(f.preview.assembly.text).toContain("Researcher input required");expect(JSON.stringify(f.preview)).not.toContain("score,group");expect(JSON.stringify(f.preview)).not.toContain("numericResults");
  const d=await createMethodsDraft(f.ctx,f.body);
  await expect(f.store.transaction(tx=>resolvePublicationMethodsDraft(f.ctx,tx,d.draft.id,d.draftDigest))).rejects.toThrow(/reviewed/);
  const r={draftId:d.draft.id,draftDigest:d.draftDigest,confirmedExactDraft:true,decision:"Reviewed",rationale:"Separately reviewed exact Methods and limits.",expectedVersion:1,expectedRevision:0};
  expect((await reviewMethodsDraft(f.ctx,r)).review.publicationReady).toBe(false);
  expect((await f.store.transaction(tx=>resolvePublicationMethodsDraft(f.ctx,tx,d.draft.id,d.draftDigest))).draft.id).toBe(d.draft.id);
  expect((await createMethodsDraft(f.ctx,f.body)).replayed).toBe(true);
  const pkg=await createPublicationPackage(f.ctx,{packageKey:"methods-package",selections:[{sectionId:"methods",kind:"Methods",draftId:d.draft.id,draftDigest:d.draftDigest}],profileId:null,confirmedDraftOnly:true,expectedVersion:1,expectedRevision:0});
  expect(pkg.package.manifest.publicationReady).toBe(false);expect(pkg.package.manifest.selectedSections[0].kind).toBe("Methods");expect(pkg.package.markdown).toContain("Researcher-reported protocol");expect(JSON.stringify(pkg.package)).not.toContain("score,group");
 });
 it("denies forged exact digest, extra content, other role, absent question approval and changed methodology",async()=>{
  const f=await ready();await expect(createMethodsDraft(f.ctx,{...f.body,inputDigest:"a".repeat(64)})).rejects.toThrow(/digest/);
  await expect(createMethodsDraft(f.ctx,{...f.body,text:"Invented participants"})).rejects.toThrow(/confirmation/);
  await expect(previewMethods({...f.ctx,actor:{...f.ctx.actor,role:"Viewer"}},f.ids)).rejects.toThrow(/owner/);
  const d=await createMethodsDraft(f.ctx,f.body);
  f.store.docs.get("projects/p1").methodologyWorkspace.fields.design="Changed plan";
  expect((await inspectMethodsDraft(f.ctx,{draftId:d.draft.id})).current).toBe(false);
  f.store.docs.get("projects/p1").researchQuestions[0].isApproved=false;
  await expect(previewMethods(f.ctx,f.ids)).rejects.toThrow(/question/);
 });
 it("requires current analysis before draft/review and new revision points to latest",async()=>{
  const f=await ready(),d=await createMethodsDraft(f.ctx,f.body);
  await reviewMethodsDraft(f.ctx,{draftId:d.draft.id,draftDigest:d.draftDigest,confirmedExactDraft:true,decision:"Hold",rationale:"Prepare separate revised draft.",expectedVersion:1,expectedRevision:0});
  const second=await createMethodsDraft(f.ctx,{...f.body,draftKey:"methods-key-2",parentDraftId:d.draft.id});
  expect((await inspectMethodsDraft(f.ctx,{draftId:d.draft.id})).current).toBe(false);
  expect(second.draft.parentDraftId).toBe(d.draft.id);
  await revokeAnalysis(f.ctx,{id:f.a.id,rationale:"Withdraw prior analysis."});
  expect((await inspectMethodsDraft(f.ctx,{draftId:second.draft.id})).current).toBe(false);
  await expect(reviewMethodsDraft(f.ctx,{draftId:second.draft.id,draftDigest:second.draftDigest,confirmedExactDraft:true,decision:"Reviewed",rationale:"Should not approve revoked input.",expectedVersion:1,expectedRevision:0})).rejects.toThrow(/approval/);
 });
});

import {PAIRED_VERSION,ANOVA_VERSION} from "../lib/governedStatistics";
describe("R13a exact paired and omnibus governed results",()=>{
 const cases=[{method:"paired-t",version:PAIRED_VERSION,csv:"score,group\n8,6\n12,9\n7,8\n15,11\n9,6",numeric:"t",value:2.5574480523640246,p:.06280761100070112,wording:"first minus second measurement",invalid:"score,group\n1,A\n2,B"},{method:"one-way-anova",version:ANOVA_VERSION,csv:"score,group\n2,A\n3,A\n4,A\n6,A\n5,B\n6,B\n7,B\n9,B\n10,B\n8,C\n9,C\n11,C\n14,C",numeric:"f",value:9.729253706889486,p:.004507609728796469,wording:"omnibus",invalid:"score,group\n1,A\n2,A\n3,A\n4,B\n5,B\n6,B"}];
 it.each(cases)("exact $method approval, computation, replay, review, wording and revocation",async c=>{
  const f=fixture();f.store.docs.get("projects/p1").analysisPlans[0].statisticalMethod=c.method;
  await expect(proposeAnalysis(f.ctx,{...f.body,csv:c.invalid})).rejects.toThrow();
  const p=await proposeAnalysis(f.ctx,{...f.body,csv:c.csv});expect(p.version).toBe(c.version);
  await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
  await approveAnalysis(f.ctx,{id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Reviewed synthetic exact input and method assumptions."});
  const result=await executeAnalysis(f.ctx,{id:p.id}),r=result.result as any;
  expect(result.status).toBe("completed");expect(r.numericResults[c.numeric]).toBeCloseTo(c.value,10);expect(r.numericResults.pValue).toBeCloseTo(c.p,10);expect(r.dataKind).toBe("Synthetic");expect(r.assumptionChecks[0].met).toBe(false);expect(r.effectSizes.length).toBeGreaterThan(0);expect((await executeAnalysis(f.ctx,{id:p.id})).resultHash).toBe(result.resultHash);
  await expect(proposeResultWording(f.ctx,{analysisId:p.id})).rejects.toThrow(/Reviewed decision/);
  const review=await reviewAnalysis(f.ctx,{id:p.id,resultHash:result.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Reviewed exact synthetic results independently."});expect(review.review.manuscriptApproved).toBe(false);
  const w=await proposeResultWording(f.ctx,{analysisId:p.id});expect(w.wording.text).toContain(c.wording);expect(w.wording.text).toContain("Synthetic input fixture only");
  await revokeAnalysis(f.ctx,{id:p.id,rationale:"Withdraw synthetic input approval"});await expect(proposeResultWording(f.ctx,{analysisId:p.id})).rejects.toThrow();
 });
 it("blocks unsupported legacy registry methods, malformed matched input, degenerate execution and wrong project",async()=>{
  const f=fixture(),p=f.store.docs.get("projects/p1");for(const method of ["cox-proportional-hazards"]){p.analysisPlans[0].statisticalMethod=method;await expect(f.propose()).rejects.toThrow(/supported/);}
  p.analysisPlans[0].statisticalMethod="paired-t";const proposal=await proposeAnalysis(f.ctx,{...f.body,csv:"score,group\n1,2\n2,3"});
  await approveAnalysis(f.ctx,{id:proposal.id,datasetHash:proposal.datasetHash,planHash:proposal.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Reviewed paired inputs"});expect((await executeAnalysis(f.ctx,{id:proposal.id})).status).toBe("failed");
  await expect(executeAnalysis({...f.ctx,projectId:"wrong"},{id:proposal.id})).rejects.toThrow(/owner/);
 });
});

import {MANN_WHITNEY_VERSION,WILCOXON_VERSION,KRUSKAL_VERSION} from "../lib/governedStatistics";
describe("R13b exact governed rank methods",()=>{
 const cases=[{method:"mann-whitney",version:MANN_WHITNEY_VERSION,csv:"score,group\n1,A\n2,A\n2,A\n4,A\n2,B\n3,B\n3,B\n5,B",stat:"u1",value:4,p:2/7,wording:"Mann",invalid:"score,group\n1,A\n1,A\n1,B\n1,B"},{method:"wilcoxon-signed-rank",version:WILCOXON_VERSION,csv:"score,group\n0,0\n1,0\n0,1\n2,0\n0,2\n3,0",stat:"w",value:5,p:.6875,wording:"Wilcoxon",invalid:"score,group\n2,A\n3,B"},{method:"kruskal-wallis",version:KRUSKAL_VERSION,csv:"score,group\n1,A\n2,A\n3,A\n4,A\n5,A\n4,B\n5,B\n6,B\n7,B\n8,B\n6,C\n7,C\n8,C\n9,C\n10,C",stat:"h",value:9.641081081081081,p:.008062427891900086,wording:"Kruskal",invalid:"score,group\n1,A\n2,A\n3,B\n4,B\n5,C\n6,C"}];
 it.each(cases)("$method exact receipt, independent golden, review, wording and rejection",async c=>{
  const f=fixture();f.store.docs.get("projects/p1").analysisPlans[0].statisticalMethod=c.method;
  await expect(proposeAnalysis(f.ctx,{...f.body,csv:c.invalid})).rejects.toThrow();
  const receipt=await proposeAnalysis(f.ctx,{...f.body,csv:c.csv});expect(receipt.version).toBe(c.version);
  await expect(executeAnalysis(f.ctx,{id:receipt.id})).rejects.toThrow(/approval/);
  await approveAnalysis(f.ctx,{id:receipt.id,datasetHash:receipt.datasetHash,planHash:receipt.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Synthetic exact input and rank assumptions reviewed."});
  const result=await executeAnalysis(f.ctx,{id:receipt.id}),r=result.result as any;expect(result.status).toBe("completed");expect(r.numericResults[c.stat]).toBeCloseTo(c.value,10);expect(r.numericResults.pValue).toBeCloseTo(c.p,10);expect(r.dataKind).toBe("Synthetic");expect(r.numericResults.pMethod).toBeTruthy();expect(r.numericResults.ciLower).toBeUndefined();expect(r.assumptionChecks[0].met).toBe(false);expect((await executeAnalysis(f.ctx,{id:receipt.id})).resultHash).toBe(result.resultHash);
  await reviewAnalysis(f.ctx,{id:receipt.id,resultHash:result.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Synthetic result and method limitations reviewed."});
  const w=await proposeResultWording(f.ctx,{analysisId:receipt.id});expect(w.wording.text).toContain(c.wording);expect(w.wording.text).toContain("Synthetic input fixture only");
  await expect(executeAnalysis({...f.ctx,actor:{...f.ctx.actor,uid:"other",role:"Co-author"}},{id:receipt.id})).rejects.toThrow(/owner/);
  await revokeAnalysis(f.ctx,{id:receipt.id,rationale:"Withdraw synthetic input"});await expect(proposeResultWording(f.ctx,{analysisId:receipt.id})).rejects.toThrow();
 });
 it("zero differences fail durably rather than claim effect or p",async()=>{const f=fixture();f.store.docs.get("projects/p1").analysisPlans[0].statisticalMethod="wilcoxon-signed-rank";const p=await proposeAnalysis(f.ctx,{...f.body,csv:"score,group\n1,1\n2,2\n3,3"});await approveAnalysis(f.ctx,{id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Synthetic input reviewed"});const r=await executeAnalysis(f.ctx,{id:p.id});expect(r.status).toBe("failed");expect((r.result as any).numericResults).toBeUndefined();await expect(reviewAnalysis(f.ctx,{id:p.id,resultHash:r.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Invalid review"})).rejects.toThrow();});
});

import {REPEATED_METHOD,REPEATED_VERSION} from "../lib/governedStatistics";
describe("R13b2 governed repeated-measures ANOVA GG",()=>{
 const csv="c1,c2,c3\n2,4,8\n3,5,9\n4,5,7\n5,9,12\n6,8,10\n5,7,14\n4,8,11";
 function configured(){const f=fixture(),p=f.store.docs.get("projects/p1");Object.assign(p.analysisPlans[0],{statisticalMethod:REPEATED_METHOD,outcomeVariable:"c1",predictorVariables:["c2","c3"],researchQuestionId:"question",assumptions:["Independent matched subjects","Residual normality reviewed; GG always applied"]});return f;}
 it("exact persisted wide mapping, corrected F reference, scope, review and current wording",async()=>{
  const f=configured(),p=await proposeAnalysis(f.ctx,{...f.body,csv});expect(p.version).toBe(REPEATED_VERSION);expect(p.rowCount).toBe(7);expect(p.plan.predictorVariables).toEqual(["c2","c3"]);
  await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
  await approveAnalysis(f.ctx,{id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Synthetic exact matched rows and GG assumptions reviewed"});
  const x=await executeAnalysis(f.ctx,{id:p.id}),r=x.result as any;expect(x.status).toBe("completed");expect(r.conditionColumns).toEqual(["c1","c2","c3"]);expect(r.numericResults.f).toBeCloseTo(46.439306358381494,10);expect(r.numericResults.epsilon).toBeCloseTo(.751135650646254,12);expect(r.numericResults.pValue).toBeCloseTo(.000032222470005770324,12);expect(r.numericResults.measurementCount).toBe(21);expect(r.numericResults.contrastCovariance[0]).toMatchObject({row:0,values:[expect.closeTo(.6428571428571429,10),expect.closeTo(.30242156957551836,10)]});expect(r.assumptionChecks.find((v:any)=>v.assumption==="Sphericity").met).toBe(false);expect(r.pValues).toHaveLength(1);expect(r.numericResults.ciLower).toBeUndefined();
  expect((await executeAnalysis(f.ctx,{id:p.id})).resultHash).toBe(x.resultHash);
  await expect(proposeResultWording(f.ctx,{analysisId:p.id})).rejects.toThrow(/Reviewed decision/);
  const review=await reviewAnalysis(f.ctx,{id:p.id,resultHash:x.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Synthetic GG result independently reviewed"});expect(review.review.manuscriptApproved).toBe(false);
  const w=await proposeResultWording(f.ctx,{analysisId:p.id});expect(w.wording.text).toContain("Greenhouse–Geisser");expect(w.wording.text).toContain("Sphericity was not independently verified");expect(w.wording.text).toContain("Synthetic input fixture only");
  await expect(executeAnalysis({...f.ctx,actor:{...f.ctx.actor,uid:"other",role:"Co-author"}},{id:p.id})).rejects.toThrow(/owner/);
  f.store.docs.get("projects/p1").analysisPlans[0].predictorVariables.reverse();await expect(proposeResultWording(f.ctx,{analysisId:p.id})).rejects.toThrow(/changed/);expect((await inspectAnalysis(f.ctx,{id:p.id})).current).toBe(false);
 });
 it("rejects too few conditions/rows, duplicate/extra/wrong columns, missing and malformed values",async()=>{
  const f=configured();for(const invalid of ["c1,c2,c3\n1,2,3\n2,3,4\n3,4,5","c1,c2,c3,c4\n1,2,3,4\n2,3,4,5\n3,4,5,6\n4,5,6,7","c1,c2,c3\n1,2,3\n2,3,4\n3,,5\n4,5,6","c1,c2,c3\n1,2,3\n2,3,4\n3,NaN,5\n4,5,6"]){await expect(proposeAnalysis(f.ctx,{...f.body,csv:invalid})).rejects.toThrow();}
  f.store.docs.get("projects/p1").analysisPlans[0].predictorVariables=["c2","c2"];await expect(proposeAnalysis(f.ctx,{...f.body,csv})).rejects.toThrow(/supported/);
  f.store.docs.get("projects/p1").analysisPlans[0].predictorVariables=["c2"];await expect(proposeAnalysis(f.ctx,{...f.body,csv})).rejects.toThrow(/supported/);
 });
 it("singular covariance fails durably; no result p/effect or review",async()=>{
  const f=configured(),p=await proposeAnalysis(f.ctx,{...f.body,csv:"c1,c2,c3\n1,3,5\n2,5,8\n3,7,11\n4,9,14"});
  await approveAnalysis(f.ctx,{id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Synthetic design reviewed"});
  const x=await executeAnalysis(f.ctx,{id:p.id});expect(x.status).toBe("failed");expect((x.result as any).reason).toMatch(/Rank-deficient/);expect((x.result as any).numericResults).toBeUndefined();await expect(reviewAnalysis(f.ctx,{id:p.id,resultHash:x.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Invalid review"})).rejects.toThrow();
 });
});

describe("R13c1 bounded exact governed OLS",()=>{
 it("requires exact numeric mapping, approved receipt, separate review and current source",async()=>{
 const f=fixture();f.store.docs.get("projects/p1").analysisPlans[0].statisticalMethod="linear-regression";
 const csv="score,group\n2,1\n5,2\n4,3\n8,4\n9,5\n10,6\n15,7\n14,8";
 await expect(proposeAnalysis(f.ctx,{...f.body,csv:csv.replace("2,1","2,A")})).rejects.toThrow();
 const p=await proposeAnalysis(f.ctx,{...f.body,csv});expect(p.version).toBe("linear-centered-ols-student-t-v1");await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
 await approveAnalysis(f.ctx,{id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Synthetic exact"});
 const r=await executeAnalysis(f.ctx,{id:p.id});expect(r.status).toBe("completed");expect((r.result as any).numericResults.slope).toBeCloseTo(1.8214285714285714,12);expect((r.result as any).predictorColumns).toEqual(["group"]);
 expect((await executeAnalysis(f.ctx,{id:p.id})).replayed).toBe(true);
 const review=await reviewAnalysis(f.ctx,{id:p.id,resultHash:r.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Synthetic only"});expect(review.review.manuscriptApproved).toBe(false);
 await revokeAnalysis(f.ctx,{id:p.id,rationale:"Withdraw"});await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
 });
});

describe("R13c2 governed binary logistic",()=>{
 it("requires numeric binary outcome, exact input approval, current result and separate review",async()=>{
 const f=fixture();f.store.docs.get("projects/p1").analysisPlans[0].statisticalMethod="binary-logistic-regression";
 const csv="score,group\n0,0\n0,1\n1,2\n0,3\n1,4\n1,5\n0,6\n1,7";
 await expect(proposeAnalysis(f.ctx,{...f.body,csv:csv.replace("0,0","2,0")})).rejects.toThrow(/binary/i);
 const p=await proposeAnalysis(f.ctx,{...f.body,csv});expect(p.version).toBe("logistic-centered-mle-wald-v1");await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
 await approveAnalysis(f.ctx,{id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Synthetic exact"});
 const r=await executeAnalysis(f.ctx,{id:p.id});expect(r.status).toBe("completed");expect((r.result as any).numericResults.slope).toBeCloseTo(.4332014766600124,10);
 expect((await executeAnalysis(f.ctx,{id:p.id})).replayed).toBe(true);expect((await reviewAnalysis(f.ctx,{id:p.id,resultHash:r.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Synthetic only"})).review.manuscriptApproved).toBe(false);
 await revokeAnalysis(f.ctx,{id:p.id,rationale:"Withdraw"});await expect(executeAnalysis(f.ctx,{id:p.id})).rejects.toThrow(/approval/);
 });
});


import {deriveNumericEvidence,resultNumericSpans} from "../server/governedNumericEvidence";
describe("R31b named field ledger from all exact governed numerical result wordings",()=>{
 const cases=[
  {method:"one-way-anova",csv:"score,group\n2,4\n3,4\n4,4\n6,4\n5,5\n6,5\n7,5\n9,5\n10,5\n8,6\n9,6\n11,6\n14,6",fields:["groups.0.n","groups.1.mean","groups.2.variance","dfBetween","dfWithin","f","pValue","etaSquared","omegaSquared"]},
  {method:"mann-whitney",csv:"score,group\n1,4\n2,4\n2,4\n4,4\n2,5\n3,5\n3,5\n5,5",fields:["n1","n2","u1","pValue","rankBiserial","probabilityOfSuperiority"]},
  {method:"wilcoxon-signed-rank",csv:"score,group\n0,0\n1,0\n0,1\n2,0\n0,2\n3,0",fields:["nPairs","nNonzero","zeroDifferences","w","pValue","rankBiserial"]},
  {method:"kruskal-wallis",csv:"score,group\n1,A\n2,A\n3,A\n4,A\n5,A\n4,B\n5,B\n6,B\n7,B\n8,B\n6,C\n7,C\n8,C\n9,C\n10,C",fields:["groups.0.n","groups.1.meanRank","groups.2.n","h","df","pValue","rankAdjustedEffect"]},
  {method:REPEATED_METHOD,csv:"score,group,third\n2,4,8\n3,5,9\n4,5,7\n5,9,12\n6,8,10\n5,7,14\n4,8,11",fields:["subjects","conditionCount","conditions.0.mean","conditions.1.mean","conditions.2.mean","epsilon","correctedDfCondition","correctedDfError","f","pValue","partialEtaSquared"]},
  {method:"linear-regression",csv:"score,group\n2,1\n5,2\n4,3\n8,4\n9,5\n10,6\n15,7\n14,8",fields:["n","df","rSquared","rmse","coefficients.intercept.estimate","coefficients.slope.estimate","coefficients.slope.standardError","coefficients.slope.t","coefficients.slope.pValue","coefficients.slope.ciLower","coefficients.slope.ciUpper"]},
  {method:"binary-logistic-regression",csv:"score,group\n0,0\n0,1\n1,2\n0,3\n1,4\n1,5\n0,6\n1,7",fields:["n","events","nonEvents","logLikelihood","mcfaddenPseudoRSquared","coefficients.intercept.estimate","coefficients.slope.estimate","coefficients.slope.standardError","coefficients.slope.z","coefficients.slope.pValue","coefficients.slope.ciLower","coefficients.slope.ciUpper","coefficients.slope.oddsRatio","coefficients.slope.oddsRatioCiLower","coefficients.slope.oddsRatioCiUpper"]}
 ];
 it.each(cases)("$method exact current review, nested fields, labels, result/plan hash and legacy mode",async c=>{
  const f=fixture(),project=f.store.docs.get("projects/p1");Object.assign(project.analysisPlans[0],{statisticalMethod:c.method,...(c.method===REPEATED_METHOD?{predictorVariables:["group","third"]}:{})});
  const p=await proposeAnalysis(f.ctx,{...f.body,csv:c.csv});await approveAnalysis(f.ctx,{id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Exact synthetic inputs reviewed."});const r=await executeAnalysis(f.ctx,{id:p.id});expect(r.status).toBe("completed");
  await reviewAnalysis(f.ctx,{id:p.id,resultHash:r.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Exact synthetic computation reviewed."});
  const w=await proposeResultWording(f.ctx,{analysisId:p.id}),text=w.wording.text+" [A1]";
  const d={text,links:[{start:0,end:w.wording.text.length,exactText:w.wording.text,analysisId:p.id,datasetHash:p.datasetHash,resultHash:r.resultHash,wordingDigest:w.wordingDigest,wording:w.wording,dataKind:"Synthetic"}]};
  const ledger=deriveNumericEvidence({draftId:"fixture",draftDigest:"digest",createdAt:"2026-01-01",text,spans:resultNumericSpans(d,3),fieldVersion:3});
  for(const path of c.fields){const expected=path.split(".").reduce((v:any,k)=>v[k],(r.result as any).numericResults);expect(ledger.records.find(x=>x.fieldPath==="numericResults."+path)).toMatchObject({value:expected,verificationState:"Verified",analysisRunId:p.id,datasetHash:p.datasetHash,receiptDigest:r.resultHash,planHash:p.planHash,algorithmVersion:p.version});}
  const named=ledger.records.filter(x=>x.fieldPath);expect(named.every(x=>x.measure&&x.unit&&text.slice(x.start,x.end)===x.rawToken)).toBe(true);expect(new Set(named.map(x=>x.id)).size).toBe(named.length);
  expect(ledger.records.filter(x=>x.sourceType==="ANALYSIS_OUTPUT"&&!x.fieldPath).every(x=>x.verificationState==="Unverified")).toBe(true);
  if(c.method==="one-way-anova"||c.method==="mann-whitney"){const same=ledger.records.filter(x=>x.value===4);expect(same.some(x=>x.fieldPath===null&&x.verificationState==="Unverified")).toBe(true);expect(same.some(x=>x.fieldPath&&x.verificationState==="Verified")).toBe(true);}
  if(c.method==="binary-logistic-regression"){expect(ledger.records.find(x=>x.fieldPath==="parameters.event")).toMatchObject({value:1,unit:"Binary outcome coding"});expect(ledger.records.filter(x=>x.fieldPath==="parameters.interval")).toHaveLength(4);}
  const old=deriveNumericEvidence({draftId:"fixture",draftDigest:"digest",createdAt:"2026-01-01",text,spans:resultNumericSpans(d,2),fieldVersion:2});expect(old.schemaVersion).toBe(2);expect(old.records.some(x=>x.fieldPath)).toBe(false);
  const tamper=structuredClone(d),first=c.fields[0].split("."),parent=first.slice(0,-1).reduce((v:any,k)=>v[k],tamper.links[0].wording.numericResults);(parent as any)[first.at(-1)!]+=1;expect(()=>resultNumericSpans(tamper,3)).toThrow(/differs/);
 });
});

import {renderComparisonVisuals} from "../server/governedResultVisuals";
describe("R31d researcher-reported measurement units with exact immutable approval",()=>{
 async function measured(f:ReturnType<typeof fixture>,units:{variableName:string;unit:string|null}[]){
  const input={...f.body,measurementUnits:units,confirmedReportedUnits:true};
  const p=await proposeAnalysis(f.ctx,input);
  const approval={id:p.id,datasetHash:p.datasetHash,planHash:p.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Exact synthetic reported unit labels reviewed.",unitDeclarationDigest:p.unitDeclarationDigest,confirmedReportedUnits:true};
  return {input,p,approval};
 }
 function ledger(w:Awaited<ReturnType<typeof proposeResultWording>>){
  const t=w.wording.text+" [A1]",d={text:t,links:[{start:0,end:w.wording.text.length,exactText:w.wording.text,analysisId:w.wording.analysisId,datasetHash:w.wording.datasetHash,resultHash:w.wording.resultHash,wordingDigest:w.wordingDigest,wording:w.wording,dataKind:w.wording.dataKind}]};
  return deriveNumericEvidence({draftId:"fixture",draftDigest:"digest",createdAt:"2026-01-01",text:t,fieldVersion:5,spans:resultNumericSpans(d,5)});
 }
 it("distinct immutable unit input identity, separate exact digest approval, current Result wording and visual field proof; old unknown stays unknown",async()=>{
  const f=fixture(),old=await f.propose(),m=await measured(f,[{variableName:"score",unit:"points"}]);
  expect(m.p.id).not.toBe(old.id);expect(m.p.datasetHash).toBe(old.datasetHash);expect(m.p.planHash).toBe(old.planHash);expect(old.unitDeclaration).toBeUndefined();
  expect(m.p.unitDeclaration).toMatchObject({basis:"Researcher-reported; not independently verified",columns:[{variableName:"score",unit:"points"}]});
  expect(m.p.unitDeclarationDigest).toBe(digest(m.p.unitDeclaration));
  const {unitDeclarationDigest:_,confirmedReportedUnits:__,...without}=m.approval;
  await expect(approveAnalysis(f.ctx,without)).rejects.toThrow(/unit declaration/);await expect(approveAnalysis(f.ctx,{...m.approval,unitDeclarationDigest:"f".repeat(64)})).rejects.toThrow(/unit declaration/);
  await approveAnalysis(f.ctx,m.approval);const r=await executeAnalysis(f.ctx,{id:m.p.id});expect(r.result).toMatchObject({unitDeclarationDigest:m.p.unitDeclarationDigest});
  await reviewAnalysis(f.ctx,{id:m.p.id,resultHash:r.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Exact synthetic result reviewed."});const w=await proposeResultWording(f.ctx,{analysisId:m.p.id});
  expect(w.wording.text).toContain('Researcher-reported original measurement unit labels (not independently verified): "score": "points".');
  expect(w.wording.unitDeclarationDigest).toBe(m.p.unitDeclarationDigest);
  const evidence=ledger(w);expect(evidence.records.find(x=>x.fieldPath==="numericResults.meanDifference")).toMatchObject({unit:"points",unitBasis:"Researcher-reported",unitDeclarationDigest:m.p.unitDeclarationDigest,unitInputs:[{variableName:"score",unit:"points"}]});
  expect(evidence.records.find(x=>x.fieldPath==="numericResults.n1")).toMatchObject({unit:"Count",unitBasis:"Method-defined",unitDeclarationDigest:null});
  const visual=renderComparisonVisuals(w.wording)!;expect(visual.body.units).toBe("points (researcher-reported; not independently verified)");expect(visual.body.numericProvenance[0]).toMatchObject({unit:"points",unitDeclarationDigest:m.p.unitDeclarationDigest});
  const sameLabel=structuredClone(w.wording);sameLabel.unitDeclaration!.columns[0].unit="Count";sameLabel.unitDeclarationDigest=digest(sameLabel.unitDeclaration);
  const sameVisual=renderComparisonVisuals(sameLabel)!;expect(sameVisual.body.numericProvenance[0]).toMatchObject({unit:"Count",unitBasis:"Researcher-reported"});expect(sameVisual.body.numericProvenance.find(x=>x.fieldPath==="numericResults.n1")).toMatchObject({unit:"Count",unitBasis:"Method-defined",unitDeclarationDigest:null});

  await approveAnalysis(f.ctx,{id:old.id,datasetHash:old.datasetHash,planHash:old.planHash,confirmedExactInputs:true,confirmedAssumptions:true,rationale:"Original unknown typed unit."});
  const rr=await executeAnalysis(f.ctx,{id:old.id});await reviewAnalysis(f.ctx,{id:old.id,resultHash:rr.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Original synthetic result."});
  const ow=await proposeResultWording(f.ctx,{analysisId:old.id});expect(ow.wording.unitDeclaration).toBeUndefined();expect(ow.wording.text).not.toContain("original measurement unit labels");
  expect(ledger(ow).records.find(x=>x.fieldPath==="numericResults.mean1")).toMatchObject({unitBasis:"Unknown",unitDeclarationDigest:null});
  const stored=[...f.store.docs.entries()].find(([k])=>k.endsWith(m.p.id))![1];
  stored.unitDeclaration.columns[0].unit="kg";await expect(proposeResultWording(f.ctx,{analysisId:m.p.id})).rejects.toThrow(/unit declaration digest/);
  stored.unitDeclarationDigest=digest(stored.unitDeclaration);await expect(proposeResultWording(f.ctx,{analysisId:m.p.id})).rejects.toThrow(/receipt identity/);
 });
 it("rejects wrong/missing/markup column labels, different matched units, and permits explicit partial unknowns without conversion",async()=>{
  const f=fixture();for(const measurementUnits of [[{variableName:"group",unit:"kg"}],[{variableName:"score",unit:"<script>"}],[{variableName:"score",unit:"unknown"}],[]])await expect(proposeAnalysis(f.ctx,{...f.body,measurementUnits,confirmedReportedUnits:true})).rejects.toThrow(/mapped numeric column/);
  const project=f.store.docs.get("projects/p1");project.analysisPlans[0].statisticalMethod="paired-t";f.body.csv="score,group\n8,6\n12,9\n7,8\n15,11\n9,6";
  await expect(measured(f,[{variableName:"score",unit:"kg"},{variableName:"group",unit:"g"}])).rejects.toThrow(/different reported unit/);
  const m=await measured(f,[{variableName:"score",unit:"kg"},{variableName:"group",unit:null}]);await approveAnalysis(f.ctx,m.approval);const r=await executeAnalysis(f.ctx,{id:m.p.id});await reviewAnalysis(f.ctx,{id:m.p.id,resultHash:r.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Synthetic exact partial reported units."});
  const w=await proposeResultWording(f.ctx,{analysisId:m.p.id}),e=ledger(w);expect(e.records.find(x=>x.fieldPath==="numericResults.mean1")).toMatchObject({unit:"kg",unitBasis:"Researcher-reported"});expect(e.records.find(x=>x.fieldPath==="numericResults.mean2")).toMatchObject({unitBasis:"Unknown"});expect(e.records.find(x=>x.fieldPath==="numericResults.meanDifference")).toMatchObject({unitBasis:"Unknown",unitInputs:[{variableName:"score",unit:"kg"},{variableName:"group",unit:null}]});
 });
 it("derives OLS outcome per predictor only from both explicitly declared labels; logistic binary encoding is not a physical unit",async()=>{
  const f=fixture(),project=f.store.docs.get("projects/p1");project.analysisPlans[0].statisticalMethod="linear-regression";f.body.csv="score,group\n2,1\n5,2\n4,3\n8,4\n9,5\n10,6\n15,7\n14,8";
  const m=await measured(f,[{variableName:"score",unit:"m"},{variableName:"group",unit:"s"}]);await approveAnalysis(f.ctx,m.approval);const r=await executeAnalysis(f.ctx,{id:m.p.id});await reviewAnalysis(f.ctx,{id:m.p.id,resultHash:r.resultHash,confirmedReviewed:true,decision:"Reviewed",rationale:"Synthetic units and regression result."});
  const w=await proposeResultWording(f.ctx,{analysisId:m.p.id}),e=ledger(w);expect(e.records.find(x=>x.fieldPath==="numericResults.coefficients.slope.estimate")).toMatchObject({unit:"(m) per (s)",unitBasis:"Derived from researcher-reported labels"});expect(e.records.find(x=>x.fieldPath==="numericResults.coefficients.intercept.estimate")).toMatchObject({unit:"m",unitBasis:"Researcher-reported"});
  const g=fixture();g.store.docs.get("projects/p1").analysisPlans[0].statisticalMethod="binary-logistic-regression";g.body.csv="score,group\n0,0\n0,1\n1,2\n0,3\n1,4\n1,5\n0,6\n1,7";
  await expect(measured(g,[{variableName:"score",unit:"kg"},{variableName:"group",unit:"m"}])).rejects.toThrow(/mapped numeric column/);
 });
});
