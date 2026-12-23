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
