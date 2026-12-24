import {createHash} from "node:crypto";
import {SaxesParser} from "saxes";

export type StructuredCitation={key:string;title:string;authors:string[];year?:number;venue:string;doi:string};
export type StructuredMapping={sectionId:string;sourceScope?:string;label:string;key:string;sourceId:string;sourceDigest:string};
type ReviewedSection={sectionId:string;title:string;kind:string;order:number;textSha256:string};
type StructuredInput={title:string;packageDigest:string;exactReviewText:Record<string,string>;sections:ReviewedSection[];entries:StructuredCitation[];mapping:StructuredMapping[]};
const sha=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
const safeLine=(s:string)=>s.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g," ");
const validYear=(y:unknown):y is number=>Number.isInteger(y)&&Number(y)>=1&&Number(y)<=9999;
const xml=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;").replace(/\r/g,"&#13;");
const sectionKey=(id:string)=>"sec"+sha(id).slice(0,24);
const status="REVIEW ONLY — NOT FOR SUBMISSION; Schema Validator Not Configured";
function ensure(condition:unknown,message:string):asserts condition{if(!condition)throw Error(message);}
/** Fields must be valid XML/Unicode text; never silently replace invalid control or surrogate bytes. */
export function assertReviewText(value:unknown,label:string,allowEmpty=false):asserts value is string{
 ensure(typeof value==="string"&&(allowEmpty||value.trim().length>0)&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x84\x86-\x9f\uFFFE\uFFFF\uD800-\uDFFF]/u.test(value),"Invalid bound "+label+" text.");
}
export function assertReviewCitations(entries:StructuredCitation[]){
 ensure(new Set(entries.map(e=>e.key)).size===entries.length&&new Set(entries.map(e=>e.doi.toLowerCase())).size===entries.length,"Duplicate bound reference key or DOI.");
 for(const c of entries){
  ensure(/^[A-Za-z][A-Za-z0-9-]{0,63}$/.test(c.key),"Invalid bound reference key.");
  assertReviewText(c.title,"reference title");assertReviewText(c.venue,"reference venue",true);assertReviewText(c.doi,"reference DOI");
  ensure(/^10\.\d{4,9}\/[^\s]+$/i.test(c.doi),"Invalid bound reference DOI.");
  ensure(Array.isArray(c.authors),"Invalid bound authors.");c.authors.forEach(a=>assertReviewText(a,"reference author"));
  ensure(c.year===undefined||c.year===null||validYear(c.year),"Invalid bound publication year.");
 }
}

/** A generic RIS record preserves only metadata actually bound by the governed source receipt. */
export function generateReviewRIS(entries:StructuredCitation[]):string{
 assertReviewCitations(entries);
 const tag=(k:string,v:string)=>k+"  - "+safeLine(v);
 return entries.map(c=>[
  tag("TY","GEN"),tag("ID",c.key),tag("TI",c.title),...c.authors.map(a=>tag("AU",a)),
  ...(c.venue?[tag("T2",c.venue)]:[]),...(validYear(c.year)?[tag("PY",String(c.year))]:[]),
  tag("DO",c.doi),tag("N1","REVIEW ONLY — exact bound metadata; source type not established."),
  "ER  -"
 ].join("\r\n")).join("\r\n\r\n")+(entries.length?"\r\n":"");
}

/** CSL-compatible document item: preserve literal names, never infer name parts or publication type. */
export function generateReviewCSL(entries:StructuredCitation[]){
 assertReviewCitations(entries);
 return entries.map(c=>({id:c.key,type:"document",title:c.title,
  ...(c.authors.length?{author:c.authors.map(literal=>({literal}))}:{}),
  ...(c.venue?{"container-title":c.venue}:{}),
  ...(validYear(c.year)?{issued:{"date-parts":[[c.year]]}}:{}),DOI:c.doi,
  note:"REVIEW ONLY — exact bound metadata; source type not established."
 }));
}

/** Exact texts are captured while the server revalidates the current immutable draft heads.
 * Never recover scientific wording by parsing rendered Markdown or trusting client text. */
