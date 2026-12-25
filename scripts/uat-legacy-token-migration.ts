/** Synthetic-only, fixed fixture migration probe. Never a production migration CLI. */
import type {Firestore} from "firebase-admin/firestore";
import type {Bucket} from "@google-cloud/storage";
import {createHash} from "node:crypto";
import {assertLocalEmulatorEnvironment} from "../src/server/localEmulatorPolicy";
import {digestWorkflowPayload as digest} from "../src/server/durableWorkflowOrchestrator";
import {hasDownloadTokenField} from "../src/server/privateProjectFiles";
const projectId="uat-owner-project",fileId="legacy-fixture",ownerUid="uat-owner-synthetic";
const oldPath=`projects/${projectId}/files/${fileId}_fixture.txt`,newPath=`projects/${projectId}/files/${fileId}_r40a_private_fixture.txt`;
const bytes=Buffer.from("Legacy synthetic fixture"),hash=createHash("sha256").update(bytes).digest("hex");
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
export function assertSyntheticMigrationScope(env:NodeJS.ProcessEnv,bucketName:string){
 assertLocalEmulatorEnvironment(env);
 if(env.VITE_TEHQIQ_LOCAL_EMULATORS!=="1"||env.VITE_FIREBASE_PROJECT_ID!=="demo-tehqiq"||bucketName!=="demo-tehqiq.appspot.com"||env.TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON||env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON||env.FIREBASE_ADMIN_SERVICE_ACCOUNT_PATH||env.GOOGLE_APPLICATION_CREDENTIALS)throw Error("Synthetic migration scope denied.");
}
export function buildSyntheticMigrationPlan(record:Record<string,unknown>,meta:any){
 if(record.id!==fileId||record.projectId!==projectId||record.uploadedByUid!==ownerUid||record.storagePath!==oldPath||record.sha256!==hash||record.sizeBytes!==bytes.length||record.downloadUrl!=="https://example.invalid/?token=historical-fixture"||Object.keys(record).sort().join("|")!=="downloadUrl|id|projectId|sha256|sizeBytes|storagePath|uploadedByUid"||meta?.contentType!=="text/plain"||Number(meta.size)!==bytes.length||meta.metadata?.projectId!==projectId||meta.metadata?.uploaderUid!==ownerUid||meta.metadata?.sha256!==hash||!/^\d+$/.test(meta.generation)||!/^\d+$/.test(meta.metageneration))throw Error("Exact synthetic fixture provenance required.");
 const {downloadUrl:_,...rest}=record;
 const replacement={...rest,storagePath:newPath,accessMode:"Authenticated Server"};
 return {oldPath,newPath,oldDigest:digest(record),oldGeneration:String(meta.generation),oldMetageneration:String(meta.metageneration),replacement,sha256:hash};
}
/** Defaults to read-only planning. Fixed fixture never receives an arbitrary pathname. */
export async function runSyntheticMigration(db:Firestore,bucket:Bucket,execute=false,verifyScopedAccess?:()=>Promise<void>){
 assertSyntheticMigrationScope(process.env,bucket.name);
 if(execute&&!verifyScopedAccess)throw Error("Explicit pre-deletion scoped access verification required.");
 const project=db.doc(`projects/${projectId}`),doc=project.collection("files").doc(fileId),audit=project.collection("legacyFileAudits").doc("r40a-synthetic-migration");
 const checkOwner=async()=>{const p=(await project.get()).data();if(p?.ownerUid!==ownerUid||p.organizationId!=="org-example-invalid")throw Error("Synthetic owner scope changed.");};
 await checkOwner();const prior=(await doc.get()).data();if(!prior)throw Error("Fixture absent.");
 const [meta]=await bucket.file(oldPath).getMetadata(),plan=buildSyntheticMigrationPlan(prior,meta);
 const [original]=await bucket.file(oldPath,{generation:plan.oldGeneration}).download();if(!original.equals(bytes)||sha(original)!==plan.sha256)throw Error("Synthetic fixture bytes changed.");
 if(!execute)return {stage:"Plan only",fileId,sha256:plan.sha256};
 const fresh=bucket.file(newPath);await fresh.save(original,{resumable:false,preconditionOpts:{ifGenerationMatch:0},metadata:{contentType:"text/plain",cacheControl:"private, no-store",metadata:{projectId,fileId,sha256:hash,uploaderUid:ownerUid}}});
 const verifyNew=async()=>{const [m]=await fresh.getMetadata();if(hasDownloadTokenField(m)||m.contentType!=="text/plain"||m.cacheControl!=="private, no-store"||m.metadata?.projectId!==projectId||m.metadata?.fileId!==fileId||m.metadata?.sha256!==hash||Number(m.size)!==bytes.length||!m.generation||!m.metageneration)throw Error("Replacement metadata/token verification failed.");const [b]=await bucket.file(newPath,{generation:m.generation}).download();if(!b.equals(bytes)||sha(b)!==hash)throw Error("Replacement byte verification failed.");return m;};
 const replacement=await verifyNew();
 const checkOld=async()=>{const [m]=await bucket.file(oldPath).getMetadata();if(m.generation!==plan.oldGeneration||m.metageneration!==plan.oldMetageneration||Number(m.size)!==bytes.length)throw Error("Original fixture drift; no deletion.");};
 await db.runTransaction(async tx=>{const [p,current,prevAudit]=await Promise.all([tx.get(project),tx.get(doc),tx.get(audit)]);if(p.data()?.ownerUid!==ownerUid||p.data()?.organizationId!=="org-example-invalid"||!current.exists||digest(current.data())!==plan.oldDigest||prevAudit.exists)throw Error("Migration precondition changed.");await checkOld();const m=await verifyNew();if(m.generation!==replacement.generation||m.metageneration!==replacement.metageneration)throw Error("Replacement drift.");tx.set(doc,plan.replacement);tx.create(audit,{action:"SYNTHETIC_LEGACY_FILE_RELOCATED",actorUid:ownerUid,projectId,fileId,sha256:hash,sizeBytes:bytes.length,beforeDigest:plan.oldDigest,afterDigest:digest(plan.replacement),at:new Date().toISOString(),syntheticOnly:true});});
 // A committed receipt and verified new version are prerequisites. Leave both copies on ambiguous outcome.
 await checkOwner();if(digest((await doc.get()).data())!==digest(plan.replacement)||!(await audit.get()).exists)throw Error("Committed relocation not established; no deletion.");
 await verifyScopedAccess!();
 const m=await verifyNew();if(m.generation!==replacement.generation||m.metageneration!==replacement.metageneration)throw Error("Replacement drift; no deletion.");await checkOld();
 if(digest((await doc.get()).data())!==digest(plan.replacement))throw Error("Relocation receipt changed after verification; no deletion.");
 // Fixed synthetic path only; generation-guarded. Never a generic/bulk delete.
 await bucket.file(oldPath,{generation:plan.oldGeneration}).delete({ifGenerationMatch:plan.oldGeneration,ifMetagenerationMatch:plan.oldMetageneration});
 const [exists]=await bucket.file(oldPath).exists();if(exists)throw Error("Old synthetic object remains.");
 await verifyNew();
 return {stage:"Synthetic migrated",fileId,sha256:hash};
}
