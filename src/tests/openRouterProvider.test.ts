import { describe, expect, it, vi } from 'vitest';
import { AiGateway, OpenRouterAiProvider, type AiGatewayLedgerEvent, type AiProvider } from '../server/aiGateway';
import { createModelRouterFromEnv, readAiModelConfiguration } from '../server/modelRouter';
import { PrivacyAwareTaskRouter, type AiTaskPrivacyDeclaration, type AiPrivacyMode } from '../server/privacyTaskRouter';
import { AiBudgetGuard, InMemoryAiBudgetStore, type AiPricingEntry } from '../server/aiBudgetGuard';
import { DurableOpenRouterSpendGate, type TrustedOpenRouterInput } from '../server/openRouterSpendGate';
import { SpendFixture } from './openRouterSpendFixture';

const model='fixture/model-v1';
const env={TEHQIQ_OPENROUTER_ENABLED:'true',TEHQIQ_OPENROUTER_MODEL_FAST:model,TEHQIQ_OPENROUTER_MODEL_MAIN:'fixture/main-v1'};
const schema={type:'OBJECT',properties:{summary:{type:'STRING'},items:{type:'ARRAY',items:{type:'OBJECT',properties:{name:{type:'STRING'}},required:['name']}}},required:['summary','items']};
const text=JSON.stringify({summary:'Synthetic proposal',items:[{name:'fixture'}]});
const response=({modelId=model,output=text,usage={prompt_tokens:100,completion_tokens:20,total_tokens:120},finish='stop'}={})=>({model:modelId,choices:[{finish_reason:finish,message:{content:output}}],usage});
const json=(raw:unknown)=>new Response(JSON.stringify(raw),{status:200,headers:{'Content-Type':'application/json'}});
const price:AiPricingEntry={provider:'openrouter',model,inputUsdPerMillionTokens:1,outputUsdPerMillionTokens:2};
const request={projectId:'synthetic-p1',actor:{uid:'synthetic-user',email:null,role:'Owner' as const},agentId:'research-intake' as const,promptVersion:'v1',responseSchemaId:'fixture-schema',responseSchema:schema,systemInstruction:'Only supplied synthetic facts.',contents:'Synthetic description.',inputArtifacts:[{id:'fixture1',type:'researchDescription'}],privacy:{sensitivity:'Internal' as const,includesRawUploads:false,permittedProviders:['openrouter','gemini','local-general-llm'],preferredTier:'FAST' as const},budget:{estimatedInputTokens:200,maxOutputTokens:100,loopId:'loop',loopIteration:1,premiumReview:false},validateResponse:(raw:string)=>raw===text?{valid:true as const,value:JSON.parse(raw)}:{valid:false as const,errors:['invalid proposal']}};
function setup(fetchImpl:typeof fetch, opts:{mode?:AiPrivacyMode,pricing?:AiPricingEntry[],hard?:number,available?:boolean,local?:boolean,trust?:boolean,gate?:boolean,invalidTrust?:boolean}={}){
  const events:AiGatewayLedgerEvent[]=[];const provider=new OpenRouterAiProvider('test-fixture-not-a-real-key',fetchImpl);
  const gemini:AiProvider={id:'gemini',generate:vi.fn().mockResolvedValue({text})};
  const local:AiProvider={id:'local-general-llm',generate:vi.fn().mockResolvedValue({text})};
  const store=new InMemoryAiBudgetStore(); const durable=new SpendFixture();
  const pricing={version:'mock-price-v1',effectiveAt:'2026-01-01T00:00:00Z',entries:opts.pricing||[price]};
  const spendGate=new DurableOpenRouterSpendGate(durable,pricing,{projectHardUsd:opts.hard??1,actorHardUsd:opts.hard??1,projectSoftUsd:0,maximumLoopIterations:3,reservationTtlSeconds:60});
  const trust=opts.gate===false?undefined:{spendGate,verifyInput:opts.trust===false?undefined:async (i:{projectId:string;actorUid:string;requestDigest:string;sensitivity:string}):Promise<TrustedOpenRouterInput>=>({operationId:'fixture-operation',projectId:opts.invalidTrust?'wrong-project':i.projectId,actorUid:i.actorUid,requestDigest:i.requestDigest,sensitivity:i.sensitivity as 'Internal',includesRawUploads:false,source:'TrustedServer'})};
  const gateway=new AiGateway(createModelRouterFromEnv(env),new Map<string,AiProvider>([['openrouter',provider],['gemini',gemini],...(opts.local ? [['local-general-llm',local] as [string,AiProvider]]:[])]),
    new PrivacyAwareTaskRouter(opts.mode||'Standard Cloud',[{providerId:'openrouter',location:'Cloud',available:opts.available!==false,models:{FAST:model,MAIN:'fixture/main-v1',REVIEW:''}},{providerId:'gemini',location:'Cloud',available:true,models:{FAST:'gemini',MAIN:'gemini',REVIEW:'gemini'}},{providerId:'local-general-llm',location:'Local',available:!!opts.local,models:{FAST:'local',MAIN:'local',REVIEW:'local'}}]),
    new AiBudgetGuard(pricing, {softLimitUsd:0,hardLimitUsd:opts.hard??1,maxProviderCallsPerRequest:3,maxAgentLoopIterations:3,minimumRemainingUsdByTier:{}},store),async e=>{events.push(e)},undefined,undefined,trust);
  return {gateway,events,store,gemini,local,durable};
}
describe('OpenRouter server-only adapter and routing',()=>{
  it('is off by default, uses only explicitly configured exact model tiers, and rejects aliases',()=>{
    expect(readAiModelConfiguration({OPENROUTER_API_KEY:'fixture',TEHQIQ_OPENROUTER_MODEL_FAST:model})).not.toHaveProperty('openRouter');
    const router=createModelRouterFromEnv(env);
    expect(router.route('research-intake','Structured Output')).toMatchObject({provider:'openrouter',model,tier:'FAST'});
    expect(router.route('methodology-design','Structured Output')).toMatchObject({provider:'openrouter',model:'fixture/main-v1',tier:'MAIN'});
    expect(router.route('peer-review','Structured Output').provider).toBe('gemini');
    for(const slug of ['openrouter/auto','fixture/model:online','fixture/model:floor','fixture model','unqualified']) expect(()=>readAiModelConfiguration({...env,TEHQIQ_OPENROUTER_MODEL_FAST:slug})).toThrow();
    expect(()=>readAiModelConfiguration({TEHQIQ_OPENROUTER_ENABLED:'true'})).toThrow();
  });
  it('sends exactly one strict nonstreaming request, logs measured tokens and exact model estimate, proposes only',async()=>{
    const fetchMock=vi.fn().mockImplementation(async()=>json(response())); const {gateway,events}=setup(fetchMock);
    const result=await gateway.execute(request);
    expect(fetchMock).toHaveBeenCalledOnce();const [url,init]=fetchMock.mock.calls[0];
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions'); expect(init.redirect).toBe('error');
    const body=JSON.parse(init.body); expect(body).toMatchObject({model,max_tokens:100,stream:false,provider:{allow_fallbacks:false,require_parameters:true,data_collection:'deny',zdr:true},response_format:{type:'json_schema',json_schema:{strict:true,schema:{type:'object',additionalProperties:false,properties:{items:{type:'array',items:{type:'object',additionalProperties:false}}}}}}});
    expect(body).not.toHaveProperty('models');expect(body).not.toHaveProperty('tools');
    expect(result.outputArtifact.status).toBe('AI Suggested—Needs Researcher Review');expect(events[0]).toMatchObject({provider:'openrouter',model,status:'Succeeded',disposition:'Proposed',usage:{promptTokens:100,outputTokens:20,totalTokens:120},estimatedCostUsd:0.00014,providerCalls:1,pricingVersion:'mock-price-v1'});
  });
  it.each([{sensitivity:'Confidential'}, {sensitivity:'Restricted'}, {includesRawUploads:true}, {sensitivity:'Public',includesRawUploads:true}])('blocks sensitive/raw broker transmission: %o',async overrides=>{
    const fetchMock=vi.fn();const {gateway,gemini}=setup(fetchMock);
    await expect(gateway.execute({...request,privacy:{...request.privacy,...overrides} as AiTaskPrivacyDeclaration})).rejects.toMatchObject({code:'PRIVACY_MODE_BLOCKED'});
    expect(fetchMock).not.toHaveBeenCalled();expect(gemini.generate).not.toHaveBeenCalled();
  });
  it('does not substitute Gemini for unavailable OpenRouter or route OpenRouter in local-only mode',async()=>{
    for(const opts of [{available:false},{mode:'Local-Only' as const}]){const mock=vi.fn();const {gateway,gemini}=setup(mock,opts);await expect(gateway.execute(request)).rejects.toMatchObject({code:'PRIVACY_MODE_BLOCKED'});expect(mock).not.toHaveBeenCalled();expect(gemini.generate).not.toHaveBeenCalled();}
  });
  it('blocks unknown exact model pricing and hard-budget excess before any provider use',async()=>{
    for(const opts of [{pricing:[{...price,model:'fixture/another'}]},{hard:0.00001}]){const mock=vi.fn();const {gateway}=setup(mock,opts);await expect(gateway.execute(request)).rejects.toMatchObject({code:opts.hard?'HARD_BUDGET_EXCEEDED':'BUDGET_CONFIGURATION_ERROR'});expect(mock).not.toHaveBeenCalled();}
  });
  it.each([{code:'PROVIDER_RATE_LIMITED',result:()=>new Response('sensitive error body',{status:429})},{code:'INVALID_PROVIDER_RESPONSE',result:()=>json(response({modelId:'fixture/other'}))},{code:'INVALID_PROVIDER_RESPONSE',result:()=>json(response({finish:'length'}))},{code:'INVALID_PROVIDER_USAGE',result:()=>json(response({usage:{prompt_tokens:1,completion_tokens:5,total_tokens:1}}))},{code:'INVALID_PROVIDER_RESPONSE',result:()=>new Response('broken json',{status:200})}])('fails safely and conservatively charges unknown usage: $code',async ({code,result})=>{
    const mock=vi.fn().mockImplementation(async()=>result());const {gateway,events,durable}=setup(mock);await expect(gateway.execute(request)).rejects.toMatchObject({code});expect(mock).toHaveBeenCalledOnce();expect(events[0]).toMatchObject({status:'Failed',outputArtifactId:null,usage:{promptTokens:null,outputTokens:null,totalTokens:null},estimatedCostUsd:0.0004,providerCalls:1});expect(durable.project()?.reservedNano).toBe(0);expect(durable.project()?.chargedNano).toBe(400000);
  });
  it('rejects malformed structured output with measured cost and no output artifact',async()=>{
    const mock=vi.fn().mockImplementation(async()=>json(response({output:'{"unknown":true}'})));const {gateway,events}=setup(mock);await expect(gateway.execute(request)).rejects.toMatchObject({code:'SCHEMA_VALIDATION_FAILED'});expect(events[0]).toMatchObject({status:'Failed',outputArtifactId:null,estimatedCostUsd:0.00014});
  });
  it('withholds output when measured tokens exceed budget reservation',async()=>{
    const mock=vi.fn().mockImplementation(async()=>json(response({usage:{prompt_tokens:1000,completion_tokens:100,total_tokens:1100}})));const {gateway,events}=setup(mock);await expect(gateway.execute(request)).rejects.toMatchObject({code:'BUDGET_RESERVATION_OVERRUN'});expect(events[0]).toMatchObject({status:'Failed',estimatedCostUsd:0.0012,outputArtifactId:null});
  });
  it('blocks when durable gate or trusted classifier is missing or classifier mismatches scope',async()=>{
    for(const [opts,code] of [[{gate:false},'DURABLE_BUDGET_NOT_CONFIGURED'],[{trust:false},'TRUSTED_INPUT_REQUIRED'],[{invalidTrust:true},'TRUSTED_INPUT_REQUIRED']] as const){const mock=vi.fn();const {gateway,durable}=setup(mock,opts);await expect(gateway.execute(request)).rejects.toMatchObject({code});expect(mock).not.toHaveBeenCalled();expect(durable.records()).toEqual([]);}
  });
  it('fails closed before provider when durable transaction unavailable',async()=>{
    const mock=vi.fn();const {gateway,durable}=setup(mock);durable.failNext=true;await expect(gateway.execute(request)).rejects.toMatchObject({code:'BUDGET_CONFIGURATION_ERROR'});expect(mock).not.toHaveBeenCalled();expect(durable.records()).toEqual([]);
  });
  it('withholds result after ambiguous settlement; retains reservation and blocks repeat provider',async()=>{
    let fixture:SpendFixture;const mock=vi.fn().mockImplementation(async()=>{fixture.failNext=true;return json(response());});const {gateway,durable,events}=setup(mock);fixture=durable;
    await expect(gateway.execute(request)).rejects.toMatchObject({code:'DURABLE_SETTLEMENT_UNCERTAIN'});expect(events).toEqual([]);expect(durable.project()).toMatchObject({reservedNano:400000,chargedNano:0});await expect(gateway.execute(request)).rejects.toMatchObject({code:'BROKER_OPERATION_REPLAY'});expect(mock).toHaveBeenCalledOnce();
  });
  it('never makes a repeat provider call after a committed operation',async()=>{
    const mock=vi.fn().mockImplementation(async()=>json(response()));const {gateway,durable}=setup(mock);await gateway.execute(request);await expect(gateway.execute(request)).rejects.toMatchObject({code:'BROKER_OPERATION_REPLAY'});expect(mock).toHaveBeenCalledOnce();expect(durable.project()?.providerCalls).toBe(1);
  });
  it('withholds controlled tools before routing any tool call and fails unsupported schema without HTTP',async()=>{
    const mock=vi.fn();const {gateway,events,store,durable}=setup(mock);await expect(gateway.execute({...request,agentId:'section-writer',inputArtifacts:[{id:'fixture',type:'sectionRequest'}],privacy:{...request.privacy,preferredTier:'MAIN'},taskMode:'Controlled Tools',controlledTools:[{registryToolId:'citation-processor',name:'citation_processor',description:'Resolve known source IDs.',parameters:{type:'object'}}]})).rejects.toMatchObject({code:'CONTROLLED_TOOLS_NOT_CONFIGURED'});
    await expect(gateway.execute({...request,responseSchema:{type:'OBJECT'}})).rejects.toMatchObject({code:'INVALID_PROVIDER_SCHEMA'});expect(mock).not.toHaveBeenCalled();expect(events).toEqual([]);expect(store.get(request.projectId,request.actor.uid).requestCount).toBe(0);expect(durable.records()).toEqual([]);
  });
});
