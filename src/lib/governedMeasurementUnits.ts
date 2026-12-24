import type {AnalysisPlan} from "../types";
import {PAIRED_METHOD,WILCOXON_METHOD,REPEATED_METHOD,LINEAR_METHOD,LOGISTIC_METHOD} from "./governedStatistics";
export type ReportedUnitColumn={variableName:string;unit:string|null};
export type UnitDeclaration={schemaVersion:1;basis:"Researcher-reported; not independently verified";columns:ReportedUnitColumn[]};
export function governedUnitColumns(plan:AnalysisPlan,method:string|undefined):string[]{
 if(method===LOGISTIC_METHOD)return [...plan.predictorVariables];
 if([PAIRED_METHOD,WILCOXON_METHOD,REPEATED_METHOD,LINEAR_METHOD].includes(method??""))return [plan.outcomeVariable,...plan.predictorVariables];
 return [plan.outcomeVariable];
}
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
export function validateReportedUnitLabel(unit:unknown):unit is string|null{
 return unit===null||typeof unit==="string"&&unit===unit.trim()&&unit.length>0&&unit.length<=48&&/^[\p{L}\p{N}%°µμ][\p{L}\p{N}\p{M}%°µμ·./^()+\-²³⁻¹ ]*$/u.test(unit)&&!/^(?:unknown|not recorded|not provided|n\/a|missing)$/i.test(unit);
}
/** No synonym guessing, dimension conversion or independently verified units. A null is explicitly unknown. */
export function buildReportedUnitDeclaration(plan:AnalysisPlan,method:string|undefined,raw:unknown):UnitDeclaration{
 const expected=governedUnitColumns(plan,method);
 if(!Array.isArray(raw)||raw.length!==expected.length||raw.some((r,i)=>!obj(r)||Object.keys(r).sort().join("|")!=="unit|variableName"||r.variableName!==expected[i]||!validateReportedUnitLabel(r.unit)))throw Error("Report one bounded unit label or explicit unknown for each exact mapped numeric column, in plan order.");
 const columns=raw.map(r=>({variableName:r.variableName,unit:r.unit})) as ReportedUnitColumn[];
 if([PAIRED_METHOD,WILCOXON_METHOD,REPEATED_METHOD].includes(method??"")&&new Set(columns.flatMap(r=>r.unit===null?[]:[r.unit])).size>1)throw Error("Matched/repeated measurements have different reported unit labels; no automatic conversion. Correct the source input before analysis.");
 return {schemaVersion:1,basis:"Researcher-reported; not independently verified",columns};
}
export function reportedUnitSummary(declaration:UnitDeclaration):string{
 return declaration.columns.map(c=>JSON.stringify(c.variableName)+": "+(c.unit===null?"Unknown":JSON.stringify(c.unit))).join("; ");
}
