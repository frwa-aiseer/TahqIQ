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

import {mannWhitneyGoverned,wilcoxonGoverned,kruskalWallisGoverned} from "../lib/governedStatistics";
describe("R13b independent SciPy 1.17.0 nonparametric goldens",()=>{
 it("Mann–Whitney exact no ties and exact tied conditional enumeration; direction and asymptotic reference",()=>{
  const a=mannWhitneyGoverned([1,3,5],[2,4,6,7]);expect(a.u1).toBe(3);expect(a.u2).toBe(9);expect(a.pValue).toBe(.4);expect(a.permutationCount).toBe(35);expect(a.rankBiserial).toBe(-.5);expect(a.probabilityOfSuperiority).toBe(.25);
  const t=mannWhitneyGoverned([1,2,2,4],[2,3,3,5]);expect(t.u1).toBe(4);expect(t.pValue).toBeCloseTo(.2857142857142857,12);expect(t.permutationCount).toBe(70);expect(t.tieGroups).toBe(2);
  const r=mannWhitneyGoverned([2,3,3,5],[1,2,2,4]);expect(r.u1).toBe(12);expect(r.rankBiserial).toBe(.5);expect(r.pValue).toBe(t.pValue);
  const g=mannWhitneyGoverned(Array.from({length:20},(_,i)=>i%7),Array.from({length:18},(_,i)=>2+i%7));expect(g.u1).toBe(98);expect(g.pValue).toBeCloseTo(.016225229992255643,12);expect(g.rankBiserial).toBeCloseTo(-.4555555555555556,12);expect(g.permutationCount).toBeNull();expect(g.pMethod).toContain("Asymptotic");
  const boundary=mannWhitneyGoverned(Array.from({length:15},(_,i)=>i),Array.from({length:15},(_,i)=>i+15));expect(boundary.permutationCount).toBe(155117520);expect(boundary.pValue).toBeCloseTo(1.28934500757877e-8,16);expect(mannWhitneyGoverned(Array.from({length:15},(_,i)=>i),Array.from({length:16},(_,i)=>i+15)).pValue).toBeCloseTo(2.316463851638489e-6,12);
  expect(()=>mannWhitneyGoverned([1,1],[1,1])).toThrow(/tied/);expect(()=>mannWhitneyGoverned([1],[2,3])).toThrow();expect(()=>mannWhitneyGoverned([1,NaN],[2,3])).toThrow();
 });
 it("Wilcoxon exact non-ties, tied ranks with zeros omitted, direction and asymptotic reference",()=>{
  const a=wilcoxonGoverned([1,-2,3,-4,5],[0,0,0,0,0]);expect(a.w).toBe(6);expect(a.pValue).toBe(.8125);expect(a.rankBiserial).toBeCloseTo(.2,12);expect(a.permutationCount).toBe(32);
  const d=[0,1,-1,2,-2,3],t=wilcoxonGoverned(d,d.map(()=>0));expect(t.w).toBe(5);expect(t.pValue).toBe(.6875);expect(t.zeroDifferences).toBe(1);expect(t.positiveRankSum).toBe(10);expect(t.negativeRankSum).toBe(5);expect(t.rankBiserial).toBeCloseTo(1/3,12);expect(t.nNonzero).toBe(5);
  const r=wilcoxonGoverned(d.map(()=>0),d);expect(r.rankBiserial).toBeCloseTo(-1/3,12);expect(r.pValue).toBe(t.pValue);
  const v=Array.from({length:35},(_,i)=>(i%2?-1:1)*(i%7+1)),g=wilcoxonGoverned(v,v.map(()=>0));expect(g.w).toBe(306);expect(g.pValue).toBeCloseTo(.8890150073210608,12);expect(g.permutationCount).toBeNull();expect(g.rankBiserial).toBeCloseTo(.02857142857142857,12);
  const at30=Array.from({length:30},(_,i)=>(i%2?-1:1)*(i+1)),at31=[...at30,31];expect(wilcoxonGoverned(at30,at30.map(()=>0)).pValue).toBeCloseTo(.8871948085725307,12);expect(wilcoxonGoverned(at31,at31.map(()=>0)).pValue).toBeCloseTo(.8831524731134037,12);
  expect(()=>wilcoxonGoverned([0,0],[0,0])).toThrow(/nonzero/);expect(()=>wilcoxonGoverned([0,1],[0,0])).toThrow(/nonzero/);expect(()=>wilcoxonGoverned([1,2],[1])).toThrow();
 });
 it("Kruskal–Wallis tied and untied SciPy chi-square approximation; all tied and small group reject",()=>{
  const make=(values:number[][])=>values.map((v,i)=>({label:String(i),values:v}));
  const t=kruskalWallisGoverned(make([[1,2,3,4,5],[4,5,6,7,8],[6,7,8,9,10]]));expect(t.h).toBeCloseTo(9.641081081081081,12);expect(t.pValue).toBeCloseTo(.008062427891900086,12);expect(t.rankAdjustedEffect).toBeCloseTo(.6367567567567568,12);expect(t.df).toBe(2);expect(t.totalCount).toBe(15);expect(t.tieCorrection).toBeLessThan(1);
  const u=kruskalWallisGoverned(make([[1,3,5,7,9],[2,4,6,8,10],[11,12,13,14,15]]));expect(u.h).toBeCloseTo(9.5,12);expect(u.pValue).toBeCloseTo(.008651695203120634,12);expect(u.rankAdjustedEffect).toBeCloseTo(.625,12);expect(u.tieCorrection).toBe(1);
  const v=kruskalWallisGoverned(make([[1,2,3,4,5],[1,2,3,4,5],[1,2,3,4,5]]));expect(v.h).toBe(0);expect(v.pValue).toBe(1);expect(v.rankAdjustedEffect).toBeLessThan(0);
  expect(()=>kruskalWallisGoverned(make([[1,1,1,1,1],[1,1,1,1,1],[1,1,1,1,1]]))).toThrow(/tied/);expect(()=>kruskalWallisGoverned(make([[1,2],[1,2,3,4,5],[1,2,3,4,5]]))).toThrow(/five/);
 });
});

