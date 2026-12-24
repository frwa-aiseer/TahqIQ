import {describe,it,expect} from "vitest";
import {bootstrapIndependentMeans,studentTCritical95,studentTTwoSided,welchExact,validateBootstrapSettings} from "../lib/governedStatistics";
describe("Governed bounded local statistical engine",()=>{
 it("matches independent SciPy Student-t quantiles including fractional and large df",()=>{
 const reference=[[1,12.706204736174694],[2,4.302652729749462],[4,2.7764451051977934],[7.4,2.3389583950914736],[120,1.9799304050824402],[999,1.9623414611334493]];
 for(const [df,q] of reference){expect(studentTCritical95(df)).toBeCloseTo(q,8);expect(studentTTwoSided(q,df)).toBeCloseTo(.05,9);}
 });
 it("matches known unequal-variance independent SciPy Welch result, p and interval",()=>{
 const r=welchExact([1,2,3,4,6],[3,7,11]);expect(r.t).toBeCloseTo(-1.5419490994345375,10);expect(r.df).toBeCloseTo(2.568776642954808,10);expect(r.pValue).toBeCloseTo(.23543656617925787,10);expect(r.ciLower).toBeCloseTo(-12.442946372928876,8);expect(r.ciUpper).toBeCloseTo(4.842946372928876,8);
 });
 it("matches symmetric known-answer fixture and paired seed reruns exactly",()=>{
 const a=[1,2,3],b=[4,5,6],settings={seed:12345,replicates:100};
 const r=welchExact(a,b);expect(r.t).toBeCloseTo(-3.6742346141747673,10);expect(r.df).toBe(4);expect(r.pValue).toBeCloseTo(.021311641128756713,10);expect(r.ciLower).toBeCloseTo(-5.2669579355,8);expect(r.ciUpper).toBeCloseTo(-.7330420645,8);
 const result=bootstrapIndependentMeans(a,b,settings);
 expect(result.replicateDifferences).toHaveLength(100);
 const reference=[-3.333333333333334,-3.666666666666667,-2.9999999999999996,-4,-3.666666666666666,-3,-4.666666666666667,-3.333333333333333,-2.666666666666667,-1.9999999999999996];
 reference.forEach((x,i)=>expect(result.replicateDifferences[i]).toBeCloseTo(x,12));
 expect(result.summary.replicateMean).toBeCloseTo(-2.8433333333333333,12);expect(result.summary.bootstrapStandardError).toBeCloseTo(.7018574042760747,12);expect(result.summary.percentileLower95).toBeCloseTo(-4.175,12);expect(result.summary.percentileUpper95).toBeCloseTo(-1.6666666666666667,12);
 expect(bootstrapIndependentMeans(a,b,settings)).toEqual(result);expect(bootstrapIndependentMeans(a,b,{...settings,seed:12346}).replicateDifferences).not.toEqual(result.replicateDifferences);
 });
 it("rejects all unbounded/malformed seed and nonfinite/degenerate inputs",()=>{
 for(const x of [{seed:-1,replicates:100},{seed:1.3,replicates:100},{seed:4294967296,replicates:100},{seed:1,replicates:99},{seed:1,replicates:5001},{seed:1,replicates:100,code:"arbitrary"},null])expect(validateBootstrapSettings(x)).toBe(false);
 expect(validateBootstrapSettings({seed:0,replicates:100})).toBe(true);expect(validateBootstrapSettings({seed:4294967295,replicates:5000})).toBe(true);
 expect(()=>bootstrapIndependentMeans([1,1],[2,2],{seed:0,replicates:100})).toThrow(/constant/);
 expect(()=>bootstrapIndependentMeans([1,NaN],[2,3],{seed:0,replicates:100})).toThrow(/finite/);
 expect(()=>bootstrapIndependentMeans(Array.from({length:500},(_,i)=>i),Array.from({length:500},(_,i)=>i),{seed:0,replicates:5000})).toThrow(/draws/);
 expect(()=>welchExact([1,Infinity],[2,3])).toThrow(/finite/);expect(()=>welchExact([1,1],[2,2])).toThrow(/constant/);
 expect(welchExact([1,1],[1,2]).df).toBeCloseTo(1,12);
 });
});

import {pairedExact,anovaExact,fUpperTailExact} from "../lib/governedStatistics";
describe("R13a SciPy 1.17.0 independently calculated golden comparisons",()=>{
 it("paired means first minus second, Student t CI, dz and counts",()=>{
  const x=pairedExact([8,12,7,15,9],[6,9,8,11,6]);
  expect(x.nPairs).toBe(5);expect(x.meanDifference).toBeCloseTo(2.2,12);expect(x.df).toBe(4);expect(x.sdDifference).toBeCloseTo(1.9235384061671346,12);expect(x.standardError).toBeCloseTo(0.8602325267042626,12);expect(x.t).toBeCloseTo(2.5574480523640246,12);expect(x.pValue).toBeCloseTo(.06280761100070112,12);expect(x.ciLower).toBeCloseTo(-.18838838809997993,10);expect(x.ciUpper).toBeCloseTo(4.588388388099981,10);expect(x.cohensDz).toBeCloseTo(1.14372553880208,12);
  const reversed=pairedExact([6,9,8,11,6],[8,12,7,15,9]);expect(reversed.t).toBeCloseTo(-x.t,12);expect(reversed.pValue).toBeCloseTo(x.pValue,12);expect(reversed.ciLower).toBeCloseTo(-x.ciUpper,12);
  expect(()=>pairedExact([1,2],[2,3])).toThrow(/zero/);expect(()=>pairedExact([1],[2])).toThrow();expect(()=>pairedExact([1,2],[2,NaN])).toThrow();expect(()=>pairedExact([1,2],[2,3,4])).toThrow();
 });
 it("one-way classical ANOVA with unequal sample size, F, eta/omega effects and no fabricated comparison",()=>{
  const x=anovaExact([{label:"A",values:[2,3,4,6]},{label:"B",values:[5,6,7,9,10]},{label:"C",values:[8,9,11,14]}]);
  expect(x.totalCount).toBe(13);expect(x.groupCount).toBe(3);expect(x.dfBetween).toBe(2);expect(x.dfWithin).toBe(10);expect(x.ssBetween).toBeCloseTo(91.3576923076923,10);expect(x.ssWithin).toBeCloseTo(46.95,10);expect(x.f).toBeCloseTo(9.729253706889486,10);expect(x.pValue).toBeCloseTo(.004507609728796469,12);expect(x.etaSquared).toBeCloseTo(.6605394883203558,12);expect(x.omegaSquared).toBeCloseTo(.5731898538758011,12);expect(x.groups.map(g=>g.n)).toEqual([4,5,4]);
  expect(fUpperTailExact(0,2,10)).toBe(1);const nullResult=anovaExact(["A","B","C"].map(label=>({label,values:[1,2,3]})));expect(nullResult.f).toBe(0);expect(nullResult.pValue).toBe(1);expect(nullResult.omegaSquared).toBeLessThan(0);
  expect(()=>anovaExact([{label:"A",values:[1,1]},{label:"B",values:[2,3]},{label:"C",values:[3,4]}])).toThrow(/variance/);expect(()=>anovaExact([{label:"A",values:[1,2]},{label:"B",values:[2,3]}])).toThrow();expect(()=>anovaExact([{label:"A",values:[1,2]},{label:"A",values:[2,3]},{label:"C",values:[3,4]}])).toThrow();
 });
});
