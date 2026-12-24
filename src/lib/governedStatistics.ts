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

export const MANN_WHITNEY_METHOD="mann-whitney";
export const MANN_WHITNEY_VERSION="mann-whitney-conditional-rank-v1";
export const WILCOXON_METHOD="wilcoxon-signed-rank";
export const WILCOXON_VERSION="wilcoxon-conditional-signed-rank-v1";
export const KRUSKAL_METHOD="kruskal-wallis";
export const KRUSKAL_VERSION="kruskal-wallis-tie-gamma-v1";
const EXACT_RANK_LIMIT=30;
function finiteRankInput(a:number[]){return a.every(x=>Number.isFinite(x)&&Math.abs(x)<=2e12);}
function ranks2(values:number[]){
 const sorted=values.map((value,index)=>({value,index})).sort((a,b)=>a.value-b.value||a.index-b.index);
 const rank2=Array<number>(values.length);let tieSum=0,tiedObservations=0,tieGroups=0;
 for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&sorted[j].value===sorted[i].value)j++;
  const size=j-i,twice=i+j+1;for(let k=i;k<j;k++)rank2[sorted[k].index]=twice;
  if(size>1){tieSum+=size**3-size;tiedObservations+=size;tieGroups++;}i=j;
 }
 return {rank2,tieSum,tiedObservations,tieGroups};
}
/** Regularized upper gamma for chi-square/normal survival, bounded convergent
 * series or continued fraction; this is deterministic numerical integration. */
export function gammaUpperRegularized(a:number,x:number){
 if(!Number.isFinite(a)||a<=0||!Number.isFinite(x)||x<0)throw Error("Invalid gamma-tail parameters.");
 if(x===0)return 1;
 const front=Math.exp(a*Math.log(x)-x-logGamma(a)),eps=3e-14,floor=1e-30;
 if(x<a+1){let ap=a,term=1/a,sum=term;for(let i=1;i<=500;i++){ap++;term*=x/ap;sum+=term;if(Math.abs(term)<=Math.abs(sum)*eps){const q=1-front*sum;return Math.max(0,Math.min(1,q));}}}
 else{let b=x+1-a,c=1/floor,d=1/b,h=d;for(let i=1;i<=500;i++){const an=-i*(i-a);b+=2;d=an*d+b;if(Math.abs(d)<floor)d=floor;c=b+an/c;if(Math.abs(c)<floor)c=floor;d=1/d;const delta=d*c;h*=delta;if(Math.abs(delta-1)<eps){const q=front*h;if(!Number.isFinite(q))throw Error("Gamma-tail overflow.");return Math.max(0,Math.min(1,q));}}}
 throw Error("Gamma-tail numerical computation did not converge.");
}
function normalTwoSided(z:number){return z===0?1:gammaUpperRegularized(.5,z*z/2);}
function conditionalP(counts:Float64Array,observed:number){
 let total=0,lower=0,upper=0;for(let i=0;i<counts.length;i++){const n=counts[i];total+=n;if(i<=observed)lower+=n;if(i>=observed)upper+=n;}
 if(!Number.isSafeInteger(total)||total<=0||counts[observed]<=0)throw Error("Exact rank permutation count invalid.");
 return {pValue:Math.min(1,2*Math.min(lower,upper)/total),permutationCount:total};
}
/** Exact conditional subset selection over doubled integer midranks for
 * small samples, including ties; otherwise deterministic normal approximation. */
