import {describe,it,expect} from "vitest";
import {createServer} from "node:http";
import {createLocalSemanticAdapter,normalizeVector,cosineScore} from "../server/governedSemanticEmbedding";
describe("strict local embedding adapter",()=>{
 it("rejects remote or malformed configuration",()=>{
  const base={TEHQIQ_SEMANTIC_LOCAL_ENABLED:"true",TEHQIQ_SEMANTIC_MODEL_ID:"fixture",TEHQIQ_SEMANTIC_MODEL_VERSION:"v1",TEHQIQ_SEMANTIC_DIMENSION:"3",TEHQIQ_SEMANTIC_KIND:"Scientific"};
  for(const endpoint of ["https://127.0.0.1:123","http://example.org:8000","http://127.0.0.1:8000/anything","http://localhost:8000","http://127.0.0.1:99999"])expect(createLocalSemanticAdapter({...base,TEHQIQ_SEMANTIC_LOCAL_ENDPOINT:endpoint})).toBeNull();
  expect(createLocalSemanticAdapter({})).toBeNull();
 });
 it("performs actual loopback HTTP fixture handshake with strict identity/dimensions and cosine rank",async()=>{
  let response:any={model:"fixture",version:"v1",vectors:[[3,4,0]]};let input:any;
  const server=createServer((req,res)=>{let body="";req.on("data",x=>body+=x);req.on("end",()=>{input=JSON.parse(body);res.end(JSON.stringify(response));});});
  await new Promise<void>(r=>server.listen(0,"127.0.0.1",r));
  try{
   const adapter=createLocalSemanticAdapter({TEHQIQ_SEMANTIC_LOCAL_ENABLED:"true",TEHQIQ_SEMANTIC_LOCAL_ENDPOINT:`http://127.0.0.1:${(server.address() as any).port}`,TEHQIQ_SEMANTIC_MODEL_ID:"fixture",TEHQIQ_SEMANTIC_MODEL_VERSION:"v1",TEHQIQ_SEMANTIC_DIMENSION:"3",TEHQIQ_SEMANTIC_KIND:"Scientific"})!;
   const [vector]=await adapter.embed(["water supply"],"query");expect(vector).toEqual([.6,.8,0]);expect(input).toEqual({model:"fixture",version:"v1",input:["water supply"],inputType:"query"});
   expect(cosineScore(vector,normalizeVector([3,4,0],3))).toBeCloseTo(1);expect(cosineScore(vector,[0,0,1])).toBe(0);expect(cosineScore(vector,[-.6,-.8,0])).toBeCloseTo(-1);
   response={...response,version:"v2"};await expect(adapter.embed(["query"],"query")).rejects.toThrow(/identity/);
   response={model:"fixture",version:"v1",vectors:[[0,0,0]]};await expect(adapter.embed(["query"],"query")).rejects.toThrow(/norm/);
   response={model:"fixture",version:"v1",vectors:[[1,2]]};await expect(adapter.embed(["query"],"query")).rejects.toThrow(/dimension/);
  }finally{await new Promise<void>(r=>server.close(()=>r()));}
 });
});
