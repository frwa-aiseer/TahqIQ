import { existsSync } from "node:fs";
import { describe,expect,it,vi } from "vitest";
const mock=vi.hoisted(()=>vi.fn());
vi.mock("node:child_process",()=>({execFile:mock,default:{execFile:mock}}));
import { localPdfParser } from "../server/localPdfParser";
const input={projectId:"p1",filename:"fixture.pdf",mimeType:"application/pdf",content:Buffer.from("%PDF-1.7\nfixture\n%%EOF\n"),createdByUid:"owner"};
describe.skipIf(process.platform!=="linux"||process.arch!=="x64")("PDF sandbox fail-closed process errors",()=>{
  it.each([
    [Object.assign(new Error("missing runtime"),{code:"ENOENT"}),"","Not Configured"],
    [Object.assign(new Error("sandbox unavailable"),{code:1}),"bwrap: operation not permitted","Not Configured"],
    [Object.assign(new Error("timeout"),{killed:true}),"","time limit"],
    [Object.assign(new Error("buffer"),{code:"ERR_CHILD_PROCESS_STDIO_MAXBUFFER"}),"","output exceeded"],
  ])("returns safe error and cleans temp PDF: %s",async(err,stderr,expected)=>{
    let tempFile="";mock.mockImplementationOnce((_tool:string,args:string[],_options:unknown,callback:Function)=>{
      const index=args.indexOf("/document.pdf");tempFile=args[index-1];expect(existsSync(tempFile)).toBe(true);
      queueMicrotask(()=>callback(err,"",stderr));return {stdin:{on:()=>{},end:()=>{}}};
    });
    await expect(localPdfParser(input)).rejects.toThrow(expected);expect(tempFile).toContain("tehqiq-pdf-");expect(existsSync(tempFile)).toBe(false);
  });
});
