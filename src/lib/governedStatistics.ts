// Pure local, bounded numerical routines. No code evaluation, network, or stochastic global state.
export const BOOTSTRAP_METHOD="bootstrap-independent-means";
export const BOOTSTRAP_VERSION="bootstrap-mulberry32-rejection-r7-v1";
export const WELCH_VERSION="welch-student-t-beta-v2";
export type BootstrapSettings={seed:number;replicates:number};
export function validateBootstrapSettings(value:unknown):value is BootstrapSettings{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const v=value as Record<string,unknown>;
 return Object.keys(v).sort().join(",")==="replicates,seed"&&Number.isSafeInteger(v.seed)&&Number(v.seed)>=0&&Number(v.seed)<=0xffffffff&&Number.isSafeInteger(v.replicates)&&Number(v.replicates)>=100&&Number(v.replicates)<=5000;
}
const mean=(x:number[])=>x.reduce((s,n)=>s+n,0)/x.length;
const variance=(x:number[])=>{const m=mean(x);return x.reduce((s,n)=>s+(n-m)**2,0)/(x.length-1);};
function validateGroups(a:number[],b:number[]){
 if(a.length<2||b.length<2||a.length+b.length>1000||[...a,...b].some(x=>!Number.isFinite(x)||Math.abs(x)>1e12))throw Error("Two finite bounded groups of at least two observations required.");
 const va=variance(a),vb=variance(b);
 if(!Number.isFinite(va)||!Number.isFinite(vb)||va+vb<=0)throw Error("Both groups are constant or variance is undefined; uncertainty cannot be estimated.");
 return {va,vb};
}
function logGamma(z:number){
 const c=[676.5203681218851,-1259.1392167224028,771.3234287776531,-176.6150291621406,12.507343278686905,-0.13857109526572012,9.984369578019571e-6,1.5056327351493116e-7];
 if(z<0.5)return Math.log(Math.PI)-Math.log(Math.sin(Math.PI*z))-logGamma(1-z);
 let x=.9999999999998099;z-=1;for(let i=0;i<c.length;i++)x+=c[i]/(z+i+1);const t=z+c.length-.5;return .5*Math.log(2*Math.PI)+(z+.5)*Math.log(t)-t+Math.log(x);
}
function betaFraction(x:number,a:number,b:number){
 const floor=1e-30,eps=3e-14;
 let c=1,d=1-(a+b)*x/(a+1);if(Math.abs(d)<floor)d=floor;d=1/d;let h=d;
 for(let m=1;m<=500;m++){
  const m2=2*m;
  let aa=m*(b-m)*x/((a+m2-1)*(a+m2));
  d=1+aa*d;if(Math.abs(d)<floor)d=floor;c=1+aa/c;if(Math.abs(c)<floor)c=floor;d=1/d;h*=d*c;
  aa=-(a+m)*(a+b+m)*x/((a+m2)*(a+m2+1));
  d=1+aa*d;if(Math.abs(d)<floor)d=floor;c=1+aa/c;if(Math.abs(c)<floor)c=floor;d=1/d;const delta=d*c;h*=delta;
  if(Math.abs(delta-1)<eps)return h;
 }
 throw Error("Student-t numerical computation did not converge.");
}
function beta(x:number,a:number,b:number){
 if(x<=0)return 0;if(x>=1)return 1;
 const front=Math.exp(logGamma(a+b)-logGamma(a)-logGamma(b)+a*Math.log(x)+b*Math.log1p(-x));
 const val=x<(a+1)/(a+b+2)?front*betaFraction(x,a,b)/a:1-front*betaFraction(1-x,b,a)/b;
 if(!Number.isFinite(val)||val< -1e-12||val>1+1e-12)throw Error("Student-t probability computation failed.");
 return Math.min(1,Math.max(0,val));
}
/** Exact Student-t distribution (numerical regularized incomplete beta), fractional degrees of freedom. */
export function studentTTwoSided(t:number,df:number){
 if(!Number.isFinite(t)||!Number.isFinite(df)||df<1||df>1000)throw Error("Invalid bounded t statistic or degrees of freedom.");
 if(t===0)return 1;
 // Near-zero t: use complementary beta so x does not round to one.
 const t2=t*t;if(!Number.isFinite(t2))return 0;
 const y=t2/(df+t2);
 return y<.5?1-beta(y,.5,df/2):beta(df/(df+t2),df/2,.5);
}
export function studentTCritical95(df:number){
 let low=0,high=32;
 if(studentTTwoSided(high,df)>.05)throw Error("Student-t critical value outside supported range.");
 for(let i=0;i<70;i++){const mid=(low+high)/2;if(studentTTwoSided(mid,df)>.05)low=mid;else high=mid;}
 return (low+high)/2;
}
export function welchExact(a:number[],b:number[]){
 const {va,vb}=validateGroups(a,b),n1=a.length,n2=b.length,m1=mean(a),m2=mean(b);
 const s1=va/n1,s2=vb/n2,se=Math.sqrt(s1+s2),df=(s1+s2)**2/(s1*s1/(n1-1)+s2*s2/(n2-1));
 const difference=m1-m2,t=difference/se,p=studentTTwoSided(t,df),critical=studentTCritical95(df),margin=critical*se,ciLower=difference-margin,ciUpper=difference+margin;
 const result={mean1:m1,mean2:m2,meanDifference:difference,n1,n2,variance1:va,variance2:vb,standardError:se,t,df,pValue:p,criticalT95:critical,ciLower,ciUpper};
 if(Object.values(result).some(x=>!Number.isFinite(x)))throw Error("Nonfinite Welch result.");
 return result;
}
/** Mulberry32 deterministic uint32 draws. Rejection sampling avoids modulo bias. */
function seededIndex(seed:number){
 let state=seed>>>0;
 const next=()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return (t^(t>>>14))>>>0;};
 return (n:number)=>{const limit=Math.floor(0x100000000/n)*n;let draw=next();while(draw>=limit)draw=next();return draw%n;};
}
function percentile(sorted:number[],p:number){const i=(sorted.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);}
export function bootstrapIndependentMeans(a:number[],b:number[],settings:BootstrapSettings){
 validateGroups(a,b);
 if(!validateBootstrapSettings(settings)||settings.replicates*(a.length+b.length)>2_000_000)throw Error("Invalid seed or replicate count; 100–5000 replicates and 2 million draws maximum.");
 const choose=seededIndex(settings.seed),n1=a.length,n2=b.length,replicateDifferences:number[]=[];
 for(let i=0;i<settings.replicates;i++){
  let s1=0,s2=0;
  for(let j=0;j<n1;j++)s1+=a[choose(n1)];
  for(let j=0;j<n2;j++)s2+=b[choose(n2)];
  replicateDifferences.push(s1/n1-s2/n2);
 }
 const sorted=[...replicateDifferences].sort((x,y)=>x-y),sd=Math.sqrt(variance(replicateDifferences));
 if(!Number.isFinite(sd)||sd===0)throw Error("Degenerate resampling distribution; uncertainty estimate unavailable.");
 const summary={observedDifference:mean(a)-mean(b),group1Count:n1,group2Count:n2,replicateMean:mean(replicateDifferences),bootstrapStandardError:sd,percentileLower95:percentile(sorted,.025),percentileUpper95:percentile(sorted,.975),replicateMin:sorted[0],replicateMax:sorted.at(-1)!};
 if(Object.values(summary).some(x=>!Number.isFinite(x))||replicateDifferences.some(x=>!Number.isFinite(x)))throw Error("Nonfinite bootstrap output.");
 return {summary,replicateDifferences};
}

