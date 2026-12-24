import React, {useState,useRef} from "react";
import {authenticatedProjectFetch} from "../../lib/authenticatedFetch";
import {OperationFeedback} from "../OperationFeedback";
import {readOperationResponse,safeOperationMessage} from "../../lib/operationState";
import { ReviewerComment } from "../../types";
import { MessageSquare, CheckCircle2, Download } from "lucide-react";

interface RevisionWorkspaceViewProps {
  comments: ReviewerComment[];
}

export const RevisionWorkspaceView: React.FC<RevisionWorkspaceViewProps> = ({ comments }) => {
  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
        <div>
          <div className="flex items-center space-x-2 text-[#0B5D4B] text-xs font-mono uppercase tracking-wider mb-1">
            <MessageSquare className="w-4 h-4" />
            <span>Demo only • illustrative revision table</span>
          </div>
          <h2 className="font-serif font-bold text-xl text-[#102A43]">
            Structured Response-to-Reviewers Table
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Illustrative comments only; no actual reviewer or author approval is represented here.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden text-xs">
        <table className="w-full text-left">
          <thead className="bg-[#102A43] text-white font-serif uppercase tracking-wider text-[10px]">
            <tr>
              <th className="p-3">Reviewer Role</th>
              <th className="p-3">Reviewer Comment</th>
              <th className="p-3">Author Response</th>
              <th className="p-3 text-right">Action Taken</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {comments.map((cm) => (
              <tr key={cm.id} className="hover:bg-slate-50 transition">
                <td className="p-3 font-semibold text-[#0B5D4B]">{cm.agentRole}</td>
                <td className="p-3 text-slate-800 font-medium max-w-xs">{cm.commentText}</td>
                <td className="p-3 text-slate-700 font-mono bg-[#F8F5EC] p-2 rounded">{cm.authorResponse || "No response recorded"}</td>
                <td className="p-3 text-right">
                  <span className="bg-emerald-100 text-emerald-800 font-bold text-[10px] px-2 py-0.5 rounded">
                    {cm.actionTaken || "Pending"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

type RevisionProps={projectId:string;owner:boolean;saved:boolean};
const btn="rounded-xl bg-slate-900 text-white px-4 py-2 text-sm font-semibold disabled:opacity-40",field="block w-full rounded-lg border p-2 text-sm";
export function GovernedRevisionWorkspaceView({projectId,owner,saved}:RevisionProps){
 const [id,setId]=useState(""),[data,setData]=useState<any>(null),[actions,setActions]=useState<Record<string,{state:string;rationale:string;confirmed:boolean}>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");const lock=useRef(false);
 async function call(route:string,body:object){const r=await authenticatedProjectFetch("/api/projects/"+encodeURIComponent(projectId)+"/publication/"+route,projectId,{method:"POST",body:JSON.stringify(body)});return readOperationResponse(r,{expected:route==="revision-decide"?["recorded"]:["ok"]});}
 async function run(fn:()=>Promise<void>){if(lock.current||!owner||!saved)return;lock.current=true;setBusy(true);setError("");setNotice("");try{await fn();}catch(e){setData(null);setError(safeOperationMessage(e,"Revision inspection or decision failed safely."));}finally{lock.current=false;setBusy(false);}}
 async function inspect(){setData(null);const p=await call("inspect",{packageId:id.trim()});const d=await call("revision-inspect",{packageId:id.trim(),packageDigest:p.packageDigest});setData(d);setActions({});setNotice("Exact current human findings recovered; no model synthesis or publication approval.");}
 const change=(id:string,v:Partial<{state:string;rationale:string;confirmed:boolean}>)=>setActions(a=>({...a,[id]:{state:"",rationale:"",confirmed:false,...a[id],...v}}));
 return <section aria-label="Governed revision workspace" className="bg-white rounded-2xl border p-5 space-y-3">
 <h2 className="font-bold text-xl">Revision and reviewer findings</h2><p className="text-sm text-slate-600">Separate human findings are grouped without merging disagreement. Model synthesis is unavailable. Only explicit researcher decisions and exact independent revalidation can alter issue status. All outputs remain review-only.</p>
 {!owner?<p>Only current project owner can record revision decisions.</p>:<>
 <label className="text-sm">Exact revision package ID<input className={field} disabled={busy} value={id} onChange={e=>{setId(e.target.value);setData(null);setActions({});}}/></label>
 <button className={btn} disabled={!saved||busy||!id.trim()} onClick={()=>run(inspect)}>Inspect revision findings</button>
 {data&&<><p className="text-sm font-semibold">{data.modelSynthesis}. No publication approval.</p><div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-sm">{data.groups.map((x:any)=><div key={x.severity} className="bg-slate-50 rounded-lg p-2"><b>{x.severity}</b>: {x.count}</div>)}</div>
 {!data.rows.length&&<p>No findings from current scoped reviewer assignments. This is not clearance.</p>}
 {data.rows.map((x:any)=>{const a=actions[x.id];return <article key={x.id} data-finding-id={x.id} className="border rounded-lg p-3 space-y-2 text-sm"><h3 className="font-semibold">{x.category} · {x.severity} · {x.scope}</h3><p>Human reviewer {x.reviewerUid} · {x.recordedState}</p><p>{x.statement}</p><details><summary>Exact section and review evidence</summary><p className="break-all">Section {x.sectionId} · original SHA {x.sectionTextSha256} · review SHA {x.reviewDigest} · provenance SHA {x.provenanceDigest}</p>{x.historicalDecisions?.map((h:any)=><p key={h.decisionDigest} className="break-all">Historical decision only: {h.state} · package {h.packageDigest} · receipt {h.decisionDigest}</p>)}{x.revisionEvidence&&<p className="break-all">Changed section SHA {x.revisionEvidence.sectionTextSha256} · current reviewer recheck: {x.revisionEvidence.reviewPass?"Pass recorded":"Not established"}</p>}</details>
 {x.available.length>0&&<><label>Revision decision<select aria-label={"Revision decision "+x.id} className={field} value={a?.state||""} onChange={e=>change(x.id,{state:e.target.value})}><option value="">Choose decision</option>{x.available.map((v:string)=><option key={v}>{v}</option>)}</select></label><label>Decision rationale<textarea aria-label={"Decision rationale "+x.id} className={field} value={a?.rationale||""} onChange={e=>change(x.id,{rationale:e.target.value})}/></label><label className="flex gap-2"><input type="checkbox" checked={a?.confirmed||false} onChange={e=>change(x.id,{confirmed:e.target.checked})}/>Review-only decision; not scientific or publication approval.</label>
 <button className={btn} disabled={busy||!a?.state||a.rationale.trim().length<8||!a.confirmed} onClick={()=>run(async()=>{await call("revision-decide",{packageId:data.packageId,packageDigest:data.packageDigest,findingId:x.id,state:a.state,rationale:a.rationale,confirmedReviewOnly:a.confirmed});await inspect();setNotice("Immutable owner decision recorded. Publication remains Hold.");})}>Record revision decision</button></>}
 {!x.available.length&&x.recordedState==="Open"&&<p className="text-amber-800">Open. Exact change/re-review or documented eligible decision is not yet established.</p>}</article>;})}</>}
 </>}<OperationFeedback busy={busy} error={error} notice={notice} state={data?"Needs Review":"Pending"} runningMessage="Validating current review findings…"/></section>;
}
