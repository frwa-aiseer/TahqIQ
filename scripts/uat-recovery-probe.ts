/** Actual isolated Firestore recovery exercise only. No production entry or
 * restore API: preserve trusted state, test rollback and restore only a synthetic
 * draft title by a new monotonic version. */
import type {Firestore} from "firebase-admin/firestore";
import {assertLocalEmulatorEnvironment} from "../src/server/localEmulatorPolicy";
import {FirestoreAtomicWorkflowStore,digestWorkflowPayload as digest} from "../src/server/durableWorkflowOrchestrator";
export async function runSyntheticRecoveryProbe(db:Firestore,owner:{uid:string;email:string}){
 assertLocalEmulatorEnvironment(process.env);
 const projectId="uat-synthetic-recovery-probe",path="projects/"+projectId,entry=path+"/recoveryProbe/initial",collision=path+"/recoveryProbe/collision";
 const source={id:projectId,ownerUid:owner.uid,members:{[owner.uid]:"Owner"},title:"Synthetic draft baseline",version:1,submissionState:"Draft",sources:[],claims:[],analysisOutputs:[],isDemoProject:false};
 const initial={id:"initial",state:"Synthetic baseline",publicationReady:false},fixed={id:"collision",state:"Synthetic immutable",publicationReady:false};
 if((await db.doc(path).get()).exists)throw Error("Recovery probe requires a new disposable synthetic project.");
 await db.doc(path).create(source);await db.doc(entry).create(initial);await db.doc(collision).create(fixed);
 const store=new FirestoreAtomicWorkflowStore(db,{projectId,actorUid:owner.uid,actorEmail:owner.email,actorRole:"Owner",action:"SYNTHETIC_RECOVERY_PROBE",entityType:"RecoveryProbe",route:"isolated-admin-test-only"});
 let rejected=false;
 try{await store.transaction(async tx=>{tx.set(entry,{...initial,state:"Synthetic attempted mutation"});tx.create(collision,{...fixed,state:"Synthetic forbidden overwrite"});});}catch{rejected=true;}
 if(!rejected||digest((await db.doc(entry).get()).data())!==digest(initial)||digest((await db.doc(collision).get()).data())!==digest(fixed)||(await db.collection(path+"/trustedOperationAudits").get()).size!==0)throw Error("Actual atomic collision rollback failed: original receipt or audit changed.");
 await store.transaction(async tx=>{tx.set(entry,{...initial,state:"Synthetic retry committed"});tx.create(path+"/recoveryProbe/recovered",{id:"recovered",state:"Synthetic recovery verified",publicationReady:false});});
 if((await db.doc(entry).get()).data()?.state!=="Synthetic retry committed"||!(await db.doc(path+"/recoveryProbe/recovered").get()).exists)throw Error("Actual recovery retry failed.");
 const baseline=(await db.doc(path).get()).data()!;
 const edit=async(expected:number,title:string)=>store.transaction(async tx=>{const p=await tx.get(path) as typeof source;if(!p||p.version!==expected||p.id!==projectId||p.submissionState!=="Draft"||p.ownerUid!==owner.uid)throw Error("Exact current disposable synthetic draft version required.");tx.set(path,{...p,title,version:expected+1});});
 await edit(1,"Synthetic intervening draft edit");
 let staleDenied=false;try{await edit(1,baseline.title);}catch{staleDenied=true;}
 if(!staleDenied||(await db.doc(path).get()).data()?.version!==2)throw Error("Stale recovery unexpectedly overwrote current synthetic version.");
 await edit(2,baseline.title);
 const restored=(await db.doc(path).get()).data()!;
 if(digest(restored)!==digest({...baseline,version:3})||restored.submissionState!=="Draft")throw Error("Recovery did not preserve exact protected synthetic baseline apart from monotonic version.");
 const audits=await db.collection(path+"/trustedOperationAudits").get();
 if(audits.size!==3||audits.docs.some(d=>{const {eventDigest,...event}=d.data();return eventDigest!==digest(event)||event.actor.uid!==owner.uid||event.projectId!==projectId||event.publicationReady!==false||!event.immutable;}))throw Error("Actual independently verified recovery audit ancestry missing.");
 console.log("Actual isolated Firestore atomic collision rollback: original byte-equivalent receipts unchanged, no partial audit. Retry committed; stale restore denied; draft-only recovery restores exact snapshot title with monotonic version 3; three immutable audited operations. No live backup/production restore.");
}
