import { execFile } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DocumentParserAdapter, DocumentParserResult } from "../lib/documentIngestionRouter";
import type { DocumentExtractedBlock } from "../types";

export const MAX_PDF_BYTES = 256 * 1024;
export const MAX_PDF_PAGES = 20;
const MAX_PDF_TEXT_BYTES = 96 * 1024;

export function hasPdfMagic(bytes: Uint8Array): boolean {
  const header=Buffer.from(bytes.subarray(0,16)).toString("latin1");
  const footer=Buffer.from(bytes.subarray(Math.max(0,bytes.length-1024))).toString("latin1");
  return /^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(header) && /%%EOF[\x00\x09\x0a\x0c\x0d\x20]*$/.test(footer);
}

// Linux x86-64 seccomp filter denies sockets and asynchronous io_uring access.
// The child inherits only stdout/stderr pipes and the filter on stdin. The mount
// namespace exposes only the uploaded PDF and parser runtime (never app secrets).
export function offlineSeccompFilter(): Buffer {
  if(process.platform!=="linux" || process.arch!=="x64")throw new Error("Sandboxed local PDF parser Not Configured on this platform.");
  const statements:number[][]=[[0x20,0,0,4],[0x15,1,0,0xc000003e],[0x06,0,0,0x80000000],[0x20,0,0,0],[0x35,0,1,0x40000000],[0x06,0,0,0x00050001]];
  for(const nr of [41,42,44,46,53,307,425])statements.push([0x15,0,1,nr],[0x06,0,0,0x00050001]);
  statements.push([0x06,0,0,0x7fff0000]);
  const buffer=Buffer.alloc(statements.length*8);
  statements.forEach(([code,jt,jf,k],i)=>{const offset=i*8;buffer.writeUInt16LE(code,offset);buffer.writeUInt8(jt,offset+2);buffer.writeUInt8(jf,offset+3);buffer.writeUInt32LE(k,offset+4);});
  return buffer;
}
// No shell, user commands, URLs, remote services, client-derived paths, or
// unconfined fallback. Require Linux bubblewrap + prlimit + Poppler.
function run(tool:"pdfinfo"|"pdftotext",args:string[],filePath:string,timeout:number,maxBuffer:number):Promise<{stdout:string;stderr:string}>{
  const filter=offlineSeccompFilter();
  const sandboxArgs=["--unshare-pid","--die-with-parent","--new-session","--dir","/usr/bin",
    "--ro-bind","/usr/bin/pdftotext","/usr/bin/pdftotext","--ro-bind","/usr/bin/pdfinfo","/usr/bin/pdfinfo","--ro-bind","/usr/bin/prlimit","/usr/bin/prlimit",
    "--ro-bind","/usr/lib","/usr/lib","--ro-bind","/usr/lib64","/usr/lib64","--symlink","usr/lib","/lib","--symlink","usr/lib64","/lib64",
    "--ro-bind","/usr/share/fonts","/usr/share/fonts","--ro-bind","/usr/share/poppler","/usr/share/poppler","--dev","/dev","--tmpfs","/tmp","--dir","/etc",
    "--ro-bind","/etc/fonts","/etc/fonts","--ro-bind","/etc/ld.so.cache","/etc/ld.so.cache","--ro-bind",filePath,"/document.pdf","--chdir","/tmp","--seccomp","0","--",
    "/usr/bin/prlimit","--as=536870912","--cpu=8","--nofile=64","--fsize=1048576","--",`/usr/bin/${tool}`,...args];
  return new Promise((resolve,reject)=>{
    const child=execFile("/usr/bin/bwrap",sandboxArgs,{encoding:"utf8",timeout,maxBuffer,killSignal:"SIGKILL",windowsHide:true,env:{PATH:"/usr/bin",LANG:"C",LC_ALL:"C",HOME:"/tmp"}},(error,stdout,stderr)=>{
      if(error){const code=(error as NodeJS.ErrnoException).code;
        reject(new Error(code==="ENOENT" || /bwrap:|prlimit:/.test(stderr)?"Sandboxed local PDF parser Not Configured.":error.killed?"PDF parser exceeded its time limit.":code==="ERR_CHILD_PROCESS_STDIO_MAXBUFFER"?"PDF parser output exceeded its limit.":"PDF parsing failed: encrypted, malformed, or unsupported PDF."));return;}
      if(/(?:Syntax Error|Syntax Warning|Command Line Error|Error:)/i.test(stderr)){reject(new Error("PDF parser reported malformed or unsupported structure."));return;}
      resolve({stdout,stderr});
    });
    child.stdin?.on("error",()=>{/* exit callback reports failure */});child.stdin?.end(filter);
  });
}

