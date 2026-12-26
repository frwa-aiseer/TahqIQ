import type { ApprovedSearchPlan, SearchConcept, SearchProvider } from '../types';
import { createSearchExecution } from './searchExecution';
import { validateLiteratureRetrievalRequest, validateSearchExecutionRequest } from '../server/apiSchemas';

export interface SearchFramework {
  kind: 'PICO' | 'PEO' | 'SPIDER' | 'Other';
  fields: Record<string, string>;
}
export interface SearchStrategyAgentInput {
  projectId: string;
  researchQuestion: string;
  field: string;
  studyType: string;
  framework?: SearchFramework;
  existingKeywords: string[];
  providers: SearchProvider[];
  filters: ApprovedSearchPlan['filters'];
}
export interface SearchStrategyCandidate {
  concepts: SearchConcept[];
  controlledVocabularySuggestions: { scheme: string; term: string }[];
  inclusionConcepts: string[];
  exclusionConcepts: string[];
  ambiguities: string[];
}
export interface SearchStrategyTool {
  propose(input: SearchStrategyAgentInput): Promise<unknown>;
  attribution: { provider: string; model: string; promptVersion: string };
}
export interface SearchStrategyProposal extends Omit<SearchStrategyCandidate, 'controlledVocabularySuggestions'> {
  proposalId: string;
  projectId: string;
  input: SearchStrategyAgentInput;
  context: string;
  status: 'AI Suggested';
  reviewState: 'Needs Researcher Review';
  providerSyntax: ApprovedSearchPlan['providerSyntax'];
  controlledVocabularySuggestions: (SearchStrategyCandidate['controlledVocabularySuggestions'][number] & { verification: 'Unverified suggestion' })[];
  generatedAt: string;
  generator: SearchStrategyTool['attribution'];
  gatewayBinding?: {traceId:string;artifactId:string;eventId:string;artifactDigest:string};
  warnings: string[];
  executionPerformed: false;
  createdSourceIds: [];
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every(k => keys.includes(k));
const bounded = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const strings = (v: unknown, maxCount: number, maxLength = 300): string[] => {
  if (!Array.isArray(v) || v.length > maxCount || !v.every(x => bounded(x, maxLength))) throw new Error('Invalid or unbounded string list.');
  return [...new Set(v.map(x => x.trim()))];
};
function inputSchema(v: unknown, projectId: string): SearchStrategyAgentInput {
  if (!object(v) || !only(v, ['projectId','researchQuestion','field','studyType','framework','existingKeywords','providers','filters']) || v.projectId !== projectId || !bounded(projectId, 200) || !bounded(v.researchQuestion, 2000) || !bounded(v.field, 300) || !bounded(v.studyType, 300)) throw new Error('A bounded research question, field, study type and exact project scope are required.');
  const keywords = strings(v.existingKeywords, 60);
  let framework: SearchFramework | undefined;
  if (v.framework !== undefined) {
    const f = v.framework;
    if (!object(f) || !only(f, ['kind','fields']) || !['PICO','PEO','SPIDER','Other'].includes(f.kind as string) || !object(f.fields) || Object.keys(f.fields).length > 10 || !Object.entries(f.fields).every(([k, x]) => bounded(k, 100) && bounded(x, 300))) throw new Error('Framework fields are malformed or unbounded.');
    framework = { kind: f.kind as SearchFramework['kind'], fields: Object.fromEntries(Object.entries(f.fields).map(([k,x])=>[k, (x as string).trim()])) };
  }
  // Reuse the existing search contract, without invoking execution or providers.
  const validation = validateSearchExecutionRequest({ projectId, context: v.researchQuestion, concepts: [{ concept: 'schema-check', synonyms: [] }], providers: v.providers, filters: v.filters }, projectId);
  if (!validation.valid) throw new Error(validation.errors.join('; '));
  return { projectId, researchQuestion: v.researchQuestion.trim(), field: v.field.trim(), studyType: v.studyType.trim(), ...(framework ? {framework} : {}), existingKeywords: keywords, providers: [...validation.value.providers], filters: structuredClone(validation.value.filters) };
}
export function validateSearchStrategyCandidate(v: unknown): SearchStrategyCandidate {
  if (!object(v) || !only(v, ['concepts','controlledVocabularySuggestions','inclusionConcepts','exclusionConcepts','ambiguities']) || !Array.isArray(v.concepts) || v.concepts.length < 1 || v.concepts.length > 20 || !Array.isArray(v.controlledVocabularySuggestions) || v.controlledVocabularySuggestions.length > 40) throw new Error('Malformed search proposal; concepts and vocabulary suggestions are required.');
  const concepts = v.concepts.map(c => {
    if (!object(c) || !only(c,['concept','synonyms']) || !bounded(c.concept,300)) throw new Error('Malformed concept.');
    return { concept: c.concept.trim(), synonyms: strings(c.synonyms,30).filter(s => s.toLowerCase() !== (c.concept as string).trim().toLowerCase()) };
  });
  if (new Set(concepts.map(c=>c.concept.toLowerCase())).size !== concepts.length) throw new Error('Duplicate concept groups are not permitted.');
  const vocabulary = v.controlledVocabularySuggestions.map(x => {
    if (!object(x) || !only(x,['scheme','term']) || !bounded(x.scheme,100) || !bounded(x.term,300)) throw new Error('Malformed controlled-vocabulary suggestion.');
    return { scheme: x.scheme.trim(), term: x.term.trim() };
  });
  return { concepts, controlledVocabularySuggestions: vocabulary, inclusionConcepts: strings(v.inclusionConcepts,30), exclusionConcepts: strings(v.exclusionConcepts,30), ambiguities: strings(v.ambiguities,30,1000) };
}
export async function runSearchStrategyAgent(projectId: string, input: unknown, tool: SearchStrategyTool, now = () => new Date().toISOString()): Promise<SearchStrategyProposal> {
  const validated = inputSchema(input, projectId);
  if (!tool || !object(tool.attribution) || !bounded(tool.attribution.provider,200) || !bounded(tool.attribution.model,200) || !bounded(tool.attribution.promptVersion,200)) throw new Error('An attributable proposal-only strategy tool is required.');
  const candidate = validateSearchStrategyCandidate(await tool.propose(structuredClone(validated)));
  const generatedAt = now();
  const design = createSearchExecution({ projectId, context: validated.researchQuestion, concepts: candidate.concepts, providers: validated.providers, filters: validated.filters },generatedAt);
  if (Object.values(design.providerSyntax).some(s=>!bounded(s,10000))) throw new Error('Compiled provider query is empty or out of bounds.');
  return { ...candidate, proposalId: `strategy-${generatedAt.replace(/[^0-9]/g,'')}`, projectId, input: validated, context: design.context,
    status: 'AI Suggested', reviewState: 'Needs Researcher Review', providerSyntax: design.providerSyntax,
    controlledVocabularySuggestions: candidate.controlledVocabularySuggestions.map(x=>({...x, verification:'Unverified suggestion'})), generatedAt, generator: {...tool.attribution},
    warnings: [...(candidate.concepts.length>4?['Recall risk: more than four concept groups are joined with AND. Consider a broader separate search; alternative outcomes and comparators usually belong in screening.']:[]), 'Search syntax is proposed, not executed or independently validated by a provider.', 'Controlled vocabulary must be checked in the relevant thesaurus; suggestions are not automatically applied.', 'Inclusion and exclusion concepts are screening proposals, not enforced provider filters. Review them before retrieval and screening.'], executionPerformed: false, createdSourceIds: [] };
}
export function approveSearchStrategyProposal(projectId: string, proposal: SearchStrategyProposal, actor: { uid: string; email: string }, review: { confirmedReviewed: boolean; rationale: string }, now = () => new Date().toISOString()): ApprovedSearchPlan {
  if (!proposal || proposal.projectId !== projectId || proposal.status !== 'AI Suggested' || proposal.reviewState !== 'Needs Researcher Review' || proposal.executionPerformed !== false || !Array.isArray(proposal.createdSourceIds) || proposal.createdSourceIds.length || !review?.confirmedReviewed || !bounded(review.rationale,2000) || review.rationale.trim().length < 5 || !bounded(actor?.uid,200) || !bounded(actor?.email,320) || !actor.email.includes('@') || !bounded(proposal.proposalId,180)) throw new Error('A review-pending proposal, explicit project-scoped human review, actor and rationale are required.');
  const input = inputSchema(proposal.input, projectId);
  const candidate = validateSearchStrategyCandidate({ concepts: proposal.concepts, controlledVocabularySuggestions: proposal.controlledVocabularySuggestions.map(({scheme,term})=>({scheme,term})), inclusionConcepts: proposal.inclusionConcepts, exclusionConcepts: proposal.exclusionConcepts, ambiguities: proposal.ambiguities });
  const design = createSearchExecution({ projectId, context: input.researchQuestion, concepts: candidate.concepts, providers: input.providers, filters: input.filters }, proposal.generatedAt);
  if (proposal.context !== design.context || !object(proposal.providerSyntax) || Object.keys(proposal.providerSyntax).length !== design.providers.length || design.providers.some(p=>proposal.providerSyntax[p] !== design.providerSyntax[p])) throw new Error('Proposal syntax or context was changed; regenerate and review the proposal.');
  const plan: ApprovedSearchPlan = { planId: `approved-${proposal.proposalId}`, projectId, context: design.context, concepts: design.concepts, providerSyntax: design.providerSyntax, providers: design.providers, filters: structuredClone(design.filters), approval: { researcherUid: actor.uid.trim(), researcherEmail: actor.email.trim(), approvedAt: now(), rationale: review.rationale.trim() } };
  const validation = validateLiteratureRetrievalRequest({plan}, projectId);
  if (!validation.valid) throw new Error(validation.errors.join('; '));
  return validation.value;
}
