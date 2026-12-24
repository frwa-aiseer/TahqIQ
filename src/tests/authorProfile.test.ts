import {describe,it,expect} from "vitest";
import {CREDIT_ROLES,validAuthorProfile,validOrcid} from "../lib/authorProfile";
describe("Formal author identity metadata",()=>{
 it("validates only checksum/format, not registry identity",()=>{expect(validOrcid("0000-0000-0000-0001")).toBe(true);expect(validOrcid("0000-0000-0000-0002")).toBe(false);expect(validOrcid("https://orcid.org/0000-0000-0000-0001")).toBe(false);expect(validOrcid("not an ORCID")).toBe(false);});
 it("accepts explicit missing optional metadata and exact independent designation",()=>{expect(validAuthorProfile({affiliation:null,orcid:null,correspondingAuthor:false,creditRoles:[]})).toBe(true);expect(CREDIT_ROLES).toHaveLength(14);expect(validAuthorProfile({affiliation:"Synthetic institution",orcid:"0000-0000-0000-0001",correspondingAuthor:true,creditRoles:["Validation"]})).toBe(true);});
 it("rejects malformed, duplicate and invented roles",()=>{for(const creditRoles of [["Invented"],["Validation","Validation"]])expect(validAuthorProfile({affiliation:null,orcid:null,correspondingAuthor:true,creditRoles})).toBe(false);expect(validAuthorProfile({affiliation:"",orcid:null,correspondingAuthor:"Owner",creditRoles:[]})).toBe(false);});
});
