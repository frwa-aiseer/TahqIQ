"""Independent synthetic OLS goldens, SciPy/NumPy; no network."""
from scipy.stats import linregress,t
import numpy as np
x=np.arange(1.,9.)
y=np.array([2.,5.,4.,8.,9.,10.,15.,14.])
r=linregress(x,y)
X=np.column_stack([np.ones(len(x)),x])
b=np.linalg.lstsq(X,y,rcond=None)[0]
assert np.allclose(b,[r.intercept,r.slope])
q=t.ppf(.975,len(x)-2)
print(dict(slope=r.slope,intercept=r.intercept,p=r.pvalue,se=r.stderr,intercept_se=r.intercept_stderr,r2=r.rvalue**2,lower=r.slope-q*r.stderr,upper=r.slope+q*r.stderr))
