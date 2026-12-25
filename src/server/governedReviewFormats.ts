import {currentOptionalLiteratureSupplement} from "./literatureRetrievalRoutes";
import {currentFactualCover} from "./governedCoverLetter";
import {renderGovernedCsl,resolveGovernedCslStyle} from "./governedCslProcessor";
import {buildGovernedJournalCompliance} from "../lib/governedJournalCompliance";
import {boundedAiDisclosure} from "./governedAiLedger";
import {currentComparisonVisuals} from "./governedResultVisuals";
import {createHash,randomUUID} from "node:crypto";
import {Document,Packer,Paragraph,TextRun,HeadingLevel} from "docx";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {resolveCurrentSpecialistPackage,resolveCurrentCompliancePackage,resolvePackageOutletProfile,inspectSubmissionPreflight} from "./governedPublicationRoutes";
import {resolveDeclarationExportSummary} from "./governedDeclarationsRoutes";
import {generateGovernedReviewPdf,ReviewPdfUnavailableError} from "./governedReviewPdf";
import {generateReviewRIS,generateReviewCSL,generateReviewJats,bindReviewTexts,assertReviewCitations,assertReviewText} from "./governedStructuredFormats";
import {publicationRoot} from "./publicationDraftHeads";
import {resolveSpecialistExportSummary} from "./governedSpecialistReviewRoutes";
type Ctx={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Citation={label:string;sourceScope?:string;sourceId:string;title:string;authors:string[];year?:number;venue:string;doi:string;sourceCheckId:string;sourceDigest:string};
type File={filename:string;mime:string;bytes:Buffer};
type Snapshot={exactReviewText:Record<string,string>;package:Awaited<ReturnType<typeof resolveCurrentSpecialistPackage>>;declarations:Awaited<ReturnType<typeof resolveDeclarationExportSummary>>;specialist:Awaited<ReturnType<typeof resolveSpecialistExportSummary>>};
const fail=(message:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"|"UNAUTHORIZED_SCOPE"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code);};
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
const clean=(s:string)=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,"�");
const sort=(v:any):any=>Array.isArray(v)?v.map(sort):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;
const json=(v:unknown)=>Buffer.from(JSON.stringify(sort(v),null,2),"utf8");
const latexMap:Record<string,string>={"\\":"\\textbackslash{}","{":"\\{","}":"\\}","$":"\\$","&":"\\&","#":"\\#","%":"\\%","_":"\\_","^":"\\textasciicircum{}","~":"\\textasciitilde{}","<":"\\textless{}",">":"\\textgreater{}"};
export const escapeReviewLatex=(s:string)=>clean(s).replace(/[\\{}$&#%_^~<>]/g,c=>latexMap[c]);
const csvFree=(s:string)=>s.replace(/[\r\n\t\u0085\u2028\u2029]+/g," ");
const file=(filename:string,mime:string,bytes:Buffer|string):File=>({filename,mime,bytes:Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes,"utf8")});
const mime={text:"text/plain;charset=utf-8",json:"application/json;charset=utf-8",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",zip:"application/zip",bib:"application/x-bibtex",latex:"application/x-tex",ris:"application/x-research-info-systems;charset=utf-8",jats:"application/xml;charset=utf-8",pdf:"application/pdf"};
function references(s:Pick<Snapshot,"package">){
 const unique=new Map<string,Citation>(),mapping:{sectionId:string;sourceScope?:string;label:string;key:string;sourceId:string;sourceDigest:string}[]=[];
 for(const section of s.package.manifest.selectedSections)for(const raw of section.citations){
  const c=raw as Citation;
  if(!c||typeof c.doi!=="string"||!/^10\.\d{4,9}\/[^\s]+$/i.test(c.doi)||typeof c.sourceId!=="string"||typeof c.title!=="string"||!Array.isArray(c.authors)||!c.authors.every(x=>typeof x==="string")||typeof c.venue!=="string"||!c.sourceCheckId||!c.sourceDigest||!c.label)return fail("Unsupported or malformed bound literature citation; cannot create bibliography.");
  const doi=c.doi.toLowerCase(),prior=unique.get(doi);
  if(prior&&digest({title:prior.title,authors:prior.authors,year:prior.year??null,venue:prior.venue,sourceId:prior.sourceId,sourceDigest:prior.sourceDigest})!==digest({title:c.title,authors:c.authors,year:c.year??null,venue:c.venue,sourceId:c.sourceId,sourceDigest:c.sourceDigest}))return fail("Conflicting current metadata for same DOI; reconcile source before bibliography.");
  unique.set(doi,c);const key="ref"+sha(Buffer.from(doi)).slice(0,24);
  {const prior=mapping.find(x=>x.sectionId===section.sectionId&&x.sourceScope===c.sourceScope&&x.label===c.label);if(prior){if(prior.key!==key||prior.sourceId!==c.sourceId||prior.sourceDigest!==c.sourceDigest)return fail("Conflicting source-scoped citation mapping.");continue;}}
  mapping.push({sectionId:section.sectionId,...(c.sourceScope?{sourceScope:c.sourceScope}:{}),label:c.label,key,sourceId:c.sourceId,sourceDigest:c.sourceDigest});
 }
 return {entries:[...unique].sort(([a],[b])=>a.localeCompare(b)).map(([doi,c])=>({...c,key:"ref"+sha(Buffer.from(doi)).slice(0,24)})),mapping};
}
function bib(citations:ReturnType<typeof references>["entries"]){
 assertReviewCitations(citations);const field=(v:string)=>escapeReviewLatex(csvFree(v));return "% REVIEW ONLY — exact bound metadata; no outlet formatting or publication approval.\n"+citations.map(c=>[
  "@misc{"+c.key+",","  title = {"+field(c.title)+"},",...(c.authors.length?["  author = {"+c.authors.map(a=>"{"+field(a)+"}").join(" and ")+"},"]:[]),...(Number.isInteger(c.year)&&Number(c.year)>=1&&Number(c.year)<=9999?["  year = {"+c.year+"},"]:[]),...(c.venue?["  howpublished = {"+field(c.venue)+"},"]:[]),"  doi = {"+field(c.doi)+"}","}"
 ].join("\n")).join("\n\n")+"\n";
}
function reviewText(s:Snapshot){
 const lines=["Governance — REVIEW ONLY",s.declarations.status,"All listed authors personally reviewed: "+(s.declarations.allAuthorsAttested?"Yes":"No — Hold"),"Official ethics/consent verified: No — Hold",...s.declarations.authors.map(a=>a.publicationName+" — "+a.status+"; affiliation: "+(a.affiliation||"Not recorded")+"; corresponding: "+(a.correspondingAuthor===true?"Yes":a.correspondingAuthor===false?"No":"Not recorded")+"; ORCID: "+(a.orcid||"Not recorded")+" (reported only); CRediT: "+(a.creditRoles.join(", ")||"Not recorded")+"; review timestamp: "+(a.reviewedAt||"Not recorded")+"; reported contribution: "+a.contribution),...s.declarations.declarations.map((d:any)=>d.category+": "+d.state+" — "+d.rationale),"Specialist: "+s.specialist.status,...s.specialist.reviews.map(r=>r.overall+"; unresolved: "+r.unresolved.join(", ")+"; owner response recorded: "+(r.ownerResponseRecorded?"Yes":"No")),"Final publication readiness: No. No submission authorized."];
 return lines;
}
/** Exact reviewed text is never reconstructed from rendered Markdown. Newlines in Word/TeX
 * are layout breaks; the section hashes bind the original text, including exact whitespace. */
export function reviewFormatLines(s:{title:string;packageDigest:string;manifestSha256:string;manuscriptSha256:string;sections:Parameters<typeof bindReviewTexts>[1];exactReviewText:Record<string,string>},mapping:ReturnType<typeof references>["mapping"]){
 const lines:{heading:0|1|2;text:string}[]=[{heading:1,text:s.title},{heading:0,text:"Review package SHA-256: "+s.packageDigest},{heading:0,text:"Source manifest SHA-256: "+s.manifestSha256},{heading:0,text:"Source manuscript SHA-256: "+s.manuscriptSha256}];
 for(const section of bindReviewTexts(s.exactReviewText,s.sections)){
  lines.push({heading:2,text:section.title},...section.text.split(/\r\n|\r|\n/).map(text=>({heading:0 as const,text})),{heading:0,text:"Exact reviewed section SHA-256: "+section.textSha256});
  const links=mapping.filter(m=>m.sectionId===section.sectionId);
  if(links.length)lines.push({heading:0,text:"Manifest-bound source labels (not a final inline citation style): "+links.map(m=>(m.sourceScope?"Source scope "+m.sourceScope+" ":"")+"["+m.label+"] -> "+m.key).join("; ")});
 }
 lines.forEach(l=>assertReviewText(l.text,"formatted manuscript",true));return lines;
}
function currentLines(s:Snapshot,r:ReturnType<typeof references>){return reviewFormatLines({title:s.package.manifest.title,packageDigest:s.package.packageDigest,manifestSha256:s.package.manifestSha256,manuscriptSha256:s.package.manuscriptSha256,sections:s.package.manifest.selectedSections,exactReviewText:s.exactReviewText},r.mapping);}
async function docx(s:Snapshot,r:ReturnType<typeof references>){
 const paras=[new Paragraph({text:"REVIEW ONLY — NOT FOR SUBMISSION",heading:HeadingLevel.TITLE}),...currentLines(s,r).map(l=>new Paragraph({...(l.heading?{heading:l.heading===1?HeadingLevel.HEADING_1:HeadingLevel.HEADING_2}:{}),children:[new TextRun({text:l.text,size:22})]})),...reviewText(s).map(l=>new Paragraph({text:l})),new Paragraph({text:"Bound literature references (not final outlet formatting)",heading:HeadingLevel.HEADING_2}),...r.entries.map(c=>new Paragraph({text:c.key+" — "+c.authors.join("; ")+" · "+(c.year??"Year unknown")+" · "+c.title+" · "+c.venue+" · DOI: "+c.doi}))];
 return Buffer.from(await Packer.toBuffer(new Document({title:"REVIEW ONLY manuscript",creator:"TehqIQ review export",description:"Incomplete draft; not authorized for publication",sections:[{children:paras}]})));
}
function tex(s:Snapshot,r:ReturnType<typeof references>){
 const paras=currentLines(s,r).map(l=>l.heading?"\\section*{"+escapeReviewLatex(l.text)+"}":escapeReviewLatex(l.text)+"\\par").join("\n");
 return "\\documentclass[11pt]{article}\n\\usepackage{fontspec}\n\\begin{document}\n\\section*{REVIEW ONLY -- NOT FOR SUBMISSION}\n"+paras+"\n\\section*{Governance}\n"+reviewText(s).map(l=>escapeReviewLatex(l)+"\\par").join("\n")+"\n"+(r.entries.length?"\\nocite{"+r.entries.map(c=>c.key).join(",")+"}\n\\bibliographystyle{plain}\n\\bibliography{references-REVIEW-ONLY}\n":"No bound literature references available.\\par\n")+"\\end{document}\n";
}
// Narrow deterministic stored ZIP (no compression, ZIP64, symlinks or user entry names).
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(b:Buffer){let c=0xffffffff;for(const n of b)c=crcTable[(c^n)&255]^(c>>>8);return(c^0xffffffff)>>>0;}
export function reviewZip(files:File[]){
 if(!files.length||files.length>20||new Set(files.map(f=>f.filename)).size!==files.length||files.some(f=>!/^[a-zA-Z0-9-]+\.[a-zA-Z0-9]+$/.test(f.filename)))return fail("Unsafe or duplicate archive entries.");
 const locals:Buffer[]=[],central:Buffer[]=[];let offset=0;
 for(const f of files){const n=Buffer.from(f.filename),b=f.bytes,crc=crc32(b);if(b.length>4_000_000||offset+b.length>12_000_000)return fail("Archive size limit.");
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(b.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(n.length,26);
  const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50,0);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(33,14);d.writeUInt32LE(crc,16);d.writeUInt32LE(b.length,20);d.writeUInt32LE(b.length,24);d.writeUInt16LE(n.length,28);d.writeUInt32LE(offset,42);
  locals.push(h,n,b);central.push(d,n);offset+=h.length+n.length+b.length;
 }
 const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(files.length,8);e.writeUInt16LE(files.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(offset,16);return Buffer.concat([...locals,cd,e]);
}
type PackageRequest={packageId:string;packageDigest:string};
const obj=(v:unknown):v is Record<string,any>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const packageIdPattern=/^reviewpackage-[a-f0-9]{48}$/,shaPattern=/^[a-f0-9]{64}$/,jobPattern=/^reviewexport-[a-f0-9]{32}$/;
function packageRequest(b:unknown,selected=false):PackageRequest&{selectedArtifactIds:string[]}{
 if(!obj(b)||typeof b.packageId!=="string"||typeof b.packageDigest!=="string"||!packageIdPattern.test(b.packageId)||!shaPattern.test(b.packageDigest))return fail("Exact review package ID and digest required.","INVALID_OPERATION_REQUEST");
 const keys=Object.keys(b).sort().join("|");
 if(keys!=="packageDigest|packageId"&&!(selected&&keys==="packageDigest|packageId|selectedArtifactIds"))return fail("Only exact package identity and explicit optional selections accepted.","INVALID_OPERATION_REQUEST");
 const ids=Object.hasOwn(b,"selectedArtifactIds")?b.selectedArtifactIds:[];
 if(!Array.isArray(ids)||ids.length>4||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=="string"||!/^review(?:results|visuals|cover|literature)-[a-f0-9]{48}$/.test(id)))return fail("Unknown or ambiguous selected review artifact IDs.","INVALID_OPERATION_REQUEST");
 return {packageId:b.packageId,packageDigest:b.packageDigest,selectedArtifactIds:ids};
}
const storeOf=(c:Ctx)=>c.store??fail("Durable review export store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
function cacheReads(original:WorkflowTransaction):WorkflowTransaction{
 const cache=new Map<string,Promise<unknown|null>>(),lists=new Map<string,Promise<Array<{id:string;data:unknown}>>>();return {...(original.list?{list:(path:string,limit:number)=>{const k=path+":"+limit;let v=lists.get(k);if(!v){v=original.list!(path,limit);lists.set(k,v);}return v;}}:{}),get:path=>{let value=cache.get(path);if(!value){value=original.get(path);cache.set(path,value);}return value;},create:()=>fail("Read-only export snapshot."),set:()=>fail("Read-only export snapshot.")};
}
function optionalResult(pkg:Snapshot["package"],projectId:string){
 const results=pkg.manifest.selectedSections.filter(s=>s.kind==="Results");
 if(results.length!==1||!results[0].evidenceLinks.length)return null;
 const r=results[0],binding={projectId,packageId:pkg.id,packageDigest:pkg.packageDigest,sectionId:r.sectionId,draftId:r.draftId,draftDigest:r.draftDigest,reviewDigest:r.reviewDigest,textSha256:r.textSha256,evidenceDigest:digest(r.evidenceLinks),numericEvidenceDigest:digest(r.numericEvidence)};
 const id="reviewresults-"+digest(binding).slice(0,48);
 // These are the already-curated public evidence links from the exact immutable reviewed package;
 // never copy underlying dataset, original full-text, or legacy client table/figure records.
 return {id,label:"Reviewed Results provenance (JSON supplement)",filename:"results-provenance-REVIEW-ONLY.json",binding,links:r.evidenceLinks,numericEvidence:r.numericEvidence};
}
const unsupported=[{kind:"Other supplementary files",reason:"No independently reviewed Public file-export receipt is available in this workflow; private uploads are not eligible."}];
type OptionalCandidates={result:ReturnType<typeof optionalResult>;visual:Awaited<ReturnType<typeof currentComparisonVisuals>>;cover:Awaited<ReturnType<typeof currentFactualCover>>;literature:Awaited<ReturnType<typeof currentOptionalLiteratureSupplement>>};
function optionalAvailability({result,visual,cover,literature}:OptionalCandidates,ids:string[]=[]){
 const row=(kind:string,candidate:{id:string}|null,filenames:string[],state:"Eligible"|"Needs review"|"Withdrawn"|"Unavailable",reason:string)=>({kind,id:candidate?.id??null,filenames:state==="Eligible"?filenames:[],state,selected:state==="Eligible"&&!!candidate&&ids.includes(candidate.id),reason});
 const state=(candidate:{reviewed:boolean;withdrawn:boolean}|null)=>!candidate?"Unavailable" as const:candidate.withdrawn?"Withdrawn" as const:candidate.reviewed?"Eligible" as const:"Needs review" as const;
 const reason=(candidate:{reviewed:boolean;withdrawn:boolean}|null,unavailable:string)=>!candidate?unavailable:candidate.withdrawn?"Exact artifact review is withdrawn; it cannot be selected.":candidate.reviewed?"Exact current artifact separately reviewed and eligible for explicit selection.":"Separate owner review of this exact artifact is required before selection.";
 return [row("Reviewed Results provenance supplement",result,result?[result.filename]:[],result?"Eligible":"Unavailable",result?"Exact one current reviewed Results section with evidence linkage.":"No exact single current reviewed Results section with evidence linkage."),
 row("Scientific table and figure",visual,visual?.binding.files.map(f=>f.filename)??[],state(visual),reason(visual,"Only a single current reviewed Welch, paired Student-t, or independent-group bootstrap comparison is currently supported.")),
 row("Cover letter",cover,cover?[cover.file.filename]:[],state(cover),reason(cover,"No eligible current reported outlet and bounded exact manuscript title; no factual draft generated.")),
 row("Optional Literature Review",literature,literature?[literature.filename]:[],literature?"Eligible":"Unavailable",literature?"Exact current separately owner-reviewed distinct Literature Review.":"No current separately owner-reviewed distinct Literature Review available for explicit selection (absent, stale or withdrawn).")];
}
async function optionalCandidates(c:Ctx,t:WorkflowTransaction,pkg:Snapshot["package"]):Promise<OptionalCandidates>{return {result:optionalResult(pkg,c.projectId),visual:await currentComparisonVisuals(c,t,pkg),cover:await currentFactualCover(c,t,pkg),literature:await currentOptionalLiteratureSupplement(c,t,pkg)};}
export async function listReviewExportOptions(c:Ctx,b:unknown){const body=packageRequest(b);return storeOf(c).transaction(async t=>{const pkg=await resolveCurrentSpecialistPackage(c,t,body.packageId,body.packageDigest),candidates=await optionalCandidates(c,t,pkg),{result,visual,cover,literature}=candidates,availability=optionalAvailability(candidates);return {status:"review-export-options",publicationReady:false,packageId:pkg.id,packageDigest:pkg.packageDigest,options:[...(result?[{id:result.id,label:result.label,filename:result.filename,bindingDigest:digest(result.binding)}]:[]),...(visual?.reviewed?[{id:visual.id,label:"Reviewed comparison table and interval figure",filename:visual.rendered.files[0].filename,bindingDigest:visual.artifactDigest}]:[]),...(cover?.reviewed?[{id:cover.id,label:"Reviewed factual cover-letter draft",filename:cover.file.filename,bindingDigest:cover.artifactDigest}]:[]),...(literature?[{id:literature.id,label:literature.label,filename:literature.filename,bindingDigest:digest(literature.binding)}]:[])],availability,cover:cover?{id:cover.id,artifactDigest:cover.artifactDigest,content:cover.content,file:cover.file,reviewed:cover.reviewed,withdrawn:cover.withdrawn}:null,visual:visual?{id:visual.id,artifactDigest:visual.artifactDigest,reviewed:visual.reviewed,withdrawn:visual.withdrawn,summary:visual.rendered.body,previewSvgBase64:visual.rendered.files[1].bytes.toString("base64"),files:visual.binding.files}:null,unavailable:[...unsupported,...availability.filter(r=>r.state!=="Eligible").map(({kind,state,reason})=>({kind,reason:state+" — "+reason}))]};});}

async function currentExportVersion(c:Ctx,t:WorkflowTransaction,pkg:Snapshot["package"]){
 const project=await t.get("projects/"+c.projectId),wrapper=await t.get(publicationRoot(c.projectId)+"/publicationPackages/"+pkg.id);
 if(!obj(project)||project.ownerUid!==c.actor.uid||project.members?.[c.actor.uid]!=="Owner"||project.dataSensitivity!=="Public"||!obj(wrapper)||!obj(wrapper.package)||wrapper.packageDigest!==pkg.packageDigest||digest(wrapper.package)!==pkg.packageDigest)return fail("Exact current export scope required.");
 const p=wrapper.package,manuscriptVersion=p.projectVersion,manuscriptRevision=p.projectRevision,currentProjectVersion=project.version||1,currentProjectRevision=project.trustedTransitionIntegrity?.revision||0;
 if([manuscriptVersion,manuscriptRevision,currentProjectVersion,currentProjectRevision].some(n=>!Number.isSafeInteger(n)||n<0))return fail("Invalid trusted export version.");
 let targetOutlet:{id:string;version:number;profileDigest:string;verifiedSource:false}|null=null;
 if(pkg.manifest.outlet){const o=pkg.manifest.outlet,profile=await resolvePackageOutletProfile(c,t,o);if(!profile)return fail("Exact current reported outlet version required.");targetOutlet={id:o.id,version:profile.version,profileDigest:o.profileDigest,verifiedSource:false};}
 return {manuscriptVersion,manuscriptRevision,currentProjectVersion,currentProjectRevision,targetOutlet};
}
export async function inspectReviewExportJob(c:Ctx,b:unknown){
 if(!obj(b)||Object.keys(b).join("|")!=="exportId"||typeof b.exportId!=="string"||!jobPattern.test(b.exportId))return fail("Exact export job ID required.","INVALID_OPERATION_REQUEST");
 return storeOf(c).transaction(async t=>{const p=await t.get("projects/"+c.projectId);if(!obj(p)||p.id!==c.projectId||p.dataSensitivity!=="Public"||c.actor.role!=="Owner"||p.ownerUid!==c.actor.uid||p.members?.[c.actor.uid]!=="Owner"||!c.actor.email)return fail("Authenticated project owner required.","UNAUTHORIZED_SCOPE");const raw=await t.get(publicationRoot(c.projectId)+"/reviewExportJobs/"+b.exportId);if(!obj(raw)||raw.immutable!==true||!obj(raw.job)||raw.jobDigest!==digest(raw.job)||raw.job.exportId!==b.exportId||raw.job.projectId!==c.projectId||raw.job.actorUid!==c.actor.uid||raw.job.publicationReady!==false)return fail("Exact historical generated export job not found or invalid.");return {status:"historical-review-export-job",historicalOnly:true,publicationReady:false,job:raw.job,jobDigest:raw.jobDigest};});
}
export async function previewReviewCitationStyle(c:Ctx,b:unknown){
 if(!obj(b)||Object.keys(b).sort().join("|")!=="packageDigest|packageId|styleId"||!(b.styleId===null||typeof b.styleId==="string"&&b.styleId.length<=200))return fail("Exact reviewed package and bounded style ID required.","INVALID_OPERATION_REQUEST");
 const req=packageRequest({packageId:b.packageId,packageDigest:b.packageDigest});
 const read=()=>storeOf(c).transaction(async t=>{const pkg=await resolveCurrentSpecialistPackage(c,t,req.packageId,req.packageDigest);return {pkg,references:references({package:pkg})};});
 const first=await read(),selection=resolveGovernedCslStyle(b.styleId as string|null,first.pkg.manifest.outlet);
 const preview=renderGovernedCsl(first.references.entries,first.references.mapping,selection);
 if(digest(await read())!==digest(first))return fail("Current reviewed package changed during citation rendering.");
 return {status:"review-citation-style-preview",publicationReady:false,packageId:req.packageId,packageDigest:req.packageDigest,preview,previewDigest:digest(preview)};
}
export async function inspectJournalCompliance(c:Ctx,b:unknown){
 const body=packageRequest(b,true),stamp=new Date().toISOString();
 const s=await storeOf(c).transaction(async original=>{
  const t=cacheReads(original),pkg=await resolveCurrentCompliancePackage(c,t,body.packageId,body.packageDigest),profile=await resolvePackageOutletProfile(c,t,pkg.manifest.outlet);
  let declarations:Awaited<ReturnType<typeof resolveDeclarationExportSummary>>|null=null;try{declarations=await resolveDeclarationExportSummary(c,t,pkg.id,pkg.packageDigest);}catch(e){if(!(e instanceof WorkflowOrchestrationError))throw e;}
  const knownAiLedger=await boundedAiDisclosure(t,c.projectId,{uid:c.actor.uid,email:c.actor.email,role:c.actor.role});
  const preflight=await inspectSubmissionPreflight({...c,store:{transaction:work=>work(t)}},{packageId:pkg.id,packageDigest:pkg.packageDigest},()=>stamp);
  const result=optionalResult(pkg,c.projectId),visual=body.selectedArtifactIds.some(id=>id.startsWith("reviewvisuals-"))?await currentComparisonVisuals(c,t,pkg):null,cover=body.selectedArtifactIds.some(id=>id.startsWith("reviewcover-"))?await currentFactualCover(c,t,pkg):null,literature=body.selectedArtifactIds.some(id=>id.startsWith("reviewliterature-"))?await currentOptionalLiteratureSupplement(c,t,pkg):null;
  if(body.selectedArtifactIds.some(id=>id!==result?.id&&!(id===visual?.id&&visual.reviewed)&&!(id===cover?.id&&cover.reviewed)&&id!==literature?.id))return fail("Selected artifact is absent, stale, withdrawn or outside this exact current review package.");
  return {pkg,profile,declarations,knownAiLedger,preflight,resultSelected:!!result&&body.selectedArtifactIds.includes(result.id),visualSelected:!!visual&&visual.reviewed&&body.selectedArtifactIds.includes(visual.id),literatureSelected:!!literature&&body.selectedArtifactIds.includes(literature.id)};
 });
 const refs=references({package:s.pkg}),style=renderGovernedCsl(refs.entries,refs.mapping,resolveGovernedCslStyle(null,s.pkg.manifest.outlet));
 const report=buildGovernedJournalCompliance({profile:s.profile,manifest:s.pkg.manifest,packageId:s.pkg.id,packageDigest:s.pkg.packageDigest,studyType:s.pkg.studyType,referenceCount:refs.entries.length,figures:s.visualSelected?1:0,tables:s.visualSelected?1:0,supplements:(s.resultSelected?1:0)+(s.literatureSelected?1:0),styleStatus:style.status,preflight:s.preflight,declarations:s.declarations,ai:s.knownAiLedger,checkedAt:stamp,selectedArtifactIds:body.selectedArtifactIds});
 return {...report,reportDigest:digest(report)};
}
/** Keep the optional review supplement's actual consumed AI proof alongside
 * its immutable digest; historical manual reviews remain byte-shape compatible. */
export function serializeOptionalLiteratureSupplement(literature:NonNullable<Awaited<ReturnType<typeof currentOptionalLiteratureSupplement>>>){
 const proof=literature.localWriterProvenance;
 if(proof?digest(proof)!==literature.binding.localWriterProvenanceDigest:literature.binding.localWriterProvenanceDigest!==undefined)return fail("Optional Literature Review writer provenance digest mismatch.");
 return json({publicationReady:false,scope:"Optional independently owner-reviewed Literature Review, not canonical manuscript or specialist-reviewed package",artifactId:literature.id,binding:literature.binding,text:literature.text,citations:literature.citations,spans:literature.spans,numericEvidence:literature.numericEvidence,...(proof?{localWriterProvenance:proof}:{}),limitations:literature.limitations});
}
export async function exportReviewFormats(c:Ctx,b:unknown){
 const body=packageRequest(b,true),store=storeOf(c),timestamp=new Date().toISOString(),exportId="reviewexport-"+randomUUID().replace(/-/g,"");
 const read=async(original:WorkflowTransaction)=>{const t=cacheReads(original),exactReviewText=new Map<string,string>(),pkg=await resolveCurrentSpecialistPackage(c,t,body.packageId,body.packageDigest,undefined,exactReviewText),declarations=await resolveDeclarationExportSummary(c,t,pkg.id,pkg.packageDigest),specialist=await resolveSpecialistExportSummary(c,t,pkg.id,pkg.packageDigest),scope=await currentExportVersion(c,t,pkg);
  const knownAiLedger=await boundedAiDisclosure(t,c.projectId,{uid:c.actor.uid,role:c.actor.role,email:c.actor.email});
  const preflight=await inspectSubmissionPreflight({...c,store:{transaction:work=>work(t)}},{packageId:pkg.id,packageDigest:pkg.packageDigest},()=>timestamp);
  if(!preflight.packageCurrent||!preflight.packageIdentityVerified||preflight.publicationReady!==false||preflight.releaseAuthorized!==false||preflight.manifestSha256!==pkg.manifestSha256||preflight.manuscriptSha256!==pkg.manuscriptSha256||preflight.ownerReviewDigest!==pkg.reviewDigest)return fail("Current exact review-only preflight unavailable.");
  const candidates=await optionalCandidates(c,t,pkg),{result,visual,cover,literature}=candidates,availability=optionalAvailability(candidates,body.selectedArtifactIds);if(body.selectedArtifactIds.some(id=>!availability.some(r=>r.id===id&&r.selected)))return fail("Selected artifact is absent, stale or outside this exact current reviewed package.");const profile=await resolvePackageOutletProfile(c,t,pkg.manifest.outlet),p=await t.get("projects/"+c.projectId);
  return {exactReviewText:Object.fromEntries(exactReviewText),package:pkg,profile,studyType:obj(p)?String(p.projectType):undefined,declarations,specialist,scope,preflight,knownAiLedger,availability,result:result&&body.selectedArtifactIds.includes(result.id)?result:null,visual:visual&&body.selectedArtifactIds.includes(visual.id)?{binding:visual.binding,files:visual.rendered.files,reviewReceiptDigest:visual.approval.receiptDigest}:null,cover:cover&&body.selectedArtifactIds.includes(cover.id)?{binding:cover.binding,reviewReceiptDigest:cover.approval?.receiptDigest,content:cover.content,file:cover.file}:null,literature:literature&&body.selectedArtifactIds.includes(literature.id)?literature:null};};
 const s=await store.transaction(read),r=references(s),md=file("manuscript-REVIEW-ONLY.md","text/markdown;charset=utf-8",s.package.markdown),manifest=file("manifest-REVIEW-ONLY.json",mime.json,json(s.package.manifest));
 if(sha(md.bytes)!==s.package.manuscriptSha256||sha(manifest.bytes)!==s.package.manifestSha256)return fail("Exact trusted source bytes hash mismatch.");
 if(!r.entries.length)return fail("No bound literature references; review bibliography cannot be exported.");
 let structured:ReturnType<typeof generateReviewJats>;
 try{assertReviewCitations(r.entries);reviewText(s).forEach(l=>assertReviewText(l,"governance",true));structured=generateReviewJats({title:s.package.manifest.title,packageDigest:s.package.packageDigest,exactReviewText:s.exactReviewText,sections:s.package.manifest.selectedSections,entries:r.entries,mapping:r.mapping});}catch(e){return fail("Structured review XML failed exact content/structural checks: "+(e instanceof Error?e.message:"Invalid structure."));}
 let reviewPdf:ReturnType<typeof generateGovernedReviewPdf>|undefined,pdfValidation:Record<string,unknown>;
 try{
  reviewPdf=generateGovernedReviewPdf({title:s.package.manifest.title,packageDigest:s.package.packageDigest,manifestSha256:s.package.manifestSha256,manuscriptSha256:s.package.manuscriptSha256,sections:s.package.manifest.selectedSections,exactReviewText:s.exactReviewText,references:r.entries,mapping:r.mapping,governanceLines:reviewText(s)});
  const {bytes:_,...validation}=reviewPdf;pdfValidation=validation;
 }catch(e){
  if(!(e instanceof ReviewPdfUnavailableError))return fail("Review PDF failed exact content validation.");
  pdfValidation={status:"Unavailable",reason:e.message,publicationReady:false};
 }
 const stylePreview=renderGovernedCsl(r.entries,r.mapping,resolveGovernedCslStyle(null,s.package.manifest.outlet));
 const formatValidation={cslStyle:{status:stylePreview.status,officialOutletVerified:false,previewDigest:digest(stylePreview)},pdf:pdfValidation,jats:structured.validation,docx:"Exact reviewed section text captured; paragraph breaks normalize newlines; original section SHA-256 retained; not outlet typeset.",latex:"Literal escaped reviewed section text and source labels; full TeX typesetting not verified in this environment.",bibtex:"Bound generic records with literal author names; missing date omitted.",ris:"Bound general RIS records; line-break/control characters flattened to one line; no publication type inferred.",csl:"Bound CSL-compatible document records with literal author names; no schema/style or publication type inferred."};
 const gov=file("governance-REVIEW-ONLY.json",mime.json,json({publicationReady:false,packageDigest:s.package.packageDigest,declarations:s.declarations,specialist:s.specialist,citationMapping:r.mapping,formatValidation,scope:"Review only; no raw inputs, reviewer comments, official compliance or final submission."}));
 const files=[md,manifest,gov,file("citation-style-report-REVIEW-ONLY.json",mime.json,json({packageDigest:s.package.packageDigest,preview:stylePreview,previewDigest:digest(stylePreview)})),file("manuscript-REVIEW-ONLY.docx",mime.docx,await docx(s,r)),file("references-REVIEW-ONLY.bib",mime.bib,bib(r.entries)),file("manuscript-REVIEW-ONLY.tex",mime.latex,tex(s,r)),file("references-REVIEW-ONLY.ris",mime.ris,generateReviewRIS(r.entries)),file("references-CSL-REVIEW-ONLY.json",mime.json,json(generateReviewCSL(r.entries))),file("manuscript-REVIEW-ONLY.xml",mime.jats,structured.xml),...(reviewPdf?[file("manuscript-REVIEW-ONLY.pdf",mime.pdf,reviewPdf.bytes)]:[])];
 const compliance=buildGovernedJournalCompliance({profile:s.profile,manifest:s.package.manifest,packageId:s.package.id,packageDigest:s.package.packageDigest,studyType:s.studyType,referenceCount:r.entries.length,figures:s.visual?1:0,tables:s.visual?1:0,supplements:(s.result?1:0)+(s.literature?1:0),styleStatus:stylePreview.status,preflight:s.preflight,declarations:s.declarations,ai:s.knownAiLedger,checkedAt:timestamp,selectedArtifactIds:body.selectedArtifactIds});
 const checklist=file("review-checklist-REVIEW-ONLY.json",mime.json,json({publicationReady:false,exportId,packageDigest:s.package.packageDigest,checkedAt:timestamp,preflight:s.preflight,journalCompliance:{...compliance,reportDigest:digest(compliance)},selectedSectionCoverage:s.package.manifest.coverage,reportedRequirementBlockers:s.package.manifest.blockers,...(s.package.manifest.systematicReview?{systematicReporting:s.package.manifest.systematicReview.checklist}:{})}));
 const reportedAI=s.declarations.declarations.find(d=>d.category==="AI disclosure");
 const ai=file("ai-disclosure-REVIEW-ONLY.json",mime.json,json({publicationReady:false,exportId,packageDigest:s.package.packageDigest,declarationDigest:s.declarations.declarationDigest,authorReported:reportedAI?{state:reportedAI.state,rationale:reportedAI.rationale,sourceStatus:reportedAI.sourceStatus,sectionId:reportedAI.sectionId,sectionSha256:reportedAI.sectionSha256}:null,status:reportedAI?"Current author-reported disclosure; not independently verified":"Missing — current author disclosure required",ledgerCompleteness:"Unknown/Incomplete — bounded server-attributed records do not establish complete project AI-use history.",knownServerLedger:s.knownAiLedger,note:"No raw prompts, outputs, email addresses or unverified no-AI-use assertion."}));
 const integrity=file("integrity-report-REVIEW-ONLY.json",mime.json,json({publicationReady:false,exportId,packageDigest:s.package.packageDigest,sourceManifestSha256:s.package.manifestSha256,sourceManuscriptSha256:s.package.manuscriptSha256,ownerReviewDigest:s.package.reviewDigest,reportDigest:s.preflight.reportDigest,checkedAt:timestamp,checkedCurrentReviewPackage:s.preflight.packageCurrent,gateStates:s.preflight.gates.map(g=>({category:g.category,state:g.state,bindingDigest:g.bindingDigest})),outlet:s.preflight.outlet,formatValidation,limitations:s.preflight.limitations}));
 files.push(checklist,ai,integrity);
 if(s.result)files.push(file(s.result.filename,mime.json,json({publicationReady:false,scope:"Exact reviewed Results provenance only; no raw data or new scientific analysis",artifactId:s.result.id,binding:s.result.binding,links:s.result.links,numericEvidence:s.result.numericEvidence})));
 if(s.literature)files.push(file(s.literature.filename,mime.json,serializeOptionalLiteratureSupplement(s.literature)));
 if(s.visual)files.push(...s.visual.files);
 if(s.cover){const c=file(s.cover.file.filename,s.cover.file.mime,s.cover.content);if(sha(c.bytes)!==s.cover.file.sha256||c.bytes.length!==s.cover.file.size)return fail("Current factual cover draft hash mismatch.");files.push(c);}
 const info=(f:File)=>({filename:f.filename,mime:f.mime,size:f.bytes.length,sha256:sha(f.bytes)});
 const optionalNames=s.availability.flatMap(r=>r.selected?r.filenames:[]),actualOptional=files.filter(f=>/^(results-provenance|literature-review|table-comparison|figure-comparison|cover-letter)-/.test(f.filename)).map(f=>f.filename);
 if(digest([...optionalNames].sort())!==digest(actualOptional.sort())||files.some(f=>!f.bytes.length))return fail("Selected review artifact inventory or actual file bytes mismatch; no archive generated.");
 const omissions=[...unsupported,...s.availability.filter(r=>!r.selected).map(r=>({kind:r.kind,reason:r.state==="Eligible"?"Eligible current artifact not explicitly selected.":r.state+" — "+r.reason})),...(!reviewPdf?[{kind:"PDF",reason:String(pdfValidation.reason||"Unavailable")}]:[])];
 const exportManifest={schemaVersion:1,exportId,timestamp,projectId:c.projectId,actorUid:c.actor.uid,...s.scope,publicationReady:false,packageId:s.package.id,packageDigest:s.package.packageDigest,ownerReviewDigest:s.package.reviewDigest,sourceManifestSha256:s.package.manifestSha256,sourceManuscriptSha256:s.package.manuscriptSha256,governanceDigest:digest({declarations:s.declarations,specialist:s.specialist}),preflightReportDigest:s.preflight.reportDigest,gateSnapshot:s.preflight.gates,selectedArtifactIds:body.selectedArtifactIds,optionalArtifactAvailability:s.availability,selectedArtifactBindings:[...(s.result?[s.result.binding]:[]),...(s.visual?[{...s.visual.binding,reviewReceiptDigest:s.visual.reviewReceiptDigest}]:[]),...(s.cover?[{...s.cover.binding,reviewReceiptDigest:s.cover.reviewReceiptDigest}]:[]),...(s.literature?[s.literature.binding]:[])],omissions,formatValidation,files:files.map(info),note:"Actual archive payload files only; excludes this manifest itself. The immutable generation receipt binds both manifest and ZIP SHA/size. Generation is not confirmed delivery or final submission."};
 const index=file("archive-manifest-REVIEW-ONLY.json",mime.json,json(exportManifest));
 const zip=file("manuscript-package-REVIEW-ONLY.zip",mime.zip,reviewZip([...files,index]));
 const job={...exportManifest,status:"Generated review-only bytes",deliveryConfirmed:false,archiveManifest:info(index),archive:info(zip),snapshotDigest:digest(s)};
 const jobDigest=digest(job);
 // Recheck exact current scope, author/reviewer and preflight snapshot AFTER byte generation.
 // Persist immutable metadata only, atomically with successful recheck. Not a raw file store.
 await store.transaction(async t=>{if(digest(await read(t))!==digest(s))return fail("Current package, selected artifacts or review status changed during export.");t.create(publicationRoot(c.projectId)+"/reviewExportJobs/"+exportId,{job,jobDigest,immutable:true});});
 return {status:"review-formats-export",publicationReady:false,formatValidation,exportJob:{exportId,jobDigest,archiveManifest:info(index),archive:info(zip),generatedOnly:true},files:[...files,index,zip].map(f=>({...info(f),contentBase64:f.bytes.toString("base64")}))};
}

// R29a — author-selected review layout, not inferred or official outlet rules.
// The immutable standard package is untouched; any derivative is separately
// generated, visibly review-only, and bound to the exact source and owner choice.
type LayoutChoice={spacing:1|1.5|2;sectionOrder:string[];titleMetadata:"Omit"|"Include reported authors";styleId:null|"ieee"|"chicago-author-date"};
type LayoutProfile=Awaited<ReturnType<typeof resolvePackageOutletProfile>>;
function reviewLayoutPolicy(profile:LayoutProfile,pkg:Snapshot["package"]){
 const source=profile?{id:profile.id,version:profile.version,profileDigest:digest(profile),url:profile.sourceUrl,date:profile.sourceDate,verifiedSource:false}:null;
 const facets=[
  ["Title page","titlePage","Optional exact reported author metadata in the separate DOCX derivative only."],
  ["Blinding",null,"Unavailable: omitting reported author metadata does not prove anonymity in source text, references or project title."],
  ["Section order",null,"Explicit owner-selected order of all six exact sections only; reported required sections do not establish order."],
  ["Abstract structure","abstractStructure","Exact previously reviewed text only; no restructuring or invented heading."],
  ["Spacing",null,"Explicit owner-selected single, 1.5 or double DOCX line spacing; no outlet default."],
  ["Citation style","referenceStyle","Only explicitly selected genuine pinned local CSL examples and bibliography; original source labels remain unchanged."],
  ["Figures","figureLimit","Current separately reviewed optional scientific artifact selection in standard archive only; no unverified journal policy enforced."],
  ["Tables","tableLimit","Current separately reviewed optional scientific artifact selection in standard archive only; no unverified journal policy enforced."],
  ["Manuscript word limit","manuscriptWordLimit","Current counts in compliance report; never trim or invent wording to fit reported limits."],
  ["Abstract word limit","abstractWordLimit","Current counts in compliance report; no automatic trimming."],
  ["Supplements","supplements","Only explicitly selected current reviewed supplements in standard archive; no placeholders."],
 ] as const;
 const rows=facets.map(([facet,field,behavior])=>{const r=field?profile?.requirements.find(r=>r.field===field):null;return {facet,requirement:r?.value??null,requirementState:r?.value!==undefined&&r.value!==null?"Unverified":"Unavailable",source:r?.value!==undefined&&r.value!==null?source:null,behavior};});
 return {status:"Review layout policy",packageId:pkg.id,packageDigest:pkg.packageDigest,source,rows,sections:pkg.manifest.selectedSections.map(s=>({id:s.sectionId,title:s.title,kind:s.kind,textSha256:s.textSha256})),officialOutletVerified:false,publicationReady:false};
}
export async function inspectReviewLayoutPolicy(c:Ctx,b:unknown){
 const input=packageRequest(b);
 return storeOf(c).transaction(async t=>{const pkg=await resolveCurrentSpecialistPackage(c,t,input.packageId,input.packageDigest),profile=await resolvePackageOutletProfile(c,t,pkg.manifest.outlet);const policy=reviewLayoutPolicy(profile,pkg);return {...policy,policyDigest:digest(policy)};});
}
function layoutRequest(b:unknown){
 if(!obj(b)||Object.keys(b).sort().join("|")!=="choice|confirmedReviewOnly|packageDigest|packageId|rationale"||b.confirmedReviewOnly!==true||typeof b.rationale!=="string"||b.rationale.trim().length<8||b.rationale.length>2000||!obj(b.choice)||Object.keys(b.choice).sort().join("|")!=="sectionOrder|spacing|styleId|titleMetadata"||![1,1.5,2].includes(b.choice.spacing)||!["Omit","Include reported authors"].includes(b.choice.titleMetadata)||![null,"ieee","chicago-author-date"].includes(b.choice.styleId)||!Array.isArray(b.choice.sectionOrder)||b.choice.sectionOrder.length!==6||new Set(b.choice.sectionOrder).size!==6||b.choice.sectionOrder.some((v:unknown)=>typeof v!=="string"||v.length>120))return fail("Explicit bounded researcher layout choice, rationale and review-only confirmation required.","INVALID_OPERATION_REQUEST");
 const req=packageRequest({packageId:b.packageId,packageDigest:b.packageDigest});return {...req,choice:b.choice as LayoutChoice,rationale:b.rationale.trim()};
}
export async function exportReviewLayout(c:Ctx,b:unknown){
 const input=layoutRequest(b),store=storeOf(c),createdAt=new Date().toISOString(),exportId="reviewlayout-"+randomUUID().replace(/-/g,"");
 const read=async(original:WorkflowTransaction)=>{const t=cacheReads(original),exact=new Map<string,string>(),pkg=await resolveCurrentSpecialistPackage(c,t,input.packageId,input.packageDigest,undefined,exact),profile=await resolvePackageOutletProfile(c,t,pkg.manifest.outlet),policy=reviewLayoutPolicy(profile,pkg),sections=bindReviewTexts(Object.fromEntries(exact),pkg.manifest.selectedSections);
  if(input.choice.sectionOrder.some(id=>!sections.some(s=>s.sectionId===id)))return fail("Exact six current sections must appear once in the researcher layout.","INVALID_OPERATION_REQUEST");
  const declarations=input.choice.titleMetadata==="Include reported authors"?await resolveDeclarationExportSummary(c,t,pkg.id,pkg.packageDigest):null;
  if(declarations&&(!declarations.authorMetadataComplete||!declarations.authors.length||declarations.authors.some(a=>!a.publicationName||!a.affiliation)))return fail("Exact reported author metadata incomplete. Omit title metadata or complete current author declarations.");
  return {pkg,policy,sections,authorMetadata:declarations?declarations.authors.map(a=>({publicationName:a.publicationName,affiliation:a.affiliation,correspondingAuthor:a.correspondingAuthor,orcid:a.orcid})):[],declarationDigest:declarations?.declarationDigest??null};};
 const s=await store.transaction(read),r=references({package:s.pkg}),style=input.choice.styleId?renderGovernedCsl(r.entries,r.mapping,resolveGovernedCslStyle(input.choice.styleId,s.pkg.manifest.outlet)):null;
 if(style&&style.status!=="Rendered review-only CSL")return fail("Explicitly selected citation preview unavailable; no substitution or guessed style.");
 const line=Math.round(input.choice.spacing*240);
 const para=(text:string,heading?:typeof HeadingLevel.TITLE|typeof HeadingLevel.HEADING_1|typeof HeadingLevel.HEADING_2,pageBreakBefore=false)=>{assertReviewText(text,"review layout",true);return new Paragraph({...(heading?{heading}:{}),pageBreakBefore,spacing:{line,lineRule:"auto"},children:[new TextRun({text,size:22})]});};
 const paragraphs=[para("REVIEW ONLY — NOT FOR SUBMISSION",HeadingLevel.TITLE),para("Researcher-selected layout. Official outlet requirements are NOT VERIFIED. This is not a blinded or submission-ready manuscript."),para(s.pkg.manifest.title,HeadingLevel.HEADING_1),para("Source package SHA-256: "+s.pkg.packageDigest),para("Source manuscript SHA-256: "+s.pkg.manuscriptSha256)];
 if(s.authorMetadata.length){paragraphs.push(para("Reported author title metadata (not independently verified)",HeadingLevel.HEADING_2),...s.authorMetadata.map(a=>para(a.publicationName+" — "+a.affiliation+(a.correspondingAuthor?" — corresponding author (reported)":"")+(a.orcid?" — ORCID "+a.orcid+" (reported)":""))),para("Exact reviewed manuscript",HeadingLevel.HEADING_1,true));}
 else paragraphs.push(para("Reported author title metadata omitted by researcher choice. Identifying content may remain; anonymity is NOT established."));
 for(const id of input.choice.sectionOrder){
  const section=s.sections.find(x=>x.sectionId===id)!;
  paragraphs.push(para(section.title,HeadingLevel.HEADING_2),...section.text.split(/\r\n|\r|\n/).map(x=>para(x)),para("Exact reviewed section SHA-256: "+section.textSha256));
 }
 paragraphs.push(para("Exact source labels and bound references",HeadingLevel.HEADING_2),...r.mapping.map(m=>para(m.sectionId+(m.sourceScope?" / "+m.sourceScope:"")+" ["+m.label+"] → "+m.key)),...r.entries.map(c=>para(c.key+" — "+c.authors.join("; ")+" · "+(c.year??"Year unknown")+" · "+c.title+" · "+c.venue+" · DOI: "+c.doi)));
 if(style?.status==="Rendered review-only CSL")paragraphs.push(para("Explicit CSL citation and bibliography preview — not final inline replacement",HeadingLevel.HEADING_2),para(style.style.title+" · "+style.processor),...style.inText.map(x=>para(x.sectionId+" ["+x.label+"] → "+x.text)),...style.bibliography.map((x:{text:string})=>para(x.text)));
 paragraphs.push(para("No outlet-specific abstract restructuring, word trimming, figure/table or supplement insertion, anonymity verification or final release. See current standard review compliance and archive."));
 const bytes=Buffer.from(await Packer.toBuffer(new Document({title:"REVIEW ONLY researcher layout",creator:"TehqIQ review layout",description:"Explicit researcher choice; not journal-approved",sections:[{children:paragraphs}]})));
 if(bytes.length<100||bytes.length>4_000_000||!bytes.subarray(0,2).equals(Buffer.from("PK")))return fail("Bounded DOCX review layout unavailable.");
 const info={filename:"researcher-layout-REVIEW-ONLY.docx",mime:mime.docx,size:bytes.length,sha256:sha(bytes)};
 const receipt={exportId,projectId:c.projectId,ownerUid:c.actor.uid,ownerEmail:c.actor.email,packageId:s.pkg.id,packageDigest:s.pkg.packageDigest,ownerReviewDigest:s.pkg.reviewDigest,manuscriptSha256:s.pkg.manuscriptSha256,manifestSha256:s.pkg.manifestSha256,profile:s.policy.source,policyDigest:digest(s.policy),choice:input.choice,rationale:input.rationale,sectionHashes:input.choice.sectionOrder.map(id=>({sectionId:id,textSha256:s.sections.find(x=>x.sectionId===id)!.textSha256})),declarationDigest:s.declarationDigest,style:style?{status:style.status,previewDigest:digest(style),...("style" in style?{styleFileSha256:style.style.sha256}:{} )}:null,file:info,createdAt,publicationReady:false,officialOutletVerified:false,anonymityVerified:false};
 const receiptDigest=digest(receipt);
 await store.transaction(async t=>{if(digest(await read(t))!==digest(s))return fail("Exact review scope changed while generating derivative.");t.create(publicationRoot(c.projectId)+"/reviewLayoutJobs/"+exportId,{receipt,receiptDigest,immutable:true});});
 return {status:"review-layout-generated",receipt,receiptDigest,publicationReady:false,file:{...info,contentBase64:bytes.toString("base64")}};
}
