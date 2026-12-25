import {agentRegistry,type AgentId} from "./agentRegistry";
import type {AiGatewayRequest} from "./aiGateway";
import {METHODOLOGY_FIELD_KEYS} from "../lib/methodologyWorkspace";

type ModelBinding={schema:string;prompt:string;fields:readonly string[];artifacts:readonly string[];providers:readonly string[];raw:boolean};
type Runtime={status:"Model proposal — configured provider required"|"Fixture-tested model proposal — production unavailable"|"Scoped deterministic route"|"Agent unavailable";route:string|null;note:string;model?:ModelBinding};
const local=["local-general-llm"];
const search=["gemini","openrouter","local-general-llm"];
const generic="governed-generic-local-v1";
const model=(schema:string,prompt:string,fields:readonly string[],artifacts:readonly string[],providers:readonly string[],raw=false):ModelBinding=>({schema,prompt,fields,artifacts,providers,raw});
const available=(route:string,note:string,m:ModelBinding,fixtureOnly=false):Runtime=>({status:fixtureOnly?"Fixture-tested model proposal — production unavailable":"Model proposal — configured provider required",route,note,model:m});
const manual=(note:string):Runtime=>({status:"Agent unavailable",route:null,note});
const deterministic=(route:string,note:string):Runtime=>({status:"Scoped deterministic route",route,note});
const table:Record<AgentId,Runtime>={
 "research-intake":available("ai-proposals/generate","Public saved planning inputs; exact human adoption edits note only.",model("intake-bounded-v1",generic,["summary","proposals","missingInformationFlags","evidenceIds"],["researchDescription","statedClassification"],local)),
 "outlet-matching":manual("Manual outlet selection and bounded catalogue tools exist; autonomous verified matching contract unavailable."),
 "search-planning":available("agents/literature-retrieval/propose","Exact approved Public question and provider consent; deterministic query compiler and explicit plan approval.",model("SearchStrategyCandidate-v1","search-planning-r01c-v1",["concepts","controlledVocabularySuggestions","inclusionConcepts","exclusionConcepts","ambiguities"],["approvedResearchQuestion","searchConstraints"],search)),
 "literature-retrieval":deterministic("agents/literature-retrieval","Exact approved plan; actual provider configuration required; separate disposition and import."),
 "screening":deterministic("agents/literature-retrieval/screening-prepare","Exact reviewed imported Public title cohort and separately owner-confirmed saved criteria; literal metadata-only proposals, no automatic decisions. Independent systematic screening unchanged."),
 "evidence-extraction":deterministic("agents/literature-retrieval/extraction-prepare","Verified imported sources, lawful indexed exact chunks and owner-confirmed question/literal criteria, whole-passage candidate extraction only. Human relevance and evidence approval separate."),
 "literature-synthesis":deterministic("agents/literature-retrieval/synthesis-prepare","Current exact human-approved claim/evidence relationship table; separately reviewed, no independent scientific inference or claim mutation."),
 "contradiction-detection":manual("Explicit researcher conflict disposition exists; no automatic truth adjudication."),
 "research-gap":manual("Human systematic research-gap recording exists; no novel finding inferred."),
 "question-hypothesis":manual("Human approved question workflow exists; no autonomous hypothesis proposal."),
 "methodology-design":available("ai-proposals/generate","Bounded saved Public facts only; human adoption of reported planned fields, not actual performed Methods.",model("methodology-bounded-v1",generic,METHODOLOGY_FIELD_KEYS,["researcherFacts"],local)),
 "analysis-planning":manual("Governed approved local analysis plans exist; no autonomous recommendations or execution by agent."),
 "qualitative-code-suggestion":available("qualitative/suggest","Synthetic Public exact IDs only; no automatic coding; production provider intentionally unavailable.",model("QualitativeCodeCandidates-v1","qualitative-code-suggestion-v1",["suggestions"],["approvedSyntheticCorpus","approvedCodebook"],local,true),true),
 "qualitative-theme-suggestion":available("qualitative/theme-suggest","Synthetic Public theme candidate and exact support/negative IDs only; owner adjudication and manual coding; production model unavailable.",model("QualitativeThemeCandidates-v1","qualitative-theme-suggestion-v1",["themes"],["approvedSyntheticCorpus","approvedCodebook"],local,true),true),
 "results-interpretation-writing":manual("Exact reviewed quantitative/qualitative Results drafting is deterministic; no autonomous interpretation or statistics."),
 "section-writer":available("manuscript/local-writer-generate","Local model orders only bounded exact approved literature claims; trusted assembler preserves every word and citation. Separate human disposition; Discussion, Conclusion and Abstract select exact reviewed source excerpts against owner-selected current context; Methods structural review copy available; freeform drafting unavailable.",model("local-claim-permutation-v1","local-exact-claim-arrangement-v1",["orderedClaimKeys"],["approvedProjectFacts"],local)),
 "peer-review":available("publication/specialist-model-generate","Configured local model can prioritize six exact package-bound checklist IDs, or separately select current category-specific evidence-bound issue IDs; no independent scientific approval.",model("specialist-priority-v1","specialist-priority-v1",["priorityCheckIds"],["manuscriptSections"],local)),
 "compliance":deterministic("publication/submission-preflight","Current five category preflight only; unknown official verification holds final submission."),
 "integrity-review":deterministic("publication/submission-preflight","Scoped current provenance and review gates; whole historical AI completeness unknown."),
 "manuscript-editor":available("publication/editorial-critic-generate","Configured local model prioritizes exact review-check IDs or selects bounded neutral structural signposts on reviewed Welch Results. No scientific claim rewrite or approval.",model("editorial-priority-v1","editorial-priority-v2",["priorityCheckIds"],["approvedManuscriptSection"],local)),
 "export":manual("Review-only formats available through publication/formats; final submission-ready export contract disabled."),
};
const ids=agentRegistry.list().map(c=>c.id);
if(ids.length!==Object.keys(table).length||ids.some(id=>!table[id]))throw Error("Incomplete runtime agent registry.");
export function listAgentRuntime(){return ids.map(id=>{const c=agentRegistry.get(id)!,r=table[id];return {id,status:r.status,route:r.route,note:r.note,role:r.model?"Owner":null,...(id==="section-writer"?{additionalModelContract:{schema:"local-discussion-key-v1",prompt:"local-discussion-framing-v1",requiredFields:["selectedIntroductionKey"],inputArtifacts:["approvedProjectFacts"]},additionalDownstreamContracts:[{schema:"local-methods-structure-v1",prompt:"local-methods-structure-v1",requiredFields:["actionIds"],inputArtifacts:["approvedProjectFacts"]},{schema:"local-conclusion-key-v1",prompt:"local-conclusion-framing-v1",requiredFields:["selectedDiscussionKey"],inputArtifacts:["approvedProjectFacts"]},{schema:"local-abstract-key-v1",prompt:"local-abstract-framing-v1",requiredFields:["selectedIntroductionKey"],inputArtifacts:["approvedProjectFacts"]}]}:{}),...(id==="peer-review"?{additionalModelContract:{schema:"specialist-category-v1",prompt:"specialist-category-v1",requiredFields:["issueIds"],inputArtifacts:["manuscriptSections"]}}:{}),...(id==="manuscript-editor"?{additionalModelContract:{schema:"editorial-structure-v1",prompt:"editorial-structure-v1",requiredFields:["actionIds"],inputArtifacts:["approvedManuscriptSection"]}}:{}),proposalOnly:true,automaticNextAgent:null,scientificApproval:false,modelContract:r.model?{schema:r.model.schema,prompt:r.model.prompt,requiredFields:[...r.model.fields],inputArtifacts:[...r.model.artifacts]}:null,declaredContract:c.outputSchema.id};});}
const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&new Set(a).size===a.length&&a.every(v=>b.includes(v));
export type RuntimeGuard=(r:AiGatewayRequest<unknown>)=>string|null;
/** Bound to authenticated server route actor, not client agent ID/role, to prevent legacy generic invocation. */
export function boundAgentRuntime(auth:{projectId:string;actorUid:string;actorEmail:string|null;role:string},allowFixtureOnly=false):RuntimeGuard{
 return r=>{
  const entry=table[r.agentId],m=r.agentId==="section-writer"&&r.responseSchemaId==="local-methods-structure-v1"?model("local-methods-structure-v1","local-methods-structure-v1",["actionIds"],["approvedProjectFacts"],local):r.agentId==="section-writer"&&r.responseSchemaId==="local-conclusion-key-v1"?model("local-conclusion-key-v1","local-conclusion-framing-v1",["selectedDiscussionKey"],["approvedProjectFacts"],local):r.agentId==="section-writer"&&r.responseSchemaId==="local-abstract-key-v1"?model("local-abstract-key-v1","local-abstract-framing-v1",["selectedIntroductionKey"],["approvedProjectFacts"],local):r.agentId==="section-writer"&&r.responseSchemaId==="local-discussion-key-v1"?model("local-discussion-key-v1","local-discussion-framing-v1",["selectedIntroductionKey"],["approvedProjectFacts"],local):r.agentId==="peer-review"&&r.responseSchemaId==="specialist-category-v1"?model("specialist-category-v1","specialist-category-v1",["issueIds"],["manuscriptSections"],local):r.agentId==="manuscript-editor"&&r.responseSchemaId==="editorial-structure-v1"?model("editorial-structure-v1","editorial-structure-v1",["actionIds"],["approvedManuscriptSection"],local):entry?.model;
  if(!m||(!allowFixtureOnly&&entry.status==="Fixture-tested model proposal — production unavailable"))return "Registered language-agent execution is unavailable.";
  if(r.projectId!==auth.projectId||r.actor.uid!==auth.actorUid||r.actor.email!==auth.actorEmail||r.actor.role!==auth.role||auth.role!=="Owner")return "Authenticated owner and exact project required.";
  if(r.responseSchemaId!==m.schema||r.promptVersion!==m.prompt||r.taskMode&&r.taskMode!=="Structured Output"||r.controlledTools?.length)return "Exact mounted proposal schema/prompt and no callable tool required.";
  const schema=r.responseSchema as {type?:string;required?:string[];properties?:Record<string,unknown>};
  if(schema?.type?.toLowerCase()!=="object"||!Array.isArray(schema.required)||!schema.properties||!same(schema.required,m.fields)||!same(Object.keys(schema.properties),m.fields))return "Exact mounted response field schema required.";
  if(!same(r.inputArtifacts.map(a=>a.type),m.artifacts))return "Exact mounted input artifact types required.";
  if(r.privacy.sensitivity!=="Public"||r.privacy.includesRawUploads!==m.raw||!same(r.privacy.permittedProviders,m.providers))return "Exact mounted Public privacy/provider gate required.";
  return null;
 };
}
