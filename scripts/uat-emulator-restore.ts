// Disposable local emulator export/restore probe. No production or real accounts.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {once} from "node:events";
import {initializeApp as initAdmin,deleteApp as deleteAdmin} from "firebase-admin/app";
import {getAuth as adminAuth} from "firebase-admin/auth";
import {getFirestore as adminDb,type CollectionReference} from "firebase-admin/firestore";
import {getStorage as adminStorage} from "firebase-admin/storage";
import {initializeApp,deleteApp} from "firebase/app";
import {getAuth,connectAuthEmulator,signInWithEmailAndPassword,signOut} from "firebase/auth";
import {initializeFirestore,connectFirestoreEmulator,doc,getDocFromServer,terminate,updateDoc} from "firebase/firestore";
import {getStorage,connectStorageEmulator,getMetadata,ref} from "firebase/storage";
import {assertLocalEmulatorEnvironment} from "../src/server/localEmulatorPolicy";
import {startServer} from "../server";

assertLocalEmulatorEnvironment(process.env);
if(process.env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON||process.env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_FILE||
 process.env.TEHQIQ_DEPLOYMENT_MODE||process.env.RAILWAY_PROJECT_ID||process.env.TEHQIQ_BIND_HOST!=="127.0.0.1")
 throw Error("Must be isolated local test mode.");