export const PAIRED_METHOD="paired-t";
export const PAIRED_VERSION="paired-t-student-beta-v1";
export const ANOVA_METHOD="one-way-anova";
export const ANOVA_VERSION="anova-f-beta-v1";
/** Wide paired data: first explicitly named numeric measurement minus second,
 * row-for-row. The researcher must verify pairing and independent pairs. */
export function pairedExact(a:number[],b:number[]){
 if(a.length!==b.length||a.length<2||a.length>1000||[...a,...b].some(x=>!Number.isFinite(x)||Math.abs(x)>1e12))throw Error("Two equal-length bounded paired measurements, at least two complete rows, required.");
 const differences=a.map((x,i)=>x-b[i]),nPairs=differences.length,meanDifference=mean(differences),varianceDifference=variance(differences);
 if(!(varianceDifference>0)||!Number.isFinite(varianceDifference))throw Error("Paired differences have zero or invalid variance; t and interval cannot be estimated.");
 const sdDifference=Math.sqrt(varianceDifference),standardError=sdDifference/Math.sqrt(nPairs),df=nPairs-1,t=meanDifference/standardError,pValue=studentTTwoSided(t,df),criticalT95=studentTCritical95(df),ciLower=meanDifference-criticalT95*standardError,ciUpper=meanDifference+criticalT95*standardError,cohensDz=meanDifference/sdDifference;
 const result={nPairs,mean1:mean(a),mean2:mean(b),meanDifference,varianceDifference,sdDifference,standardError,df,t,pValue,criticalT95,ciLower,ciUpper,cohensDz};
 if(Object.values(result).some(x=>!Number.isFinite(x)))throw Error("Nonfinite paired t result.");
 return result;
}
/** Regularized incomplete beta F survival probability; no inverted-tail rounding. */
export function fUpperTailExact(f:number,df1:number,df2:number){
 if(!Number.isFinite(f)||f<0||!Number.isSafeInteger(df1)||!Number.isSafeInteger(df2)||df1<1||df2<1||df1+df2>1000)throw Error("Invalid bounded F statistic or degrees of freedom.");
 const x=df2/(df2+df1*f);return beta(x,df2/2,df1/2);
}
/** Classical independent-group one-way ANOVA, no post-hoc comparisons.
 * Raw omega^2 can be negative as a sample estimate; it is not silently clipped. */