import {repeatedMeasuresGG,fUpperTailGreenhouseGeisser} from "../lib/governedStatistics";
describe("R13b2 independently verified repeated-measures GG omnibus",()=>{
 const x=[[2,4,8],[3,5,9],[4,5,7],[5,9,12],[6,8,10],[5,7,14],[4,8,11]];
 it("SciPy independent Helmert eigen covariance gold for 3-condition nonspherical design",()=>{
  const r=repeatedMeasuresGG(x,["A","B","C"]);expect(r.subjects).toBe(7);expect(r.measurementCount).toBe(21);expect(r.conditionCount).toBe(3);expect(r.contrastRank).toBe(2);expect(r.ssCondition).toBeCloseTo(127.52380952380948,10);expect(r.ssSubject).toBeCloseTo(50.95238095238094,10);expect(r.ssError).toBeCloseTo(16.476190476190474,10);expect(r.contrastCovariance[0][0]).toBeCloseTo(.6428571428571429,12);expect(r.contrastCovariance[0][1]).toBeCloseTo(.30242156957551836,12);expect(r.contrastCovariance[1][1]).toBeCloseTo(2.103174603174603,12);expect(r.epsilon).toBeCloseTo(.751135650646254,12);expect(r.f).toBeCloseTo(46.439306358381494,10);expect(r.correctedDfCondition).toBeCloseTo(1.502271301292508,12);expect(r.correctedDfError).toBeCloseTo(9.013627807755048,12);expect(r.pValue).toBeCloseTo(3.2222470005770324e-5,12);expect(r.partialEtaSquared).toBeCloseTo(.8855820105820106,12);
  const reversed=repeatedMeasuresGG(x.map(row=>[row[2],row[0],row[1]]),["C","A","B"]);expect(reversed.epsilon).toBeCloseTo(r.epsilon,12);expect(reversed.f).toBeCloseTo(r.f,12);expect(reversed.pValue).toBeCloseTo(r.pValue,12);
 });
 it("SciPy 4-condition stronger nonsphericity and spherical/null boundaries",()=>{
  const r=repeatedMeasuresGG([[1,3,6,8],[2,4,5,11],[3,5,7,9],[5,6,9,15],[6,7,10,12],[7,10,12,18],[8,11,13,14],[9,12,14,20]],["A","B","C","D"]);expect(r.epsilon).toBeCloseTo(.44122464306544257,12);expect(r.f).toBeCloseTo(71.16170212765958,10);expect(r.correctedDfCondition).toBeCloseTo(1.3236739291963278,12);expect(r.correctedDfError).toBeCloseTo(9.265717504374294,12);expect(r.pValue).toBeCloseTo(6.117150971342823e-6,12);expect(r.partialEtaSquared).toBeCloseTo(.9104420731707317,12);
  const permutations=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const nullR=repeatedMeasuresGG(permutations,["A","B","C"]);expect(nullR.epsilon).toBeCloseTo(1,12);expect(nullR.f).toBe(0);expect(nullR.pValue).toBe(1);expect(nullR.partialEtaSquared).toBe(0);
  const spherical=repeatedMeasuresGG(permutations.map(row=>row.map((v,j)=>v+j)),["A","B","C"]);expect(spherical.epsilon).toBeCloseTo(1,12);expect(spherical.f).toBeCloseTo(5,12);expect(spherical.pValue).toBeCloseTo(.03125,12);expect(spherical.partialEtaSquared).toBeCloseTo(.5,12);
  expect(fUpperTailGreenhouseGeisser(0,1.5,9)).toBe(1);
  const wide=Array.from({length:13},(_,i)=>Array.from({length:12},(_,j)=>j*.8+i*.1+(i===j?(j+1)*.2:0)));
  const max=repeatedMeasuresGG(wide,Array.from({length:12},(_,i)=>"C"+i));expect(max.conditionCount).toBe(12);expect(max.contrastRank).toBe(11);expect(max.epsilon).toBeCloseTo(.5950970473511541,10);expect(max.f).toBeCloseTo(634.0062695924769,8);expect(max.pValue/1.7354023364398e-65).toBeCloseTo(1,8);
  expect(fUpperTailGreenhouseGeisser(1.2,8.5,5000)).toBeCloseTo(.2922361878311995,9);

 });
 it("rejects rank deficiency, near singular, invalid design/values and zero residual",()=>{
  expect(()=>repeatedMeasuresGG([[1,3,5],[2,5,8],[3,7,11],[4,9,14]],["A","B","C"])).toThrow(/Rank-deficient/);
  expect(()=>repeatedMeasuresGG([[1,2,3],[2,3,4],[3,4,5],[4,5,6]],["A","B","C"])).toThrow(/residual/);
  expect(()=>repeatedMeasuresGG(x.slice(0,3),["A","B","C"])).toThrow(/requires/);expect(()=>repeatedMeasuresGG(x,["A","A","C"])).toThrow(/distinct/);expect(()=>repeatedMeasuresGG(x.map((r,i)=>i===0?[1,2,NaN]:r),["A","B","C"])).toThrow(/finite/);
  expect(()=>repeatedMeasuresGG([[1,3,5.00000000001],[2,5,8],[3,7,11],[4,9,14],[5,11,17]],["A","B","C"])).toThrow(/Rank-deficient/);
 });
});

