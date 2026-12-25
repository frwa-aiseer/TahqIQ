import { request } from "node:http";
import { digestWorkflowPayload as digest } from "./durableWorkflowOrchestrator";

export type SemanticModel = Readonly<{providerId:string;modelId:string;modelVersion:string;dimension:number;kind:"Scientific"|"Multilingual"|"General";config:Readonly<{transport:"loopback-v1";inputMode:"query-document";metric:"cosine"}>}>;
export type SemanticAdapter = {model:SemanticModel;embed:(texts:readonly string[],mode:"query"|"document")=>Promise<number[][]>};
export const semanticModelIdentity=(model:SemanticModel)=>digest(model);
export function normalizeVector(raw:unknown, dimension:number):number[]{
 if(!Array.isArray(raw)||raw.length!==dimension||raw.some(v=>typeof v!=="number"||!Number.isFinite(v)))throw Error("Embedding dimension or values invalid.");
 const norm=Math.hypot(...raw);if(!Number.isFinite(norm)||norm<1e-12)throw Error("Embedding vector has invalid norm.");
 return raw.map(v=>v/norm);
}
/** Persisted vectors were normalized once on index creation. Re-normalization can
 * alter exact IEEE-754 values and ranking ties on readback. Validate, do not mutate. */
export function validateStoredUnitVector(raw:unknown,dimension:number):number[]{
 if(!Array.isArray(raw)||raw.length!==dimension||raw.some(v=>typeof v!=="number"||!Number.isFinite(v))||Math.abs(Math.hypot(...raw)-1)>1e-10)throw Error("Stored embedding vector is not normalized.");
 return raw.slice();
}
export function cosineScore(a:readonly number[],b:readonly number[]):number{
 if(a.length!==b.length||!a.length)throw Error("Embedding dimensions differ.");
 return Math.max(-1,Math.min(1,a.reduce((sum,v,i)=>sum+v*b[i],0)));
}
export function createLocalSemanticAdapter(env:Record<string,string|undefined>=process.env):SemanticAdapter|null{
 if(env.TEHQIQ_SEMANTIC_LOCAL_ENABLED!=="true")return null;
 const endpoint=env.TEHQIQ_SEMANTIC_LOCAL_ENDPOINT||"",modelId=env.TEHQIQ_SEMANTIC_MODEL_ID||"",modelVersion=env.TEHQIQ_SEMANTIC_MODEL_VERSION||"",dimension=Number(env.TEHQIQ_SEMANTIC_DIMENSION),kind=env.TEHQIQ_SEMANTIC_KIND;
 // Fixed numeric IPv4 loopback; direct node HTTP, no DNS, redirects, proxy or client-provided URL.
 if(!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(endpoint)||!modelId||modelId.length>120||!modelVersion||modelVersion.length>120||!Number.isSafeInteger(dimension)||dimension<2||dimension>2048||(kind!=="Scientific"&&kind!=="Multilingual"&&kind!=="General"))return null;
 const port=Number(endpoint.split(":").pop());if(port>65535)return null;
 const model:SemanticModel=Object.freeze({providerId:"local-semantic-loopback",modelId,modelVersion,dimension,kind,config:Object.freeze({transport:"loopback-v1",inputMode:"query-document",metric:"cosine"})});
 return {model,async embed(texts,mode){
  if(!texts.length||texts.length>16||texts.some(t=>typeof t!=="string"||!t.trim()||t.length>2000))throw Error("Bounded embedding input required.");
  const payload=JSON.stringify({model:modelId,version:modelVersion,input:texts,inputType:mode});
  const value=await new Promise<unknown>((resolve,reject)=>{
   let total=0;const parts:Buffer[]=[];
   const req=request({host:"127.0.0.1",port,path:"/embeddings",method:"POST",agent:false,headers:{"Content-Type":"application/json","Content-Length":Buffer.byteLength(payload)}},res=>{
    if(res.statusCode!==200){res.destroy();reject(Error("Local embedding endpoint unavailable."));return;}
    res.on("data",(part:Buffer)=>{total+=part.length;if(total>2_000_000){res.destroy();reject(Error("Embedding response exceeds bound."));}else parts.push(part);});
    res.on("error",()=>reject(Error("Local embedding transport failed.")));
    res.on("end",()=>{try{resolve(JSON.parse(Buffer.concat(parts).toString("utf8")));}catch{reject(Error("Invalid embedding response."));}});
   });
   const timeout=setTimeout(()=>req.destroy(Error("Local embedding timed out.")),15000);
   req.on("close",()=>clearTimeout(timeout));req.on("error",()=>reject(Error("Local embedding transport unavailable.")));req.end(payload);
  });
  const raw=value as {model?:unknown;version?:unknown;vectors?:unknown[]};
  if(!raw||raw.model!==modelId||raw.version!==modelVersion||!Array.isArray(raw.vectors)||raw.vectors.length!==texts.length)throw Error("Exact local embedding model identity or response invalid.");
  return raw.vectors.map(v=>normalizeVector(v,dimension));
 }};
}

/** Operator-configured bounded alternatives. No client endpoint, identity or dimensions can be supplied. */
export function configuredLocalSemanticAdapters(env:Record<string,string|undefined>=process.env):SemanticAdapter[]{
 const primary=createLocalSemanticAdapter(env);if(!primary)return [];
 const suffixes=["LOCAL_ENDPOINT","MODEL_ID","MODEL_VERSION","DIMENSION","KIND"] as const;
 const alternateEnv:Record<string,string|undefined>={TEHQIQ_SEMANTIC_LOCAL_ENABLED:env.TEHQIQ_SEMANTIC_ALTERNATE_ENABLED};
 for(const key of suffixes)alternateEnv["TEHQIQ_SEMANTIC_"+key]=env["TEHQIQ_SEMANTIC_ALTERNATE_"+key];
 const alternate=createLocalSemanticAdapter(alternateEnv);
 // Deliberately enforce distinct local service endpoints and model identities; same-dimensional vectors are not interchangeable.
 return alternate&&alternateEnv.TEHQIQ_SEMANTIC_LOCAL_ENDPOINT!==env.TEHQIQ_SEMANTIC_LOCAL_ENDPOINT&&semanticModelIdentity(alternate.model)!==semanticModelIdentity(primary.model)?[primary,alternate]:[primary];
}
