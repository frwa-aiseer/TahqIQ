import { createHash } from "node:crypto";
import { normalizeDoi, fetchCrossrefIntegrityMetadata } from "../lib/metadataProviders";
import type { IntegrityMetadataResult } from "../lib/metadataProviders";

type Identity={doi:string; title:string; authors:string[]; year:number; journalOrVenue:string};
export type RegistryCheck={status:"Match"|"Mismatch"|"Hold"|"Unavailable"; provider:"Crossref Official Registry"; retrievedAt:string; requestUrl:string; responseSha256?:string; metadata?:Identity; integrity?:IntegrityMetadataResult; message:string;};
const norm=(value:string)=>value.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("en-US");
export function registryIdentity(source:{doi?:string;title?:string;authors?:string[];year?:number;journalOrVenue?:string}):Identity|null{
  const doi=normalizeDoi(source.doi||"").toLowerCase();
  if(!doi||typeof source.title!=="string"||!source.title.trim()||!Array.isArray(source.authors)||!source.authors.length||source.authors.some(a=>typeof a!=="string"||!a.trim())||!Number.isSafeInteger(source.year)||Number(source.year)<1000||Number(source.year)>9999||typeof source.journalOrVenue!=="string"||!source.journalOrVenue.trim())return null;
  return {doi,title:source.title.trim(),authors:source.authors.map(a=>a.trim()),year:source.year!,journalOrVenue:source.journalOrVenue.trim()};
}
export function registryIdentityMatches(a:Identity|null,b:Identity|null):boolean{
  return !!a&&!!b&&a.doi===b.doi&&norm(a.title)===norm(b.title)&&a.year===b.year&&norm(a.journalOrVenue)===norm(b.journalOrVenue)&&a.authors.length===b.authors.length&&a.authors.every((v,i)=>norm(v)===norm(b.authors[i]));
}
/** Bounded, public exact DOI lookup. No prompt, document, title, or user data leaves the workspace. */
export async function checkCrossrefRegistry(expected:Identity,fetchImpl:typeof fetch=fetch,now=()=>new Date().toISOString()):Promise<RegistryCheck>{
  const base={provider:"Crossref Official Registry" as const,retrievedAt:now(),requestUrl:`https://api.crossref.org/works/${encodeURIComponent(expected.doi)}`};
  try{
    const response=await fetchImpl(base.requestUrl,{headers:{Accept:"application/json","User-Agent":"TehqIQ/1.0"},redirect:"error",signal:AbortSignal.timeout(10_000)});
    if(!response.ok)return {...base,status:"Unavailable",message:`Crossref HTTP ${response.status}. No registry match established.`};
    if(!response.body)return {...base,status:"Unavailable",message:"Crossref response body missing."};
    const reader=response.body.getReader();const parts:Uint8Array[]=[];let size=0;
    try{while(true){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>256*1024){await reader.cancel();return {...base,status:"Unavailable",message:"Crossref response exceeded bounded size."};}parts.push(item.value);}}finally{reader.releaseLock();}
    const bytes=Buffer.concat(parts),responseSha256=createHash("sha256").update(bytes).digest("hex");
    const item=JSON.parse(bytes.toString("utf8"))?.message;
    if(!item||typeof item!=="object")return {...base,responseSha256,status:"Hold",message:"No exact registry metadata returned."};
    const metadata=registryIdentity({doi:item.DOI,title:item.title?.[0],authors:Array.isArray(item.author)?item.author.map((a:any)=>[a.family,a.given].filter((s:unknown)=>typeof s==="string"&&s.trim()).join(", ")):undefined,year:item.published?.["date-parts"]?.[0]?.[0],journalOrVenue:item["container-title"]?.[0]});
    if(!metadata||!registryIdentityMatches(expected,metadata))return {...base,responseSha256,...(metadata?{metadata}:{}),status:"Mismatch",message:"Registry DOI/title/author order/year/venue does not match exact imported identity."};
    // Missing malformed relation fields are not treated as universal clearance.
    if(!item.relation||typeof item.relation!=="object"||Array.isArray(item.relation)||!Array.isArray(item["update-to"])||Object.values(item.relation).some(v=>!Array.isArray(v)||v.some(r=>!r||typeof r!=="object"||typeof r.id!=="string"||!r.id.trim()))||item["update-to"].some((u:any)=>!u||typeof u!=="object"||typeof u.type!=="string"||!/(?:retract|correct|concern|update)/i.test(u.type)))return {...base,responseSha256,metadata,status:"Hold",message:"Registry integrity relations were incomplete; source approval blocked."};
    const integrity=await fetchCrossrefIntegrityMetadata(expected.doi,async()=>new Response(bytes,{status:200}));
    if(integrity.status!=="Clear")return {...base,responseSha256,metadata,integrity,status:"Hold",message:`Registry integrity status ${integrity.status}; source approval blocked.`};
    return {...base,responseSha256,metadata,integrity,status:"Match",message:"Exact Crossref bibliographic match; no adverse relation reported by this registry. Not universal retraction clearance, peer review, document authenticity or claim support."};
  }catch{return {...base,status:"Unavailable",message:"Crossref lookup failed or timed out; no source verification established."};}
}
