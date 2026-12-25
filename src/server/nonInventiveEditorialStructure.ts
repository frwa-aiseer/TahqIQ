import {createHash} from "node:crypto";
import {digestWorkflowPayload as digest} from "./durableWorkflowOrchestrator";
const sha=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
export type StructuralAction={key:string;heading:string;paragraphIndex:number;start:number;paragraphSha256:string};
/** Only recognized deterministic quantitative Results paragraph boundaries.
 * The allowed neutral signposts are not assertions and do not split qualifiers. */
export function editorialStructureActions(text:string,kind:string,projectType:string):StructuralAction[]{
 if(!["Results","Methods"].includes(kind)||projectType!=="Original quantitative research"||typeof text!=="string"||text.length>100000)return [];
 const labels=kind==="Methods"?[[/^Research question \(owner-confirmed current saved question\): /,"Approved question"],[/^Researcher-reported protocol \/ planned field descriptions \(not independently verified as performed;/,"Reported or planned protocol"],[/^Verified local computation on supplied inputs \(not an independent study replication\): /,"Verified computation on supplied inputs"]] as const:[[/^(?:Synthetic input fixture only;|Researcher-reported original measurement unit labels)/,"Input context"],[/^For the supplied outcome /,"Descriptive results"],[/^The local Welch independent-samples comparison /,"Comparison output"],[/^The interval and probability rely on Welch assumptions;/,"Interpretation limits"]] as const;
 const paragraphs=text.split(/(\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*)/),out:StructuralAction[]=[];let start=0;
 for(let i=0;i<paragraphs.length;i++){const p=paragraphs[i];if(i%2===0){const match=labels.find(([rx])=>rx.test(p));if(match)out.push({key:"a"+(out.length+1),heading:match[1],paragraphIndex:i/2,start,paragraphSha256:sha(p)});}start+=p.length;}
 // This first version is an exact supported four-part Welch Results structure.
 // Do not label arbitrary prose or partial unrelated methods as known structure.
 return out.length===labels.length&&out.every((a,i)=>a.heading===labels[i][1])?out:[];
}
export function validateEditorialActions(raw:unknown,allowed:readonly StructuralAction[]){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).join("|")!=="actionIds")throw Error("Unsupported editorial addition; only exact structural action IDs are accepted.");
 const ids=(raw as any).actionIds;if(!Array.isArray(ids)||!ids.length||ids.length>allowed.length||new Set(ids).size!==ids.length||ids.some((x:unknown)=>typeof x!=="string"||!allowed.some(a=>a.key===x)))throw Error("Unknown or duplicate editorial action; no text changes permitted.");
 return {actionIds:ids as string[]};
}
export function buildEditorialStructure(text:string,kind:string,projectType:string,raw:unknown){
 const actions=editorialStructureActions(text,kind,projectType),choice=validateEditorialActions(raw,actions),changes=actions.filter(a=>choice.actionIds.includes(a.key)).sort((a,b)=>a.start-b.start);let candidate="",offset=0;
 const diff=changes.map(a=>{candidate+=text.slice(offset,a.start);const inserted=a.heading+"\n\n",candidateStart=candidate.length;candidate+=inserted;offset=a.start;return {...a,inserted,candidateStart,candidateEnd:candidate.length};});candidate+=text.slice(offset);
 let reverse=candidate;for(const change of [...diff].reverse()){if(reverse.slice(change.candidateStart,change.candidateEnd)!==change.inserted)throw Error("Exact structural insertion mismatch.");reverse=reverse.slice(0,change.candidateStart)+reverse.slice(change.candidateEnd);}if(reverse!==text)throw Error("Original claim/citation/numeric/uncertainty content changed.");
 return {candidateText:candidate,changes:diff,comparison:{version:"exact-neutral-signpost-v1",beforeSha256:sha(text),afterSha256:sha(candidate),restoredSourceSha256:sha(reverse),changeDigest:digest(diff),originalBytesPreserved:true,scientificFactChange:false,sourceMutation:false}};
}