import {linearRegressionGoverned} from "../lib/governedStatistics";
describe("R13c1 independently calculated SciPy simple OLS",()=>{
 it("matches slope/intercept, inference, interval and in-sample R2",()=>{
 const y=[2,5,4,8,9,10,15,14],x=[1,2,3,4,5,6,7,8],r=linearRegressionGoverned(y,x);
 expect(r.slope).toBeCloseTo(1.8214285714285714,12);expect(r.intercept).toBeCloseTo(.17857142857142883,12);expect(r.df).toBe(6);
 expect(r.rSquared).toBeCloseTo(.929703324198737,12);expect(r.pValue).toBeCloseTo(.00011154473548546526,12);
 expect(r.coefficients.slope.standardError).toBeCloseTo(.20447100044425798,12);expect(r.coefficients.intercept.standardError).toBeCloseTo(1.032527939369309,12);
 expect(r.coefficients.slope.ciLower).toBeCloseTo(1.3211060572260465,10);expect(r.coefficients.slope.ciUpper).toBeCloseTo(2.3217510856310963,10);
 expect(linearRegressionGoverned(y,x)).toEqual(r);expect(linearRegressionGoverned(y,x.map(v=>-v)).slope).toBeCloseTo(-r.slope,12);
 const shifted=linearRegressionGoverned(y,x.map(v=>v+1e6));expect(shifted.slope).toBeCloseTo(r.slope,12);
 });
 it("rejects constant, perfect fit, missing, insufficient, near singular or nonfinite model",()=>{
 for(const [y,x] of [[[1,2,3],[1,2,3]],[[1,1,1,1],[1,2,3,4]],[[1,2,3,4],[1,1,1,1]],[[1,2,3,4],[1,2,3,4]],[[1,2,3,NaN],[1,2,3,4]],[[1,2,3,4],[1,2,3]],[[1,2,3,4],[1e12,1e12-.001,1e12-.002,1e12-.003]]])expect(()=>linearRegressionGoverned(y,x)).toThrow();
 const nullSlope=linearRegressionGoverned([1,2,2,1],[-2,-1,1,2]);expect(nullSlope.slope).toBe(0);expect(nullSlope.pValue).toBe(1);
 });
});

