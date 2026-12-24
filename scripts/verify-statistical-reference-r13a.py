"""Independent synthetic comparison goldens. Optional SciPy reference only,
not an application runtime dependency. No network, patient or real data."""
import json
import numpy as np
import scipy
from scipy import stats
a=np.array([8,12,7,15,9]);b=np.array([6,9,8,11,6]);d=a-b
t=stats.ttest_rel(a,b);interval=t.confidence_interval()
groups=[np.array([2,3,4,6]),np.array([5,6,7,9,10]),np.array([8,9,11,14])]
f=stats.f_oneway(*groups);x=np.concatenate(groups);grand=x.mean()
between=sum(len(g)*(g.mean()-grand)**2 for g in groups);within=sum(((g-g.mean())**2).sum() for g in groups);msw=within/(len(x)-len(groups))
print(json.dumps({"scipy":scipy.__version__,"paired":{"n":len(d),"meanDifference":float(d.mean()),"sd":float(d.std(ddof=1)),"se":float(d.std(ddof=1)/np.sqrt(len(d))),"t":float(t.statistic),"df":int(t.df),"p":float(t.pvalue),"ci":[float(interval.low),float(interval.high)],"cohensDz":float(d.mean()/d.std(ddof=1))},"anova":{"n":len(x),"df1":len(groups)-1,"df2":len(x)-len(groups),"f":float(f.statistic),"p":float(f.pvalue),"ssBetween":float(between),"ssWithin":float(within),"etaSquared":float(between/(between+within)),"omegaSquared":float((between-(len(groups)-1)*msw)/(between+within+msw))}},indent=2))