export function mannWhitneyGoverned(a:number[],b:number[]){
 const n1=a.length,n2=b.length,n=n1+n2;
 if(n1<2||n2<2||n>1000||!finiteRankInput([...a,...b])||[...a,...b].some(x=>Math.abs(x)>1e12))throw Error("Two independent finite bounded groups, at least two observations each, required.");
 const rank=ranks2([...a,...b]),sum1=rank.rank2.slice(0,n1).reduce((s,x)=>s+x,0);
 const rankSum1=sum1/2,u1=rankSum1-n1*(n1+1)/2,u2=n1*n2-u1,varianceU=n1*n2/12*(n+1-rank.tieSum/(n*(n-1)));
 if(!(varianceU>0)||!Number.isFinite(varianceU))throw Error("All observations tied or undefined rank variance.");
 let pValue:number,permutationCount:number|null=null,zAbs:number|null=null,pMethod:string;
 if(n<=EXACT_RANK_LIMIT){
  const maxSum=n*(n+1),dp=Array.from({length:n1+1},()=>new Float64Array(maxSum+1));dp[0][0]=1;
  for(const r of rank.rank2)for(let k=n1;k>=1;k--)for(let sum=maxSum;sum>=r;sum--)dp[k][sum]+=dp[k-1][sum-r];
  const exact=conditionalP(dp[n1],sum1);pValue=exact.pValue;permutationCount=exact.permutationCount;pMethod="Exact conditional label permutation (midrank ties included; two-sided doubled smaller inclusive tail)";
 }else{zAbs=Math.max(0,Math.abs(u1-n1*n2/2)-.5)/Math.sqrt(varianceU);pValue=normalTwoSided(zAbs);pMethod="Asymptotic normal, tie-corrected variance and continuity correction (two-sided)";}
 return {n1,n2,rankSum1,u1,u2,varianceU,zAbs,pValue,pMethod,permutationCount,tieGroups:rank.tieGroups,tiedObservations:rank.tiedObservations,probabilityOfSuperiority:u1/(n1*n2),rankBiserial:2*u1/(n1*n2)-1};
}
/** Exact conditional sign permutations (midrank ties included) or normal
 * rank approximation; Wilcox zero convention removes zero differences. */
export function wilcoxonGoverned(a:number[],b:number[]){
 if(a.length!==b.length||a.length<2||a.length>1000||![...a,...b].every(x=>Number.isFinite(x)&&Math.abs(x)<=1e12))throw Error("Two matched finite bounded measurement columns required.");
 const differences=a.map((x,i)=>x-b[i]),nonzero=differences.filter(d=>d!==0),n=nonzero.length;
 if(n<2)throw Error("At least two nonzero complete paired differences required; all-zero or insufficient differences are not a valid signed-rank test.");
 const rank=ranks2(nonzero.map(Math.abs)),total2=rank.rank2.reduce((s,x)=>s+x,0),positive2=rank.rank2.reduce((s,x,i)=>s+(nonzero[i]>0?x:0),0);
 const positiveRankSum=positive2/2,negativeRankSum=(total2-positive2)/2,w=Math.min(positiveRankSum,negativeRankSum),varianceW=rank.rank2.reduce((s,x)=>s+x*x,0)/16;
 if(!(varianceW>0)||!Number.isFinite(varianceW))throw Error("Undefined signed-rank variance.");
 let pValue:number,pMethod:string,permutationCount:number|null=null,zAbs:number|null=null;
 if(n<=EXACT_RANK_LIMIT){const dp=new Float64Array(total2+1);dp[0]=1;for(const r of rank.rank2)for(let s=total2;s>=r;s--)dp[s]+=dp[s-r];const exact=conditionalP(dp,positive2);pValue=exact.pValue;permutationCount=exact.permutationCount;pMethod="Exact conditional sign permutation (Wilcox zeros omitted, midrank ties, two-sided doubled smaller inclusive tail)";}
 else{zAbs=Math.max(0,Math.abs(positiveRankSum-total2/4)-.5)/Math.sqrt(varianceW);pValue=normalTwoSided(zAbs);pMethod="Asymptotic normal, Wilcox zeros omitted, tie-adjusted rank variance and continuity correction (two-sided)";}
 return {nPairs:a.length,nNonzero:n,zeroDifferences:a.length-n,positiveRankSum,negativeRankSum,w,varianceW,zAbs,pValue,pMethod,permutationCount,tieGroups:rank.tieGroups,tiedObservations:rank.tiedObservations,rankBiserial:(positiveRankSum-negativeRankSum)/(positiveRankSum+negativeRankSum)};
}
/** Kruskal–Wallis omnibus rank test using chi-square approximation with
 * tie correction. Require at least five observations in each group. */
