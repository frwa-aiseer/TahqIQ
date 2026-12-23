import {describe,expect,it} from 'vitest';
import {DurableOpenRouterSpendGate,digestOpenRouterRequest,parseOpenRouterSpendPolicy,type BrokerReservationRequest,type OpenRouterSpendPolicy} from '../server/openRouterSpendGate';
import {SpendFixture} from './openRouterSpendFixture';
import {AiBudgetGuard,InMemoryAiBudgetStore} from '../server/aiBudgetGuard';
const pricing={version:'synthetic-price-v1',effectiveAt:'2026-12-24T00:00:00Z',entries:[{provider:'openrouter',model:'fixture/model',inputUsdPerMillionTokens:1,outputUsdPerMillionTokens:2}]};
const policy:OpenRouterSpendPolicy={projectHardUsd:0.001,actorHardUsd:0.0008,projectSoftUsd:0.0004,maximumLoopIterations:2,reservationTtlSeconds:60};
const req=(id:string,actorUid='u1',projectId='p1'):BrokerReservationRequest=>({operationId:id,requestDigest:digestOpenRouterRequest({id,actorUid,projectId}),actorUid,projectId,model:'fixture/model',tier:'FAST',declaration:{estimatedInputTokens:200,maxOutputTokens:100,loopId:'fixture-loop',loopIteration:1,premiumReview:false}});
const usage={inputTokens:100,outputTokens:20};
describe('durable broker spend gate (serializable transaction fixtures only)',()=>{
 it('requires explicit trusted server policy and rejects process-local OpenRouter budget',()=>{
    expect(()=>parseOpenRouterSpendPolicy(undefined)).toThrow(/Not Configured/);expect(()=>parseOpenRouterSpendPolicy(JSON.stringify({...policy,actorHardUsd:2}))).toThrow();expect(()=>parseOpenRouterSpendPolicy(JSON.stringify({...policy,reservationTtlSeconds:1}))).toThrow();expect(parseOpenRouterSpendPolicy(JSON.stringify(policy))).toEqual(policy);
    const memory=new AiBudgetGuard(pricing,{softLimitUsd:0,hardLimitUsd:1,maxProviderCallsPerRequest:2,maxAgentLoopIterations:2,minimumRemainingUsdByTier:{}},new InMemoryAiBudgetStore());expect(()=>memory.authorize({...req('r'),provider:'openrouter'})).toThrow(/durable spend gate/);
 });
 it('enforces project aggregate cap across actors and workers; failed race rolls back',async()=>{
    const db=new SpendFixture(),a=new DurableOpenRouterSpendGate(db,pricing,policy),b=new DurableOpenRouterSpendGate(db,pricing,policy);
    const results=await Promise.allSettled([a.reserve(req('r1','u1')),b.reserve(req('r2','u2')),a.reserve(req('r3','u3'))]);
    expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(2);expect(results.filter(x=>x.status==='rejected')).toHaveLength(1);expect(db.project()).toMatchObject({reservedNano:800000,chargedNano:0,reservations:2});
 });
 it('enforces actor cap independently; other project can still reserve',async()=>{
    const db=new SpendFixture(),gate=new DurableOpenRouterSpendGate(db,pricing,{...policy,actorHardUsd:0.0004});await gate.reserve(req('r1'));await expect(gate.reserve(req('r2'))).rejects.toThrow(/hard budget/);await gate.reserve(req('r3','u1','p2'));expect(db.records().filter(x=>x.path.split('/').length===2)).toHaveLength(2);
 });
 it('rejects duplicate operation concurrent, after restart, and with mutated request digest',async()=>{
    const db=new SpendFixture(),a=new DurableOpenRouterSpendGate(db,pricing,policy),b=new DurableOpenRouterSpendGate(db,pricing,policy);
    const r=req('same');const result=await Promise.allSettled([a.reserve(r),b.reserve(r)]);expect(result.filter(x=>x.status==='fulfilled')).toHaveLength(1);expect(db.project()?.reservations).toBe(1);
    await expect(new DurableOpenRouterSpendGate(db,pricing,policy).reserve(r)).rejects.toThrow(/replay/);await expect(b.reserve({...r,requestDigest:digestOpenRouterRequest('mutated')})).rejects.toThrow(/identity conflict/);
 });
 it('settles exact measured usage once, never double charges or accepts conflicting settlement',async()=>{
    const db=new SpendFixture(),a=new DurableOpenRouterSpendGate(db,pricing,policy),r=await a.reserve(req('r1'));const b=new DurableOpenRouterSpendGate(db,pricing,policy);
    const result=await Promise.all([a.settle(r,usage),b.settle(r,usage)]);expect(result[0]).toEqual(result[1]);expect(result[0].estimatedCostUsd).toBe(0.00014);expect(db.project()).toMatchObject({chargedNano:140000,reservedNano:0,providerCalls:1,inputTokens:100,outputTokens:20});await expect(b.settle(r,{inputTokens:0,outputTokens:0})).rejects.toThrow(/replay conflict/);expect(db.project()?.chargedNano).toBe(140000);
 });
 it('uncertain usage conservatively charges reserved amount, no refund or repeat spend',async()=>{
    const db=new SpendFixture(),g=new DurableOpenRouterSpendGate(db,pricing,policy),r=await g.reserve(req('r1'));const received=await g.settle(r,{inputTokens:null,outputTokens:null});expect(received.estimatedCostUsd).toBe(0.0004);expect(db.project()).toMatchObject({chargedNano:400000,unknownUsage:1,reservedNano:0,providerCalls:1});await expect(g.reserve(req('r1'))).rejects.toThrow(/replay/);await expect(g.settle(r,usage)).rejects.toThrow(/replay conflict/);
 });
 it('crashed reservation persists across restart; expires charged without refund; late higher measured cost recorded once',async()=>{
    let now=1000;const db=new SpendFixture(),a=new DurableOpenRouterSpendGate(db,pricing,policy,()=>now),r=await a.reserve(req('r1'));const b=new DurableOpenRouterSpendGate(db,pricing,policy,()=>now);await expect(b.reconcileExpired('p1','u1','r1')).rejects.toThrow(/not expired/);now+=60000;
    await expect(b.reserve(req('r1'))).rejects.toThrow(/replay/);expect(db.project()).toMatchObject({reservedNano:0,chargedNano:400000,providerCalls:1});const expiry=await b.reconcileExpired('p1','u1','r1');expect(expiry.settlementState).toBe('ExpiredCharged');const late={inputTokens:1000,outputTokens:100};const result=await b.settle(r,late);expect(result.estimatedCostUsd).toBe(0.0012);expect(result.settlementState).toBe('ExpiredCharged');expect(await b.settle(r,late)).toEqual(result);expect(db.project()).toMatchObject({chargedNano:1200000,providerCalls:1,inputTokens:1000,outputTokens:100});await expect(b.settle(r,usage)).rejects.toThrow(/conflict/);await expect(b.reserve(req('new','u2'))).rejects.toThrow(/routing threshold|hard budget/);
 });
 it('never refunds expired late low usage',async()=>{
    let now=1000;const db=new SpendFixture(),g=new DurableOpenRouterSpendGate(db,pricing,policy,()=>now),r=await g.reserve(req('r1'));now+=60001;const result=await g.settle(r,usage);expect(result.estimatedCostUsd).toBe(0.0004);expect(result.settlementState).toBe('ExpiredCharged');expect(db.project()?.chargedNano).toBe(400000);
 });
 it('uses reserved pricing snapshot across restart/config change; no price drift or external invoice claim',async()=>{
    const db=new SpendFixture(),a=new DurableOpenRouterSpendGate(db,pricing,policy),r=await a.reserve(req('r1'));const b=new DurableOpenRouterSpendGate(db,{...pricing,version:'new',entries:[{...pricing.entries[0],inputUsdPerMillionTokens:9}]},policy);const x=await b.settle(r,usage);expect(x.estimatedCostUsd).toBe(0.00014);expect(x.pricingVersion).toBe('synthetic-price-v1');
 });
 it('fails closed on transaction unavailability and limits repeated loops persistently',async()=>{
    const db=new SpendFixture(),a=new DurableOpenRouterSpendGate(db,pricing,policy);db.failNext=true;await expect(a.reserve(req('r1'))).rejects.toThrow(/unavailable/);expect(db.records()).toEqual([]);const p=await a.reserve(req('r1'));await a.settle(p,usage);const q=await new DurableOpenRouterSpendGate(db,pricing,policy).reserve(req('r2'));await a.settle(q,usage);await expect(a.reserve(req('r3'))).rejects.toThrow(/loop limit/);
 });
});