export function bindReviewTexts(exactReviewText:Record<string,string>,sections:ReviewedSection[]){
 ensure(Object.keys(exactReviewText).length===sections.length,"Exact reviewed section text count mismatch.");
 return sections.map(s=>{
  const text=Object.hasOwn(exactReviewText,s.sectionId)?exactReviewText[s.sectionId]:undefined;
  ensure(typeof text==="string"&&sha(text)===s.textSha256,"Reviewed section text hash mismatch.");
  assertReviewText(text,"reviewed section");assertReviewText(s.title,"section title");
  return {...s,text,key:sectionKey(s.sectionId)};
 });
}

/** Parse generated XML with a non-networking parser; check exact text hash and all reference links.
 * This is structural validation only; no JATS schema, DTD or outlet validation. */
export function checkReviewJatsStructure(value:string,sections:{key:string;textSha256:string}[],entries:StructuredCitation[],expectedLinks?:{key:string;label:string}[]){
 const seenText=new Map<string,string>(),refs=new Set<string>(),rids:string[]=[],stack:string[]=[],actualLinks:{key:string;label:string}[]=[],refMetadata=new Map<string,{title:string;doi:string;venue:string;year:string;authors:string[]}>();
 let currentText:string|undefined,currentRef:string|undefined,activeLink:{key:string;label:string}|undefined,articleCount=0;
 const parser=new SaxesParser({xmlns:false});
 parser.on("error",e=>{throw e;});
 parser.on("doctype",()=>{throw Error("DOCTYPE not allowed in review XML.");});
 parser.on("opentag",t=>{
  const name=t.name,attrs=t.attributes as Record<string,string>;
  if(!stack.length){ensure(name==="article","Missing article root.");articleCount++;}
  stack.push(name);
  if(name==="p"&&attrs["content-type"]==="reviewed-section-text"){
   ensure(typeof attrs.id==="string"&&!seenText.has(attrs.id),"Duplicate or missing section text ID.");
   currentText=attrs.id;seenText.set(currentText,"");
  }
  if(name==="ref"){ensure(typeof attrs.id==="string"&&!refs.has(attrs.id),"Duplicate or missing reference ID.");refs.add(attrs.id);currentRef=attrs.id;refMetadata.set(attrs.id,{title:"",doi:"",venue:"",year:"",authors:[]});}
  if(currentRef&&name==="string-name")refMetadata.get(currentRef)!.authors.push("");
  if(name==="xref"&&attrs["ref-type"]==="bibr"){rids.push(attrs.rid);activeLink={key:attrs.rid,label:""};actualLinks.push(activeLink);}
 });
 parser.on("text",v=>{if(currentText)seenText.set(currentText,seenText.get(currentText)!+v);if(activeLink)activeLink.label+=v;
  if(currentRef){const m=refMetadata.get(currentRef)!;switch(stack.at(-1)){case "article-title":m.title+=v;break;case "pub-id":m.doi+=v;break;case "source":m.venue+=v;break;case "year":m.year+=v;break;case "string-name":m.authors[m.authors.length-1]+=v;break;}}
 });
 parser.on("closetag",t=>{ensure(stack.pop()===t.name,"Malformed review XML structure.");if(t.name==="p"&&currentText)currentText=undefined;if(t.name==="ref")currentRef=undefined;if(t.name==="xref")activeLink=undefined;});
 parser.write(value).close();
 ensure(articleCount===1&&seenText.size===sections.length&&sections.every(s=>seenText.has("text"+s.key)&&sha(seenText.get("text"+s.key)!)===s.textSha256),"JATS section content mismatch.");
 ensure(refs.size===entries.length&&entries.every(c=>refs.has(c.key))&&rids.every(r=>refs.has(r)),"JATS reference mapping mismatch.");
 if(expectedLinks){ensure(JSON.stringify(actualLinks)===JSON.stringify(expectedLinks),"JATS reference label/count mismatch.");
  for(const c of entries){const m=refMetadata.get(c.key)!;ensure(m.title===c.title&&m.doi===c.doi&&m.venue===c.venue&&m.year===(validYear(c.year)?String(c.year):"")&&JSON.stringify(m.authors)===JSON.stringify(c.authors),"JATS reference metadata mismatch.");}}

 return "Structural Check Passed" as const;
}