export function kruskalWallisGoverned(groups:readonly {label:string;values:number[]}[]){
 const n=groups.reduce((s,g)=>s+g.values.length,0),k=groups.length;
 if(k<3||k>12||n>1000||new Set(groups.map(g=>g.label)).size!==k||groups.some(g=>!g.label||g.values.length<5||!g.values.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e12)))throw Error("Kruskal–Wallis chi-square approximation requires 3–12 independent groups of at least five finite bounded observations each.");
 const rank=ranks2(groups.flatMap(g=>g.values));let start=0;
 const summaries=groups.map(g=>{const rankSum=rank.rank2.slice(start,start+g.values.length).reduce((s,x)=>s+x,0)/2;start+=g.values.length;return {label:g.label,n:g.values.length,rankSum,meanRank:rankSum/g.values.length};});
 const tieCorrection=1-rank.tieSum/(n**3-n);if(!(tieCorrection>0))throw Error("All observations tied; Kruskal–Wallis statistic undefined.");
 const uncorrected=12/(n*(n+1))*summaries.reduce((s,g)=>s+g.rankSum**2/g.n,0)-3*(n+1);
 if(uncorrected< -1e-8)throw Error("Invalid negative uncorrected rank statistic.");
 const h=Math.max(0,uncorrected)/tieCorrection,df=k-1,pValue=gammaUpperRegularized(df/2,h/2),rankAdjustedEffect=(h-k+1)/(n-k);
 return {totalCount:n,groupCount:k,h,df,pValue,pMethod:"Asymptotic chi-square, tie-corrected omnibus statistic",tieCorrection,tieGroups:rank.tieGroups,tiedObservations:rank.tiedObservations,rankAdjustedEffect,groups:summaries};
}

export const REPEATED_METHOD="repeated-measures-anova";
export const REPEATED_VERSION="repeated-measures-gg-helmert-v1";
/** Fractional corrected F survival; bounded repeated design degrees of freedom. */
export function fUpperTailGreenhouseGeisser(f:number,df1:number,df2:number){
 if(!Number.isFinite(f)||f<0||!Number.isFinite(df1)||!Number.isFinite(df2)||df1<1-1e-10||df1>11+1e-10||df2<1||df2>11000)throw Error("Invalid Greenhouse–Geisser F or corrected degrees of freedom.");
 return beta(df2/(df2+df1*f),df2/2,df1/2);
}
/** Require positive definite contrast covariance, not merely positive trace.
 * Cholesky pivots are relative to maximum diagonal; rank-deficient or near-
 * singular contrasts are explicitly held, not repaired with ridge/jitter. */
function requireContrastRank(c:number[][]){
 const q=c.length,maxDiag=Math.max(...c.map((row,i)=>row[i])),threshold=maxDiag*1e-10;
 if(!Number.isFinite(maxDiag)||maxDiag<=0)throw Error("Zero contrast covariance; repeated-measures inference unavailable.");
 const L=Array.from({length:q},()=>Array(q).fill(0) as number[]);
 for(let i=0;i<q;i++)for(let j=0;j<=i;j++){
  let v=c[i][j];for(let k=0;k<j;k++)v-=L[i][k]*L[j][k];
  if(i===j){if(!Number.isFinite(v)||v<=threshold)throw Error("Rank-deficient or near-singular contrast covariance; hold repeated-measures inference rather than inventing correction.");L[i][j]=Math.sqrt(v);}
  else{L[i][j]=v/L[j][j];if(!Number.isFinite(L[i][j]))throw Error("Invalid contrast covariance factorization.");}
 }
 return q;
}
/** Balanced one-factor within-subject ANOVA with ALWAYS-applied GG correction.
 * The researcher confirms pairing, independent units and residual assumptions;
 * sphericity is never auto-certified. Use exact ordered condition names and
 * complete numeric rows, not inferred identity. */
