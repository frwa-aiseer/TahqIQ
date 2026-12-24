import {describe,it,expect,vi} from "vitest";
import {FirestoreAtomicWorkflowStore,digestWorkflowPayload} from "../server/durableWorkflowOrchestrator";
import {governedAuditScope} from "../server/governedOperationAudit";
const project={id:"proj",ownerUid:"owner",members:{owner:"Owner"}};
const scope=governedAuditScope("proj",{uid:"owner",email:"owner@example.invalid",role:"Owner"},"/api/projects/proj/analysis/approve",{})!;
function fakeDb(failAudit=false){
 const docs=new Map<string,any>([["projects/proj",project],["projects/proj/receipts/current",{state:"Proposed",id:"receipt"}]]);
 return {docs,db:{doc:(path:string)=>path,runTransaction:async(fn:any)=>{
  const writes=new Map<string,any>();
  const result=await fn({get:async(path:string)=>({exists:docs.has(path),data:()=>docs.get(path)}),create:(path:string,value:any)=>{if(failAudit&&path.includes("trustedOperationAudits"))throw Error("Audit unavailable");if(docs.has(path))throw Error("Already exists");writes.set(path,value);},set:(path:string,value:any)=>writes.set(path,value)});
  writes.forEach((v,k)=>docs.set(k,v));return result;
 }} as any};
}
describe("atomic trusted-operation audit",()=>{
 it("binds actual before/after digest, evidence and trusted rationale to committed actor",async()=>{
  const {db,docs}=fakeDb();const store=new FirestoreAtomicWorkflowStore(db,scope);
  await store.transaction(async tx=>{await tx.get("projects/proj/receipts/current");tx.set("projects/proj/receipts/current",{id:"receipt",state:"Approved",datasetHash:"hash",rationale:"Reviewed exact finite synthetic dataset."});});
  const audit=[...docs].find(([k])=>k.includes("trustedOperationAudits"))![1];
  expect(audit).toMatchObject({actor:{uid:"owner",role:"Owner"},action:"DATASET_AND_ANALYSIS_PLAN_APPROVED",entityType:"AnalysisInput",projectId:"proj",immutable:true,publicationReady:false,rationale:"Reviewed exact finite synthetic dataset."});
  expect(audit.before[0].state).toMatchObject({state:"Proposed"});
  expect(audit.after[0].state).toMatchObject({state:"Approved"});
  expect(audit.evidenceIds).toContain("hash");
  const {eventDigest,...event}=audit;expect(eventDigest).toBe(digestWorkflowPayload(event));
 });
 it("fails closed on audit append failure and cross-project writes; no original mutation commits",async()=>{
  const {db,docs}=fakeDb(true);const store=new FirestoreAtomicWorkflowStore(db,scope);
  await expect(store.transaction(async tx=>tx.set("projects/proj/receipts/current",{state:"Approved"}))).rejects.toThrow(/Audit unavailable/);
  expect(docs.get("projects/proj/receipts/current").state).toBe("Proposed");
  await expect(store.transaction(async tx=>tx.create("projects/other/receipts/x",{state:"Approved"}))).rejects.toThrow(/Cross-project/);
  expect(docs.has("projects/other/receipts/x")).toBe(false);
 });
 it("does not audit read-only inspection or rejected action; explicit successful export writes a receipt",async()=>{
  const {db,docs}=fakeDb(),store=new FirestoreAtomicWorkflowStore(db,scope);
  await store.transaction(async tx=>tx.get("projects/proj"));expect([...docs.keys()].some(k=>k.includes("trustedOperationAudits"))).toBe(false);
  const exportScope=governedAuditScope("proj",{uid:"owner",email:"owner@example.invalid",role:"Owner"},"/api/projects/proj/publication/export",{packageId:"package-fixture"})!;
  await new FirestoreAtomicWorkflowStore(db,exportScope).transaction(async()=>({status:"review-package-export",publicationReady:false,files:[{filename:"fixture",content:"private synthetic bytes"}]}));
  const audit=[...docs].find(([k])=>k.includes("trustedOperationAudits"))![1];expect(audit).toMatchObject({action:"EXPORT_RECORDED",entityId:"package-fixture",generationOnly:true});expect(JSON.stringify(audit)).not.toContain("private synthetic bytes");
 });
});
