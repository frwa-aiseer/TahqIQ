import {digestWorkflowPayload} from "../src/server/durableWorkflowOrchestrator";
import {hashPrivilegedState} from "../src/server/trustedTransitions";
import {parseCsvTextToDataset} from "../src/lib/datasetIngestion";
import {boundAgentRuntime} from "../src/server/agentRuntimeRegistry";
import {createServer as createHttpServer} from "node:http";
import {LocalGeneralLlmEndpointAdapter} from "../src/server/localModelProviders";
import {assertGenericConsent} from "../src/server/governedGenericAiRoutes";
import {createGovernedAiLedger,assertPublicModelConsent} from "../src/server/governedAiLedger";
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
// Explicit test-only deployment size policy; production configuration is untouched.
process.env.TEHQIQ_PRIVATE_FILE_MAX_BYTES="2048";
const app=getApps()[0]||initializeApp({projectId:"demo-tehqiq"}),auth=getAuth(app),db=getFirestore(app);
const owner={uid:"uat-owner-synthetic",email:"uat-owner@example.invalid",password:"Synthetic-test-password-2026",displayName:"UAT Owner",emailVerified:true};
const other={uid:"uat-other-synthetic",email:"uat-other@example.invalid",password:"Synthetic-test-password-2026",displayName:"UAT Other",emailVerified:true};
for(const u of [owner,other]){await auth.createUser(u);}
const projectIds=["uat-owner-project","uat-other-project"];
for(const [index,u] of [owner,other].entries()){
 const base=createEmptyProject({title:index===0?"UAT Owner Synthetic Research":"UAT Other Synthetic Research",discipline:"Agronomy",projectType:index===0?"Original quantitative research":"Original qualitative research"});
 const p={...base,id:projectIds[index],ownerUid:u.uid,organizationId:"org-example-invalid",members:{[u.uid]:"Owner",...(index===1?{[owner.uid]:"Reviewer"}:{})},memberList:[{uid:u.uid,email:u.email,displayName:u.displayName,role:"Owner",joinedAt:new Date().toISOString()},...(index===1?[{uid:owner.uid,email:owner.email,displayName:owner.displayName,role:"Reviewer",joinedAt:new Date().toISOString()}]:[])],version:1,userRole:"Owner",dataSensitivity:"Public",submissionState:"Draft",researchQuestions:[{id:"rq-uat",question:"What is the crop response to irrigation?",type:"Primary",isApproved:true,approvalDate:"2026-01-01T00:00:00Z",approvedByUid:u.uid,dataSensitivity:"Public",hypotheses:[],finerScore:{feasible:4,interesting:4,novel:4,ethical:4,relevant:4,totalScore:20}}],methodologyWorkspace:{sourceMode:"Researcher Entered",reviewState:"Researcher Approved",researcherApproval:{approvedByUid:u.uid,approvedAt:"2026-01-01T00:00:00Z"},updatedAt:"2026-01-01T00:00:00Z",fields:{...createBlankMethodologyFields(),design:index===0?"Planned synthetic group comparison":"Researcher-reported qualitative thematic workflow",populationOrDataSource:"Synthetic fixture inputs",analysisPlan:index===0?"Planned independent comparison":"Human reading and coding with negative case review"}},analysisPlans:[{id:"plan-uat",title:"UAT synthetic Welch",researchQuestionId:"rq-uat",outcomeVariable:"score",predictorVariables:["group"],statisticalMethod:"independent-t",assumptions:["Independent groups"],effectSizeMeasure:"Difference of means",significanceThreshold:.05,missingDataStrategy:"Complete cases",status:"Draft",isPreregistered:false}]};
 if(index===0){p.ethicsInfo={...p.ethicsInfo,approvalRequired:true,approvalState:"Pending",consentObtained:false};const prior=p.analysisPlans[0];p.analysisPlans.push({...prior,id:"plan-paired-uat",title:"UAT synthetic matched pairs",statisticalMethod:"paired-t",outcomeVariable:"first",predictorVariables:["second"],assumptions:["Same-unit matched rows","Independent pairs and approximately normal differences"],effectSizeMeasure:"Signed Cohen dz and mean difference"},{...prior,id:"plan-anova-uat",title:"UAT synthetic ANOVA",statisticalMethod:"one-way-anova",assumptions:["Independent observations and groups","Approximate normality and equal population variances"],effectSizeMeasure:"Eta and unclipped omega squared"},{...prior,id:"plan-mann-uat",title:"UAT synthetic Mann–Whitney tied",statisticalMethod:"mann-whitney",assumptions:["Independent groups and comparable ordinal scales"],effectSizeMeasure:"Signed rank-biserial and probability superiority"},{...prior,id:"plan-wilcoxon-uat",title:"UAT synthetic Wilcoxon tied and zero",statisticalMethod:"wilcoxon-signed-rank",outcomeVariable:"first",predictorVariables:["second"],assumptions:["Correct pairing and symmetric differences"],effectSizeMeasure:"Signed matched-pairs rank-biserial"},{...prior,id:"plan-kruskal-uat",title:"UAT synthetic Kruskal–Wallis",statisticalMethod:"kruskal-wallis",assumptions:["Independent groups with comparable scales"],effectSizeMeasure:"Unclipped rank-adjusted effect"},{...prior,id:"plan-repeated-uat",title:"UAT synthetic repeated measures GG",statisticalMethod:"repeated-measures-anova",outcomeVariable:"c1",predictorVariables:["c2","c3"],assumptions:["Same subject each complete row","Independent subjects and residual contrast assumptions","Greenhouse–Geisser always applied"],effectSizeMeasure:"Partial eta squared"},{...prior,id:"plan-linear-uat",title:"UAT synthetic simple OLS",statisticalMethod:"linear-regression",outcomeVariable:"y",predictorVariables:["x"],assumptions:["Independent observations","Linear mean and homoscedastic approximately normal errors"],effectSizeMeasure:"Coefficients and in-sample R squared"},{...prior,id:"plan-logistic-uat",title:"UAT synthetic binary logistic",statisticalMethod:"binary-logistic-regression",outcomeVariable:"y",predictorVariables:["x"],assumptions:["Independent observations","Linear log-odds and adequate sample"],effectSizeMeasure:"Odds ratio"},{...prior,id:"plan-unsupported-uat",title:"Unsupported registry pilot",statisticalMethod:"cox-proportional-hazards"});}
 await db.doc("projects/"+p.id).set(JSON.parse(JSON.stringify(p)));
}
const reviewBase=createEmptyProject({title:"UAT Systematic Synthetic Review",discipline:"Agronomy",projectType:"Systematic review"});
const reviewProject={...reviewBase,id:"uat-review-project",ownerUid:owner.uid,organizationId:"org-example-invalid",members:{[owner.uid]:"Owner",[other.uid]:"Reviewer"},memberList:[{uid:owner.uid,email:owner.email,displayName:owner.displayName,role:"Owner",joinedAt:new Date().toISOString()},{uid:other.uid,email:other.email,displayName:other.displayName,role:"Reviewer",joinedAt:new Date().toISOString()}],version:1,userRole:"Owner",dataSensitivity:"Public",submissionState:"Draft",researchQuestions:[{id:"rq-review",question:"What is the synthetic review screening process?",type:"Primary",isApproved:true,approvalDate:"2026-01-01T00:00:00Z",approvedByUid:owner.uid,dataSensitivity:"Public",hypotheses:[],finerScore:{feasible:4,interesting:4,novel:4,ethical:4,relevant:4,totalScore:20}}]};
await db.doc("projects/uat-review-project").set(JSON.parse(JSON.stringify(reviewProject)));
// Independent synthetic concurrency fixture with legacy locked content; not a scientific approval.
const concurrent=createEmptyProject({id:"uat-concurrency-project",title:"UAT Shared Synthetic Concurrency",projectType:"Original quantitative research",ownerUid:owner.uid,organizationId:"org-example-invalid",members:{[owner.uid]:"Owner",[other.uid]:"Co-author"},memberList:[{uid:owner.uid,email:owner.email,displayName:owner.displayName,role:"Owner",joinedAt:new Date().toISOString()},{uid:other.uid,email:other.email,displayName:other.displayName,role:"Co-author",joinedAt:new Date().toISOString()}],version:1,dataSensitivity:"Public",userRole:"Owner"});
const shared={...concurrent,id:"uat-concurrency-project",ownerUid:owner.uid,members:{[owner.uid]:"Owner",[other.uid]:"Co-author"},memberList:[{uid:owner.uid,email:owner.email,displayName:owner.displayName,role:"Owner",joinedAt:new Date().toISOString()},{uid:other.uid,email:other.email,displayName:other.displayName,role:"Co-author",joinedAt:new Date().toISOString()}],organizationId:"org-example-invalid",version:1,dataSensitivity:"Public" as const,userRole:"Owner" as const,datasets:[{...parseCsvTextToDataset("synthetic-locked.csv","score,group\n1,A\n2,B"),state:"Locked" as const}],sections:concurrent.sections.map((v,i)=>i===0?{...v,state:"Locked" as const,content:"Synthetic immutable legacy text"}:v)};
const sealed=JSON.parse(JSON.stringify({...shared,trustedTransitionIntegrity:{schemaVersion:2,revision:1,digest:"",lastTransitionId:"synthetic-fixture-only",updatedAt:new Date().toISOString(),trustedServerCreated:true}}));
sealed.trustedTransitionIntegrity.digest=hashPrivilegedState(sealed);
await db.doc("projects/uat-concurrency-project").set(sealed);
const probeBase=createEmptyProject({id:"uat-integrity-probe",title:"UAT Synthetic Integrity Probe",projectType:"Original quantitative research"});
const probe={...probeBase,id:"uat-integrity-probe",ownerUid:owner.uid,organizationId:"org-example-invalid",members:{[owner.uid]:"Owner"},memberList:[{uid:owner.uid,email:owner.email,displayName:owner.displayName,role:"Owner",joinedAt:new Date().toISOString()}],version:1,userRole:"Owner",dataSensitivity:"Public",submissionState:"Draft"};
await db.doc("projects/uat-integrity-probe").set(JSON.parse(JSON.stringify(probe)));
const bucket=getStorage(app).bucket("demo-tehqiq.appspot.com");
const legacyBytes=Buffer.from("Legacy synthetic fixture"),legacyHash=createHash("sha256").update(legacyBytes).digest("hex"),legacyPath="projects/uat-owner-project/files/legacy-fixture_fixture.txt";
await bucket.file(legacyPath).save(legacyBytes,{resumable:false,metadata:{contentType:"text/plain",metadata:{projectId:"uat-owner-project",uploaderUid:owner.uid,sha256:legacyHash,provenance:"Researcher Upload",firebaseStorageDownloadTokens:"00000000-0000-4000-8000-000000000021"}}});
await db.doc("projects/uat-owner-project/files/legacy-fixture").set({id:"legacy-fixture",projectId:"uat-owner-project",storagePath:legacyPath,sha256:legacyHash,sizeBytes:legacyBytes.length,uploadedByUid:owner.uid,downloadUrl:"https://example.invalid/?token=historical-fixture"});
for(const [projectId,uid,content] of [["uat-other-project",other.uid,"Other project synthetic legacy fixture"],["uat-review-project",owner.uid,"Reviewer scoped synthetic legacy fixture"]]){
 const bytes=Buffer.from(content),hash=createHash("sha256").update(bytes).digest("hex"),path="projects/"+projectId+"/files/legacy-fixture_fixture.txt";
 await bucket.file(path).save(bytes,{resumable:false,metadata:{contentType:"text/plain",metadata:{projectId,uploaderUid:uid,sha256:hash,provenance:"Researcher Upload"}}});
 await db.doc("projects/"+projectId+"/files/legacy-fixture").set({id:"legacy-fixture",projectId,storagePath:path,sha256:hash,sizeBytes:bytes.length,uploadedByUid:uid,accessMode:"Authenticated SDK"});
}
console.log("UAT seeded exactly two synthetic emulator accounts and five projects (including disposable integrity probe).");
let modelCalls=0,retrievalCalls=0,registryCalls=0,suggestionCalls=0;
const model="uat-fixture-local",provider:AiProvider={id:"gemini",generate:async request=>{modelCalls++;if(request.contents.includes('"maxResultsPerProvider":1'))return {text:"malformed synthetic fixture output",modelVersion:model,usage:{promptTokens:100,outputTokens:4,totalTokens:104}};const systematic=request.contents.includes("synthetic review screening");return {text:JSON.stringify({concepts:[{concept:systematic?"synthetic review screening":"crop irrigation",synonyms:systematic?["review process"]:["watering"]}],controlledVocabularySuggestions:[],inclusionConcepts:["experimental field"],exclusionConcepts:[],ambiguities:[]}),modelVersion:model,usage:{promptTokens:100,outputTokens:40,totalTokens:140}};}};
const budget=new InMemoryAiBudgetStore();
let genericCalls=0;
const genericModel="uat-numeric-loopback-fixture";
const localFixture=createHttpServer(async(req,res)=>{
 res.setHeader("Content-Type","application/json");
 if(req.method==="GET"&&req.url==="/health"){res.end(JSON.stringify({status:"healthy"}));return;}
 if(req.method!=="POST"||req.url!=="/v1/chat/completions"){res.statusCode=404;res.end("{}");return;}
 try{const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=JSON.parse(Buffer.concat(chunks).toString());const input=JSON.parse(body.messages[1].content);
 if(body.model!==genericModel||body.max_tokens!==1200||body.stream!==false||body.response_format?.type!=="json_object"||!["intake","methodology"].includes(input.kind)||!input.allowed)throw Error("Invalid exact local request.");
 genericCalls++;const candidate=input.kind==="intake"?{...input.allowed,proposals:input.allowed.proposals.slice(0,2)}:input.allowed;
 res.end(JSON.stringify({model:genericModel,choices:[{message:{content:JSON.stringify(candidate)},finish_reason:"stop"}],usage:{prompt_tokens:100,completion_tokens:30,total_tokens:130}}));
 }catch{res.statusCode=400;res.end(JSON.stringify({error:"Synthetic fixture request rejected."}));}
});
await new Promise<void>(resolve=>localFixture.listen(0,"127.0.0.1",resolve));
const localAddress=localFixture.address();if(!localAddress||typeof localAddress==="string"||localAddress.address!=="127.0.0.1")throw Error("Numeric loopback fixture required.");
const genericEndpoint="http://127.0.0.1:"+localAddress.port;
const server=await startServer({
 genericGateway:async req=>{if(req.body.requestKey==="uat-unavailable-local")throw Error("Local model Not Configured (synthetic fixture).");const p=new LocalGeneralLlmEndpointAdapter({providerId:"local-general-llm",capability:"General LLM",model:genericModel,endpoint:genericEndpoint});await p.checkHealth();if(p.getStatus().state!=="Healthy")throw Error("Local fixture unavailable.");const ledger=createGovernedAiLedger(req.projectAuth!.projectRef,(p,a)=>assertGenericConsent(p,a,req.body));return new AiGateway(createModelRouterFromEnv({TEHQIQ_OPENROUTER_ENABLED:"false"}),new Map([[p.id,p]]),new PrivacyAwareTaskRouter("Local-Only",[{providerId:p.id,location:"Local",available:true,models:{FAST:genericModel,MAIN:genericModel,REVIEW:genericModel}}]),new AiBudgetGuard({version:"uat-zero-cost-generic-fixture",effectiveAt:"2026-01-01",entries:[{provider:p.id,model:genericModel,inputUsdPerMillionTokens:0,outputUsdPerMillionTokens:0}]},{softLimitUsd:1,hardLimitUsd:1,maxProviderCallsPerRequest:1,maxAgentLoopIterations:5,minimumRemainingUsdByTier:{}},budget),ledger.record,undefined,undefined,undefined,ledger.begin,boundAgentRuntime({projectId:req.projectAuth!.projectId,actorUid:req.projectAuth!.actor.uid,actorEmail:req.projectAuth!.actor.email,role:req.projectAuth!.role},true));},
 searchGateway:async req=>new AiGateway(createModelRouterFromEnv({TEHQIQ_MODEL_FAST:model,TEHQIQ_MODEL_MAIN:model,TEHQIQ_MODEL_REVIEW:model,TEHQIQ_OPENROUTER_ENABLED:"false"}),new Map([["gemini",provider]]),new PrivacyAwareTaskRouter("Standard Cloud",[{providerId:"gemini",location:"Cloud",available:true,models:{FAST:model,MAIN:model,REVIEW:model}}]),new AiBudgetGuard({version:"uat-zero-cost-fixture",effectiveAt:"2026-01-01",entries:[{provider:"gemini",model,inputUsdPerMillionTokens:0,outputUsdPerMillionTokens:0}]},{softLimitUsd:1,hardLimitUsd:1,maxProviderCallsPerRequest:2,maxAgentLoopIterations:3,minimumRemainingUsdByTier:{}},budget),createGovernedAiLedger(req.projectAuth!.projectRef).record,undefined,undefined,undefined,createGovernedAiLedger(req.projectAuth!.projectRef,(p,a)=>assertPublicModelConsent(p,a,req.body)).begin,boundAgentRuntime({projectId:req.projectAuth!.projectId,actorUid:req.projectAuth!.actor.uid,actorEmail:req.projectAuth!.actor.email,role:req.projectAuth!.role},true)),
 qualitativeGateway:async req=>{const local="uat-local-suggestion-fixture",p:AiProvider={id:"local-general-llm",generate:async request=>{suggestionCalls++;if(!request.contents.includes("Synthetic supportive tool statement")||!request.contents.includes("Tool experience"))throw Error("Exact synthetic input missing.");return {text:JSON.stringify(String(request.config.systemInstruction).includes("tentative short theme")?{themes:[{label:"Fictional tool feedback",supportingPassageIds:["p1"],negativePassageIds:["p2"]}]}:{suggestions:[{passageId:"p1",codeId:"c1"},{passageId:"p2",codeId:"c1"}]}),modelVersion:local,usage:{promptTokens:100,outputTokens:20,totalTokens:120}};}};
 return new AiGateway(createModelRouterFromEnv({TEHQIQ_OPENROUTER_ENABLED:"false"}),new Map([[p.id,p]]),new PrivacyAwareTaskRouter("Local-Only",[{providerId:p.id,location:"Local",available:true,models:{FAST:local,MAIN:local,REVIEW:local}}]),new AiBudgetGuard({version:"uat-zero-cost-local-fixture",effectiveAt:"2026-01-01",entries:[{provider:p.id,model:local,inputUsdPerMillionTokens:0,outputUsdPerMillionTokens:0}]},{softLimitUsd:1,hardLimitUsd:1,maxProviderCallsPerRequest:2,maxAgentLoopIterations:3,minimumRemainingUsdByTier:{}},budget),createGovernedAiLedger(req.projectAuth!.projectRef).record,undefined,undefined,undefined,createGovernedAiLedger(req.projectAuth!.projectRef,(p,a)=>assertPublicModelConsent(p,a,req.body)).begin,boundAgentRuntime({projectId:req.projectAuth!.projectId,actorUid:req.projectAuth!.actor.uid,actorEmail:req.projectAuth!.actor.email,role:req.projectAuth!.role},true));},
 retrieval:{allowedTools:{Crossref:async syntax=>{retrievalCalls++;if(syntax.includes("synthetic review screening"))return {results:[{success:true,providerId:"crossref",providerName:"Crossref",providerRecordId:"review-one",doi:"10.1234/review-one",title:"Synthetic Review A",authors:["Fixture A"],year:2024,journalOrVenue:"Synthetic review journal",retrievedAt:new Date().toISOString(),identifiers:{doi:"10.1234/review-one"}},{success:true,providerId:"crossref",providerName:"Crossref",providerRecordId:"review-two",doi:"10.1234/review-two",title:"Synthetic Review B",authors:["Fixture B"],year:2025,journalOrVenue:"Synthetic review journal",retrievedAt:new Date().toISOString(),identifiers:{doi:"10.1234/review-two"}},{success:true,providerId:"crossref",providerName:"Crossref",providerRecordId:"review-four",doi:"10.1234/review-four",title:"Synthetic Review D",authors:["Fixture D"],year:2025,journalOrVenue:"Synthetic review journal",retrievedAt:new Date().toISOString(),identifiers:{doi:"10.1234/review-four"}}]};return {results:[{success:true,providerId:"crossref",providerName:"Crossref",providerRecordId:"uat-synthetic-fixture",doi:"10.1234/uat-fixture",title:"UAT synthetic irrigation fixture",authors:["Fixture, A."],year:2024,journalOrVenue:"Synthetic fixture journal",retrievedAt:new Date().toISOString(),identifiers:{doi:"10.1234/uat-fixture"}}]};},OpenAlex:async()=>{retrievalCalls++;return {results:[{success:true,providerId:"openalex",providerName:"OpenAlex",providerRecordId:"review-one-duplicate",doi:"10.1234/review-one",title:"Synthetic Review A",authors:["Fixture A"],year:2024,journalOrVenue:"Synthetic review journal",retrievedAt:new Date().toISOString(),identifiers:{doi:"10.1234/review-one"}},{success:true,providerId:"openalex",providerName:"OpenAlex",providerRecordId:"review-three",doi:"10.1234/review-three",title:"Synthetic Review C",authors:["Fixture C"],year:2025,journalOrVenue:"Synthetic review journal",retrievedAt:new Date().toISOString(),identifiers:{doi:"10.1234/review-three"}}]};}}},
 registryFetch:async url=>{registryCalls++;const doi=decodeURIComponent(String(url)).split("/works/")[1],review=doi?.match(/^10\.1234\/review-(one|two|three|four)$/)?.[1],letter=review==="one"?"A":review==="two"?"B":review==="three"?"C":"D";return new Response(JSON.stringify({message:{DOI:review?doi:"10.1234/uat-fixture",title:[review?"Synthetic Review "+letter:"UAT synthetic irrigation fixture"],author:[review?{family:"Fixture "+letter}:{family:"Fixture",given:"A."}],published:{"date-parts":[[review&&review!=="one"?2025:2024]]},"container-title":[review?"Synthetic review journal":"Synthetic fixture journal"],relation:{}, "update-to":[]}}),{status:200,headers:{"content-type":"application/json"}});},
});
try{
 const child=spawn("python",["scripts/uat-browser.py"],{stdio:"inherit",env:process.env});
 const code=await new Promise<number>((resolve,reject)=>{child.on("error",reject);child.on("exit",code=>resolve(code??1));});if(code!==0)throw Error("Browser UAT failed with "+code);
 if(process.env.TEHQIQ_UAT_CONCURRENCY_ONLY==="1"){if(modelCalls||retrievalCalls||registryCalls||suggestionCalls||genericCalls)throw Error("Focused concurrency test called a provider.");console.log("Focused concurrency-only: zero fixture or real provider calls.");}
 else {
 if(modelCalls!==5||retrievalCalls!==4||registryCalls!==4||suggestionCalls!==2||genericCalls!==4)throw Error(`Unexpected fixture provider counts model=${modelCalls} retrieval=${retrievalCalls} registry=${registryCalls} localSuggestion=${suggestionCalls} genericHttp=${genericCalls}`);
 const files=await db.collection("projects/uat-owner-project/privateFiles").get();
 if(files.size!==1)throw Error("Expected one real private file receipt.");
 const f=files.docs[0].data(),audit=await db.collection("projects/uat-owner-project/privateFileAudits").get();
 if(audit.size!==2||Object.keys(f).some(k=>/url|token/i.test(k)))throw Error("Private audit or metadata invalid.");
 const [meta]=await bucket.file(f.storagePath,{generation:f.generation}).getMetadata();
 if(Object.hasOwn(meta.metadata||{},"firebaseStorageDownloadTokens")||Object.hasOwn(meta,"downloadTokens"))throw Error("Emulator private object token detected.");
 console.log("Actual Admin GCS emulator object metadata without download-token field; two immutable private audits. Production target bucket not verified.");
 const legacyAudits=await db.collection("projects/uat-owner-project/legacyFileAudits").get();
 if(legacyAudits.size!==3||legacyAudits.docs.some(d=>Object.keys(d.data()).some(k=>/url|path|generation/i.test(k))))throw Error("Legacy safe access audit mismatch.");
 const [legacyMeta]=await bucket.file(legacyPath).getMetadata();
 console.log("Synthetic historical bearer-token metadata field present:",Object.hasOwn(legacyMeta.metadata||{},"firebaseStorageDownloadTokens"));
 // Clean only this synthetic fixture's deliberately seeded historical bearer field.
 // This tests emulator behavior, never an actual target bucket or historical user token.
 const legacyUrl="http://127.0.0.1:9199/v0/b/demo-tehqiq.appspot.com/o/"+encodeURIComponent(legacyPath)+"?alt=media&token=00000000-0000-4000-8000-000000000021";
 const before=await fetch(legacyUrl);await before.arrayBuffer();
 if(before.status!==200)throw Error("Synthetic historical bearer bypass was not reproduced.");
 await bucket.file(legacyPath).setMetadata({metadata:{...legacyMeta.metadata,firebaseStorageDownloadTokens:null} as any});
 const after=await fetch(legacyUrl);await after.arrayBuffer();
 const [postMeta]=await bucket.file(legacyPath).getMetadata(),[postBytes]=await bucket.file(legacyPath).download();
 if(!postBytes.equals(legacyBytes)||postMeta.generation!==legacyMeta.generation)throw Error("Synthetic token lifecycle unexpectedly changed file bytes/generation.");
 console.log("Synthetic historical bearer lifecycle before/after metadata removal:",before.status,after.status,"; original bytes/generation preserved. Actual target Firebase bucket remains unverified.");


 const ingestions=await db.collection("projects/uat-owner-project/documentIngestionReceipts").get();
 if(ingestions.size!==17)throw Error("Expected exactly seventeen durable document intake previews, got "+ingestions.size);
 const ingestionStatuses=new Set<string>(),ingestionCategories=new Set<string>();
 for(const doc of ingestions.docs){const {receiptDigest,...v}=doc.data();if(v.jobId!==doc.id||v.projectId!=="uat-owner-project"||v.createdByUid!==owner.uid||v.sourceBytesPersisted!==false||v.approved!==false||v.immutable!==true||digestWorkflowPayload(v)!==receiptDigest||Object.keys(v).some(k=>/filename|content|rows|blockText|base64|url|token/i.test(k)))throw Error("Invalid document ingestion metadata receipt");ingestionStatuses.add(v.status);ingestionCategories.add(v.formatCategory);}
 if(ingestionStatuses.size!==4||ingestionCategories.size!==13)throw Error("Missing document route categories/statuses");
 console.log("Actual seventeen immutable document ingestion metadata receipts independently verified, 13 categories, four terminal statuses, no source bytes persisted.");
 const auditActions=new Map<string,Set<string>>();let auditCount=0;const genericDispositions=new Set<string>();
 for(const projectDoc of (await db.collection("projects").get()).docs){
  const events=await projectDoc.ref.collection("trustedOperationAudits").get(),actions=new Set<string>();auditActions.set(projectDoc.id,actions);
  for(const doc of events.docs){const {eventDigest,...event}=doc.data();
   if(eventDigest!==digestWorkflowPayload(event)||event.id!==doc.id||event.projectId!==projectDoc.id||!event.actor?.uid||!event.actor?.email||!event.actor?.role||!event.timestamp||!event.rationale||!event.entityId||!event.immutable||!event.trustedServerCreated||event.publicationReady!==false||!Array.isArray(event.before)||!Array.isArray(event.after)||!event.after.length||!Array.isArray(event.evidenceIds))throw Error("Invalid immutable operation audit: "+projectDoc.id+" "+doc.id);
   if(event.before.some((x:any)=>!x.receiptPath||x.state!==null&&!x.state?.digest)||event.after.some((x:any)=>!x.receiptPath||!x.state?.digest))throw Error("Missing exact before/after audit binding.");
   if(event.generationOnly&&(!event.exportResultDigest||event.after.at(-1)?.state?.digest!==event.exportResultDigest))throw Error("Missing exact standalone export generation binding.");
   actions.add(event.action);auditCount++;if(event.route==="ai-proposals/decide")genericDispositions.add(event.action);
  }
 }
 const must=(project:string,required:string[])=>{const actual=auditActions.get(project);for(const action of required)if(!actual?.has(action))throw Error("Missing actual audit action "+project+" "+action);};
 must("uat-owner-project",["ROLE_CHANGED","SEARCH_PLAN_APPROVED","SOURCE_VERIFICATION_CHANGED","CLAIM_VERIFICATION_CHANGED","DATASET_AND_ANALYSIS_PLAN_APPROVED","ANALYSIS_REVIEWED","ANALYSIS_APPROVED_FOR_DRAFT","ARTIFACT_REVIEWED","AUTHOR_SIGNED_OFF_REVIEW_ONLY","AUTHOR_ETHICS_DECLARATIONS_RECORDED","EXPORT_RECORDED"]);
 must("uat-other-project",["QUALITATIVE_INPUT_APPROVED","QUALITATIVE_REVIEWED","QUALITATIVE_INPUT_REVOKED","AI_ARTIFACT_DISPOSITIONED","SPECIALIST_REVIEW_RECORDED","EXPORT_RECORDED"]);
 must("uat-review-project",["SYSTEMATIC_COHORT_CREATED","SYSTEMATIC_TITLE_SCREENED","SYSTEMATIC_FULLTEXT_PREPARED","SYSTEMATIC_FULLTEXT_SCREENED","SYSTEMATIC_GAP_REVIEWED","ARTIFACT_REVIEWED","EXPORT_RECORDED"]);
 if(!genericDispositions.has("AI_ARTIFACT_DISPOSITIONED"))throw Error("Missing actual generic AI disposition audit.");
 const qThemeDecisions=await db.collection("projects/uat-other-project/aiGatewayDispositions").get();const themeDisposition=qThemeDecisions.docs.map(d=>d.data()).find(d=>d.record?.domain==="qualitative-theme");if(!themeDisposition||themeDisposition.immutable!==true||themeDisposition.record.scientificApproval!==false||themeDisposition.receiptDigest!==digestWorkflowPayload(themeDisposition.record))throw Error("Actual exact immutable theme ledger disposition missing.");
 console.log("Actual immutable synthetic theme proposal disposition independently verified, no scientific approval.");
 const actualTransitions=await db.collection("projects/uat-owner-project/stateTransitions").get();
 for(const kind of ["GOVERNED_SOURCE_VERIFIED","GOVERNED_CLAIM_VERIFIED","GOVERNED_PASSAGE_VERIFIED"]){const record=actualTransitions.docs.find(d=>d.data().transitionType===kind)?.data();if(!record||!record.immutable||!record.trustedServerCreated||record.actorUid!==owner.uid||!record.entityId||!record.reason||!Array.isArray(record.evidenceRecordIds)||! /^[a-f0-9]{64}$/.test(record.beforeHash||"")||! /^[a-f0-9]{64}$/.test(record.afterHash||"")||record.beforeHash===record.afterHash)throw Error("Missing immutable authoritative transition lineage: "+kind);}
 console.log("Actual source, passage and claim state-transition records independently checked; other current approvals use exact authoritative receipts and immutable operation audits. Final lock/official ethics/submission remain disabled.");
 console.log("Actual persisted operation audit events:",auditCount,"; verified all three research-family and generic AI action categories, receipt digests, actors and scope.");
 console.log(`UAT verified exact fixture calls: model=${modelCalls}, retrieval=${retrievalCalls}, registry=${registryCalls}, localSuggestion=${suggestionCalls} genericHttp=${genericCalls}; no real provider requests.`);
 }
}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await new Promise<void>(resolve=>localFixture.close(()=>resolve()));await db.terminate();await deleteApp(app);}
// The test-only launcher owns its process; do not leave Vite/SDK background handles running.
process.exit(0);