import {logisticRegressionGoverned} from "../lib/governedStatistics";
describe("R13c2 independent SciPy Bernoulli MLE goldens",()=>{
 it("matches independently solved likelihood score, Hessian, Wald probability, CI and odds ratio",()=>{
  const x=[0,1,2,3,4,5,6,7],y=[0,0,1,0,1,1,0,1],r=logisticRegressionGoverned(y,x);
  expect(r.slope).toBeCloseTo(.4332014766600124,10);expect(r.intercept).toBeCloseTo(-1.5162051683100435,10);
  expect(r.coefficients.slope.standardError).toBeCloseTo(.3748657065529388,10);expect(r.coefficients.intercept.standardError).toBeCloseTo(1.5295259755948365,10);
  expect(r.pValue).toBeCloseTo(.2478375309823757,10);expect(r.logLikelihood).toBeCloseTo(-4.734619357779948,10);
  expect(r.coefficients.slope.ciLower).toBeCloseTo(-.3015218072229082,10);expect(r.coefficients.slope.ciUpper).toBeCloseTo(1.167924760542933,10);expect(r.coefficients.slope.oddsRatio).toBeCloseTo(1.5421869040684044,10);
  expect(logisticRegressionGoverned(y,x)).toEqual(r);expect(logisticRegressionGoverned(y.map(v=>1-v),x).slope).toBeCloseTo(-r.slope,10);
  expect(logisticRegressionGoverned(y,x.map(v=>v+1e6)).slope).toBeCloseTo(r.slope,10);
 });
 it("rejects invalid classes, separation, quasi-separation, constant, missing or undersized inputs; legitimate null slope",()=>{
  const y=[0,0,0,0,1,1,1,1];
  for(const x of [[0,1,2,3,4,5,6,7],[0,1,2,3,3,4,5,6],[1,1,1,1,1,1,1,1],[0,1,2,NaN,4,5,6,7],[0,1,2,3,4,5,6]])expect(()=>logisticRegressionGoverned(y,x)).toThrow();
  expect(()=>logisticRegressionGoverned([0,0,0,0,1,1,1,2],[0,1,2,3,4,5,6,7])).toThrow();
  const r=logisticRegressionGoverned([0,1,1,0,0,1,1,0],[0,0,1,1,2,2,3,3]);expect(r.slope).toBe(0);expect(r.pValue).toBe(1);
 });
});
