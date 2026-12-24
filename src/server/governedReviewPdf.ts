import {createHash} from "node:crypto";
import {jsPDF} from "jspdf";
import {REVIEW_FONT_BASE64,REVIEW_FONT_SHA256} from "./assets/reviewSans";
import {bindReviewTexts,type StructuredCitation,type StructuredMapping} from "./governedStructuredFormats";

type Section=Parameters<typeof bindReviewTexts>[1][number];
type Input={title:string;packageDigest:string;manifestSha256:string;manuscriptSha256:string;sections:Section[];exactReviewText:Record<string,string>;references:StructuredCitation[];mapping:StructuredMapping[];governanceLines:string[]};
export class ReviewPdfUnavailableError extends Error{}
const maxPages=100;
const WIDTH=210,HEIGHT=297,LEFT=19,RIGHT=19,TOP=27,BOTTOM=275;
const limit=WIDTH-LEFT-RIGHT;
const cleanSpace=(v:string)=>v.replace(/\r\n?/g,"\n").replace(/\t/g,"    ").replace(/\u00a0/g," ");
const allowed=(n:number)=>(n>=0x20&&n<=0x24f)||(n>=0x370&&n<=0x52f)||(n>=0x1e00&&n<=0x1eff)||(n>=0x2000&&n<=0x206f)||(n>=0x2070&&n<=0x209f)||(n>=0x20a0&&n<=0x20cf)||(n>=0x2100&&n<=0x214f)||(n>=0x2190&&n<=0x22ff)||(n>=0x25a0&&n<=0x25ff);
const unavailable=(reason:string):never=>{throw new ReviewPdfUnavailableError(reason);};
type FontMetadata={characterToGlyph:(code:number)=>number};
type Block={text:string;kind:"title"|"heading"|"body"|"meta"|"callout"};

function validateFontText(doc:jsPDF,values:string[]){
 const font=(doc.getFont() as unknown as {metadata:FontMetadata}).metadata;
 if(!font||typeof font.characterToGlyph!=="function")unavailable("Embedded review font could not be loaded.");
 const glyphs=new Map<number,number>();
 for(const value of values)for(const ch of cleanSpace(value)){
  if(ch==="\n")continue;
  const code=ch.codePointAt(0)!;
  if(!allowed(code)||/[\p{Mark}\p{Cf}\p{Cc}]/u.test(ch))unavailable("PDF script or control character is not supported by this local font renderer (U+"+code.toString(16).toUpperCase()+"). Use exact DOCX/JATS/Markdown instead.");
  const glyph=font.characterToGlyph(code);
  if(!glyph)unavailable("PDF glyph not supported by the local review font (U+"+code.toString(16).toUpperCase()+"). Use exact DOCX/JATS/Markdown instead.");
  const prior=glyphs.get(glyph);
  if(prior!==undefined&&prior!==code)unavailable("PDF cannot guarantee distinct Unicode text extraction for shared glyphs. Use exact DOCX/JATS/Markdown instead.");
  glyphs.set(glyph,code);
 }
}

/** Explicit line layout: whitespace wrap only, long tokens break at glyph boundaries.
 * Does not drop words, truncate lines, hyphenate, insert new scientific wording or resize content to fit. */
function wrap(doc:jsPDF,value:string,width:number){
 const output:string[]=[];
 for(const paragraph of cleanSpace(value).split("\n")){
  if(!paragraph){output.push("");continue;}
  let line="";
  for(const token of paragraph.match(/\S+| +/gu)??[]){
   if(doc.getTextWidth(line+token)<=width){line+=token;continue;}
   if(line){output.push(line);line="";}
   // A single oversized DOI or digest is continued on the next line, not clipped.
   for(const ch of token){
    if(doc.getTextWidth(line+ch)>width){if(!line)unavailable("PDF glyph exceeds printable width.");output.push(line);line="";}
    line+=ch;
   }
  }
  if(line)output.push(line);
 }
 return output;
}

