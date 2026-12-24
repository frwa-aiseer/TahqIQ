"""Independent synthetic Greenhouse–Geisser reference via SciPy Helmert
projection, covariance eigenvalues and F survival; no runtime dependency."""
import itertools,json
import numpy as np
import scipy
from scipy.linalg import helmert,eigvalsh
from scipy.stats import f
def calculate(x):
    x=np.asarray(x,dtype=float);n,k=x.shape
    grand=x.mean();cm=x.mean(axis=0);sm=x.mean(axis=1)
    ss_condition=n*np.sum((cm-grand)**2);ss_subject=k*np.sum((sm-grand)**2)
    ss_error=np.sum((x-sm[:,None]-cm[None,:]+grand)**2)
    raw_df1=k-1;raw_df2=(n-1)*(k-1)
    F=ss_condition/raw_df1/(ss_error/raw_df2)
    # Independent implementation uses matrix operations/eigenvalues instead of
    # application contrast difference-first covariance and Cholesky/trace.
    h=helmert(k);c=h@np.cov(x,rowvar=False,ddof=1)@h.T;eigen=eigvalsh(c)
    epsilon=eigen.sum()**2/(raw_df1*np.sum(eigen**2))
    return {"subjects":n,"conditions":k,"means":cm.tolist(),"ssCondition":float(ss_condition),"ssSubject":float(ss_subject),"ssError":float(ss_error),"contrastCovariance":c.tolist(),"eigenvalues":eigen.tolist(),"epsilon":float(epsilon),"rawDf":[raw_df1,raw_df2],"correctedDf":[float(epsilon*raw_df1),float(epsilon*raw_df2)],"f":float(F),"p":float(f.sf(F,epsilon*raw_df1,epsilon*raw_df2)),"partialEtaSquared":float(ss_condition/(ss_condition+ss_error))}
three=[[2,4,8],[3,5,9],[4,5,7],[5,9,12],[6,8,10],[5,7,14],[4,8,11]]
four=[[1,3,6,8],[2,4,5,11],[3,5,7,9],[5,6,9,15],[6,7,10,12],[7,10,12,18],[8,11,13,14],[9,12,14,20]]
permutations=np.array(list(itertools.permutations([0.,1.,2.])))
wide=[[j*.8+i*.1+((j+1)*.2 if i==j else 0) for j in range(12)] for i in range(13)]
print(json.dumps({"scipy":scipy.__version__,"three":calculate(three),"four":calculate(four),"null":calculate(permutations),"spherical":calculate(permutations+np.array([0.,1.,2.])),"maximumConditions":calculate(wide),"largeFractionalFTail":float(f.sf(1.2,8.5,5000))},indent=2))
