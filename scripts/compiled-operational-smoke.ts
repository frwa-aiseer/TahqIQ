/** Non-networking release smoke on local compiled server, never a hosted test. */
import {spawn} from "node:child_process";
import {request} from "node:http";
import {once} from "node:events";
type Resp={code:number;type:string;body:string};
function local(path:string,method="GET"):Promise<Resp>{return new Promise((resolve,reject)=>{
 const body=method==="POST"?"{}":undefined;
 const req=request({host:"127.0.0.1",port:18440,path,method,agent:false,headers:body?{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)}:{}},res=>{const chunks:Buffer[]=[];let total=0;res.on("data",(b:Buffer)=>{total+=b.length;if(total>4_000_000){res.destroy();reject(Error("Local smoke response too large."));}else chunks.push(b);});res.on("error",reject);res.on("end",()=>resolve({code:res.statusCode??0,type:String(res.headers["content-type"]||""),body:Buffer.concat(chunks).toString("utf8")}));});req.setTimeout(3000,()=>req.destroy(Error("Local smoke timed out.")));req.on("error",reject);req.end(body);
});}
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const env={...process.env,NODE_ENV:"production",NODE_USE_ENV_PROXY:"0",PORT:"18440",TEHQIQ_BIND_HOST:"127.0.0.1"};
for(const key of Object.keys(env))if(/(?:^GOOGLE_APPLICATION_CREDENTIALS$|^FIREBASE_TOKEN$|^FIREBASE_.*_EMULATOR_HOST$|^GCLOUD_PROJECT$|^GOOGLE_CLOUD_PROJECT$|^FIREBASE_ADMIN_PROJECT_ID$|^TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON$|^TEHQIQ_FIREBASE_ADMIN_CREDENTIAL_MODE$|^TEHQIQ_DEPLOYMENT_MODE$|^RAILWAY_PROJECT_ID$|^RAILWAY_ENVIRONMENT_ID$|^VITE_FIREBASE_|^VITE_TEHQIQ_LOCAL_EMULATORS$|API_KEY$|^HTTPS?_PROXY$|^ALL_PROXY$)/i.test(key))delete env[key as keyof typeof env];
if(await local("/api/health").then(()=>true,()=>false))throw Error("Test port 18440 already occupied; do not probe an unrelated process.");
const child=spawn(process.execPath,["dist/server.cjs"],{env,stdio:"ignore"});
try{
 let health:Resp|undefined;
 for(let i=0;i<30&&child.exitCode===null;i++){health=await local("/api/health").catch(()=>undefined);if(health)break;await wait(200);}
 if(!health||health.code!==200||JSON.parse(health.body).productionReady!==false||JSON.parse(health.body).scope!=="Process liveness only")throw Error("Local compiled process liveness not confirmed.");
 const index=await local("/");if(index.code!==200||!index.type.includes("text/html"))throw Error("Compiled client root unavailable.");
 const assets=[...new Set([...index.body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1]))];if(!assets.length)throw Error("No compiled client asset references.");
 for(const path of assets){const r=await local(path);if(r.code!==200||!r.body.length)throw Error("Allowlisted compiled client asset missing.");}
 const blocked=["/server.cjs","/server.cjs.map","/%73erver.cjs","/assets/server.cjs","/assets/%2e%2e/server.cjs","/assets/index-ABCDE123.js.map","/assets/index-ABCDE123.js%2emap"];
 for(const path of blocked){const r=await local(path);if(r.code!==404)throw Error("Blocked server/unsafe path returned "+r.code+": "+path);}
 for(const [path,method] of [["/api/unknown-operational-probe","GET"],["/api/unknown-operational-probe","POST"],["/api/projects/synthetic/publication/formats","GET"]]){const r=await local(path,method);if(r.code!==404||!r.type.includes("application/json")||JSON.parse(r.body).status!=="failed")throw Error("Unknown API or wrong method did not fail closed.");}
 const protectedPaths=[["/api/projects/synthetic/operational-readiness","GET"],["/api/projects/synthetic/publication/formats","POST"],["/api/projects/synthetic/publication/submission-preflight","POST"],["/api/projects/synthetic/publication/submission-export","POST"]];
 for(const [path,method] of protectedPaths){const r=await local(path,method);if(r.code!==401)throw Error("Unauthenticated protected route not denied.");}
 console.log("Local compiled smoke PASS: root/health/client assets200 ("+assets.length+"); server bundle/map/encoded traversal 404 ("+blocked.length+"); unknown/wrong-method API JSON404 (3); protected API401 (4). Not production acceptance.");
}finally{if(child.exitCode===null){const exited=once(child,"exit");child.kill();await exited;}}
