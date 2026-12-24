"""Independent SciPy reference values for synthetic rank fixtures only."""
import json
import numpy as np
import scipy
from scipy import stats
def mw(a,b,method):
    r=stats.mannwhitneyu(a,b,alternative="two-sided",method=method,use_continuity=True)
    return {"u1":float(r.statistic),"p":float(r.pvalue),"signedRankBiserial":float(2*r.statistic/(len(a)*len(b))-1)}
def w(d,method):
    x=np.array(d);r=stats.wilcoxon(x,alternative="two-sided",method=method,zero_method="wilcox",correction=True)
    nonzero=x[x!=0];rank=stats.rankdata(np.abs(nonzero));pos=rank[nonzero>0].sum();neg=rank[nonzero<0].sum()
    return {"w":float(r.statistic),"p":float(r.pvalue),"positive":float(pos),"negative":float(neg),"signedRankBiserial":float((pos-neg)/(pos+neg))}
def kw(groups):
    r=stats.kruskal(*groups);k=len(groups);n=sum(map(len,groups))
    return {"h":float(r.statistic),"p":float(r.pvalue),"rankAdjustedEffect":float((r.statistic-k+1)/(n-k))}
exact=stats.PermutationMethod(n_resamples=np.inf)
print(json.dumps({"scipy":scipy.__version__,"mannWhitney":{"untied":mw([1,3,5],[2,4,6,7],"exact"),"tied":mw([1,2,2,4],[2,3,3,5],exact),"asymptotic":mw([i%7 for i in range(20)],[2+i%7 for i in range(18)],"asymptotic"),"boundary30":mw(list(range(15)),list(range(15,30)),"exact"),"boundary31":mw(list(range(15)),list(range(15,31)),"asymptotic")},"wilcoxon":{"untied":w([1,-2,3,-4,5],"exact"),"tiedZeros":w([0,1,-1,2,-2,3],exact),"asymptotic":w([(-1)**i*(i%7+1) for i in range(35)],"asymptotic"),"boundary30":w([(-1)**i*(i+1) for i in range(30)],"exact"),"boundary31":w([(-1)**i*(i+1) for i in range(31)],"asymptotic")},"kruskalWallis":{"tied":kw([[1,2,3,4,5],[4,5,6,7,8],[6,7,8,9,10]]),"untied":kw([[1,3,5,7,9],[2,4,6,8,10],[11,12,13,14,15]])}},indent=2))
