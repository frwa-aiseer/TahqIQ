import {createHash} from "node:crypto";
import {Document,Packer,Paragraph,TextRun,HeadingLevel} from "docx";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type AtomicWorkflowStore,type WorkflowActorContext,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
import {resolveCurrentSpecialistPackage} from "./governedPublicationRoutes";
import {resolveDeclarationExportSummary} from "./governedDeclarationsRoutes";
import {generateGovernedReviewPdf,ReviewPdfUnavailableError} from "./governedReviewPdf";
import {generateReviewRIS,generateReviewCSL,generateReviewJats,bindReviewTexts,assertReviewCitations,assertReviewText} from "./governedStructuredFormats";
import {resolveSpecialistExportSummary} from "./governedSpecialistReviewRoutes";
type Ctx={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Citation={label:string;sourceScope?:string;sourceId:string;title:string;authors:string[];year?:number;venue:string;doi:string;sourceCheckId:string;sourceDigest:string};
type File={filename:string;mime:string;bytes:Buffer};
type Snapshot={exactReviewText:Record<string,string>;package:Awaited<ReturnType<typeof resolveCurrentSpecialistPackage>>;declarations:Awaited<ReturnType<typeof resolveDeclarationExportSummary>>;specialist:Awaited<ReturnType<typeof resolveSpecialistExportSummary>>};
const fail=(message:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"DURABLE_ORCHESTRATION_NOT_CONFIGURED"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code);};
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
const clean=(s:string)=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,"�");
const sort=(v:any):any=>Array.isArray(v)?v.map(sort):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sort(v[k])])):v;
const json=(v:unknown)=>Buffer.from(JSON.stringify(sort(v),null,2),"utf8");
const latexMap:Record<string,string>={"\\":"\\textbackslash{}","{":"\\{","}":"\\}","$":"\\$","&":"\\&","#":"\\#","%":"\\%","_":"\\_","^":"\\textasciicircum{}","~":"\\textasciitilde{}","<":"\\textless{}",">":"\\textgreater{}"};
export const escapeReviewLatex=(s:string)=>clean(s).replace(/[\\{}$&#%_^~<>]/g,c=>latexMap[c]);
const csvFree=(s:string)=>s.replace(/[\r\n\t\u0085\u2028\u2029]+/g," ");
const file=(filename:string,mime:string,bytes:Buffer|string):File=>({filename,mime,bytes:Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes,"utf8")});
const mime={text:"text/plain;charset=utf-8",json:"application/json;charset=utf-8",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",zip:"application/zip",bib:"application/x-bibtex",latex:"application/x-tex",ris:"application/x-research-info-systems;charset=utf-8",jats:"application/xml;charset=utf-8",pdf:"application/pdf"};
function references(s:Snapshot){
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
 const lines=["Governance — REVIEW ONLY",s.declarations.status,"All listed authors personally reviewed: "+(s.declarations.allAuthorsAttested?"Yes":"No — Hold"),"Official ethics/consent verified: No — Hold",...s.declarations.authors.map(a=>a.publicationName+" — "+a.status+"; reported contribution: "+a.contribution),...s.declarations.declarations.map((d:any)=>d.category+": "+d.state+" — "+d.rationale),"Specialist: "+s.specialist.status,...s.specialist.reviews.map(r=>r.overall+"; unresolved: "+r.unresolved.join(", ")+"; owner response recorded: "+(r.ownerResponseRecorded?"Yes":"No")),"Final publication readiness: No. No submission authorized."];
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
 if(!files.length||files.length>16||new Set(files.map(f=>f.filename)).size!==files.length||files.some(f=>!/^[a-zA-Z0-9-]+\.[a-zA-Z0-9]+$/.test(f.filename)))return fail("Unsafe or duplicate archive entries.");
 const locals:Buffer[]=[],central:Buffer[]=[];let offset=0;
 for(const f of files){const n=Buffer.from(f.filename),b=f.bytes,crc=crc32(b);if(b.length>4_000_000||offset+b.length>12_000_000)return fail("Archive size limit.");
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(b.length,18);h.writeUInt32LE(b.length,22);h.writeUInt16LE(n.length,26);
  const d=Buffer.alloc(46);d.writeUInt32LE(0x02014b50,0);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(33,14);d.writeUInt32LE(crc,16);d.writeUInt32LE(b.length,20);d.writeUInt32LE(b.length,24);d.writeUInt16LE(n.length,28);d.writeUInt32LE(offset,42);
  locals.push(h,n,b);central.push(d,n);offset+=h.length+n.length+b.length;
 }
 const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(files.length,8);e.writeUInt16LE(files.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(offset,16);return Buffer.concat([...locals,cd,e]);
}
export async function exportReviewFormats(c:Ctx,b:unknown){
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).sort().join("|")!=="packageDigest|packageId"||!/^reviewpackage-[a-f0-9]{48}$/.test((b as any).packageId)||!/^[a-f0-9]{64}$/.test((b as any).packageDigest))return fail("Exact current review package ID and digest required.","INVALID_OPERATION_REQUEST");
 const body=b as {packageId:string;packageDigest:string},store=c.store??fail("Durable publication store required.","DURABLE_ORCHESTRATION_NOT_CONFIGURED");
 const read=(t:WorkflowTransaction)=>Promise.resolve().then(async()=>{const exactReviewText=new Map<string,string>(),pkg=await resolveCurrentSpecialistPackage(c,t,body.packageId,body.packageDigest,undefined,exactReviewText);return {exactReviewText:Object.fromEntries(exactReviewText),package:pkg,declarations:await resolveDeclarationExportSummary(c,t,pkg.id,pkg.packageDigest),specialist:await resolveSpecialistExportSummary(c,t,pkg.id,pkg.packageDigest)};});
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
 const formatValidation={pdf:pdfValidation,jats:structured.validation,docx:"Exact reviewed section text captured; paragraph breaks normalize newlines; original section SHA-256 retained; not outlet typeset.",latex:"Literal escaped reviewed section text and source labels; full TeX typesetting not verified in this environment.",bibtex:"Bound generic records with literal author names; missing date omitted.",ris:"Bound general RIS records; line-break/control characters flattened to one line; no publication type inferred.",csl:"Bound CSL-compatible document records with literal author names; no schema/style or publication type inferred."};
 const gov=file("governance-REVIEW-ONLY.json",mime.json,json({publicationReady:false,packageDigest:s.package.packageDigest,declarations:s.declarations,specialist:s.specialist,citationMapping:r.mapping,formatValidation,scope:"Review only; no raw inputs, reviewer comments, official compliance or final submission."}));
 const files=[md,manifest,gov,file("manuscript-REVIEW-ONLY.docx",mime.docx,await docx(s,r)),file("references-REVIEW-ONLY.bib",mime.bib,bib(r.entries)),file("manuscript-REVIEW-ONLY.tex",mime.latex,tex(s,r)),file("references-REVIEW-ONLY.ris",mime.ris,generateReviewRIS(r.entries)),file("references-CSL-REVIEW-ONLY.json",mime.json,json(generateReviewCSL(r.entries))),file("manuscript-REVIEW-ONLY.xml",mime.jats,structured.xml),...(reviewPdf?[file("manuscript-REVIEW-ONLY.pdf",mime.pdf,reviewPdf.bytes)]:[])];
 const info=(f:File)=>({filename:f.filename,mime:f.mime,size:f.bytes.length,sha256:sha(f.bytes)});
 const index=file("archive-manifest-REVIEW-ONLY.json",mime.json,json({publicationReady:false,packageId:s.package.id,packageDigest:s.package.packageDigest,ownerReviewDigest:s.package.reviewDigest,sourceManifestSha256:s.package.manifestSha256,sourceManuscriptSha256:s.package.manuscriptSha256,governanceDigest:digest({declarations:s.declarations,specialist:s.specialist}),formatValidation,files:files.map(info),note:"This manifest lists actual archive payload files, excluding itself. ZIP hash is provided separately by export response."}));
 const zip=file("manuscript-package-REVIEW-ONLY.zip",mime.zip,reviewZip([...files,index]));
 // Recheck the current exact governed source/author/reviewer snapshot after byte generation.
 if(digest(await store.transaction(read))!==digest(s))return fail("Current package or review status changed during export.");
 return {status:"review-formats-export",publicationReady:false,formatValidation,files:[...files,index,zip].map(f=>({...info(f),contentBase64:f.bytes.toString("base64")}))};
}
