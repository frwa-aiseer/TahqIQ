// Synthetic, emulator-only SDK migration gate. No real credentials, project or provider.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { initializeApp as initAdmin, deleteApp as deleteAdmin } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminDb } from "firebase-admin/firestore";
import { getStorage as getAdminStorage } from "firebase-admin/storage";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { initializeFirestore, connectFirestoreEmulator, doc, getDocFromServer, updateDoc, terminate, waitForPendingWrites } from "firebase/firestore";
import { getStorage, connectStorageEmulator, ref, getMetadata } from "firebase/storage";
import { assertLocalEmulatorEnvironment } from "../src/server/localEmulatorPolicy";
import { startServer } from "../server";

assertLocalEmulatorEnvironment(process.env);
if(process.env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON || process.env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_FILE ||
  process.env.TEHQIQ_DEPLOYMENT_MODE || process.env.RAILWAY_PROJECT_ID ||
  process.env.TEHQIQ_BIND_HOST && process.env.TEHQIQ_BIND_HOST !== "127.0.0.1")
  throw Error("Only isolated demo emulator configuration allowed.");

const projectId = "demo-tehqiq", project = "r55-sdk-fixture", otherProject = "r55-sdk-other";
const owner = { uid: "r55-owner", email: "r55-owner@example.invalid", password: "Synthetic-r55-only-2026", emailVerified: true};
const member = { uid: "r55-member", email: "r55-member@example.invalid", password: "Synthetic-r55-only-2026", emailVerified: true};
const outsider = { uid: "r55-outsider", email: "r55-outsider@example.invalid", password: "Synthetic-r55-only-2026", emailVerified: true};
const admin = initAdmin({projectId}), aa = getAdminAuth(admin), adb = getAdminDb(admin);
const records = [owner,member,outsider];
const clients = records.map(u => {
  const app = initializeApp({apiKey:"demo-r55-api-key",authDomain:"demo-tehqiq.firebaseapp.com",projectId,storageBucket:"demo-tehqiq.appspot.com",appId:"1:123:web:synthetic"},u.uid);
  const auth=getAuth(app);connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});
  const db=initializeFirestore(app,{ignoreUndefinedProperties:true});connectFirestoreEmulator(db,"127.0.0.1",8080);
  const storage=getStorage(app);connectStorageEmulator(storage,"127.0.0.1",9199);
  return {app,auth,db,storage};
});
let server: Awaited<ReturnType<typeof startServer>> | undefined;
let checks=0;
const check=(name:string)=>{checks++;console.log("PASS:",name);};
const deny=async(p:Promise<any>,code:RegExp)=>assert.rejects(p,e=>typeof (e as any)?.code==="string"&&code.test((e as any).code));
const base="http://127.0.0.1:3000/api/projects/"+project;
async function request(suffix:string,token:string|null,status:number,body?:unknown){
  const response=await fetch(base+suffix,{method:body===undefined?"GET":"POST",headers:{...(token?{Authorization:"Bearer "+token}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  assert.equal(response.status,status,`Unexpected HTTP ${suffix}: ${await response.clone().text()}`);
  return response.json();
}
try{
  for (const u of records) await aa.createUser(u);
  const members={[owner.uid]:"Owner",[member.uid]:"Viewer"};
  await adb.doc("projects/"+project).set({id:project,ownerUid:owner.uid,members,memberList:Object.entries(members).map(([uid,role])=>({uid,role})),title:"Synthetic SDK fixture",organizationId:"demo",version:1,isDemoProject:false,submissionState:"Draft"});
  await adb.doc("projects/"+otherProject).set({id:otherProject,ownerUid:outsider.uid,members:{[outsider.uid]:"Owner"},memberList:[{uid:outsider.uid,role:"Owner"}],title:"Separate synthetic project",organizationId:"demo-other",version:1,isDemoProject:false,submissionState:"Draft"});
  const tokens=[];
  for(let i=0;i<clients.length;i++){
    const {auth}=clients[i],u=records[i],logged=await signInWithEmailAndPassword(auth,u.email,u.password);
    assert.equal(logged.user.uid,u.uid);assert.equal(logged.user.emailVerified,true);
    const token=await logged.user.getIdToken();assert.equal((await aa.verifyIdToken(token,true)).uid,u.uid);tokens.push(token);
  }
  check("Actual three isolated Firebase Auth sign-ins and Admin verified ID tokens");
  const [o,m,x]=clients,[ot,mt,xt]=tokens;
  const oDoc=doc(o.db,"projects",project),mDoc=doc(m.db,"projects",project),xDoc=doc(x.db,"projects",project);
  assert.equal((await getDocFromServer(oDoc)).data()?.version,1);
  assert.equal((await getDocFromServer(mDoc)).data()?.version,1);
  await deny(getDocFromServer(xDoc),/permission-denied/);
  assert.equal((await getDocFromServer(doc(x.db,"projects",otherProject))).data()?.version,1);
  await deny(getDocFromServer(doc(o.db,"projects",otherProject)),/permission-denied/);
  await deny(updateDoc(mDoc,{title:"Unauthorized viewer",version:2}),/permission-denied/);
  await updateDoc(oDoc,{title:"Owner revised fixture",version:2});await waitForPendingWrites(o.db);
  assert.equal((await adb.doc("projects/"+project).get()).data()?.version,2);
  check("Actual SDK project membership, cross-project denial, Viewer write denial, Owner versioned edit");
  let modelCalls=0;
  server=await startServer({searchGateway:async()=>{modelCalls++;throw Error("Provider forbidden in SDK migration probe");},retrieval:{allowedTools:{}},registryFetch:async()=>{modelCalls++;throw Error("Registry forbidden in SDK migration probe");}});
  if(!server.listening)await once(server,"listening");
  await request("/operational-readiness",null,401);
  const ownerStatus=await request("/operational-readiness",ot,200);assert.equal(ownerStatus.ready,false);
  await request("/operational-readiness",mt,403);await request("/operational-readiness",xt,403);
  const memberDiagnostic=await request("/trusted-integrity",mt,200);assert.equal(memberDiagnostic.publicationReady,false);
  check("Actual application HTTP authenticated owner-only and member scopes, no publication approval");
  const bytes=Buffer.from("Synthetic SDK migration fixture only\n");
  const receipt=await request("/private-files",ot,201,{filename:"fixture.txt",mimeType:"text/plain",contentBase64:bytes.toString("base64")});
  assert.equal(receipt.sha256,createHash("sha256").update(bytes).digest("hex"));assert.equal(receipt.accessMode,"Authenticated Server");
  assert.equal(Object.keys(receipt).some(k=>/url|token|path/i.test(k)),false);
  const file=await request("/private-files/"+receipt.id,ot,200);assert.equal(file.contentBase64,bytes.toString("base64"));
  await request("/private-files/"+receipt.id,mt,403);await request("/private-files/"+receipt.id,xt,403);
  const storagePath="private-project-files/"+project+"/"+receipt.id;
  for(const c of clients)await deny(getMetadata(ref(c.storage,storagePath)),/^storage\/(unauthenticated|unauthorized|unknown)$/);
  const [metadata]=await getAdminStorage(admin).bucket("demo-tehqiq.appspot.com").file(storagePath).getMetadata();
  assert.equal(Object.hasOwn(metadata,"downloadTokens")||Object.hasOwn(metadata.metadata??{},"firebaseStorageDownloadTokens"),false);
  check("Actual authenticated private upload/download, exact hash, no emitted token and direct Storage metadata denial");
  await adb.doc("projects/"+project).update({members:{[owner.uid]:"Owner"},memberList:[{uid:owner.uid,role:"Owner"}],version:3});
  await request("/trusted-integrity",mt,403);await deny(getDocFromServer(mDoc),/permission-denied/);
  check("Membership removal blocks existing token and direct SDK project read");
  await aa.updateUser(outsider.uid,{disabled:true});
  await deny(aa.verifyIdToken(xt,true),/^auth\/(user-disabled|id-token-revoked)$/);
  check("Admin checkRevoked rejects an actual disabled emulator user's prior token");
  await signOut(o.auth);assert.equal(o.auth.currentUser,null);await signInWithEmailAndPassword(o.auth,owner.email,owner.password);
  assert.equal(o.auth.currentUser?.uid,owner.uid);assert.equal(modelCalls,0);
  check("Actual sign-out / re-authentication, zero provider calls");
  console.log("SDK_MIGRATION_EMULATOR_PASS",checks);
}finally{
  if(server)await new Promise<void>(resolve=>{server!.closeAllConnections();server!.close(()=>resolve());});
  await Promise.all(clients.map(async c=>{await signOut(c.auth);await terminate(c.db);await deleteApp(c.app);}));
  await adb.terminate();await deleteAdmin(admin);
}
