"""Independent synthetic paired/crossover SciPy reference and seeded bootstrap arithmetic."""
import numpy as np
from scipy.stats import ttest_ind,ttest_rel,wilcoxon
ab=np.array([5,8,6,9])/2
ba=np.array([-1,-3,0,-2])/2
for name,other in [('B-A',ba),('P2-P1',-ba)]:
    r=ttest_ind(ab,other,equal_var=False)
    print(name,ab.mean()-other.mean(),r.statistic,r.pvalue,r.df,r.confidence_interval())
a=np.array([6,9,8,11,6]);b=np.array([8,12,7,15,9])
r=ttest_rel(b,a); print('matched',np.mean(b-a),r.statistic,r.pvalue,r.confidence_interval(),wilcoxon(b,a,method='exact'))
# Independent unsigned integer implementation of specified Mulberry32 with rejection sampling.
mask=(1<<32)-1; state=12345
def draw():
 global state
 state=(state+0x6D2B79F5)&mask
 t=state
 t=((t^(t>>15))*(t|1))&mask
 t=(t^((t+(((t^(t>>7))*(t|61))&mask))&mask))&mask
 return (t^(t>>14))&mask
def idx(n):
 limit=(1<<32)//n*n
 while True:
  v=draw()
  if v<limit:return v%n
a=[1,2,3];b=[4,5,6]
d=[np.mean([a[idx(3)] for _ in a])-np.mean([b[idx(3)] for _ in b]) for _ in range(100)]
print('bootstrap',np.mean(d),np.std(d,ddof=1),np.quantile(d,[.025,.975],method='linear'))
assert np.allclose([np.mean(d),*np.quantile(d,[.025,.975])],[-2.8433333333333333,-4.175,-1.6666666666666667])