export function repeatedMeasuresGG(matrix:readonly number[][],columns:readonly string[]){
 const n=matrix.length,k=columns.length,q=k-1;
 if(k<3||k>12||n<k+1||n>1000||new Set(columns).size!==k||columns.some(c=>!c||typeof c!=="string")||matrix.some(row=>row.length!==k||row.some(x=>!Number.isFinite(x)||Math.abs(x)>1e12)))throw Error("Repeated measures requires 3–12 distinct conditions, at least k+1 complete matched subject rows, at most 1000, finite bounded measurements.");
 const conditionMeans=columns.map((_,j)=>mean(matrix.map(row=>row[j]))),subjectMeans=matrix.map(mean),grandMean=mean(conditionMeans);
 const ssCondition=n*conditionMeans.reduce((s,x)=>s+(x-grandMean)**2,0),ssSubject=k*subjectMeans.reduce((s,x)=>s+(x-grandMean)**2,0);
 let ssError=0,ssTotal=0;
 for(let i=0;i<n;i++)for(let j=0;j<k;j++){ssError+=(matrix[i][j]-subjectMeans[i]-conditionMeans[j]+grandMean)**2;ssTotal+=(matrix[i][j]-grandMean)**2;}
 if(!(ssError>0)||!Number.isFinite(ssError)||Math.abs(ssTotal-(ssCondition+ssSubject+ssError))>Math.max(1,ssTotal)*1e-8)throw Error("Zero within-subject residual variance or invalid sums-of-squares decomposition.");
 // Orthonormal Helmert contrasts, difference-first avoids arbitrary subject offsets.
 const contrastRows=matrix.map(row=>Array.from({length:q},(_,j)=>row.slice(0,j+1).reduce((s,x)=>s+(x-row[j+1]),0)/Math.sqrt((j+1)*(j+2))));
 const contrastMeans=Array.from({length:q},(_,i)=>mean(contrastRows.map(row=>row[i])));
 const covariance=Array.from({length:q},(_,i)=>Array.from({length:q},(_,j)=>contrastRows.reduce((s,row)=>s+(row[i]-contrastMeans[i])*(row[j]-contrastMeans[j]),0)/(n-1)));
 const contrastRank=requireContrastRank(covariance),trace=covariance.reduce((s,row,i)=>s+row[i],0),traceSquared=covariance.reduce((s,row)=>s+row.reduce((a,v)=>a+v*v,0),0);
 const estimate=trace*trace/(q*traceSquared);
 if(!Number.isFinite(estimate)||estimate<1/q-1e-10||estimate>1+1e-10)throw Error("Greenhouse–Geisser epsilon outside theoretical bounds.");
 const epsilon=Math.min(1,Math.max(1/q,estimate)),dfCondition=q,dfError=(n-1)*q,msCondition=ssCondition/dfCondition,msError=ssError/dfError,f=msCondition/msError,correctedDfCondition=dfCondition*epsilon,correctedDfError=dfError*epsilon,pValue=fUpperTailGreenhouseGeisser(f,correctedDfCondition,correctedDfError),partialEtaSquared=ssCondition/(ssCondition+ssError);
 const result={subjects:n,conditionCount:k,measurementCount:n*k,grandMean,ssCondition,ssSubject,ssError,ssTotal,dfCondition,dfError,msCondition,msError,f,epsilon,correctedDfCondition,correctedDfError,pValue,partialEtaSquared,contrastRank,contrastTrace:trace,contrastTraceSquared:traceSquared};
 if(Object.values(result).some(v=>!Number.isFinite(v)))throw Error("Nonfinite repeated-measures result.");
 return {...result,conditions:columns.map((label,j)=>({label,mean:conditionMeans[j],n})),contrastCovariance:covariance};
}

