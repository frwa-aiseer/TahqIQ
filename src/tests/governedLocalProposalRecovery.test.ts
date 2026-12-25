import {describe,it,expect} from "vitest";
import {recoverLocalProposal,localProposalIdentity,type LocalProposalDomain} from "../server/governedLocalProposalRecovery";
import {digestWorkflowPayload as digest,type AtomicWorkflowStore,type WorkflowTransaction} from "../server/durableWorkflowOrchestrator";
class Store implements AtomicWorkflowStore{
 docs=new Map<string,Record<string,unknown>>();tail:Promise<unknown>=Promise.resolve();
 transaction<T>(work:(tx:WorkflowTransaction)=>Promise<T>):Promise<T>{const result=this.tail.then(async()=>{const snap=structuredClone(this.docs),tx={get:async(p:string)=>snap.get(p)??null,create:(p:string,v:Record<string,unknown>)=>{if(snap.has(p))throw Error("already claimed");snap.set(p,v);},set:(p:string,v:Record<string,unknown>)=>snap.set(p,v)};const out=await work(tx);this.docs=snap;return out;});this.tail=result.catch(()=>{});return result;}
}
function setup(){const store=new Store(),ctx={projectId:"p",actor:{uid:"owner",email:"owner@example.invalid",role:"Owner" as const},store};store.docs.set("projects/p",{id:"p",ownerUid:"owner",members:{owner:"Owner",outsider:"Reviewer"},dataSensitivity:"Public",isDemoProject:false});return {ctx,store};}
describe("exact local proposal no-call recovery",()=>{
 const key="fixed-request-key-01";
 for(const domain of ["writer","editorial","specialist","intake","methodology"] as LocalProposalDomain[]){
  it(domain+" exact identity, cancel unclaimed excludes delayed generation, no re-dispatch",async()=>{
   const {ctx,store}=setup(),{id,base}=localProposalIdentity(ctx,domain,key),request={domain,requestKey:key,action:"inspect"};
   expect(await recoverLocalProposal(ctx,request)).toMatchObject({id,state:"Not claimed",providerCalls:0});
   const canceled=await recoverLocalProposal(ctx,{...request,action:"abandon-unclaimed"});expect(canceled).toMatchObject({state:"Canceled before dispatch",providerCalls:0});
   await expect(store.transaction(async t=>{if(await t.get(base+"/decisions/claim"))throw Error("already claimed");t.create(base+"/decisions/claim",{id});})).rejects.toThrow("already claimed");
   expect(await recoverLocalProposal(ctx,request)).toMatchObject({id,state:"Canceled before dispatch",claimDigest:canceled.claimDigest});
   await expect(recoverLocalProposal({...ctx,actor:{uid:"outsider",email:"x@example.invalid",role:"Reviewer"}},request)).rejects.toMatchObject({code:"UNAUTHORIZED_SCOPE"});
  });
  it(domain+" claimed/no outcome cannot cancel; exact terminal dependency binding and tamper check",async()=>{
   const {ctx,store}=setup(),{id,base,generic}=localProposalIdentity(ctx,domain,key),request={domain,requestKey:key,action:"inspect"},snapshot={some:"authorized exact binding"};
   store.docs.set(base+"/decisions/claim",{id,projectId:"p",actorUid:"owner",claimedAt:"now",...(generic?{kind:domain,snapshot}:{snapshotDigest:digest(snapshot)})});
   expect(await recoverLocalProposal(ctx,request)).toMatchObject({state:"Claimed — outcome unknown",proposalDigest:null,providerCalls:0});
   await expect(recoverLocalProposal(ctx,{...request,action:"abandon-unclaimed"})).rejects.toMatchObject({code:"OPERATION_IDENTITY_CONFLICT"});
   const record={id,projectId:"p",actorUid:"owner",actorEmail:"owner@example.invalid",state:"Proposed",scientificApproval:false,snapshot,...(generic?{kind:domain}:{}),candidate:{secret:"not returned"}};
   store.docs.set(base,{record,proposalDigest:digest(record),immutable:true});
   const result=await recoverLocalProposal(ctx,request);expect(result).toMatchObject({state:"Proposed",proposalDigest:digest(record),providerCalls:0});expect(JSON.stringify(result)).not.toContain("not returned");
   store.docs.set(base,{record:{...record,snapshot:{changed:true}},proposalDigest:digest({...record,snapshot:{changed:true}}),immutable:true});
   await expect(recoverLocalProposal(ctx,request)).rejects.toThrow(/binding invalid/);
  });
 }
});
