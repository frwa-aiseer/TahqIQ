/**
 * Isolated, synthetic UAT harness. Not a production entry point.
 * Start through Firebase CLI emulators:exec; no real credentials or external providers.
 */
import {spawn} from "node:child_process";
import {initializeApp,getApps,deleteApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getStorage} from "firebase-admin/storage";
import {createHash} from "node:crypto";
import {getFirestore} from "firebase-admin/firestore";
import {startServer} from "../server";
import {assertLocalEmulatorEnvironment} from "../src/server/localEmulatorPolicy";
import {createBlankMethodologyFields} from "../src/lib/methodologyWorkspace";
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
 const base=createEmptyProject({title:index===0?"UAT Owner Synthetic Research":"UAT Other Synthetic Research",discipline:"Agronomy",projectType:index===0?"Original quantitative research":"Original qualitative research"});
 const p={...base,id:projectIds[index],ownerUid:u.uid,organizationId:"org-example-invalid",members:{[u.uid]:"Owner",...(index===1?{[owner.uid]:"Reviewer"}:{})},memberList:[{uid:u.uid,email:u.email,displayName:u.displayName,role:"Owner",joinedAt:new Date().toISOString()},...(index===1?[{uid:owner.uid,email:owner.email,displayName:owner.displayName,role:"Reviewer",joinedAt:new Date().toISOString()}]:[])],version:1,userRole:"Owner",dataSensitivity:"Public",submissionState:"Draft",researchQuestions:[{id:"rq-uat",question:"What is the crop response to irrigation?",type:"Primary",isApproved:true,approvalDate:"2026-01-01T00:00:00Z",approvedByUid:u.uid,dataSensitivity:"Public",hypotheses:[],finerScore:{feasible:4,interesting:4,novel:4,ethical:4,relevant:4,totalScore:20}}],methodologyWorkspace:{sourceMode:"Researcher Entered",reviewState:"Researcher Approved",researcherApproval:{approvedByUid:u.uid,approvedAt:"2026-01-01T00:00:00Z"},updatedAt:"2026-01-01T00:00:00Z",fields:{...createBlankMethodologyFields(),design:index===0?"Planned synthetic group comparison":"Researcher-reported qualitative thematic workflow",populationOrDataSource:"Synthetic fixture inputs",analysisPlan:index===0?"Planned independent comparison":"Human reading and coding with negative case review"}},analysisPlans:[{id:"plan-uat",title:"UAT synthetic Welch",researchQuestionId:"rq-uat",outcomeVariable:"score",predictorVariables:["group"],statisticalMethod:"independent-t",assumptions:["Independent groups"],effectSizeMeasure:"Difference of means",significanceThreshold:.05,missingDataStrategy:"Complete cases",status:"Draft",isPreregistered:false}]};
 if(index===0){const prior=p.analysisPlans[0];p.analysisPlans.push({...prior,id:"plan-paired-uat",title:"UAT synthetic matched pairs",statisticalMethod:"paired-t",outcomeVariable:"first",predictorVariables:["second"],assumptions:["Same-unit matched rows","Independent pairs and approximately normal differences"],effectSizeMeasure:"Signed Cohen dz and mean difference"},{...prior,id:"plan-anova-uat",title:"UAT synthetic ANOVA",statisticalMethod:"one-way-anova",assumptions:["Independent observations and groups","Approximate normality and equal population variances"],effectSizeMeasure:"Eta and unclipped omega squared"},{...prior,id:"plan-mann-uat",title:"UAT synthetic Mann–Whitney tied",statisticalMethod:"mann-whitney",assumptions:["Independent groups and comparable ordinal scales"],effectSizeMeasure:"Signed rank-biserial and probability superiority"},{...prior,id:"plan-wilcoxon-uat",title:"UAT synthetic Wilcoxon tied and zero",statisticalMethod:"wilcoxon-signed-rank",outcomeVariable:"first",predictorVariables:["second"],assumptions:["Correct pairing and symmetric differences"],effectSizeMeasure:"Signed matched-pairs rank-biserial"},{...prior,id:"plan-kruskal-uat",title:"UAT synthetic Kruskal–Wallis",statisticalMethod:"kruskal-wallis",assumptions:["Independent groups with comparable scales"],effectSizeMeasure:"Unclipped rank-adjusted effect"},{...prior,id:"plan-repeated-uat",title:"UAT synthetic repeated measures GG",statisticalMethod:"repeated-measures-anova",outcomeVariable:"c1",predictorVariables:["c2","c3"],assumptions:["Same subject each complete row","Independent subjects and residual contrast assumptions","Greenhouse–Geisser always applied"],effectSizeMeasure:"Partial eta squared"},{...prior,id:"plan-linear-uat",title:"UAT synthetic simple OLS",statisticalMethod:"linear-regression",outcomeVariable:"y",predictorVariables:["x"],assumptions:["Independent observations","Linear mean and homoscedastic approximately normal errors"],effectSizeMeasure:"Coefficients and in-sample R squared"},{...prior,id:"plan-unsupported-uat",title:"Unsupported registry pilot",statisticalMethod:"logistic-regression"});}
 await db.doc("projects/"+p.id).set(JSON.parse(JSON.stringify(p)));
}
const bucket=getStorage(app).bucket("demo-tehqiq.appspot.com");
const legacyBytes=Buffer.from("Legacy synthetic fixture"),legacyHash=createHash("sha256").update(legacyBytes).digest("hex"),legacyPath="projects/uat-owner-project/files/legacy-fixture_fixture.txt";
await bucket.file(legacyPath).save(legacyBytes,{resumable:false,metadata:{contentType:"text/plain",metadata:{projectId:"uat-owner-project",uploaderUid:owner.uid,sha256:legacyHash,provenance:"Researcher Upload"}}});
await db.doc("projects/uat-owner-project/files/legacy-fixture").set({id:"legacy-fixture",projectId:"uat-owner-project",storagePath:legacyPath,sha256:legacyHash,sizeBytes:legacyBytes.length,uploadedByUid:owner.uid,downloadUrl:"https://example.invalid/?token=historical-fixture"});
console.log("UAT seeded exactly two synthetic emulator accounts and projects.");
let modelCalls=0,retrievalCalls=0,registryCalls=0,suggestionCalls=0;
const model="uat-fixture-local",provider:AiProvider={id:"gemini",generate:async()=>{modelCalls++;return {text:JSON.stringify({concepts:[{concept:"crop irrigation",synonyms:["watering"]}],controlledVocabularySuggestions:[],inclusionConcepts:["experimental field"],exclusionConcepts:[],ambiguities:[]}),modelVersion:model,usage:{promptTokens:100,outputTokens:40,totalTokens:140}};}};
const budget=new InMemoryAiBudgetStore();
const server=await startServer({
 searchGateway:async req=>new AiGateway(createModelRouterFromEnv({TEHQIQ_MODEL_FAST:model,TEHQIQ_MODEL_MAIN:model,TEHQIQ_MODEL_REVIEW:model,TEHQIQ_OPENROUTER_ENABLED:"false"}),new Map([["gemini",provider]]),new PrivacyAwareTaskRouter("Standard Cloud",[{providerId:"gemini",location:"Cloud",available:true,models:{FAST:model,MAIN:model,REVIEW:model}}]),new AiBudgetGuard({version:"uat-zero-cost-fixture",effectiveAt:"2026-01-01",entries:[{provider:"gemini",model,inputUsdPerMillionTokens:0,outputUsdPerMillionTokens:0}]},{softLimitUsd:1,hardLimitUsd:1,maxProviderCallsPerRequest:2,maxAgentLoopIterations:3,minimumRemainingUsdByTier:{}},budget),async(event,artifact)=>{const p=req.projectAuth!.projectRef as any,batch=p.firestore.batch();batch.create(p.collection("aiGatewayEvents").doc(event.id),event);if(artifact)batch.create(p.collection("aiOutputArtifacts").doc(artifact.id),artifact);await batch.commit();}),
 qualitativeGateway:async req=>{const local="uat-local-suggestion-fixture",p:AiProvider={id:"local-general-llm",generate:async request=>{suggestionCalls++;if(!request.contents.includes("Synthetic supportive tool statement")||!request.contents.includes("Tool experience"))throw Error("Exact synthetic input missing.");return {text:JSON.stringify({suggestions:[{passageId:"p1",codeId:"c1"}]}),modelVersion:local,usage:{promptTokens:100,outputTokens:20,totalTokens:120}};}};
 return new AiGateway(createModelRouterFromEnv({TEHQIQ_OPENROUTER_ENABLED:"false"}),new Map([[p.id,p]]),new PrivacyAwareTaskRouter("Local-Only",[{providerId:p.id,location:"Local",available:true,models:{FAST:local,MAIN:local,REVIEW:local}}]),new AiBudgetGuard({version:"uat-zero-cost-local-fixture",effectiveAt:"2026-01-01",entries:[{provider:p.id,model:local,inputUsdPerMillionTokens:0,outputUsdPerMillionTokens:0}]},{softLimitUsd:1,hardLimitUsd:1,maxProviderCallsPerRequest:2,maxAgentLoopIterations:3,minimumRemainingUsdByTier:{}},budget),async(event,artifact)=>{const r=req.projectAuth!.projectRef as any,batch=r.firestore.batch();batch.create(r.collection("aiGatewayEvents").doc(event.id),event);if(artifact)batch.create(r.collection("aiOutputArtifacts").doc(artifact.id),artifact);await batch.commit();});},
 retrieval:{allowedTools:{Crossref:async()=>{retrievalCalls++;return {results:[{success:true,providerId:"crossref",providerName:"Crossref",providerRecordId:"uat-synthetic-fixture",doi:"10.1234/uat-fixture",title:"UAT synthetic irrigation fixture",authors:["Fixture, A."],year:2024,journalOrVenue:"Synthetic fixture journal",retrievedAt:new Date().toISOString(),identifiers:{doi:"10.1234/uat-fixture"}}]};}}},
 registryFetch:async()=>{registryCalls++;return new Response(JSON.stringify({message:{DOI:"10.1234/uat-fixture",title:["UAT synthetic irrigation fixture"],author:[{family:"Fixture",given:"A."}],published:{"date-parts":[[2024]]},"container-title":["Synthetic fixture journal"],relation:{}, "update-to":[]}}),{status:200,headers:{"content-type":"application/json"}});},
});
try{
 const child=spawn("python",["scripts/uat-browser.py"],{stdio:"inherit",env:process.env});
 const code=await new Promise<number>((resolve,reject)=>{child.on("error",reject);child.on("exit",code=>resolve(code??1));});if(code!==0)throw Error("Browser UAT failed with "+code);
 if(modelCalls!==2||retrievalCalls!==2||registryCalls!==2||suggestionCalls!==1)throw Error(`Unexpected fixture provider counts model=${modelCalls} retrieval=${retrievalCalls} registry=${registryCalls} localSuggestion=${suggestionCalls}`);
 const files=await db.collection("projects/uat-owner-project/privateFiles").get();
 if(files.size!==1)throw Error("Expected one real private file receipt.");
 const f=files.docs[0].data(),audit=await db.collection("projects/uat-owner-project/privateFileAudits").get();
 if(audit.size!==2||Object.keys(f).some(k=>/url|token/i.test(k)))throw Error("Private audit or metadata invalid.");
 const [meta]=await bucket.file(f.storagePath,{generation:f.generation}).getMetadata();
 if(meta.metadata?.firebaseStorageDownloadTokens||(meta as any).downloadTokens)throw Error("Emulator private object token detected.");
 console.log("Actual Admin GCS emulator object metadata without download-token field; two immutable private audits. Production target bucket not verified.");
 console.log(`UAT verified exact fixture calls: model=${modelCalls}, retrieval=${retrievalCalls}, registry=${registryCalls}, localSuggestion=${suggestionCalls}; no real provider requests.`);
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await db.terminate();await deleteApp(app);}
// The test-only launcher owns its process; do not leave Vite/SDK background handles running.
process.exit(0);
