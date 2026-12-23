import { execFile } from "node:child_process";
import { mkdtemp,writeFile,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe,expect,it } from "vitest";
import { hasPdfMagic,offlineSeccompFilter } from "../server/localPdfParser";

describe("local PDF security boundary",()=>{
  it("requires PDF signature and trailing EOF rather than extension alone",()=>{
    expect(hasPdfMagic(Buffer.from("%PDF-1.7\nfixture\n%%EOF\n"))).toBe(true);
    expect(hasPdfMagic(Buffer.from("not pdf\n%%EOF"))).toBe(false);
    expect(hasPdfMagic(Buffer.from("%PDF-1.7\nmissing EOF"))).toBe(false);
    expect(hasPdfMagic(Buffer.from("%PDF-1.7\n%%EOF\ntrailing executable"))).toBe(false);
  });
  it.skipIf(process.platform!=="linux"||process.arch!=="x64")("OS sandbox denies socket creation and unmounted synthetic file access",async()=>{
    const dir=await mkdtemp(join(tmpdir(),"tehqiq-sandbox-test-")), marker=join(dir,"test-private-marker");
    try{
      await writeFile(marker,"synthetic fixture only");
      const program="import socket,os,sys\nassert not os.path.exists(sys.argv[1])\ntry:\n socket.socket(socket.AF_INET,socket.SOCK_STREAM)\nexcept PermissionError:\n print('socket creation denied; marker inaccessible')\nelse:\n sys.exit(42)";
      const stdout=await new Promise<string>((resolve,reject)=>{
        const child=execFile("/usr/bin/bwrap",["--unshare-pid","--die-with-parent","--new-session","--ro-bind","/usr","/usr","--ro-bind","/lib","/lib","--ro-bind","/lib64","/lib64","--dev","/dev","--tmpfs","/tmp","--seccomp","0","--","/usr/bin/python3","-I","-c",program,marker],{timeout:4000,env:{PATH:"/usr/bin",LANG:"C"}},(err,out)=>err?reject(err):resolve(out));
        child.stdin?.on("error",()=>{});child.stdin?.end(offlineSeccompFilter());
      });
      expect(stdout).toContain("socket creation denied; marker inaccessible");
    }finally{await rm(dir,{recursive:true,force:true});}
  });
});
