import {digestWorkflowPayload as digest,WorkflowOrchestrationError,type WorkflowTransaction} from "./durableWorkflowOrchestrator";
export type DraftHeadScope={projectId:string;actor:{uid:string;email:string|null}};
export type DraftHead={projectId:string;sectionId:string;kind:"Literature"|"Results"|"Methods"|"Discussion"|"Conclusion"|"Abstract";draftId:string;draftDigest:string;actorUid:string;actorEmail:string;createdAt:string;previousDraftId:string|null};
export const publicationRoot=(projectId:string)=>"workflowOrchestrationProjects/"+digest(projectId);
export const draftHeadPath=(projectId:string,sectionId:string)=>publicationRoot(projectId)+"/manuscriptDraftHeads/"+digest(sectionId);
const error=(message:string):never=>{throw new WorkflowOrchestrationError(message,"PREREQUISITES_BLOCKED");};
export async function readPublicationDraftHead(ctx:DraftHeadScope,tx:WorkflowTransaction,sectionId:string):Promise<DraftHead|null>{
 const raw=await tx.get(draftHeadPath(ctx.projectId,sectionId));
 if(raw===null)return null;
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return error("Latest draft pointer invalid.");
 const h=raw as DraftHead;
 if(h.projectId!==ctx.projectId||h.sectionId!==sectionId||h.actorUid!==ctx.actor.uid||h.actorEmail!==ctx.actor.email||!["Literature","Results","Methods","Discussion","Conclusion","Abstract"].includes(h.kind)||! /^(draft|resultdraft|methoddraft|synthesisdraft|qualdraft|sysdraft)-[a-f0-9]{48}$/.test(h.draftId)||(h.draftId.startsWith("sysdraft-")&&!["Methods","Results"].includes(h.kind))||! /^[a-f0-9]{64}$/.test(h.draftDigest)||typeof h.createdAt!=="string")return error("Latest draft pointer scope or integrity invalid.");
 return h;
}
export function setPublicationDraftHead(ctx:DraftHeadScope,tx:WorkflowTransaction,sectionId:string,kind:DraftHead["kind"],draftId:string,draftDigest:string,createdAt:string,previous:DraftHead|null){
 const head:DraftHead={projectId:ctx.projectId,sectionId,kind,draftId,draftDigest,actorUid:ctx.actor.uid,actorEmail:ctx.actor.email!,createdAt,previousDraftId:previous?.draftId||null};
 tx.set(draftHeadPath(ctx.projectId,sectionId),head as unknown as Record<string,unknown>);
}
