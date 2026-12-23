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
