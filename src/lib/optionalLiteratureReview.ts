import type {ManuscriptSection} from "../types";
export const OPTIONAL_LITERATURE_REVIEW_ID="optional-literature-review-v1";
export const isDistinctLiteratureReview=(title:string)=>title.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase()==="literature review";
/** Deterministic optional review-only slot when a distinct section is not already saved.
 * Never adds, reorders or mutates the six canonical manuscript sections. */
export function optionalLiteratureReviewSection(sections:readonly ManuscriptSection[]):ManuscriptSection|null{
 if(sections.some(s=>s.id===OPTIONAL_LITERATURE_REVIEW_ID))return null; // reserved ID cannot be client supplied
 const distinct=sections.filter(s=>isDistinctLiteratureReview(s.title));
 if(distinct.length!==0)return distinct.length===1?distinct[0]:null;
 return {id:OPTIONAL_LITERATURE_REVIEW_ID,title:"Literature Review",order:2.5,currentWordCount:0,content:"",citationIds:[],status:"Not started",version:1,lastEditedBy:"",lastEditedTimestamp:""};
}
