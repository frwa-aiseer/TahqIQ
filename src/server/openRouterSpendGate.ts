import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { AiBudgetDeclaration, AiBudgetReservation, AiPricingConfiguration } from './aiBudgetGuard';
import type { AiModelTier } from './modelRouter';

/** All documents are server-only; no prompts, API keys, or response content are persisted. */
export interface SpendTransaction {
  get(path: string): Promise<unknown | null>;
  create(path: string, value: Record<string, unknown>): void;
  set(path: string, value: Record<string, unknown>): void;
}
export interface AtomicSpendStore { transaction<T>(work: (tx: SpendTransaction) => Promise<T>): Promise<T> }
export class FirestoreAtomicSpendStore implements AtomicSpendStore {
  constructor(private readonly firestore: Firestore) {}
  transaction<T>(work: (tx: SpendTransaction)=>Promise<T>): Promise<T> {
    return this.firestore.runTransaction(async transaction => work({
      get: async path => { const snapshot=await transaction.get(this.firestore.doc(path));return snapshot.exists ? snapshot.data() : null; },
      create: (path,value)=>{transaction.create(this.firestore.doc(path),value);},
      set: (path,value)=>{transaction.set(this.firestore.doc(path),value);},
    }));
  }
}
export interface OpenRouterSpendPolicy {
  projectHardUsd: number; actorHardUsd: number; projectSoftUsd: number;
  maximumLoopIterations: number; reservationTtlSeconds: number;
  minimumRemainingUsdByTier?: Partial<Record<AiModelTier,number>>;
}
export interface TrustedOpenRouterInput {
  /** Minted by a trusted server classifier (R01c), never by a browser/body field. */
  operationId: string; projectId: string; actorUid: string; requestDigest: string;
  sensitivity: 'Public'|'Internal'; includesRawUploads: false; source: 'TrustedServer';
}
export interface BrokerReservationRequest {
  projectId:string; actorUid:string; model:string; tier:AiModelTier; declaration:AiBudgetDeclaration;
  operationId:string; requestDigest:string;
}
export interface BrokerReceipt { estimatedCostUsd:number; pricingVersion:string; softLimitReached:boolean; providerCalls:number; premiumReview:boolean; settlementState:'Settled'|'ExpiredCharged' }
export interface BrokerUsage { inputTokens:number|null; outputTokens:number|null }
export interface OpenRouterSpendGate {
  reserve(input:BrokerReservationRequest):Promise<AiBudgetReservation>;
  settle(reservation:AiBudgetReservation,usage:BrokerUsage):Promise<BrokerReceipt>;
}
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const digestOpenRouterRequest=(v:unknown)=>hash(v);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const num=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const integer=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
const text=(v:unknown,max=200):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const nano=(usd:number)=>{const n=Math.ceil(usd*1e9);if(!integer(n))throw new Error('Invalid or out-of-range spend estimate.');return n;};
const capNano=(usd:number)=>{const n=Math.floor(usd*1e9);if(!integer(n))throw new Error("Invalid spend cap.");return n;};
const dollars=(n:number)=>n/1e9;
export function parseOpenRouterSpendPolicy(raw:string|undefined):OpenRouterSpendPolicy {
  if(!raw?.trim())throw new Error('OpenRouter durable budget policy is Not Configured.');
  let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error('OpenRouter durable budget policy is invalid.');}
  if(!object(value)||!Object.keys(value).every(k=>['projectHardUsd','actorHardUsd','projectSoftUsd','maximumLoopIterations','reservationTtlSeconds','minimumRemainingUsdByTier'].includes(k))||!num(value.projectHardUsd)||!num(value.actorHardUsd)||!num(value.projectSoftUsd)||value.actorHardUsd>value.projectHardUsd||value.projectSoftUsd>value.projectHardUsd||!integer(value.maximumLoopIterations)||value.maximumLoopIterations<1||value.maximumLoopIterations>20||!integer(value.reservationTtlSeconds)||value.reservationTtlSeconds<60||value.reservationTtlSeconds>3600)throw new Error('OpenRouter durable budget policy is invalid.');
  if(value.minimumRemainingUsdByTier!==undefined&&(!object(value.minimumRemainingUsdByTier)||!Object.entries(value.minimumRemainingUsdByTier).every(([k,v])=>['FAST','MAIN','REVIEW'].includes(k)&&num(v)&&v<=Number(value.projectHardUsd))))throw new Error('OpenRouter tier budget thresholds are invalid.');
  nano(value.projectHardUsd);nano(value.actorHardUsd);nano(value.projectSoftUsd);
  return value as unknown as OpenRouterSpendPolicy;
}
interface Counter { reservedNano:number; chargedNano:number; reservations:number; providerCalls:number; inputTokens:number; outputTokens:number; unknownUsage:number }
function counter(raw:unknown|null):Counter {
  if(raw===null)return {reservedNano:0,chargedNano:0,reservations:0,providerCalls:0,inputTokens:0,outputTokens:0,unknownUsage:0};
  if(!object(raw)||!['reservedNano','chargedNano','reservations','providerCalls','inputTokens','outputTokens','unknownUsage'].every(k=>integer(raw[k])))throw new Error('Durable budget counters are invalid; no provider call allowed.');
  return raw as unknown as Counter;
}
function counterValue(c:Counter){if(!Object.values(c).every(integer))throw new Error('Durable budget counter overflow.');return {...c};}
function paths(projectId:string,actorUid:string,operationId?:string,loopId?:string){
  const project=`aiOpenRouterSpendProjects/${hash(projectId)}`;
  const actor=`${project}/actors/${hash(actorUid)}`;
  return {project,actor,operation:operationId?`${actor}/operations/${hash(operationId)}`:'',loop:loopId?`${actor}/loops/${hash(loopId)}`:''};
}
interface Operation {
  state:'InFlight'|'Settled'|'ExpiredCharged'; id:string; projectId:string; actorUid:string; operationId:string; requestDigest:string;
  model:string; pricingVersion:string; inputUsdPerMillionTokens:number; outputUsdPerMillionTokens:number; reservedNano:number;
  createdAt:number; expiresAt:number; premiumReview:boolean; softLimitReached:boolean; chargedNano?:number; usage?:BrokerUsage; settledAt?:number; settlementKey?:string;
}
function operation(raw:unknown):Operation {
  if(!object(raw)||!['InFlight','Settled','ExpiredCharged'].includes(raw.state as string)||!text(raw.id)||!text(raw.projectId)||!text(raw.actorUid)||!text(raw.operationId)||!text(raw.model)||!text(raw.pricingVersion)||!text(raw.requestDigest)||!num(raw.inputUsdPerMillionTokens)||!num(raw.outputUsdPerMillionTokens)||!integer(raw.reservedNano)||!integer(raw.createdAt)||!integer(raw.expiresAt)||typeof raw.premiumReview!=='boolean'||typeof raw.softLimitReached!=='boolean')throw new Error('Durable operation record is invalid.');
  if(raw.state!=="InFlight"&&(!integer(raw.chargedNano)||!integer(raw.settledAt)))throw new Error("Durable terminal operation record is invalid.");
  return raw as unknown as Operation;
}
const costNano=(input:number,output:number,inputPrice:number,outputPrice:number)=>nano((input*inputPrice+output*outputPrice)/1e6);
const receipt=(op:Operation):BrokerReceipt=>({estimatedCostUsd:dollars(op.chargedNano!),pricingVersion:op.pricingVersion,softLimitReached:op.softLimitReached,providerCalls:1,premiumReview:op.premiumReview,settlementState:op.state as BrokerReceipt['settlementState']});
function settleCounter(c:Counter,op:Operation,amount:number,usage:BrokerUsage):Counter {
  if(c.reservedNano<op.reservedNano)throw new Error('Durable reservation counter inconsistent.');
  return {...c,reservedNano:c.reservedNano-op.reservedNano,chargedNano:c.chargedNano+amount,providerCalls:c.providerCalls+1,inputTokens:c.inputTokens+(usage.inputTokens??0),outputTokens:c.outputTokens+(usage.outputTokens??0),unknownUsage:c.unknownUsage+(usage.inputTokens===null||usage.outputTokens===null?1:0)};
}
/** Each operation is admitted once, becoming in-flight at commit. A crash never frees the reserved spend. */
export class DurableOpenRouterSpendGate implements OpenRouterSpendGate {
  constructor(private readonly store:AtomicSpendStore,private readonly pricing:AiPricingConfiguration,private readonly policy:OpenRouterSpendPolicy,private readonly now=()=>Date.now()){}
  async reserve(input:BrokerReservationRequest):Promise<AiBudgetReservation>{
    const d=input.declaration;
    if(!text(input.projectId)||!text(input.actorUid)||!text(input.operationId)||!/^([a-f0-9]{64})$/.test(input.requestDigest)||!text(input.model)||!['FAST','MAIN','REVIEW'].includes(input.tier)||!integer(d.estimatedInputTokens)||d.estimatedInputTokens<1||!integer(d.maxOutputTokens)||d.maxOutputTokens<1||!text(d.loopId,300)||!integer(d.loopIteration)||d.loopIteration<1||typeof d.premiumReview!=='boolean')throw new Error('Durable budget request is invalid.');
    const price=this.pricing.entries.find(p=>p.provider==='openrouter'&&p.model===input.model);
    if(!price)throw new Error('Exact OpenRouter model pricing is Not Configured.');
    const maximum=costNano(d.estimatedInputTokens,d.maxOutputTokens,price.inputUsdPerMillionTokens,price.outputUsdPerMillionTokens);
    const p=paths(input.projectId,input.actorUid,input.operationId,d.loopId),now=this.now();
    if(!integer(now))throw new Error('Durable clock invalid.');
    const admitted=await this.store.transaction(async tx=>{
      const [pRaw,aRaw,oRaw,lRaw]=await Promise.all([tx.get(p.project),tx.get(p.actor),tx.get(p.operation),tx.get(p.loop)]);
      const project=counter(pRaw),actor=counter(aRaw);
      if(oRaw!==null){
        const op=operation(oRaw);
        if(op.projectId!==input.projectId||op.actorUid!==input.actorUid||op.operationId!==input.operationId||op.requestDigest!==input.requestDigest)throw new Error('Durable operation identity conflict.');
        if(op.state==='InFlight'&&now>=op.expiresAt) this.expireInTransaction(tx,p,op,project,actor,now);
        return null; // replay never gets a reservation even after expiry or settlement
      }
      const count=lRaw===null?0:object(lRaw)&&integer(lRaw.count)?lRaw.count:NaN;
      if(!Number.isSafeInteger(count)||count>=this.policy.maximumLoopIterations||d.loopIteration>this.policy.maximumLoopIterations)throw new Error('Repeated agent loop limit reached.');
      // Store committed totals, not a stale process-local allowance. Both caps are enforced across actors/workers.
      const projectRemaining=capNano(this.policy.projectHardUsd)-project.chargedNano-project.reservedNano;
      const actorRemaining=capNano(this.policy.actorHardUsd)-actor.chargedNano-actor.reservedNano;
      if(Math.min(projectRemaining,actorRemaining)<nano(this.policy.minimumRemainingUsdByTier?.[input.tier]||0))throw new Error('OpenRouter tier routing threshold reached.');
      if(maximum>Math.min(projectRemaining,actorRemaining))throw new Error('OpenRouter hard budget exceeded.');
      const op:Operation={state:'InFlight',id:input.operationId,projectId:input.projectId,actorUid:input.actorUid,operationId:input.operationId,requestDigest:input.requestDigest,model:input.model,pricingVersion:this.pricing.version,inputUsdPerMillionTokens:price.inputUsdPerMillionTokens,outputUsdPerMillionTokens:price.outputUsdPerMillionTokens,reservedNano:maximum,createdAt:now,expiresAt:now+this.policy.reservationTtlSeconds*1000,premiumReview:d.premiumReview,softLimitReached:project.chargedNano+project.reservedNano+maximum>nano(this.policy.projectSoftUsd)};
      tx.set(p.project,counterValue({...project,reservedNano:project.reservedNano+maximum,reservations:project.reservations+1}));
      tx.set(p.actor,counterValue({...actor,reservedNano:actor.reservedNano+maximum,reservations:actor.reservations+1}));
      tx.set(p.loop,{count:count+1});tx.create(p.operation,{...op});
      return {id:op.id,projectId:op.projectId,actorUid:op.actorUid,provider:'openrouter',model:op.model,pricingVersion:op.pricingVersion,estimatedMaximumCostUsd:dollars(op.reservedNano),maxProviderCalls:1,premiumReview:op.premiumReview,softLimitReached:op.softLimitReached,expiresAt:op.expiresAt};
    });
    if(!admitted)throw new Error('OpenRouter operation replay blocked; no repeat provider call.');
    return admitted;
  }
  async settle(reservation:AiBudgetReservation,usage:BrokerUsage):Promise<BrokerReceipt>{
    if(reservation.provider!=='openrouter'||(!integer(usage.inputTokens)&&usage.inputTokens!==null)||(!integer(usage.outputTokens)&&usage.outputTokens!==null))throw new Error('Durable settlement input is invalid.');
    const p=paths(reservation.projectId,reservation.actorUid,reservation.id),now=this.now(),key=hash(usage);
    return this.store.transaction(async tx=>{
      const [pRaw,aRaw,oRaw]=await Promise.all([tx.get(p.project),tx.get(p.actor),tx.get(p.operation)]);
      const op=operation(oRaw);const project=counter(pRaw),actor=counter(aRaw);
      if(op.id!==reservation.id||op.projectId!==reservation.projectId||op.actorUid!==reservation.actorUid||op.model!==reservation.model||op.pricingVersion!==reservation.pricingVersion||dollars(op.reservedNano)!==reservation.estimatedMaximumCostUsd)throw new Error('Durable settlement identity conflict.');
      if(op.state==='Settled'){if(op.settlementKey!==key)throw new Error('Durable settlement replay conflict.');return receipt(op);}
      // An expired charged operation never refunds. A late measured higher amount must also be accounted for, once.
      if(op.state==='ExpiredCharged'){
        if(op.settlementKey===key)return receipt(op);
        if(op.settlementKey!==undefined)throw new Error('Durable late settlement replay conflict.');
        const measured=usage.inputTokens!==null&&usage.outputTokens!==null?costNano(usage.inputTokens,usage.outputTokens,op.inputUsdPerMillionTokens,op.outputUsdPerMillionTokens):op.reservedNano;
        const next=Math.max(op.chargedNano!,measured),delta=next-op.chargedNano!;
        tx.set(p.project,counterValue({...project,chargedNano:project.chargedNano+delta,inputTokens:project.inputTokens+(usage.inputTokens??0),outputTokens:project.outputTokens+(usage.outputTokens??0)}));
        tx.set(p.actor,counterValue({...actor,chargedNano:actor.chargedNano+delta,inputTokens:actor.inputTokens+(usage.inputTokens??0),outputTokens:actor.outputTokens+(usage.outputTokens??0)}));
        const late={...op,chargedNano:next,usage,settlementKey:key};tx.set(p.operation,late);return receipt(late);
      }
      const measured=usage.inputTokens!==null&&usage.outputTokens!==null?costNano(usage.inputTokens,usage.outputTokens,op.inputUsdPerMillionTokens,op.outputUsdPerMillionTokens):op.reservedNano;
      const expired=now>=op.expiresAt;
      const amount=expired?Math.max(measured,op.reservedNano):measured;
      const settled:Operation={...op,state:expired?'ExpiredCharged':'Settled',chargedNano:amount,usage,settledAt:now,settlementKey:key};
      tx.set(p.project,counterValue(settleCounter(project,op,amount,usage)));tx.set(p.actor,counterValue(settleCounter(actor,op,amount,usage)));tx.set(p.operation,{...settled});return receipt(settled);
    });
  }
  /** Admin-only explicit reconciliation of a known operation; no refund and no provider call. */
  async reconcileExpired(projectId:string,actorUid:string,operationId:string):Promise<BrokerReceipt>{
    const p=paths(projectId,actorUid,operationId),now=this.now();
    return this.store.transaction(async tx=>{
      const [pRaw,aRaw,oRaw]=await Promise.all([tx.get(p.project),tx.get(p.actor),tx.get(p.operation)]);const op=operation(oRaw);
      if(op.projectId!==projectId||op.actorUid!==actorUid||op.operationId!==operationId)throw new Error('Durable reconciliation identity mismatch.');
      if(op.state!=='InFlight')return receipt(op);
      if(now<op.expiresAt)throw new Error('Reservation is not expired.');
      return this.expireInTransaction(tx,p,op,counter(pRaw),counter(aRaw),now);
    });
  }
  private expireInTransaction(tx:SpendTransaction,p:ReturnType<typeof paths>,op:Operation,project:Counter,actor:Counter,now:number):BrokerReceipt{
    const usage={inputTokens:null,outputTokens:null};const expired:Operation={...op,state:'ExpiredCharged',chargedNano:op.reservedNano,usage,settledAt:now};
    tx.set(p.project,counterValue(settleCounter(project,op,op.reservedNano,usage)));tx.set(p.actor,counterValue(settleCounter(actor,op,op.reservedNano,usage)));tx.set(p.operation,{...expired});return receipt(expired);
  }
}
