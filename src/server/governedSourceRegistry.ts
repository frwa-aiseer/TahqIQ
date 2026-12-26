import { createHash } from "node:crypto";
import { normalizeDoi, fetchCrossrefIntegrityMetadata } from "../lib/metadataProviders";
import type { IntegrityMetadataResult } from "../lib/metadataProviders";

type Identity={doi:string; title:string; authors:string[]; year:number; journalOrVenue:string};
export type RegistryCheck={status:"Match"|"Mismatch"|"Hold"|"Unavailable"; provider:"Crossref Official Registry"; retrievedAt:string; requestUrl:string; responseSha256?:string; metadata?:Identity; reconciliation?:RegistryReconciliation; reverseUpdates?:{requestUrl:string;responseSha256:string;totalResults:number}; integrity?:IntegrityMetadataResult; message:string;};
type RegistryReconciliation={provider:"Europe PMC Official Core Metadata";requestUrl:string;responseSha256:string;observedIdentity:Identity;canonicalIdentity:Identity;sharedIssn:string;method:"exact-doi-two-registry-alias-v1"};
const norm=(value:string)=>value.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("en-US");
export function registryIdentity(source:{doi?:string;title?:string;authors?:string[];year?:number;journalOrVenue?:string}):Identity|null{
  const doi=normalizeDoi(source.doi||"").toLowerCase();
  if(!doi||typeof source.title!=="string"||!source.title.trim()||!Array.isArray(source.authors)||!source.authors.length||source.authors.some(a=>typeof a!=="string"||!a.trim())||!Number.isSafeInteger(source.year)||Number(source.year)<1000||Number(source.year)>9999||typeof source.journalOrVenue!=="string"||!source.journalOrVenue.trim())return null;
  return {doi,title:source.title.trim(),authors:source.authors.map(a=>a.trim()),year:source.year!,journalOrVenue:source.journalOrVenue.trim()};
}
export function registryIdentityMatches(a:Identity|null,b:Identity|null):boolean{
  return !!a&&!!b&&a.doi===b.doi&&norm(a.title)===norm(b.title)&&a.year===b.year&&norm(a.journalOrVenue)===norm(b.journalOrVenue)&&a.authors.length===b.authors.length&&a.authors.every((v,i)=>norm(v)===norm(b.authors[i]));
}
const titleAlias=(v:string)=>norm(v).replace(/[‐‑‒–—−]/g,"-").replace(/\.$/,"");
const authorAlias=(v:string)=>norm(v).replace(/\.(?=\s|$)/g,"").replace(/\s+/g," ");
const validIssn=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{3}[\dX]$/i.test(v);
function canonicalAliasMatch(a:Identity,b:Identity){return a.doi===b.doi&&a.year===b.year&&titleAlias(a.title)===titleAlias(b.title)&&norm(a.journalOrVenue)===norm(b.journalOrVenue)&&a.authors.length===b.authors.length&&a.authors.every((v,i)=>authorAlias(v)===authorAlias(b.authors[i]));}
async function reconcileEuropePmc(expected:Identity,metadata:Identity,issns:unknown,fetchImpl:typeof fetch):Promise<RegistryReconciliation|null>{
 if(expected.doi!==metadata.doi||expected.year!==metadata.year||titleAlias(expected.title)!==titleAlias(metadata.title)||!Array.isArray(issns)||!issns.some(validIssn))return null;
 const requestUrl=`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI%3A${encodeURIComponent(expected.doi)}&resultType=core&format=json&pageSize=2`;
 const response=await fetchImpl(requestUrl,{headers:{Accept:"application/json","User-Agent":"TehqIQ/1.0"},redirect:"error",signal:AbortSignal.timeout(10_000)});if(!response.ok||!response.body)return null;
 const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0;try{while(true){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>512*1024){await reader.cancel();return null;}parts.push(item.value);}}finally{reader.releaseLock();}
 const bytes=Buffer.concat(parts),data=JSON.parse(bytes.toString("utf8")),items=data?.resultList?.result;if(data?.hitCount!==1||!Array.isArray(items)||items.length!==1)return null;const item=items[0],journal=item?.journalInfo?.journal;
 const foundIssn=[journal?.issn,journal?.essn].filter(validIssn).find(x=>issns.includes(x));if(!foundIssn)return null;
 const observedVenue=[journal?.title,journal?.medlineAbbreviation,journal?.isoabbreviation].find(v=>typeof v==="string"&&norm(v)===norm(expected.journalOrVenue));
 const compactAuthors=typeof item.authorString==="string"?item.authorString.split(",").map((a:string)=>a.trim().replace(/\.$/,"")):[];
 const observed=registryIdentity({doi:item.doi,title:item.title,authors:compactAuthors,year:Number(item.pubYear),journalOrVenue:observedVenue});
 const canonical=registryIdentity({doi:item.doi,title:item.title,authors:Array.isArray(item.authorList?.author)?item.authorList.author.map((a:any)=>[a.lastName,a.firstName].filter(v=>typeof v==="string"&&v.trim()).join(", ")):undefined,year:Number(item.pubYear),journalOrVenue:journal?.title});
 if(!observed||!canonical||observed.doi!==expected.doi||observed.year!==expected.year||titleAlias(observed.title)!==titleAlias(expected.title)||norm(observed.journalOrVenue)!==norm(expected.journalOrVenue)||observed.authors.length!==expected.authors.length||!observed.authors.every((a,i)=>authorAlias(a)===authorAlias(expected.authors[i]))||!canonicalAliasMatch(canonical,metadata))return null;
 return {provider:"Europe PMC Official Core Metadata",requestUrl,responseSha256:createHash("sha256").update(bytes).digest("hex"),observedIdentity:expected,canonicalIdentity:canonical,sharedIssn:foundIssn,method:"exact-doi-two-registry-alias-v1"};
}
export function registryResultMatches(expected:Identity,result:RegistryCheck):boolean{
 if(!result.metadata)return false;if(registryIdentityMatches(expected,result.metadata))return true;const r=result.reconciliation;
 return !!r&&r.provider==="Europe PMC Official Core Metadata"&&r.method==="exact-doi-two-registry-alias-v1"&&/^[a-f0-9]{64}$/.test(r.responseSha256)&&validIssn(r.sharedIssn)&&r.requestUrl===`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=DOI%3A${encodeURIComponent(expected.doi)}&resultType=core&format=json&pageSize=2`&&!!registryIdentity(r.observedIdentity||{})&&!!registryIdentity(r.canonicalIdentity||{})&&registryIdentityMatches(expected,r.observedIdentity)&&canonicalAliasMatch(r.canonicalIdentity,result.metadata);
}
/** Crossref update notices point TO the original DOI. Missing optional update-to on
 * the original work is not proof of no notice. Ask the official reverse filter. */
