import {OperationFeedback} from "../OperationFeedback";
import {readOperationResponse,safeOperationMessage,type OperationState} from "../../lib/operationState";
import React, { useMemo, useState } from "react";
import { CheckCircle2, Database, Download, Loader2, Play, Search, Settings2 } from "lucide-react";
import type { SearchConcept, SearchExecution, SearchExecutionSource, SearchProvider } from "../../types";
import { createSearchExecution,manualSearchOutcome } from "../../lib/searchExecution";
import { authenticatedProjectFetch } from "../../lib/authenticatedFetch";

interface SearchPlannerViewProps {
  projectId: string;
  executions: SearchExecution[];
  sealed?: boolean;
  onSaveExecution: (execution: SearchExecution) => void;
  onImportSources: (execution: SearchExecution, sources: SearchExecutionSource[]) => void;
}

const PROVIDERS: SearchProvider[] = ["PubMed", "Crossref", "OpenAlex", "Europe PMC", "arXiv", "DOAJ"];

function parseConcepts(value: string): SearchConcept[] {
  return value.split("\n").map((line) => {
    const [concept = "", synonyms = ""] = line.split(":", 2);
    return { concept: concept.trim(), synonyms: synonyms.split(",").map((term) => term.trim()).filter(Boolean) };
  }).filter((item) => item.concept);
}