export function generateReviewJats(input:StructuredInput){
 ensure(input.sections.length===6&&new Set(input.sections.map(s=>s.sectionId)).size===6,"Require exact six reviewed sections.");
 assertReviewText(input.title,"manuscript title");assertReviewCitations(input.entries);
 const sections=bindReviewTexts(input.exactReviewText,input.sections);
 ensure(new Set(sections.map(s=>s.kind)).size===6&&["Abstract","Literature","Methods","Results","Discussion","Conclusion"].every(k=>sections.some(s=>s.kind===k)),"Unexpected reviewed section kinds.");
 ensure(input.mapping.every(m=>sections.some(s=>s.sectionId===m.sectionId)&&input.entries.some(e=>e.key===m.key)),"Unbound literature citation mapping.");
 const scopeKeys=new Map<string,string>();for(const m of input.mapping){assertReviewText(m.label,"citation label");if(m.sourceScope)assertReviewText(m.sourceScope,"citation scope");const k=JSON.stringify([m.sectionId,m.sourceScope??null,m.label]),prior=scopeKeys.get(k);ensure(prior===undefined||prior===m.key,"Conflicting scoped citation mapping.");scopeKeys.set(k,m.key);}
 const abstract=sections.find(s=>s.kind==="Abstract");ensure(abstract,"Missing reviewed Abstract.");
 const links=(id:string)=>input.mapping.filter(m=>m.sectionId===id).map(m=>{
  ensure(input.entries.some(e=>e.key===m.key),"Unbound literature citation mapping.");
  return '<xref ref-type="bibr" rid="'+xml(m.key)+'">'+xml((m.sourceScope?"Source scope "+m.sourceScope+" ":"")+"["+m.label+"]")+'</xref>';
 }).join("; ");
 const text=(s:typeof sections[number])=>'<p id="text'+s.key+'" content-type="reviewed-section-text">'+xml(s.text)+'</p>'+ (links(s.sectionId)?'<p content-type="review-citation-map">Manifest-bound source labels, not re-numbered inline citations: '+links(s.sectionId)+'</p>':"");
 const refList=input.entries.map(c=>'<ref id="'+xml(c.key)+'"><mixed-citation>'+c.authors.map(a=>'<string-name>'+xml(a)+'</string-name>').join("; ")+(c.authors.length?". ":"")+'<article-title>'+xml(c.title)+'</article-title>'+(c.venue?'. <source>'+xml(c.venue)+'</source>':"")+(validYear(c.year)?'. <year>'+c.year+'</year>':"")+'. DOI: <pub-id pub-id-type="doi">'+xml(c.doi)+'</pub-id></mixed-citation></ref>').join("");
 const meta=(name:string,value:string)=>'<custom-meta><meta-name>'+xml(name)+'</meta-name><meta-value>'+xml(value)+'</meta-value></custom-meta>';
 const result='<?xml version="1.0" encoding="UTF-8"?>\n<article dtd-version="1.3"><front><journal-meta/><article-meta><title-group><article-title>'+xml(input.title)+'</article-title></title-group><abstract>'+text(abstract)+'</abstract><custom-meta-group>'+meta("review-status",status)+meta("review-package-digest",input.packageDigest)+meta("citation-policy","Source-scoped labels preserved. See exact manifest and governance mapping. No final citation style, journal or author identity asserted.")+'</custom-meta-group></article-meta></front><body>'+sections.filter(s=>s!==abstract).map(s=>'<sec id="'+s.key+'"><title>'+xml(s.title)+'</title>'+text(s)+'</sec>').join("")+'</body><back><ref-list>'+refList+'</ref-list></back></article>\n';
 const expectedLinks=[abstract,...sections.filter(s=>s!==abstract)].flatMap(s=>input.mapping.filter(m=>m.sectionId===s.sectionId).map(m=>({key:m.key,label:(m.sourceScope?"Source scope "+m.sourceScope+" ":"")+"["+m.label+"]"})));
 const structure=checkReviewJatsStructure(result,sections,input.entries,expectedLinks);
 return {xml:result,validation:{structure,schema:"Validator Not Configured" as const,publicationReady:false as const}};
}