async function checkReverseUpdates(doi:string,fetchImpl:typeof fetch){
 const requestUrl=`https://api.crossref.org/works?filter=updates%3A${encodeURIComponent(doi)}&rows=1`;
 const response=await fetchImpl(requestUrl,{headers:{Accept:"application/json","User-Agent":"TehqIQ/1.0"},redirect:"error",signal:AbortSignal.timeout(20_000)});
 if(!response.ok||!response.body)return null;const reader=response.body.getReader(),parts:Uint8Array[]=[];let size=0;try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>256*1024){await reader.cancel();return null;}parts.push(r.value);}}finally{reader.releaseLock();}
 const bytes=Buffer.concat(parts),d=JSON.parse(bytes.toString("utf8")),count=d?.message?.["total-results"],items=d?.message?.items;
 if(d?.status!=="ok"||!Number.isSafeInteger(count)||count<0||!Array.isArray(items)||items.length!==Math.min(1,count))return null;
 return {requestUrl,responseSha256:createHash("sha256").update(bytes).digest("hex"),totalResults:count};
}
/** Bounded, public exact DOI lookup. No prompt, document, title, or user data leaves the workspace. */
export async function checkCrossrefRegistry(expected:Identity,fetchImpl:typeof fetch=fetch,now=()=>new Date().toISOString(),allowEuropePmcReconciliation=false):Promise<RegistryCheck>{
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
    let reconciliation:RegistryReconciliation|null=null;
    if(metadata&&!registryIdentityMatches(expected,metadata)&&allowEuropePmcReconciliation)try{reconciliation=await reconcileEuropePmc(expected,metadata,item.ISSN,fetchImpl);}catch{/* no reconciliation; hold mismatch */}
    if(!metadata||!registryIdentityMatches(expected,metadata)&&!reconciliation)return {...base,responseSha256,...(metadata?{metadata}:{}),status:"Mismatch",message:"Registry DOI/title/author order/year/venue does not match exact imported identity. An authorized exact Europe PMC core lookup may reconcile publisher naming differences."};
    // Missing malformed relation fields are not treated as universal clearance.
    const matched={...base,responseSha256,metadata,...(reconciliation?{reconciliation}:{})};
    if(!item.relation||typeof item.relation!=="object"||Array.isArray(item.relation)||Object.values(item.relation).some(v=>!Array.isArray(v)||v.some(r=>!r||typeof r!=="object"||typeof r.id!=="string"||!r.id.trim()))||item["update-to"]!==undefined&&(!Array.isArray(item["update-to"])||item["update-to"].some((u:any)=>!u||typeof u!=="object"||typeof u.type!=="string"||!/(?:retract|correct|concern|update)/i.test(u.type)))||item["updated-by"]!==undefined&&(!Array.isArray(item["updated-by"])||item["updated-by"].length>0))return {...matched,status:"Hold",message:"Registry integrity relations were incomplete or report an update; source approval blocked."};
    let reverseUpdates:Awaited<ReturnType<typeof checkReverseUpdates>>=null;
    if(item["update-to"]===undefined){try{reverseUpdates=await checkReverseUpdates(expected.doi,fetchImpl);}catch{/* scoped reverse lookup unavailable */}if(!reverseUpdates||reverseUpdates.totalResults!==0)return {...matched,...(reverseUpdates?{reverseUpdates}:{}),status:"Hold",message:reverseUpdates?"Crossref reverse lookup returned an update notice; source approval held for review.":"Crossref omitted optional update-to and reverse update lookup is unavailable; integrity remains unresolved."};}
    const integrity=await fetchCrossrefIntegrityMetadata(expected.doi,async()=>new Response(bytes,{status:200}));
    if(integrity.status!=="Clear")return {...matched,...(reverseUpdates?{reverseUpdates}:{}),integrity,status:"Hold",message:`Registry integrity status ${integrity.status}; source approval blocked.`};
    return {...matched,...(reverseUpdates?{reverseUpdates}:{}),integrity,status:"Match",message:reconciliation?"Exact DOI matched across Crossref and Europe PMC with verified full author names, original aliases, year and shared ISSN. No universal retraction clearance, peer review or claim support inferred.":"Exact Crossref bibliographic match; no adverse relation reported by this registry. Not universal retraction clearance, peer review, document authenticity or claim support."};
  }catch{return {...base,status:"Unavailable",message:"Crossref lookup failed or timed out; no source verification established."};}
}