const mode=process.argv[2],stateFile=process.env.TEHQIQ_RESTORE_EXPECTATION;
assert(mode==="seed"||mode==="restore");assert(stateFile);
const projectId="demo-tehqiq",primary="r57-demo-project",secondary="r57-demo-other";
const users=["owner","viewer","outsider","removed","disabled"].map(role=>({uid:"r57-"+role,email:"r57-"+role+"@example.invalid",password:"Synthetic-backup-R57-2026!",emailVerified:true}));
const [owner,viewer,outsider,removed,disabled]=users;
const create=(pid:string,uid:string,members:Record<string,string>,version:number)=>({id:pid,ownerUid:uid,members,memberList:Object.entries(members).map(([uid,role])=>({uid,role})),title:"Synthetic recovery fixture",version,organizationId:"demo",isDemoProject:false,submissionState:"Draft"});
const admin=initAdmin({projectId}),auth=adminAuth(admin),db=adminDb(admin),bucket=adminStorage(admin).bucket("demo-tehqiq.appspot.com");
const clients=users.map(u=>{const app=initializeApp({apiKey:"demo-r57-api-key",authDomain:"demo-tehqiq.firebaseapp.com",projectId,storageBucket:"demo-tehqiq.appspot.com",appId:"1:123:web:synthetic"},u.uid);
 const a=getAuth(app);connectAuthEmulator(a,"http://127.0.0.1:9099",{disableWarnings:true});
 const fs=initializeFirestore(app,{ignoreUndefinedProperties:true});connectFirestoreEmulator(fs,"127.0.0.1",8080);
 const st=getStorage(app);connectStorageEmulator(st,"127.0.0.1",9199);
 return {app,a,fs,st};
});
const sha=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
function ordered(v:any):any {if(Array.isArray(v))return v.map(ordered);if(v!==null&&typeof v==="object")return Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordered(v[k])]));return v;}
const digest=(v:any)=>sha(JSON.stringify(ordered(v)));
let checks=0,server:Awaited<ReturnType<typeof startServer>>|undefined,modelCalls=0;
const pass=(label:string)=>{checks++;console.log("PASS:",label);};
const deny=(p:Promise<any>,code:RegExp)=>assert.rejects(p,e=>code.test(String((e as any)?.code)));
async function allDocuments(){const records:Record<string,unknown>={};async function read(collection:CollectionReference){for(const d of (await collection.get()).docs){records[d.ref.path]=d.data();for(const child of await d.ref.listCollections())await read(child);}}for(const c of await db.listCollections())await read(c);return records;}
async function authState(){const list=(await auth.listUsers()).users;return list.map(u=>({uid:u.uid,email:u.email,emailVerified:u.emailVerified,disabled:u.disabled,customClaims:u.customClaims??{}})).sort((a,b)=>a.uid.localeCompare(b.uid));}
async function storageState(){const [files]=await bucket.getFiles();const data=[];for(const f of files){const [m]=await f.getMetadata(),[bytes]=await f.download();data.push({path:f.name,sha256:sha(bytes),size:Number(m.size),contentType:m.contentType,cacheControl:m.cacheControl,metadata:m.metadata??{},generation:m.generation,hasToken:Object.hasOwn(m,"downloadTokens")||Object.hasOwn(m.metadata??{},"firebaseStorageDownloadTokens")});}return data.sort((a,b)=>a.path.localeCompare(b.path));}
async function sign(i:number){const {a}=clients[i],u=users[i];const credential=await signInWithEmailAndPassword(a,u.email,u.password);assert.equal(credential.user.uid,u.uid);const token=await credential.user.getIdToken();assert.equal((await auth.verifyIdToken(token,true)).uid,u.uid);return token;}
async function req(pid:string,path:string,token:string|null,status:number,body?:unknown){const r=await fetch("http://127.0.0.1:3000/api/projects/"+pid+path,{method:body===undefined?"GET":"POST",headers:{...(token?{Authorization:"Bearer "+token}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});const result=await r.json();assert.equal(r.status,status,JSON.stringify({path,status:r.status,expected:status,error:result.error}));return result;}
const payload=Buffer.from("Synthetic backup fixture bytes only. No human research.\n");
try{
 if(mode==="seed"){
  assert.equal((await auth.listUsers()).users.length,0);assert.equal((await db.listCollections()).length,0);assert.equal((await bucket.getFiles())[0].length,0);
  for(const u of users)await auth.createUser(u);await auth.updateUser(disabled.uid,{disabled:true});await auth.setCustomUserClaims(viewer.uid,{syntheticBackupFixture:true});
  const members={[owner.uid]:"Owner",[viewer.uid]:"Viewer",[removed.uid]:"Viewer"};
  await db.doc("projects/"+primary).create(create(primary,owner.uid,members,3));
  await db.doc("projects/"+secondary).create(create(secondary,outsider.uid,{[outsider.uid]:"Owner"},1));
  // A separate protected immutable synthetic audit and nested source prove non-root data restores.
  const synthetic={state:"Synthetic receipt only",publicationReady:false,sourceDigest:sha("fixture")};
  await db.doc("projects/"+primary+"/trustedOperationAudits/r57-fixture").create({...synthetic,digest:digest(synthetic)});
  pass("Fresh isolated emulator plus five synthetic accounts, two project scopes, disabled account and pre-removal Viewer membership");
 }else{
  assert.equal((await auth.listUsers()).users.length,users.length);
  const expected=JSON.parse(readFileSync(stateFile,"utf8"));
  assert.equal(digest(await authState()),expected.authDigest);
  assert.equal(digest(await allDocuments()),expected.firestoreDigest);
  const storage=await storageState();assert.equal(storage.length,expected.storage.length);
  // Native import may change object generation. Distinguish content integrity from the app's exact generation-bound receipt.
  const omitGeneration=(x:any)=>x.map(({generation,...metadata}:any)=>metadata);
  assert.equal(digest(omitGeneration(storage)),digest(omitGeneration(expected.storage)));
  pass("Fresh imported Auth and every Firestore document match pre-export digests; Storage bytes and safe metadata also match");
 }
 const tokens=await Promise.all([0,1,2,3].map(sign));const [ot,vt,xt,rt]=tokens;
 await deny(signInWithEmailAndPassword(clients[4].a,disabled.email,disabled.password),/^auth\/user-disabled$/);
 pass("Actual four synthetic password logins; disabled user denied");
 const o=clients[0],v=clients[1],x=clients[2],r=clients[3],pd=doc(o.fs,"projects",primary);
 if(mode==="seed"){
  assert.equal((await getDocFromServer(doc(r.fs,"projects",primary))).data()?.version,3);
  await db.doc("projects/"+primary).update({members:{[owner.uid]:"Owner",[viewer.uid]:"Viewer"},memberList:[{uid:owner.uid,role:"Owner"},{uid:viewer.uid,role:"Viewer"}],version:4});
  await deny(getDocFromServer(doc(r.fs,"projects",primary)),/permission-denied/);
  pass("Actual pre-export Viewer membership was removed and existing authenticated session denied");
 }
 assert.equal((await getDocFromServer(pd)).data()?.version,4);
 assert.equal((await getDocFromServer(doc(v.fs,"projects",primary))).data()?.version,4);
 await deny(getDocFromServer(doc(x.fs,"projects",primary)),/permission-denied/);
 await deny(getDocFromServer(doc(r.fs,"projects",primary)),/permission-denied/);
 await deny(getDocFromServer(doc(o.fs,"projects",secondary)),/permission-denied/);
 assert.equal((await getDocFromServer(doc(x.fs,"projects",secondary))).data()?.version,1);
 await deny(updateDoc(doc(v.fs,"projects",primary),{title:"Unauthorized",version:5}),/permission-denied/);
 pass("Owner/Viewer and reciprocal cross-project access, revoked membership and direct Viewer mutation denial");
 server=await startServer({searchGateway:async()=>{modelCalls++;throw Error("No provider permitted");},retrieval:{allowedTools:{}},registryFetch:async()=>{modelCalls++;throw Error("No provider permitted");}});
 if(!server.listening)await once(server,"listening");
 await req(primary,"/operational-readiness",null,401);
 const readiness=await req(primary,"/operational-readiness",ot,200);assert.equal(readiness.ready,false);
 await req(primary,"/operational-readiness",vt,403);await req(primary,"/trusted-integrity",xt,403);await req(primary,"/trusted-integrity",rt,403);
 pass("Exact authenticated application owner gate and unauthorized membership denial; no production approval");
 if(mode==="seed"){
  const receipt=await req(primary,"/private-files",ot,201,{filename:"r57-fixture.txt",mimeType:"text/plain",contentBase64:payload.toString("base64")});
  assert.equal(receipt.sha256,sha(payload));assert.equal(receipt.accessMode,"Authenticated Server");
  assert(!Object.keys(receipt).some(k=>/token|path|url/i.test(k)));
  const data=await req(primary,"/private-files/"+receipt.id,ot,200);assert.equal(data.contentBase64,payload.toString("base64"));
  await req(primary,"/private-files/"+receipt.id,vt,403);await req(primary,"/private-files/"+receipt.id,xt,403);
  const objectPath="private-project-files/"+primary+"/"+receipt.id;
  for(const c of clients.slice(0,4))await deny(getMetadata(ref(c.st,objectPath)),/^storage\/(unauthenticated|unauthorized|unknown)$/);
  const storage=await storageState();assert.equal(storage.length,1);assert.equal(storage[0].hasToken,false);
  const expected={authDigest:digest(await authState()),firestoreDigest:digest(await allDocuments()),storage,receipt};
  writeFileSync(stateFile,JSON.stringify(expected),{flag:"wx",mode:0o600});
  pass("Original actual private upload/read exact hash, token-free metadata, direct storage denied; full snapshot digests saved");
 }else{
  const expected=JSON.parse(readFileSync(stateFile,"utf8")),receipt=expected.receipt,path="private-project-files/"+primary+"/"+receipt.id;
  const storage=await storageState();assert.equal(storage[0].sha256,receipt.sha256);assert.equal(storage[0].hasToken,false);
  const generationSame=storage[0].generation===expected.storage[0].generation;
  if(generationSame){const file=await req(primary,"/private-files/"+receipt.id,ot,200);assert.equal(file.contentBase64,payload.toString("base64"));pass("Exact original immutable generation-bound private file receipt restores and authentic owner can read bytes");}
  else{await req(primary,"/private-files/"+receipt.id,ot,503);console.log("RESTORE_BLOCKER: native storage import changed generation; existing receipt fails closed, no automatic rebind.");}
  await req(primary,"/private-files/"+receipt.id,vt,403);await req(primary,"/private-files/"+receipt.id,xt,403);await req(primary,"/private-files/"+receipt.id,rt,403);
  for(const c of clients.slice(0,4))await deny(getMetadata(ref(c.st,path)),/^storage\/(unauthenticated|unauthorized|unknown)$/);
  pass("Restored raw Storage metadata denied to all clients; restored unauthorized file access denied");
  assert.equal((await auth.getUser(viewer.uid)).customClaims?.syntheticBackupFixture,true);
  pass("Custom claim and disabled-account state preserved without live credentials");
  console.log("RESTORE_GENERATION_PRESERVED",generationSame);
  assert(generationSame,"Full restore acceptance requires the original exact object generation. No automatic rebind.");
 }
 assert.equal(modelCalls,0);
 console.log("EMULATOR_RESTORE_"+mode.toUpperCase()+"_PASS",checks);
}finally{
 if(server)await new Promise<void>(resolve=>{server!.closeAllConnections();server!.close(()=>resolve());});
 await Promise.all(clients.map(async c=>{await signOut(c.a);await terminate(c.fs);await deleteApp(c.app);}));
 await db.terminate();await deleteAdmin(admin);
}
