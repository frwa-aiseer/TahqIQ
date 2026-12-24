import type {ProjectRole} from "../types";
import type {Auth} from "firebase-admin/auth";
import {ALL_PROJECT_ROLES,type AuthenticatedProjectContext} from "./authMiddleware";
import {WorkflowOrchestrationError,type AtomicWorkflowStore} from "./durableWorkflowOrchestrator";
import {validateTrustedTransitionIntegrity} from "./trustedTransitions";
const fail=(message:string,code:"INVALID_OPERATION_REQUEST"|"PREREQUISITES_BLOCKED"|"UNAUTHORIZED_SCOPE"|"OPERATION_IDENTITY_CONFLICT"="PREREQUISITES_BLOCKED"):never=>{throw new WorkflowOrchestrationError(message,code);};
export async function updateGovernedMembership(ctx:AuthenticatedProjectContext,body:unknown,auth:Auth,store:AtomicWorkflowStore){
 const b=body as any;
 if(!b||Object.keys(b).sort().join("|")!=="email|expectedVersion|rationale|role"||typeof b.email!=="string"||b.email.length>254||!b.email.includes("@")||!ALL_PROJECT_ROLES.includes(b.role)||b.role==="Owner"||!Number.isSafeInteger(b.expectedVersion)||typeof b.rationale!=="string"||b.rationale.trim().length<8||b.rationale.length>500)return fail("Verified existing account email, nonowner role, rationale and current version required.","INVALID_OPERATION_REQUEST");
 if(ctx.role!=="Owner"||!ctx.actor.email)return fail("Current owner required.","UNAUTHORIZED_SCOPE");
 let account;try{account=await auth.getUserByEmail(b.email.trim());}catch{return fail("Existing verified Firebase account unavailable.");}
 if(!account.emailVerified||account.disabled||!account.email||account.uid===ctx.actor.uid||account.email.toLowerCase()!==b.email.trim().toLowerCase())return fail("Verified existing nonowner account required.");
 return store.transaction(async tx=>{
  const path="projects/"+ctx.projectId,p=await tx.get(path) as any;
  if(!p||p.id!==ctx.projectId||p.ownerUid!==ctx.actor.uid||p.members?.[ctx.actor.uid]!=="Owner"||p.isDemoProject||p.submissionState==="Submission Ready"||!validateTrustedTransitionIntegrity(p).valid)return fail("Current valid owner project required.","UNAUTHORIZED_SCOPE");
  if((p.version||1)!==b.expectedVersion)return fail("Project version changed. Reload before permission grant.","OPERATION_IDENTITY_CONFLICT");
  const before=p.members?.[account.uid]??null;if(before===b.role)return {status:"unchanged",role:b.role,version:p.version};
  if(before==="Owner")return fail("Ownership transfer not supported.");
  const timestamp=new Date().toISOString(),role=b.role as ProjectRole,version=(p.version||1)+1;
  const members={...p.members,[account.uid]:role};
  const memberList=Array.isArray(p.memberList)?p.memberList.filter((m:any)=>m.uid!==account.uid):[];
  if(!memberList.some((m:any)=>m.uid===ctx.actor.uid&&m.role==="Owner"))return fail("Existing owner member identity missing.");
  const existing=(p.memberList||[]).find((m:any)=>m.uid===account.uid);
  memberList.push({uid:account.uid,email:account.email,displayName:account.displayName||account.email,role,joinedAt:existing?.joinedAt||timestamp});
  const changeId="membership-"+crypto.randomUUID();
  tx.set(path,{...p,members,memberList,version,updatedAt:timestamp});
  tx.create(path+"/versions/"+changeId,{id:changeId,version,timestamp,createdByUid:ctx.actor.uid,createdByEmail:ctx.actor.email,summary:"Server-authorized membership role update",titleSnapshot:p.title,sectionCountSnapshot:p.sections?.length||0});
  tx.create(path+"/membershipChanges/"+changeId,{id:changeId,projectId:ctx.projectId,actorUid:ctx.actor.uid,targetUid:account.uid,beforeRole:before,afterRole:role,rationale:b.rationale.trim(),timestamp,immutable:true});
  return {status:"changed",role,version,changeId};
 });
}
