import {describe,it,expect} from "vitest";
import {validatePrivateFileUpload,PRIVATE_FILE_LIMIT,privateUploadLimit,hasDownloadTokenField} from "../server/privateProjectFiles";
const input=(filename="fixture.txt",mimeType="text/plain",data="abc")=>({filename,mimeType,contentBase64:Buffer.from(data).toString("base64")});
describe("private file server validation",()=>{
 it("hashes exact input and rejects client ownership/path/token fields",()=>{
  expect(validatePrivateFileUpload(input()).sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  for(const extra of [{projectId:"other"},{uploadedByUid:"forged"},{downloadUrl:"fixture"},{storagePath:"other"},{sha256:"forged"}])expect(()=>validatePrivateFileUpload({...input(),...extra})).toThrow(/Only/);
 });
 it("rejects dangerous filename, false MIME, invalid base64, malformed PDF, invalid JSON and binary",()=>{
  for(const x of [input("../a.txt"),input("a.pdf","text/plain"),{...input(),contentBase64:"a!!="},input("a.pdf","application/pdf","not pdf"),input("a.json","application/json","not json"),input("a.txt","text/plain","a\0b")])expect(()=>validatePrivateFileUpload(x)).toThrow();
 });
 it("enforces bounded configured size and rejects invalid policy without widening",()=>{
  expect(privateUploadLimit({TEHQIQ_PRIVATE_FILE_MAX_BYTES:"2048"})).toBe(2048);
  expect(privateUploadLimit({})).toBe(PRIVATE_FILE_LIMIT);
  for(const max of ["0","999","1048577","broken","100.5"])expect(()=>privateUploadLimit({TEHQIQ_PRIVATE_FILE_MAX_BYTES:max})).toThrow(/policy/);
  expect(()=>validatePrivateFileUpload(input("x.txt","text/plain","a".repeat(2049)),2048)).toThrow(/limit/);
 });
 it("rejects token field presence even with blank or null value",()=>{
  expect(hasDownloadTokenField({metadata:{sha256:"fixture"}})).toBe(false);
  for(const meta of [{metadata:{firebaseStorageDownloadTokens:""}},{metadata:{firebaseStorageDownloadTokens:null}},{downloadTokens:[]}])expect(hasDownloadTokenField(meta)).toBe(true);
 });
 it("rejects empty/oversized bytes before storage",()=>{
  for(const value of [input("x.txt","text/plain",""),input("x.txt","text/plain","a".repeat(PRIVATE_FILE_LIMIT+1))])expect(()=>validatePrivateFileUpload(value)).toThrow(/limit/);
 });
});
