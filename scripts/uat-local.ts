/**
 * Isolated, synthetic UAT harness. Not a production entry point.
 * Start through Firebase CLI emulators:exec; no real credentials or external providers.
 */
import {spawn} from "node:child_process";
import {initializeApp,getApps,deleteApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";
import {startServer} from "../server";
import {assertLocalEmulatorEnvironment} from "../src/server/localEmulatorPolicy";
import {createEmptyProject} from "../src/data/demoProject";
import {AiGateway,type AiProvider} from "../src/server/aiGateway";
import {AiBudgetGuard,InMemoryAiBudgetStore} from "../src/server/aiBudgetGuard";
import {PrivacyAwareTaskRouter} from "../src/server/privacyTaskRouter";
import {createModelRouterFromEnv} from "../src/server/modelRouter";
assertLocalEmulatorEnvironment(process.env);
if(process.env.NODE_ENV!=="test"||process.env.VITE_TEHQIQ_LOCAL_EMULATORS!=="1"||process.env.VITE_FIREBASE_PROJECT_ID!=="demo-tehqiq")throw Error("Exact test and demo client mode required.");
const app=getApps()[0]||initializeApp({projectId:"demo-tehqiq"}),auth=getAuth(app),db=getFirestore(app);
const owner={uid:"uat-owner-synthetic",email:"uat-owner@example.invalid",password:"Synthetic-test-password-2026",displayName:"UAT Owner",emailVerified:true};
const other={uid:"uat-other-synthetic",email:"uat-other@example.invalid",password:"Synthetic-test-password-2026",displayName:"UAT Other",emailVerified:true};
for(const u of [owner,other]){await auth.createUser(u);}
const projectIds=["uat-owner-project","uat-other-project"];
for(const [index,u] of [owner,other].entries()){
 const base=createEmptyProject({title:index===0?"UAT Owner Synthetic Research":"UAT Other Synthetic Research",discipline:"Agronomy",projectType:"Original quantitative research"});
 const p={...base,id:projectIds[index],ownerUid:u.uid,organizationId:"org-example-invalid",members:{[u.uid]:"Owner"},memberList:[{uid:u.uid,email:u.email,displayName:u.displayName,role:"Owner",joinedAt:new Date().toISOString()}],version:1,userRole:"Owner",dataSensitivity:"Public",submissionState:"Draft",researchQuestions:[{id:"rq-uat",question:"What is the crop response to irrigation?",type:"Primary",isApproved:true,approvalDate:"2026-01-01T00:00:00Z",dataSensitivity:"Public",hypotheses:[],finerScore:{feasible:4,interesting:4,novel:4,ethical:4,relevant:4,totalScore:20}}],analysisPlans:[{id:"plan-uat",title:"UAT synthetic Welch",researchQuestionId:"rq-uat",outcomeVariable:"score",predictorVariables:["group"],statisticalMethod:"independent-t",assumptions:["Independent groups"],effectSizeMeasure:"Difference of means",significanceThreshold:.05,missingDataStrategy:"Complete cases",status:"Draft",isPreregistered:false}]};
 await db.doc("projects/"+p.id).set(JSON.parse(JSON.stringify(p)));
}
console.log("UAT seeded exactly two synthetic emulator accounts and projects.");
let modelCalls=0,retrievalCalls=0,registryCalls=0;
const model="uat-fixture-local",provider:AiProvider={id:"gemini",generate:async()=>{modelCalls++;return {text:JSON.stringify({concepts:[{concept:"crop irrigation",synonyms:["watering"]}],controlledVocabularySuggestions:[],inclusionConcepts:["experimental field"],exclusionConcepts:[],ambiguities:[]}),modelVersion:model,usage:{promptTokens:100,outputTokens:40,totalTokens:140}};}};
const budget=new InMemoryAiBudgetStore();
const server=await startServer({
 searchGateway:async req=>new AiGateway(createModelRouterFromEnv({TEHQIQ_MODEL_FAST:model,TEHQIQ_MODEL_MAIN:model,TEHQIQ_MODEL_REVIEW:model,TEHQIQ_OPENROUTER_ENABLED:"false"}),new Map([["gemini",provider]]),new PrivacyAwareTaskRouter("Standard Cloud",[{providerId:"gemini",location:"Cloud",available:true,models:{FAST:model,MAIN:model,REVIEW:model}}]),new AiBudgetGuard({version:"uat-zero-cost-fixture",effectiveAt:"2026-01-01",entries:[{provider:"gemini",model,inputUsdPerMillionTokens:0,outputUsdPerMillionTokens:0}]},{softLimitUsd:1,hardLimitUsd:1,maxProviderCallsPerRequest:2,maxAgentLoopIterations:3,minimumRemainingUsdByTier:{}},budget),async(event,artifact)=>{const p=req.projectAuth!.projectRef as any,batch=p.firestore.batch();batch.create(p.collection("aiGatewayEvents").doc(event.id),event);if(artifact)batch.create(p.collection("aiOutputArtifacts").doc(artifact.id),artifact);await batch.commit();}),
 retrieval:{allowedTools:{Crossref:async()=>{retrievalCalls++;return {results:[{success:true,providerId:"crossref",providerName:"Crossref",providerRecordId:"uat-synthetic-fixture",doi:"10.1234/uat-fixture",title:"UAT synthetic irrigation fixture",authors:["Fixture, A."],year:2024,journalOrVenue:"Synthetic fixture journal",retrievedAt:new Date().toISOString(),identifiers:{doi:"10.1234/uat-fixture"}}]};}}},
 registryFetch:async()=>{registryCalls++;return new Response(JSON.stringify({message:{DOI:"10.1234/uat-fixture",title:["UAT synthetic irrigation fixture"],author:[{family:"Fixture",given:"A."}],published:{"date-parts":[[2024]]},"container-title":["Synthetic fixture journal"],relation:{}, "update-to":[]}}),{status:200,headers:{"content-type":"application/json"}});},
});
try{
 const child=spawn("python",["scripts/uat-browser.py"],{stdio:"inherit",env:process.env});
 const code=await new Promise<number>((resolve,reject)=>{child.on("error",reject);child.on("exit",code=>resolve(code??1));});if(code!==0)throw Error("Browser UAT failed with "+code);
 if(modelCalls!==1||retrievalCalls!==1||registryCalls!==1)throw Error(`Unexpected fixture provider counts model=${modelCalls} retrieval=${retrievalCalls} registry=${registryCalls}`);
 console.log(`UAT verified exact fixture calls: model=${modelCalls}, retrieval=${retrievalCalls}, registry=${registryCalls}; no real provider requests.`);
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await db.terminate();await deleteApp(app);}
// The test-only launcher owns its process; do not leave Vite/SDK background handles running.
process.exit(0);
