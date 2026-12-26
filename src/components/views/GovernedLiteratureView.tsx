import { OperationFeedback } from "../OperationFeedback";
import { readOperationResponse, safeOperationMessage, type OperationState } from "../../lib/operationState";
import { GovernedEvidenceView } from "./GovernedEvidenceView";
import React, { useRef, useState } from "react";
import { authenticatedProjectFetch } from "../../lib/authenticatedFetch";
import type { ApprovedSearchPlan, LiteratureRetrievalAgentResult, ResearchQuestionItem, SearchProvider } from "../../types";
import type { SearchStrategyProposal } from "../../lib/searchStrategyAgent";

const PROVIDERS: SearchProvider[] = ["PubMed", "Crossref", "OpenAlex", "Europe PMC", "arXiv", "DOAJ"];
type Review = { selectedSourceIds: string[]; reviewedAt: string; rationale: string };
type Receipt = { projectId:string; proposalOperationId:string; projectVersion:number; addedSourceIds:string[]; matched:{returnedSourceId:string;existingSourceId:string}[] };
type Workflow = {
  proposalOperationId: string;
  proposal: SearchStrategyProposal;
  approvalState: "Pending" | "Approved" | "Revoked" | "Invalid" | "Rejected";
  plan: ApprovedSearchPlan | null;
  retrieval: { operationId: string; state: "Pending" | "Claimed" | "Completed" | "Failed" | "Cancelled"; result: LiteratureRetrievalAgentResult | null } | null;
  disposition: Review | null;
  importReceipt?: Receipt | null;
};
export interface GovernedLiteratureViewProps {
  projectId: string; ownerUid?: string; actorUid?: string; actorEmail?: string | null; sensitivity?: string;
  questions: ResearchQuestionItem[];
  saved?: boolean;
  projectVersion?: number;
  trustedRevision?: number;
  onReadback?: (minimumVersion:number)=>Promise<boolean>;
  onClassifyProject?: (classification: "Public" | "Confidential") => void;
  onClassifyQuestion?: (id: string, classification: "Public" | "Confidential") => void;
}

