import {describe,it,expect} from "vitest";
import {hasExactNumericStatementSupport,hasNumericWording,hasUnsupportedResultWording,isLiteratureDraftSection,isEmpiricalResultsSection} from "../lib/governedScientificText";
describe("closed governed scientific text boundaries",()=>{
 it("permits only explicit section titles rather than a substring pretending to be another section",()=>{
  for(const title of ["Introduction","Literature Review","Background and Literature Review"])expect(isLiteratureDraftSection(title)).toBe(true);
  for(const title of ["Abstract","Methods","Results","Discussion","Conclusion","Results and Discussion","Abstract Summary","Methods appendix","Supplement","Figure Caption","Unsupported custom heading"])expect(isLiteratureDraftSection(title)).toBe(false);
  expect(isEmpiricalResultsSection("Results")).toBe(true);for(const title of ["Results and Discussion","Abstract results","Qualitative Findings","Statistical Results Appendix"])expect(isEmpiricalResultsSection(title)).toBe(false);
 });
 it("does not relabel a number from its different measure, unit, group or negated sentence",()=>{
  const passages=["The experimental group had 12 participants. The observation period was 8 weeks.","The effect did not exceed 5 kg."];
  expect(hasExactNumericStatementSupport("The experimental group had 12 participants.",passages)).toBe(true);
  for(const claim of ["The control group had 12 participants.","The effect was 12%.","The period was 8 days.","The effect exceeded 5 kg.","The effect had twelve participants.","12 participants.","The effect was １２%."])expect(hasExactNumericStatementSupport(claim,passages)).toBe(false);
  expect(hasExactNumericStatementSupport("A nonnumeric researcher-reviewed statement.",passages)).toBe(true);
  expect(hasExactNumericStatementSupport("The experimental group had 12 participants. The effect was 12%.",passages)).toBe(false);
 });
 it("distinguishes planned alpha from unsupported result phrases and catches Unicode/word numerics",()=>{
  expect(hasUnsupportedResultWording("Compare independent groups at alpha 0.05.")).toBe(false);
  for(const s of ["p = 0.000003","t(17) = 6.84","Cohen’s d was 1.41","The results showed 5 effects.","p ≤ 0.02"])expect(hasUnsupportedResultWording(s)).toBe(true);
  for(const text of ["15 respondents","twenty participants","Effect ３%","²", "half the cases"])expect(hasNumericWording(text)).toBe(true);
 });
});
