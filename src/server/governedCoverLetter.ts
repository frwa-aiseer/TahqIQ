import {createHash} from "node:crypto";
import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type WorkflowTransaction,type WorkflowActorContext,type AtomicWorkflowStore} from "./durableWorkflowOrchestrator";
import {resolveCurrentSpecialistPackage,resolvePackageOutletProfile} from "./governedPublicationRoutes";
import {publicationRoot} from "./publicationDraftHeads";
type Ctx={projectId:string;actor:WorkflowActorContext&{email:string|null};store?:AtomicWorkflowStore};
type Package=Awaited<ReturnType<typeof resolveCurrentSpecialistPackage>>;
const obj=(v:unknown):v is Record<string,any>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const fail=(message:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code);};
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
const md=(s:string)=>s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/[\\`*_\[\]#~]/g,c=>"\\"+c);
const label=(v:unknown):string=>typeof v==="string"&&v.trim().length>0&&v.length<=1000&&!/[\x00-\x1f\x7f\u2028\u2029]/.test(v)?v:fail("Current title could not be safely represented in a bounded cover draft.");
const rationale=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>=8&&v.length<=1000;
const packageId=/^reviewpackage-[a-f0-9]{48}$/,artifactId=/^reviewcover-[a-f0-9]{48}$/,hash=/^[a-f0-9]{64}$/;
export function createFactualCoverText(title:string,outlet:string){
 // No author signature, novelty claim, empirical assertion, ethics declaration,
 // exclusivity or publication approval. Both names are exact persisted facts,
 // with escaping so arbitrary markup cannot create links or active content.
 return [
 "# COVER LETTER DRAFT — REVIEW ONLY — NOT FOR SUBMISSION",
 "",
 "Dear Editorial Office,",
 "",
 "I am preparing the manuscript entitled “"+md(label(title))+"” for possible consideration by “"+md(label(outlet))+"” (researcher-reported intended outlet).",
 "",
 "The manuscript has a review-only package of six reviewed sections. Final outlet requirements, author declarations, applicable ethics and other publication requirements still need confirmation before any submission.",
 "",
 "This is an unsigned draft for internal review. It does not assert originality, exclusive submission, author sign-off, ethics approval, scientific validation, or editorial acceptance. No submission is authorized.",
 "",
 ].join("\n");
}
export async function currentFactualCover(c:Ctx,t:WorkflowTransaction,pkg:Package){
 const profile=await resolvePackageOutletProfile(c,t,pkg.manifest.outlet);
 if(!profile)return null;
 let content:string;try{content=createFactualCoverText(pkg.manifest.title,profile.title);}catch{return null;}const bytes=Buffer.from(content,"utf8");
 const file={filename:"cover-letter-REVIEW-ONLY.md",mime:"text/markdown;charset=utf-8",size:bytes.length,sha256:sha(bytes)};
 const binding={projectId:c.projectId,packageId:pkg.id,packageDigest:pkg.packageDigest,ownerReviewDigest:pkg.reviewDigest,manuscriptSha256:pkg.manuscriptSha256,sourceManifestSha256:pkg.manifestSha256,manuscriptTitle:pkg.manifest.title,outlet:{id:profile.id,title:profile.title,version:profile.version,profileDigest:digest(profile),sourceUrl:profile.sourceUrl,sourceDate:profile.sourceDate,verifiedSource:false},rendererVersion:1,file};
 const artifactDigest=digest(binding),id="reviewcover-"+artifactDigest.slice(0,48),base=publicationRoot(c.projectId)+"/reviewCoverLetters/"+id;
 const a=await t.get(base),w=await t.get(base+"/decisions/withdrawal");
 if(a!==null&&(!obj(a)||a.immutable!==true||!obj(a.receipt)||a.receiptDigest!==digest(a.receipt)||a.receipt.id!==id||a.receipt.actorUid!==c.actor.uid||a.receipt.actorEmail!==c.actor.email||a.receipt.artifactDigest!==artifactDigest||a.receipt.decision!=="Reviewed"||a.receipt.publicationReady!==false||!rationale(a.receipt.rationale)))return fail("Cover draft review receipt invalid.");
 if(w!==null&&(!obj(w)||w.immutable!==true||!obj(w.receipt)||w.receiptDigest!==digest(w.receipt)||w.receipt.id!==id||w.receipt.actorUid!==c.actor.uid||w.receipt.actorEmail!==c.actor.email||w.receipt.artifactDigest!==artifactDigest||w.receipt.priorReviewDigest!==(obj(a)?a.receiptDigest:undefined)||w.receipt.decision!=="Withdraw"||w.receipt.publicationReady!==false||!rationale(w.receipt.rationale)))return fail("Cover draft withdrawal receipt invalid.");
 return {id,artifactDigest,binding,content,file,reviewed:!!a&&!w,withdrawn:!!w,approval:obj(a)?a:null,base,bytes};
}
export async function reviewFactualCover(c:Ctx,b:unknown){
 if(!obj(b)||Object.keys(b).sort().join("|")!=="artifactDigest|artifactId|confirmedExact|decision|packageDigest|packageId|rationale"||typeof b.packageId!=="string"||!packageId.test(b.packageId)||typeof b.packageDigest!=="string"||!hash.test(b.packageDigest)||typeof b.artifactId!=="string"||!artifactId.test(b.artifactId)||typeof b.artifactDigest!=="string"||!hash.test(b.artifactDigest)||b.confirmedExact!==true||!["Reviewed","Withdraw"].includes(b.decision)||!rationale(b.rationale))return fail("Exact separately reviewed factual cover draft and rationale required.","INVALID_OPERATION_REQUEST");
 if(!c.store)return fail("Durable cover review store required.");
 return c.store.transaction(async t=>{const pkg=await resolveCurrentSpecialistPackage(c,t,b.packageId,b.packageDigest),v=await currentFactualCover(c,t,pkg);
  if(!v||v.id!==b.artifactId||v.artifactDigest!==b.artifactDigest||v.withdrawn)return fail("Current exact factual cover draft required.");
  const receipt={id:v.id,actorUid:c.actor.uid,actorEmail:c.actor.email,artifactDigest:v.artifactDigest,decision:b.decision,rationale:b.rationale.trim(),priorReviewDigest:b.decision==="Withdraw"?v.approval?.receiptDigest??null:null,decidedAt:new Date().toISOString(),publicationReady:false};
  const receiptDigest=digest(receipt);
  if(b.decision==="Reviewed"){if(v.approval)return fail("Immutable cover draft review already recorded.","OPERATION_IDENTITY_CONFLICT");t.create(v.base,{receipt,receiptDigest,immutable:true});}
  else{if(!v.reviewed)return fail("Current reviewed factual cover draft required.");t.create(v.base+"/decisions/withdrawal",{receipt,receiptDigest,immutable:true});}
  return {status:"cover-draft-review",artifactId:v.id,artifactDigest:v.artifactDigest,receiptDigest,decision:b.decision,publicationReady:false};
 });
}
