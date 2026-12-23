import type { AtomicSpendStore, SpendTransaction } from '../server/openRouterSpendGate';
/** Deterministic serializable transaction fixture, NOT a Firebase emulator or live backend. */
export class SpendFixture implements AtomicSpendStore {
  private docs=new Map<string,Record<string,unknown>>();
  private tail:Promise<unknown>=Promise.resolve();
  failNext=false;
  transaction<T>(work:(tx:SpendTransaction)=>Promise<T>):Promise<T>{
    const result=this.tail.then(async()=>{
      if(this.failNext){this.failNext=false;throw new Error('synthetic transaction unavailable');}
      const snapshot=structuredClone(this.docs);
      const tx:SpendTransaction={get:async path=>snapshot.has(path)?structuredClone(snapshot.get(path)!):null,create:(path,value)=>{if(snapshot.has(path))throw new Error('document already exists');snapshot.set(path,structuredClone(value));},set:(path,value)=>{snapshot.set(path,structuredClone(value));}};
      const value=await work(tx);this.docs=snapshot;return value;
    });
    this.tail=result.catch(()=>undefined);return result;
  }
  records(){return [...this.docs.entries()].map(([path,data])=>({path,data:structuredClone(data)}));}
  project(){return this.records().find(x=>x.path.split('/').length===2)?.data;}
}
