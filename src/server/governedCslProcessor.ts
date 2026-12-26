import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {resolve,join,isAbsolute} from "node:path";
import {digestWorkflowPayload as digest} from "./durableWorkflowOrchestrator";
import {generateReviewCSL} from "./governedStructuredFormats";

export const CSL_STYLES={
 "chicago-author-date":{id:"http://www.zotero.org/styles/chicago-author-date",filename:"chicago-author-date.csl",title:"Chicago 18th author-date",format:"author-date",sha256:"002fade78d7e4fe9d42936a16b43a8066b097013f6255df40b1bfba6631eff9b"},
 "ieee":{id:"http://www.zotero.org/styles/ieee",filename:"ieee.csl",title:"IEEE",format:"numeric",sha256:"c8f17757889a834a38165e791994e9f0b79e228fc909c797876b6ca6f6138737"},
} as const;
export type StyleKey=keyof typeof CSL_STYLES;
type Entry=Parameters<typeof generateReviewCSL>[0][number];
export type ScopedCitation={sectionId:string;sourceScope?:string;label:string;key:string;sourceId:string;sourceDigest:string};
const revision="cb48cd7d87775107205251303bc04bd37065885d";
const processor="Pandoc 3.1.11.1 built-in citeproc";
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
const scope="Separate citation-format review preview: exact bound source metadata and scoped reference labels only; not rewritten manuscript text, official outlet conformance, or publication approval.";
type StyleSelection={styleKey:StyleKey|null;requestedStyle:string|null;basis:"Explicit preview"|"Researcher-reported outlet"|"Unavailable";profileDigest:string|null};
export function resolveGovernedCslStyle(explicit:string|null,outlet?:{profileDigest:string;requirements:Array<{field:string;value:unknown;state:string}>}|null):StyleSelection{
 const reported=outlet?.requirements.find(r=>r.field==="referenceStyle");
 const requestedStyle=explicit??(typeof reported?.value==="string"?reported.value:null);
 const value=requestedStyle?.trim().toLowerCase();
 const styleKey=value&&["chicago-author-date","http://www.zotero.org/styles/chicago-author-date","https://www.zotero.org/styles/chicago-author-date","chicago 18th author-date","chicago manual of style 18th edition (author-date)"].includes(value)?"chicago-author-date":value&&["ieee","http://www.zotero.org/styles/ieee","https://www.zotero.org/styles/ieee","ieee reference guide version 11.29.2023"].includes(value)?"ieee":null;
 return {styleKey,requestedStyle,basis:styleKey?(explicit!==null?"Explicit preview":"Researcher-reported outlet"):"Unavailable",profileDigest:outlet?.profileDigest??null};
}
function flatten(inlines:any):string{
 if(!Array.isArray(inlines))throw Error("Invalid citation inline");
 return inlines.map(n=>{
  if(n?.t==="Str"&&typeof n.c==="string")return n.c;
  if(["Space","SoftBreak","LineBreak"].includes(n?.t))return " ";
  if(["Emph","Strong","SmallCaps","Superscript","Subscript","Strikeout","Underline"].includes(n?.t))return flatten(n.c);
  if(["Span","Link","Quoted"].includes(n?.t)&&Array.isArray(n.c))return flatten(n.c[1]);
  throw Error("Unsupported citation rendering");
 }).join("");
}
type Runtime={binary:string;styleRoot:string};
export function configuredCslRuntime(env:Record<string,string|undefined>=process.env):Runtime{
 const binary=env.TEHQIQ_CSL_PANDOC_BINARY?.trim()||"/usr/bin/pandoc";
 if(!isAbsolute(binary)||/[\r\n\0]/.test(binary))throw Error("CSL processor path must be an exact absolute operator-configured path.");
 return {binary,styleRoot:resolve(process.cwd(),"assets/csl")};
}
export function renderGovernedCsl(entries:Entry[],mapping:ScopedCitation[],selection:StyleSelection,runtime?:Runtime){
 const unavailable=(reason:string)=>({status:"Unavailable" as const,publicationReady:false,officialOutletVerified:false,selection,reason,scope,inText:[],bibliography:[]});
 if(!selection.styleKey)return unavailable("No exact bundled compatible CSL style selected or reported; no automatic substitution.");
 const style=CSL_STYLES[selection.styleKey];
 if(!entries.length||entries.length>200||!mapping.length||mapping.length>400||entries.some(e=>!/^ref[a-f0-9]{24}$/.test(e.key))||new Set(entries.map(e=>e.key)).size!==entries.length)return unavailable("Bounded exact source metadata required.");
 const keys=new Set(entries.map(e=>e.key));
 if(mapping.some(m=>!keys.has(m.key))||new Set(mapping.map(m=>m.key)).size!==keys.size)return unavailable("Scoped citation does not resolve every exact reference.");
 let work:string|undefined;
 try{
  const actual=runtime??configuredCslRuntime();
  const path=resolve(actual.styleRoot,style.filename),xml=readFileSync(path);
  if(xml.length>200_000||sha(xml)!==style.sha256)return unavailable("Pinned CSL style file missing or digest mismatch.");
  work=mkdtempSync(join(tmpdir(),"tehqiq-csl-"));
  const env={PATH:"/usr/bin:/bin",HOME:work,LANG:"C.UTF-8",LC_ALL:"C.UTF-8"};
  const check=spawnSync(actual.binary,["--version"],{cwd:work,env,timeout:3000,maxBuffer:8192,encoding:"utf8"});
  if(check.error||check.status!==0||!check.stdout.startsWith("pandoc 3.1.11.1\n"))return unavailable("Supported local Pandoc 3.1.11.1 citeproc runtime unavailable.");
  const metadata=generateReviewCSL(entries).map(({note:_,...item})=>item);
  const refBytes=Buffer.from(JSON.stringify(metadata));
  if(refBytes.length>300_000)return unavailable("Citation metadata exceeds bounded local input.");
  writeFileSync(join(work,"references.json"),refBytes,{mode:0o600});writeFileSync(join(work,"style.csl"),xml,{mode:0o600});
  // Scope groups use the first citation occurrence ordering of the immutable package
  // mapping. Each scoped label is formatted in one processor invocation; this is not
  // a replacement of the exact approved manuscript prose or source-label cluster.
  const input=mapping.map(m=>"[@"+m.key+"]").join("\n\n");
  const rendered=spawnSync(actual.binary,["--sandbox","--citeproc","--from=markdown","--to=json","--bibliography=references.json","--csl=style.csl","--metadata=lang:en-US","--fail-if-warnings"],{cwd:work,env,input,timeout:10000,maxBuffer:2_000_000,encoding:"utf8"});
  if(rendered.error||rendered.status!==0||rendered.stderr.trim())return unavailable("Local CSL processing failed or exceeded bounds; no fallback formatting.");
  const doc=JSON.parse(rendered.stdout);
  if(!Array.isArray(doc.blocks)||doc.blocks.length!==mapping.length+1)return unavailable("Citation output structure not recognized.");
  const inText=mapping.map((m,i)=>{
   const p=doc.blocks[i],citation=p?.c?.[0];
   if(p?.t!=="Para"||p.c.length!==1||citation?.t!=="Cite"||citation.c?.[0]?.length!==1||citation.c[0][0].citationId!==m.key)throw Error("Citation mapping changed");
   const text=flatten(citation.c[1]);if(!text.trim())throw Error("Empty citation");
   return {...m,text};
  });
  const b=doc.blocks.at(-1);
  if(b?.t!=="Div"||b.c?.[0]?.[0]!=="refs"||!Array.isArray(b.c?.[1])||b.c[1].length!==entries.length)throw Error("Bibliography mismatch");
  const bibliography=b.c[1].map((entry:any)=>{
   const id=entry.c?.[0]?.[0],blocks=entry.c?.[1],key=typeof id==="string"&&id.startsWith("ref-")?id.slice(4):"";
   if(entry.t!=="Div"||!keys.has(key)||!Array.isArray(blocks)||blocks.some((p:any)=>!["Para","Plain"].includes(p.t)))throw Error("Unexpected bibliography entry");
   const text=blocks.map((p:any)=>flatten(p.c)).join("\n");if(!text.trim())throw Error("Empty bibliography");
   return {key,text};
  });
  if(new Set(bibliography.map((b:any)=>b.key)).size!==keys.size)throw Error("Duplicate bibliography entries");
  return {status:"Rendered review-only CSL" as const,publicationReady:false,officialOutletVerified:false,selection,style:{...style,upstreamRevision:revision,license:"CC BY-SA 3.0"},processor,format:"Plain-text preview of genuine CSL citeproc output (no typography certification)",scope,metadataDigest:digest(metadata),mappingDigest:digest(mapping),inText,bibliography};
 }catch{return unavailable("Pinned local style or bounded citeproc runtime unavailable, unsupported output or malformed metadata.");}
 finally{if(work)rmSync(work,{recursive:true,force:true});}
}