export const LINEAR_METHOD="linear-regression";
export const LINEAR_VERSION="linear-centered-ols-student-t-v1";
/** Simple OLS with intercept, centered two-column orthogonal decomposition. */
export function linearRegressionGoverned(y:number[],x:number[]){
 const n=y.length;
 if(n<4||n>1000||x.length!==n||[...x,...y].some(v=>!Number.isFinite(v)||Math.abs(v)>1e12))throw Error("OLS requires 4–1000 complete bounded numeric rows.");
 const mean=(a:number[])=>a.reduce((s,v)=>s+v,0)/n;
 const mx=mean(x),my=mean(y),xc=x.map(v=>v-mx),yc=y.map(v=>v-my);
 const sx=xc.reduce((s,v)=>s+v*v,0),sy=yc.reduce((s,v)=>s+v*v,0);
 if(sx<=0||sy<=0)throw Error("Constant predictor or outcome: model inference unavailable.");
 if(Math.sqrt(sx/n)<=Number.EPSILON*128*Math.max(1,Math.abs(mx))||Math.sqrt(sy/n)<=Number.EPSILON*128*Math.max(1,Math.abs(my)))throw Error("Numerically unresolved predictor or outcome variation.");
 const slope=xc.reduce((s,v,i)=>s+v*yc[i],0)/sx,intercept=my-slope*mx;
 const sse=yc.reduce((s,v,i)=>s+(v-slope*xc[i])**2,0),df=n-2;
 if(sse<=sy*1e-24)throw Error("Perfect or numerically degenerate fit: uncertainty unavailable.");
 const residualVariance=sse/df,rmse=Math.sqrt(residualVariance),critical=studentTCritical95(df);
 const coefficient=(estimate:number,standardError:number)=>{const t=estimate/standardError,pValue=studentTTwoSided(t,df);return {estimate,standardError,t,pValue,ciLower:estimate-critical*standardError,ciUpper:estimate+critical*standardError};};
 const slopeResult=coefficient(slope,Math.sqrt(residualVariance/sx)),interceptResult=coefficient(intercept,Math.sqrt(residualVariance*(1/n+mx*mx/sx)));
 const rSquared=Math.max(0,Math.min(1,1-sse/sy));
 const result={n,df,slope,intercept,sse,sst:sy,rmse,residualVariance,rSquared,adjustedRSquared:1-(1-rSquared)*(n-1)/df,coefficients:{intercept:interceptResult,slope:slopeResult},pValue:slopeResult.pValue};
 if(![...Object.values(result).filter(v=>typeof v==="number"),...Object.values(slopeResult),...Object.values(interceptResult)].every(v=>typeof v==="number"&&Number.isFinite(v)))throw Error("OLS model contains nonfinite output.");
 return result;
}

