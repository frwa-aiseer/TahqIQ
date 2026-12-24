/** Formal author metadata is researcher-reported, independent from access roles.
 * ORCID validates syntax/checksum only; no registry identity match is implied. */
export const CREDIT_ROLES = ["Conceptualization","Data curation","Formal analysis","Funding acquisition","Investigation","Methodology","Project administration","Resources","Software","Supervision","Validation","Visualization","Writing – original draft","Writing – review & editing"] as const;
export type AuthorProfile = { affiliation:string|null; orcid:string|null; correspondingAuthor:boolean; creditRoles:string[] };
export function validOrcid(value:unknown): value is string {
 if(typeof value!=="string"||!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(value))return false;
 const digits=value.replace(/-/g,"");let total=0;
 for(const d of digits.slice(0,15))total=(total+Number(d))*2;
 const check=(12-total%11)%11;
 return digits[15]===(check===10?"X":String(check));
}
export function validAuthorProfile(value:unknown): boolean {
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const a=value as AuthorProfile;
 return (a.affiliation===null||typeof a.affiliation==="string"&&a.affiliation.trim().length>0&&a.affiliation.length<=300)&&
 (a.orcid===null||validOrcid(a.orcid))&&typeof a.correspondingAuthor==="boolean"&&Array.isArray(a.creditRoles)&&a.creditRoles.length<=CREDIT_ROLES.length&&new Set(a.creditRoles).size===a.creditRoles.length&&a.creditRoles.every(r=>(CREDIT_ROLES as readonly string[]).includes(r));
}
