/** Closed section families; arbitrary titles must be mapped deliberately, not substring inferred. */
const norm=(v:string)=>v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
export const isLiteratureDraftSection=(title:string)=>["introduction","literature review","background","related work","introduction and literature review","background and literature review"].includes(norm(title));
export const isEmpiricalResultsSection=(title:string)=>["results","empirical results","research results"].includes(norm(title));
const numericWords=/\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|percent|percentage|half|quarter|twice|thrice)\b/i;
export function hasNumericWording(text:string):boolean{return /\p{N}/u.test(text.normalize("NFKC"))||numericWords.test(text.normalize("NFKC"));}
/** Exact *whole* sentence or whole passage, not numeric token equivalence. Deliberately conservative.
 * No paraphrased quantitative assertion from a matching number, and no independent scientific proof. */
export function hasExactNumericStatementSupport(claim:string,passages:readonly string[]):boolean{
 if(!hasNumericWording(claim))return true;
 const literal=(v:string)=>v.normalize("NFKC").trim().replace(/\s+/g," ");
 const whole=(v:string)=>literal(v).split(/(?<=[.!?])\s+/u).filter(Boolean);
 const candidates=new Set(passages.flatMap(v=>[literal(v),...whole(v)]));
 return whole(claim).filter(hasNumericWording).every(sentence=>candidates.has(sentence));
}
export function hasUnsupportedResultWording(text:string):boolean{
 const t=text.normalize("NFKC");
 return /(?:\b(?:p|t|f|z|r|d|u|or|hr)\s*(?:\(\s*\d+(?:\s*,\s*\d+)?\s*\))?\s*[=<>≤≥~]\s*[-+]?\d|\b(?:cohen['’]?s d|odds ratio|confidence interval|effect size)\s*(?:[=:]|was|of)\s*[-+]?\d|\bstatistically significant\b|\b(?:results?|analysis|study) (?:showed|found|proved|demonstrated|revealed)\b)/i.test(t);
}
