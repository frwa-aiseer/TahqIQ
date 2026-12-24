import React, { useId, useRef, useState } from "react";
import { TargetOutlet } from "../types";
import { BASELINE_JOURNALS, BASELINE_CONFERENCES } from "../data/baselineOutlets";
import { BookOpen, Check } from "lucide-react";

interface JournalSelectorDropdownProps {
  selectedOutlet?: TargetOutlet;
  onSelectOutlet: (outlet: TargetOutlet) => void;
  variant?: "header" | "toolbar" | "card";
}

export const JournalSelectorDropdown: React.FC<JournalSelectorDropdownProps> = ({selectedOutlet, onSelectOutlet}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"All" | "Journal" | "Conference">("All");
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const results = [...BASELINE_JOURNALS, ...BASELINE_CONFERENCES].filter(o =>
    (filter === "All" || o.type === filter) &&
    [o.title, o.subjectCategory, o.publisherOrSociety, o.citationStyle].some(v => v.toLowerCase().includes(query.toLowerCase())));
  const close = () => {setOpen(false); trigger.current?.focus();};
  return <div className="relative min-w-0 max-w-full" onKeyDown={e=>{if(open&&e.key==="Escape"){e.stopPropagation();close();}}}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={id} aria-label="Choose target journal or conference"
      onClick={()=>setOpen(v=>!v)} className="bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-white px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 max-w-full">
      <BookOpen className="w-4 h-4 text-indigo-300 shrink-0" /><span className="truncate max-w-[160px]">{selectedOutlet?.title||"Select target outlet"}</span>
    </button>
    {open&&<section id={id} aria-label="Choose an outlet" className="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] bg-zinc-950 text-white border border-zinc-700 rounded-2xl shadow-xl p-3 space-y-3">
      <div className="flex items-start justify-between gap-2"><div><h2 className="text-sm font-bold">Choose a target outlet</h2><p className="text-xs text-zinc-300">Catalogue identity only. Formatting, indexing and fees remain unverified unless independently confirmed.</p></div><button type="button" onClick={close} className="text-xs px-2 py-1 rounded-lg border border-zinc-600">Close</button></div>
      <label className="block text-xs text-zinc-200">Search outlet catalogue<input autoFocus className="mt-1 w-full min-w-0 bg-zinc-900 rounded-lg border border-zinc-600 p-2 text-white" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="flex flex-wrap gap-2">{(["All","Journal","Conference"] as const).map(t=><button type="button" key={t} aria-pressed={filter===t} onClick={()=>setFilter(t)} className={`rounded-lg border px-2 py-1 text-xs ${filter===t?"bg-indigo-700 border-indigo-400":"border-zinc-600"}`}>{t}</button>)}</div>
      <p role="status" className="text-xs text-zinc-300">{results.length} matches</p>
      <div className="max-h-64 overflow-y-auto space-y-2">{results.map(o=><button type="button" key={o.id} aria-pressed={selectedOutlet?.id===o.id} onClick={()=>{onSelectOutlet(o);close();}} className="w-full text-left rounded-xl border border-zinc-700 p-2 hover:bg-zinc-800 text-xs">
        <span className="flex items-start gap-2 font-semibold">{o.title}{selectedOutlet?.id===o.id&&<Check className="w-4 h-4 shrink-0"/>}</span>
        <span className="block text-zinc-300 break-words">{o.subjectCategory} · {o.citationStyle} · {o.pageMargins?o.pageMargins+" margins":"Margins Unverified"} · {o.columnLayout?o.columnLayout+" columns":"Columns Unverified"}</span>
      </button>)}</div>
      {!results.length&&<p className="text-xs">No catalogue match. Try another title or enter a reviewed outlet in the publication workspace.</p>}
    </section>}
  </div>;
};
