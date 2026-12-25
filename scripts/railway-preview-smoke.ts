/** Local compiled synthetic runtime only. No Firebase/Admin network requests, user data or credentials. */
import {spawn,spawnSync} from "node:child_process";
import {generateKeyPairSync} from "node:crypto";
import {readFileSync,writeFileSync,unlinkSync,existsSync} from "node:fs";
import {request} from "node:http";
import {once} from "node:events";
import {resolve} from "node:path";
const root=resolve(process.argv[2]||"");
if(!process.argv[2]||!existsSync(root+"/dist/release-artifact.json"))throw Error("Explicit isolated compiled runtime path required.");
const project="synthetic-railway-fixture";
const keys=generateKeyPairSync("rsa",{modulusLength:2048});
const credential=JSON.stringify({type:"service_account",project_id:project,client_email:"preview-fixture@"+project+".iam.gserviceaccount.com",private_key:keys.privateKey.export({format:"pem",type:"pkcs8"})});
const environment:NodeJS.ProcessEnv={PATH:process.env.PATH,HOME:root,NODE_ENV:"production",TEHQIQ_DEPLOYMENT_MODE:"railway-preview",PORT:"18439",TEHQIQ_BIND_HOST:"127.0.0.1",TEHQIQ_OPENROUTER_ENABLED:"false",TEHQIQ_SEMANTIC_LOCAL_ENABLED:"false",TEHQIQ_SEMANTIC_ALTERNATE_ENABLED:"false",VITE_FIREBASE_API_KEY:"AIza"+"x".repeat(35),VITE_FIREBASE_AUTH_DOMAIN:project+".firebaseapp.com",VITE_FIREBASE_PROJECT_ID:project,VITE_FIREBASE_STORAGE_BUCKET:project+".firebasestorage.app",VITE_FIREBASE_MESSAGING_SENDER_ID:"123456789",VITE_FIREBASE_APP_ID:"1:123456789:web:abcdef",FIREBASE_ADMIN_PROJECT_ID:project,TEHQIQ_FIREBASE_ADMIN_CREDENTIAL_MODE:"service-account-json",TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON:credential,NODE_USE_ENV_PROXY:"0"};
function checkPreflight(env:NodeJS.ProcessEnv,ok:boolean){
 const p=spawnSync(process.execPath,["dist/server.cjs","--railway-preflight"],{cwd:root,env,encoding:"utf8",timeout:15000});
 if(p.status!==(ok?0:1)||p.stdout.includes("BEGIN PRIVATE KEY")||p.stdout.includes("preview-fixture@")||p.stderr.includes("BEGIN PRIVATE KEY"))throw Error("Offline preflight status or secret isolation failed.");
 if(!p.stdout.includes('"productionReady": false')||!p.stdout.includes(`"configurationReady": ${ok}`))throw Error("Preflight truthfulness failed.");
}
checkPreflight(environment,true);
for(const bad of [
 {TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON:undefined}, {FIREBASE_ADMIN_PROJECT_ID:"wrong-project"},
 {VITE_FIREBASE_API_KEY:"AIza"+"y".repeat(35)}, {FIREBASE_AUTH_EMULATOR_HOST:"127.0.0.1:9099"},
 {GOOGLE_APPLICATION_CREDENTIALS:"/unapproved/path"}, {TEHQIQ_OPENROUTER_ENABLED:"true"},
 {TEHQIQ_SEMANTIC_ALTERNATE_ENABLED:"true"}, {VITE_OPENROUTER_API_KEY:"not-an-allowed-build-variable"},
 {PORT:"0"}, {TEHQIQ_DEPLOYMENT_MODE:"production"}])checkPreflight({...environment,...bad},false);
const indexPath=root+"/dist/index.html",saved=readFileSync(indexPath);try{writeFileSync(indexPath,Buffer.concat([saved,Buffer.from("synthetic tamper")]));checkPreflight(environment,false);}finally{writeFileSync(indexPath,saved);}
const extraPath=root+"/dist/assets/unexpected-ABCDEF123.js";try{writeFileSync(extraPath,"/* synthetic unmanifested asset */");checkPreflight(environment,false);}finally{unlinkSync(extraPath);}
type Resp={code:number;type:string;body:string};
function local(path:string,method="GET"):Promise<Resp>{return new Promise((ok,no)=>{
 const body=method==="POST"?"{}":undefined;
 const req=request({host:"127.0.0.1",port:18439,path,method,agent:false,headers:body?{"content-type":"application/json","content-length":Buffer.byteLength(body)}:{}},res=>{const chunks:Buffer[]=[];let total=0;res.on("data",(b:Buffer)=>{total+=b.length;if(total>5_000_000){res.destroy();no(Error("Response cap"));}else chunks.push(b);});res.on("end",()=>ok({code:res.statusCode??0,type:String(res.headers["content-type"]||""),body:Buffer.concat(chunks).toString("utf8")}));res.on("error",no);});req.on("error",no);req.setTimeout(3000,()=>req.destroy(Error("Timeout")));req.end(body);
});}
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function runtime(env:NodeJS.ProcessEnv,configured:boolean){
 if(await local("/api/health").then(()=>true,()=>false))throw Error("Test port already in use.");
 const child=spawn(process.execPath,["dist/server.cjs"],{cwd:root,env,stdio:"pipe"});let output="";child.stdout?.on("data",b=>output+=String(b));child.stderr?.on("data",b=>output+=String(b));
 try{
  let h:Resp|undefined;for(let i=0;i<50&&child.exitCode===null;i++){h=await local("/api/health").catch(()=>undefined);if(h)break;await pause(200);}
  if(h?.code!==200||JSON.parse(h.body).productionReady!==false)throw Error("Dynamic loopback port liveness not confirmed.");
  const d=await local("/api/deployment-health");if(d.code!==(configured?200:503)||JSON.parse(d.body).configurationReady!==configured||JSON.parse(d.body).productionReady!==false)throw Error("Offline configuration health gate mismatch.");
  const home=await local("/"),api=await local("/api/projects/synthetic/publication/formats","POST");
  if(home.code!==(configured?200:503)||api.code!==(configured?401:503))throw Error("Blocked preview or unauthenticated RBAC gate mismatch.");
  if(configured){
   const assets=[...home.body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m=>m[1]);if(!assets.length)throw Error("Client assets missing.");
   for(const asset of assets)if((await local(asset)).code!==200)throw Error("Client asset unavailable.");
   for(const blocked of ["/server.cjs","/server.cjs.map","/release-artifact.json","/client-config-binding.json","/assets/%2e%2e/server.cjs"])if((await local(blocked)).code!==404)throw Error("Private build artifact exposed.");
  }
  if(output.includes("BEGIN PRIVATE KEY")||output.includes("preview-fixture@"))throw Error("Runtime secret leaked.");
 }finally{if(child.exitCode===null){const exited=once(child,"exit");child.kill("SIGTERM");const result=await exited;if(result[0]!==0)throw Error("Graceful SIGTERM not observed.");}}
}
await runtime({...environment,TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON:undefined},false);
await runtime(environment,true);
console.log("Offline local Railway-style runtime PASS: exact manifest and runtime binding, 12 negative preflights including tamper/extra asset, dynamic loopback port, liveness vs gate 503/200, protected root/401, private artifacts denied, graceful SIGTERM. Synthetic credentials only; no Firebase or hosted validation.");