let activePdfParsers=0;
export const localPdfParser:DocumentParserAdapter=async(input):Promise<DocumentParserResult>=>{
  const bytes=typeof input.content==="string"?Buffer.from(input.content,"utf8"):input.content instanceof ArrayBuffer?Buffer.from(input.content):Buffer.from(input.content);
  if(input.mimeType!=="application/pdf" || !input.filename.toLowerCase().endsWith(".pdf") || bytes.length>MAX_PDF_BYTES || !hasPdfMagic(bytes))throw new Error("PDF MIME, signature, end marker or size is invalid.");
  if(activePdfParsers>=2)throw new Error("Local PDF parser busy; retry shortly.");
  activePdfParsers++;let dir:string|undefined;
  try{
    dir=await mkdtemp(join(tmpdir(),"tehqiq-pdf-"));const path=join(dir,"document.pdf");
    await writeFile(path,bytes,{mode:0o600,flag:"wx"});
    const version=await run("pdftotext",["-v"],path,2000,8192);
    const parsedVersion=(version.stderr+"\n"+version.stdout).match(/pdftotext version ([0-9.]+)/i)?.[1];
    if(!parsedVersion)throw new Error("Local PDF parser version unavailable.");
    const info=await run("pdfinfo",["/document.pdf"],path,4000,32768);
    const pageFields=[...info.stdout.matchAll(/^Pages:\s*(\d+)\s*$/gm)],encryptionFields=[...info.stdout.matchAll(/^Encrypted:\s*(yes|no)\b[^\r\n]*$/gm)];
    if(pageFields.length!==1 || encryptionFields.length!==1)throw new Error("PDF page count or encryption status is ambiguous.");
    const pages=Number(pageFields[0][1]);
    if(encryptionFields[0][1]!=="no")throw new Error("Encrypted PDF is unsupported; provide an authorized unencrypted copy.");
    if(!Number.isSafeInteger(pages)||pages<1||pages>MAX_PDF_PAGES)throw new Error(`PDF must contain 1–${MAX_PDF_PAGES} pages.`);
    const {stdout}=await run("pdftotext",["-f","1","-l",String(pages),"-enc","UTF-8","-layout","/document.pdf","-"],path,8000,MAX_PDF_TEXT_BYTES);
    if(Buffer.byteLength(stdout,"utf8")>MAX_PDF_TEXT_BYTES || stdout.includes("\ufffd"))throw new Error("PDF text exceeds extraction limit or contains invalid text.");
    const split=stdout.split("\f");
    if(split.length!==pages+1 || split[pages].trim()!=="")throw new Error("PDF page boundaries could not be preserved exactly.");
    const blocks:DocumentExtractedBlock[]=[], warnings:string[]=[];
    for(let p=0;p<pages;p++){
      const text=split[p].replace(/\r\n/g,"\n").trim();
      if(!text){warnings.push(`Page ${p+1} contains no extractable text and was not indexed; OCR is not configured.`);continue;}
      if(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text))throw new Error("PDF extractor produced unsupported control characters.");
      blocks.push({blockId:`page-${p+1}`,blockType:"Text",text,pageNumber:p+1,sourceLocation:`page:${p+1}`,parserId:"poppler-pdftotext-layout"});
    }
    if(!blocks.length)throw new Error("No extractable PDF text; scan-only or empty PDF. OCR is not configured.");
    return {status:"Parsed",blocks,warnings,provenance:{parserId:"poppler-pdftotext-layout",parserVersion:parsedVersion,deterministic:true}};
  }finally{try{if(dir)await rm(dir,{recursive:true,force:true});}finally{activePdfParsers--;}}
};