export function GovernedLiteratureView({ projectId, ownerUid, actorUid, actorEmail, sensitivity, questions, saved = true, projectVersion=1, trustedRevision=0, onReadback, onClassifyProject, onClassifyQuestion }: GovernedLiteratureViewProps) {
  const [questionId, setQuestionId] = useState("");
  const [providers, setProviders] = useState<SearchProvider[]>(["PubMed"]);
  const [limit, setLimit] = useState(5);
  const [planningConsent, setPlanningConsent] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [externalConsent, setExternalConsent] = useState(false);
  const [rationale, setRationale] = useState("");
  const [revokeReason, setRevokeReason] = useState("");
  const [reviewReason, setReviewReason] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [workflow, setWorkflow] = useState<Workflow | null>(null);
  const [recoveryId, setRecoveryId] = useState("");
  const [failedProposal,setFailedProposal]=useState<{operationId:string;attempt:number;maxAttempts:number}|null>(null);
  const [resumeReason,setResumeReason]=useState("");
  const [busy, setBusy] = useState("");
  const busyRef = useRef(false);
  const [notice, setNotice] = useState("");
  const [noticeState,setNoticeState]=useState<OperationState>("Completed");
  const [failure, setFailure] = useState("");
  const [imported, setImported] = useState(false);
  const request = useRef<{ signature: string; key: string } | null>(null);
  const [classificationConsent, setClassificationConsent] = useState(false);
  const [classificationQuestion, setClassificationQuestion] = useState("");
  const [questionPublicConsent, setQuestionPublicConsent] = useState(false);
  const isOwner = !!actorUid && !!actorEmail && actorUid === ownerUid;
  const canUse = isOwner && sensitivity === "Public" && saved;
  const eligibleQuestions = questions.filter(q => q.isApproved && q.approvalDate && q.dataSensitivity === "Public" && !q.isDemo && !q.isSynthetic);
  const base = `/api/projects/${encodeURIComponent(projectId)}/agents`;
  const retrievalBase = `${base}/literature-retrieval`;
  async function call(url: string, body?: unknown, onFailure?:(payload:Record<string,unknown>)=>void) {
    const response = await authenticatedProjectFetch(url, projectId, body === undefined ? {} : {method:"POST",body:JSON.stringify(body)});
    const payload = await readOperationResponse(response,{onFailure});
    return payload;
  }
  async function perform(label: string, action: () => Promise<void>) {
    if (!canUse || busyRef.current) return;
    busyRef.current = true; setBusy(label); setFailure(""); setNotice("");setNoticeState("Completed");
    try { await action(); } catch (error) { setFailure(safeOperationMessage(error,"Operation failed safely.")); }
    finally { busyRef.current = false; setBusy(""); }
  }
  function adopt(next: Workflow) {
    setWorkflow(next); setRecoveryId(next.proposalOperationId);setFailedProposal(null);setResumeReason("");
    setReviewed(false); setExternalConsent(false); setRationale(""); setRevokeReason("");
    setSelected(next.disposition?.selectedSourceIds || []); setReviewReason(next.disposition?.rationale || "");
    setImported(!!next.importReceipt);
  }
  function resetDesign() {
    setWorkflow(null); setReviewed(false); setExternalConsent(false); setRationale(""); setSelected([]); setReviewReason("");
    setPlanningConsent(false); setRecoveryId(""); setImported(false); setFailedProposal(null);setResumeReason("");request.current = null; setFailure(""); setNotice("");
  }
  const propose = () => perform("Preparing search proposal", async () => {
    if (!planningConsent || !eligibleQuestions.some(q=>q.id===questionId) || !providers.length || !Number.isInteger(limit) || limit < 1 || limit > 10) return;
    const question = eligibleQuestions.find(q=>q.id===questionId)!;
    const body = {researchQuestionId:questionId,expectedQuestionText:question.question.trim(),expectedApprovalDate:question.approvalDate,providers,filters:{maxResultsPerProvider:limit}};
    const signature = JSON.stringify(body);
    if (!request.current || request.current.signature !== signature) request.current = {signature,key:crypto.randomUUID()};
    const result = await call(`${retrievalBase}/propose`, {...body,idempotencyKey:request.current.key,confirmedPublicModelProcessing:true}, payload=>{
      const r=payload.recovery as any;
      if(payload.failureCode==="RUN_FAILED_REQUIRES_RESUME"&&r?.projectId===projectId&&r?.actorUid===actorUid&&r?.state==="Failed"&&typeof r.operationId==="string"&&/^wf-op:[a-f0-9]{48}$/.test(r.operationId)&&Number.isInteger(r.attempt)&&Number.isInteger(r.maxAttempts)&&r.attempt<r.maxAttempts){setFailedProposal({operationId:r.operationId,attempt:r.attempt,maxAttempts:r.maxAttempts});setRecoveryId(r.operationId);}
    });
    if (result.status !== "completed" || !result.proposal?.proposalId || result.proposal.projectId !== projectId || !result.orchestration?.operationId || result.orchestration.state !== "Completed") throw Error("No completed durable proposal returned.");
    adopt({proposalOperationId:result.orchestration.operationId,proposal:result.proposal,approvalState:"Pending",plan:null,retrieval:null,disposition:null});
    setNoticeState("Needs Review");setNotice(result.orchestration.replayed ? "Previous proposal recovered; inspect before approving." : "Proposal ready for your review. No literature retrieval has occurred.");
  });
  const queueRetry=()=>perform("Recording audited search retry",async()=>{
    if(!failedProposal||!request.current||resumeReason.trim().length<5||resumeReason.trim().length>500)return;
    const op=failedProposal.operationId;const result=await call(`/api/projects/${encodeURIComponent(projectId)}/workflow-runs/${encodeURIComponent(op)}/resume`,{reason:resumeReason.trim()});
    if(result.status!=="resumed"||result.run?.operationId!==op||result.run?.projectId!==projectId||result.run?.actorUid!==actorUid||result.run?.state!=="Pending")throw Error("No exact retry receipt. Check the saved record before retrying.");
    setFailedProposal(null);setResumeReason("");setNoticeState("Pending");setNotice("Audited retry queued. Press Create search proposal to run the exact same reviewed inputs; no provider call occurred yet.");
  });
  const inspect = () => perform("Checking stored workflow", async () => {
    const op = recoveryId.trim();
    if (!/^wf-op:[a-f0-9]{48}$/.test(op)) throw Error("Enter a valid proposal operation ID.");
    const result = await call(`${retrievalBase}/inspect/${encodeURIComponent(op)}`);
    if (result.status !== "ok" || result.proposalOperationId !== op || result.proposal?.projectId !== projectId) throw Error("Unexpected workflow response.");
    adopt(result);
    if(result.retrieval?.result?.status==="Failed"||["Failed","Cancelled"].includes(result.retrieval?.state)){setFailure("Stored provider retrieval failed or was cancelled; no automatic retry.");return;}if(result.retrieval?.state==="Claimed"){setNoticeState("Needs Review");setNotice("Durable retrieval is claimed; outcome unknown. No provider call was made by inspection.");return;}setNoticeState(result.retrieval?.result?.status==="Partial"?"Partial":result.retrieval?.result?"Needs Review":result.approvalState==="Pending"?"Needs Review":"Completed");setNotice("Saved server workflow loaded. No providers were called.");
  });
  const approve = () => perform("Recording approval", async () => {
    if (!workflow || workflow.approvalState !== "Pending" || !reviewed || !externalConsent || rationale.trim().length < 5) return;
    const result = await call(`${retrievalBase}/approve`, {proposalOperationId:workflow.proposalOperationId,proposalId:workflow.proposal.proposalId,confirmedReviewed:true,confirmedPublicExternalSearch:true,rationale:rationale.trim()});
    if (result.status !== "approved" || result.proposalOperationId !== workflow.proposalOperationId || result.plan?.projectId !== projectId) throw Error("Approval was not confirmed.");
    setWorkflow(old=>old && ({...old,approvalState:"Approved",plan:result.plan}));
    setNotice("Search plan approved by the authenticated owner. Retrieval still requires your separate action.");
  });
  const approveAndRun = () => perform("Approving and running exact Public retrieval",async()=>{
    if(!workflow||workflow.approvalState!=="Pending"||!reviewed||!externalConsent||rationale.trim().length<5)return;
    const op=workflow.proposalOperationId;
    const d=await call(retrievalBase+"/approve-and-run",{proposalOperationId:op,proposalId:workflow.proposal.proposalId,confirmedReviewed:true,confirmedPublicExternalSearch:true,rationale:rationale.trim(),confirmedRunNow:true});
    if(d.status!=="checkpoint"||d.scientificApproval!==false||d.sourceImportAuthorized!==false||d.workflow?.proposalOperationId!==op||d.workflow?.approvalState!=="Approved"||d.workflow.plan?.projectId!==projectId)throw Error("No exact checkpoint returned. Check saved workflow before retrying.");
    adopt(d.workflow);
    if(d.checkpoint==="Needs source disposition"){setNoticeState(d.workflow.retrieval?.result?.status==="Partial"?"Partial":"Needs Review");setNotice(d.workflow.retrieval?.result?.records.length===0?"No records were returned for this exact search. Review provider coverage and broaden the search; do not infer an evidence gap. Nothing imported.":"Approved retrieval finished; review returned records and provider coverage. Nothing imported.");}
    else if(d.checkpoint==="Terminal failure or cancellation"){setFailure("Durable retrieval failed or was cancelled. No automatic retry or import.");}
    else{setNoticeState("Needs Review");setNotice("Approval saved; retrieval outcome unknown or not dispatched. Check saved workflow before any further action.");}
  });
  const reject = () => perform("Recording rejection", async () => {
    if (!workflow || workflow.approvalState!=="Pending" || !reviewed || rationale.trim().length<5) return;
    const result=await call(`${retrievalBase}/reject`,{proposalOperationId:workflow.proposalOperationId,proposalId:workflow.proposal.proposalId,confirmedRejected:true,rationale:rationale.trim()});
    if(result.status!=="rejected"||result.proposalOperationId!==workflow.proposalOperationId)throw Error("Rejection was not confirmed.");
    setWorkflow(old=>old&&({...old,approvalState:"Rejected",plan:null}));setNotice("Exact proposal rejected; no search authorized.");
  });
  const revoke = () => perform("Revoking approval", async () => {
    if (!workflow || workflow.approvalState !== "Approved" || revokeReason.trim().length < 5) return;
    const result = await call(`${retrievalBase}/revoke`, {proposalOperationId:workflow.proposalOperationId,reason:revokeReason.trim()});
    if (result.status !== "revoked" || result.proposalOperationId !== workflow.proposalOperationId) throw Error("Revocation was not confirmed.");
    setWorkflow(old=>old && ({...old,approvalState:"Revoked",plan:null}));
    setNotice("Approval revoked. Previously dispatched provider calls cannot be undone.");
  });
  const retrieve = () => perform("Retrieving approved public terms", async () => {
    if (!workflow || workflow.approvalState !== "Approved" || workflow.retrieval) return;
    const response = await authenticatedProjectFetch(retrievalBase,projectId,{method:"POST",body:JSON.stringify({proposalOperationId:workflow.proposalOperationId})});
    const payload = await readOperationResponse(response,{allowDurableFailure:true,allowFailed502:true});
    if ((!response.ok && !(response.status === 502 && payload.status === "Failed")) || !["Completed","Partial","Failed"].includes(payload.status) || !payload.result || payload.result.projectId !== projectId || payload.result.status !== payload.status || !payload.orchestration?.operationId || payload.orchestration.approvalState !== "Pending Researcher Review") throw Error(payload.error || "Retrieval did not return a verified result. Use Check saved workflow before retrying.");
    setWorkflow(old=>old && ({...old,retrieval:{operationId:payload.orchestration.operationId,state:payload.status==="Failed"?"Failed":"Completed",result:payload.result}}));
    if(payload.status==="Failed"){setFailure("All providers failed; no records to review. The failed receipt is retained.");return;}setNoticeState(payload.status==="Partial"?"Partial":"Needs Review");setNotice(payload.status==="Partial"?"Provider coverage incomplete; inspect failures and returned records before disposition.":payload.orchestration.replayed?"Stored results recovered without rerunning providers.":"Results await explicit disposition; nothing has been imported.");
  });
  const disposition = () => perform("Recording researcher disposition", async () => {
    if (!workflow || workflow.approvalState !== "Approved" || !workflow.retrieval?.result || workflow.retrieval.result.status === "Failed" || reviewReason.trim().length < 5) return;
    const result = await call(`${retrievalBase}/review`,{proposalOperationId:workflow.proposalOperationId,selectedSourceIds:selected,rationale:reviewReason.trim()});
    if (result.status !== "reviewed" || result.execution?.projectId !== projectId || !Array.isArray(result.selectedRecords) || !Array.isArray(result.disposition?.selectedSourceIds) || typeof result.importAllowed !== "boolean" || result.disposition.proposalOperationId !== workflow.proposalOperationId || result.disposition.retrievalOperationId !== workflow.retrieval.operationId) throw Error("Server did not confirm disposition.");
    setWorkflow(old=>old && ({...old,disposition:result.disposition}));
    setNotice("Disposition saved. No project sources changed; explicitly import selected unverified metadata next.");
  });
  const importSelected = () => perform("Importing reviewed metadata", async()=>{
    if(!workflow || workflow.approvalState!=="Approved" || !workflow.disposition?.selectedSourceIds.length || imported)return;
    const response=await call(`${retrievalBase}/import`,{proposalOperationId:workflow.proposalOperationId,expectedVersion:projectVersion,expectedRevision:trustedRevision,confirmedImport:true});
    const receipt=response.receipt as Receipt;
    if(response.status!=="imported" || receipt?.projectId!==projectId || receipt.proposalOperationId!==workflow.proposalOperationId || !Array.isArray(receipt.addedSourceIds) || !Array.isArray(receipt.matched) || !Number.isSafeInteger(response.projectVersion))throw Error("No confirmed import receipt. Check saved workflow before retrying.");
    setWorkflow(old=>old && ({...old,importReceipt:receipt}));setImported(true);
    const loaded=await onReadback?.(response.projectVersion);
    setNotice(`Server import ${response.replayed?"recovered":"committed"}: ${receipt.addedSourceIds.length} new source(s), ${receipt.matched.length} existing match(es). All new metadata is unverified. ${loaded?"Project refreshed from server.":"Reopen the project to read the saved version; no local overwrite attempted."}`);
  });
  const result = workflow?.retrieval?.result;
  const step = !workflow ? 1 : workflow.approvalState === "Pending" ? 2 : workflow.approvalState !== "Approved" ? 2 : !result ? 3 : workflow.disposition ? 5 : 4;
  const button = "rounded-xl px-4 py-2 text-sm font-semibold bg-slate-900 text-white disabled:opacity-40";
  const field = "mt-1 w-full rounded-xl border border-slate-300 p-2 text-sm";
  return <section className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5" aria-label="Governed literature workflow">
    <header><h2 className="text-xl font-semibold text-slate-900">Governed literature workflow</h2><p className="text-sm text-slate-600 mt-1">From a persisted research question to reviewed bibliographic metadata. Every external step requires explicit action; no automatic approval or import.</p></header>
    {isOwner && onClassifyProject && onClassifyQuestion && <details className="rounded-xl border p-3 text-sm"><summary className="font-semibold cursor-pointer">Owner data-classification controls</summary><p className="mt-2 text-slate-600">Current project classification: {sensitivity || "Unclassified"}. Changes are saved through the project autosave; the server independently checks persisted classification before any external call.</p>
      <label className="flex gap-2 mt-2"><input type="checkbox" checked={classificationConsent} onChange={e=>setClassificationConsent(e.target.checked)}/>I reviewed the entire project and confirm its content is suitable for public disclosure, with no confidential or restricted material.</label>
      <button className={button} disabled={!classificationConsent || !!busy} onClick={()=>{onClassifyProject("Public");setClassificationConsent(false);resetDesign();}}>Mark project Public</button>{" "}<button className="rounded-xl border px-3 py-2" disabled={!!busy} onClick={()=>{onClassifyProject("Confidential");resetDesign();}}>Mark project Confidential</button>
      <label className="block mt-3">Saved question to classify<select className={field} value={classificationQuestion} onChange={e=>{setClassificationQuestion(e.target.value);setQuestionPublicConsent(false);}}><option value="">Select question</option>{questions.filter(q=>!q.isDemo&&!q.isSynthetic).map(q=><option key={q.id} value={q.id}>{q.question}</option>)}</select></label>
      <label className="flex gap-2 mt-2"><input type="checkbox" checked={questionPublicConsent} onChange={e=>setQuestionPublicConsent(e.target.checked)}/>I reviewed this exact question and confirm it is suitable for public disclosure.</label>
      <button className={button} disabled={!classificationQuestion || !questionPublicConsent || !!busy} onClick={()=>{onClassifyQuestion(classificationQuestion,"Public");setQuestionPublicConsent(false);resetDesign();}}>Mark question Public</button>{" "}<button className="rounded-xl border px-3 py-2" disabled={!classificationQuestion || !!busy} onClick={()=>{onClassifyQuestion(classificationQuestion,"Confidential");resetDesign();}}>Mark question Confidential</button>
      <p className="text-xs mt-2 text-slate-500">Classification is not question approval or permission to execute a search. {saved?"Current browser save status: Saved.":"Wait for project autosave before proceeding."}</p>
    </details>}
    {!canUse ? <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Available only to the signed-in owner of an explicitly Public project. Private or unclassified projects cannot send external search queries here.</p> : <>
      <ol aria-label="Literature progress" className="grid grid-cols-2 sm:grid-cols-5 gap-2">{["Question","Plan review","Retrieve","Disposition","Import"].map((label,i)=><li key={label} aria-current={step===i+1?"step":undefined} className={`rounded-xl p-2 text-xs ${step===i+1?"bg-teal-100 text-teal-900 font-bold":"bg-slate-100 text-slate-600"}`}>{i+1}. {label}</li>)}</ol>
      {!workflow && <div className="space-y-3">
        <label className="block text-sm font-semibold">Approved Public question<select className={field} value={questionId} onChange={e=>{setQuestionId(e.target.value);resetDesign();}}><option value="">Select a saved research question</option>{eligibleQuestions.map(q=><option key={q.id} value={q.id}>{q.question}</option>)}</select></label>
        {!eligibleQuestions.length && <p className="text-sm text-amber-800">No saved approved Public question available.</p>}
        <fieldset className="flex flex-wrap gap-3"><legend className="text-sm font-semibold mb-2">Discovery providers</legend>{PROVIDERS.map(provider=><label key={provider} className="text-sm"><input type="checkbox" checked={providers.includes(provider)} onChange={e=>{setProviders(old=>e.target.checked?[...old,provider]:old.filter(p=>p!==provider));resetDesign();}}/> {provider}</label>)}</fieldset>
        <label className="block text-sm">Maximum results per provider (1–10)<input className={field} type="number" min={1} max={10} value={limit} onChange={e=>{setLimit(Number(e.target.value));resetDesign();}} /></label>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={planningConsent} onChange={e=>setPlanningConsent(e.target.checked)}/>I confirm this saved question is public and authorize the configured proposal model to process it.</label>
        <button className={button} disabled={!!busy || !!failedProposal || !questionId || !providers.length || !planningConsent || !Number.isInteger(limit) || limit<1 || limit>10} onClick={propose}>Create search proposal</button>
      </div>}
      {failedProposal&&<section aria-label="Failed search proposal recovery" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm"><p>Attempt {failedProposal.attempt} of {failedProposal.maxAttempts} failed. No automatic retry, no approval inferred.</p><label className="block">Reason for audited retry<textarea className={field} maxLength={500} value={resumeReason} onChange={e=>setResumeReason(e.target.value)}/></label><button className={button} disabled={!!busy||resumeReason.trim().length<5} onClick={queueRetry}>Queue audited retry</button></section>}
      <div className="rounded-xl border p-3 flex flex-wrap items-end gap-3"><label className="flex-1 min-w-52 text-sm">Proposal operation ID (recover saved workflow)<input className={field} value={recoveryId} onChange={e=>setRecoveryId(e.target.value)} /></label><button className={button} disabled={!!busy || !recoveryId.trim()} onClick={inspect}>Check saved workflow</button></div>
      {workflow && <div className="space-y-4">
        <div className="rounded-xl bg-slate-50 p-4"><p className="font-semibold text-sm">Proposal: {workflow.proposal.proposalId}</p><p className="text-xs text-slate-500">Approval: {workflow.approvalState}</p><p className="text-sm mt-2">{workflow.proposal.context}</p><p className="text-sm">Maximum per provider: {workflow.proposal.input.filters.maxResultsPerProvider}</p>{workflow.proposal.input.providers.map(provider=><div key={provider} className="mt-2"><span className="text-xs font-semibold">{provider}</span><code className="block text-xs break-all whitespace-pre-wrap">{workflow.proposal.providerSyntax[provider]}</code></div>)}{workflow.proposal.warnings.map((warning,i)=><p key={i} className="text-xs mt-1 text-amber-800">{warning}</p>)}</div>
        {workflow.approvalState === "Pending" && <div className="space-y-2"><label className="flex gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>I reviewed these exact proposed terms, providers and limits.</label><label className="flex gap-2 text-sm"><input type="checkbox" checked={externalConsent} onChange={e=>setExternalConsent(e.target.checked)}/>I confirm these terms are public and may be transmitted to the displayed external providers.</label><label className="text-sm block">Approval rationale<textarea className={field} value={rationale} onChange={e=>setRationale(e.target.value)} /></label><button className={button} disabled={!!busy || !reviewed || !externalConsent || rationale.trim().length<5} onClick={approve}>Approve exact search plan</button><button className={button} disabled={!!busy || !reviewed || !externalConsent || rationale.trim().length<5} onClick={approveAndRun}>Approve and run retrieval now</button><p className="text-xs">Runs only the reviewed public queries once; source disposition and import remain separate.</p><button className="rounded-xl border px-4 py-2 text-sm disabled:opacity-40" disabled={!!busy||!reviewed||rationale.trim().length<5} onClick={reject}>Reject exact search proposal</button></div>}
        {workflow.approvalState === "Approved" && <div className="space-y-2"><p className="text-sm text-teal-800">Approved by {workflow.plan?.approval.researcherEmail} · {workflow.plan?.approval.approvedAt}</p>{!workflow.retrieval && <button className={button} disabled={!!busy} onClick={retrieve}>Run approved retrieval</button>}<label className="block text-sm">Revocation reason<input className={field} value={revokeReason} onChange={e=>setRevokeReason(e.target.value)} /></label><button className="rounded-xl border px-4 py-2 text-sm disabled:opacity-40" disabled={!!busy || revokeReason.trim().length<5} onClick={revoke}>Revoke approval</button></div>}
        {workflow.retrieval && <p className="text-sm">Durable run: {workflow.retrieval.state} {result && `· Provider outcome: ${result.status}`}</p>}
        {result && <div className="space-y-3"><p className="text-sm font-semibold">{result.records.length} returned records · {result.providerFailures.length} provider failures</p>{result.providerFailures.map((provider,i)=><p key={i} className="text-sm text-red-800">{provider.provider}: {provider.status} — {provider.errors.map((e:string)=>safeOperationMessage(e,"Provider error; inspect the saved receipt.")).join("; ")}</p>)}{result.status !== "Failed" && <><fieldset className="space-y-2"><legend className="text-sm font-semibold">Select records for unverified metadata import</legend>{result.records.map(record=><label key={record.sourceId} className="flex gap-2 rounded-xl border p-3 text-sm"><input type="checkbox" checked={selected.includes(record.sourceId)} disabled={!!workflow.disposition || !record.title || !record.year || !record.journalOrVenue || workflow.approvalState!=="Approved"} onChange={e=>setSelected(old=>e.target.checked?[...old,record.sourceId]:old.filter(id=>id!==record.sourceId))}/><span>{record.title || "Missing title"}<span className="block text-xs text-slate-500">{record.provider} · {record.year || "Unknown year"} · {record.doi || record.pmid || record.pmcid || record.arxivId || record.providerRecordId || "No identifier"} · {record.retrievedAt}</span></span></label>)}</fieldset><label className="block text-sm">Disposition rationale<textarea className={field} disabled={!!workflow.disposition} value={reviewReason} onChange={e=>setReviewReason(e.target.value)}/></label><button className={button} disabled={!!busy || !!workflow.disposition || workflow.approvalState!=="Approved" || reviewReason.trim().length<5} onClick={disposition}>Record disposition</button>{workflow.disposition && !imported && <button className={button} disabled={!!busy || workflow.approvalState!=="Approved" || !workflow.disposition.selectedSourceIds.length} onClick={importSelected}>Import reviewed unverified metadata</button>}{workflow.importReceipt && <ImportedScreening projectId={projectId} proposalOperationId={workflow.proposalOperationId} key={workflow.proposalOperationId}/>} {workflow.importReceipt && <p className="text-sm text-teal-800">Saved import receipt: {workflow.importReceipt.addedSourceIds.length} new, {workflow.importReceipt.matched.length} matched · version {workflow.importReceipt.projectVersion}</p>}{workflow.importReceipt && <button className="rounded-xl border px-3 py-2 text-sm" disabled={!!busy} onClick={()=>perform("Reading saved project",async()=>{const loaded=await onReadback?.(workflow.importReceipt!.projectVersion);setNotice(loaded?"Project refreshed from server.":"Reopen the project to read the saved version; no local overwrite attempted.");})}>Refresh saved project</button>}</>}</div>}
        {workflow.importReceipt && <div key={workflow.proposalOperationId}><GovernedEvidenceView projectId={projectId} proposalOperationId={workflow.proposalOperationId} enabled={canUse && workflow.approvalState === "Approved"} projectVersion={projectVersion} trustedRevision={trustedRevision} onReadback={onReadback} sources={[...new Map([...workflow.importReceipt.addedSourceIds.map(id=>({id,title:result?.records.find(r=>r.sourceId===id)?.title||id})),...workflow.importReceipt.matched.map(m=>({id:m.existingSourceId,title:result?.records.find(r=>r.sourceId===m.returnedSourceId)?.title||m.existingSourceId}))].map(s=>[s.id,s])).values()]} /></div>}
        <button className="text-sm underline text-slate-600" disabled={!!busy} onClick={()=>{resetDesign();setQuestionId("");}}>Start a separate search</button>
      </div>}
      <OperationFeedback busy={busy} error={failure} notice={notice} state={noticeState}/>
    </>}
  </section>;
}

function ImportedScreening({projectId,proposalOperationId}:{projectId:string;proposalOperationId:string;key?:string}){
 const [preview,setPreview]=useState<any>(null),[consent,setConsent]=useState(false),[rationale,setRationale]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const call=async(name:string,body:object)=>readOperationResponse(await authenticatedProjectFetch("/api/projects/"+encodeURIComponent(projectId)+"/agents/literature-retrieval/"+name,projectId,{method:"POST",body:JSON.stringify(body)}));
 const perform=async(fn:()=>Promise<void>)=>{setBusy(true);setError("");try{await fn();}catch(e){setError(safeOperationMessage(e,"Screening checkpoint unavailable; inspect saved scope."));}finally{setBusy(false);}};
 const load=()=>perform(async()=>{setPreview(null);setConsent(false);setRationale("");const d=await call("screening-preview",{proposalOperationId});if(d.status!=="screening-preview"||d.scope?.proposalOperationId!==proposalOperationId||d.scientificApproval!==false||d.sourceMutation!==false||!Array.isArray(d.scope.criteria)||!Array.isArray(d.scope.sources))throw Error("Exact screening input unavailable.");setPreview(d);});
 const prepare=()=>perform(async()=>{const d=await call("screening-prepare",{proposalOperationId,expectedInputDigest:preview.inputDigest,confirmedExactCriteriaAndTitles:consent,rationale});if(d.status!=="screening-prepared"||d.run?.operationId!==preview.operationId||d.run?.state!=="Completed"||d.run?.output?.inputDigest!==preview.inputDigest||d.scientificApproval!==false||d.sourceMutation!==false)throw Error("No exact completed screening checkpoint; inspect saved scope.");setPreview((old:any)=>({...old,run:d.run}));setConsent(false);});
 return <section aria-label="Imported title screening checkpoint" className="rounded-xl border bg-white p-3 space-y-2"><h3 className="font-semibold">Prepare title screening proposals</h3><p className="text-xs">Literal title terms only, no full-text assessment, model call or automatic inclusion. Save eligibility criteria in the Screening Workbench first. Human screening remains separate.</p><button className="rounded-lg border px-3 py-2 text-sm" disabled={busy} onClick={load}>Load exact imported screening scope</button>{preview&&<><p className="text-xs break-all">Input SHA-256: {preview.inputDigest}</p><ul className="text-xs list-disc pl-4">{preview.scope.sources.map((s:any)=><li key={s.sourceId}>{s.title}</li>)}</ul><ul className="text-xs list-disc pl-4">{preview.scope.criteria.map((c:any)=><li key={c.criterionId}>{c.kind}: {c.description} · {c.keywordMatch} {c.keywords.join(", ")}</li>)}</ul>{preview.run?<><p className="text-sm">Screening checkpoint: {preview.run.state==="Claimed"?"Outcome unknown — inspect only":preview.run.state}</p>{preview.run.output?.proposals?.map((p:any)=><div className="text-xs rounded border p-2" key={p.sourceId}><strong>{p.decision} · needs researcher review</strong><p>{preview.scope.sources.find((s:any)=>s.sourceId===p.sourceId)?.title}</p>{p.assessments.map((a:any)=><p key={a.criterionId}>{a.kind}: {a.result}</p>)}<p>{p.limitations.join(" ")}</p></div>)}</>:<><label className="flex gap-2 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I personally confirm these exact current titles and saved eligibility criteria for screening proposals only.</label><label className="text-sm block">Screening checkpoint rationale<textarea className="w-full border rounded p-2" value={rationale} onChange={e=>setRationale(e.target.value)}/></label><button className="rounded-lg bg-slate-900 text-white px-3 py-2 text-sm disabled:opacity-40" disabled={busy||!consent||rationale.trim().length<5} onClick={prepare}>Prepare imported title screening</button></>}</>}{error&&<p role="alert" className="text-sm text-red-800">{error}</p>}{busy&&<p role="status">Checking durable screening checkpoint…</p>}</section>;
}
