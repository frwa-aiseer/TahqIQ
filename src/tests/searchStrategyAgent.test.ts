import { describe, expect, it, vi } from 'vitest';
import { approveSearchStrategyProposal, runSearchStrategyAgent, validateSearchStrategyCandidate, type SearchStrategyAgentInput } from '../lib/searchStrategyAgent';
import { validateLiteratureRetrievalRequest } from '../server/apiSchemas';
import { runLiteratureRetrievalAgent } from '../lib/literatureRetrievalAgent';
const now = () => '2026-12-24T00:00:00.000Z';
const input: SearchStrategyAgentInput = { projectId:'synthetic-p1', researchQuestion:'How does synthetic training affect balance?', field:'Rehabilitation', studyType:'Systematic review', framework:{kind:'PICO',fields:{population:'Adults',intervention:'Synthetic training',outcome:'Balance'}}, existingKeywords:['balance'], providers:['PubMed','Crossref','arXiv'], filters:{maxResultsPerProvider:5} };
const fixture = { concepts:[{concept:'balance',synonyms:['postural control']},{concept:'training',synonyms:['exercise']}], controlledVocabularySuggestions:[{scheme:'MeSH',term:'Postural Balance'}], inclusionConcepts:['Adults'], exclusionConcepts:['Animal studies'], ambiguities:['Clarify intervention duration'] };
const makeTool = (value: unknown = fixture) => ({propose:vi.fn().mockResolvedValue(value),attribution:{provider:'fixture',model:'synthetic',promptVersion:'test-1'}});
const actor = {uid:'synthetic-uid',email:'researcher@example.invalid'};
const review = {confirmedReviewed:true,rationale:'Reviewed each concept and proposed syntax.'};

describe('TQ-VSC-025 search strategy proposal and review',()=>{
  it('returns structured provider proposals; no search or bibliography is executed',async()=>{
    const fetchMock=vi.fn(); vi.stubGlobal('fetch',fetchMock);
    try {
      const tool=makeTool(); const proposal=await runSearchStrategyAgent(input.projectId,input,tool,now);
      expect(tool.propose).toHaveBeenCalledOnce(); expect(tool.propose).toHaveBeenCalledWith(input);
      expect(proposal).toMatchObject({status:'AI Suggested',reviewState:'Needs Researcher Review',executionPerformed:false,createdSourceIds:[], inclusionConcepts:['Adults'],exclusionConcepts:['Animal studies'],ambiguities:fixture.ambiguities});
      expect(proposal.controlledVocabularySuggestions[0].verification).toBe('Unverified suggestion');
      expect(proposal.providerSyntax.PubMed).toContain('AND'); expect(proposal.providerSyntax.Crossref).toContain('query.bibliographic='); expect(proposal.providerSyntax.arXiv).toContain('all:');
      expect(proposal.providerSyntax.PubMed).not.toContain('Animal studies'); expect(proposal).not.toHaveProperty('approval'); expect(proposal).not.toHaveProperty('records'); expect(fetchMock).not.toHaveBeenCalled();
    } finally {vi.unstubAllGlobals();}
  });
  it('rejects wrong project, unsupported provider and malformed framework before the tool runs',async()=>{
    const tool=makeTool();
    await expect(runSearchStrategyAgent('other',input,tool,now)).rejects.toThrow(/project scope/);
    await expect(runSearchStrategyAgent(input.projectId,{...input,providers:['Fake']},tool,now)).rejects.toThrow();
    await expect(runSearchStrategyAgent(input.projectId,{...input,framework:{kind:'PICO',fields:{a:42}}},tool,now)).rejects.toThrow();
    expect(tool.propose).not.toHaveBeenCalled();
  });
  it('rejects fabricated retrieval/approval fields and malformed candidate lists',async()=>{
    expect(()=>validateSearchStrategyCandidate({...fixture,papers:[{doi:'fake'}]})).toThrow();
    expect(()=>validateSearchStrategyCandidate({...fixture,approval:{}})).toThrow();
    expect(()=>validateSearchStrategyCandidate({...fixture,concepts:[{concept:'balance',synonyms:[42]}]})).toThrow();
    await expect(runSearchStrategyAgent(input.projectId,input,makeTool({...fixture,controlledVocabularySuggestions:[{scheme:'MeSH',term:'test',verified:true}]}),now)).rejects.toThrow();
  });
  it('requires explicit attributable review and exact project; rejects altered query syntax',async()=>{
    const proposal=await runSearchStrategyAgent(input.projectId,input,makeTool(),now);
    expect(()=>approveSearchStrategyProposal(input.projectId,proposal,actor,{...review,confirmedReviewed:false},now)).toThrow();
    expect(()=>approveSearchStrategyProposal('other',proposal,actor,review,now)).toThrow();
    expect(()=>approveSearchStrategyProposal(input.projectId,proposal,{uid:'',email:''},review,now)).toThrow();
    expect(()=>approveSearchStrategyProposal(input.projectId,{...proposal,providerSyntax:{...proposal.providerSyntax,PubMed:'tampered'}},actor,review,now)).toThrow(/changed/);
    const approved=approveSearchStrategyProposal(input.projectId,proposal,actor,review,now);
    expect(validateLiteratureRetrievalRequest({plan:approved},input.projectId).valid).toBe(true);
    expect(approved.approval).toEqual({researcherUid:actor.uid,researcherEmail:actor.email,rationale:review.rationale,approvedAt:now()});
    expect(approved.providerSyntax).toEqual(proposal.providerSyntax); expect(proposal.reviewState).toBe('Needs Researcher Review');
  });
  it('feeds the existing retrieval agent only after approval, using fixture-only tools',async()=>{
    const proposal=await runSearchStrategyAgent(input.projectId,input,makeTool(),now);
    const mock=vi.fn().mockResolvedValue({results:[]});
    const result=await runLiteratureRetrievalAgent(input.projectId,proposal as any,{allowedTools:{PubMed:mock},now});
    expect(result.status).toBe('Failed'); expect(mock).not.toHaveBeenCalled();
    const plan=approveSearchStrategyProposal(input.projectId,proposal,actor,review,now);
    const run=await runLiteratureRetrievalAgent(input.projectId,plan,{allowedTools:{PubMed:mock,Crossref:mock,arXiv:mock},now});
    expect(run.status).toBe('Completed'); expect(mock).toHaveBeenCalledTimes(3); expect(run.records).toEqual([]); expect(run.createdSourceIds).toEqual([]);
  });
});