export const LOGISTIC_METHOD="binary-logistic-regression";
export const LOGISTIC_VERSION="logistic-centered-mle-wald-v1";
/** Bounded unpenalized Bernoulli MLE, one numeric predictor and intercept. */
export function logisticRegressionGoverned(y:number[],x:number[]){
 const n=y.length;
 if(n<8||n>1000||x.length!==n||x.some(v=>!Number.isFinite(v)||Math.abs(v)>1e12)||y.some(v=>v!==0&&v!==1))throw Error("Logistic regression requires 8–1000 complete bounded numeric rows and strictly numeric classes 0 and 1.");
 const events=y.reduce((s,v)=>s+v,0),nonEvents=n-events;
 if(events<3||nonEvents<3)throw Error("Both numeric classes 0 and 1 need at least three observations.");
 const x0=x.filter((_,i)=>y[i]===0),x1=x.filter((_,i)=>y[i]===1);
 if(Math.max(...x0)<=Math.min(...x1)||Math.max(...x1)<=Math.min(...x0))throw Error("Complete or quasi-complete separation; finite unpenalized MLE unavailable.");
 const mx=x.reduce((s,v)=>s+v,0)/n,sd=Math.sqrt(x.reduce((s,v)=>s+(v-mx)**2,0)/n);
 if(!Number.isFinite(sd)||sd<=Number.EPSILON*128*Math.max(1,Math.abs(mx)))throw Error("Constant or numerically unresolved predictor.");
 const u=x.map(v=>(v-mx)/sd);
 const softplus=(v:number)=>Math.max(0,v)+Math.log1p(Math.exp(-Math.abs(v)));
 const evaluate=(a:number,b:number)=>{
  let ll=0,sa=0,sb=0,h00=0,h01=0,h11=0;
  for(let i=0;i<n;i++){
   const eta=a+b*u[i],e=Math.exp(-Math.abs(eta)),p=eta>=0?1/(1+e):e/(1+e),w=e/(1+e)**2;
   // Signed score avoids cancellation at very high positive logits.
   const residual=y[i]===1?(eta>=0?e/(1+e):1-p):-p;
   ll-=softplus(y[i]===1?-eta:eta);sa+=residual;sb+=residual*u[i];h00+=w;h01+=w*u[i];h11+=w*u[i]*u[i];
  }
  const det=h00*h11-h01*h01;
  if(!(h00>0&&h11>0&&det>h00*h11*1e-12&&Number.isFinite(det)))throw Error("Rank-deficient or ill-conditioned information matrix.");
  return {ll,sa,sb,i00:h11/det,i01:-h01/det,i11:h00/det};
 };
 let a=Math.log(events/nonEvents),b=0,iterations=0,converged=false;
 for(let i=0;i<100;i++){
  const e=evaluate(a,b),da=e.i00*e.sa+e.i01*e.sb,db=e.i01*e.sa+e.i11*e.sb;
  if(Math.max(Math.abs(da),Math.abs(db))<1e-9&&Math.max(Math.abs(e.sa),Math.abs(e.sb))<1e-8){converged=true;break;}
  const directional=e.sa*da+e.sb*db;
  if(!(directional>0&&Number.isFinite(directional)))throw Error("Unstable logistic Newton direction.");
  let accepted=false;
  for(let step=1;step>=2**-30;step/=2){
   const na=a+step*da,nb=b+step*db;
   if(Math.max(Math.abs(na),Math.abs(nb))>100)continue;
   let trial;try{trial=evaluate(na,nb);}catch{continue;}
   if(trial.ll>=e.ll+Math.max(0,1e-4*step*directional-1e-13)){a=na;b=nb;iterations++;accepted=true;break;}
  }
  if(!accepted)throw Error("Logistic line search failed; no stable finite MLE reported.");
 }
 if(!converged)throw Error("Logistic maximum likelihood did not converge within 100 iterations.");
 const e=evaluate(a,b),k=mx/sd,slope=b/sd,intercept=a-k*b;
 const critical=1.959963984540054,coefficient=(estimate:number,se:number)=>{
  const z=estimate/se,pValue=gammaUpperRegularized(.5,z*z/2),ciLower=estimate-critical*se,ciUpper=estimate+critical*se;
  const or=[estimate,ciLower,ciUpper].map(v=>Math.exp(v));
  if(![estimate,se,z,pValue,ciLower,ciUpper].every(Number.isFinite)||se<=0)throw Error("Invalid logistic coefficient inference.");
  return {estimate,standardError:se,z,pValue,ciLower,ciUpper,oddsRatio:or.every(v=>Number.isFinite(v)&&v>0)?or[0]:null,oddsRatioCiLower:or.every(v=>Number.isFinite(v)&&v>0)?or[1]:null,oddsRatioCiUpper:or.every(v=>Number.isFinite(v)&&v>0)?or[2]:null};
 };
 const slopeResult=coefficient(slope,Math.sqrt(e.i11)/sd),interceptResult=coefficient(intercept,Math.sqrt(e.i00-2*k*e.i01+k*k*e.i11));
 const nullLogLikelihood=events*Math.log(events/n)+nonEvents*Math.log(nonEvents/n);
 if(e.ll<nullLogLikelihood-1e-10||!Number.isFinite(e.ll)||e.ll>=0)throw Error("Invalid fitted log likelihood.");
 return {n,events,nonEvents,slope,intercept,iterations,converged:true,logLikelihood:e.ll,nullLogLikelihood,deviance:-2*e.ll,mcfaddenPseudoRSquared:Math.max(0,1-e.ll/nullLogLikelihood),coefficients:{intercept:interceptResult,slope:slopeResult},pValue:slopeResult.pValue};
}