export function generateGovernedReviewPdf(input:Input){
 const sections=bindReviewTexts(input.exactReviewText,input.sections);
 if(sections.length!==6||new Set(sections.map(s=>s.sectionId)).size!==6)throw Error("Six exact current reviewed sections required for PDF.");
 if(createHash("sha256").update(Buffer.from(REVIEW_FONT_BASE64,"base64")).digest("hex")!==REVIEW_FONT_SHA256)unavailable("Local review font integrity mismatch.");
 const doc=new jsPDF({unit:"mm",format:"a4",orientation:"portrait",compress:true,putOnlyUsedFonts:true});
 doc.addFileToVFS("TehqIQReviewSans.ttf",REVIEW_FONT_BASE64);
 doc.addFont("TehqIQReviewSans.ttf","ReviewSans","normal");
 doc.setFont("ReviewSans","normal");
 doc.setProperties({title:"REVIEW ONLY - "+input.title,subject:"Incomplete manuscript for review; not authorized for submission",creator:"TehqIQ review-only export"});
 doc.setCreationDate(new Date());
 const blocks:Block[]=[
  {kind:"callout",text:"REVIEW ONLY - NOT FOR SUBMISSION"},
  {kind:"title",text:input.title},
  {kind:"body",text:"Current reviewed manuscript copy. Final publication is on Hold. No journal-specific formatting or independent official validation is claimed."},
  {kind:"meta",text:"Review package SHA-256: "+input.packageDigest},
  {kind:"meta",text:"Source manifest SHA-256: "+input.manifestSha256},
  {kind:"meta",text:"Source manuscript SHA-256: "+input.manuscriptSha256},
 ];
 for(const s of sections){
  blocks.push({kind:"heading",text:s.title},{kind:"body",text:s.text},{kind:"meta",text:"Exact reviewed section SHA-256: "+s.textSha256});
  const scope=input.mapping.filter(m=>m.sectionId===s.sectionId);
  if(scope.length)blocks.push({kind:"meta",text:"Manifest-bound reference labels (not a final inline citation style): "+scope.map(m=>(m.sourceScope?"Source scope "+m.sourceScope+" ":"")+"["+m.label+"] -> "+m.key).join("; ")});
 }
 blocks.push({kind:"heading",text:"Bound literature references (review only)"});
 for(const ref of input.references)blocks.push({kind:"body",text:ref.key+" | "+(ref.authors.length?ref.authors.join("; ")+" | ":"")+(Number.isInteger(ref.year)?String(ref.year)+" | ":"Year not recorded | ")+ref.title+(ref.venue?" | "+ref.venue:"")+" | DOI: "+ref.doi});
 blocks.push({kind:"heading",text:"Governance and publication hold"},...input.governanceLines.map(text=>({text,kind:"body" as const})));
 if(blocks.reduce((n,b)=>n+b.text.length,0)>200_000)unavailable("PDF text exceeds the bounded local renderer; use exact DOCX/JATS/Markdown instead.");
 const topLabel="TEHQIQ | REVIEW ONLY - NOT FOR SUBMISSION";
 const footLabel="Review copy | package "+input.packageDigest.slice(0,12)+" | Page 100 of 100";
 validateFontText(doc,[...blocks.map(b=>b.text),topLabel,footLabel]);

 let y=TOP;
 const pageChrome=()=>{
  doc.setFillColor(18,45,49);doc.rect(0,0,WIDTH,15,"F");
  doc.setFont("ReviewSans","normal");doc.setFontSize(9);doc.setTextColor(255,255,255);
  doc.text(topLabel,LEFT,10);
  doc.setDrawColor(195,211,209);doc.setLineWidth(0.3);doc.line(LEFT,18,WIDTH-RIGHT,18);
  y=TOP;
 };
 pageChrome();
 const page=()=>{if(doc.getNumberOfPages()>=maxPages)unavailable("Review PDF exceeds the bounded 100-page limit. Use exact DOCX/JATS/Markdown instead.");doc.addPage();pageChrome();};
 const styles={
  title:{size:21,leading:10,before:3,after:5,color:[18,45,49]},
  heading:{size:14,leading:6.8,before:4,after:2,color:[21,84,81]},
  body:{size:10.5,leading:5.7,before:0,after:2.2,color:[32,39,43]},
  meta:{size:8.4,leading:4.6,before:0,after:2.1,color:[66,78,83]},
  callout:{size:12,leading:6.5,before:0,after:3,color:[145,50,31]},
 } as const;
 for(const block of blocks){
  const style=styles[block.kind];
  const setStyle=()=>{doc.setFont("ReviewSans","normal");doc.setFontSize(style.size);doc.setTextColor(style.color[0],style.color[1],style.color[2]);};
  setStyle();
  const lines=wrap(doc,block.text,limit);
  // Leave room for the heading and at least the first line of the following block.
  if((block.kind==="heading"||block.kind==="title")&&y+style.before+lines.length*style.leading+style.after+styles.body.leading+1>BOTTOM){page();setStyle();}
  y+=style.before;
  for(const line of lines){
   if(y+style.leading>BOTTOM){page();setStyle();}
   if(line)doc.text(line,LEFT,y);y+=style.leading;
  }
  y+=style.after;
 }
 const pages=doc.getNumberOfPages();
 for(let i=1;i<=pages;i++){
  doc.setPage(i);doc.setFont("ReviewSans","normal");doc.setFontSize(8);doc.setTextColor(66,78,83);
  doc.setDrawColor(195,211,209);doc.line(LEFT,282,WIDTH-RIGHT,282);
  doc.text("Review copy | package "+input.packageDigest.slice(0,12)+" | Page "+i+" of "+pages,LEFT,288);
 }
 const bytes=Buffer.from(doc.output("arraybuffer"));
 if(bytes.length<100||bytes.length>4_000_000||!bytes.subarray(0,5).equals(Buffer.from("%PDF-")))unavailable("Local PDF byte validation or size limit failed.");
 return {bytes,pageCount:pages,fontSha256:REVIEW_FONT_SHA256,status:"Generated review-only PDF" as const,publicationReady:false as const,coverage:"Embedded verified Latin/Greek/Cyrillic and supported BMP scientific glyphs; unsupported scripts, combining marks and ambiguous glyphs fail closed. Whitespace wrapped; source section SHA values retained."};
}
