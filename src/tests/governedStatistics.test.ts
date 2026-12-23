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
