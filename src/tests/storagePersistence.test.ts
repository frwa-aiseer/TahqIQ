import {beforeEach,describe,expect,it,vi} from "vitest";
const request=vi.hoisted(()=>vi.fn());
vi.mock("../lib/authenticatedFetch",()=>({authenticatedProjectFetch:request}));
vi.mock("../lib/firebase",()=>({firebaseStatus:"Configured",getFirebaseServices:()=>({auth:{currentUser:{uid:"researcher-1"}}})}));
import {calculateFileSha256,uploadProjectFile,readPrivateProjectFile,readVerifiedProjectFile,readProjectFileBytes,ProjectFileUploadError} from "../lib/storageService";
const sha="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const file=()=>new File(["abc"],"fixture.txt",{type:"text/plain"});
const record={id:"file-1",projectId:"project-1",filename:"fixture.txt",mimeType:"text/plain",sizeBytes:3,sha256:sha,uploadedByUid:"researcher-1",uploadedAt:"2026-01-01",accessMode:"Authenticated Server",persistenceStatus:"Persisted",verificationState:"Unverified"};
const response=(x:any,ok=true)=>({ok,json:async()=>x});
describe("research file persistence",()=>{
 beforeEach(()=>vi.clearAllMocks());
 it("calculates deterministic actual bytes SHA-256",async()=>expect(await calculateFileSha256(file())).toBe(sha));
 it("sends only bounded file bytes/name/type to authenticated route and requires exact receipt",async()=>{
  request.mockResolvedValue(response(record));
  expect(await uploadProjectFile("project-1",file(),"researcher-1")).toEqual(record);
  expect(request).toHaveBeenCalledWith("/api/projects/project-1/private-files","project-1",{method:"POST",body:JSON.stringify({filename:"fixture.txt",mimeType:"text/plain",contentBase64:"YWJj"})});
 });
 it("never reports failure or forged/URL-bearing response as persisted",async()=>{
  for(const r of [response({},false),response({...record,sha256:"a".repeat(64)}),response({...record,downloadUrl:"https://example.invalid/?token=fixture"})]){
   request.mockResolvedValueOnce(r);
   await expect(uploadProjectFile("project-1",file(),"researcher-1")).rejects.toBeInstanceOf(ProjectFileUploadError);
  }
 });
 it("blocks impersonation and over-limit file without sending bytes",async()=>{
  await expect(uploadProjectFile("project-1",file(),"other")).rejects.toBeInstanceOf(ProjectFileUploadError);
  await expect(uploadProjectFile("project-1",new File([new Uint8Array(1024*1024+1)],"x.txt"),"researcher-1")).rejects.toBeInstanceOf(ProjectFileUploadError);
  expect(request).not.toHaveBeenCalled();
 });
 it("uses exact legacy file ID with sanitized byte receipt, never a raw SDK path or bearer URL",async()=>{
  const receipt={id:"file-1",projectId:"project-1",sha256:sha,sizeBytes:3,accessMode:"Authenticated Server",legacyTokenReviewRequired:true};
  request.mockResolvedValueOnce(response({receipt,contentBase64:"YWJj"}));
  expect((await readVerifiedProjectFile("project-1","file-1")).legacyTokenReviewRequired).toBe(true);
  expect(request).toHaveBeenCalledWith("/api/projects/project-1/legacy-files/file-1","project-1");
  request.mockResolvedValueOnce(response({receipt:{...receipt,downloadUrl:"fixture"},contentBase64:"YWJj"}));
  await expect(readVerifiedProjectFile("project-1","file-1")).rejects.toThrow(/identity/);
  await expect(readProjectFileBytes("project-1","projects/project-1/files/file-1_fixture.txt")).rejects.toThrow(/raw storage/);
 });
 it("checks downloaded bytes against receipt and rejects tampering",async()=>{
  request.mockResolvedValueOnce(response({receipt:record,contentBase64:"YWJj"}));
  expect(Array.from((await readPrivateProjectFile("project-1","file-1")).bytes)).toEqual([97,98,99]);
  request.mockResolvedValueOnce(response({receipt:record,contentBase64:"YWJk"}));
  await expect(readPrivateProjectFile("project-1","file-1")).rejects.toThrow(/integrity/);
 });
});