export const SearchPlannerView: React.FC<SearchPlannerViewProps> = ({ projectId, executions, sealed = false, onSaveExecution, onImportSources }) => {
  const [context, setContext] = useState("");
  const [conceptText, setConceptText] = useState("");
  const [providers, setProviders] = useState<SearchProvider[]>(["PubMed"]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [maxResults, setMaxResults] = useState(10);
  const [draft, setDraft] = useState<SearchExecution | null>(null);
  const [isExecuting, setIsExecuting] = useState(false);
  const [confirmedPublicExternalSearch, setConfirmedPublicExternalSearch] = useState(false);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure,setFailure]=useState("");const [noticeState,setNoticeState]=useState<OperationState>("Pending");

  const activeExecution = draft || executions[0] || null;
  const concepts = useMemo(() => parseConcepts(conceptText), [conceptText]);

  const designSearch = () => {
    setFailure("");setNotice(null);setNoticeState("Pending");
    if (!context.trim() || !concepts.length) return setFailure("Context and at least one concept are required.");
    const execution = createSearchExecution({ projectId, context, concepts, providers, filters: { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined, maxResultsPerProvider: maxResults } });
    setDraft(execution); setConfirmedPublicExternalSearch(false); setSelectedSourceIds([]); setNotice("Search design ready. Review provider syntax, then execute.");
  };

  const executeSearch = async () => {
    if (!draft || !draft.providers.length || !confirmedPublicExternalSearch) return;
    setIsExecuting(true); setNotice(null);setFailure("");
    try {
      const response = await authenticatedProjectFetch(`/api/projects/${encodeURIComponent(projectId)}/search-executions`, projectId, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ searchId: draft.searchId, projectId, context: draft.context, concepts: draft.concepts, providers: draft.providers, filters: draft.filters, confirmedPublicExternalSearch }),
      });
      const payload=await readOperationResponse(response,{allowDurableFailure:true,expected:["completed","partial","failed"]});
      const execution=payload.execution as SearchExecution;
      if(!execution||execution.projectId!==projectId||execution.searchId!==draft.searchId||!Array.isArray(execution.providers)||!Array.isArray(execution.providerExecutions)||!Array.isArray(execution.results)||execution.counts?.total!==execution.results.length)throw Error("No matching manual search receipt.");
      const outcome=manualSearchOutcome(execution);if(payload.outcome!==outcome||payload.status!==(outcome==="Needs Review"?"completed":outcome==="Partial"?"partial":"failed")||execution.status!==(outcome==="Failed"||outcome==="Not Configured"?"Failed":"Review"))throw Error("Manual provider coverage does not match the returned receipt.");
      setDraft(execution);onSaveExecution(execution);setNoticeState(outcome);
      setNotice(outcome==="Failed"?"All selected providers failed; no records available. This is not a successful empty search.":outcome==="Not Configured"?"Selected providers are Not Configured. No search was established.":outcome==="Partial"?`Provider coverage incomplete. ${execution.results.length} returned records await review.`:`${execution.results.length} returned records await review. Provider coverage complete for the selected request only.`);
    } catch (error: any) { setFailure(safeOperationMessage(error,"Search execution failed safely.")); }
    finally { setIsExecuting(false); }
  };

  const importReviewed = () => {
    if (sealed || !activeExecution || !selectedSourceIds.length) return;
    const selected = activeExecution.results.filter((source) => selectedSourceIds.includes(source.sourceId));
    const reviewedAt = new Date().toISOString();
    const imported = { ...activeExecution, status: "Imported" as const, reviewedAt, importedAt: reviewedAt, importedSourceIds: selected.map((source) => source.sourceId) };
    onImportSources(imported, selected); onSaveExecution(imported); setDraft(imported);
    setFailure("");setNoticeState("Needs Review");setNotice(`${selected.length} researcher-selected unverified records queued for project save. Verify save status.`);
  };

  return (
    <div id="manual-discovery" role="region" aria-label="Manual discovery search" className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-5">
      <div>
        <div className="flex items-center space-x-2 text-[#0B5D4B] text-xs font-mono uppercase tracking-wider mb-1"><Search className="w-4 h-4" /><span>Manual discovery · separate from governed workflow</span></div>
        <h2 className="font-serif font-bold text-xl text-[#102A43]">Design → Select → Execute → Review → Import</h2>
        <p className="text-xs text-slate-600 mt-1">Each selected provider runs separately and retains its exact syntax, timestamps, counts, source IDs, warnings, and errors.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <label className="text-xs font-semibold text-slate-700">Search context
          <textarea value={context} onChange={(event) => setContext(event.target.value)} rows={3} className="mt-1 w-full border rounded-lg p-2 font-normal" placeholder="Describe the literature-search purpose and scope." />
        </label>
        <label className="text-xs font-semibold text-slate-700">Concepts and synonyms
          <textarea value={conceptText} onChange={(event) => setConceptText(event.target.value)} rows={3} className="mt-1 w-full border rounded-lg p-2 font-mono font-normal" placeholder={"population: athlete, runner\nintervention: warm-up, stretching"} />
        </label>
      </div>

      <div className="space-y-2">
        <span className="text-xs font-semibold text-slate-700">Select providers</span>
        <div className="flex flex-wrap gap-2">{PROVIDERS.map((provider) => {
          const selected = providers.includes(provider);
          return <button key={provider} onClick={() => setProviders(selected ? providers.filter((item) => item !== provider) : [...providers, provider])} className={`px-3 py-2 rounded-lg text-xs font-semibold border ${selected ? "bg-[#102A43] text-white border-[#102A43]" : "bg-slate-50 text-slate-700 border-slate-200"}`}><Database className="inline w-3.5 h-3.5 mr-1" />{provider}</button>;
        })}</div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="text-xs text-slate-600">From date<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="mt-1 w-full border rounded-lg p-2" /></label>
        <label className="text-xs text-slate-600">To date<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="mt-1 w-full border rounded-lg p-2" /></label>
        <label className="text-xs text-slate-600">Maximum per provider<input type="number" min={1} max={100} value={maxResults} onChange={(event) => setMaxResults(Math.min(100, Math.max(1, Number(event.target.value))))} className="mt-1 w-full border rounded-lg p-2" /></label>
      </div>
      <button onClick={designSearch} className="px-4 py-2 rounded-lg bg-[#0B5D4B] text-white text-xs font-semibold"><Settings2 className="inline w-4 h-4 mr-1" />Design provider queries</button>

      {activeExecution && (
        <div className="space-y-4 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-mono text-xs text-slate-500">{activeExecution.searchId}</p><p className="text-sm font-semibold text-[#102A43]">Status: {activeExecution.status}</p></div>
            {draft?.status === "Selected" && <button onClick={executeSearch} disabled={isExecuting || !confirmedPublicExternalSearch} className="px-4 py-2 rounded-lg bg-[#C8902F] text-white text-xs font-semibold disabled:opacity-50">{isExecuting ? <Loader2 className="inline w-4 h-4 mr-1 animate-spin" /> : <Play className="inline w-4 h-4 mr-1" />}Execute {draft.providers.length} provider(s)</button>}
          </div>
          {draft?.status === "Selected" && <label className="flex gap-2 items-start text-xs text-slate-700"><input type="checkbox" checked={confirmedPublicExternalSearch} onChange={event => setConfirmedPublicExternalSearch(event.target.checked)} />Manual discovery only: I reviewed the exact queries below and confirm these terms are public and may be transmitted to the selected external providers. This is not a governed agent run.</label>}
          <div className="space-y-2">{activeExecution.providers.map((provider) => <div key={provider} className="rounded-lg border border-slate-200 p-3"><p className="font-semibold text-xs text-[#102A43]">{provider}</p><code className="block mt-1 text-[11px] text-slate-600 whitespace-pre-wrap">{activeExecution.providerSyntax[provider] || "Not available"}</code></div>)}</div>

          {activeExecution.providerExecutions.length > 0 && <div className="grid grid-cols-1 md:grid-cols-2 gap-2">{activeExecution.providerExecutions.map((result) => <div key={result.provider} className="rounded-lg bg-slate-50 border p-3 text-xs"><div className="flex justify-between"><strong>{result.provider}</strong><span>{result.status}</span></div><p>{result.count} returned</p>{result.errors.map((error) => <p key={error} className="text-red-700 mt-1">{safeOperationMessage(error)}</p>)}{result.warnings.map((warning) => <p key={warning} className="text-amber-700 mt-1">{safeOperationMessage(warning)}</p>)}</div>)}</div>}

          {activeExecution.status !== "Selected" && <div className="space-y-2"><h3 className="font-serif font-bold text-[#102A43]">Review returned records</h3>{activeExecution.results.length === 0 ? <p className="text-xs text-slate-500">No records available for review.</p> : activeExecution.results.map((source) => {
            const importable = Boolean(source.title && source.year && source.journalOrVenue);
            return <label key={source.sourceId} className="flex gap-3 rounded-lg border p-3 text-xs"><input type="checkbox" checked={selectedSourceIds.includes(source.sourceId)} disabled={!importable || activeExecution.status === "Imported"} onChange={(event) => setSelectedSourceIds(event.target.checked ? [...selectedSourceIds, source.sourceId] : selectedSourceIds.filter((id) => id !== source.sourceId))} /><span><strong>{source.title || "Missing title"}</strong><span className="block text-slate-500">{source.provider} · {source.year || "Year not available"} · {source.journalOrVenue || "Venue not available"} · {source.doi || source.pmid || source.arxivId || source.providerRecordId || "Identifier not available"}</span>{!importable && <span className="block text-amber-700 mt-1">Researcher input required before import.</span>}</span></label>;
          })}</div>}
          {activeExecution.status === "Review" && sealed && <p role="status" className="text-xs text-amber-800">This project has a trusted state seal. Import requires a trusted server workflow; no source IDs will be changed here.</p>}
          {activeExecution.status === "Review" && <button onClick={importReviewed} disabled={sealed || !selectedSourceIds.length} className="px-4 py-2 rounded-lg bg-[#102A43] text-white text-xs font-semibold disabled:opacity-50"><Download className="inline w-4 h-4 mr-1" />Import reviewed selection</button>}
          {activeExecution.status === "Imported" && <p className="text-xs text-emerald-700 font-semibold"><CheckCircle2 className="inline w-4 h-4 mr-1" />Reviewed records imported.</p>}
        </div>
      )}
      <OperationFeedback busy={isExecuting} error={failure} notice={notice||undefined} state={noticeState}/>
    </div>
  );
};