export function anovaExact(groups:readonly {label:string;values:number[]}[]){
 const n=groups.reduce((s,g)=>s+g.values.length,0),k=groups.length;
 if(k<3||k>12||n>1000||new Set(groups.map(g=>g.label)).size!==k||groups.some(g=>typeof g.label!=="string"||!g.label||g.values.length<2||g.values.some(x=>!Number.isFinite(x)||Math.abs(x)>1e12)))throw Error("ANOVA requires 3–12 independent groups of at least two finite bounded observations.");
 const summaries=groups.map(g=>({label:g.label,n:g.values.length,mean:mean(g.values),variance:variance(g.values)}));
 if(summaries.some(g=>!Number.isFinite(g.variance)||g.variance<=0))throw Error("Positive within-group variance required for this bounded ANOVA; degenerate group cannot be inferred.");
 const grandMean=mean(groups.flatMap(g=>g.values)),ssBetween=summaries.reduce((s,g)=>s+g.n*(g.mean-grandMean)**2,0),ssWithin=summaries.reduce((s,g)=>s+(g.n-1)*g.variance,0),ssTotal=ssBetween+ssWithin;
 const dfBetween=k-1,dfWithin=n-k,msBetween=ssBetween/dfBetween,msWithin=ssWithin/dfWithin,f=msBetween/msWithin,pValue=fUpperTailExact(f,dfBetween,dfWithin),etaSquared=ssBetween/ssTotal,omegaSquared=(ssBetween-dfBetween*msWithin)/(ssTotal+msWithin);
 const result={groupCount:k,totalCount:n,grandMean,ssBetween,ssWithin,ssTotal,dfBetween,dfWithin,msBetween,msWithin,f,pValue,etaSquared,omegaSquared};
 if(Object.values(result).some(x=>!Number.isFinite(x))||summaries.some(g=>!Number.isFinite(g.mean)))throw Error("Nonfinite ANOVA result.");
 return {...result,groups:summaries};
}
